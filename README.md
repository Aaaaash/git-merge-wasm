# git-merge-wasm

Git's own three-way text merge algorithm (`xdl_merge` from `xdiff/xmerge.c` — the exact engine behind `git merge-file`) compiled to WebAssembly.

- **Single-file ESM**: `git-merge.mjs` embeds the WebAssembly binary as base64, works directly in browsers and Node.js (`>= 18`), with zero runtime dependencies and zero external imports.
- **Raw WebAssembly**: `git-merge.wasm` (~39 KB) has zero Wasm imports and is also exported via `git-merge-wasm/wasm` for custom loaders or runtimes.
- **TypeScript ready**: ships with complete `.d.ts` definitions.
- **Unmodified upstream core**: compiled from unmodified **Git v2.55.0** `xdiff/` sources with a thin C ABI wrapper and minimal `wasi-libc` header shims.
- **Interactive playground**: open [`demo.html`](./demo.html) locally in any browser (works completely offline) or use the GitHub Pages deployment once enabled.

## Installation

```bash
npm install git-merge-wasm
```

## Usage

### JavaScript / TypeScript (Node.js or Browser)

```js
import { merge, mergeDetailed } from 'git-merge-wasm';

const text = merge(a, b, base);
// a    = ours   (current side)
// b    = theirs (other side)
// base = common ancestor

// With options:
const merged = merge(a, b, base, {
  algorithm: 'histogram', // 'myers' (default) | 'minimal' | 'patience' | 'histogram'
  style: 'zdiff3',        // 'merge' (default) | 'diff3' | 'zdiff3'
  favor: 'ours',          // 'none' (default) | 'ours' | 'theirs' | 'union'
  markerSize: 7,          // conflict marker width, default 7
  labels: { ours: 'a.txt', base: 'base.txt', theirs: 'b.txt' },
});

// Inspect conflict count and status:
const { text: out, conflicts, clean } = mergeDetailed(a, b, base, { style: 'diff3' });
```

Quick Node.js example:

```js
import { merge } from 'git-merge-wasm';

console.log(merge('1\nTWO\n3\n', '1\n2\nTHREE\n', '1\n2\n3\n'));
// 1\nTWO\nTHREE\n
```

Browser ESM example (served over HTTP(S), or open `demo.html` directly):

```html
<script type="module">
  import { merge } from './git-merge.mjs';
  console.log(merge(a, b, base));
</script>
```

> **Note on ESM / Top-Level Await:** `git-merge.mjs` is an ES module that instantiates its embedded Wasm binary via top-level `await WebAssembly.instantiate(...)`. It requires an ESM environment (Node.js `>= 18` or modern browsers/bundlers). If your runtime needs explicit binary loading (for example Cloudflare Workers or custom Wasm loaders), import the raw binary via `git-merge-wasm/wasm` (`git-merge.wasm`).

### API

- `merge(ours, theirs, base, options?)` → `string` — returns the merged text (including any conflict markers).
- `mergeDetailed(ours, theirs, base, options?)` → `{ text: string, conflicts: number, clean: boolean }` — returns the merged text, unresolved conflict hunk count, and whether the merge was conflict-free.
- `version` → `string` — embedded Git `xdiff` engine version string.

#### Options

| Option | Values | Equivalent in `git merge-file` |
| --- | --- | --- |
| `algorithm` | `'myers'` (default) \| `'minimal'` \| `'patience'` \| `'histogram'` | `--diff-algorithm=` |
| `style` | `'merge'` (default) \| `'diff3'` \| `'zdiff3'` | `--diff3` / `--zdiff3` |
| `favor` | `'none'` (default) \| `'ours'` \| `'theirs'` \| `'union'` | `--ours` / `--theirs` / `--union` |
| `markerSize` | positive integer (default `7`; non-positive falls back to `7`) | `--marker-size=` |
| `labels` | `{ ours?: string, base?: string, theirs?: string }` | `-L ours -L base -L theirs` |
| `level` | `'minimal'` \| `'eager'` \| `'zealous'` \| `'zealous-alnum'` (default) | internal `xmp.level` |
| `ignoreWhitespace` | `false` (default) \| `true` \| `'none'` \| `'all'` \| `'change'` \| `'at-eol'` \| `'cr-at-eol'` (or comma-separated / array) | `git merge -Xignore-all-space` / `-Xignore-space-change` / `-Xignore-space-at-eol` / `-Xignore-cr-at-eol` |

### CLI

```bash
npx git-merge-wasm [--algorithm=...] [--style=...] [--favor=...] [--level=...] \
                   [--ignore-whitespace=...] [--marker-size=N] \
                   [--label-ours=...] [--label-base=...] [--label-theirs=...] \
                   [--] <ours> <theirs> <base>
```

> **Argument order note:** Like the JS API `merge(a, b, base)`, the CLI takes `<ours> <theirs> <base>` (common ancestor **last**). This differs from `git merge-file <current> <base> <other>`.

