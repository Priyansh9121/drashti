// The lower-third motions' cost probe (SC-PERF): times scene() and frame() of every alpha.29 lower-third motion
// (src/shared/lower-thirds/motion/kit/frame-cost.run.ts) in Vitest inside Electron's own Node, as the unit suite runs, on its
// own config (never the unit suite's). Prints the table; with --out <file>, also writes the table there.
//   node scripts/lt-motion-29-cost.mjs [--out <file.md>]
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = process.argv.indexOf('--out');
const out = at >= 0 ? process.argv[at + 1] : undefined;

const result = spawnSync(
  process.execPath,
  [join(root, 'scripts', 'vitest-electron.mjs'), 'run', '-c', 'vitest.lt-motion-29-cost.config.mjs'],
  { cwd: root, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 },
);
if (result.error) throw result.error;
process.stdout.write(result.stdout);
if (out) {
  const text = result.stdout;
  const begin = text.indexOf('LT29-COST-BEGIN');
  const end = text.indexOf('LT29-COST-END');
  if (begin < 0 || end < 0) {
    console.error('lt-motion-29-cost: the run printed no table');
    process.exit(1);
  }
  const json = /^LT29-COST-JSON (.*)$/mu.exec(text)?.[1] ?? '';
  writeFileSync(out, text.slice(begin + 'LT29-COST-BEGIN'.length, end).trim() + '\n');
  if (json) writeFileSync(out.replace(/\.md$/u, '') + '.json', json + '\n');
  console.log(`lt-motion-29-cost: wrote ${out}`);
}
process.exit(result.status ?? 1);
