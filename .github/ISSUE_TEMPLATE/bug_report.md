---
name: Bug report
about: Report a mismatch with git merge-file or another bug
title: "[bug] "
labels: bug
---

## Description

A clear description of the bug.

## Minimal Reproduction

```js
import { mergeDetailed } from 'git-merge-wasm';

const a = '...';
const b = '...';
const base = '...';
console.log(mergeDetailed(a, b, base, {}));
```

## Expected Behavior

What you expected to happen (include `git merge-file` output if reporting a parity mismatch).

## Environment

- `git-merge-wasm` version:
- Runtime (Node.js / browser & version):
- `git --version` (if comparing against Git):
- OS:
