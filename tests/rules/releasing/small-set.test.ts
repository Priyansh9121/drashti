import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import small, { SMALL_SET } from '../../../playwright.small.config';
import { REQUIRED_JOBS } from '../../../scripts/release-gate.mjs';

/*
 * The small set GitHub runs for every push of phase1 and main (alpha.31, the owner, 22 Dec 2026), and what a release
 * needs from it: each test it names is still there under that name, ci.yml runs it on every kind of computer Drashti
 * is made for with nothing let off, and the release gate needs each of its jobs, and the two before it, by name.
 */

const APP = join(__dirname, '..', '..', '..');
const CI = readFileSync(join(APP, '.github', 'workflows', 'ci.yml'), 'utf8');
/** One job of ci.yml: from its key to the next job's. */
function jobBlock(key: string): string {
  const start = CI.indexOf(`\n  ${key}:\n`);
  if (start < 0) throw new Error(`no job ${key} in ci.yml`);
  const next = CI.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/u);
  return next < 0 ? CI.slice(start) : CI.slice(start, start + 1 + next);
}

describe('GitHub’s small set (alpha.31)', () => {
  it('names each test once, and each is a test of the suite under its whole title that never skips itself', () => {
    expect(SMALL_SET).toHaveLength(8);
    expect(new Set(SMALL_SET.map(([file, title]) => `${file} ${title}`)).size).toBe(SMALL_SET.length);
    for (const [file, title] of SMALL_SET) {
      const path = join(APP, 'tests', 'e2e', file);
      expect(existsSync(path), file).toBe(true);
      const spec = readFileSync(path, 'utf8');
      expect(spec.split(`\ntest('${title}', async`), `${file}: ${title}`).toHaveLength(2);
      // Playwright calls a run green when a test skipped itself: none in these files may, on any computer.
      expect(spec, `${file} skips nothing`).not.toMatch(/\.(?:skip|fixme|fail|only)\(|needsRealScreen/u);
    }
  });

  it('finds each of them, and only it, on every computer: Windows writes a file with a backslash', () => {
    const asks = [small.grep ?? []].flat();
    // As Playwright puts a test's name together: the project (none here), the file from tests/e2e, the title.
    const found = (name: string) => asks.filter((ask) => ask.test(name)).length;
    for (const [file, title] of SMALL_SET) {
      for (const written of [file, file.replaceAll('/', '\\')]) {
        expect(found(`  ${written} ${title}`), written).toBe(1);
        expect(found(`  ${written} ${title} and more`), written).toBe(0);
        expect(found(`  another-${written} ${title}`), written).toBe(0);
      }
    }
  });

  it('runs on Windows and both kinds of Mac for a push and a pull request, and nothing in it may fail quietly', () => {
    const job = jobBlock('small-set');
    expect(job).toContain('name: Small set in the app (${{ matrix.os }})');
    expect(job).toContain('os: [windows-latest, macos-latest, macos-15-intel]');
    // Beside the Ubuntu checks: the gate (release-gate.mjs) asks for all five, in whatever order they end.
    expect(job).toContain('needs: [secrets]\n');
    expect(job).toContain("github.event_name == 'pull_request'");
    expect(job).toContain("github.ref == 'refs/heads/main' || github.ref == 'refs/heads/phase1'");
    const step = /- name: The small set[^\n]*\n(?: {8}[^\n]*\n)+/u.exec(job)?.[0] ?? '';
    expect(step).toContain('run: pnpm exec playwright test -c playwright.small.config.ts\n');
    expect(step).not.toMatch(/continue-on-error|\|\||\bif:/u);
    // The units run for every push again, and no version is let off (alpha.30's was).
    expect(jobBlock('checks')).toMatch(
      /- name: Unit tests \(inside Electron's Node\)\n {8}run: pnpm test\n/u,
    );
    expect(CI).not.toMatch(/alpha30|DEFERRALS/u);
    const suite = readFileSync(join(APP, 'playwright.config.ts'), 'utf8');
    expect(suite).toContain("failOnFlakyTests: Boolean(process.env['CI'])");
    expect(suite).not.toContain('grepInvert');
  });

  it('every one of its jobs, and the two before it, is one the release gate needs, by the name ci.yml gives it', () => {
    const nameOf = (key: string) => /\n {4}name: ([^\n]+)\n/u.exec(jobBlock(key))?.[1] ?? '';
    const systems = /\n {8}os: \[([^\]]+)\]\n/u.exec(jobBlock('small-set'))?.[1]?.split(', ') ?? [];
    expect([
      nameOf('secrets'),
      nameOf('checks'),
      ...systems.map((os) => nameOf('small-set').replace('${{ matrix.os }}', os)),
    ]).toEqual(REQUIRED_JOBS);
  });
});
