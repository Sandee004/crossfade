# Crossfade

Turn **public Spotify playlist links** and **music recap screenshots** (Spotify Wrapped, Apple Music Replay, IG Stories) into playable **YouTube & YouTube Music playlists**—with zero forced signup.

## Why I Built This

This project was inspired by **Wrapped season** and being a **music addict**. I'm always open to trying new tunes, but eventually I ran out of songs—and let's be honest, people don't just share playlists randomly. Every December though, everyone posts their Wrapped cards and top songs everywhere. So I thought: *why not turn those links and screenshots straight into a playable playlist?*

Built for me and friends with love.

*(I would have done **YouTube → Spotify** as well for Spotify users, but Spotify said I need a Spotify Premium account for their developer API—so Crossfade focuses 100% on shipping great YouTube & YouTube Music playlists for everyone.)*

## What It Does

- **Spotify Link → YouTube**: Paste any public Spotify playlist URL. Crossfade reads the tracklist directly from Spotify's embed page (no Spotify API key needed) and matches each song on YouTube.
- **Wrapped / Screenshot → YouTube**: Drop, upload, or `Cmd+V` paste a screenshot of a Wrapped card, Apple Replay, or IG Story. Vision AI extracts the songs (with automatic browser OCR fallback), lets you edit or tweak any track, and matches them on YouTube.
- **Smart Studio Matching**: Scores candidates by title, artist, duration, and channel quality while filtering out random live covers, slowed/sped-up edits, and karaoke versions—flagging anything uncertain for a 1-click swap.
- **Play Instantly or Save**:
  - **Guest Mode**: Get instant-play YouTube links right away (auto-split into 50-song parts for big playlists).
  - **Google Connected**: Sign in with Google to save the playlist straight to your YouTube / YouTube Music library.

## Quick Start

### 1. Backend
```bash
cd backend
python3 -m venv ../.venv
../.venv/bin/pip install -r requirements.txt
../.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Optional keys in `backend/.env`:
- **Screenshot AI extraction** (free tiers, add any combination for automatic fallback):
  - `GEMINI_API_KEY` (Google AI Studio)
  - `OPENROUTER_API_KEY` (OpenRouter free vision models)
  - `GROQ_API_KEY` (Groq Llama 4 Scout)
  - `CLOUDFLARE_ACCOUNT_ID` & `CLOUDFLARE_API_TOKEN` (Cloudflare Workers AI)
- **Save directly to YouTube Library** (optional—Guest Mode works without it):
  - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (Google Cloud OAuth 2.0, redirect URI `http://127.0.0.1:8000/auth/google/callback`)

### 2. Frontend
```bash
cd frontend
npm install
npm run build   # served automatically by FastAPI on http://127.0.0.1:8000
# or for live dev with hot reload:
npm run dev     # http://127.0.0.1:5173
```
