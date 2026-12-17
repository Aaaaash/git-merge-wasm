/* SPDX-License-Identifier: LGPL-2.1-or-later */
/*
 * wasi-libc has no <regex.h>. xdiff.h embeds a `regex_t **ignore_regex`
 * pointer in xpparam_t (for Git's -I<regex> diff option). Our binding never
 * sets ignore_regex, so the regex path is dead code; we only need types
 * and a stub to satisfy the compiler/linker.
 */
#ifndef SHIM_REGEX_H
#define SHIM_REGEX_H

#include <stddef.h>

typedef struct {
	size_t re_nsub;
} regex_t;

typedef int regoff_t;

typedef struct {
	regoff_t rm_so;
	regoff_t rm_eo;
} regmatch_t;

#ifndef REG_STARTEND
#define REG_STARTEND 4
#endif

static inline int regexec_buf(const regex_t *preg, const char *buf, size_t size,
			      size_t nmatch, regmatch_t pmatch[], int eflags)
{
	(void)preg; (void)buf; (void)size; (void)nmatch; (void)pmatch; (void)eflags;
	return -1;
}

#endif
