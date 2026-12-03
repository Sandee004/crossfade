import asyncio
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

_TEST_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TEST_DB.close()
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_TEST_DB.name}"
os.environ["YT_SEARCH_DELAY_MIN"] = "0.0"
os.environ["YT_SEARCH_DELAY_MAX"] = "0.0"

BACKEND_DIR = str(Path(__file__).resolve().parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from database import AsyncSessionLocal, Base, engine  # noqa: E402
from main import app  # noqa: E402
from models import ConversionJob, JobTrack, OAuthToken, TrackCache  # noqa: E402
from scoring import (  # noqa: E402
    build_cache_key,
    classify_score,
    clean_youtube_clutter,
    score_candidate,
)
import spotify_client  # noqa: E402
import vision_client  # noqa: E402
import youtube_client  # noqa: E402

# Minimal valid 1x1 PNG bytes
_TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc`\x00\x00"
    b"\x00\x02\x00\x01\xe2!\xbc3\x00\x00\x00\x00IEND\xaeB`\x82"
)


class ScoringTests(unittest.TestCase):
    def test_exact_studio_match_with_duration_scores_high(self):
        score = score_candidate(
            source_title="Last Last",
            source_primary_artist="Burna Boy",
            source_all_artists=["Burna Boy"],
            source_duration_sec=172,
            candidate_title="Burna Boy - Last Last [Official Audio]",
            candidate_channel="Burna Boy - Topic",
            candidate_duration_sec=172,
        )
        self.assertGreaterEqual(score, 0.95)
        self.assertEqual(classify_score(score), "matched")

    def test_screenshot_mode_redistributes_weights_without_duration(self):
        # When source_duration_sec is None (screenshot), Title=0.50 + Artist=0.40 + Bonus=0.10 = 1.00
        score = score_candidate(
            source_title="MMS",
            source_primary_artist="Asake",
            source_all_artists=["Asake", "Wizkid"],
            source_duration_sec=None,
            candidate_title="Asake, Wizkid - MMS (Official Audio)",
            candidate_channel="Asake - Topic",
            candidate_duration_sec=219,
        )
        self.assertGreaterEqual(score, 0.95)
        self.assertEqual(classify_score(score), "matched")

    def test_noise_penalty_flags_live_slowed_remix_karaoke(self):
        base_kwargs = dict(
            source_title="Joha",
            source_primary_artist="Asake",
            source_all_artists=["Asake"],
            source_duration_sec=148,
            candidate_channel="Asake - Topic",
            candidate_duration_sec=148,
        )
        for noisy_title in (
            "Asake - Joha (Live at O2 Brixton)",
            "Asake - Joha (Slowed + Reverb)",
            "Asake - Joha (Remix)",
            "Asake - Joha (Karaoke Version)",
            "Asake - Joha (Sped Up)",
            "Asake - Joha (Instrumental)",
            "Asake - Joha (Acoustic Cover)",
        ):
            score = score_candidate(candidate_title=noisy_title, **base_kwargs)
            self.assertLess(score, 0.75, f"Expected {noisy_title} < 0.75, got {score}")
            self.assertEqual(classify_score(score), "needs_review")

    def test_noise_word_in_original_title_not_penalized(self):
        score = score_candidate(
            source_title="Hotel California (Live)",
            source_primary_artist="Eagles",
            source_all_artists=["Eagles"],
            source_duration_sec=432,
            candidate_title="Eagles - Hotel California (Live on MTV)",
            candidate_channel="Eagles - Topic",
            candidate_duration_sec=433,
        )
        self.assertGreaterEqual(score, 0.75)

    def test_duration_gap_over_45s_gets_zero_duration_points(self):
        close = score_candidate(
            source_title="Essence (feat. Tems)",
            source_primary_artist="Wizkid",
            source_duration_sec=249,
            candidate_title="Wizkid - Essence (Official Audio)",
            candidate_channel="Wizkid",
            candidate_duration_sec=250,
        )
        far = score_candidate(
            source_title="Essence (feat. Tems)",
            source_primary_artist="Wizkid",
            source_duration_sec=249,
            candidate_title="Wizkid - Essence (Official Audio)",
            candidate_channel="Wizkid",
            candidate_duration_sec=420,
        )
        self.assertAlmostEqual(close - far, 0.20, places=2)

    def test_guest_watch_links_chunked_at_50_with_both_urls(self):
        ids = [f"vid{i:03d}" for i in range(120)]
        links = youtube_client.build_guest_watch_links(ids)
        self.assertEqual(len(links), 3)
        self.assertEqual(links[0]["part"], 1)
        self.assertEqual(links[0]["track_count"], 50)
        self.assertEqual(links[1]["track_count"], 50)
        self.assertEqual(links[2]["track_count"], 20)
        self.assertTrue(links[0]["yt_music_url"].startswith("https://music.youtube.com/watch_videos?video_ids="))
        self.assertTrue(links[0]["youtube_url"].startswith("https://www.youtube.com/watch_videos?video_ids="))
        self.assertEqual(clean_youtube_clutter("Burna Boy - Last Last [Official Video] (4K) HD MV"), "Burna Boy - Last Last")
        self.assertEqual(build_cache_key("Burna Boy", "Last Last"), "burna boy::last last")


class BackendEndpointTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        async def _reset_db():
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.drop_all)
                await conn.run_sync(Base.metadata.create_all)

        asyncio.run(_reset_db())

    @classmethod
    def tearDownClass(cls):
        asyncio.run(engine.dispose())
        if os.path.exists(_TEST_DB.name):
            os.unlink(_TEST_DB.name)

    def test_health_and_auth_status(self):
        with TestClient(app) as client:
            res = client.get("/health")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json()["status"], "ok")

            auth_res = client.get("/auth/status")
            self.assertEqual(auth_res.status_code, 200)
            body = auth_res.json()
            self.assertFalse(body["google"]["connected"])
            self.assertIn("gemini_configured", body)

    def test_spotify_embed_preview_convert_stream_swap_export_and_archive(self):
        fake_embed_html = """
        <html><body>
        <script id="__NEXT_DATA__" type="application/json">
        {"props":{"pageProps":{"state":{"data":{"entity":{
            "name":"Lagos After Hours",
            "subtitle":"Sandee",
            "coverArt":{"sources":[{"url":"https://example.com/cover.jpg"}]},
            "trackList":[
                {"title":"Last Last","subtitle":"Burna Boy","duration":172000},
                {"title":"Joha","subtitle":"Asake","duration":148000}
            ]
        }}}}}}
        </script>
        </body></html>
        """

        class FakeEmbedResp:
            status_code = 200
            text = fake_embed_html

        class FakeAsyncClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def get(self, *args, **kwargs):
                return FakeEmbedResp()

        async def fake_yt_search(query: str, limit: int = 5):
            if "Last Last" in query:
                return [
                    {
                        "id": "421w1j87fEM",
                        "title": "Burna Boy - Last Last [Official Audio]",
                        "channel": "Burna Boy - Topic",
                        "artists": ["Burna Boy - Topic"],
                        "duration_sec": 172,
                        "duration": "2:52",
                        "url": "https://www.youtube.com/watch?v=421w1j87fEM",
                    }
                ]
            return [
                {
                    "id": "live123",
                    "title": "Asake - Joha (Live at O2 Brixton)",
                    "channel": "Live Sessions",
                    "artists": ["Live Sessions"],
                    "duration_sec": 252,
                    "duration": "4:12",
                    "url": "https://www.youtube.com/watch?v=live123",
                },
                {
                    "id": "studio999",
                    "title": "Asake - Joha (Official Audio)",
                    "channel": "Asake - Topic",
                    "artists": ["Asake - Topic"],
                    "duration_sec": 148,
                    "duration": "2:28",
                    "url": "https://www.youtube.com/watch?v=studio999",
                },
            ]

        with (
            patch.object(spotify_client.httpx, "AsyncClient", FakeAsyncClient),
            patch.object(youtube_client, "search_youtube_tracks", AsyncMock(side_effect=fake_yt_search)),
            TestClient(app) as client,
        ):
            bad_prev = client.post("/api/preview", json={"url": "https://example.com/not-a-playlist"})
            self.assertEqual(bad_prev.status_code, 400)

            prev = client.post(
                "/api/preview",
                json={"url": "https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd"},
            )
            self.assertEqual(prev.status_code, 200)
            self.assertEqual(prev.json()["title"], "Lagos After Hours")
            self.assertEqual(prev.json()["track_count"], 2)
            self.assertEqual(len(prev.json()["tracks"]), 2)

            conv = client.post(
                "/api/convert",
                json={
                    "source_type": "spotify_link",
                    "url": "https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd",
                },
            )
            self.assertEqual(conv.status_code, 200)
            job_id = conv.json()["job_id"]

            sse_events = []
            with client.stream("GET", f"/api/convert/{job_id}/stream") as stream_resp:
                self.assertEqual(stream_resp.status_code, 200)
                for line in stream_resp.iter_lines():
                    if line.startswith("data: "):
                        sse_events.append(json.loads(line[6:]))

            track_events = [e for e in sse_events if e["event"] == "track"]
            complete_events = [e for e in sse_events if e["event"] == "complete"]
            self.assertEqual(len(track_events), 2)
            self.assertEqual(len(complete_events), 1)
            self.assertEqual(track_events[0]["matched_id"], "421w1j87fEM")

            # Verify /api/jobs archive listing includes this run
            archive = client.get("/api/jobs").json()
            self.assertTrue(any(j["job_id"] == job_id for j in archive))

            # Flag track 1 to test /swap and cache refresh
            async def _flag_track():
                async with AsyncSessionLocal() as db:
                    tr = (
                        await db.execute(
                            select(JobTrack).where(JobTrack.job_id == job_id, JobTrack.track_index == 1)
                        )
                    ).scalar_one()
                    tr.status = "needs_review"
                    tr.matched_id = "live123"
                    await db.commit()

            asyncio.run(_flag_track())

            swap_res = client.post(
                f"/api/convert/{job_id}/swap",
                json={"track_index": 1, "matched_id": "studio999"},
            )
            self.assertEqual(swap_res.status_code, 200)
            self.assertEqual(swap_res.json()["matched_id"], "studio999")

            # Guest export returns both YouTube Music & YouTube URLs
            exp = client.post(f"/api/convert/{job_id}/export", json={"mode": "guest"})
            self.assertEqual(exp.status_code, 200)
            self.assertIn("music.youtube.com/watch_videos?video_ids=421w1j87fEM,studio999", exp.json()["yt_music_url"])
            self.assertIn("www.youtube.com/watch_videos?video_ids=421w1j87fEM,studio999", exp.json()["youtube_url"])

            async def _check_cache():
                async with AsyncSessionLocal() as db:
                    return await db.get(TrackCache, "asake::joha")

            cached = asyncio.run(_check_cache())
            self.assertIsNotNone(cached)
            self.assertEqual(cached.youtube_video_id, "studio999")

    def test_preview_image_gemini_vision_and_screenshot_conversion(self):
        class FakeGeminiResp:
            status_code = 200
            text = "{}"

            def json(self):
                return {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": json.dumps(
                                            {
                                                "playlist_title": "My 2026 Wrapped",
                                                "tracks": [
                                                    {"title": "MMS", "artist": "Asake & Wizkid"},
                                                    {"title": "Ozeba", "artist": "Rema"},
                                                ],
                                            }
                                        )
                                    }
                                ]
                            }
                        }
                    ]
                }

        class FakeGeminiClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def post(self, *args, **kwargs):
                return FakeGeminiResp()

        async def fake_yt_search(query: str, limit: int = 5):
            return [
                {
                    "id": "yt_mms_1" if "MMS" in query else "yt_ozeba_1",
                    "title": query,
                    "channel": "Asake - Topic" if "MMS" in query else "Rema - Topic",
                    "artists": ["Asake - Topic" if "MMS" in query else "Rema - Topic"],
                    "duration_sec": 200,
                    "duration": "3:20",
                    "url": "https://www.youtube.com/watch?v=yt_id",
                }
            ]

        with TestClient(app) as client:
            # Missing GEMINI_API_KEY returns 503 cleanly
            with patch.object(vision_client, "GEMINI_API_KEY", ""):
                missing_key = client.post(
                    "/api/preview-image",
                    files={"file": ("wrapped.png", _TINY_PNG, "image/png")},
                )
                self.assertEqual(missing_key.status_code, 503)

            # Unsupported format returns 400
            bad_fmt = client.post(
                "/api/preview-image",
                files={"file": ("notes.txt", b"hello world", "text/plain")},
            )
            self.assertEqual(bad_fmt.status_code, 400)

            # Valid screenshot upload extracts songs cleanly
            with (
                patch.object(vision_client, "GEMINI_API_KEY", "test-key"),
                patch.object(vision_client.httpx, "AsyncClient", FakeGeminiClient),
            ):
                img_res = client.post(
                    "/api/preview-image",
                    files={"file": ("wrapped.png", _TINY_PNG, "image/png")},
                )
                self.assertEqual(img_res.status_code, 200)
                data = img_res.json()
                self.assertEqual(data["playlist_title"], "My 2026 Wrapped")
                self.assertEqual(data["track_count"], 2)

            # Convert edited screenshot tracks
            with patch.object(youtube_client, "search_youtube_tracks", AsyncMock(side_effect=fake_yt_search)):
                conv = client.post(
                    "/api/convert",
                    json={
                        "source_type": "screenshot",
                        "playlist_name": data["playlist_title"],
                        "tracks": data["tracks"],
                    },
                )
                self.assertEqual(conv.status_code, 200)
                job_id = conv.json()["job_id"]

                events = []
                with client.stream("GET", f"/api/convert/{job_id}/stream") as stream_resp:
                    for line in stream_resp.iter_lines():
                        if line.startswith("data: "):
                            events.append(json.loads(line[6:]))

                self.assertTrue(any(e["event"] == "complete" for e in events))

    def test_resume_and_google_oauth_connected_export(self):
        async def _seed():
            async with AsyncSessionLocal() as db:
                db.add(
                    ConversionJob(
                        job_id="resume-v2-1",
                        source_type="screenshot",
                        playlist_name="Resumed Wrapped",
                        status="failed",
                        total_tracks=2,
                        processed_tracks=1,
                        error_message="Interrupted",
                    )
                )
                db.add(
                    JobTrack(
                        job_id="resume-v2-1",
                        track_index=0,
                        source_title="Last Last",
                        source_artist="Burna Boy",
                        matched_id="421w1j87fEM",
                        confidence=0.98,
                        status="matched",
                        candidates_json="[]",
                    )
                )
                db.add(
                    JobTrack(
                        job_id="resume-v2-1",
                        track_index=1,
                        source_title="Nightcall",
                        source_artist="Kavinsky",
                        status="pending",
                    )
                )
                db.add(
                    OAuthToken(
                        session_id="google-sess-1",
                        provider="google",
                        access_token="fake-google-token",
                        account_id="UC123",
                        account_name="My Channel",
                    )
                )
                await db.commit()

        asyncio.run(_seed())

        async def fake_yt_search(query: str, limit: int = 5):
            return [
                {
                    "id": "MV_3Dpw-BRY",
                    "title": "Kavinsky - Nightcall (Official Audio)",
                    "channel": "Kavinsky - Topic",
                    "artists": ["Kavinsky - Topic"],
                    "duration_sec": 258,
                    "duration": "4:18",
                    "url": "https://www.youtube.com/watch?v=MV_3Dpw-BRY",
                }
            ]

        fake_yt_created = {
            "playlist_id": "PL_NEW_1",
            "playlist_url": "https://music.youtube.com/playlist?list=PL_NEW_1",
            "youtube_url": "https://www.youtube.com/playlist?list=PL_NEW_1",
            "yt_music_url": "https://music.youtube.com/playlist?list=PL_NEW_1",
            "added_count": 2,
            "skipped_count": 0,
        }

        with (
            patch.object(youtube_client, "search_youtube_tracks", AsyncMock(side_effect=fake_yt_search)),
            patch.object(youtube_client, "create_youtube_playlist", AsyncMock(return_value=fake_yt_created)),
            TestClient(app) as client,
        ):
            res = client.post("/api/convert/resume-v2-1/resume")
            self.assertEqual(res.status_code, 200)

            events = []
            with client.stream("GET", "/api/convert/resume-v2-1/stream") as stream_resp:
                for line in stream_resp.iter_lines():
                    if line.startswith("data: "):
                        events.append(json.loads(line[6:]))
            self.assertTrue(any(e["event"] == "complete" for e in events))

            exp = client.post(
                "/api/convert/resume-v2-1/export",
                json={"mode": "connected"},
                headers={"X-Session-Id": "google-sess-1"},
            )
            self.assertEqual(exp.status_code, 200)
            self.assertEqual(exp.json()["yt_music_url"], "https://music.youtube.com/playlist?list=PL_NEW_1")
            self.assertEqual(exp.json()["youtube_url"], "https://www.youtube.com/playlist?list=PL_NEW_1")

            with (
                patch("main.GOOGLE_CLIENT_ID", "g-client"),
                patch("main.GOOGLE_CLIENT_SECRET", "g-secret"),
            ):
                g_redir = client.get("/auth/google", follow_redirects=False)
                self.assertEqual(g_redir.status_code, 302)
                self.assertIn("accounts.google.com/o/oauth2/v2/auth", g_redir.headers["location"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
