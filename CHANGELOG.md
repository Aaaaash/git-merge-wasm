# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-17

### Added

- WebAssembly build of Git v2.55.0 `xdiff` (`xdl_merge`) with zero Wasm imports (`git-merge.wasm`, ~39 KB).
- Zero-dependency single-file ESM module (`git-merge.mjs`) exporting `merge()`, `mergeDetailed()`, and `version`.
- TypeScript declarations (`git-merge.d.ts`) and package subpath exports (`./wasm`, `./git-merge.wasm`).
- Node.js CLI (`git-merge-wasm`) supporting `--algorithm`, `--style`, `--favor`, `--level`, `--marker-size`, `--label-*`, `-v`/`--version`, `-h`/`--help`, and `--`.
- Offline interactive browser playground (`demo.html`).
- Differential test suite against `git merge-file` (1,124 checks) plus API, raw Wasm, and CLI tests.
- Cross-platform `build.sh` (macOS/Linux `arm64`/`x86_64`), GitHub Actions CI, and GitHub Pages workflow.
