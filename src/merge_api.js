// SPDX-License-Identifier: LGPL-2.1-or-later
/*
 * Git three-way file merge, compiled from Git's own xdiff to WebAssembly.
 * Self-contained ESM module: works in browsers and Node.js (>= 18).
 *
 *   import { merge, mergeDetailed } from './git-merge.mjs';
 *   merge(oursText, theirsText, baseText[, options]) -> merged text
 *
 * Built from Git v2.55.0 xdiff (xdl_merge, the engine behind `git merge-file`).
 * The embedded wasm has zero imports.
 */

const WASM_BASE64 = '__WASM_BASE64__';

function b64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const { instance } = await WebAssembly.instantiate(b64ToBytes(WASM_BASE64), {});
const exp = instance.exports;
if (typeof exp._initialize === 'function') exp._initialize();
const memory = exp.memory;

const ALGORITHMS = { myers: 0, minimal: 1, patience: 2, histogram: 3 };
const STYLES = { merge: 0, diff3: 1, zdiff3: 2 };
const FAVORS = { none: 0, ours: 1, theirs: 2, union: 3 };
const LEVELS = { minimal: 0, eager: 1, zealous: 2, 'zealous-alnum': 3 };
const WHITESPACE_FLAGS = {
  none: 0,
  all: 1 << 1,         // XDF_IGNORE_WHITESPACE
  change: 1 << 2,      // XDF_IGNORE_WHITESPACE_CHANGE
  'at-eol': 1 << 3,    // XDF_IGNORE_WHITESPACE_AT_EOL
  'cr-at-eol': 1 << 4, // XDF_IGNORE_CR_AT_EOL
};

const encoder = new TextEncoder();
// A leading UTF-8 byte order mark is part of the merged text.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

function lookup(table, value, fallback, what) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(table, value)) {
    return table[value];
  }
  throw new TypeError(`Unknown ${what}: ${String(value)} (expected one of ${Object.keys(table).join(', ')})`);
}

function parseWhitespace(value) {
  if (value === undefined || value === null || value === false) return 0;
  if (value === true) return WHITESPACE_FLAGS.all;
  const parts = typeof value === 'string'
    ? value.split(/[\s,]+/).filter(Boolean)
    : Array.isArray(value)
      ? value
      : null;
  if (!parts) {
    throw new TypeError(`Unknown ignoreWhitespace: ${String(value)} (expected boolean, string, or array of ${Object.keys(WHITESPACE_FLAGS).join(', ')})`);
  }
  let mask = 0;
  for (const part of parts) {
    if (typeof part !== 'string' || !Object.prototype.hasOwnProperty.call(WHITESPACE_FLAGS, part)) {
      throw new TypeError(`Unknown ignoreWhitespace: ${String(part)} (expected one of ${Object.keys(WHITESPACE_FLAGS).join(', ')})`);
    }
    mask |= WHITESPACE_FLAGS[part];
  }
  return mask;
}

/**
 * Three-way merge of text.
 *
 * @param {string} a     "ours"   - the current side
 * @param {string} b     "theirs" - the other side
 * @param {string} base  common ancestor
 * @param {object|null} [options]
 *   algorithm: 'myers' (default) | 'minimal' | 'patience' | 'histogram'
 *   style:     'merge' (default) | 'diff3' | 'zdiff3'
 *   favor:     'none' (default) | 'ours' | 'theirs' | 'union'
 *   markerSize: number, default 7
 *   level:     'minimal' | 'eager' | 'zealous' | 'zealous-alnum' (default)
 *   ignoreWhitespace: false | true | 'none' | 'all' | 'change' | 'at-eol' | 'cr-at-eol' | string[]
 *   labels:    { ours, base, theirs } names used in conflict markers
 * @returns {{ text: string, conflicts: number, clean: boolean }}
 */
export function mergeDetailed(a, b, base, options = null) {
  if (typeof a !== 'string' || typeof b !== 'string' || typeof base !== 'string') {
    throw new TypeError('merge(a, b, base, options): a, b and base must be strings');
  }
  options ??= {};
  const algorithm = lookup(ALGORITHMS, options.algorithm, 0, 'algorithm');
  const style = lookup(STYLES, options.style, 0, 'style');
  const favor = lookup(FAVORS, options.favor, 0, 'favor');
  const level = lookup(LEVELS, options.level, -1, 'level');
  const wsFlags = parseWhitespace(options.ignoreWhitespace);
  const markerSize = options.markerSize === undefined ? 0 : Number(options.markerSize) | 0;
  const labels = options.labels || {};

  const allocations = [];
  function allocText(text, nulTerminate = false) {
    const bytes = encoder.encode(text);
    const size = bytes.length + (nulTerminate ? 1 : 0);
    const ptr = exp.gm_alloc(size || 1);
    if (!ptr) throw new Error('wasm out of memory');
    allocations.push(ptr);
    // Each allocation can grow memory and invalidate earlier views.
    const mem = new Uint8Array(memory.buffer);
    mem.set(bytes, ptr);
    if (nulTerminate) mem[ptr + bytes.length] = 0;
    return { ptr, length: bytes.length };
  }

  function allocLabel(label) {
    return label ? allocText(String(label), true).ptr : 0;
  }

  let resultPtr = 0;
  try {
    const ours = allocText(a);
    const theirs = allocText(b);
    const ancestor = allocText(base);

    resultPtr = exp.gm_merge(
      ancestor.ptr, ancestor.length,
      ours.ptr, ours.length,
      theirs.ptr, theirs.length,
      algorithm, style, favor, markerSize, level,
      allocLabel(labels.base), allocLabel(labels.ours), allocLabel(labels.theirs),
      wsFlags,
    );

    const view = new DataView(memory.buffer);
    const outPtr = view.getInt32(resultPtr, true);
    const outSize = view.getInt32(resultPtr + 4, true);
    const conflicts = view.getInt32(resultPtr + 8, true);
    const status = view.getInt32(resultPtr + 12, true);
    if (status !== 0) {
      throw new Error(`xdl_merge failed (status ${status})`);
    }
    let bytes = new Uint8Array(0);
    if (outSize > 0) bytes = new Uint8Array(memory.buffer, outPtr, outSize).slice();
    return {
      text: decoder.decode(bytes),
      conflicts,
      clean: conflicts === 0,
    };
  } finally {
    if (resultPtr) exp.gm_free_result(resultPtr);
    for (const ptr of allocations) exp.gm_free(ptr);
  }
}

/** Same as mergeDetailed, but returns only the merged text. */
export function merge(a, b, base, options = null) {
  return mergeDetailed(a, b, base, options).text;
}

/** Version string of the bundled xdiff. */
export const version = decoder.decode(
  new Uint8Array(memory.buffer, exp.gm_version(), 64)
).replace(/\0.*$/, '');
