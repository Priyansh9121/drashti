// Runs Vitest inside Electron's own Node.js (ELECTRON_RUN_AS_NODE), so unit
// tests use exactly the Node, V8 and native-module ABI that ship in the app.
// The run gets one temporary folder (scripts/temp-root.mjs), removed at the end. On Linux the
// unit project gets its own in /dev/shm when that is a tmpfs with room (ramTempBase), so a
// stalled CI disk does not hold up tests that only write scratch files; the run says which.
//   node scripts/vitest-electron.mjs run [vitest args]
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { makeTempRoot, ramTempBase, removeTempRoot, tempEnv } from './temp-root.mjs';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const vitestCli = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');

const root = makeTempRoot();
// vitest.config.ts gives this root to the unit project alone (unitTempEnv); the speed project stays in root.
const ram = ramTempBase();
let unitRoot = null;
let unitWhy = ram.why;
if (ram.base) {
  try {
    unitRoot = makeTempRoot(ram.base);
  } catch (error) {
    unitWhy = `on disk: no root in ${ram.base} (${error instanceof Error ? error.message : String(error)})`;
  }
}
console.log(`Unit tests' temporary root: ${unitRoot ?? root}, ${unitWhy}`);
const env = { ...process.env, ...tempEnv(root), ELECTRON_RUN_AS_NODE: '1' };
delete env.DRASHTI_UNIT_TMPDIR;
if (unitRoot) env.DRASHTI_UNIT_TMPDIR = unitRoot;
const result = spawnSync(electronBinary, [vitestCli, ...process.argv.slice(2)], { stdio: 'inherit', env });
if (unitRoot) removeTempRoot(unitRoot);
removeTempRoot(root);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
