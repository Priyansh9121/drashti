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
type Filter = (file: string, stat: { isDirectory(): boolean; isFile(): boolean }) => boolean;
interface Matcher {
  from: string;
  patterns: string[];
  createFilter(): Filter;
}
const { getMainFileMatchers, FileMatcher } = load('app-builder-lib/out/fileMatcher.js') as {
  getMainFileMatchers: (...args: unknown[]) => Matcher[];
  FileMatcher: new (from: string, to: string, expand: (p: string) => string, patterns: string[]) => Matcher;
};
const { doMergeConfigs } = load('app-builder-lib/out/util/config/config.js') as {
  doMergeConfigs: (configs: unknown[]) => Record<string, object | undefined>;
};
const { load: readYaml } = createRequire(load.resolve('app-builder-lib/package.json'))('js-yaml') as {
  load: (text: string) => unknown;
};
const PLATFORM = { mac: 'darwin', win: 'win32' };

/** What electron-builder itself takes from Drashti's folder for one kind of computer, as it reads the whole file. */
function matchers(platform: 'mac' | 'win', arch: string): Matcher[] {
  const config = doMergeConfigs([readYaml(readFileSync(join(ROOT, 'electron-builder.yml'), 'utf8'))]);
  const info = { config, projectDir: ROOT, buildResourcesDir: 'build', debugLogger: { isEnabled: false } };
  const expand = (p: string) => p.replaceAll('${platform}', PLATFORM[platform]).replaceAll('${arch}', arch);
  return getMainFileMatchers(
    ROOT,
    ROOT,
    expand,
    config[platform] ?? {},
    { info },
    join(ROOT, 'release'),
    false,
  );
}

/** Whether a file of Drashti's folder goes in: every folder above it is let through, and so is the file. */
function goesIn(all: Matcher[], file: string): boolean {
  const parts = file.split('/');
  return all.some((m) => {
    const filter = m.createFilter();
    return parts.every((_, i) => {
      const last = i === parts.length - 1;
      return filter(join(ROOT, ...parts.slice(0, i + 1)), { isDirectory: () => !last, isFile: () => last });
    });
  });
}

/** The files of one package that go into the installer for one kind of computer. */
function packed(platform: 'mac' | 'win', arch: string, folder: string): string[] {
  const only = matchers(platform, arch).flatMap((m) =>
    m.patterns.filter((p) => p.startsWith('!node_modules/')),
  );
  const filter = new FileMatcher(ROOT, ROOT, (p) => p, ['**/*', ...only]).createFilter();
  const aFile = { isDirectory: () => false, isFile: () => true };
  return readdirSync(join(ROOT, folder)).filter((name) => filter(join(ROOT, folder, name), aFile));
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

describe('what an installer carries of Drashti itself', () => {
  it.each([
    ['mac', 'arm64'],
    ['mac', 'x64'],
    ['win', 'x64'],
  ] as const)('%s %s: the built app alone, never its code, tests, pictures or tools', (platform, arch) => {
    const all = matchers(platform, arch);
    expect(goesIn(all, 'out/main/index.js')).toBe(true);
    expect(goesIn(all, 'package.json')).toBe(true);
    const never = readdirSync(ROOT).filter((name) => !['out', 'package.json', 'node_modules'].includes(name));
    expect(never).toContain('src');
    for (const name of [...never, 'vendor', 'src/main', 'tests/e2e', 'docs/screenshots', 'vendor/deno'])
      expect(goesIn(all, `${name}/any.file`) || goesIn(all, name), name).toBe(false);
  });
});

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
});
