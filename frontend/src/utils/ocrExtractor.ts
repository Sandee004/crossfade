import { createWorker, PSM } from 'tesseract.js';
import type Tesseract from 'tesseract.js';
import type { EditableTrack } from '../types/crossfade';

const UI_NOISE_PATTERNS: RegExp[] = [
  /^(?:spotify|apple\s*music|youtube\s*music|soundcloud|audiomack|boomplay)$/i,
  /^(?:my\s+|your\s+)?top\s+(?:songs?|tracks?|artists?|genres?|albums?)(?:\s+\d{4})?$/i,
  /^(?:spotify\s+wrapped|wrapped|apple\s+(?:music\s+)?replay|replay)(?:\s+\d{4})?$/i,
  /^(?:minutes?\s+listened|total\s+minutes?|listening\s+time|listening\s+age|top\s+\d+%.*)$/i,
  /^(?:home|search|your\s+library|library|create|share|play|shuffle|enhance|preview|save|download|made\s+for\s+you)$/i,
  /^(?:title|artist|album|duration|date\s+added)$/i,
  /^\d{1,2}:\d{2}(?:\s*(?:AM|PM))?$/i,
  /^(?:5G|4G|LTE|Wi-Fi|\d{1,3}%)$/i,
  /^#?\d{1,3}[.)]?$/,
  /^[^a-zA-Z0-9]+$/,
];

const LEADING_RANK_RE = /^(?:#?(\d{1,2})[.):\-»—=]?\s+|•\s+)/;
const TRAILING_DURATION_RE = /\s+\d{1,2}:\d{2}$/;
const EXPLICIT_BADGE_RE = /\s+(?:\[E\]|\(E\)|E)\s*$/;
const SEPARATOR_RE = /\s+(?:-|—|–|·|\|)\s+|\s+by\s+/i;

async function preprocessImageForOcr(file: File): Promise<Blob | File> {
  if (typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = bitmap.width < 1200 ? Math.min(2.2, 1800 / Math.max(bitmap.width, 1)) : 1;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      bitmap.close();
      return file;
    }

    // Measure average luminance to detect dark-background Wrapped/dark-mode cards
    ctx.drawImage(bitmap, 0, 0, width, height);
    const sample = ctx.getImageData(0, 0, width, height).data;
    let totalLuma = 0;
    const step = 16; // sample every 4th pixel for speed
    let count = 0;
    for (let i = 0; i < sample.length; i += step) {
      totalLuma += 0.299 * sample[i] + 0.587 * sample[i + 1] + 0.114 * sample[i + 2];
      count += 1;
    }
    const avgLuma = count > 0 ? totalLuma / count : 255;

    ctx.clearRect(0, 0, width, height);
    // Tesseract reads dark text on a light background far more accurately than white-on-dark
    ctx.filter =
      avgLuma < 135
        ? 'grayscale(100%) invert(100%) contrast(150%)'
        : 'grayscale(100%) contrast(140%)';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

function isNoiseLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 2) return true;
  if (UI_NOISE_PATTERNS.some((re) => re.test(trimmed))) return true;
  const alphaCount = (trimmed.match(/[a-zA-Z0-9]/g) || []).length;
  if (alphaCount < 2 || alphaCount / trimmed.length < 0.35) return true;
  // Single tiny 2-char token like "ot", "AS", "LS" is almost always album-cover artifact
  if (trimmed.length <= 2 && !/^[A-Z0-9]{2}$/.test(trimmed)) return true;
  if (/^(?:ot|ls|as|pde)$/i.test(trimmed)) return true;
  if (/\b\d[\d,]*\s+minutes?\b/i.test(trimmed)) return true;
  if (/\btop\s+\d+(?:\.\d+)?%\s*(?:listener|fan|worldwide)?\b/i.test(trimmed)) return true;
  return false;
}

function cleanLineText(line: string): { cleaned: string; rankNum: number | null } {
  let cleaned = line.trim();
  let rankNum: number | null = null;
  const rankMatch = cleaned.match(LEADING_RANK_RE);
  if (rankMatch) {
    rankNum = rankMatch[1] ? Number(rankMatch[1]) : null;
    cleaned = cleaned.replace(LEADING_RANK_RE, '');
  }
  // Strip stray leading symbols left behind by album-art edges (e.g. "| ", "» ", "== ", "£3 ")
  cleaned = cleaned.replace(/^(?:[£$€¥»«—=|~_*]+\s*)+/, '');
  cleaned = cleaned.replace(TRAILING_DURATION_RE, '');
  cleaned = cleaned.replace(EXPLICIT_BADGE_RE, '');
  return {
    cleaned: cleaned.replace(/\s+/g, ' ').trim(),
    rankNum,
  };
}

interface ParsedOcrLine {
  cleaned: string;
  hadRank: boolean;
  rankNum: number | null;
}

