# Roadmap

This roadmap is directional rather than a promise of dates.

## Near term

- Validate v0.3.0 in real ComfyUI stable/nightly installations and record exact backend/frontend versions.
- Run the bundled Wan workflow with real output, cancellation, move-on-success, and restart cases; v0.3.0 was released with this validation pending.
- Record the launch demonstration in `docs/LAUNCH.md` and collect feedback from 5–10 batch I2V users.
- Improve indexing progress feedback for very large libraries.

## Implemented in v0.3.0

- Category and selected-image batches, limits, pause/resume, and failure policies.
- Per-workflow source/final-writer bindings and setup checks.
- Content-based selection filtering, durable reservations, and queue-removal/restart recovery.
- Paged/searchable/sortable gallery, multi-selection, and keyboard previews.
- Source/video history, playback, individual reruns, and completion reset.
- Direct library-root sources, archive pruning, and cached batch hashing.
- Route, concurrency, JavaScript state, bilingual browser, and Windows CI coverage.

## Already shipped

- Wan 2.2 image-to-video example in `example_workflows/`.
- Optional source moves, undo, existing-video import, and advanced loader/commit nodes.

## Later

- Multiple named libraries and independent ledgers.
- Ledger export/import and integrity checks.
- Server-managed batch plans that continue without an open browser tab.
- More native/custom video-writer adapters and advanced-mode example workflows.
- Per-source review tags and ratings.
- Additional community translations.

Features that preserve local-only operation and non-destructive defaults are preferred.
