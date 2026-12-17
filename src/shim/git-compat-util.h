/* SPDX-License-Identifier: LGPL-2.1-or-later */
/*
 * Minimal replacement for Git's git-compat-util.h, just enough to compile
 * the xdiff/ directory standalone on wasi-libc.
 *
 * xdiff only needs the C standard library plus Git's xmalloc family.
 * We map xmalloc/xcalloc/xrealloc to plain malloc wrappers implemented in
 * merge_wasm.c.
 */
#ifndef GIT_COMPAT_UTIL_H
#define GIT_COMPAT_UTIL_H

#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include <limits.h>
#include <stdarg.h>

#include "regex.h" /* shim: xdiff.h only stores regex_t * in a struct */

void *xmalloc(size_t size);
void *xcalloc(size_t n, size_t size);
void *xrealloc(void *ptr, size_t size);

/* Git helpers used by xdiff internals */
#define signed_add_overflows(a, b) ((b) > 0 && (a) > LONG_MAX - (b))
#define BUG(...) abort()
#define UNUSED __attribute__((unused))

#endif /* GIT_COMPAT_UTIL_H */
