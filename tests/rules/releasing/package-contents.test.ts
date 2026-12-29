import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * What an installer carries of the packages Drashti uses (alpha.33): on each computer better-sqlite3's own binary for
 * it and no other, never the headers it is built with, and of pdf.js's data nothing Drashti cannot load.
 * electron-builder's own matcher reads the patterns, as it does when it packs.
 */

const ROOT = join(__dirname, '..', '..', '..');
const load = createRequire(import.meta.url);
const { FileMatcher } = load('app-builder-lib/out/fileMatcher.js') as {
  FileMatcher: new (
    from: string,
    to: string,
    expand: (pattern: string) => string,
    patterns: string[],
  ) => { createFilter(): (file: string, stat: { isDirectory(): boolean }) => boolean };
};

/** The "files" patterns under a key of electron-builder.yml ('' for the whole app's own). */
function patterns(platform: '' | 'mac' | 'win'): string[] {
  const yml = readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8');
  const part = platform ? (new RegExp(`^${platform}:\\n((?: .*\\n|\\n)+)`, 'mu').exec(yml)?.[1] ?? '') : yml;
  const pad = platform ? '  ' : '';
  const list = new RegExp(`^${pad}files:\\n((?:${pad}  (?:- |#).*\\n)+)`, 'mu').exec(part)?.[1] ?? '';
  return [...list.matchAll(/^ *- '?([^'\n]+)'?$/gmu)].map((m) => m[1] ?? '');
}

/** The files of one package that go into the installer for one kind of computer. */
function packed(platform: 'mac' | 'win', arch: string, folder: string): string[] {
  const only = [...patterns(''), ...patterns(platform)].filter((p) => p.startsWith('!'));
  const goesIn = new FileMatcher(ROOT, ROOT, (p) => p.replaceAll('${arch}', arch), [
    '**/*',
    ...only,
  ]).createFilter();
  return readdirSync(join(ROOT, folder)).filter((name) =>
    goesIn(join(ROOT, folder, name), { isDirectory: () => false }),
  );
}

type Generate = (
  this: { emitFile(file: { fileName: string }): void },
  options: object,
  bundle: object,
) => void;

/** What one of electron.vite.config.ts's own plugins does as the pages are built. */
async function plugin(name: string): Promise<Generate> {
  const { default: config } = (await import('../../../electron.vite.config')) as unknown as {
    default: { renderer: { plugins: unknown[] } };
  };
  const all = config.renderer.plugins.flat() as { name: string; generateBundle: Generate }[];
  const found = all.find((p) => p.name === name);
  if (!found) throw new Error(`electron.vite.config.ts has no ${name}`);
  return found.generateBundle;
}

describe('what an installer carries of the packages Drashti uses', () => {
  it.each([
    ['mac', 'arm64', 'darwin-arm64.node'],
    ['mac', 'x64', 'darwin-x64.node'],
    ['win', 'x64', 'win32-x64.node'],
  ] as const)('%s %s: its own library binary alone, and no headers', (platform, arch, own) => {
    expect(packed(platform, arch, 'node_modules/better-sqlite3/prebuilds')).toEqual([own]);
    expect(packed(platform, arch, 'node_modules/better-sqlite3/lib')).toContain('index.js');
    expect(packed(platform, arch, 'node_modules/node-addon-api')).toEqual([]);
  });

  it('of pdf.js’s data only what the drawing window can load', async () => {
    const sent: string[] = [];
    (await plugin('drashti-pdfjs-data')).call({ emitFile: (f) => sent.push(f.fileName) }, {}, {});
    const wasm = sent.filter((f) => f.startsWith('pdfjs/wasm/')).map((f) => f.slice('pdfjs/wasm/'.length));
    expect(wasm.filter((f) => !f.startsWith('LICENSE')).sort()).toEqual([
      'jbig2.wasm',
      'openjpeg.wasm',
      'qcms_bg.wasm',
    ]);
    expect(sent).toContain('pdfjs/standard_fonts/LiberationSans-Regular.ttf');
    expect(sent.filter((f) => f.startsWith('pdfjs/cmaps/')).length).toBeGreaterThan(100);
  });

  it('each font once, as woff2', async () => {
    const face = (after: string) => `@font-face{font-family:A;src:url(./a.woff2)format("woff2")${after}}`;
    const css = {
      type: 'asset',
      source: `${face(',url(./a.woff)format("woff")')}.b{background:url(./b.webp)}`,
    };
    const bundle: Record<string, unknown> = {
      'assets/a.css': css,
      'assets/a.woff': { type: 'asset', source: '' },
      'assets/a.woff2': { type: 'asset', source: '' },
    };
    (await plugin('drashti-woff2-only')).call({ emitFile: () => undefined }, {}, bundle);
    expect(Object.keys(bundle)).toEqual(['assets/a.css', 'assets/a.woff2']);
    expect(css.source).toBe(`${face('')}.b{background:url(./b.webp)}`);
  });
});
