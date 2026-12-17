// Compare against system `git merge-file`, then check the API, raw Wasm and CLI.
// Usage: node test.mjs
import { merge, mergeDetailed, version } from './git-merge.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const git = spawnSync('git', ['--version'], { encoding: 'utf8' });
if (git.error || git.status !== 0) {
  console.error(`Git is required for differential tests. ${git.error?.message || git.stderr}`);
  process.exit(1);
}
const match = /^git version (\d+)\.(\d+)/.exec(git.stdout);
if (!match || Number(match[1]) < 2 || (Number(match[1]) === 2 && Number(match[2]) < 35)) {
  console.error(`Git >= 2.35 is required for --zdiff3. Found ${git.stdout.trim()}`);
  process.exit(1);
}
console.log(git.stdout.trim());

const dir = mkdtempSync(join(tmpdir(), 'gm-test-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const fOurs = join(dir, 'ours');
const fTheirs = join(dir, 'theirs');
const fBase = join(dir, 'base');

const cleanEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: devNull,
  GIT_CONFIG_SYSTEM: devNull,
  GIT_CONFIG_NOSYSTEM: '1',
  HOME: dir,
};

function runGit(ours, theirs, base, options) {
  writeFileSync(fOurs, ours, 'utf8');
  writeFileSync(fTheirs, theirs, 'utf8');
  writeFileSync(fBase, base, 'utf8');
  const args = ['merge-file', '-p'];
  if (options.algorithm && options.algorithm !== 'myers') args.push(`--diff-algorithm=${options.algorithm}`);
  if (options.style === 'diff3') args.push('--diff3');
  if (options.style === 'zdiff3') args.push('--zdiff3');
  if (options.favor === 'ours' || options.favor === 'theirs' || options.favor === 'union') {
    args.push(`--${options.favor}`);
  }
  if (options.markerSize !== undefined) args.push(`--marker-size=${options.markerSize}`);
  const labels = options.labels || {};
  args.push('-L', labels.ours || 'ours', '-L', labels.base || 'base', '-L', labels.theirs || 'theirs');
  args.push(fOurs, fBase, fTheirs);
  const r = spawnSync('git', args, { env: cleanEnv, cwd: dir });
  if (r.error) throw r.error;
  if (r.status === null || r.status > 127) throw new Error('git merge-file failed: ' + r.stderr);
  return { out: r.stdout, code: r.status, stderr: r.stderr.toString() };
}

let pass = 0;
let fail = 0;
const failures = [];

function check(name, ours, theirs, base, options = {}) {
  const g = runGit(ours, theirs, base, options);
  const m = mergeDetailed(ours, theirs, base, options);
  const mBytes = Buffer.from(m.text, 'utf8');
  const ok = g.out.equals(mBytes) && g.code === Math.min(m.conflicts, 127);
  if (ok) pass++;
  else {
    fail++;
    failures.push({ name, options, git: { text: g.out.toString('utf8'), code: g.code, stderr: g.stderr }, wasm: m });
  }
}

// ---------- handcrafted cases ----------
const cases = [
  ['non-overlapping edits', 'one\nTWO\nthree\nfour\nfive\n', 'one\ntwo\nthree\nFOUR\nfive\n', 'one\ntwo\nthree\nfour\nfive\n'],
  ['conflict', 'one\nTWO\nthree\n', 'one\n2\nthree\n', 'one\ntwo\nthree\n'],
  ['same change both sides', 'one\nX\nthree\n', 'one\nX\nthree\n', 'one\ntwo\nthree\n'],
  ['adjacent changes', 'one\nA\ntwo\nthree\n', 'one\ntwo\nB\nthree\n', 'one\ntwo\nthree\n'],
  ['insert same spot different', 'one\nX\nthree\n', 'one\nY\nthree\n', 'one\nthree\n'],
  ['insert same spot same text', 'one\nX\nthree\n', 'one\nX\nthree\n', 'one\nthree\n'],
  ['delete vs modify', 'one\nthree\n', 'one\nTWO\nthree\n', 'one\ntwo\nthree\n'],
  ['both delete', 'one\nthree\n', 'one\nthree\n', 'one\ntwo\nthree\n'],
  ['both append', 'one\ntwo\nA\n', 'one\ntwo\nB\n', 'one\ntwo\n'],
  ['two conflict hunks', 'A\n2\n3\n4\nB\n', 'X\n2\n3\n4\nY\n', '1\n2\n3\n4\n5\n'],
  ['empty base both add same', 'hello\n', 'hello\n', ''],
  ['empty base both add diff', 'hello\n', 'world\n', ''],
  ['ours empty', '', 'one\ntwo\n', 'one\ntwo\n'],
  ['theirs empty', 'one\ntwo\n', '', 'one\ntwo\n'],
  ['all empty', '', '', ''],
  ['base only', 'x\n', 'x\n', 'x\n'],
  ['no newline base, ours changes', 'one\nTWO', 'one\ntwo', 'one\ntwo'],
  ['no newline added by ours', 'one\ntwo\n', 'one\ntwo', 'one\ntwo'],
  ['no newline removed by theirs', 'one\ntwo', 'one\ntwo\n', 'one\ntwo\n'],
  ['crlf', 'one\r\nTWO\r\nthree\r\n', 'one\r\n2\r\nthree\r\n', 'one\r\ntwo\r\nthree\r\n'],
  ['chinese', '第一段\n你好世界\n第三段\n', '第一段\n世界你好\n第三段\n', '第一段\n你好\n第三段\n'],
  ['emoji', 'a\n🍎\nc\n', 'a\n🍊\nc\n', 'a\n🍋\nc\n'],
  ['latin1-ish accented', 'café\nnaïve\n', 'café\nnaïve!\n', 'café\nnaive\n'],
  ['many lines clean', 'L1\nL2\nL3\nL4\nL5\nL6\nL7\nL8\n', 'L1\nL2x\nL3\nL4\nL5\nL6\nL7\nL8\n', 'L1\nL2\nL3\nL4\nL5\nL6\nL7\nL8\n'],
  ['repeated lines conflict', 'a\na\na\n', 'a\nb\na\n', 'a\na\na\n'],
  ['zdiff3 common head and tail inside conflict',
    'line1\nshared-head\nA\nshared-tail\nline3\n',
    'line1\nshared-head\nB\nshared-tail\nline3\n',
    'line1\nbase\nline3\n'],
  ['stacked conflict blocks', 'a\n1\nb\n2\nc\n', 'a\nX\nb\nY\nc\n', 'a\nbase1\nb\nbase2\nc\n'],
  ['true adjacent line edits', '1\nA\n3\n4\n', '1\n2\nB\n4\n', '1\n2\n3\n4\n'],
  ['cascading overlapping hunks',
    'A\nB\nC\n4\nE\nF\nG\n8\n',
    '1\nX\nY\nZ\nW\n6\n7\n8\n',
    '1\n2\n3\n4\n5\n6\n7\n8\n'],
  ['removed tail conflict', '1\n2\n3\n', '1\n2\n3\n4\n5X\n6\n', '1\n2\n3\n4\n5\n6\n'],
  ['eof no-lf conflict', 'row1\nrow2\nrow3a', 'row1\nrow2\nrow3b', 'row1\nrow2\nrow3'],
  ['crlf no-lf eof conflict', '1\r\n2\r\n4', '1\r\n2\r\n5', '1\r\n2\r\n3'],
  ['mixed crlf ours and lf theirs', '1\r\nA\r\n3\r\n', '1\nB\n3\n', '1\r\n2\r\n3\r\n'],
  ['myers vs histogram structured code',
    [
      'int beta(int n)', '{', '\twhile (n < 20)', '\t{', '\t\tn += 1;', '\t}', '\treturn n;', '}',
      '',
      'int gamma(int a, int b, int c)', '{', '\tif (c == 0)', '\t{', '\t\treturn a;', '\t}', '\treturn b;', '}', '',
    ].join('\n'),
    [
      'int alpha(int a, int b)', '{', '\tif (a == 0)', '\t{', '\t\treturn b;', '\t}', '\treturn a;', '}',
      '',
      'int beta(int n)', '{', '\twhile (n > 25)', '\t{', '\t\tn -= 1;', '\t}', '\treturn n;', '}', '',
    ].join('\n'),
    [
      'int alpha(int a, int b)', '{', '\tif (a == 0)', '\t{', '\t\treturn b;', '\t}', '\treturn a;', '}',
      '',
      'int beta(int n)', '{', '\twhile (n < 20)', '\t{', '\t\tn += 1;', '\t}', '\treturn n;', '}', '',
    ].join('\n')],
];

const OPTION_SETS = [
  {},
  { style: 'diff3' },
  { style: 'zdiff3' },
  { algorithm: 'minimal' },
  { algorithm: 'patience' },
  { algorithm: 'histogram' },
  { favor: 'ours' },
  { favor: 'theirs' },
  { favor: 'union' },
  { markerSize: 11 },
  { style: 'diff3', labels: { ours: 'a.txt', base: 'base.txt', theirs: 'b.txt' } },
  { style: 'zdiff3', algorithm: 'histogram', markerSize: 5 },
];

for (const [name, ours, theirs, base] of cases) {
  for (const opts of OPTION_SETS) check(name, ours, theirs, base, opts);
}

// ---------- fuzz ----------
let seed = 0x12345678;
function rnd() {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 0x100000000;
}
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }

