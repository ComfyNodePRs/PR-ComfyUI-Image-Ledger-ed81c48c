# Release process

1. Confirm the working tree is clean and CI is green.
2. Test global tracking with move-on-success both disabled and enabled on disposable files. Verify renamed copies, changed contents at the same path, same-basename sources in different categories, and undo.
3. Test the Visual Queue → Commit Finished Video path and the included native Wan workflow in a current ComfyUI install. Record exact backend/frontend versions. Verify multiple-loader/final-writer bindings, failed and interrupted runs, preview-only outputs, and a successful final video.
4. Update both READMEs, `CHANGELOG.md`, and the version in `pyproject.toml`.
5. Commit with `release: vX.Y.Z` and create an annotated `vX.Y.Z` tag.
6. Create a GitHub release using the changelog section and attach no private runtime data.
7. Pushing the version change in `pyproject.toml` to `main` publishes to the ComfyUI Registry through `.github/workflows/publish.yml`. This needs the `REGISTRY_ACCESS_TOKEN` repository secret.
8. Monitor issues after release and document compatibility findings.

For v0.3.0 compatibility follow-up and future releases, additionally verify category and selected-image batches, pause/resume, stop-after-current, both failure policies, deleted queue entries, browser disconnect/reconnect, and ComfyUI restart. A paused or disconnected batch must never resubmit an accepted source. Switching graphs must not change its captured workflow. Check history video playback and completion reset without deleting outputs.

Keep README version and validation notices consistent with the release notes. Replace or accompany the sample UI previews with a real-run demonstration using [LAUNCH.md](LAUNCH.md). Browser fixture tests are not a substitute for these real ComfyUI checks.

v0.3.0 was published at the maintainer's request with real ComfyUI/GPU validation pending. This limitation is disclosed in both READMEs and the release notes; keep it visible until a real run has been verified.
