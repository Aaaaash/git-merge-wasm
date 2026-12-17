// SPDX-License-Identifier: LGPL-2.1-or-later

/** Diff algorithm, with numeric codes in the same order as the names. */
export type MergeAlgorithm = 'myers' | 'minimal' | 'patience' | 'histogram' | 0 | 1 | 2 | 3;

/** Conflict marker format, with numeric codes in the same order as the names. */
export type MergeStyle = 'merge' | 'diff3' | 'zdiff3' | 0 | 1 | 2;

/** Conflict resolution strategy, with numeric codes in the same order as the names. */
export type MergeFavor = 'none' | 'ours' | 'theirs' | 'union' | 0 | 1 | 2 | 3;

/** Conflict refinement level. Codes 0 through 3 follow the names in order, and -1 selects the default. */
export type MergeLevel = 'minimal' | 'eager' | 'zealous' | 'zealous-alnum' | -1 | 0 | 1 | 2 | 3;

/** Whitespace comparison mode when diffing each side against the base. */
export type MergeIgnoreWhitespace = 'none' | 'all' | 'change' | 'at-eol' | 'cr-at-eol';

/** Names shown next to conflict markers. Empty labels use the default names. */
export interface MergeLabels {
  /** Current side, defaulting to "ours". */
  ours?: string;
  /** Common ancestor in diff3 and zdiff3 output, defaulting to "base". */
  base?: string;
  /** Other side, defaulting to "theirs". */
  theirs?: string;
}

/** Options shared by merge and mergeDetailed. */
export interface MergeOptions {
  /** Algorithm for comparing each side with the base. Defaults to "myers". */
  algorithm?: MergeAlgorithm | null;
  /** Format for unresolved conflicts. Defaults to "merge". */
  style?: MergeStyle | null;
  /** How to resolve conflicting changes. Defaults to "none" to leave markers. */
  favor?: MergeFavor | null;
  /** Number of characters per conflict marker. Nonpositive values use the default of 7. */
  markerSize?: number;
  /** How aggressively xdiff refines conflicts. Defaults to "zealous-alnum". */
  level?: MergeLevel | null;
  /**
   * Ignore whitespace differences when computing diffs (like Git's -Xignore-* merge options).
   * Accepts a mode name, comma-separated names, an array of mode names, or true (same as "all").
   */
  ignoreWhitespace?: boolean | MergeIgnoreWhitespace | readonly MergeIgnoreWhitespace[] | (string & {}) | null;
  /** Custom names for the conflict markers. */
  labels?: MergeLabels | null;
}

/** Merged text and the status of unresolved conflicts. */
export interface MergeResult {
  /** The full merged text, including markers for unresolved conflicts. */
  text: string;
  /** Number of unresolved conflict blocks. */
  conflicts: number;
  /** True when there are no unresolved conflicts. */
  clean: boolean;
}

/**
 * Merge two versions of a text against their common ancestor.
 * @param ours Current version.
 * @param theirs Other version.
 * @param base Common ancestor.
 * @param options Merge settings. Omit or pass null for the defaults.
 * @returns Merged text including any unresolved conflict markers.
 */
export function merge(ours: string, theirs: string, base: string, options?: MergeOptions | null): string;

/**
 * Merge two versions and report the number of unresolved conflicts.
 * @param ours Current version.
 * @param theirs Other version.
 * @param base Common ancestor.
 * @param options Merge settings. Omit or pass null for the defaults.
 * @returns The merged text, conflict count and clean status.
 */
export function mergeDetailed(ours: string, theirs: string, base: string, options?: MergeOptions | null): MergeResult;

/** Version string of the embedded Git xdiff engine. */
export const version: string;
