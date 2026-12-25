// D16 (alpha.27, lead 16:1x): the launch guard (src/main/app/launch-guard.ts) runs before any other module's own
// code in the BUILT main bundle, not only in index.ts's source (launch-policy.test.ts). The main bundle is
// CommonJS from Rollup: index.js requires its chunks at its top, and a chunk's top-level code runs as it is
// required, before index.js's own. So the first thing index.js requires that is not Node's own or Electron
// must be the guard's chunk (electron.vite.config.ts, manualChunks); that chunk must make
// enforceLaunchPolicy's call and may require only Node's own modules and Electron (the guard's own two
// modules are inside it); and no worker may require it, directly or through other chunks (the guard asks
// Electron's app, which a utility process does not have). Run after a build, in CI's app job:
//   node scripts/check-launch-first.mjs out/main
// Unit test: tests/rules/releasing/launch-first.test.ts (made-up bundles).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The guard's chunk, as electron.vite.config.ts names it. */
export const GUARD_CHUNK = /^\.\/chunks\/launch-guard-[\w-]+\.js$/u;

/** What a file requires, in order. */
const requiresOf = (code) => [...code.matchAll(/\brequire\("([^"]+)"\)/gu)].map((m) => m[1]);

/** Node's own modules and Electron: nothing of Drashti's runs as they load. */
const ownOrElectron = (id) =>
  id === 'electron' || id.startsWith('node:') || builtinModules.includes(id.split('/')[0]);

/**
 * The requires by which `file` reaches `target` (both paths inside the bundle's folder), as a chain from
 * `file` to `target`, or null when it never does: every file of the bundle it requires, and every file those
 * require, each once.
 */
function chainTo(read, file, target) {
  const seen = new Set([file]);
  const chains = [[file]];
  for (const chain of chains) {
    const at = chain.at(-1);
    for (const id of requiresOf(read(at)).filter((r) => r.startsWith('.') && r.endsWith('.js'))) {
      const next = posix.join(posix.dirname(at), id);
      if (next === target) return [...chain, next];
      if (!seen.has(next)) {
        seen.add(next);
        chains.push([...chain, next]);
      }
    }
  }
  return null;
}

/**
 * Throws an AssertionError saying what is wrong when the built main bundle does not run the guard first.
 * `read` gives a file of the bundle's folder by its path inside it (index.js, chunks/…); `workers` names the
 * bundle's other entries (import-worker.js, …), none of which may reach the guard's chunk by any chain of
 * requires. Returns the guard chunk's path, as index.js requires it.
 */
export function checkLaunchFirst(read, workers = []) {
  const first = requiresOf(read('index.js')).find((id) => !ownOrElectron(id));
  assert.match(
    first ?? '(nothing)',
    GUARD_CHUNK,
    `index.js requires ${first ?? 'nothing'} before the launch guard's chunk: its top-level code runs first`,
  );
  const target = posix.join('.', first);
  const guard = read(target);
  assert.match(guard, /\benforceLaunchPolicy\(\{/u, `${first} does not make enforceLaunchPolicy's call`);
  const others = requiresOf(guard).filter((id) => !ownOrElectron(id));
  assert.deepEqual(others, [], `${first} requires more than Node's own modules and Electron`);
  const guarded = workers.flatMap((worker) => chainTo(read, worker, target)?.join(' -> ') ?? []);
  assert.deepEqual(
    guarded,
    [],
    `a worker requires the launch guard's chunk, so the guard would run in it: ${guarded.join('; ')}`,
  );
  return first;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2] ?? 'out/main';
  const workers = readdirSync(dir).filter((file) => file.endsWith('.js') && file !== 'index.js');
  const guard = checkLaunchFirst((file) => readFileSync(join(dir, file), 'utf8'), workers);
  console.log(
    `The launch guard runs first in ${dir}: index.js requires ${guard} first, and none of its ${String(workers.length)} workers requires it.`,
  );
}
