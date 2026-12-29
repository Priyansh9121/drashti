import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * What an installer carries of the packages Drashti uses (alpha.33): on each computer better-sqlite3's own binary for
 * it and no other, and never the headers it is built with. electron-builder's own matcher reads the patterns, as it does when it packs.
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
});
