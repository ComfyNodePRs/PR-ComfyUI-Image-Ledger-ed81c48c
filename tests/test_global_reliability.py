from __future__ import annotations

import shutil
import types
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import test_global_sources as fixtures


class GlobalReliabilityTests(unittest.TestCase):
    setUp = fixtures.GlobalPickTests.setUp
    tearDown = fixtures.GlobalPickTests.tearDown

    def names(self, folder="cats", **kwargs):
        return [item["name"] for item in self.tracker.list_folder_images(folder, **kwargs)["items"]]

    def test_renamed_completed_copy_is_excluded_by_content(self):
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        shutil.copyfile(self.cats / "2.png", self.cats / "renamed.png")
        self.assertEqual(self.names(), ["1.png", "3.png"])
        self.assertEqual(self.tracker.list_pick_folders()[0]["pending"], 2)

    def test_new_content_at_completed_path_is_pending(self):
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        (self.cats / "2.png").write_bytes(b"a new source image")
        self.assertIn("2.png", self.names())
        self.assertNotIn("Sources/cats/2.png", self.tracker.completed_library_paths())

    def test_same_basename_in_other_category_is_not_completed(self):
        dog = self.input_root / "Sources/dogs/2.png"
        dog.write_bytes(b"different dog image")
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        self.assertEqual(self.names("dogs"), ["2.png"])
        self.assertNotIn("Sources/dogs/2.png", self.tracker.completed_library_paths())

    def test_explicit_path_wins_over_other_browsers_category(self):
        dog = self.input_root / "Sources/dogs/2.png"
        dog.write_bytes(b"another image")
        self.tracker._LAST_PICK_FOLDER = "Sources/dogs"
        (self.input_root / "2.png").write_bytes(b"unrelated root copy")
        result = self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        self.assertEqual(result["marked"][0]["rel_path"], "Sources/cats/2.png")
        self.assertEqual(result["marked"][0]["sha256"], self.ledger.hash_file_cached(self.cats / "2.png"))

    def test_pending_copies_are_one_selection(self):
        shutil.copyfile(self.cats / "1.png", self.cats / "copy.png")
        self.assertEqual(len(self.names()), 3)

    def test_library_root_images_are_selectable_without_recursing_categories(self):
        (self.input_root / "Sources/root.png").write_bytes(b"root image")
        folders = self.tracker.list_pick_folders()
        self.assertEqual(folders[0]["path"], "Sources")
        self.assertEqual(folders[0]["pending"], 1)
        self.assertEqual(self.names("Sources"), ["root.png"])

    def test_search_and_pagination_use_filtered_total_and_natural_order(self):
        for n in (10, 20, 4, 5):
            (self.cats / f"{n}.png").write_bytes(f"source-{n}".encode())
        first = self.tracker.list_folder_images("cats", limit=3)
        second = self.tracker.list_folder_images("cats", limit=3, offset=3)
        self.assertEqual([i["name"] for i in first["items"]], ["1.png", "2.png", "3.png"])
        self.assertEqual([i["name"] for i in second["items"]], ["4.png", "5.png", "10.png"])
        self.assertEqual(first["total"], 7)
        self.assertTrue(first["has_more"])
        search = self.tracker.list_folder_images("cats", query="20")
        self.assertEqual(search["total"], 1)
        self.assertEqual(search["pending_total"], 7)

    def test_pagination_reaches_images_beyond_old_2000_limit(self):
        for n in range(2002):
            (self.cats / f"large-{n}.png").write_bytes(f"unique-{n}".encode())
        last = self.tracker.list_folder_images("cats", offset=2000, limit=80)
        self.assertEqual(last["total"], 2005)
        self.assertEqual(last["shown"], 5)
        self.assertFalse(last["has_more"])

    def test_hash_batch_reuses_cache_and_detects_changed_content(self):
        files = list(self.cats.iterdir())
        before = dict(self.ledger.hash_files_cached(files))
        original = fixtures.ledger_module.sha256_file
        fixtures.ledger_module.sha256_file = lambda _p: self.fail("unchanged files must not be rehashed")
        try:
            self.assertEqual(dict(self.ledger.hash_files_cached(files)), before)
        finally:
            fixtures.ledger_module.sha256_file = original
        (self.cats / "1.png").write_bytes(b"changed file bytes")
        self.assertNotEqual(dict(self.ledger.hash_files_cached(files))[self.cats / "1.png"], before[self.cats / "1.png"])

    def reserve(self, path="Sources/cats/2.png", **kwargs):
        return self.tracker.reserve_for_loadimage(path, "1", "3", **kwargs)["run"]

    def test_reservation_excludes_copies_and_release_restores_pending(self):
        run = self.reserve()
        shutil.copyfile(self.cats / "2.png", self.cats / "copy.png")
        self.assertNotIn("2.png", self.names())
        self.assertNotIn("copy.png", self.names())
        self.ledger.update_global_run(run["token"], "failed", error="validation error")
        self.assertIn("2.png", self.names())

    def test_two_concurrent_submissions_only_one_reserves_the_content(self):
        digest = self.ledger.hash_file_cached(self.cats / "2.png")
        def reserve(_index):
            try:
                return self.ledger.reserve_global_source("Sources/cats/2.png", digest, "1")
            except fixtures.ledger_module.LedgerError:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(reserve, range(2)))
        self.assertEqual(sum(result is not None for result in results), 1)

    def test_restart_recovers_reservations_without_marking_done(self):
        run = self.reserve()
        restarted = fixtures.Ledger(self.ledger.db_path, session_id="restarted-session")
        self.assertEqual(restarted.global_run(run["token"])["state"], "interrupted")
        self.assertFalse(restarted.active_global_hashes())
        self.assertFalse(restarted.done_hashes(fixtures.settings_module.GLOBAL_CAMPAIGN))

    def test_failed_intentional_rerun_preserves_previous_completion(self):
        self.tracker.mark_sources(annotated_paths=["Sources/cats/2.png"])
        with self.assertRaises(fixtures.ledger_module.LedgerError):
            self.reserve()
        run = self.reserve(allow_done=True)
        self.ledger.update_global_run(run["token"], "failed", error="rerun failed")
        self.assertIn(run["sha256"], self.ledger.done_hashes(fixtures.settings_module.GLOBAL_CAMPAIGN))

    def executed(self, *, success=True, outputs=None, change_source=False, video_bytes=60000):
        output_root = self.input_root.parent / "output"
        output_root.mkdir(exist_ok=True)
        (output_root / "final.mp4").write_bytes(b"v" * video_bytes)
        prompt = {
            "1": {"class_type": "LoadImage", "inputs": {"image": "Sources/cats/2.png"}},
            "2": {"class_type": "GenerateVideo", "inputs": {"image": ["1", 0]}},
            "3": {"class_type": "SaveVideo", "inputs": {"video": ["2", 0]}},
        }
        run = self.reserve()
        extra = {"extra_pnginfo": {"workflow": {"extra": {"image_ledger_run": {"token": run["token"], "source_node_id": "1", "output_node_id": "3"}}}}}
        args = (prompt, "prompt-test", extra)
        self.tracker._before_execute(args, {})
        if change_source:
            (self.cats / "2.png").write_bytes(b"different after submission")
        executor = types.SimpleNamespace(success=success, history_result={"outputs": outputs or {"3": {"videos": [{"filename": "final.mp4", "type": "output"}]}}})
        original_output = self.tracker._output_root
        self.tracker._output_root = lambda: output_root
        try:
            self.tracker._after_execute(executor, args, {})
        finally:
            self.tracker._output_root = original_output
        return self.ledger.global_run(run["token"])

    def test_successful_saved_video_finishes_reserved_source(self):
        run = self.executed()
        self.assertEqual(run["state"], "done")
        self.assertIn(run["sha256"], self.ledger.done_hashes(fixtures.settings_module.GLOBAL_CAMPAIGN))
        history = self.ledger.global_history(query="2.png")
        self.assertEqual(history["total"], 1)
        self.assertEqual(history["items"][0]["output_path"], run["output_path"])

    def test_failed_or_interrupted_workflow_returns_source_to_pending(self):
        run = self.executed(success=False)
        self.assertEqual(run["state"], "failed")
        self.assertIn("2.png", self.names())

    def test_preview_video_is_not_completion(self):
        run = self.executed(outputs={"3": {"videos": [{"filename": "final.mp4", "type": "temp"}]}})
        self.assertEqual(run["state"], "failed")
        self.assertIn("2.png", self.names())

    def test_undersized_or_missing_final_video_does_not_complete(self):
        run = self.executed(video_bytes=100)
        self.assertEqual(run["state"], "failed")
        run = self.executed(outputs={"3": {"videos": [{"filename": "missing.mp4", "type": "output"}]}})
        self.assertEqual(run["state"], "failed")

    def test_other_video_writer_does_not_complete_bound_source(self):
        run = self.executed(outputs={"4": {"videos": [{"filename": "final.mp4", "type": "output"}]}})
        self.assertEqual(run["state"], "failed")
        self.assertFalse(self.ledger.done_hashes(fixtures.settings_module.GLOBAL_CAMPAIGN))

    def test_move_on_success_and_undo_restore_source(self):
        fixtures.settings_module.save_settings({"library_folder": "Sources", "auto_move": True})
        run = self.executed()
        moved = self.cats / "_used/2.png"
        self.assertEqual(run["state"], "done")
        self.assertTrue(moved.is_file())
        self.assertFalse((self.cats / "2.png").exists())
        self.tracker.undo_last()
        self.assertTrue((self.cats / "2.png").is_file())
        self.assertFalse(moved.exists())
        self.assertIn("2.png", self.names())

    def test_different_source_after_submission_is_not_marked_done(self):
        run = self.executed(change_source=True)
        self.assertEqual(run["state"], "failed")
        self.assertFalse(self.ledger.done_hashes(fixtures.settings_module.GLOBAL_CAMPAIGN))

    def test_reset_preserves_generated_video_and_history(self):
        run = self.executed()
        self.assertTrue(self.ledger.reset_global_source(run["sha256"]))
        self.assertTrue(Path(run["output_path"]).is_file())
        self.assertEqual(self.ledger.global_history()["items"][0]["state"], "pending")
        self.assertIn("2.png", self.names())

    def test_reset_refuses_to_change_an_active_source(self):
        run = self.reserve()
        with self.assertRaises(fixtures.ledger_module.LedgerError):
            self.ledger.reset_global_source(run["sha256"])

    def test_unexpected_executor_exception_does_not_use_stale_success(self):
        import sys
        previous = sys.modules.get("execution")
        calls = []
        original_success = self.tracker.on_execution_success
        self.tracker.on_execution_success = lambda *args: calls.append(args)
        class Executor:
            success = True  # Previous run's state must not make this exception successful.
            def execute(self, *_args):
                raise RuntimeError("unexpected executor error")
        sys.modules["execution"] = types.SimpleNamespace(PromptExecutor=Executor)
        try:
            self.tracker._wrap_execute()
            with self.assertRaises(RuntimeError):
                Executor().execute({}, "failed-prompt", {})
            self.assertEqual(calls, [])
        finally:
            self.tracker.on_execution_success = original_success
            if previous is None:
                sys.modules.pop("execution", None)
            else:
                sys.modules["execution"] = previous

    def test_directory_links_scan_and_cycles_do_not_loop(self):
        outside = self.input_root.parent / "external-library"
        outside.mkdir()
        (outside / "linked.png").write_bytes(b"linked-source")
        link = self.cats / "external"
        try:
            link.symlink_to(outside, target_is_directory=True)
            (outside / "loop").symlink_to(self.cats, target_is_directory=True)
        except OSError:
            self.skipTest("Directory symlinks are unavailable on this machine")
        self.assertIn("linked.png", self.names())
        self.assertEqual(len(self.names()), 4)


class GraphBindingTests(unittest.TestCase):
    def test_ambiguous_sources_need_binding(self):
        prompt = {str(n): {"class_type": "LoadImage", "inputs": {"image": f"{n}.png"}} for n in (1, 2)}
        self.assertEqual(fixtures.sources.find_source_images_from_prompt(prompt), [])
        self.assertEqual([r.node_id for r in fixtures.sources.find_source_images_from_prompt(prompt, "2")], ["2"])
        self.assertEqual(fixtures.sources.find_source_images_from_prompt(prompt, "missing"), [])

    def test_dependency_matching_does_not_commit_unconnected_sources(self):
        prompt = {"1": {"inputs": {}}, "2": {"inputs": {"image": ["1", 0]}}, "3": {"inputs": {"video": ["2", 0]}}, "4": {"inputs": {}}}
        self.assertTrue(fixtures.sources.source_reaches_output(prompt, "1", "3"))
        self.assertFalse(fixtures.sources.source_reaches_output(prompt, "4", "3"))

    def test_explicit_final_writer_filters_other_outputs(self):
        history = {"outputs": {str(n): {"videos": [{"filename": f"{n}.mp4", "type": "output"}]} for n in (1, 2)}}
        videos = fixtures.sources.extract_video_outputs(history, output_node_id="2")
        self.assertEqual([v["filename"] for v in videos], ["2.mp4"])
