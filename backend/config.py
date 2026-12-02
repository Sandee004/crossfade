import os
import secrets
import subprocess
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent

if (BASE_DIR / ".env").exists():
    load_dotenv(BASE_DIR / ".env", override=True)
elif (ROOT_DIR / ".env").exists():
    load_dotenv(ROOT_DIR / ".env", override=True)
else:
    load_dotenv()

# ------------------------------
# Core Crossfade Settings
# ------------------------------
APP_NAME = "Crossfade"
APP_VERSION = "1.0.0"

SCORE_MATCH_THRESHOLD = float(os.getenv("SCORE_MATCH_THRESHOLD", "0.75"))
YT_GUEST_CHUNK_SIZE = int(os.getenv("YT_GUEST_CHUNK_SIZE", "50"))
SPOTIFY_BATCH_SIZE = int(os.getenv("SPOTIFY_BATCH_SIZE", "100"))
YT_SEARCH_DELAY_MIN = float(os.getenv("YT_SEARCH_DELAY_MIN", "0.5"))
YT_SEARCH_DELAY_MAX = float(os.getenv("YT_SEARCH_DELAY_MAX", "1.2"))
YT_SEARCH_CANDIDATES = int(os.getenv("YT_SEARCH_CANDIDATES", "5"))
TOP_CANDIDATES_LIMIT = int(os.getenv("TOP_CANDIDATES_LIMIT", "3"))

# ------------------------------
# Spotify API & OAuth 2.0
# ------------------------------
SPOTIFY_CLIENT_ID = os.getenv("SPOTIFY_CLIENT_ID", "3e45408b822b46f985dbabc116d3fda2")
SPOTIFY_CLIENT_SECRET = os.getenv("SPOTIFY_CLIENT_SECRET", "6b1f0f5f3db5465fbb4d31eeb311bbdd")
SPOTIFY_REDIRECT_URI = os.getenv(
    "SPOTIFY_REDIRECT_URI", "http://127.0.0.1:8000/auth/spotify/callback"
)

# ------------------------------
# Google / YouTube Data API v3 OAuth 2.0
# ------------------------------
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI = os.getenv(
    "GOOGLE_REDIRECT_URI", "http://127.0.0.1:8000/auth/google/callback"
)

# ------------------------------
# Session / Frontend URLs
# ------------------------------
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")
SESSION_SECRET = os.getenv("SESSION_SECRET") or secrets.token_urlsafe(32)
SESSION_COOKIE_NAME = "crossfade_sid"

# ------------------------------
# Frontend build configuration
# ------------------------------
FRONTEND_DIR = os.path.normpath(os.path.join(str(BASE_DIR), "../frontend"))
SRC_DIR = os.path.join(FRONTEND_DIR, "src")
DIST_DIR = os.path.join(FRONTEND_DIR, "dist")
AUTO_BUILD_FRONTEND = os.getenv("AUTO_BUILD_FRONTEND", "false").lower() in {
    "1",
    "true",
    "yes",
}


def latest_modified_time(path: str) -> float:
    """Recursively find the latest modification time in a directory."""
    latest_time = 0.0
    for root, _, files in os.walk(path):
        for f in files:
            try:
                latest_time = max(latest_time, os.path.getmtime(os.path.join(root, f)))
            except FileNotFoundError:
                continue
    return latest_time


def frontend_needs_rebuild() -> bool:
    """Return True if src files are newer than dist files or dist is missing."""
    if not os.path.exists(DIST_DIR) or not os.listdir(DIST_DIR):
        return True
    if not os.path.exists(SRC_DIR):
        return False

    src_time = latest_modified_time(SRC_DIR)
    dist_time = latest_modified_time(DIST_DIR)
    return src_time > dist_time


def build_frontend():
    """Build frontend if it's outdated and AUTO_BUILD_FRONTEND is enabled."""
    if not AUTO_BUILD_FRONTEND or not os.path.exists(FRONTEND_DIR):
        return

    try:
        if frontend_needs_rebuild():
            print("Detected frontend changes — rebuilding...")
            subprocess.run("npm run build", cwd=FRONTEND_DIR, shell=True, check=True)
            print("Frontend rebuilt successfully.")
        else:
            print("Frontend is up to date.")
    except (subprocess.CalledProcessError, FileNotFoundError) as e:
        print("Frontend build failed:", e)
