import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * gate3 (alpha.26): started from PowerShell 7 (CI's full unit step is; so is a Drashti started from a PowerShell 7
 * prompt), every child inherits 7's module folders in PSModulePath, and Windows PowerShell then loads 7's modules
 * and fails. Remembered Wi-Fi started it with that PSModulePath and failed every save. Every start of Windows
 * PowerShell goes through system/powershell.ts (powershellPath with powershellEnv, or runPowerShell), or is listed
 * here with the reason.
 */

const main = join(__dirname, '..');
/** The one place that names Windows PowerShell for everything else. */
const HOME = 'system/powershell.ts';

/** Start it with an environment of their own, which leaves PSModulePath out (checked below). */
const OWN_ENV = new Map([
  [
    'import/decks/deck-converters.ts',
    'PowerPoint’s scripts: copies this environment and deletes PSModulePath',
  ],
  [
    'update/installer.ts',
    'the signature check: its own powershellEnv(file), without PSModulePath in any case',
  ],
  [
    'links/link-service.test.ts',
    'a test reading a process’s priority: copies this environment and deletes it',
  ],
]);
/** Name Windows PowerShell's program but never start it themselves. */
const NAMES_ONLY = new Map([
  ['access/identity.test.ts', 'names the second program asked for a computer’s id, which identity.ts starts'],
  ['network/wifi/wifi-private-trace.test-helper.ts', 'names its event in the trace of what the store starts'],
  ['network/wifi/wifi-credential-store.test.ts', 'writes stand-ins for it, which the store itself starts'],
  ['network/wifi/wifi-credential-secure.test.ts', 'writes a stand-in for it, which the store itself starts'],
  ['network/wifi/wifi-windows-acl.test.ts', 'checks the program the helper names, with the start faked'],
  ['update/installer.test.ts', 'reads its signature'],
  [
    'system/helper-paths.test.ts',
    'checks the file system/powershell.ts starts, from Windows’ own folder, with the start faked',
  ],
]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx|mjs|cjs)$/u.test(name) ? [path] : [];
  });
}

const files = new Map(
  sources(main).map((path) => [relative(main, path).split(sep).join('/'), readFileSync(path, 'utf8')]),
);
const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
const namesIt = (text: string) => /powershell\.exe/iu.test(text);
/**
 * A line of code (never a comment, nor after one on its line) that deletes PSModulePath from an environment or
 * keeps every key but it; the name in any case.
 */
const REMOVES =
  /^(?!\s*(?:\/\/|\/\*|\*))(?:(?!\/\/).)*?(?:delete \w+\[['"]psmodulepath['"]\]|!== ['"]psmodulepath['"])/imu;

describe('every start of Windows PowerShell leaves PowerShell 7’s PSModulePath out', () => {
  it('names its program only in system/powershell.ts, or where listed with the reason', () => {
    const unlisted = [...files]
      .filter(([rel, text]) => namesIt(text) && rel !== HOME && !OWN_ENV.has(rel) && !NAMES_ONLY.has(rel))
      .map(([rel]) => rel);
    expect(unlisted).toEqual([]);
  });

  it('gives powershellEnv to every start through powershellPath', () => {
    const short = [...files]
      .filter(([, text]) => count(text, /\bpowershellPath\(/gu) > count(text, /\bpowershellEnv\(/gu))
      .map(([rel]) => rel);
    expect(short).toEqual([]);
  });

  it('the files with an environment of their own still leave PSModulePath out, in code', () => {
    for (const rel of OWN_ENV.keys()) {
      const text = files.get(rel) ?? '';
      expect(namesIt(text), `${rel} still names it`).toBe(true);
      expect(REMOVES.test(text), `${rel} leaves PSModulePath out`).toBe(true);
    }
  });

  it('takes the removal in code, never in a comment', () => {
    expect(REMOVES.test("  delete env['PSModulePath'];")).toBe(true);
    expect(REMOVES.test("    if (key.toUpperCase() !== 'PSMODULEPATH') env[key] = value;")).toBe(true);
    expect(REMOVES.test("  if (k !== 'psmodulepath') e[k] = v;")).toBe(true);
    expect(REMOVES.test("  // delete env['PSModulePath'];")).toBe(false);
    expect(REMOVES.test(" * delete env['PSModulePath'] when started from PowerShell 7")).toBe(false);
    expect(REMOVES.test("  /* delete env['PSModulePath'] */")).toBe(false);
    expect(REMOVES.test("  start(env); // delete env['PSModulePath']")).toBe(false);
    expect(REMOVES.test("  env['PSModulePath'] = undefined;")).toBe(false);
  });

  it('lists no file that no longer names it', () => {
    expect(namesIt(files.get(HOME) ?? '')).toBe(true);
    for (const rel of NAMES_ONLY.keys()) expect(namesIt(files.get(rel) ?? ''), rel).toBe(true);
  });
});
