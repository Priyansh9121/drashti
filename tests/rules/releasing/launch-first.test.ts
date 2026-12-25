import { AssertionError } from 'node:assert';
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLaunchFirst } from '../../../scripts/check-launch-first.mjs';

/*
 * D16 (alpha.27, lead 16:1x): the launch guard runs before any other module's own code in the BUILT main
 * bundle (scripts/check-launch-first.mjs; CI's app job runs it on the real bundle after its build). Here on
 * made-up bundles: Rollup's CommonJS, index.js requiring its chunks at its top. Each chunk's name and code is
 * made as the test runs.
 */

/** A chunk's file name as Rollup writes it: name, hash, .js. */
const chunk = (name: string) => `./chunks/${name}-${['Ab', 'Cd', '12'].join('')}.js`;
const GUARD = chunk('launch-guard');
const SCHEMAS = chunk('schemas');
const LOG = chunk('log');
/** The guard's own code, as it is built: its two modules inside, then the call. */
const GUARD_CODE = [
  '"use strict";',
  'const node_fs = require("node:fs");',
  'const electron = require("electron");',
  'function enforceLaunchPolicy(guard) {}',
  'enforceLaunchPolicy({ has: (name) => electron.app.commandLine.hasSwitch(name) });',
].join('\n');

/** The repository's root. */
const ROOT = join(__dirname, '..', '..', '..');

/**
 * Every module a source file names, comments left out: import and export from, bare imports (`import 'x'`),
 * import() and require(). Type-only imports count too: one written `import { type X } from 'x'` is kept as a
 * bare import when built.
 */
const importsOf = (code: string) => {
  const bare = code.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/.*$/gmu, '');
  return [...bare.matchAll(/\b(?:from|import|require)\s*\(?\s*(['"])([^'"\n]+)\1/gu)].map((m) => m[2] ?? '');
};

/** A bundle: index.js requiring `order`, and each chunk's code. */
const bundle = (order: readonly string[], chunks: Record<string, string>) => {
  const files = new Map<string, string>([
    [
      'index.js',
      ['"use strict";', ...order.map((id) => `const m = require("${id}");`), 'startDrashti();'].join('\n'),
    ],
    ...Object.entries(chunks).map(([id, code]): [string, string] => [id.slice(2), code]),
  ]);
  return (file: string) => {
    const code = files.get(file);
    if (code === undefined) throw new Error(`no ${file} in the made-up bundle`);
    return code;
  };
};

describe('D16: the launch guard runs first in the built main bundle', () => {
  it('passes a bundle whose first chunk is the guard’s, making the call and requiring only Node’s own and Electron', () => {
    const read = bundle(['node:path', 'electron', GUARD, SCHEMAS], {
      [GUARD]: GUARD_CODE,
      [SCHEMAS]: 'exports.x = 1;',
    });
    expect(checkLaunchFirst(read)).toBe(GUARD);
  });

  it('refuses a bundle shaped like today’s: other chunks required before the guard’s (their code runs first)', () => {
    const read = bundle(['node:path', SCHEMAS, chunk('scan'), 'better-sqlite3', GUARD], {
      [GUARD]: GUARD_CODE,
      [SCHEMAS]: 'exports.x = 1;',
    });
    expect(() => checkLaunchFirst(read)).toThrow(AssertionError);
    expect(() => checkLaunchFirst(read)).toThrow(/schemas-AbCd12\.js before the launch guard/u);
  });

  it('refuses a package required before the guard’s chunk (a native module loads first)', () => {
    const read = bundle(['better-sqlite3', GUARD], { [GUARD]: GUARD_CODE });
    expect(() => checkLaunchFirst(read)).toThrow(AssertionError);
  });

  it('refuses a guard chunk that does not make the call (the guard’s code left in index.js)', () => {
    const read = bundle([GUARD], { [GUARD]: GUARD_CODE.replace(/^enforceLaunchPolicy\(\{.*$/mu, '') });
    expect(() => checkLaunchFirst(read)).toThrow(/does not make enforceLaunchPolicy's call/u);
  });

  it('refuses a guard chunk that requires another chunk of Drashti’s (the log, say)', () => {
    const read = bundle([GUARD], { [GUARD]: `${GUARD_CODE}\nconst log = require("${LOG}");` });
    expect(() => checkLaunchFirst(read)).toThrow(AssertionError);
  });

  it('refuses a worker that requires the guard’s chunk (the guard would run where Electron has no app)', () => {
    const worker = 'import-worker.js';
    const files = { [GUARD]: GUARD_CODE, [`./${worker}`]: `"use strict";\nconst g = require("${GUARD}");` };
    const read = bundle([GUARD], files);
    expect(() => checkLaunchFirst(read, [worker])).toThrow(/a worker requires the launch guard/u);
    const quiet = bundle([GUARD], { [GUARD]: GUARD_CODE, [`./${worker}`]: '"use strict";' });
    expect(checkLaunchFirst(quiet, [worker])).toBe(GUARD);
  });

  it('refuses a worker that reaches the guard’s chunk through other chunks (d16 NIT-1: the walk is transitive)', () => {
    const worker = 'import-worker.js';
    const SHARED = chunk('shared');
    /** How one chunk requires another: from its own folder. */
    const sibling = (id: string) => `./${id.slice('./chunks/'.length)}`;
    const read = bundle([GUARD], {
      [GUARD]: GUARD_CODE,
      [SHARED]: `"use strict";\nconst g = require("${sibling(GUARD)}");`,
      [`./${worker}`]: `"use strict";\nconst s = require("${SHARED}");`,
    });
    expect(() => checkLaunchFirst(read, [worker])).toThrow(AssertionError);
    expect(() => checkLaunchFirst(read, [worker])).toThrow(
      /import-worker\.js -> chunks\/shared-AbCd12\.js -> chunks\/launch-guard-AbCd12\.js/u,
    );
    // Chunks that require each other, none of them the guard's: the walk ends, and the bundle passes.
    const quiet = bundle([GUARD], {
      [GUARD]: GUARD_CODE,
      [SHARED]: `"use strict";\nconst l = require("${sibling(LOG)}");\nconst z = require("zlib");`,
      [LOG]: `"use strict";\nconst s = require("${sibling(SHARED)}");`,
      [`./${worker}`]: `"use strict";\nconst s = require("${SHARED}");`,
    });
    expect(checkLaunchFirst(quiet, [worker])).toBe(GUARD);
  });

  it('keeps the guard’s three modules to Node’s own, Electron and each other (d16 NIT-2: nothing pulled in ahead of the call)', () => {
    const config = readFileSync(join(ROOT, 'electron.vite.config.ts'), 'utf8');
    const listed = /const LAUNCH_GUARD_FILES = \[([^\]]*)\]/u.exec(config)?.[1] ?? '';
    const files = [...listed.matchAll(/'\/([^']+)'/gu)].map((m) => m[1] ?? '');
    expect(files).toEqual([
      'src/main/app/launch-guard.ts',
      'src/main/app/launch-policy.ts',
      'src/main/app/switches.ts',
    ]);
    const own = (file: string, id: string) =>
      id === 'electron' ||
      id.startsWith('node:') ||
      builtinModules.includes(id) ||
      (id.startsWith('.') && files.includes(`${posix.join(posix.dirname(file), id)}.ts`));
    const named = files.map((file) => importsOf(readFileSync(join(ROOT, file), 'utf8')));
    // The reader sees the guard's own imports, so an empty list below is not a reader that sees nothing.
    expect(named[0]).toEqual(['node:fs', 'electron', './launch-policy', './switches']);
    const others = files.flatMap((file, i) =>
      (named[i] ?? []).filter((id) => !own(file, id)).map((id) => `${file}: ${id}`),
    );
    expect(others).toEqual([]);
  });
});