function randomText(n, alphabet, opts = {}) {
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(pick(alphabet));
  let s = lines.join('\n');
  if (s.length && (opts.newline !== false)) s += '\n';
  return s;
}
function edit(text, alphabet) {
  let lines = text.length ? text.replace(/\n$/, '').split('\n') : [];
  const ops = 1 + Math.floor(rnd() * 3);
  for (let k = 0; k < ops; k++) {
    const op = pick(['replace', 'insert', 'delete', 'replace', 'insert']);
    if (lines.length === 0) { lines.push(pick(alphabet)); continue; }
    const i = Math.floor(rnd() * (lines.length + 1));
    if (op === 'insert') lines.splice(i, 0, pick(alphabet));
    else if (op === 'delete' && lines.length > 0) lines.splice(Math.min(i, lines.length - 1), 1);
    else if (op === 'replace') lines[Math.min(i, lines.length - 1)] = pick(alphabet);
  }
  return lines.join('\n') + (rnd() < 0.85 ? '\n' : '');
}

const alphabet = ['a', 'b', 'c', 'd', 'x', 'y', '中', '', '  ', '};', '{'];
const fuzzOptions = OPTION_SETS;
let fuzzCount = 0;
for (let i = 0; i < 160; i++) {
  const n = 1 + Math.floor(rnd() * 12);
  const base = randomText(n, alphabet, { newline: rnd() < 0.85 });
  const ours = rnd() < 0.15 ? base : edit(base, alphabet);
  const theirs = rnd() < 0.15 ? base : edit(base, alphabet);
  const opts = pick(fuzzOptions);
  check(`fuzz#${i}`, ours, theirs, base, opts);
  fuzzCount++;
  // also compare all 4 algorithms on the same input
  for (const algorithm of ['myers', 'minimal', 'patience', 'histogram']) {
    check(`fuzz#${i}/${algorithm}`, ours, theirs, base, { ...opts, algorithm });
  }
}

// Larger code-like fuzz with multi-line block edits, moves and repeated syntax tokens
const codeAlphabet = [
  'function run(x) {', '\tif (x > 0) {', '\t\treturn x;', '\t}', '\tfor (let i = 0; i < n; i++) {',
  '\t\tsum += i;', '\t}', '}', '', '  ', 'const v = 1;', 'const v = 2;', 'break;', 'continue;', '// note',
];
function editBlock(text, pool) {
  let lines = text.length ? text.replace(/\n$/, '').split('\n') : [];
  const ops = 3 + Math.floor(rnd() * 8);
  for (let k = 0; k < ops; k++) {
    const op = pick(['replace', 'insertBlock', 'deleteBlock', 'moveBlock', 'replace']);
    if (lines.length === 0) { lines.push(pick(pool)); continue; }
    const i = Math.floor(rnd() * lines.length);
    const span = 1 + Math.floor(rnd() * Math.min(6, lines.length - i));
    if (op === 'insertBlock') {
      const added = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => pick(pool));
      lines.splice(i, 0, ...added);
    } else if (op === 'deleteBlock') {
      lines.splice(i, span);
    } else if (op === 'moveBlock' && lines.length > span) {
      const moved = lines.splice(i, span);
      const dst = Math.floor(rnd() * (lines.length + 1));
      lines.splice(dst, 0, ...moved);
    } else {
      lines[i] = pick(pool);
    }
  }
  return lines.join('\n') + (rnd() < 0.9 ? '\n' : '');
}

