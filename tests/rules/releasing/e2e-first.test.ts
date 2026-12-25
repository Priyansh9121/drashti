import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The specs CI's Macs run first (alpha.29, O74 and O74b): playwright.config.ts's FIRST_ON_MAC and then WEBKIT_ON_MAC,
 * projects of their own ahead of the rest when E2E_FIRST is 1, which ci.yml sets on the Mac only, in both jobs that
 * run the Mac's parts. A spec renamed or removed would match nothing and quietly lose its place, so each must still be
 * a spec file of the suite; and a spec that drives WebKit must be in one of the two lists, or it could run late.
 */

const APP = join(__dirname, '..', '..', '..');
const E2E = join(APP, 'tests', 'e2e');
const CONFIG = readFileSync(join(APP, 'playwright.config.ts'), 'utf8');
const CI = readFileSync(join(APP, '.github', 'workflows', 'ci.yml'), 'utf8');

/** A list's names, as playwright.config.ts gives them. */
function listed(name: 'FIRST_ON_MAC' | 'WEBKIT_ON_MAC'): string[] {
  const list = new RegExp(`export const ${name} = \\[([^\\]]*)\\] as const;`, 'u').exec(CONFIG);
  if (!list) throw new Error(`no ${name} in playwright.config.ts`);
  return [...(list[1] ?? '').matchAll(/'([a-z0-9-]+)'/gu)].map((m) => m[1] ?? '');
}

/**
 * The specs that drive WebKit: each names the 'webkit' engine (devices.ts device(), sabha-flow.ts phoneOnShow()),
 * calls webkit.launch( or picks `? webkit :`. (-webkit- CSS and webkitGetUserMedia, in Electron's Chromium, are not.)
 */
function drivingWebkit(): string[] {
  return readdirSync(E2E, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.spec.ts'))
    .filter((file) => /'webkit'|\bwebkit\.launch\(|\? webkit :/u.test(readFileSync(join(E2E, file), 'utf8')))
    .map((file) => basename(file, '.spec.ts'))
    .sort();
}

describe("the specs CI's Macs run first (alpha.29, O74)", () => {
  it('names each once, in one list, and each is a spec file of the suite', () => {
    const names = [...listed('FIRST_ON_MAC'), ...listed('WEBKIT_ON_MAC')];
    expect(listed('FIRST_ON_MAC').length).toBeGreaterThan(0);
    expect(listed('WEBKIT_ON_MAC').length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
    const there = readdirSync(E2E, { recursive: true, encoding: 'utf8' }).map((file) => basename(file));
    for (const name of names) expect(there, name).toContain(`${name}.spec.ts`);
  });

  it('keeps every spec its parts rules name in ci.yml: the five that failed past 95 min and the chat specs', () => {
    expect(listed('FIRST_ON_MAC')).toEqual(
      expect.arrayContaining([
        'stage-screen',
        'phone-swipes',
        'phone-targets',
        'help-switch',
        'help-targets',
        'chat-group',
        'chat-phone',
        'chat-safety',
        'one-at-a-time',
        'secelectron',
      ]),
    );
  });

  it('holds every spec that drives WebKit to one of the two lists, and WEBKIT_ON_MAC to those alone (O74b)', () => {
    const webkit = drivingWebkit();
    expect(webkit.length).toBeGreaterThan(0);
    const first = new Set(listed('FIRST_ON_MAC'));
    expect(webkit.filter((name) => !first.has(name))).toEqual([...listed('WEBKIT_ON_MAC')].sort());
  });

  it('lists the projects first, webkit, then rest, and only with E2E_FIRST, which ci.yml sets on the Mac in both jobs', () => {
    expect(CONFIG).toContain("if (process.env['E2E_FIRST'] !== '1') return config;");
    const at = (project: string) => CONFIG.indexOf(`{ name: '${project}', `);
    expect(at('first')).toBeGreaterThan(0);
    expect(at('webkit')).toBeGreaterThan(at('first'));
    expect(at('rest')).toBeGreaterThan(at('webkit'));
    const lines = CI.match(/^ +E2E_FIRST: .*$/gmu) ?? [];
    expect(lines).toHaveLength(2);
    for (const line of lines)
      expect(line.trim()).toBe("E2E_FIRST: ${{ matrix.os == 'macos-latest' && '1' || '' }}");
  });
});
