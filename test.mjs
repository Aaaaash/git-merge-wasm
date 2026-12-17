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
  ['zdiff3 common tail inside conflict',
    'line1\nstart\nA\ncommon-end\nline3\n',
    'line1\nstart\nB\ncommon-end\nline3\n',
    'line1\nstart\nbase\ncommon-end\nline3\n'],
  ['stacked conflict blocks', 'a\n1\nb\n2\nc\n', 'a\nX\nb\nY\nc\n', 'a\nbase1\nb\nbase2\nc\n'],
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

console.log(`handcrafted+option combos & fuzz: ${pass} passed, ${fail} failed (${fuzzCount} random inputs)`);
if (fail) {
  for (const f of failures.slice(0, 5)) {
    console.log('FAIL', f.name, JSON.stringify(f.options));
    console.log('--- git ---\n' + f.git.text, 'code', f.git.code, f.git.stderr);
    console.log('--- wasm ---\n' + f.wasm.text, 'conflicts', f.wasm.conflicts);
  }
  process.exit(1);
}
assert.equal(pass, 1124);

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

test('repeated calls remain stable across memory growth and option changes', () => {
  const large = 'a long line of text\n'.repeat(20000);
  assert.equal(merge(large, '', ''), large);
  for (let i = 0; i < 500; i++) {
    assert.equal(merge(...conflict, { favor: 'ours' }), conflict[0]);
    assert.equal(merge(...conflict), expected);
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
      '--marker-size', '--label-ours', '--label-theirs', '--label-base', '--version', '--help', '[--]']) {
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
});

test('CLI reports usage, option and file errors without a stack trace', () => {
  for (const [args, message] of [
    [[], /Expected exactly 3 files/],
    [['--unknown', ...paths], /Unknown option.*--unknown/],
    [['-x', ...paths], /Unknown option.*-x/],
    [['--level=bad', ...paths], /Unknown level/],
    [['missing.txt', 'theirs', 'base'], /missing\.txt/],
  ]) {
    const { status, stdout, stderr } = runCli(...args);
    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.match(stderr, message);
    assert.doesNotMatch(stderr, /\n\s+at /);
  }
});
