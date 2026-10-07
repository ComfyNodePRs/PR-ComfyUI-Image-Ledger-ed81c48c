from __future__ import annotations

import importlib
import sys
import types
import unittest

import test_global_sources as fixtures
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer


class GlobalRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        fixtures.GlobalPickTests.setUp(self)
        self._orig_output = self.tracker._output_root
        self.output_root = self.input_root.parent / "output"
        self.output_root.mkdir()
        self.tracker._output_root = lambda: self.output_root
        self.previous_server = sys.modules.get("server")
        self.previous_folders = sys.modules.get("folder_paths")
        self.previous_nodes = sys.modules.get("nodes")
        sys.modules["nodes"] = types.ModuleType("nodes")
        folders = types.ModuleType("folder_paths")
        folders.get_input_directory = lambda: str(self.input_root)
        folders.get_output_directory = lambda: str(self.output_root)
        folders.get_user_directory = lambda: str(self.input_root.parent / "user")
        sys.modules["folder_paths"] = folders
        self.queued = []
        queue = types.SimpleNamespace(get_current_queue=lambda: ([], self.queued))
        sys.modules["server"] = types.SimpleNamespace(PromptServer=types.SimpleNamespace(instance=types.SimpleNamespace(prompt_queue=queue)))
        routes = importlib.import_module(f"{fixtures.PACKAGE_NAME}.server_routes")
        app = web.Application()
        for method, path, handler in [
            ("GET", "/status", routes.global_status_handler),
            ("GET", "/images", routes.global_list_folder_handler),
            ("POST", "/stage", routes.global_stage_handler),
            ("POST", "/batch_plan", routes.global_batch_plan_handler),
            ("GET", "/run/{token}", routes.global_run_handler),
            ("POST", "/run/{token}", routes.global_run_update_handler),
            ("GET", "/history", routes.global_history_handler),
            ("POST", "/reset", routes.global_reset_handler),
            ("GET", "/video", routes.global_video_handler),
        ]:
            app.router.add_route(method, path, handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()
        self.tracker._output_root = self._orig_output
        if self.previous_server is None:
            sys.modules.pop("server", None)
        else:
            sys.modules["server"] = self.previous_server
        if self.previous_folders is None:
            sys.modules.pop("folder_paths", None)
        else:
            sys.modules["folder_paths"] = self.previous_folders
        if self.previous_nodes is None:
            sys.modules.pop("nodes", None)
        else:
            sys.modules["nodes"] = self.previous_nodes
        sys.modules.pop(f"{fixtures.PACKAGE_NAME}.server_routes", None)
        sys.modules.pop(f"{fixtures.PACKAGE_NAME}.nodes", None)
        fixtures.GlobalPickTests.tearDown(self)

    async def reserve(self):
        response = await self.client.post("/stage", json={"path": "Sources/cats/2.png", "reserve": True, "source_node_id": "1", "output_node_id": "3"})
        self.assertEqual(response.status, 200)
        return (await response.json())["run"]

    async def test_paged_gallery_reports_total_and_validates_sort(self):
        response = await self.client.get("/images?folder=cats&limit=1&offset=1")
        self.assertEqual(response.status, 200)
        data = await response.json()
        self.assertEqual(data["total"], 3)
        self.assertEqual(data["items"][0]["name"], "2.png")
        self.assertEqual((await self.client.get("/images?folder=cats&offset=bad")).status, 400)
        self.assertEqual((await self.client.get("/images?folder=cats&sort=bad")).status, 400)

    async def test_batch_plan_applies_limit_to_pending_content_once(self):
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        response = await self.client.post("/batch_plan", json={"folder": "cats", "limit": 1})
        data = await response.json()
        self.assertEqual(data["total"], 2)
        self.assertEqual(data["paths"], ["Sources/cats/1.png"])
        response = await self.client.post("/batch_plan", json={"folder": "cats", "limit": 0})
        self.assertEqual(len((await response.json())["paths"]), 2)
        self.assertEqual((await self.client.post("/batch_plan", json={"folder": "cats", "limit": -1})).status, 400)

    async def test_stage_conflict_is_actionable_and_failed_submission_releases(self):
        run = await self.reserve()
        response = await self.client.post("/stage", json={"path": "Sources/cats/2.png", "reserve": True, "source_node_id": "1"})
        self.assertEqual(response.status, 409)
        response = await self.client.post(f"/run/{run['token']}", json={"action": "release"})
        self.assertEqual(response.status, 200)
        self.assertEqual((await response.json())["run"]["state"], "failed")
        await self.reserve()

    async def test_uncertain_network_submission_cannot_release_a_real_queued_prompt(self):
        run = await self.reserve()
        extra = {"extra_pnginfo": {"workflow": {"extra": {"image_ledger_run": {"token": run["token"]}}}}}
        self.queued.append((0, "accepted-prompt", {}, extra))
        response = await self.client.post(f"/run/{run['token']}", json={"action": "release"})
        self.assertEqual(response.status, 409)
        response = await self.client.get(f"/run/{run['token']}")
        self.assertEqual((await response.json())["run"]["prompt_id"], "accepted-prompt")

    async def test_deleted_queue_entry_returns_reserved_source_to_pending(self):
        run = await self.reserve()
        await self.client.post(f"/run/{run['token']}", json={"action": "bind", "prompt_id": "deleted-prompt"})
        response = await self.client.get(f"/run/{run['token']}")
        self.assertEqual((await response.json())["run"]["state"], "failed")
        await self.reserve()

    async def test_bind_response_does_not_regress_an_already_running_prompt(self):
        run = await self.reserve()
        self.ledger.update_global_run(run["token"], "running", prompt_id="running-prompt")
        await self.client.post(f"/run/{run['token']}", json={"action": "bind", "prompt_id": "running-prompt"})
        self.assertEqual(self.ledger.global_run(run["token"])["state"], "running")

    async def test_status_uses_content_and_does_not_publish_bare_basenames(self):
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        response = await self.client.get("/status")
        data = await response.json()
        self.assertEqual(data["used"], ["Sources/cats/2.png"])
        self.assertEqual(data["folders"][0]["pending"], 2)

    async def test_video_endpoint_restricts_files_to_output_and_video_extensions(self):
        (self.output_root / "clip.mp4").write_bytes(b"a video fixture")
        (self.output_root / "private.txt").write_text("private")
        response = await self.client.get("/video?path=clip.mp4")
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.read(), b"a video fixture")
        self.assertEqual((await self.client.get("/video?path=private.txt")).status, 403)
        self.assertNotEqual((await self.client.get("/video?path=../input/Sources/cats/1.png")).status, 200)
        self.assertEqual((await self.client.get("/video?path=missing.mp4")).status, 404)

    async def test_history_and_reset_keep_video_and_records(self):
        path = self.output_root / "clip.mp4"
        path.write_bytes(b"saved-video")
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"], output_path=str(path), workflow_name="test workflow")
        response = await self.client.get("/history?q=workflow&limit=1")
        record = (await response.json())["items"][0]
        self.assertEqual(record["video"], "clip.mp4")
        self.assertTrue(record["source_available"])
        response = await self.client.post("/reset", json={"sha256": record["sha256"]})
        self.assertEqual(response.status, 200)
        self.assertTrue(path.is_file())
        self.assertEqual((await (await self.client.get("/history")).json())["total"], 1)
        self.assertEqual((await self.client.post("/reset", json={"sha256": "bad"})).status, 400)

    async def test_history_does_not_rerun_new_content_at_an_old_source_path(self):
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        (self.cats / "2.png").write_bytes(b"a replacement image")
        data = await (await self.client.get("/history")).json()
        self.assertFalse(data["items"][0]["source_available"])
