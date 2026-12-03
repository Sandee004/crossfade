import difflib
import re
import unicodedata
from typing import Any, Optional

from config import SCORE_MATCH_THRESHOLD

# Noise keywords penalized unless present in the original source track title
NOISE_PENALTIES: tuple[tuple[str, re.Pattern[str], float], ...] = (
    ("karaoke", re.compile(r"\bkaraoke\b", re.IGNORECASE), 0.30),
    ("sped up", re.compile(r"\bsped[\s-]+up\b", re.IGNORECASE), 0.28),
    ("slowed", re.compile(r"\bslowed\b", re.IGNORECASE), 0.26),
    ("cover", re.compile(r"\bcover\b", re.IGNORECASE), 0.25),
    ("instrumental", re.compile(r"\binstrumental\b", re.IGNORECASE), 0.25),
    ("remix", re.compile(r"\bremix\b", re.IGNORECASE), 0.22),
    ("live", re.compile(r"\blive\b", re.IGNORECASE), 0.22),
)

# YouTube clutter tags stripped for clean title comparison
_YT_BRACKET_CLUTTER = re.compile(
    r"[\(\[\{]\s*(?:"
    r"official(?:\s+music)?\s+video|official\s+audio|official\s+lyric(?:s)?\s+video|"
    r"official\s+visualizer|lyric(?:s)?\s+video|lyrics?|audio(?:\s+only)?|"
    r"music\s+video|visualizer|video\s+oficial|audio\s+oficial|clip\s+officiel|"
    r"full\s+(?:song|audio|video)|hq\s*remaster(?:ed)?|remaster(?:ed)?(?:\s+\d{4})?|"
    r"4k|uhd|hd|hq|mv|m/v|explicit|clean(?:\s+version)?"
    r")\s*[\)\]\}]",
    re.IGNORECASE,
)

_YT_TRAILING_CLUTTER = re.compile(
    r"(?:\s*[-|//]+\s*(?:official(?:\s+music)?\s+video|official\s+audio|"
    r"official\s+visualizer|lyrics?|audio|music\s+video|visualizer|4k|uhd|hd|hq|mv|m/v))+\s*$",
    re.IGNORECASE,
)

_FEAT_BRACKET_RE = re.compile(
    r"[\(\[\{]\s*(?:feat\.?|ft\.?|featuring|with)\s+[^\)\]\}]*[\)\]\}]",
    re.IGNORECASE,
)

_FEAT_INLINE_RE = re.compile(
    r"\s+(?:feat\.?|ft\.?|featuring)\s+.+$",
    re.IGNORECASE,
)

_REMASTER_SUFFIX_RE = re.compile(
    r"(?:\s*[-–—]\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?"
    r"|\s*[\(\[]\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?\s*[\)\]])",
    re.IGNORECASE,
)

_CHANNEL_NOISE_RE = re.compile(
    r"(?:\s*-\s*topic|\s+vevo|\s+official)$",
    re.IGNORECASE,
)

_ARTIST_SPLIT_RE = re.compile(
    r"\s*(?:,|&|\band\b|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bx\b)\s*",
    re.IGNORECASE,
)

_PUNCTUATION_RE = re.compile(r"[^\w\s]")
_WHITESPACE_RE = re.compile(r"\s+")
_TITLE_SEPARATOR_RE = re.compile(r"\s+(?:-|–|—)\s+")


def format_duration(seconds: Optional[int]) -> str:
    """Format duration in seconds as M:SS."""
    if seconds is None or seconds < 0:
        return ""
    mins, secs = divmod(int(seconds), 60)
    return f"{mins}:{secs:02d}"


def _ascii_fold(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text or "")
    return "".join(ch for ch in normalized if not unicodedata.combining(ch))


def normalize_text(text: str) -> str:
    """Lowercase, ASCII-fold, remove punctuation, and collapse whitespace."""
    folded = _ascii_fold(text).lower()
    no_punct = _PUNCTUATION_RE.sub(" ", folded)
    return _WHITESPACE_RE.sub(" ", no_punct).strip()