- Writes merged text to `stdout` and `[conflicts: N]` to `stderr`.
- Exit code equals the number of unresolved conflicts (capped at `127`, matching `git merge-file`), or `2` on usage/IO error.

```bash
npx git-merge-wasm --style=diff3 a.txt b.txt base.txt
```

## Verification

`npm test` runs differential tests against system `git merge-file` (requiring Git `>= 2.35` for `--zdiff3`), comparing stdout byte-for-byte and exit codes, plus independent Git-upstream algorithm golden tests, JS API, raw Wasm, and CLI tests:

- **34 handcrafted test cases** (non-overlapping edits, conflicts, true adjacent edits, cascading overlaps, removed tail conflicts, empty files, missing trailing newlines, CRLF/mixed EOLs, UTF-8/CJK/emoji, repeated lines, `zdiff3` common head/tail, stacked conflicts, structured C code `myers` vs `histogram`/`patience`, etc.) × **12 option combinations** = 408 checks
- **200 randomly generated three-way inputs** (160 small fuzz + 40 large 60–200 line code-structured block-edit/move fuzz) × **5 algorithm/option runs** = 1,000 checks
- **27 unit, algorithm & CLI tests** covering Git upstream `t6403-merge-file.sh` and `t6427-diff3-conflict-markers.sh` merge scenarios (golden assertions independent of local Git), `ignoreWhitespace` parity with `git merge -Xignore-*`, real 20,000-line three-way merges with Wasm memory stability checks, >127 conflict counting and CLI exit-code capping, NUL-byte preservation, input validation, error handling, UTF-8 BOM preservation, `level` refinement modes, `markerSize` edge cases, zero-import raw Wasm instantiation, and CLI behavior

Result: **1,408 differential checks + 27 unit/algorithm/CLI tests passed, 0 differences**.

Performance (Apple Silicon, Node.js 24): ~**1.5 ms** for a three-way merge of 20,000 lines.

## Scope & Limitations

- Performs **single-file three-way text merges**, semantically equivalent to `git merge-file` (the low-level content merge used inside `git merge`).
- Does **not** perform tree-level `merge-ort` / `merge-recursive` operations (rename detection, file add/delete conflicts, directory/file conflicts, submodules), which require a full Git object database.
- Inputs are UTF-8 strings; binary file detection is not performed (`git merge-file` rejects NUL-containing binary files, whereas this module merges whatever text is passed in).

## Rebuilding from Source

```bash
npm run build:wasm    # Uses wasi-sdk 35 (auto-downloads to vendor/ on macOS/Linux arm64/x86_64 if WASI_SDK is unset)
npm run build:bundle  # Regenerates git-merge.mjs and demo.html from git-merge.wasm
npm test
```

The core compilation command is a single `clang` invocation:

```bash
clang --target=wasm32-wasip1 -O3 -mexec-model=reactor -Isrc/shim -Ivendor/git-2.55.0 \
  src/merge_wasm.c vendor/git-2.55.0/xdiff/{xdiffi,xemit,xhistogram,xmerge,xpatience,xprepare,xutils}.c \
  -Wl,--no-entry -Wl,--export-memory -Wl,--strip-debug -o git-merge.wasm
```

## Project Layout

- `git-merge.mjs` — ready-to-use single-file ESM module (base64-embedded Wasm)
- `git-merge.d.ts` — TypeScript type definitions
- `git-merge.wasm` — raw WebAssembly binary (~39 KB, zero imports)
- `demo.html` — standalone offline interactive playground
- `cli.mjs` — Node.js CLI wrapper (`git-merge-wasm` bin)
- `test.mjs` — differential tests against `git merge-file` + API/Wasm/CLI tests
- `src/merge_wasm.c` — thin C ABI wrapper (`gm_merge`, `gm_alloc`, `gm_free`, `gm_free_result`, `gm_version`)
- `src/merge_api.js` — JS API template bundled into `git-merge.mjs`
- `src/shim/` — minimal headers (`git-compat-util.h`, `regex.h`) to compile `xdiff/` standalone against `wasi-libc`
- `src/demo_template.html`, `src/demo_ui.js` — source templates for `demo.html`
- `vendor/git-2.55.0/xdiff/` — unmodified Git v2.55.0 `xdiff` sources
- `build.sh`, `build.mjs` — Wasm compile and bundle scripts

## License

This project is licensed under the **GNU Lesser General Public License v2.1 or later (`LGPL-2.1-or-later`)** — see [`LICENSE`](./LICENSE).

Because `git-merge.wasm` and `git-merge.mjs` include compiled code from Git's `xdiff` (`LGPL-2.1-or-later`, with `xhistogram.c` under `EDL-1.0`) and `wasi-libc` (`Apache-2.0 WITH LLVM-exception` / `MIT` / `BSD`), see [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) for full notices and attribution. Complete corresponding source code and build scripts are provided in this repository (`https://github.com/Aaaaash/git-merge-wasm`), and the standalone `git-merge.wasm` binary is shipped alongside `git-merge.mjs` so downstream users can inspect, rebuild, or replace the library in accordance with LGPL-2.1.
