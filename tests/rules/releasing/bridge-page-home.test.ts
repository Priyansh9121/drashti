import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAGE_GROUPS, pageOf } from '../../../src/preload/page-groups';
import { PAGES } from '../../../src/shared/bridge/bridge-page';

/*
 * Where a window's page is told from its address (alpha.27 A02, arch-audit P2): src/shared/bridge/bridge-page.ts,
 * beside the rest of what the main process and the preload share. The preload only re-exports it, so the
 * main process's lock check (access/locked-requests.ts) reads the same parser without reaching into the
 * preload, and the preload keeps its bridge table (PAGE_GROUPS) and bridgeFor. Which page gets what is
 * unchanged.
 */

const APP = join(__dirname, '..', '..', '..');
const SRC = join(APP, 'src');
const source = (...parts: string[]) => readFileSync(join(SRC, ...parts), 'utf8');

/** Every .ts and .tsx file under a folder of src/, tests left out. */
function productionFiles(folder: string): string[] {
  return readdirSync(join(SRC, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

/**
 * What a file imports, by the name it gives: `from` (an import or re-export), `import(…)`, a bare
 * `import '…'` and `require(…)` (`import x = require(…)` too), quoted or a template literal (U24). A path built at
 * run time (join(), require.resolve(), a template that starts with `${…}`) is not one.
 */
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/gu;
const PRELOAD = join(SRC, 'preload');

/**
 * Whether a file (its text as read, unless given) imports anything in src/preload/ (shared/engine/preload.ts,
 * media preloading, is not).
 */
function reachesPreload(file: string, text = readFileSync(file, 'utf8')): boolean {
  for (const match of text.matchAll(SPECIFIER)) {
    const named = match[1] ?? '';
    if (!named.startsWith('.')) continue;
    const within = relative(PRELOAD, resolve(dirname(file), named));
    if (within.split(/[\\/]/u)[0] !== '..') return true;
  }
  return false;
}

describe('the page parser’s home (alpha.27 A02)', () => {
  it('is shared: the preload re-exports the page type and pageOf, and defines neither itself', () => {
    expect(existsSync(join(SRC, 'shared', 'bridge', 'bridge-page.ts'))).toBe(true);
    const preload = source('preload', 'page-groups.ts');
    expect(preload).toContain("export { pageOf } from '../shared/bridge/bridge-page';");
    expect(preload).toContain("export type { BridgePage } from '../shared/bridge/bridge-page';");
    expect(preload).not.toMatch(/\bfunction\s+pageOf\b/u);
    expect(preload).not.toMatch(/\btype\s+BridgePage\s*=/u);
    expect(preload).not.toMatch(/\bnew\s+URL\b/u);
  });

  it('is not reached through the preload by the main process, the shared code or the pages', () => {
    const reaching = ['main', 'shared', 'renderer']
      .flatMap((folder) => productionFiles(folder))
      .filter((file) => reachesPreload(file))
      .map((file) => relative(APP, file));
    expect(reaching).toEqual([]);
  });

  it('sees every way a file names the preload: from, import(), a bare import, require() (ui1-depth)', () => {
    // The main process's lock check, given each way of naming the preload's code in place of its own text.
    const lock = join(SRC, 'main', 'access', 'locked-requests.ts');
    const named = '../../../src/preload/page-groups';
    for (const line of [
      `import { pageOf } from '${named}';`,
      `import type { BridgePage } from "${named}";`,
      `export { pageOf } from '${named}';`,
      `const groups = await import('${named}');`,
      `import '${named}';`,
      `import "${named}";`,
      `const groups = require('${named}');`,
      `import groups = require('${named}');`,
      "const groups = require ( '../../preload' );",
    ])
      expect(reachesPreload(lock, line), line).toBe(true);
    for (const line of [
      "import '../../../src/shared/engine/preload';",
      "const cache = require('./preload-cache');",
      "import { mediaToPreload } from '../../../src/shared/engine/preload';",
      "const window = join(__dirname, '../../preload/index.js');",
      "require.resolve('../../preload/page-groups');",
    ])
      expect(reachesPreload(lock, line), line).toBe(false);
  });

  it('knows exactly the pages the bridge table has, and no other name', () => {
    for (const page of Object.keys(PAGE_GROUPS))
      expect(pageOf(`file:///x/out/renderer/${page}.html`), page).toBe(page);
    expect(pageOf('file:///x/out/renderer/')).toBe('index');
    for (const name of ['constructor', '__proto__', 'hasOwnProperty', 'toString', 'remote', 'Index', 'x.htm'])
      expect(pageOf(`file:///x/out/renderer/${name}.html`), name).toBeNull();
  });
  it('lists the pages once: BridgePage is the exported PAGES list, and PAGE_GROUPS has exactly its pages (U24)', () => {
    const shared = source('shared', 'bridge', 'bridge-page.ts');
    expect(shared).toMatch(/\bexport type BridgePage = \(typeof PAGES\)\[number\];/u);
    expect(shared).not.toMatch(/\btype\s+BridgePage\s*=\s*\|/u);
    expect(new Set(PAGES).size).toBe(PAGES.length);
    expect(Object.keys(PAGE_GROUPS).sort()).toEqual([...PAGES].sort());
    for (const page of PAGES) expect(pageOf(`file:///x/out/renderer/${page}.html`), page).toBe(page);
  });

  it('is the main process’s list of pages too: RendererPage is BridgePage, not a third list (U24)', () => {
    const renderer = source('main', 'windows', 'renderer.ts');
    expect(renderer).toContain("import type { BridgePage } from '../../shared/bridge/bridge-page';");
    expect(renderer).toMatch(/\bexport type RendererPage = BridgePage;/u);
    expect(renderer).not.toMatch(/\btype\s+RendererPage\s*=\s*\|/u);
  });

  it('sees a template literal too: import(`…`) and require(`…`) of the preload (U24, ui1 gap-1)', () => {
    const lock = join(SRC, 'main', 'access', 'locked-requests.ts');
    for (const line of [
      'const groups = await import(`../../preload/page-groups`);',
      'const groups = require(`../../preload/page-groups`);',
      // A name built inside the preload's folder still names it: fail loudly.
      'const groups = await import(`../../preload/${name}`);',
    ])
      expect(reachesPreload(lock, line), line).toBe(true);
    for (const line of [
      'const groups = await import(`../../shared/bridge-page`);',
      // Built from the start: a path made at run time, as join() is.
      'const groups = await import(`${base}/page-groups`);',
    ])
      expect(reachesPreload(lock, line), line).toBe(false);
  });
});
