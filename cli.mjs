#!/usr/bin/env node
// SPDX-License-Identifier: LGPL-2.1-or-later
import { readFileSync } from 'node:fs';
import { mergeDetailed, version } from './git-merge.mjs';

const help = `Usage: git-merge-wasm [options] [--] <ours> <theirs> <base>

The argument order is <ours> <theirs> <base>. The common ancestor comes last.
Write merged text to stdout and the conflict count to stderr.
The exit code is the number of conflicts (up to 127), or 2 on error.

Options:
  --algorithm=myers|minimal|patience|histogram   Diff algorithm (default myers)
  --style=merge|diff3|zdiff3                     Conflict style (default merge)
  --favor=none|ours|theirs|union                 Resolution strategy (default none)
  --level=minimal|eager|zealous|zealous-alnum    Refinement level (default zealous-alnum)
  --ignore-whitespace=MODE[,MODE...]             Ignore whitespace: none|all|change|at-eol|cr-at-eol
  --marker-size=N                                Marker width (default 7)
  --label-ours=NAME                              Current version label (default ours)
  --label-theirs=NAME                            Other version label (default theirs)
  --label-base=NAME                              Ancestor label (default base)
  -h, --help                                     Show this help
  -v, --version                                  Show the bundled Git xdiff version
  --                                             Treat remaining arguments as file paths`;

function main(args) {
  const options = { labels: {} };
  const files = [];
  let endOfOptions = false;
  for (const arg of args) {
    if (endOfOptions || !arg.startsWith('-')) {
      files.push(arg);
    } else if (arg === '--') {
      endOfOptions = true;
    } else if (arg === '-h' || arg === '--help') {
      console.log(help);
      return 0;
    } else if (arg === '-v' || arg === '--version') {
      console.log(version);
      return 0;
    } else if (arg.startsWith('--algorithm=')) options.algorithm = arg.slice(12);
    else if (arg.startsWith('--style=')) options.style = arg.slice(8);
    else if (arg.startsWith('--favor=')) options.favor = arg.slice(8);
    else if (arg.startsWith('--level=')) options.level = arg.slice(8);
    else if (arg.startsWith('--ignore-whitespace=')) options.ignoreWhitespace = arg.slice(20);
    else if (arg.startsWith('--marker-size=')) options.markerSize = Number(arg.slice(14));
    else if (arg.startsWith('--label-ours=')) options.labels.ours = arg.slice(13);
    else if (arg.startsWith('--label-base=')) options.labels.base = arg.slice(13);
    else if (arg.startsWith('--label-theirs=')) options.labels.theirs = arg.slice(15);
    else throw new Error(`Unknown option: ${arg}. See --help.`);
  }
  if (files.length !== 3) {
    throw new Error('Expected exactly 3 files: <ours> <theirs> <base>');
  }
  const [ours, theirs, base] = files.map((file) => readFileSync(file, 'utf8'));
  const result = mergeDetailed(ours, theirs, base, options);
  process.stdout.write(result.text);
  console.error(`[conflicts: ${result.conflicts}]`);
  return Math.min(result.conflicts, 127);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`git-merge-wasm: ${err.message}`);
  process.exitCode = 2;
}
