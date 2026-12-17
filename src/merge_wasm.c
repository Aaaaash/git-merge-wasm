/* SPDX-License-Identifier: LGPL-2.1-or-later */
/*
 * merge_wasm.c - thin WebAssembly ABI around Git's xdiff three-way merge
 * (xdl_merge, the same engine behind `git merge-file`).
 *
 * The xdiff sources are taken unmodified from Git v2.55.0.
 */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "git-compat-util.h" /* shim: pulls in regex_t + xmalloc decls */
#include "xdiff/xdiff.h"

/* ---- Git allocator shims (xdiff.h maps xdl_malloc -> xmalloc etc.) ---- */

void *xmalloc(size_t size)
{
	void *p = malloc(size ? size : 1);
	if (!p)
		abort();
	return p;
}

void *xcalloc(size_t n, size_t size)
{
	void *p = calloc(n ? n : 1, size ? size : 1);
	if (!p)
		abort();
	return p;
}

void *xrealloc(void *ptr, size_t size)
{
	void *p = realloc(ptr, size ? size : 1);
	if (!p)
		abort();
	return p;
}

/* ---- exported result layout (all little-endian int32) ---- */

typedef struct {
	int32_t ptr;       /* merged bytes in wasm memory (0 if none) */
	int32_t size;      /* byte length of merged output */
	int32_t conflicts; /* number of conflict hunks (>= 0) */
	int32_t status;    /* 0 = ok, negative = internal error */
} gm_result_t;

/* Option encodings shared with JS:
 * algorithm: 0=myers(default) 1=minimal 2=patience 3=histogram
 * style:     0=merge(default) 1=diff3 2=zdiff3
 * favor:     0=none(default) 1=ours 2=theirs 3=union
 * level:     <0 = Git merge-file default (XDL_MERGE_ZEALOUS_ALNUM)
 * marker_size: <=0 = Git default (7)
 * ws_flags:  bitmask of XDF_WHITESPACE_FLAGS (all=2, change=4, at-eol=8, cr-at-eol=16)
 */

__attribute__((export_name("gm_alloc")))
void *gm_alloc(int32_t n)
{
	return malloc(n > 0 ? (size_t)n : 1);
}

__attribute__((export_name("gm_free")))
void gm_free(void *p)
{
	free(p);
}

__attribute__((export_name("gm_free_result")))
void gm_free_result(gm_result_t *r)
{
	if (!r)
		return;
	if (r->ptr)
		free((void *)(intptr_t)r->ptr);
	free(r);
}

__attribute__((export_name("gm_version")))
const char *gm_version(void)
{
	return "git v2.55.0 xdiff (wasm32-wasi)";
}

static mmfile_t mkfile(int32_t ptr, int32_t len)
{
	mmfile_t f;
	f.size = (long)len;
	/* xdiff is fine with a valid non-NULL pointer for empty files */
	f.ptr = (len > 0) ? (char *)(intptr_t)ptr : (char *)"";
	return f;
}

static const char *label_or(int32_t ptr, const char *fallback)
{
	return ptr ? (const char *)(intptr_t)ptr : fallback;
}

__attribute__((export_name("gm_merge")))
gm_result_t *gm_merge(int32_t base_ptr, int32_t base_len,
		      int32_t ours_ptr, int32_t ours_len,
		      int32_t theirs_ptr, int32_t theirs_len,
		      int32_t algorithm, int32_t style, int32_t favor,
		      int32_t marker_size, int32_t level,
		      int32_t ancestor_label, int32_t ours_label,
		      int32_t theirs_label, int32_t ws_flags)
{
	gm_result_t *out = xmalloc(sizeof(*out));
	memset(out, 0, sizeof(*out));

	if (base_len < 0 || ours_len < 0 || theirs_len < 0 ||
	    (base_len > 0 && !base_ptr) ||
	    (ours_len > 0 && !ours_ptr) ||
	    (theirs_len > 0 && !theirs_ptr)) {
		out->status = -2;
		return out;
	}

	mmfile_t mmfs[3];
	/* Git merge-file order: file1 = ours, file2 = theirs, base = orig */
	mmfs[0] = mkfile(ours_ptr, ours_len);
	mmfs[1] = mkfile(base_ptr, base_len);
	mmfs[2] = mkfile(theirs_ptr, theirs_len);

	xmparam_t xmp;
	memset(&xmp, 0, sizeof(xmp));

	switch (algorithm) {
	case 1:
		xmp.xpp.flags = XDF_NEED_MINIMAL;
		break;
	case 2:
		xmp.xpp.flags = XDF_PATIENCE_DIFF;
		break;
	case 3:
		xmp.xpp.flags = XDF_HISTOGRAM_DIFF;
		break;
	case 0:
	default:
		xmp.xpp.flags = 0; /* myers */
		break;
	}

	if (ws_flags)
		xmp.xpp.flags |= ((unsigned long)ws_flags) & (unsigned long)XDF_WHITESPACE_FLAGS;

	xmp.level = (level < 0) ? XDL_MERGE_ZEALOUS_ALNUM : level;
	xmp.style = style;
	xmp.favor = favor;
	xmp.marker_size = marker_size;
	xmp.ancestor = label_or(ancestor_label, "base");
	xmp.file1 = label_or(ours_label, "ours");
	xmp.file2 = label_or(theirs_label, "theirs");

	mmbuffer_t result = { NULL, 0 };
	int conflicts = xdl_merge(&mmfs[1], &mmfs[0], &mmfs[2], &xmp, &result);
	if (conflicts < 0) {
		free(result.ptr);
		out->status = -1;
		return out;
	}

	out->ptr = (int32_t)(intptr_t)result.ptr;
	out->size = (int32_t)result.size;
	out->conflicts = conflicts;
	out->status = 0;
	return out;
}
