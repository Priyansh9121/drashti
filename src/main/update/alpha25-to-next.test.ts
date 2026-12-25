import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compareVersions, updateManifestSchema, type UpdateManifest } from '../../shared/help/updates';
import type { Installer } from './installer';
import { UpdateService } from './update-service';

/*
 * The update real users take next: from 1.0.0-alpha.25 (published 2 Dec 2026) to the release after it, this build,
 * by the version its package.json carries (release-prep names it; none is written here). alpha.25 is offered it and
 * installs it at quit; the new version, started, drops the say-so it has just carried out; it is never offered
 * alpha.25 again, nor anything older; and the version the build carries is newer than the one users have. Made-up
 * files on no network (the manifest is answered here).
 */

const ALPHA25 = '1.0.0-alpha.25';
/** The release after alpha.25: this build, by its own version. */
const { version: NEXT } = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
  version: string;
};

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const body = Buffer.alloc(40_000, 3);
const sha = (b: Buffer) => createHash('sha512').update(b).digest('base64');

function manifest(version: string): UpdateManifest {
  return {
    app: 'drashti',
    version,
    releasedAt: '2026-12-03T08:00:00Z',
    notes: 'Placeholder notes.',
    source: 'https://github.com/placeholder/source',
    files: [
      {
        platform: 'win32',
        arch: 'x64',
        kind: 'nsis',
        name: `Drashti-${version}-setup.exe`,
        url: `https://github.com/placeholder/download/v${version}/Drashti-${version}-setup.exe`,
        size: body.length,
        sha512: sha(body),
      },
    ],
  };
}

/** An update service as the given version, its Updates folder shared across "restarts", the latest release `latest`. */
function computer(dir: string, current: string, latest: string | null, node = false) {
  const installed: string[] = [];
  const installer: Installer = {
    mode: 'at-quit',
    prepare: () => Promise.resolve({ ok: true }),
    atQuit: (file) => {
      installed.push(file);
      return { ok: true };
    },
  };
  const service = new UpdateService({
    current,
    platform: 'win32',
    arch: 'x64',
    base: 'https://github.com/placeholder/releases',
    dir,
    fetch: () =>
      Promise.resolve(
        latest === null
          ? new Response('', { status: 404 })
          : new Response(JSON.stringify(manifest(latest)), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
      ),
    installer,
    onAir: () => false,
    autoCheck: node ? null : { get: () => false, set: () => undefined },
    now: Date.now,
    changed: () => undefined,
    log: () => undefined,
    packaged: false,
  });
  return { service, installed };
}

const until = async (test: () => boolean) => {
  for (let i = 0; i < 200 && !test(); i++) await new Promise((r) => setTimeout(r, 25));
  expect(test()).toBe(true);
};

describe('the update from alpha.25', () => {
  it('orders the versions as releases go: alpha.25 before the next, every alpha before a beta and 1.0.0', () => {
    const inOrder = [
      '1.0.0-alpha.2',
      '1.0.0-alpha.9',
      '1.0.0-alpha.10',
      '1.0.0-alpha.24',
      ALPHA25,
      '1.0.0-alpha.26',
      '1.0.0-alpha.27',
      '1.0.0-alpha.100',
      '1.0.0-beta.1',
      '1.0.0-rc.1',
      '1.0.0',
      '1.0.1',
    ];
    for (let i = 0; i < inOrder.length - 1; i++) {
      const [a, b] = [inOrder[i] ?? '', inOrder[i + 1] ?? ''];
      expect(compareVersions(a, b), `${a} < ${b}`).toBeLessThan(0);
      expect(compareVersions(b, a), `${b} > ${a}`).toBeGreaterThan(0);
    }
    expect(compareVersions(NEXT, NEXT)).toBe(0);
    expect(updateManifestSchema.safeParse(manifest(NEXT)).success).toBe(true);
  });

  it('this build is newer than alpha.25, so alpha.25 is offered it and no one on alpha.25 is told they are up to date by an older one', () => {
    expect(compareVersions(NEXT, ALPHA25), `this build ${NEXT} after ${ALPHA25}`).toBeGreaterThan(0);
  });

  it('alpha.25 is offered the next version, downloads it and installs it at quit; started, the next drops that say-so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a25-update-'));
    dirs.push(dir);
    const a25 = computer(dir, ALPHA25, NEXT);
    expect(await a25.service.check()).toMatchObject({ ok: true });
    expect(a25.service.view()).toMatchObject({ phase: 'available' });
    // The download as an admin says it, then the say-so: what pending.json keeps (as update-service.ts writes it).
    const file = join(dir, `Drashti-${NEXT}-setup.exe`);
    writeFileSync(file, body);
    writeFileSync(join(dir, 'pending.json'), JSON.stringify({ version: NEXT, file, sha512: sha(body) }));
    const restarted = computer(dir, ALPHA25, NEXT);
    await until(() => restarted.service.view().installOnQuit);
    restarted.service.quit();
    expect(restarted.installed).toEqual([file]);

    // The installer ran: the next version starts with alpha.25's say-so still there. Installed: done with, never again.
    const next = computer(dir, NEXT, NEXT);
    await new Promise((r) => setTimeout(r, 200));
    expect(next.service.view().installOnQuit).toBe(false);
    expect(existsSync(join(dir, 'pending.json'))).toBe(false);
    next.service.quit();
    expect(next.installed).toEqual([]);
    // And it is up to date, with the next version the newest release.
    expect(await next.service.check()).toMatchObject({ ok: true });
    expect(next.service.view()).toMatchObject({ phase: 'up-to-date' });
  });

  it('the next version is never offered alpha.25 (a release page still naming it as the newest), nor installs it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a25-update-'));
    dirs.push(dir);
    const next = computer(dir, NEXT, ALPHA25);
    await next.service.check();
    expect(next.service.view()).toMatchObject({ phase: 'up-to-date' });
    const file = join(dir, `Drashti-${ALPHA25}-setup.exe`);
    writeFileSync(file, body);
    writeFileSync(join(dir, 'pending.json'), JSON.stringify({ version: ALPHA25, file, sha512: sha(body) }));
    const again = computer(dir, NEXT, ALPHA25);
    await new Promise((r) => setTimeout(r, 200));
    again.service.quit();
    expect(again.installed).toEqual([]);
    expect(existsSync(join(dir, 'pending.json'))).toBe(false);
  });

  it('a node still on alpha.25 takes the next version its Main has', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a25-update-'));
    dirs.push(dir);
    const node = computer(dir, ALPHA25, NEXT, true);
    expect(await node.service.check(NEXT)).toMatchObject({ ok: true });
    expect(node.service.view()).toMatchObject({ phase: 'available' });
  });
});
