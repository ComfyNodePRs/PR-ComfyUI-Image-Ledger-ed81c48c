# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.0] - 2026-10-07

### Added

- Global panel batch processing for a category or selected gallery images, with limits, pause/resume, stop-after-current, and stop/skip failure policies.
- Per-workflow source and final-video bindings with Setup & check.
- Searchable, paged source/video history with inline playback, per-image rerun, and non-destructive completion reset.
- Gallery pagination, search, natural filename/date sorting, multi-selection, and Left/Right keyboard previews.
- Direct library-root image selection; category folders are now optional.
- Durable content reservations for panel submissions and recognized full video workflows, including restart recovery and failure/queue-removal release.
- Python route/concurrency regressions, dependency-free JavaScript batch tests, bilingual browser checks, and Windows CI coverage.
- Current English/Chinese UI previews and launch announcement/demo drafts.

### Fixed

- Renamed completed copies are excluded by content before selection; new content at an old completed filename remains pending.
- Identical pending copies count as one selectable source within a category.
- Unrelated same-basename images are no longer marked completed or hidden.
- Ambiguous image loaders and video writers are not silently guessed; unrelated video outputs cannot complete a source.
- Explicit source paths take precedence over another browser's last category or unrelated input-root copies.
- Failed, interrupted, changed-source, and unverifiable-output runs retain pending eligibility. Failed intentional reruns preserve prior completion.
- Network uncertainty pauses batches with their original ticket instead of resubmitting; workflow snapshots stay fixed across graph changes.
- Archive directories are pruned before indexing, directory-link cycles are skipped, and batch hashing reuses a single database connection.
- Esc closes dialogs even when the gallery search field has focus.
- Video previews are restricted to video files inside ComfyUI output.

### Validation

- Local Python tests: 74 passed, one directory-symlink test skipped because Windows permissions do not allow symlink creation.
- Nine JavaScript state tests passed, along with English/Chinese browser integration checks.
- Real ComfyUI/GPU video generation has not yet been verified; browser checks use fixture APIs and sample records.

## [0.2.0] - 2026-09-26

### Added

- ComfyUI Registry metadata and publish workflow, so the extension can be installed from ComfyUI-Manager.
- Global panel action and command to rerun the last completed source image, including files already moved into `_used`.
- `Library folder` setting, so the source library no longer has to be `input/AI`. Nested paths such as `Pictures/AI` work too.
- The panel shows how many images are still pending in the selected category.
- The panel collapses to its title bar and stays collapsed after a reload.
- `Esc` closes the gallery.
- "Move tracked to _used" asks for confirmation before moving files.

### Fixed

- With move-on-success off (the default), completed images no longer reappear in the gallery, in random pick, or in pending counts.
- The execution hook accepts any `PromptExecutor` signature and falls back to `execute` on older ComfyUI builds, so a ComfyUI update no longer breaks every run.
- `_used`, `_trash` and `_thumbs` are hidden only from input listings. Model folders with those names show up again.
- The pick remembered at queue time follows the same first-frame rules as tracking, so a last-frame or mask loader is never remembered.

- The LoadImage list keeps the current selection when that image is already marked done, so a rerun can target a file inside `_used`.
- The panel writes the selected image to the first-frame or source `LoadImage`, and skips last-frame and mask loaders.
- “Scan existing videos” follows the move-source setting. With that setting off, a scan records completed sources and leaves the files where they are.

## [0.1.0] - 2026-08-31

### Added

- Global source-image tracking for video-producing ComfyUI workflows.
- Full-screen gallery, category selection, random pick, reject, and undo actions.
- SQLite-backed no-repeat queue with SHA-256 content deduplication.
- Optional move-on-success and `_rejected` organization.
- Explicit loader/commit nodes, crash recovery, and legacy video import.
- English interface with automatic Simplified Chinese localization.
- Security hardening for input-relative paths and thumbnail size limits.

[Unreleased]: https://github.com/Rona1do/ComfyUI-Image-Ledger/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/Rona1do/ComfyUI-Image-Ledger/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Rona1do/ComfyUI-Image-Ledger/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Rona1do/ComfyUI-Image-Ledger/releases/tag/v0.1.0