for (let i = 0; i < 40; i++) {
  const n = 60 + Math.floor(rnd() * 140);
  const base = randomText(n, codeAlphabet, { newline: rnd() < 0.9 });
  const ours = editBlock(base, codeAlphabet);
  const theirs = editBlock(base, codeAlphabet);
  const style = pick(['merge', 'diff3', 'zdiff3']);
  const favor = pick(['none', 'none', 'none', 'ours', 'theirs', 'union']);
  const opts = { style, favor };
  check(`large-fuzz#${i}`, ours, theirs, base, opts);
  fuzzCount++;
  for (const algorithm of ['myers', 'minimal', 'patience', 'histogram']) {
    check(`large-fuzz#${i}/${algorithm}`, ours, theirs, base, { ...opts, algorithm });
  }
}

console.log(`handcrafted+option combos & fuzz: ${pass} passed, ${fail} failed (${fuzzCount} random inputs)`);
if (fail) {
  for (const f of failures.slice(0, 5)) {
    console.log('FAIL', f.name, JSON.stringify(f.options));
    console.log('--- git ---\n' + f.git.text, 'code', f.git.code, f.git.stderr);
    console.log('--- wasm ---\n' + f.wasm.text, 'conflicts', f.wasm.conflicts);
  }
  process.exit(1);
}
assert.equal(pass, cases.length * OPTION_SETS.length + fuzzCount * 5);

// ---------- API and raw WebAssembly ----------
const conflict = ['left\n', 'right\n', 'original\n'];
const expected = '<<<<<<< ours\nleft\n=======\nright\n>>>>>>> theirs\n';

test('merge and mergeDetailed accept omitted, undefined and null options', () => {
  assert.equal(merge(...conflict), expected);
  for (const options of [undefined, null, {}]) {
    assert.equal(merge(...conflict, options), expected);
    assert.deepEqual(mergeDetailed(...conflict, options), {
      text: expected, conflicts: 1, clean: false,
    });
  }
  assert.deepEqual(mergeDetailed('', '', ''), { text: '', conflicts: 0, clean: true });
});

test('all inputs must be strings', () => {
  for (const bad of [null, undefined, 1, {}, new Uint8Array()]) {
    for (const index of [0, 1, 2]) {
      const args = [...conflict];
      args[index] = bad;
      assert.throws(() => merge(...args), { name: 'TypeError', message: /must be strings/ });
    }
  }
});

test('invalid option names and non-integer codes fail with a useful error', () => {
  for (const key of ['algorithm', 'style', 'favor', 'level']) {
    for (const value of ['unknown', 'constructor', 1.5, false]) {
      assert.throws(() => mergeDetailed(...conflict, { [key]: value }), {
        name: 'TypeError', message: new RegExp(`Unknown ${key}`),
      });
    }
  }
  for (const value of ['unknown', 'constructor', ['toString'], 123, {}]) {
    assert.throws(() => mergeDetailed(...conflict, { ignoreWhitespace: value }), {
      name: 'TypeError', message: /Unknown ignoreWhitespace/,
    });
  }
});

test('a label conversion error after partial allocation leaves the API usable', () => {
  const labels = { base: 'ancestor', ours: 'left', theirs: { toString() { throw new Error('bad label'); } } };
  assert.throws(() => merge(...conflict, { labels }), /bad label/);
  assert.equal(merge(...conflict), expected);
});

test('leading UTF-8 byte order marks and CRLF survive a clean merge', () => {
  const text = '\uFEFFchanged\r\n';
  const original = '\uFEFForiginal\r\n';
  assert.equal(merge(text, original, original), text);
});

test('named and numeric merge levels control conflict refinement', () => {
  const same = ['same\n', 'same\n', 'base\n'];
  const tail = ['A\ncommon\n', 'B\ncommon\n', 'base\n'];
  const gap = '!\n'.repeat(4);
  const punctuation = [`A\n${gap}B\n`, `C\n${gap}D\n`, 'base\n'];
  const levels = ['minimal', 'eager', 'zealous', 'zealous-alnum'];
  for (const [code, name] of levels.entries()) {
    for (const level of [name, code]) {
      assert.equal(mergeDetailed(...same, { level }).clean, code > 0);
      assert.equal(merge(...tail, { level }).endsWith('common\n'), code >= 2);
      assert.equal(mergeDetailed(...punctuation, { level }).conflicts, code === 2 ? 2 : 1);
    }
  }
  assert.equal(merge(...punctuation), merge(...punctuation, { level: 'zealous-alnum' }));
});

test('marker width applies to all diff3 markers and defaults to seven for nonpositive sizes', () => {
  for (const markerSize of [-1, 0, 1, 3, 7, 40]) {
    const width = markerSize > 0 ? markerSize : 7;
    assert.equal(merge(...conflict, { style: 'diff3', markerSize }), [
      '<'.repeat(width) + ' ours', 'left', '|'.repeat(width) + ' base', 'original',
      '='.repeat(width), 'right', '>'.repeat(width) + ' theirs', '',
    ].join('\n'));
  }
});

