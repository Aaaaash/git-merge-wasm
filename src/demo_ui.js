/* ---- demo UI ---- */
const $ = (id) => document.getElementById(id);
const els = {
  a: $('a'), b: $('b'), base: $('base'), out: $('out'), status: $('status'), meta: $('meta'),
  algorithm: $('algorithm'), style: $('style'), favor: $('favor'),
  ignoreWhitespace: $('ignoreWhitespace'), markerSize: $('markerSize'),
};

const PRESETS = {
  clean: {
    style: 'merge', favor: 'none',
    base: 'one\ntwo\nthree\nfour\nfive\n',
    a: 'one\nTWO\nthree\nfour\nfive\n',
    b: 'one\ntwo\nthree\nFOUR\nfive\n',
  },
  conflict: {
    style: 'merge', favor: 'none',
    base: 'line 1\nline 2\nline 3\n',
    a: 'line 1\nours change\nline 3\n',
    b: 'line 1\ntheirs change\nline 3\n',
  },
  diff3: {
    style: 'diff3', favor: 'none',
    base: 'Café menu\n🍋 Lemon tea\nFresh juice\n',
    a: 'Café menu\n🍎 Apple tea\nFresh juice\n',
    b: 'Café menu\n🍑 Peach tea\nFresh juice\n',
  },
  zdiff3: {
    style: 'zdiff3', favor: 'none',
    base: 'Original line\n',
    a: 'Shared start\nFirst change\nShared end\n',
    b: 'Shared start\nSecond change\nShared end\n',
  },
};

function setPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  els.a.value = p.a; els.b.value = p.b; els.base.value = p.base;
  els.style.value = p.style; els.favor.value = p.favor;
  run();
}

function renderOutput(text, { markerSize, labels }) {
  const out = els.out;
  out.textContent = '';
  const start = '<'.repeat(markerSize) + ' ' + labels.ours;
  const end = '>'.repeat(markerSize) + ' ' + labels.theirs;
  let offset = 0;
  let printed = 0;
  let conflictStart = -1;
  for (const line of text.split('\n')) {
    const next = Math.min(offset + line.length + 1, text.length);
    const content = line.endsWith('\r') ? line.slice(0, -1) : line;
    if (content === start) {
      conflictStart = offset;
    } else if (content === end && conflictStart !== -1) {
      out.append(text.slice(printed, conflictStart));
      const span = document.createElement('span');
      span.className = 'conf';
      span.textContent = text.slice(conflictStart, next);
      out.append(span);
      printed = next;
      conflictStart = -1;
    }
    offset = next;
  }
  out.append(text.slice(printed));
}

function run() {
  if (!els.markerSize.reportValidity()) return;
  const opts = {
    algorithm: els.algorithm.value,
    style: els.style.value,
    favor: els.favor.value,
    ignoreWhitespace: els.ignoreWhitespace.value,
    markerSize: Number(els.markerSize.value) || 7,
    labels: { ours: 'a', base: 'base', theirs: 'b' },
  };
  try {
    const r = mergeDetailed(els.a.value, els.b.value, els.base.value, opts);
    renderOutput(r.text, opts);
    els.status.className = 'pill ' + (r.conflicts ? 'conflict' : 'ok');
    els.status.textContent = r.conflicts ? `⚠ ${r.conflicts} conflict${r.conflicts === 1 ? '' : 's'}` : '✓ Clean merge';
    const ws = opts.ignoreWhitespace !== 'none' ? ` · ws=${opts.ignoreWhitespace}` : '';
    els.meta.textContent = `${r.text.length} characters · algorithm=${opts.algorithm} · style=${opts.style} · favor=${opts.favor}${ws}`;
  } catch (err) {
    els.out.textContent = String(err && err.stack || err);
    els.status.className = 'pill error';
    els.status.textContent = 'Merge failed';
    els.meta.textContent = '';
  }
}

let timer = 0;
const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 80); };
for (const el of [els.a, els.b, els.base, els.algorithm, els.style, els.favor, els.ignoreWhitespace, els.markerSize]) {
  el.addEventListener('input', schedule);
  el.addEventListener('change', schedule);
}
$('run').addEventListener('click', run);
for (const btn of document.querySelectorAll('[data-preset]')) {
  btn.addEventListener('click', () => setPreset(btn.dataset.preset));
}
setPreset('clean');
window.__gmVersion = version;