def extract_primary_artist(artist: str) -> str:
    """Extract the primary artist name from a combined artist string."""
    if not artist:
        return ""
    cleaned = _CHANNEL_NOISE_RE.sub("", artist).strip()
    parts = [p.strip() for p in _ARTIST_SPLIT_RE.split(cleaned) if p.strip()]
    return parts[0] if parts else cleaned


def split_artists(artist: str) -> list[str]:
    """Split a multi-artist string into individual artist names."""
    if not artist:
        return []
    cleaned = _CHANNEL_NOISE_RE.sub("", artist).strip()
    return [p.strip() for p in _ARTIST_SPLIT_RE.split(cleaned) if p.strip()]


def clean_youtube_clutter(title: str) -> str:
    """Strip common YouTube clutter ([Official Video], (Lyrics), 4K, HD, MV, etc.)."""
    if not title:
        return ""
    cleaned = _YT_BRACKET_CLUTTER.sub(" ", title)
    cleaned = _YT_TRAILING_CLUTTER.sub("", cleaned)
    cleaned = re.sub(r"[\(\[\{]\s*[\)\]\}]", " ", cleaned)
    cleaned = re.sub(r"\b(?:4k|uhd|hd|hq|mv|m/v)\b", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*[-–—|]+\s*$", "", cleaned)
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


def clean_title_for_matching(title: str) -> str:
    """Clean track title for deterministic similarity comparison."""
    if not title:
        return ""
    cleaned = clean_youtube_clutter(title)
    cleaned = _REMASTER_SUFFIX_RE.sub("", cleaned)
    cleaned = _FEAT_BRACKET_RE.sub("", cleaned)
    cleaned = _FEAT_INLINE_RE.sub("", cleaned)
    return normalize_text(cleaned)


def clean_title_for_search(title: str) -> str:
    """Produce a readable, punctuation-light title suitable for YouTube search queries."""
    if not title:
        return ""
    cleaned = clean_youtube_clutter(title)
    cleaned = _REMASTER_SUFFIX_RE.sub("", cleaned)
    cleaned = _FEAT_BRACKET_RE.sub("", cleaned)
    cleaned = _FEAT_INLINE_RE.sub("", cleaned)
    cleaned = re.sub(r"[\(\)\[\]\{\}]", " ", cleaned)
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


def build_cache_key(artist: str, title: str) -> str:
    """Build deterministic SQLite cache key like 'burna boy::last last'."""
    primary = normalize_text(extract_primary_artist(artist))
    clean_title = clean_title_for_matching(title)
    return f"{primary}::{clean_title}"


def _string_similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    seq_ratio = difflib.SequenceMatcher(None, a, b).ratio()

    tokens_a = set(a.split())
    tokens_b = set(b.split())
    if tokens_a and tokens_b:
        jaccard = len(tokens_a & tokens_b) / len(tokens_a | tokens_b)
        containment = len(tokens_a & tokens_b) / min(len(tokens_a), len(tokens_b))
        token_score = 0.6 * jaccard + 0.4 * containment
    else:
        token_score = 0.0

    return max(seq_ratio, 0.5 * seq_ratio + 0.5 * token_score)


def _strip_artist_prefix_from_title(candidate_title: str, artist_names: list[str]) -> str:
    """If candidate_title is formatted 'Artist - Title', extract the 'Title' segment."""
    parts = _TITLE_SEPARATOR_RE.split(clean_youtube_clutter(candidate_title), maxsplit=1)
    if len(parts) != 2:
        return candidate_title
    left_norm = normalize_text(parts[0])
    for artist in artist_names:
        art_norm = normalize_text(artist)
        if art_norm and (art_norm in left_norm or left_norm in art_norm):
            return parts[1].strip()
    return candidate_title


def _compute_title_similarity(
    source_title: str,
    candidate_title: str,
    artist_hints: list[str],
) -> float:
    """Return title similarity in [0.0, 1.0]."""
    clean_src = clean_title_for_matching(source_title)
    clean_cand_full = clean_title_for_matching(candidate_title)
    stripped_cand = clean_title_for_matching(
        _strip_artist_prefix_from_title(candidate_title, artist_hints)
    )
    return max(
        _string_similarity(clean_src, clean_cand_full),
        _string_similarity(clean_src, stripped_cand),
    )


def _compute_artist_ratio(
    source_primary_artist: str,
    source_all_artists: list[str],
    candidate_title: str,
    candidate_channel: str,
    candidate_artists: Optional[list[str]] = None,
) -> tuple[float, bool]:
    """
    Compute normalized Artist Match ratio in [0.0, 1.0].

    Returns (ratio, is_topic_or_verified_artist_channel).
    """
    primary_norm = normalize_text(source_primary_artist)
    if not primary_norm:
        return 0.0, False

    raw_channel_lower = (candidate_channel or "").lower()
    is_topic_channel = raw_channel_lower.endswith("- topic") or " - topic" in raw_channel_lower
    clean_channel_norm = normalize_text(_CHANNEL_NOISE_RE.sub("", candidate_channel or ""))
    cand_title_norm = normalize_text(candidate_title)

    cand_artist_norms = [normalize_text(a) for a in (candidate_artists or []) if normalize_text(a)]
    if clean_channel_norm and clean_channel_norm not in cand_artist_norms:
        cand_artist_norms.append(clean_channel_norm)

    # Full points if primary artist appears in the YouTube channel name
    for cand_art in cand_artist_norms:
        if primary_norm == cand_art or primary_norm in cand_art or cand_art in primary_norm:
            return 1.0, is_topic_channel or (primary_norm == cand_art)

    best_art_sim = max(
        (_string_similarity(primary_norm, cand_art) for cand_art in cand_artist_norms),
        default=0.0,
    )
    if best_art_sim >= 0.85:
        return best_art_sim, is_topic_channel

    # Strong partial if primary artist appears inside the candidate video title
    if primary_norm in cand_title_norm:
        return 0.85, False

    # Featured/secondary artists
    for alt_artist in source_all_artists:
        alt_norm = normalize_text(alt_artist)
        if not alt_norm:
            continue
        if any(alt_norm in cand_art or cand_art in alt_norm for cand_art in cand_artist_norms):
            return 0.60, False
        if alt_norm in cand_title_norm:
            return 0.50, False

    return max(best_art_sim - 0.3, 0.0) if best_art_sim > 0.5 else 0.0, False


def _compute_duration_score(source_sec: int, candidate_sec: Optional[int]) -> float:
    """
    Compute Duration Proximity score (+0.20 max) when source duration is known.

    Within ±5s -> +0.20
    Within ±15s -> +0.10
    16-45s -> partial decay
    Off by >45s (or unknown candidate duration) -> 0.0
    """
    if candidate_sec is None or candidate_sec <= 0:
        return 0.0

    delta = abs(int(source_sec) - int(candidate_sec))
    if delta <= 5:
        return 0.20
    if delta <= 15:
        return 0.10
    if delta <= 45:
        return round(0.06 * (1.0 - (delta - 15) / 30.0), 4)
    return 0.0


def _compute_bonus_score(
    candidate_title: str,
    candidate_channel: str,
    exact_channel_match: bool,
) -> float:
    """Compute Channel Quality Bonus (+0.10 max) for official audio, Topic, or verified artist."""
    title_lower = (candidate_title or "").lower()
    channel_lower = (candidate_channel or "").lower()

    is_topic = "- topic" in channel_lower
    is_official_audio = "official audio" in title_lower or "provided to youtube by" in title_lower
    is_official_channel = (
        "vevo" in channel_lower
        or "official" in channel_lower
        or exact_channel_match
    )
    is_official_video = "official video" in title_lower or "official music video" in title_lower

    if is_topic or is_official_audio:
        return 0.10
    if is_official_channel and is_official_video:
        return 0.08
    if is_official_channel or is_official_video:
        return 0.06
    return 0.0


def _compute_noise_penalty(
    raw_source_title: str,
    raw_candidate_title: str,
    raw_candidate_channel: str = "",
) -> float:
    """
    Subtract points (-0.15 to -0.30) if the YouTube candidate contains
    live, remix, cover, karaoke, sped up, slowed, or instrumental
    unless that exact word was in the input song title.
    """
    penalty = 0.0
    cand_haystack = f"{raw_candidate_title or ''} {raw_candidate_channel or ''}"

    for label, pattern, weight in NOISE_PENALTIES:
        if pattern.search(raw_source_title or ""):
            continue
        if pattern.search(raw_candidate_title or ""):
            penalty += weight
        elif label in ("karaoke", "cover") and pattern.search(cand_haystack):
            penalty += weight * 0.8

    return min(penalty, 0.30)


def score_candidate(
    *,
    source_title: str,
    source_primary_artist: str,
    source_all_artists: Optional[list[str]] = None,
    source_duration_sec: Optional[int] = None,
    candidate_title: str,
    candidate_channel: str,
    candidate_artists: Optional[list[str]] = None,
    candidate_duration_sec: Optional[int] = None,
) -> float:
    """
    Deterministic scoring algorithm (0.0 to 1.0) per Crossfade V2 spec:

    When source duration is known (Spotify links):
      Title Match (+0.40) + Artist Match (+0.30) + Duration Proximity (+0.20)
      + Channel Bonus (+0.10) - Noise Penalties (-0.15 to -0.30)

    When source duration is absent (Wrapped / Screenshots):
      Title Match (+0.50) + Artist Match (+0.40)
      + Channel Bonus (+0.10) - Noise Penalties (-0.15 to -0.30)
    """
    all_artists = source_all_artists or ([source_primary_artist] if source_primary_artist else [])
    artist_hints = list(dict.fromkeys([source_primary_artist, *all_artists, *(candidate_artists or [])]))
    artist_hints = [a for a in artist_hints if a]

    title_sim = _compute_title_similarity(source_title, candidate_title, artist_hints)
    artist_ratio, exact_channel_match = _compute_artist_ratio(
        source_primary_artist=source_primary_artist,
        source_all_artists=all_artists,
        candidate_title=candidate_title,
        candidate_channel=candidate_channel,
        candidate_artists=candidate_artists,
    )

    has_duration = source_duration_sec is not None and source_duration_sec > 0
    if has_duration:
        title_score = 0.40 * title_sim
        artist_score = 0.30 * artist_ratio
        duration_score = _compute_duration_score(int(source_duration_sec), candidate_duration_sec)
    else:
        # Screenshot mode: redistribute 0.20 duration weight across Title (+0.50) and Artist (+0.40)
        title_score = 0.50 * title_sim
        artist_score = 0.40 * artist_ratio
        duration_score = 0.0

    bonus_score = _compute_bonus_score(
        candidate_title=candidate_title,
        candidate_channel=candidate_channel,
        exact_channel_match=exact_channel_match,
    )
    penalty = _compute_noise_penalty(
        raw_source_title=source_title,
        raw_candidate_title=candidate_title,
        raw_candidate_channel=candidate_channel,
    )

    total = title_score + artist_score + duration_score + bonus_score - penalty
    clamped = max(0.0, min(1.0, total))
    return round(clamped, 4)


def classify_score(score: float) -> str:
    """Decision threshold: >= 0.75 -> matched; < 0.75 -> needs_review."""
    return "matched" if score >= SCORE_MATCH_THRESHOLD else "needs_review"


def rank_candidates(
    *,
    source_title: str,
    source_primary_artist: str,
    source_all_artists: Optional[list[str]],
    source_duration_sec: Optional[int],
    candidates: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Score a list of raw YouTube candidates and return sorted descending."""
    scored: list[dict[str, Any]] = []
    for cand in candidates:
        s = score_candidate(
            source_title=source_title,
            source_primary_artist=source_primary_artist,
            source_all_artists=source_all_artists,
            source_duration_sec=source_duration_sec,
            candidate_title=cand.get("title", ""),
            candidate_channel=cand.get("channel", ""),
            candidate_artists=cand.get("artists"),
            candidate_duration_sec=cand.get("duration_sec"),
        )
        item = dict(cand)
        item["score"] = s
        scored.append(item)

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored
