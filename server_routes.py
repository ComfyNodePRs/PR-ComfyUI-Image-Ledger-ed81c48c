from __future__ import annotations

import asyncio
import os
import traceback
from pathlib import Path

from aiohttp import web

from .ledger import DEFAULT_EXTENSIONS, LedgerError, NoPendingImages, normalize_extensions
from .nodes import (
    SIMPLE_CAMPAIGN,
    _normalize_subfolder,
    _resolve_relative_folder,
    prepare_preview,
)

try:
    import folder_paths
except Exception:  # pragma: no cover
    folder_paths = None  # type: ignore


def _json_error(message: str, status: int = 400) -> web.Response:
    return web.json_response({"ok": False, "error": str(message)}, status=status)


async def preview_handler(request: web.Request) -> web.Response:
    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}

    action = str(body.get("action") or "pick").strip().lower()
    campaign = str(body.get("campaign") or SIMPLE_CAMPAIGN).strip() or SIMPLE_CAMPAIGN
    source_subfolder = str(body.get("source_subfolder") or "").strip()
    recursive = bool(body.get("recursive", True))
    pick_mode = str(body.get("pick_mode") or "Random preview").strip()
    manual_path = str(body.get("manual_path") or "").strip()

    try:
        payload = prepare_preview(
            campaign=campaign,
            source_subfolder=source_subfolder,
            recursive=recursive,
            action=action,
            pick_mode=pick_mode,
            manual_path=manual_path,
        )
        return web.json_response({"ok": True, **payload})
    except NoPendingImages as error:
        return _json_error(str(error), status=409)
    except LedgerError as error:
        return _json_error(str(error), status=400)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def list_images_handler(request: web.Request) -> web.Response:
    """List images under ComfyUI/input/<subfolder> for the file browser UI."""
    if folder_paths is None:
        return _json_error("folder_paths unavailable", status=500)

    from .global_settings import library_folder

    subfolder = _normalize_subfolder(request.rel_url.query.get("subfolder", library_folder()))
    recursive = str(request.rel_url.query.get("recursive", "1")).lower() not in {
        "0",
        "false",
        "no",
    }
    query = str(request.rel_url.query.get("q", "") or "").strip().lower()
    try:
        limit = max(1, min(500, int(request.rel_url.query.get("limit", "200"))))
    except ValueError:
        limit = 200
    try:
        offset = max(0, int(request.rel_url.query.get("offset", "0")))
    except ValueError:
        offset = 0

    try:
        root = _resolve_relative_folder(
            folder_paths.get_input_directory(),
            subfolder,
            must_exist=True,
        )
    except LedgerError as error:
        return _json_error(str(error), status=400)

    allowed = set(normalize_extensions(",".join(DEFAULT_EXTENSIONS)))
    input_root = Path(os.path.abspath(str(folder_paths.get_input_directory())))

    paths: list[Path] = []
    try:
        iterator = root.rglob("*") if recursive else root.iterdir()
        for path in iterator:
            if not path.is_file():
                continue
            if path.suffix.lower() not in allowed:
                continue
            # Skip junk/hidden
            name = path.name
            if name.startswith("."):
                continue
            paths.append(path)
    except OSError as error:
        return _json_error(f"Failed to list folder: {error}", status=500)

    # Sort by relative path for stable browsing
    def rel_key(p: Path) -> str:
        try:
            return p.relative_to(root).as_posix().casefold()
        except ValueError:
            return p.name.casefold()

    paths.sort(key=rel_key)

    items: list[dict[str, str]] = []
    for path in paths:
        try:
            rel_to_input = Path(os.path.abspath(str(path))).relative_to(input_root).as_posix()
        except ValueError:
            # Junction target: rebuild as subfolder + relative to scan root
            try:
                rel_to_root = path.relative_to(root).as_posix()
            except ValueError:
                continue
            rel_to_input = (
                f"{subfolder}/{rel_to_root}" if subfolder else rel_to_root
            ).replace("\\", "/")
        if query and query not in rel_to_input.lower() and query not in path.name.lower():
            continue
        parts = rel_to_input.split("/")
        filename = parts[-1]
        folder = "/".join(parts[:-1])
        items.append(
            {
                "path": rel_to_input,
                "filename": filename,
                "subfolder": folder,
                "name": path.name,
            }
        )

    total = len(items)
    page = items[offset : offset + limit]
    return web.json_response(
        {
            "ok": True,
            "subfolder": subfolder,
            "recursive": recursive,
            "total": total,
            "offset": offset,
            "limit": limit,
            "items": page,
        }
    )


async def global_status_handler(request: web.Request) -> web.Response:
    from .global_settings import GLOBAL_CAMPAIGN, load_settings
    from .global_tracker import _ledger, completed_library_paths, last_result, list_pick_folders

    try:
        ledger = _ledger()
        settings = load_settings()
        return web.json_response(
            {
                "ok": True,
                "settings": settings,
                "status": ledger.status(GLOBAL_CAMPAIGN),
                "used": await asyncio.to_thread(completed_library_paths),
                "recent": ledger.recent_global_events(GLOBAL_CAMPAIGN, 12),
                "last": last_result(),
                "folders": await asyncio.to_thread(list_pick_folders),
            }
        )
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_settings_handler(request: web.Request) -> web.Response:
    from .global_settings import load_settings, save_settings

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    try:
        if body:
            data = save_settings({**load_settings(), **body})
        else:
            data = load_settings()
        return web.json_response({"ok": True, "settings": data})
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_scan_handler(request: web.Request) -> web.Response:
    from .global_settings import load_settings
    from .global_tracker import scan_existing_videos

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    try:
        if "move" in body:
            move = bool(body.get("move"))
        else:
            move = bool(load_settings().get("auto_move", False))
        payload = await asyncio.to_thread(scan_existing_videos,
            move=move,
            limit=int(body.get("limit") or 0),
        )
        return web.json_response(payload)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_relocate_handler(request: web.Request) -> web.Response:
    from .global_tracker import relocate_recorded

    try:
        payload = await asyncio.to_thread(relocate_recorded, force_move=True)
        return web.json_response(payload)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_undo_handler(request: web.Request) -> web.Response:
    from .global_tracker import undo_last

    try:
        payload = await asyncio.to_thread(undo_last)
        status = 200 if payload.get("ok") else 409
        return web.json_response(payload, status=status)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_rerun_last_handler(request: web.Request) -> web.Response:
    from .global_tracker import stage_last_run

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    try:
        payload = await asyncio.to_thread(stage_last_run, str(body.get("path") or body.get("annotated") or ""))
        status = 200 if payload.get("ok") else 409
        return web.json_response(payload, status=status)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_mark_poor_handler(request: web.Request) -> web.Response:
    from .global_tracker import mark_poor_quality

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    try:
        payload = await asyncio.to_thread(mark_poor_quality, str(body.get("path") or body.get("annotated") or ""))
        status = 200 if payload.get("ok") else 409
        return web.json_response(payload, status=status)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_stage_handler(request: web.Request) -> web.Response:
    from .global_tracker import reserve_for_loadimage, stage_for_loadimage

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    path = str(body.get("path") or "").strip()
    if not path:
        return _json_error("A source image path is required.")
    try:
        if body.get("reserve"):
            payload = await asyncio.to_thread(
                reserve_for_loadimage, path, str(body.get("source_node_id") or ""),
                str(body.get("output_node_id") or ""), bool(body.get("allow_done", False)),
            )
        else:
            payload = await asyncio.to_thread(stage_for_loadimage, path)
        status = 200 if payload.get("ok") else 409
        return web.json_response(payload, status=status)
    except (LedgerError, ValueError, FileNotFoundError) as error:
        return _json_error(str(error), status=409)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_thumb_handler(request: web.Request) -> web.Response:
    from .global_tracker import thumbnail_jpeg

    rel = str(request.rel_url.query.get("path", "") or "").strip()
    if not rel:
        return _json_error("missing path")
    try:
        size = int(request.rel_url.query.get("size", "360"))
    except ValueError:
        size = 360
    try:
        data = await asyncio.to_thread(thumbnail_jpeg, rel, size=size)
        return web.Response(body=data, content_type="image/jpeg", headers={"Cache-Control": "no-cache"})
    except FileNotFoundError:
        return _json_error("Source image not found.", status=404)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_list_folder_handler(request: web.Request) -> web.Response:
    from .global_tracker import list_folder_images

    folder = str(request.rel_url.query.get("folder", "") or "").strip()
    query = str(request.rel_url.query.get("q", "") or "").strip()
    try:
        limit = max(1, min(2000, int(request.rel_url.query.get("limit", "400"))))
    except ValueError:
        limit = 400
    try:
        offset = max(0, int(request.rel_url.query.get("offset", "0")))
        sort = str(request.rel_url.query.get("sort", "name"))
        if sort not in {"name", "name_desc", "newest", "oldest"}:
            return _json_error("Invalid sort order.")
        payload = await asyncio.to_thread(list_folder_images, folder, query=query, limit=limit, offset=offset, sort=sort)
        status = 200 if payload.get("ok") else 409
        return web.json_response(payload, status=status)
    except ValueError as error:
        return _json_error(str(error))
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_random_pick_handler(request: web.Request) -> web.Response:
    from .global_tracker import random_pick_from_folder

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    current = str(body.get("path") or body.get("current") or "").strip()
    folder = str(body.get("folder") or "").strip()
    if not current and not folder:
        return _json_error("Select a category folder first.")
    try:
        payload = await asyncio.to_thread(random_pick_from_folder,
            current,
            folder=folder,
            skip_current=bool(body.get("skip_current", True)),
        )
        status = 200 if payload.get("ok") else 409
        return web.json_response(payload, status=status)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


async def global_mark_handler(request: web.Request) -> web.Response:
    from .global_tracker import mark_sources

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    annotated = str(body.get("path") or body.get("annotated") or "").strip()
    if not annotated:
        return _json_error("Provide a source path relative to ComfyUI/input.")
    try:
        payload = await asyncio.to_thread(mark_sources,
            annotated_paths=[annotated],
            workflow_name=str(body.get("workflow_name") or "Manual mark"),
            force_move=body.get("move"),
        )
        return web.json_response(payload)
    except Exception as error:
        traceback.print_exc()
        return _json_error(f"Internal error: {error}", status=500)


def _queued_run(token: str) -> str:
    from server import PromptServer

    from .global_tracker import execution_control

    queue = getattr(PromptServer.instance, "prompt_queue", None)
    if queue is None:
        return ""
    running, pending = queue.get_current_queue()
    for item in [*running, *pending]:
        if len(item) >= 4 and execution_control(item[3]).get("token") == token:
            return str(item[1])
    return ""


async def global_run_handler(request: web.Request) -> web.Response:
    from .global_tracker import _ledger
    token = request.match_info["token"]
    ledger = _ledger()
    run = ledger.global_run(token)
    if run is None:
        return _json_error("Run not found.", 404)
    if run["state"] == "queued" and run["prompt_id"] and not _queued_run(token):
        ledger.update_global_run(token, "failed", error="Queued prompt was removed before execution.")
        run = ledger.global_run(token)
    return web.json_response({"ok": True, "run": run})


async def global_batch_plan_handler(request: web.Request) -> web.Response:
    from .global_sources import input_relative
    from .global_tracker import _input_root, pending_files_in_category, resolve_pick_folder
    try:
        body = await request.json()
        folder = resolve_pick_folder("", str(body.get("folder") or ""))
        limit = int(body.get("limit", 10))
        if not folder or limit < 0 or limit > 100000:
            return _json_error("Choose a category and an image limit from 0 to 100000.")
        files = await asyncio.to_thread(pending_files_in_category, folder)
        paths = [input_relative(path, _input_root()) for path in (files[:limit] if limit else files)]
        return web.json_response({"ok": True, "folder": folder, "paths": paths, "total": len(files)})
    except (ValueError, AttributeError) as error:
        return _json_error(str(error))


async def global_run_update_handler(request: web.Request) -> web.Response:
    from .global_tracker import _ledger
    token = request.match_info["token"]
    ledger = _ledger()
    run = ledger.global_run(token)
    if run is None:
        return _json_error("Run not found.", 404)
    try:
        body = await request.json()
        if body.get("action") == "release":
            prompt_id = _queued_run(token)
            if prompt_id or run["state"] == "running":
                if prompt_id:
                    ledger.bind_global_prompt(token, prompt_id)
                return _json_error("Prompt is queued or running; its reservation is retained.", 409)
            ledger.update_global_run(token, "failed", error="Submission failed before execution.")
        elif body.get("action") == "bind" and body.get("prompt_id"):
            ledger.bind_global_prompt(token, str(body["prompt_id"]))
        else:
            return _json_error("Invalid run action.")
        return web.json_response({"ok": True, "run": ledger.global_run(token)})
    except (ValueError, AttributeError) as error:
        return _json_error(str(error))


async def global_history_handler(request: web.Request) -> web.Response:
    from .global_tracker import _ledger, _output_root, safe_input_file
    try:
        limit = max(1, min(200, int(request.query.get("limit", "40"))))
        offset = max(0, int(request.query.get("offset", "0")))
    except ValueError:
        return _json_error("Invalid pagination.")
    payload = await asyncio.to_thread(_ledger().global_history, limit, offset, request.query.get("q", ""))
    for item in payload["items"]:
        item["source"] = item.get("moved_to") or item["rel_path"]
        src = safe_input_file(item["source"])
        item["source_available"] = bool(src and _ledger().hash_file_cached(src) == item["sha256"])
        item["video"] = ""
        if item.get("output_path"):
            try:
                path = Path(item["output_path"]).resolve()
                if path.is_file() and path.is_relative_to(_output_root().resolve()):
                    item["video"] = path.relative_to(_output_root().resolve()).as_posix()
            except OSError:
                pass
    return web.json_response({"ok": True, "offset": offset, "limit": limit, **payload})


async def global_reset_handler(request: web.Request) -> web.Response:
    from .global_tracker import _ledger
    try:
        body = await request.json()
        digest = str(body.get("sha256") or "").lower()
        if len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
            return _json_error("A valid content hash is required.")
        changed = _ledger().reset_global_source(digest)
        return web.json_response({"ok": True, "changed": changed})
    except LedgerError as error:
        return _json_error(str(error), 409)
    except (ValueError, AttributeError) as error:
        return _json_error(str(error))


async def global_video_handler(request: web.Request) -> web.Response:
    from .global_sources import DEFAULT_VIDEO_EXTENSIONS, logical_join
    from .global_tracker import _output_root
    try:
        path = logical_join(_output_root(), request.query.get("path", "")).resolve()
        if not path.is_relative_to(_output_root().resolve()) or path.suffix.lower() not in DEFAULT_VIDEO_EXTENSIONS:
            return _json_error("Invalid output video path.", 403)
        if not path.is_file():
            return _json_error("Video not found.", 404)
        return web.FileResponse(path)
    except (ValueError, OSError):
        return _json_error("Invalid video path.")


def register_routes() -> None:
    try:
        from server import PromptServer
    except Exception as error:
        print(f"[ComfyUI Image Ledger] PromptServer unavailable; preview API disabled: {error}")
        return

    instance = getattr(PromptServer, "instance", None)
    if instance is None:
        print("[ComfyUI Image Ledger] PromptServer.instance is None; preview API not registered.")
        return

    routes = instance.routes
    routes.post("/image_ledger/preview")(preview_handler)
    routes.get("/image_ledger/list_images")(list_images_handler)
    routes.get("/image_ledger/global/status")(global_status_handler)
    routes.post("/image_ledger/global/settings")(global_settings_handler)
    routes.post("/image_ledger/global/scan")(global_scan_handler)
    routes.post("/image_ledger/global/relocate")(global_relocate_handler)
    routes.post("/image_ledger/global/undo")(global_undo_handler)
    routes.post("/image_ledger/global/rerun_last")(global_rerun_last_handler)
    routes.post("/image_ledger/global/mark")(global_mark_handler)
    routes.post("/image_ledger/global/mark_poor")(global_mark_poor_handler)
    routes.post("/image_ledger/global/random_pick")(global_random_pick_handler)
    routes.get("/image_ledger/global/list_folder")(global_list_folder_handler)
    routes.get("/image_ledger/global/thumb")(global_thumb_handler)
    routes.post("/image_ledger/global/stage")(global_stage_handler)
    routes.get("/image_ledger/global/run/{token}")(global_run_handler)
    routes.post("/image_ledger/global/batch_plan")(global_batch_plan_handler)
    routes.post("/image_ledger/global/run/{token}")(global_run_update_handler)
    routes.get("/image_ledger/global/history")(global_history_handler)
    routes.post("/image_ledger/global/reset")(global_reset_handler)
    routes.get("/image_ledger/global/video")(global_video_handler)
    print(
        "[ComfyUI Image Ledger] Registered preview API and global tracker routes"
    )
