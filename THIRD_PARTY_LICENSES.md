# Third-Party Licenses and Notices

This project includes third-party source code and compiled runtime code from the following projects.

---

## 1. Git `xdiff` (LibXDiff) — `vendor/git-2.55.0/xdiff/`

- **Upstream:** Git v2.55.0 (`https://github.com/git/git/tree/v2.55.0/xdiff`)
- **Files:** `xdiff.h`, `xdiffi.c`, `xdiffi.h`, `xemit.c`, `xemit.h`, `xinclude.h`, `xmacros.h`, `xmerge.c`, `xpatience.c`, `xprepare.c`, `xprepare.h`, `xtypes.h`, `xutils.c`, `xutils.h`
- **Copyright:**
  - Copyright (C) 2003 Davide Libenzi
  - Copyright (C) 2003-2006 Davide Libenzi, Johannes E. Schindelin (`xmerge.c`)
  - Copyright (C) 2003-2016 Davide Libenzi, Johannes E. Schindelin (`xpatience.c`)
- **License:** GNU Lesser General Public License, version 2.1 or (at your option) any later version (`LGPL-2.1-or-later`). See [`LICENSE`](./LICENSE) for the full text of LGPL-2.1.

---

## 2. Histogram Diff (`xhistogram.c`) — `vendor/git-2.55.0/xdiff/xhistogram.c`

- **Upstream:** Git v2.55.0 (`xdiff/xhistogram.c`, originally from JGit)
- **License:** Eclipse Distribution License v1.0 (`EDL-1.0`)

```text
Copyright (C) 2010, Google Inc.
and other copyright owners as documented in JGit's IP log.

This program and the accompanying materials are made available
under the terms of the Eclipse Distribution License v1.0 which
accompanies this distribution, is reproduced below, and is
available at http://www.eclipse.org/org/documents/edl-v10.php

All rights reserved.

Redistribution and use in source and binary forms, with or
without modification, are permitted provided that the following
conditions are met:

- Redistributions of source code must retain the above copyright
  notice, this list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above
  copyright notice, this list of conditions and the following
  disclaimer in the documentation and/or other materials provided
  with the distribution.

- Neither the name of the Eclipse Foundation, Inc. nor the
  names of its contributors may be used to endorse or promote
  products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND
CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES
OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT
NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT,
STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF
ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

---

## 3. `wasi-libc` (statically linked in `git-merge.wasm` via `wasi-sdk` 35)

- **Upstream:** WebAssembly `wasi-sdk` / `wasi-libc` (`https://github.com/WebAssembly/wasi-libc`)
- **Components used:** Standard C library routines (`malloc`/`calloc`/`realloc`/`free`, `memcpy`/`memset`/`memcmp`, etc.) linked into `git-merge.wasm` at compile time.
- **License:** `Apache-2.0 WITH LLVM-exception`, along with permissive components under `MIT` (including musl) and `BSD-2-Clause` / `BSD-3-Clause` / `ISC` as documented in the upstream `wasi-libc` `LICENSE` and `LICENSE-*` files.
