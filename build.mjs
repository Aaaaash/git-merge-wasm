// SPDX-License-Identifier: LGPL-2.1-or-later
// Bundle git-merge.wasm into a single-file ESM module and a standalone demo.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const wasm = await readFile(join(root, 'git-merge.wasm'));
const b64 = wasm.toString('base64');

const template = await readFile(join(root, 'src/merge_api.js'), 'utf8');
const moduleCode = template.replace('__WASM_BASE64__', b64);
await writeFile(join(root, 'git-merge.mjs'), moduleCode);

// demo.html: inline the module code (exports stripped) + UI code
const demoHtml = await readFile(join(root, 'src/demo_template.html'), 'utf8');
const demoUi = await readFile(join(root, 'src/demo_ui.js'), 'utf8');
const inlineApp = moduleCode.replace(/^export /gm, '');
await writeFile(join(root, 'demo.html'), demoHtml.replace('/*__APP_CODE__*/', inlineApp + '\n' + demoUi));

console.log(`git-merge.mjs written (wasm ${wasm.length} bytes, base64 ${b64.length})`);
console.log(`demo.html written`);
