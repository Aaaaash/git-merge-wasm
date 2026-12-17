# Contributing to git-merge-wasm

Thank you for your interest in contributing!

## Prerequisites

- **Node.js `>= 18`**
- **Git `>= 2.35`** (required for `--zdiff3` in the differential test suite)
- **Optional (only when rebuilding `git-merge.wasm`)**: `wasi-sdk` 35 (`build.sh` downloads it automatically on macOS/Linux `arm64`/`x86_64`, or you can set `WASI_SDK=/path/to/wasi-sdk`)

## Development Workflow

```bash
# Run the full test suite (differential tests + API/Wasm/CLI tests)
npm test

# Rebuild git-merge.mjs and demo.html after editing src/merge_api.js or src/demo_*
npm run build:bundle

# Recompile git-merge.wasm after editing src/merge_wasm.c, src/shim/*, or vendor/
npm run build
```

## Updating Upstream Git `xdiff/`

1. Copy the unmodified `xdiff/` sources from the target Git release tag into `vendor/git-<version>/xdiff/`.
2. Update the version path in `build.sh`, `src/merge_wasm.c` (`gm_version()`), `README.md`, and `THIRD_PARTY_LICENSES.md`.
3. Recompile with `npm run build` and verify with `npm test`.

## Guidelines

- Keep the library **zero-dependency** at runtime.
- Keep `vendor/git-*/xdiff/` **unmodified**; put any compatibility glue in `src/shim/` or `src/merge_wasm.c`.
- Keep all documentation, code comments, UI copy, and tests in **English**.
- Ensure `npm run build:bundle` and `npm test` pass with no uncommitted bundle drift before opening a pull request.
- Contributions to this repository are licensed under `LGPL-2.1-or-later`.