test('repeated calls and large real three-way merges remain stable without leaking Wasm memory', async () => {
  // Real 20,000-line three-way merge where both sides modify scattered lines (exercises xdl_do_merge)
  const baseLines = Array.from({ length: 20000 }, (_, i) => `record-${i}: payload line`);
  const oursLines = [...baseLines];
  const theirsLines = [...baseLines];
  for (let i = 100; i < 20000; i += 500) oursLines[i] = `record-${i}: updated by ours`;
  for (let i = 350; i < 20000; i += 500) theirsLines[i] = `record-${i}: updated by theirs`;
  const baseLarge = baseLines.join('\n') + '\n';
  const oursLarge = oursLines.join('\n') + '\n';
  const theirsLarge = theirsLines.join('\n') + '\n';

  const cleanLarge = mergeDetailed(oursLarge, theirsLarge, baseLarge);
  assert.equal(cleanLarge.clean, true);
  assert.equal(cleanLarge.conflicts, 0);
  assert.ok(cleanLarge.text.includes('record-100: updated by ours\n'));
  assert.ok(cleanLarge.text.includes('record-350: updated by theirs\n'));

  // Repeat large merges and verify linear memory stabilizes rather than growing unboundedly
  const wasmBytes = readFileSync(new URL('./git-merge.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const exp = instance.exports;
  exp._initialize?.();
  const enc = new TextEncoder();
  const baseBuf = enc.encode(baseLarge);
  const oursBuf = enc.encode(oursLarge);
  const theirsBuf = enc.encode(theirsLarge);
  function runRawMerge() {
    const p0 = exp.gm_alloc(baseBuf.length);
    const p1 = exp.gm_alloc(oursBuf.length);
    const p2 = exp.gm_alloc(theirsBuf.length);
    const mem = new Uint8Array(exp.memory.buffer);
    mem.set(baseBuf, p0);
    mem.set(oursBuf, p1);
    mem.set(theirsBuf, p2);
    const res = exp.gm_merge(p0, baseBuf.length, p1, oursBuf.length, p2, theirsBuf.length, 0, 0, 0, 0, -1, 0, 0, 0, 0);
    const status = new DataView(exp.memory.buffer).getInt32(res + 12, true);
    exp.gm_free_result(res);
    exp.gm_free(p0);
    exp.gm_free(p1);
    exp.gm_free(p2);
    assert.equal(status, 0);
  }
  runRawMerge();
  const afterWarmup = exp.memory.buffer.byteLength;
  for (let i = 0; i < 15; i++) runRawMerge();
  assert.equal(exp.memory.buffer.byteLength, afterWarmup);

  for (let i = 0; i < 500; i++) {
    assert.equal(merge(...conflict, { favor: 'ours' }), conflict[0]);
    assert.equal(merge(...conflict), expected);
  }
});

// ---------- Git upstream merge algorithm scenarios (t6403 & t6427 equivalents) ----------
const docBase = [
  'alpha line one,',
  'alpha line two.',
  'middle clause one,',
  'middle clause two;',
  'middle clause three,',
  'middle clause four,',
  'closing line seven.',
  '',
].join('\n');

const docAppended = docBase + [
  'appendix line eight,',
  'appendix line nine:',
  'appendix line ten.',
  '',
].join('\n');

const docJoinedTop = [
  'alpha line one, alpha line two.',
  'middle clause one,',
  'middle clause two;',
  'middle clause three,',
  'middle clause four,',
  'closing line seven.',
  '',
].join('\n');

const docCapsTop = [
  'ALPHA line one,',
  'alpha line two.',
  'middle clause one,',
  'middle clause two;',
  'middle clause three,',
  'middle clause four,',
  'closing line seven.',
  '',
].join('\n');

const docJoinedNoLf = docJoinedTop.slice(0, -1);

test('t6403: no-change and non-overlapping merges succeed cleanly', () => {
  assert.deepEqual(mergeDetailed(docBase, docBase, docBase), {
    text: docBase, conflicts: 0, clean: true,
  });
  const combined = mergeDetailed(docAppended, docJoinedTop, docBase);
  assert.equal(combined.clean, true);
  assert.equal(combined.conflicts, 0);
  assert.equal(combined.text, [
    'alpha line one, alpha line two.',
    'middle clause one,',
    'middle clause two;',
    'middle clause three,',
    'middle clause four,',
    'closing line seven.',
    'appendix line eight,',
    'appendix line nine:',
    'appendix line ten.',
    '',
  ].join('\n'));
});

test('t6403: missing LF at EOF away from edits is preserved, while EOF collision conflicts', () => {
  // Missing LF at EOF away from the top-of-file change merges cleanly and does not add LF.
  const away = mergeDetailed(docJoinedNoLf, docCapsTop, docJoinedTop);
  assert.equal(away.clean, true);
  assert.equal(away.text, docCapsTop.slice(0, -1));
  assert.equal(away.text.endsWith('\n'), false);

  // Removing trailing LF on the last line while the other side appends after it conflicts in Git.
  const eofCollide = mergeDetailed(docAppended, docJoinedNoLf, docBase);
  assert.equal(eofCollide.clean, false);
  assert.equal(eofCollide.conflicts, 1);
});

test('t6403: favor ours, theirs and union resolve conflicts while preserving clean edits', () => {
  const mergedClean = merge(docAppended, docJoinedTop, docBase);
  const conflicted = mergeDetailed(mergedClean, docCapsTop, docBase, {
    labels: { ours: 'merged.txt', theirs: 'caps.txt' },
  });
  assert.equal(conflicted.conflicts, 1);
  assert.equal(conflicted.text, [
    '<<<<<<< merged.txt',
    'alpha line one, alpha line two.',
    '=======',
    'ALPHA line one,',
    'alpha line two.',
    '>>>>>>> caps.txt',
    'middle clause one,',
    'middle clause two;',
    'middle clause three,',
    'middle clause four,',
    'closing line seven.',
    'appendix line eight,',
    'appendix line nine:',
    'appendix line ten.',
    '',
  ].join('\n'));

  // Partial labels keep the default label for omitted sides.
  const partial = merge(mergedClean, docCapsTop, docBase, { labels: { ours: '1', base: '2' } });
  assert.ok(partial.startsWith('<<<<<<< 1\n'));
  assert.ok(partial.includes('\n>>>>>>> theirs\n'));

  const oursRes = mergeDetailed(mergedClean, docCapsTop, docBase, { favor: 'ours' });
  assert.equal(oursRes.clean, true);
  assert.equal(oursRes.text, mergedClean);

  const theirsRes = mergeDetailed(mergedClean, docCapsTop, docBase, { favor: 'theirs' });
  assert.equal(theirsRes.clean, true);
  assert.equal(theirsRes.text, docCapsTop + 'appendix line eight,\nappendix line nine:\nappendix line ten.\n');

  const unionRes = mergeDetailed(mergedClean, docCapsTop, docBase, { favor: 'union' });
  assert.equal(unionRes.clean, true);
  assert.equal(unionRes.text, [
    'alpha line one, alpha line two.',
    'ALPHA line one,',
    'alpha line two.',
    'middle clause one,',
    'middle clause two;',
    'middle clause three,',
    'middle clause four,',
    'closing line seven.',
    'appendix line eight,',
    'appendix line nine:',
    'appendix line ten.',
    '',
  ].join('\n'));
});

test('t6403: conflict in removed tail leaves empty ours section against modified tail', () => {
  const editedTail = docAppended.replace('line nine:', 'LINE NINE:');
  const r = mergeDetailed(docBase, editedTail, docAppended, {
    labels: { ours: 'base.txt', theirs: 'edited.txt' },
  });
  assert.equal(r.conflicts, 1);
  assert.equal(r.text, docBase + [
    '<<<<<<< base.txt',
    '=======',
    'appendix line eight,',
    'appendix LINE NINE:',
    'appendix line ten.',
    '>>>>>>> edited.txt',
    '',
  ].join('\n'));
});

test('t6403: MERGE_ZEALOUS collapses <=3 unchanged lines between conflicts and ZEALOUS_ALNUM collapses blank gaps', () => {
  // 1 unchanged line between two conflicts -> simplified into 1 conflict hunk
  const editedTail = docAppended.replace('line nine:', 'LINE NINE:');
  const sideA = editedTail.replace('alpha line two.', 'alpha line two;').replace('middle clause two;', 'middle clause two.');
  const sideB = editedTail.replace('alpha line two.', 'alpha line two,').replace('middle clause two;', 'middle clause two,');
  const simplified = mergeDetailed(sideA, sideB, editedTail);
  assert.equal(simplified.conflicts, 1);

  // Explicit 3-line vs 4-line alphanumeric gap threshold in xdl_simplify_non_conflicts
  const gap3 = ['c1\n', 'g1\n', 'g2\n', 'g3\n', 'c2\n'].join('');
  const gap3A = ['a1\n', 'g1\n', 'g2\n', 'g3\n', 'a2\n'].join('');
  const gap3B = ['b1\n', 'g1\n', 'g2\n', 'g3\n', 'b2\n'].join('');
  assert.equal(mergeDetailed(gap3A, gap3B, gap3).conflicts, 1);

  const gap4 = ['c1\n', 'g1\n', 'g2\n', 'g3\n', 'g4\n', 'c2\n'].join('');
  const gap4A = ['a1\n', 'g1\n', 'g2\n', 'g3\n', 'g4\n', 'a2\n'].join('');
  const gap4B = ['b1\n', 'g1\n', 'g2\n', 'g3\n', 'g4\n', 'b2\n'].join('');
  assert.equal(mergeDetailed(gap4A, gap4B, gap4).conflicts, 2);

  // 4 blank lines between conflicts: zealous splits into 2, zealous-alnum (default) collapses into 1
  const blankGapA = sideA.replace('alpha line two;', 'alpha line two;\n\n\n\n').replace('middle clause one,', 'middle clause one;');
  const blankGapB = sideB.replace('alpha line two,', 'alpha line two,\n\n\n\n').replace('middle clause one,', 'middle clause one --');
  assert.equal(mergeDetailed(blankGapA, blankGapB, editedTail).conflicts, 1);
  assert.equal(mergeDetailed(blankGapA, blankGapB, editedTail, { level: 'zealous' }).conflicts, 2);

  // diff3 keeps the full ancestor preimage without zealous splitting and honors custom markerSize
  const d3 = mergeDetailed(blankGapA, blankGapB, editedTail, {
    style: 'diff3', markerSize: 10,
    labels: { ours: 'left.txt', base: 'orig.txt', theirs: 'right.txt' },
  });
  assert.equal(d3.conflicts, 1);
  assert.ok(d3.text.includes('<<<<<<<<<< left.txt\n'));
  assert.ok(d3.text.includes('|||||||||| orig.txt\nalpha line two.\nmiddle clause one,\nmiddle clause two;\n'));
  assert.ok(d3.text.includes('==========\n'));
  assert.ok(d3.text.includes('>>>>>>>>>> right.txt\n'));
});

test('t6403: conflict at EOF without LF resolves accurately with ours, theirs and union', () => {
  const baseNoLf = 'row1\nrow2\nrow3';
  const oursNoLf = 'row1\nrow2\nrow3a';
  const theirsNoLf = 'row1\nrow2\nrow3b';
  assert.deepEqual(mergeDetailed(oursNoLf, theirsNoLf, baseNoLf, { favor: 'ours' }), {
    text: 'row1\nrow2\nrow3a', conflicts: 0, clean: true,
  });
  assert.deepEqual(mergeDetailed(oursNoLf, theirsNoLf, baseNoLf, { favor: 'theirs' }), {
    text: 'row1\nrow2\nrow3b', conflicts: 0, clean: true,
  });
  // union inserts LF between ours and theirs while preserving missing LF at EOF
  assert.deepEqual(mergeDetailed(oursNoLf, theirsNoLf, baseNoLf, { favor: 'union' }), {
    text: 'row1\nrow2\nrow3a\nrow3b', conflicts: 0, clean: true,
  });
});

test('t6403: conflict markers inherit existing CRLF vs LF line endings', () => {
  const crlfRes = mergeDetailed('1\r\n2\r\n4', '1\r\n2\r\n5', '1\r\n2\r\n3');
  assert.equal(crlfRes.conflicts, 1);
  assert.equal(crlfRes.text, '1\r\n2\r\n<<<<<<< ours\r\n4\r\n=======\r\n5\r\n>>>>>>> theirs\r\n');

  const lfRes = mergeDetailed('1\n2\n4', '1\n2\n5', '1\n2\n3');
  assert.equal(lfRes.conflicts, 1);
  assert.equal(lfRes.text.includes('\r'), false);

  // Mixed CRLF (ours) and LF (theirs) falls back to LF conflict markers
  const mixedRes = mergeDetailed('1\r\nA\r\n3\r\n', '1\nB\n3\n', '1\r\n2\r\n3\r\n');
  assert.equal(mixedRes.conflicts, 1);
  assert.ok(mixedRes.text.includes('<<<<<<< ours\n'));
  assert.ok(!mixedRes.text.includes('<<<<<<< ours\r\n'));
});

test('t6403: myers creates spurious conflicts on structured code while histogram and patience merge cleanly', () => {
  const baseC = [
    'int alpha(int a, int b)', '{', '\tif (a == 0)', '\t{', '\t\treturn b;', '\t}', '\treturn a;', '}',
    '',
    'int beta(int n)', '{', '\twhile (n < 20)', '\t{', '\t\tn += 1;', '\t}', '\treturn n;', '}', '',
  ].join('\n');
  const oursC = [
    'int beta(int n)', '{', '\twhile (n < 20)', '\t{', '\t\tn += 1;', '\t}', '\treturn n;', '}',
    '',
    'int gamma(int a, int b, int c)', '{', '\tif (c == 0)', '\t{', '\t\treturn a;', '\t}', '\treturn b;', '}', '',
  ].join('\n');
  const theirsC = [
    'int alpha(int a, int b)', '{', '\tif (a == 0)', '\t{', '\t\treturn b;', '\t}', '\treturn a;', '}',
    '',
    'int beta(int n)', '{', '\twhile (n > 25)', '\t{', '\t\tn -= 1;', '\t}', '\treturn n;', '}', '',
  ].join('\n');
  const expectedClean = [
    'int beta(int n)', '{', '\twhile (n > 25)', '\t{', '\t\tn -= 1;', '\t}', '\treturn n;', '}',
    '',
    'int gamma(int a, int b, int c)', '{', '\tif (c == 0)', '\t{', '\t\treturn a;', '\t}', '\treturn b;', '}', '',
  ].join('\n');

  const myersRes = mergeDetailed(oursC, theirsC, baseC, { algorithm: 'myers', style: 'diff3' });
  assert.equal(myersRes.conflicts, 2);

  for (const algorithm of ['histogram', 'patience']) {
    const cleanRes = mergeDetailed(oursC, theirsC, baseC, { algorithm, style: 'diff3' });
    assert.deepEqual(cleanRes, { text: expectedClean, conflicts: 0, clean: true });
  }
});

test('t6427: zdiff3 basic, middle-common, interesting and evil conflict marker refinement', () => {
  const lines = (...xs) => xs.join('\n') + '\n';
  const base9 = lines(1, 2, 3, 4, 5, 6, 7, 8, 9);

  // 1. basic: pulls shared prefix (A) and suffix (E) out of conflict; diff3 keeps them inside
  const basicOurs = lines(1, 2, 3, 4, 'A', 'B', 'C', 'D', 'E', 7, 8, 9);
  const basicTheirs = lines(1, 2, 3, 4, 'A', 'X', 'C', 'Y', 'E', 7, 8, 9);
  assert.deepEqual(mergeDetailed(basicOurs, basicTheirs, base9, { style: 'zdiff3' }), {
    text: lines(1, 2, 3, 4, 'A', '<<<<<<< ours', 'B', 'C', 'D', '||||||| base', 5, 6, '=======', 'X', 'C', 'Y', '>>>>>>> theirs', 'E', 7, 8, 9),
    conflicts: 1,
    clean: false,
  });
  const basicDiff3 = merge(basicOurs, basicTheirs, base9, { style: 'diff3' });
  assert.ok(basicDiff3.includes('<<<<<<< ours\nA\nB\nC\nD\nE\n'));

  // 2. middle-common: zdiff3 skips non-conflict simplification, keeping 2 separate conflicts around 2 unchanged lines
  const midBase = lines(1, 2, 3, 'AA', 4, 5, 'BB', 6, 7, 8);
  const midOurs = lines(1, 2, 3, 'CC', 4, 5, 'DD', 6, 7, 8);
  const midTheirs = lines(1, 2, 3, 'EE', 4, 5, 'FF', 6, 7, 8);
  assert.deepEqual(mergeDetailed(midOurs, midTheirs, midBase, { style: 'zdiff3' }), {
    text: lines(
      1, 2, 3, '<<<<<<< ours', 'CC', '||||||| base', 'AA', '=======', 'EE', '>>>>>>> theirs',
      4, 5, '<<<<<<< ours', 'DD', '||||||| base', 'BB', '=======', 'FF', '>>>>>>> theirs', 6, 7, 8,
    ),
    conflicts: 2,
    clean: false,
  });
  // In default merge style, the 2-line gap (<=3) collapses into 1 conflict hunk
  assert.equal(mergeDetailed(midOurs, midTheirs, midBase).conflicts, 1);

  // 3. interesting: shared wrapper around base lines kept on one side
  const intOurs = lines(1, 2, 3, 4, 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 7, 8, 9);
  const intTheirs = lines(1, 2, 3, 4, 'A', 'B', 'C', 5, 6, 'G', 'H', 'I', 'J', 7, 8, 9);
  assert.deepEqual(mergeDetailed(intOurs, intTheirs, base9, { style: 'zdiff3' }), {
    text: lines(1, 2, 3, 4, 'A', 'B', 'C', '<<<<<<< ours', 'D', 'E', 'F', '||||||| base', 5, 6, '=======', 5, 6, '>>>>>>> theirs', 'G', 'H', 'I', 'J', 7, 8, 9),
    conflicts: 1,
    clean: false,
  });

  // 4. evil: repeated trailing B,C only peels off the single shared suffix
  const evilOurs = lines(1, 2, 3, 4, 'X', 'A', 'B', 'C', 7, 8, 9);
  const evilTheirs = lines(1, 2, 3, 4, 'Y', 'A', 'B', 'C', 'B', 'C', 7, 8, 9);
  assert.deepEqual(mergeDetailed(evilOurs, evilTheirs, base9, { style: 'zdiff3' }), {
    text: lines(1, 2, 3, 4, '<<<<<<< ours', 'X', 'A', '||||||| base', 5, 6, '=======', 'Y', 'A', 'B', 'C', '>>>>>>> theirs', 'B', 'C', 7, 8, 9),
    conflicts: 1,
    clean: false,
  });

  // 5. zdiff3 where peeling shared prefix leaves one side empty
  const prefixRes = mergeDetailed(lines('head', 'extra'), lines('head'), lines('orig'), { style: 'zdiff3' });
  assert.deepEqual(prefixRes, {
    text: lines('head', '<<<<<<< ours', 'extra', '||||||| base', 'orig', '=======', '>>>>>>> theirs'),
    conflicts: 1,
    clean: false,
  });
});

test('true adjacent edits conflict and cascading overlapping hunks coalesce into one conflict', () => {
  const adj = mergeDetailed('1\nA\n3\n4\n', '1\n2\nB\n4\n', '1\n2\n3\n4\n');
  assert.equal(adj.conflicts, 1);
  assert.equal(adj.text, '1\n<<<<<<< ours\nA\n3\n=======\n2\nB\n>>>>>>> theirs\n4\n');

  const cascade = mergeDetailed(
    'A\nB\nC\n4\nE\nF\nG\n8\n',
    '1\nX\nY\nZ\nW\n6\n7\n8\n',
    '1\n2\n3\n4\n5\n6\n7\n8\n',
  );
  assert.equal(cascade.conflicts, 1);
  assert.equal(cascade.text, [
    '<<<<<<< ours', 'A', 'B', 'C', '4', 'E', 'F', 'G',
    '=======', '1', 'X', 'Y', 'Z', 'W', '6', '7',
    '>>>>>>> theirs', '8', '',
  ].join('\n'));
});

test('NUL bytes in text merge cleanly without binary rejection', () => {
  const r = mergeDetailed('a\0ours\nmid\nc\n', 'a\0base\nmid\nTHEIRS\n', 'a\0base\nmid\nc\n');
  assert.deepEqual(r, { text: 'a\0ours\nmid\nTHEIRS\n', conflicts: 0, clean: true });
});

test('more than 127 conflicts reports exact count in API and caps CLI exit code at 127', () => {
  const n = 135;
  const spacer = 's1\ns2\ns3\ns4\n';
  const b = Array.from({ length: n }, (_, i) => `base-${i}\n${spacer}`).join('');
  const o = Array.from({ length: n }, (_, i) => `ours-${i}\n${spacer}`).join('');
  const t = Array.from({ length: n }, (_, i) => `theirs-${i}\n${spacer}`).join('');
  const r = mergeDetailed(o, t, b);
  assert.equal(r.clean, false);
  assert.equal(r.conflicts, n);

  writeFileSync(join(dir, 'many-ours'), o);
  writeFileSync(join(dir, 'many-theirs'), t);
  writeFileSync(join(dir, 'many-base'), b);
  const cliRes = spawnSync(process.execPath, [
    fileURLToPath(new URL('./cli.mjs', import.meta.url)),
    'many-ours', 'many-theirs', 'many-base',
  ], { cwd: dir, encoding: 'utf8' });
  assert.equal(cliRes.status, 127);
  assert.equal(cliRes.stderr.trim(), `[conflicts: ${n}]`);
  assert.equal(cliRes.stdout, r.text);
});

test('ignoreWhitespace supports all, change, at-eol, cr-at-eol, combinations and matches git merge -X', () => {
  // 1. all / true: ignores adding/removing spaces anywhere in a line
  const wsAllBase = 'fn(a,b)\nkeep\n';
  const wsAllOurs = 'fn( a , b )\nkeep\n';
  const wsAllTheirs = 'fn(a,b)\nKEEP\n';
  assert.equal(mergeDetailed(wsAllOurs, wsAllTheirs, wsAllBase).clean, false);
  for (const ignoreWhitespace of ['all', true]) {
    // Under ignore-all-space, ours has 0 non-whitespace hunks vs base, so Git takes theirs cleanly
    assert.deepEqual(mergeDetailed(wsAllOurs, wsAllTheirs, wsAllBase, { ignoreWhitespace }), {
      text: 'fn(a,b)\nKEEP\n', conflicts: 0, clean: true,
    });
  }
  // When ours also has a real edit elsewhere (entering xdl_do_merge), ours's whitespace formatting is kept
  const wsAllBothBase = 'top\nmid\nfn(a,b)\nkeep\n';
  const wsAllBothOurs = 'TOP\nmid\nfn( a , b )\nkeep\n';
  const wsAllBothTheirs = 'top\nmid\nfn(a,b)\nKEEP\n';
  assert.equal(mergeDetailed(wsAllBothOurs, wsAllBothTheirs, wsAllBothBase).conflicts, 1);
  assert.deepEqual(mergeDetailed(wsAllBothOurs, wsAllBothTheirs, wsAllBothBase, { ignoreWhitespace: 'all' }), {
    text: 'TOP\nmid\nfn( a , b )\nKEEP\n', conflicts: 0, clean: true,
  });

  // false / null / none / empty string / empty array preserve exact whitespace comparison
  for (const ignoreWhitespace of [false, null, 'none', '', []]) {
    assert.equal(mergeDetailed(wsAllOurs, wsAllTheirs, wsAllBase, { ignoreWhitespace }).conflicts, 1);
  }

  // 2. change: ignores amount of existing whitespace, but not inserting whitespace where none existed
  const wsChangeBase = 'top\nmid\nx = a + b\nkeep\n';
  const wsChangeOurs = 'TOP\nmid\nx  =\ta  +  b\nkeep\n';
  const wsChangeTheirs = 'top\nmid\nx = a + b\nKEEP\n';
  assert.equal(mergeDetailed(wsChangeOurs, wsChangeTheirs, wsChangeBase).conflicts, 1);
  assert.deepEqual(mergeDetailed(wsChangeOurs, wsChangeTheirs, wsChangeBase, { ignoreWhitespace: 'change' }), {
    text: 'TOP\nmid\nx  =\ta  +  b\nKEEP\n', conflicts: 0, clean: true,
  });
  // Inserting whitespace where none existed still conflicts under 'change' (unlike 'all')
  assert.equal(mergeDetailed(wsAllOurs, wsAllTheirs, wsAllBase, { ignoreWhitespace: 'change' }).conflicts, 1);

  // 3. at-eol: ignores trailing spaces before LF, but not interior changes
  const wsEolBase = 'top\nmid\nhello\nkeep\n';
  const wsEolOurs = 'TOP\nmid\nhello   \t\nkeep\n';
  const wsEolTheirs = 'top\nmid\nhello\nKEEP\n';
  assert.equal(mergeDetailed(wsEolOurs, wsEolTheirs, wsEolBase).conflicts, 1);
  assert.deepEqual(mergeDetailed(wsEolOurs, wsEolTheirs, wsEolBase, { ignoreWhitespace: 'at-eol' }), {
    text: 'TOP\nmid\nhello   \t\nKEEP\n', conflicts: 0, clean: true,
  });
  assert.equal(mergeDetailed(wsChangeOurs, wsChangeTheirs, wsChangeBase, { ignoreWhitespace: 'at-eol' }).conflicts, 1);

  // 4. cr-at-eol: ignores CR before LF so CRLF reformatting merges cleanly with LF edits
  const wsCrBase = 'top\nmid\nline1\nline2\nline3\n';
  const wsCrOurs = 'TOP\r\nmid\r\nline1\r\nline2\r\nline3\r\n';
  const wsCrTheirs = 'top\nmid\nline1\nLINE2\nline3\n';
  assert.equal(mergeDetailed(wsCrOurs, wsCrTheirs, wsCrBase).conflicts, 1);
  assert.deepEqual(mergeDetailed(wsCrOurs, wsCrTheirs, wsCrBase, { ignoreWhitespace: 'cr-at-eol' }), {
    text: 'TOP\r\nmid\r\nline1\r\nLINE2\nline3\r\n', conflicts: 0, clean: true,
  });

  // 5. Combinations (comma-separated string and array): change + cr-at-eol
  const comboBase = 'top\nmid\na b\nkeep\n';
  const comboOurs = 'TOP\r\nmid\r\na   b\r\nkeep\r\n';
  const comboTheirs = 'top\nmid\na b\nKEEP\n';
  assert.equal(mergeDetailed(comboOurs, comboTheirs, comboBase, { ignoreWhitespace: 'cr-at-eol' }).conflicts, 1);
  for (const ignoreWhitespace of ['change,cr-at-eol', 'change cr-at-eol', ['change', 'cr-at-eol']]) {
    assert.deepEqual(mergeDetailed(comboOurs, comboTheirs, comboBase, { ignoreWhitespace }), {
      text: 'TOP\r\nmid\r\na   b\r\nKEEP\n', conflicts: 0, clean: true,
    });
  }

  // 6. Parity check against real `git merge -Xignore-*` in an isolated repo
  const gitMergeWithX = (oursText, theirsText, baseText, xFlags) => {
    const repo = mkdtempSync(join(dir, 'ws-repo-'));
    const run = (...a) => {
      const r = spawnSync('git', a, { cwd: repo, env: cleanEnv, encoding: 'utf8' });
      if (r.error) throw r.error;
      return r;
    };
    run('init', '-b', 'main');
    run('config', 'user.name', 'Test');
    run('config', 'user.email', 'test@example.com');
    run('config', 'core.autocrlf', 'false');
    writeFileSync(join(repo, 'f.txt'), baseText);
    run('add', 'f.txt');
    run('commit', '-m', 'base');
    run('checkout', '-b', 'theirs');
    writeFileSync(join(repo, 'f.txt'), theirsText);
    run('add', 'f.txt');
    run('commit', '-m', 'theirs');
    run('checkout', 'main');
    writeFileSync(join(repo, 'f.txt'), oursText);
    run('add', 'f.txt');
    run('commit', '-m', 'ours');
    const m = run('merge', '--no-edit', ...xFlags.map((x) => `-X${x}`), 'theirs');
    return { clean: m.status === 0, text: readFileSync(join(repo, 'f.txt'), 'utf8') };
  };

  for (const [oursText, theirsText, baseText, wasmWs, gitX] of [
    [wsAllOurs, wsAllTheirs, wsAllBase, 'all', ['ignore-all-space']],
    [wsAllBothOurs, wsAllBothTheirs, wsAllBothBase, 'all', ['ignore-all-space']],
    [wsChangeOurs, wsChangeTheirs, wsChangeBase, 'change', ['ignore-space-change']],
    [wsEolOurs, wsEolTheirs, wsEolBase, 'at-eol', ['ignore-space-at-eol']],
    [wsCrOurs, wsCrTheirs, wsCrBase, 'cr-at-eol', ['ignore-cr-at-eol']],
    [comboOurs, comboTheirs, comboBase, ['change', 'cr-at-eol'], ['ignore-space-change', 'ignore-cr-at-eol']],
  ]) {
    const g = gitMergeWithX(oursText, theirsText, baseText, gitX);
    const w = mergeDetailed(oursText, theirsText, baseText, { ignoreWhitespace: wasmWs });
    assert.equal(w.clean, g.clean, `clean mismatch for ${wasmWs}`);
    assert.equal(w.text, g.text, `text mismatch for ${wasmWs}`);
  }
});

test('the raw Wasm module has zero imports and instantiates independently', async () => {
  const bytes = readFileSync(new URL('./git-merge.wasm', import.meta.url));
  const { module, instance } = await WebAssembly.instantiate(bytes, {});
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const exp = instance.exports;
  exp._initialize?.();
  assert.ok(exp.memory instanceof WebAssembly.Memory);
  for (const name of ['gm_alloc', 'gm_free', 'gm_merge', 'gm_free_result', 'gm_version']) {
    assert.equal(typeof exp[name], 'function', name);
  }
  const bytesView = new Uint8Array(exp.memory.buffer, exp.gm_version());
  assert.equal(new TextDecoder().decode(bytesView.subarray(0, bytesView.indexOf(0))), version);
});

// ---------- CLI ----------
const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));
const paths = ['ours', 'theirs', 'base'];
paths.forEach((path, i) => writeFileSync(join(dir, path), conflict[i]));
writeFileSync(join(dir, '--ours'), conflict[0]);

