# Contributing

Bug reports, compatibility findings, translations, documentation fixes, and focused pull requests are welcome.

## Before opening an issue

- Search existing issues and reproduce on a recent ComfyUI version.
- Back up source images before testing file-moving behavior.
- Do not attach private workflows, source images, databases, tokens, or unredacted logs.

## Development checks

```bash
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
python -m compileall -q -x '[\\/]\.venv[\\/]' .
npm run check
npm test
```

For browser integration checks, run `npm ci`, then `npm run test:browser` with installed Chrome. On Linux, install Chromium with `npx playwright install --with-deps chromium` and set `LEDGER_BROWSER_CHANNEL=chromium`. Playwright is a development dependency; ComfyUI users do not need npm or additional runtime packages.

`node tests/test_frontend_browser.cjs --screenshots` refreshes the bilingual README previews. The harness uses sample records and illustrative thumbnails. It verifies browser interactions, not GPU generation or real ComfyUI compatibility; those require the manual release checks in [docs/RELEASING.md](docs/RELEASING.md).

## Pull requests

- Keep changes focused and explain user-visible behavior.
- Add or update tests for backend logic.
- Update both READMEs when installation or behavior changes.
- Preserve the non-destructive default: file moves must remain opt-in.
- Never weaken input/output path containment.
- Add an entry under `Unreleased` in `CHANGELOG.md`.

Contributions are licensed under the MIT License.
