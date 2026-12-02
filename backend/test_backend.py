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

import converter  # noqa: E402
from database import AsyncSessionLocal, Base, engine  # noqa: E402
from main import app  # noqa: E402
from models import ConversionJob, JobTrack, OAuthToken, TrackCache  # noqa: E402
from scoring import (  # noqa: E402
    build_cache_key,
    classify_score,
    clean_youtube_clutter,
    parse_youtube_title,
    score_candidate,
)
import spotify_client  # noqa: E402
import youtube_client  # noqa: E402


class ScoringTests(unittest.TestCase):
    def test_exact_studio_match_scores_high(self):
        score = score_candidate(
            source_title="Last Last",
            source_primary_artist="Burna Boy",
            source_all_artists=["Burna Boy"],
            source_duration_sec=172,
            candidate_title="Burna Boy - Last Last [Official Audio]",
            candidate_channel="Burna Boy - Topic",
            candidate_duration_sec=172,
            direction="spotify_to_yt",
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
            direction="spotify_to_yt",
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
            self.assertLess(score, 0.75, f"Expected {noisy_title} to fall below 0.75, got {score}")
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
            direction="spotify_to_yt",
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
            direction="spotify_to_yt",
        )
        far = score_candidate(
            source_title="Essence (feat. Tems)",
            source_primary_artist="Wizkid",
            source_duration_sec=249,
            candidate_title="Wizkid - Essence (Official Audio)",
            candidate_channel="Wizkid",
            candidate_duration_sec=420,
            direction="spotify_to_yt",
        )
        self.assertAlmostEqual(close - far, 0.20, places=2)

    def test_youtube_title_cleaning_and_cache_key(self):
        self.assertEqual(
            clean_youtube_clutter("Burna Boy - Last Last [Official Video] (4K) HD MV"),
            "Burna Boy - Last Last",
        )
        artist, title, query = parse_youtube_title(
            "Daft Punk - Veridis Quo [HQ Remaster] (Official Audio)",
            "Daft Punk - Topic",
        )
        self.assertEqual(artist, "Daft Punk")
        self.assertEqual(title, "Veridis Quo")
        self.assertEqual(query, "Veridis Quo Daft Punk")
        self.assertEqual(build_cache_key("Burna Boy", "Last Last"), "burna boy::last last")
        self.assertEqual(build_cache_key("Wizkid", "Essence (feat. Tems)"), "wizkid::essence")

    def test_guest_watch_links_chunked_at_50(self):
        ids = [f"vid{i:03d}" for i in range(120)]
        links = youtube_client.build_guest_watch_links(ids)
        self.assertEqual(len(links), 3)
        self.assertEqual(links[0]["part"], 1)
        self.assertEqual(links[0]["track_count"], 50)
        self.assertEqual(links[1]["track_count"], 50)
        self.assertEqual(links[2]["track_count"], 20)
        self.assertTrue(links[0]["url"].startswith("https://music.youtube.com/watch_videos?video_ids="))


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
            self.assertFalse(body["spotify"]["connected"])

    def test_preview_convert_stream_swap_and_export_spotify_to_yt(self):
        fake_playlist = {
            "playlist_id": "37i9dQZF1DX0XUsuxWHRQd",
            "title": "Lagos After Hours",
            "cover_url": "https://example.com/cover.jpg",
            "curator": "Sandee",
            "source_url": "https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd",
            "track_count": 2,
            "tracks": [
                {
                    "id": "t1",
                    "uri": "spotify:track:1",
                    "title": "Last Last",
                    "primary_artist": "Burna Boy",
                    "all_artists": ["Burna Boy"],
                    "duration_sec": 172,
                    "duration": "2:52",
                },
                {
                    "id": "t2",
                    "uri": "spotify:track:2",
                    "title": "Joha",
                    "primary_artist": "Asake",
                    "all_artists": ["Asake"],
                    "duration_sec": 148,
                    "duration": "2:28",
                },
            ],
        }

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
            patch.object(spotify_client, "fetch_spotify_playlist", AsyncMock(return_value=fake_playlist)),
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
            self.assertEqual(prev.json()["direction"], "spotify_to_yt")
            self.assertEqual(prev.json()["track_count"], 2)

            conv = client.post(
                "/api/convert",
                json={"url": "https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd"},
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
            self.assertEqual(track_events[0]["status"], "matched")
            self.assertEqual(track_events[0]["matched_id"], "421w1j87fEM")

            # Verify detail endpoint
            detail = client.get(f"/api/convert/{job_id}").json()
            self.assertEqual(detail["status"], "completed")
            self.assertEqual(detail["processed_tracks"], 2)

            # Force track 1 into needs_review to exercise swap endpoint & cache update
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
            self.assertEqual(swap_res.json()["status"], "matched")

            # Export guest links
            exp = client.post(f"/api/convert/{job_id}/export", json={"mode": "guest"})
            self.assertEqual(exp.status_code, 200)
            self.assertEqual(exp.json()["total_exported"], 2)
            self.assertIn("421w1j87fEM,studio999", exp.json()["links"][0]["url"])

            # Verify cache populated for Burna Boy::Last Last and swapped Asake::Joha
            async def _check_cache():
                async with AsyncSessionLocal() as db:
                    c1 = await db.get(TrackCache, "burna boy::last last")
                    c2 = await db.get(TrackCache, "asake::joha")
                    return c1, c2

            c1, c2 = asyncio.run(_check_cache())
            self.assertIsNotNone(c1)
            self.assertEqual(c1.youtube_video_id, "421w1j87fEM")
            self.assertIsNotNone(c2)
            self.assertEqual(c2.youtube_video_id, "studio999")

    def test_crash_recovery_resume_and_yt_to_spotify_export(self):
        async def _seed_partial_job():
            async with AsyncSessionLocal() as db:
                job = ConversionJob(
                    job_id="resume-job-1",
                    direction="yt_to_spotify",
                    source_url="https://www.youtube.com/playlist?list=PL123",
                    playlist_name="Analog Synths",
                    status="failed",
                    total_tracks=2,
                    processed_tracks=1,
                    error_message="Simulated crash at track 2",
                )
                db.add(job)
                db.add(
                    JobTrack(
                        job_id="resume-job-1",
                        track_index=0,
                        source_title="Resonance",
                        source_artist="HOME",
                        source_duration_sec=212,
                        matched_id="spotify:track:res1",
                        confidence=0.99,
                        status="matched",
                        candidates_json="[]",
                    )
                )
                db.add(
                    JobTrack(
                        job_id="resume-job-1",
                        track_index=1,
                        source_title="Nightcall",
                        source_artist="Kavinsky",
                        source_duration_sec=258,
                        status="pending",
                    )
                )
                db.add(
                    OAuthToken(
                        session_id="test-session-sp",
                        provider="spotify",
                        access_token="fake-sp-token",
                        account_id="user123",
                        account_name="Tester",
                    )
                )
                await db.commit()

        asyncio.run(_seed_partial_job())

        async def fake_sp_search(query: str, limit: int = 5, user_access_token=None):
            return [
                {
                    "id": "spotify:track:nightcall",
                    "title": "Nightcall",
                    "channel": "Kavinsky",
                    "artists": ["Kavinsky"],
                    "duration_sec": 258,
                    "duration": "4:18",
                    "url": "https://open.spotify.com/track/nightcall",
                }
            ]

        fake_created = {
            "playlist_id": "sp_new_1",
            "playlist_url": "https://open.spotify.com/playlist/sp_new_1",
            "added_count": 2,
            "skipped_count": 0,
        }

        with (
            patch.object(spotify_client, "search_spotify_tracks", AsyncMock(side_effect=fake_sp_search)),
            patch.object(
                spotify_client, "create_spotify_playlist", AsyncMock(return_value=fake_created)
            ) as mock_create_sp,
            TestClient(app) as client,
        ):
            res = client.post("/api/convert/resume-job-1/resume", headers={"X-Session-Id": "test-session-sp"})
            self.assertEqual(res.status_code, 200)

            events = []
            with client.stream("GET", "/api/convert/resume-job-1/stream") as stream_resp:
                for line in stream_resp.iter_lines():
                    if line.startswith("data: "):
                        events.append(json.loads(line[6:]))

            self.assertTrue(any(e["event"] == "complete" for e in events))
            detail = client.get("/api/convert/resume-job-1").json()
            self.assertEqual(detail["status"], "completed")
            self.assertEqual(detail["processed_tracks"], 2)
            self.assertEqual(detail["tracks"][1]["matched_id"], "spotify:track:nightcall")

            # Guest mode on yt_to_spotify returns 400
            guest_err = client.post("/api/convert/resume-job-1/export", json={"mode": "guest"})
            self.assertEqual(guest_err.status_code, 400)

            # Connected mode exports via Spotify API
            conn_exp = client.post(
                "/api/convert/resume-job-1/export",
                json={"mode": "connected"},
                headers={"X-Session-Id": "test-session-sp"},
            )
            self.assertEqual(conn_exp.status_code, 200)
            self.assertEqual(conn_exp.json()["playlist_url"], "https://open.spotify.com/playlist/sp_new_1")
            mock_create_sp.assert_awaited_once()

    def test_spotify_batching_at_100_and_oauth_endpoints(self):
        post_calls = []

        class FakeResp:
            def __init__(self, status_code, data):
                self.status_code = status_code
                self._data = data
                self.text = json.dumps(data)

            def json(self):
                return self._data

        class FakeAsyncClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def get(self, url, **kwargs):
                return FakeResp(200, {"id": "sp_user_1"})

            async def post(self, url, **kwargs):
                post_calls.append((url, kwargs.get("json")))
                if url.endswith("/playlists"):
                    return FakeResp(
                        201,
                        {"id": "new_pl_1", "external_urls": {"spotify": "https://open.spotify.com/playlist/new_pl_1"}},
                    )
                return FakeResp(201, {"snapshot_id": "snap1"})

        uris = [f"spotify:track:{i:03d}" for i in range(250)]
        with patch.object(spotify_client.httpx, "AsyncClient", FakeAsyncClient):
            result = asyncio.run(
                spotify_client.create_spotify_playlist(
                    access_token="tok",
                    name="Big Mix",
                    track_uris=uris,
                )
            )
        self.assertEqual(result["added_count"], 250)
        add_batches = [body["uris"] for url, body in post_calls if url.endswith("/tracks")]
        self.assertEqual([len(b) for b in add_batches], [100, 100, 50])

        # Verify OAuth endpoints behavior when unconfigured vs configured & logout
        with TestClient(app) as client:
            with (
                patch("main.GOOGLE_CLIENT_ID", ""),
                patch("main.GOOGLE_CLIENT_SECRET", ""),
                patch("main.SPOTIFY_CLIENT_ID", ""),
                patch("main.SPOTIFY_CLIENT_SECRET", ""),
            ):
                unconf_g = client.get("/auth/google", follow_redirects=False)
                self.assertEqual(unconf_g.status_code, 503)
                unconf_s = client.get("/auth/spotify", follow_redirects=False)
                self.assertEqual(unconf_s.status_code, 503)

            with (
                patch("main.GOOGLE_CLIENT_ID", "g-client"),
                patch("main.GOOGLE_CLIENT_SECRET", "g-secret"),
                patch("main.SPOTIFY_CLIENT_ID", "s-client"),
                patch("main.SPOTIFY_CLIENT_SECRET", "s-secret"),
            ):
                g_redir = client.get("/auth/google", follow_redirects=False)
                self.assertEqual(g_redir.status_code, 302)
                self.assertIn("accounts.google.com/o/oauth2/v2/auth", g_redir.headers["location"])

                s_redir = client.get("/auth/spotify", follow_redirects=False)
                self.assertEqual(s_redir.status_code, 302)
                self.assertIn("accounts.spotify.com/authorize", s_redir.headers["location"])

            logout_res = client.post("/auth/logout")
            self.assertEqual(logout_res.status_code, 200)
            self.assertEqual(logout_res.json()["status"], "disconnected")

    def test_yt_to_spotify_convert_without_credentials_fails_cleanly(self):
        with (
            patch("converter.SPOTIFY_CLIENT_ID", ""),
            patch("converter.SPOTIFY_CLIENT_SECRET", ""),
            TestClient(app) as client,
        ):
            res = client.post(
                "/api/convert",
                json={"url": "https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG"},
            )
            self.assertEqual(res.status_code, 422)
            self.assertIn("Spotify", res.json()["detail"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