function runCli(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}

test('CLI help lists the file order and every option', () => {
  for (const flag of ['-h', '--help']) {
    const { status, stdout, stderr } = runCli(flag);
    assert.equal(status, 0);
    assert.equal(stderr, '');
    for (const part of ['<ours> <theirs> <base>', '--algorithm', '--style', '--favor', '--level',
      '--ignore-whitespace', '--marker-size', '--label-ours', '--label-theirs', '--label-base',
      '--version', '--help', '[--]']) {
      assert.ok(stdout.includes(part), part);
    }
  }
});

test('CLI version matches the embedded engine', () => {
  for (const flag of ['-v', '--version']) {
    const { status, stdout } = runCli(flag);
    assert.equal(status, 0);
    assert.equal(stdout.trim(), version);
  }
});

test('CLI preserves file order, labels, marker width and conflict status', () => {
  const { status, stdout, stderr } = runCli('--style=diff3', '--marker-size=3', '--algorithm=patience',
    '--label-ours=A', '--label-base=O', '--label-theirs=B', ...paths);
  assert.equal(status, 1);
  assert.equal(stdout, '<<< A\nleft\n||| O\noriginal\n===\nright\n>>> B\n');
  assert.equal(stderr.trim(), '[conflicts: 1]');
});

test('CLI honors --level and end-of-options for paths starting with a dash', () => {
  const minimal = runCli('--level=minimal', '--', '--ours', 'ours', 'base');
  assert.equal(minimal.status, 1);
  assert.equal(minimal.stdout, '<<<<<<< ours\nleft\n=======\nleft\n>>>>>>> theirs\n');
  const clean = runCli('--favor=theirs', '--', '--ours', 'theirs', 'base');
  assert.equal(clean.status, 0);
  assert.equal(clean.stdout, 'right\n');
  assert.equal(clean.stderr.trim(), '[conflicts: 0]');

  writeFileSync(join(dir, 'ws-base'), 'top\nmid\na b\nkeep\n');
  writeFileSync(join(dir, 'ws-ours'), 'TOP\r\nmid\r\na   b\r\nkeep\r\n');
  writeFileSync(join(dir, 'ws-theirs'), 'top\nmid\na b\nKEEP\n');
  const wsCli = runCli('--ignore-whitespace=change,cr-at-eol', 'ws-ours', 'ws-theirs', 'ws-base');
  assert.equal(wsCli.status, 0);
  assert.equal(wsCli.stdout, 'TOP\r\nmid\r\na   b\r\nKEEP\n');
  assert.equal(wsCli.stderr.trim(), '[conflicts: 0]');
});

test('CLI reports usage, option and file errors without a stack trace', () => {
  for (const [args, message] of [
    [[], /Expected exactly 3 files/],
    [['--unknown', ...paths], /Unknown option.*--unknown/],
    [['-x', ...paths], /Unknown option.*-x/],
    [['--level=bad', ...paths], /Unknown level/],
    [['--ignore-whitespace=bad', ...paths], /Unknown ignoreWhitespace/],
    [['missing.txt', 'theirs', 'base'], /missing\.txt/],
  ]) {
    const { status, stdout, stderr } = runCli(...args);
    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.match(stderr, message);
    assert.doesNotMatch(stderr, /\n\s+at /);
  }
});