function extractLinesFromPage(data: Tesseract.Page): ParsedOcrLine[] {
  const candidateLines: { text: string; confidence: number }[] = [];

  if (data.blocks && data.blocks.length > 0) {
    for (const block of data.blocks) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          const words = (line.words || []).filter((w) => {
            const txt = (w.text || '').trim();
            if (!txt) return false;
            // Drop very low-confidence symbol/artwork fragments
            if (w.confidence < 35 && txt.length <= 3) return false;
            if (/^[|»«=_~*£$]+$/.test(txt) && w.confidence < 75) return false;
            return true;
          });
          const text = words.map((w) => w.text.trim()).join(' ').trim();
          if (text) {
            candidateLines.push({ text, confidence: line.confidence });
          }
        }
      }
    }
  }

  if (candidateLines.length === 0 && data.text) {
    for (const raw of data.text.split(/\r?\n/)) {
      if (raw.trim()) {
        candidateLines.push({ text: raw.trim(), confidence: 70 });
      }
    }
  }

  const result: ParsedOcrLine[] = [];
  for (const item of candidateLines) {
    // Drop super short low-confidence lines (album cover pixel artifacts)
    if (item.confidence < 45 && item.text.length <= 5) continue;
    if (isNoiseLine(item.text)) continue;

    const hadRank = LEADING_RANK_RE.test(item.text);
    const { cleaned, rankNum } = cleanLineText(item.text);
    if (!cleaned || isNoiseLine(cleaned)) continue;
    result.push({ cleaned, hadRank, rankNum });
  }
  return result;
}

export function parseOcrTextToTracks(rawText: string): EditableTrack[] {
  return buildTracksFromLines(
    rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => !isNoiseLine(l))
      .map((l) => {
        const hadRank = LEADING_RANK_RE.test(l);
        const { cleaned, rankNum } = cleanLineText(l);
        return { cleaned, hadRank, rankNum };
      })
      .filter((item) => item.cleaned && !isNoiseLine(item.cleaned))
  );
}

function buildTracksFromLines(filteredLines: ParsedOcrLine[]): EditableTrack[] {
  if (filteredLines.length === 0) return [];

  const linesWithSeparators = filteredLines.filter((item) => SEPARATOR_RE.test(item.cleaned)).length;
  const useInlineSeparators = linesWithSeparators >= Math.ceil(filteredLines.length * 0.4);

  const tracks: EditableTrack[] = [];
  const seen = new Set<string>();

  const pushTrack = (title: string, artist: string) => {
    const t = title.trim();
    const a = artist.trim();
    if (!t) return;
    const key = `${t.toLowerCase()}::${a.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    tracks.push({
      id: `ocr-${Date.now()}-${tracks.length}`,
      title: t,
      artist: a,
      all_artists: a ? [a] : [],
      duration: '',
      duration_sec: null,
    });
  };

  if (useInlineSeparators) {
    for (const item of filteredLines) {
      const parts = item.cleaned.split(SEPARATOR_RE).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        pushTrack(parts[0], parts.slice(1).join(' - '));
      } else {
        pushTrack(item.cleaned, '');
      }
    }
    return tracks;
  }

  let i = 0;
  while (i < filteredLines.length) {
    const current = filteredLines[i];
    if (SEPARATOR_RE.test(current.cleaned)) {
      const parts = current.cleaned.split(SEPARATOR_RE).map((p) => p.trim()).filter(Boolean);
      pushTrack(parts[0] ?? current.cleaned, parts.slice(1).join(' - '));
      i += 1;
      continue;
    }

    const next = filteredLines[i + 1];
    // Never pair a numbered line with another numbered line as its artist
    if (next && !next.hadRank && !SEPARATOR_RE.test(next.cleaned)) {
      pushTrack(current.cleaned, next.cleaned);
      i += 2;
    } else {
      pushTrack(current.cleaned, '');
      i += 1;
    }
  }

  return tracks;
}

export async function extractTracksWithBrowserOcr(
  file: File,
  onProgress?: (pct: number) => void
): Promise<{ playlistTitle: string; tracks: EditableTrack[]; lowConfidence: boolean }> {
  const input = await preprocessImageForOcr(file);
  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        onProgress?.(Math.round(msg.progress * 100));
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    });
    const result = await worker.recognize(input, {}, { blocks: true, text: true });
    const lines = extractLinesFromPage(result.data);
    const tracks = buildTracksFromLines(lines);
    const overallConf = result.data.confidence ?? 0;
    const missingArtists = tracks.filter((t) => !t.artist).length;
    const lowConfidence = overallConf < 72 || missingArtists > Math.floor(tracks.length / 2);

    return {
      playlistTitle: 'Wrapped / Screenshot Mix',
      tracks,
      lowConfidence,
    };
  } finally {
    await worker.terminate();
  }
}
