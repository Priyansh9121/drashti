import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import type * as NodeFs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UPDATE_BASE, type UpdateManifest, type UpdateView } from '../../shared/help/updates';
import { RateGate } from '../app/rate-gate';
import { downloadFile } from './download';
import { type Installer, windowsInstaller } from './installer';
import { UpdateService } from './update-service';

/* Updates against a server on this computer (made-up files, never a real installer). */

// The file a download writes and what is removed, seen by the test (a disk that fills part way, a file held); otherwise
// as they are.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return {
    ...fs,
    createWriteStream: vi.fn(fs.createWriteStream),
    rmSync: vi.fn(fs.rmSync),
    unlinkSync: vi.fn(fs.unlinkSync),
  };
});

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

/** A release server: the manifest at GitHub's paths, and files that honour ranges. */
async function releases(files: Record<string, Buffer>, manifest: (base: string) => UpdateManifest | null) {
  let served = 0;
  const server = createServer((req, res) => {
    const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const url = req.url ?? '';
    if (url.endsWith('/drashti-update.json')) {
      const m = manifest(base);
      if (!m) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(m));
      return;
    }
    const name = url.split('/').pop() ?? '';
    const body = files[name];
    if (!body) {
      res.writeHead(404);
      res.end();
      return;
    }
    const range = /bytes=(\d+)-/u.exec(req.headers.range ?? '');
    const from = range ? Number(range[1]) : 0;
    res.writeHead(range ? 206 : 200, { 'content-length': body.length - from });
    served += body.length - from;
    res.end(body.subarray(from));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return { base, served: () => served };
}

const sha = (b: Buffer) => createHash('sha512').update(b).digest('base64');

function manifestFor(base: string, version: string, name: string, body: Buffer): UpdateManifest {
  return {
    app: 'drashti',
    version,
    releasedAt: '2026-10-06T00:00:00Z',
    notes: 'Placeholder notes.',
    source: `${base}/source`,
    files: [
      {
        platform: 'win32',
        arch: 'x64',
        kind: 'nsis',
        name,
        url: `${base}/files/${name}`,
        size: body.length,
        sha512: sha(body),
      },
    ],
  };
}

function service(
  base: string,
  extra: {
    onAir?: () => boolean;
    current?: string;
    node?: boolean;
    packaged?: boolean;
    fetch?: (url: string, init: { headers: Record<string, string> }) => Promise<Response>;
    /** A Mac (signed: its installer takes an update at once). */
    mac?: boolean;
    /** Another installer than the stand-in (D5: Windows' own, with a stand-in only for the run). */
    installer?: Installer;
  } = {},
) {
  const installed: string[] = [];
  /** The release's checksum each install at quit was given (D5). */
  const checksums: string[] = [];
  const views: UpdateView[] = [];
  const installer: Installer = {
    mode: 'at-quit',
    prepare: () => Promise.resolve({ ok: true }),
    atQuit: (file, sha512) => {
      installed.push(file);
      checksums.push(sha512);
      return { ok: true };
    },
  };
  const dir = mkdtempSync(join(tmpdir(), 'drashti-updates-'));
  let auto = false;
  const make = () =>
    new UpdateService({
      current: extra.current ?? '1.0.0',
      platform: extra.mac ? 'darwin' : 'win32',
      arch: 'x64',
      base,
      dir,
      fetch: extra.fetch ?? ((url, init) => fetch(url, init)),
      installer: extra.installer ?? installer,
      onAir: extra.onAir ?? (() => false),
      autoCheck: extra.node
        ? null
        : {
            get: () => auto,
            set: (on) => {
              auto = on;
            },
          },
      now: Date.now,
      changed: (v) => views.push(v),
      log: (_level, message) => logs.push(message),
      bytesPerSecond: 50 * 1024 * 1024,
      packaged: extra.packaged ?? false,
    });
  const logs: string[] = [];
  return { make, installed, checksums, views, dir, logs };
}

const until = async (test: () => boolean) => {
  for (let i = 0; i < 200 && !test(); i++) await new Promise((r) => setTimeout(r, 25));
  expect(test()).toBe(true);
};

describe('updates', () => {
  it('offer a newer release, download and check it, and install only at quit when told', async () => {
    const body = Buffer.alloc(300_000, 7);
    const r = await releases({ 'Drashti-1.0.1-setup-x64.exe': body }, (base) =>
      manifestFor(base, '1.0.1', 'Drashti-1.0.1-setup-x64.exe', body),
    );
    const t = service(r.base);
    const u = t.make();
    const checked = await u.check();
    expect(checked.ok && checked.view).toMatchObject({
      phase: 'available',
      offer: { version: '1.0.1', size: body.length },
    });
    u.download();
    await until(() => u.view().phase === 'ready');
    // Downloaded, but nothing installs until an admin says so, and then only at quit.
    u.quit();
    expect(t.installed).toEqual([]);
    expect((await u.setInstallOnQuit(true)).ok).toBe(true);
    expect(u.view().installOnQuit).toBe(true);
    // The say-so is kept over a restart, once its file is checked again (Session 30).
    const again = t.make();
    await until(() => again.view().installOnQuit);
    expect(again.view()).toMatchObject({ phase: 'ready', installOnQuit: true });
    again.quit();
    expect(t.installed).toHaveLength(1);
    expect(readFileSync(t.installed[0] ?? '').equals(body)).toBe(true);
  });

  it('look once a day by itself, also after the clock was set back a year (alpha.31)', async () => {
    const r = await releases({}, (base) => manifestFor(base, '1.0.0', 'placeholder.exe', Buffer.alloc(1)));
    const day = 24 * 3600 * 1000;
    const clock = vi.spyOn(Date, 'now');
    const timers = vi.spyOn(globalThis, 'setTimeout');
    try {
      const at = 1_800_000_000_000;
      clock.mockReturnValue(at);
      const u = service(r.base).make();
      expect(await u.check()).toMatchObject({ ok: true, view: { phase: 'up-to-date' } });
      for (const now of [at, at - 365 * day]) {
        clock.mockReturnValue(now);
        timers.mockClear();
        u.setAutoCheck(true);
        expect(timers.mock.calls.map((call) => call[1])).toEqual([day]);
      }
      u.quit();
    } finally {
      timers.mockRestore();
      clock.mockRestore();
    }
  });

  it('say when the say-so could not be saved (a full disk), and never install at quit while the switch is off', async () => {
    const body = Buffer.alloc(300_000, 7);
    const r = await releases({ 'Drashti-1.0.1-setup-x64.exe': body }, (base) =>
      manifestFor(base, '1.0.1', 'Drashti-1.0.1-setup-x64.exe', body),
    );
    const t = service(r.base);
    const u = t.make();
    await u.check();
    u.download();
    await until(() => u.view().phase === 'ready');
    // Nothing can be written there: a folder has its name.
    mkdirSync(join(t.dir, 'pending.json'));
    expect(await u.setInstallOnQuit(true)).toMatchObject({ ok: true, view: { installOnQuit: false } });
    expect(u.view().message).toContain('could not be saved');
    u.quit();
    expect(t.installed, 'installed at quit, though it was never kept').toEqual([]);
    // Room again: kept, and the words go.
    rmSync(join(t.dir, 'pending.json'), { recursive: true, force: true });
    expect(await u.setInstallOnQuit(true)).toMatchObject({
      ok: true,
      view: { installOnQuit: true, message: null },
    });
    u.quit();
    expect(t.installed).toHaveLength(1);
  });

  it('keep the say-so before the installer has the update, and until it is done with it (alpha.31)', async () => {
    const body = Buffer.alloc(300_000, 7);
    const name = 'Drashti-1.0.1-setup-x64.exe';
    const r = await releases({ [name]: body }, (base) => {
      const m = manifestFor(base, '1.0.1', name, body);
      const mac = m.files.map((file) => ({ ...file, platform: 'darwin' as const, kind: 'zip' as const }));
      return { ...m, files: [...m.files, ...mac] };
    });
    for (const mac of [false, true]) {
      const did: string[] = [];
      let takes = true;
      const t = service(r.base, {
        mac,
        installer: {
          mode: 'at-quit',
          prepare: () => {
            did.push(`prepare, ${kept() ? 'kept' : 'not kept'}`);
            return Promise.resolve(takes ? { ok: true } : { ok: false, message: 'Placeholder refusal' });
          },
          atQuit: () => {
            did.push(`install, ${kept() ? 'kept' : 'not kept'}`);
            return { ok: true };
          },
        },
      });
      const note = join(t.dir, 'pending.json');
      const kept = () => existsSync(note) && statSync(note).isFile();
      const u = t.make();
      await u.check();
      u.download();
      await until(() => u.view().phase === 'ready');
      // A full disk: the installer never sees it (a Mac would install it all the same).
      mkdirSync(note);
      await u.setInstallOnQuit(true);
      expect(did, 'handed over, though it was never kept').toEqual([]);
      rmSync(note, { recursive: true, force: true });
      // Refused: nothing is left that would install it after a restart.
      takes = false;
      await u.setInstallOnQuit(true);
      expect(u.view()).toMatchObject({ installOnQuit: false, message: 'Placeholder refusal' });
      expect(kept()).toBe(false);
      takes = true;
      await u.setInstallOnQuit(true);
      expect(u.view()).toMatchObject({ installOnQuit: true, message: null });
      expect(did).toEqual(['prepare, kept', 'prepare, kept']);
      if (!mac) {
        // Said again, and refused this time (a certificate that ended meanwhile): the switch goes off with it.
        takes = false;
        await u.setInstallOnQuit(true);
        expect(u.view()).toMatchObject({ installOnQuit: false, message: 'Placeholder refusal' });
        expect(kept()).toBe(false);
        takes = true;
        await u.setInstallOnQuit(true);
      }
      // Not after all: Windows leaves it; a Mac that has it cannot, and says so.
      await u.setInstallOnQuit(false);
      expect(u.view().installOnQuit).toBe(mac);
      expect(kept()).toBe(mac);
      if (mac) expect(u.view().message).toContain('can no longer be stopped');
      else await u.setInstallOnQuit(true);
      u.quit();
      expect(did.at(-1), 'a quit cut off in the middle would lose it').toBe('install, kept');
      expect(kept()).toBe(false);
    }
  });

  it('a second say-so that cannot be saved takes the first with it, as its switch shows (alpha.31)', async () => {
    const body = Buffer.alloc(300_000, 7);
    const r = await releases({ 'Drashti-1.0.1-setup-x64.exe': body }, (base) =>
      manifestFor(base, '1.0.1', 'Drashti-1.0.1-setup-x64.exe', body),
    );
    const t = service(r.base);
    const u = t.make();
    await u.check();
    u.download();
    await until(() => u.view().phase === 'ready');
    await u.setInstallOnQuit(true);
    chmodSync(join(t.dir, 'pending.json'), 0o444);
    await u.setInstallOnQuit(true);
    expect(u.view()).toMatchObject({ installOnQuit: false });
    expect(existsSync(join(t.dir, 'pending.json')), 'the note of before stays').toBe(false);
    u.quit();
    expect(t.installed).toEqual([]);
  });

  it('an update that is installed, its note not to be taken away yet, never keeps Drashti from starting (alpha.31)', () => {
    const t = service('http://127.0.0.1:9');
    const note = join(t.dir, 'pending.json');
    const file = join(t.dir, 'placeholder.exe');
    writeFileSync(file, '');
    writeFileSync(note, JSON.stringify({ version: '1.0.0', file, sha512: '' }));
    // Nothing in it can go (a Mac's way to refuse it; on Windows it goes).
    chmodSync(t.dir, 0o555);
    try {
      expect(t.make().view()).toMatchObject({ phase: 'idle', installOnQuit: false });
    } finally {
      chmodSync(t.dir, 0o755);
    }
  });

  it('carry a stopped download on only into the same version, as the release names never change', async () => {
    const name = 'Drashti-windows-setup.exe';
    const body = Buffer.alloc(300_000, 9);
    const r = await releases({ [name]: body }, (base) => manifestFor(base, '1.0.2', name, body));
    const t = service(r.base);
    // What a download of 1.0.1 stopped part-way left, under the same name.
    writeFileSync(join(t.dir, `${name}.part`), Buffer.alloc(100_000, 1));
    writeFileSync(join(t.dir, `1.0.1-${name}.part`), Buffer.alloc(100_000, 1));
    const u = t.make();
    await u.check();
    u.download();
    await until(() => u.view().phase === 'ready');
    expect((await u.setInstallOnQuit(true)).ok).toBe(true);
    u.quit();
    expect(readFileSync(t.installed[0] ?? '').equals(body)).toBe(true);
  });

  it('say when it is up to date, or when nothing is published', async () => {
    const body = Buffer.alloc(10, 1);
    const r = await releases({}, (base) => manifestFor(base, '1.0.0', 'x.exe', body));
    const view = (await service(r.base).make().check()) as { ok: true; view: UpdateView };
    expect(view.view.phase).toBe('up-to-date');
    const none = await releases({}, () => null);
    const v2 = (await service(none.base).make().check()) as { ok: true; view: UpdateView };
    expect(v2.view).toMatchObject({ phase: 'up-to-date', message: 'No release has been published yet.' });
  });

  it('wait while the stream is on air, and go on afterwards', async () => {
    const body = Buffer.alloc(200_000, 3);
    const r = await releases({ 'Drashti-1.0.2-setup-x64.exe': body }, (base) =>
      manifestFor(base, '1.0.2', 'Drashti-1.0.2-setup-x64.exe', body),
    );
    let onAir = true;
    const t = service(r.base, { onAir: () => onAir });
    const u = t.make();
    await u.check();
    u.download();
    await until(() => u.view().phase === 'waiting');
    expect(u.view().waitingFor).toBe('the stream is on air or recording');
    expect(r.served()).toBe(0);
    onAir = false;
    await until(() => u.view().phase === 'ready');
  }, 15_000);

  it('match a node to Main: one version, older or newer', async () => {
    const body = Buffer.alloc(1000, 5);
    const r = await releases({ 'Drashti-0.9.0-setup-x64.exe': body }, (base) =>
      manifestFor(base, '0.9.0', 'Drashti-0.9.0-setup-x64.exe', body),
    );
    const u = service(r.base).make();
    const r2 = (await u.check('0.9.0')) as { ok: true; view: UpdateView };
    expect(r2.view).toMatchObject({ phase: 'available', offer: { version: '0.9.0' } });
  });
});

describe('a pending update, after a restart (Session 30)', () => {
  /** What an earlier run's say-so left: pending.json and the file it names. */
  const pend = (
    dir: string,
    version: string,
    body: Buffer,
    options: { file?: string; sha512?: string; matchMain?: boolean } = {},
  ) => {
    const file = options.file ?? join(dir, `${version}-Drashti-setup-x64.exe`);
    writeFileSync(file, body);
    writeFileSync(
      join(dir, 'pending.json'),
      JSON.stringify({
        version,
        file,
        sha512: options.sha512 ?? sha(body),
        ...(options.matchMain ? { matchMain: true } : {}),
      }),
    );
    return file;
  };
  const body = Buffer.alloc(50_000, 4);

  it('on Main, an older one is not installed, and is deleted; an equal one too', async () => {
    for (const version of ['0.9.0', '1.0.0']) {
      const t = service('http://127.0.0.1:9', { current: '1.0.0' });
      pend(t.dir, version, body);
      const u = t.make();
      await new Promise((r) => setTimeout(r, 200));
      expect(u.view().installOnQuit).toBe(false);
      u.quit();
      expect(t.installed).toEqual([]);
      expect(existsSync(join(t.dir, 'pending.json'))).toBe(false);
    }
  });

  it('a start clears the downloads of this version and older ones, never the one that waits or a file of another name (alpha.31)', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0-alpha.31', node: true });
    const put = (name: string) => {
      writeFileSync(join(t.dir, name), body);
    };
    const go = [
      '1.0.0-alpha.9-Drashti-windows-setup.exe',
      '1.0.0-alpha.30-Drashti-windows-setup.exe.part',
      '1.0.0-alpha.31-Drashti-windows-setup.exe',
    ];
    const stay = [
      '1.0.0-alpha.32-Drashti-windows-setup.exe.part',
      '1.0.0-Drashti-windows-setup.exe',
      'Placeholder notes.txt',
      'Drashti-windows-setup.exe',
    ];
    for (const name of [...go, ...stay]) put(name);
    // A node that goes back to its Main's version.
    const waits = '1.0.0-alpha.29-Drashti-windows-setup.exe';
    pend(t.dir, '1.0.0-alpha.29', body, { file: join(t.dir, waits), matchMain: true });
    const u = t.make();
    expect(readdirSync(t.dir).sort()).toEqual([...stay, waits, 'pending.json'].sort());
    await until(() => u.view().installOnQuit);
    // Installed: gone at the next start, with its note.
    const next = service('http://127.0.0.1:9', { current: '1.0.1' });
    pend(next.dir, '1.0.1', body, { file: join(next.dir, '1.0.1-Drashti-windows-setup.exe') });
    next.make();
    next.make();
    expect(readdirSync(next.dir)).toEqual([]);
  });

  it('a newer one that is as it was installs at quit', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    const file = pend(t.dir, '1.0.1', body);
    const u = t.make();
    await until(() => u.view().installOnQuit);
    u.quit();
    expect(t.installed).toEqual([file]);
  });

  it('a drive filled since the say-so: the quit runs nothing, the next start says why, the next quit installs (alpha.31)', async () => {
    const ran: string[] = [];
    // One drive: the packed file and two whole copies, each taken as three times its size.
    const needs = body.length * 7;
    let free = needs;
    const unsigned = { valid: false, subject: null, status: 'NotSigned' };
    const installer = windowsInstaller({
      self: 'C:\\Placeholder\\Drashti.exe',
      signatures: { read: () => Promise.resolve(unsigned), readSync: () => unsigned },
      run: (file) => ran.push(file),
      temp: 'C:\\Placeholder\\Temp',
      freeBytes: () => free,
    });
    const t = service('http://127.0.0.1:9', { current: '1.0.0', installer });
    const file = pend(t.dir, '1.0.1', body);
    const u = t.make();
    await until(() => u.view().phase === 'ready');
    expect((await u.setInstallOnQuit(true)).ok).toBe(true);
    expect(u.view()).toMatchObject({ installOnQuit: true, message: null });
    // A sabha's recording.
    free = needs - 1;
    u.quit();
    expect(ran).toEqual([]);
    const next = t.make();
    await until(() => next.view().phase === 'ready');
    expect(next.view()).toMatchObject({
      installOnQuit: true,
      message: expect.stringMatching(
        /^Drive C had .+ free when Drashti quit, and this update needs .+ to install\. Free up some space/u,
      ) as string,
    });
    free = needs;
    next.quit();
    expect(ran).toEqual([file]);
    expect(existsSync(join(t.dir, 'pending.json'))).toBe(false);
  });

  it('no room at the quit is said at the next start only, not at every start after it (alpha.31)', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    const file = pend(t.dir, '1.0.1', body);
    const note = join(t.dir, 'pending.json');
    writeFileSync(
      note,
      JSON.stringify({ version: '1.0.1', file, sha512: sha(body), why: 'Placeholder: no room' }),
    );
    const said = t.make();
    await until(() => said.view().phase === 'ready');
    expect(said.view()).toMatchObject({ installOnQuit: true, message: 'Placeholder: no room' });
    // Drashti stopped with no quit, and there is room by now.
    const next = t.make();
    await until(() => next.view().phase === 'ready');
    expect(next.view()).toMatchObject({ installOnQuit: true, message: null });
    next.quit();
    expect(t.installed).toEqual([file]);
  });

  it('turned off while Windows holds its note: said, and the switch stays on, as the update still installs (alpha.31)', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    pend(t.dir, '1.0.1', body);
    const note = join(t.dir, 'pending.json');
    const u = t.make();
    await until(() => u.view().installOnQuit);
    const real = vi.mocked(unlinkSync).getMockImplementation();
    vi.mocked(unlinkSync).mockImplementation(() => {
      throw Object.assign(new Error('EPERM: placeholder'), { code: 'EPERM' });
    });
    try {
      expect(await u.setInstallOnQuit(false)).toMatchObject({
        ok: true,
        view: { installOnQuit: true, message: expect.stringContaining('could not be turned off') as string },
      });
      expect(existsSync(note)).toBe(true);
    } finally {
      if (real) vi.mocked(unlinkSync).mockImplementation(real);
    }
    // Let go: off, and the words go with it.
    expect(await u.setInstallOnQuit(false)).toMatchObject({
      ok: true,
      view: { installOnQuit: false, message: null },
    });
    expect(existsSync(note)).toBe(false);
    u.quit();
    expect(t.installed).toEqual([]);
  });

  it('a signed Mac that stopped as it took the update is given it again, or the switch is off (alpha.31)', async () => {
    for (const takes of [true, false]) {
      const given: string[] = [];
      const t = service('http://127.0.0.1:9', {
        current: '1.0.0',
        mac: true,
        installer: {
          mode: 'at-quit',
          prepare: (file) => {
            given.push(file);
            return Promise.resolve(takes ? { ok: true } : { ok: false, message: 'Placeholder refusal' });
          },
          atQuit: () => ({ ok: true }),
        },
      });
      const file = pend(t.dir, '1.0.1', body);
      const u = t.make();
      await until(() => u.view().phase === 'ready');
      expect(given, 'the Mac has nothing to install at the quit').toEqual([file]);
      expect(u.view()).toMatchObject({
        installOnQuit: takes,
        message: takes ? null : 'Placeholder refusal',
      });
      expect(existsSync(join(t.dir, 'pending.json'))).toBe(takes);
      // Refused: a quit brings no say-so back.
      u.quit();
      expect(existsSync(join(t.dir, 'pending.json'))).toBe(false);
    }
  });

  it('a Mac that stops each time it is given the update is given it once, not at every start (alpha.31)', async () => {
    let given = 0;
    let ready: Installer['prepare'] = () => Promise.resolve({ ok: true });
    const t = service('http://127.0.0.1:9', {
      current: '1.0.0',
      mac: true,
      installer: {
        mode: 'at-quit',
        prepare: (file, version) => {
          given += 1;
          return ready(file, version);
        },
        atQuit: () => ({ ok: true }),
      },
    });
    pend(t.dir, '1.0.1', body);
    // No stop: a quit while the Mac is still given it, or one that starts Drashti again at once.
    ready = () => new Promise(() => undefined);
    const quick = t.make();
    await until(() => given === 1);
    quick.quit();
    ready = () => Promise.resolve({ ok: true });
    const held = t.make();
    await until(() => held.view().installOnQuit);
    held.holdForNextQuit();
    held.quit();
    // It stops, with no quit.
    const stopped = t.make();
    await until(() => stopped.view().installOnQuit);
    expect(given).toBe(3);
    const next = t.make();
    await until(() => next.view().phase === 'ready');
    expect(given, 'it was given again after it had stopped').toBe(3);
    expect(next.view().installOnQuit).toBe(false);
    expect(next.view().message).toContain('not given again by itself');
    expect(existsSync(join(t.dir, 'pending.json'))).toBe(false);
    // And as it says: turned on again, it is given once more.
    await next.setInstallOnQuit(true);
    expect(next.view()).toMatchObject({ installOnQuit: true, message: null });
    expect(given).toBe(4);
  });

  it('turned off after a restart and on again, it still installs, and its bytes are checked again (alpha.31)', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    const file = pend(t.dir, '1.0.1', body);
    const u = t.make();
    await until(() => u.view().installOnQuit);
    await u.setInstallOnQuit(false);
    await u.setInstallOnQuit(true);
    expect(u.view()).toMatchObject({ installOnQuit: true, message: null });
    await u.setInstallOnQuit(false);
    writeFileSync(file, Buffer.alloc(body.length, 9));
    await u.setInstallOnQuit(true);
    expect(u.view().installOnQuit).toBe(false);
  });

  it('while the one kept is got ready, no other is looked for (alpha.31)', async () => {
    let takeIt: () => void = () => undefined;
    const t = service('http://127.0.0.1:9', {
      current: '1.0.0',
      mac: true,
      installer: {
        mode: 'at-quit',
        prepare: () =>
          new Promise((resolve) => {
            takeIt = () => {
              resolve({ ok: true });
            };
          }),
        atQuit: () => ({ ok: true }),
      },
    });
    pend(t.dir, '1.0.1', body);
    const u = t.make();
    expect(await u.check()).toMatchObject({ ok: false });
    expect(u.view().phase).toBe('checking');
    await until(() => {
      takeIt();
      return u.view().phase === 'ready';
    });
    expect(u.view().offer?.version).toBe('1.0.1');
  });

  it('one old download that will not go leaves none of the others behind (alpha.31)', () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0-alpha.31' });
    for (const n of ['28', '29', '30'])
      writeFileSync(join(t.dir, `1.0.0-alpha.${n}-Drashti-setup.exe`), body);
    // Windows holds a program that still runs.
    vi.mocked(rmSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
    });
    t.make();
    expect(readdirSync(t.dir)).toHaveLength(1);
    expect(t.logs.join('\n')).toContain('could not be removed');
    t.make();
    expect(readdirSync(t.dir)).toEqual([]);
  });

  it('a file changed after the say-so is refused: at a restart, and at quit', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    const file = pend(t.dir, '1.0.1', body);
    writeFileSync(file, Buffer.alloc(50_000, 5));
    const u = t.make();
    // The check runs in the background: wait for its refusal (the note gone), not a fixed 300 ms, which a busy
    // computer can miss (alpha.30's macOS CI run 50724376669).
    await until(() => !existsSync(join(t.dir, 'pending.json')));
    u.quit();
    expect(t.installed).toEqual([]);
    expect(existsSync(join(t.dir, 'pending.json'))).toBe(false);
    // Checked, then changed before quitting.
    const t2 = service('http://127.0.0.1:9', { current: '1.0.0' });
    const file2 = pend(t2.dir, '1.0.1', body);
    const u2 = t2.make();
    await until(() => u2.view().installOnQuit);
    writeFileSync(file2, Buffer.alloc(60_000, 6));
    u2.quit();
    expect(t2.installed).toEqual([]);
  });

  it('a pending file outside Updates/, or with no checksum, is refused', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    const elsewhere = join(mkdtempSync(join(tmpdir(), 'drashti-elsewhere-')), 'Drashti-setup.exe');
    pend(t.dir, '1.0.1', body, { file: elsewhere });
    const u = t.make();
    await new Promise((r) => setTimeout(r, 200));
    u.quit();
    expect(t.installed).toEqual([]);
    const t2 = service('http://127.0.0.1:9', { current: '1.0.0' });
    pend(t2.dir, '1.0.1', body, { sha512: '' });
    const u2 = t2.make();
    await new Promise((r) => setTimeout(r, 200));
    u2.quit();
    expect(t2.installed).toEqual([]);
  });

  it('on a node, an older one installs only when it was matching Main', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0', node: true });
    const file = pend(t.dir, '0.9.0', body, { matchMain: true });
    const u = t.make();
    await until(() => u.view().installOnQuit);
    u.quit();
    expect(t.installed).toEqual([file]);
    const t2 = service('http://127.0.0.1:9', { current: '1.0.0', node: true });
    pend(t2.dir, '0.9.0', body);
    const u2 = t2.make();
    await new Promise((r) => setTimeout(r, 200));
    u2.quit();
    expect(t2.installed).toEqual([]);
  });

  it('a node matching Main says so in pending.json, and installs the older version at quit', async () => {
    const old = Buffer.alloc(1000, 5);
    const r = await releases({ 'Drashti-0.9.0-setup-x64.exe': old }, (base) =>
      manifestFor(base, '0.9.0', 'Drashti-0.9.0-setup-x64.exe', old),
    );
    const t = service(r.base, { node: true });
    const u = t.make();
    await u.check('0.9.0');
    u.download();
    await until(() => u.view().phase === 'ready');
    expect((await u.setInstallOnQuit(true)).ok).toBe(true);
    expect(JSON.parse(readFileSync(join(t.dir, 'pending.json'), 'utf8'))).toMatchObject({
      version: '0.9.0',
      matchMain: true,
    });
    const again = t.make();
    await until(() => again.view().installOnQuit);
    again.quit();
    expect(t.installed).toHaveLength(1);
  });
});

/*
 * The release's checksum goes with the file to the installer at quit (D5, sec27c §5): the one checked when an admin
 * said so, or pending.json's after a restart. The installer hashes the file once more, last, just before it runs:
 * at quit Drashti looks only at the file's size, time and identity, which bytes changed in place can keep.
 */
describe('the installer at quit is given the release’s checksum, and runs no changed bytes (D5)', () => {
  /** What an earlier run's say-so left: pending.json and the file it names, its time a whole second. */
  const pend = (dir: string, body: Buffer): string => {
    const file = join(dir, '1.0.1-Drashti-setup-x64.exe');
    writeFileSync(file, body);
    utimesSync(file, 1_700_000_000, 1_700_000_000);
    writeFileSync(join(dir, 'pending.json'), JSON.stringify({ version: '1.0.1', file, sha512: sha(body) }));
    return file;
  };

  it('pending.json’s, after a restart', async () => {
    const t = service('http://127.0.0.1:9', { current: '1.0.0' });
    const body = Buffer.alloc(50_000, 4);
    const file = pend(t.dir, body);
    const u = t.make();
    await until(() => u.view().installOnQuit);
    u.quit();
    expect(t.installed).toEqual([file]);
    expect(t.checksums).toEqual([sha(body)]);
  });

  it('the release’s, when an admin says to install', async () => {
    const body = Buffer.alloc(300_000, 7);
    const r = await releases({ 'Drashti-1.0.1-setup-x64.exe': body }, (base) =>
      manifestFor(base, '1.0.1', 'Drashti-1.0.1-setup-x64.exe', body),
    );
    const t = service(r.base);
    const u = t.make();
    await u.check();
    u.download();
    await until(() => u.view().phase === 'ready');
    expect((await u.setInstallOnQuit(true)).ok).toBe(true);
    u.quit();
    expect(t.installed).toHaveLength(1);
    expect(t.checksums).toEqual([sha(body)]);
  });

  it('Windows runs no file whose bytes changed in place after the say-so, its size and time as they were', async () => {
    const ran: string[] = [];
    const windows = windowsInstaller({ self: null, signatures: {} as never, run: (file) => ran.push(file) });
    const t = service('http://127.0.0.1:9', { current: '1.0.0', installer: windows });
    const body = Buffer.alloc(50_000, 4);
    const file = pend(t.dir, body);
    const u = t.make();
    await until(() => u.view().installOnQuit);
    // The same file (its identity kept), other bytes of the same size, and its time put back.
    const fd = openSync(file, 'r+');
    writeSync(fd, Buffer.alloc(body.length, 5), 0, body.length, 0);
    closeSync(fd);
    utimesSync(file, 1_700_000_000, 1_700_000_000);
    u.quit();
    expect(ran).toEqual([]);
    expect(t.logs).toContain(
      'Updates: not installed: The downloaded file has changed since it was checked: download it again.',
    );
  });
});

describe('the manifest (Session 30)', () => {
  it('over 64 KB is refused, unread (one the schema takes is never that large)', async () => {
    const body = Buffer.alloc(1000, 2);
    const r = await releases({ 'Drashti-1.0.1-setup-x64.exe': body }, (base) => ({
      ...manifestFor(base, '1.0.1', 'Drashti-1.0.1-setup-x64.exe', body),
      // A field the schema would only leave out: the manifest is otherwise as it should be.
      padding: 'x'.repeat(70_000),
    }));
    const t = service(r.base);
    const v = (await t.make().check()) as { ok: true; view: UpdateView };
    expect(v.view).toMatchObject({ phase: 'error', offer: null });
    expect(t.logs.join('\n')).toContain('larger than 64 KB');
  });

  it('over 64 KB as its answer fails, refused with no promise failing uncaught (QA24-CRASH-1)', async () => {
    // The answer's first part is already too big, and the connection drops just after it: the read is given up, and
    // giving it up fails with the drop's error, which is caught (it was left to fail uncaught in the main process).
    const failed: unknown[] = [];
    const uncaught = (reason: unknown) => {
      failed.push(reason);
    };
    process.on('unhandledRejection', uncaught);
    try {
      // Asked for only as it is read (no high-water mark), so the part reaches the read before the drop.
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            controller.enqueue(new Uint8Array(70_000));
            controller.error(new Error('Placeholder: the connection dropped'));
          },
        },
        { highWaterMark: 0 },
      );
      const t = service('https://placeholder.invalid/releases', {
        fetch: () => Promise.resolve(new Response(body, { status: 200 })),
      });
      const v = (await t.make().check()) as { ok: true; view: UpdateView };
      expect(v.view).toMatchObject({ phase: 'error', offer: null });
      expect(t.logs.join('\n')).toContain('larger than 64 KB');
      await new Promise((wait) => setTimeout(wait, 50));
      expect(failed.map(String)).toEqual([]);
    } finally {
      process.off('unhandledRejection', uncaught);
    }
  });

  it('a node asking for one version refuses a manifest of another', async () => {
    const body = Buffer.alloc(1000, 5);
    const r = await releases({ 'Drashti-0.9.1-setup-x64.exe': body }, (base) =>
      manifestFor(base, '0.9.1', 'Drashti-0.9.1-setup-x64.exe', body),
    );
    const t = service(r.base, { node: true });
    const v = (await t.make().check('0.9.0')) as { ok: true; view: UpdateView };
    expect(v.view).toMatchObject({ phase: 'error', offer: null });
  });

  it('packaged, the files must be on GitHub', async () => {
    const body = Buffer.alloc(1000, 5);
    const r = await releases({ 'Drashti-1.0.1-setup-x64.exe': body }, (base) =>
      manifestFor(base, '1.0.1', 'Drashti-1.0.1-setup-x64.exe', body),
    );
    const v = (await service(r.base, { packaged: true }).make().check()) as { ok: true; view: UpdateView };
    expect(v.view).toMatchObject({ phase: 'error', offer: null });
  });
});

describe('downloading', () => {
  it('carries on from where it stopped, and throws away a file that fails its checksum', async () => {
    const body = Buffer.alloc(100_000, 9);
    const r = await releases({ 'a.zip': body, 'bad.zip': Buffer.alloc(100_000, 1) }, () => null);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    let stopAt = 40_000;
    const opts = (name: string) => ({
      url: `${r.base}/files/${name}`,
      dest: join(dir, name),
      size: body.length,
      sha512: sha(body),
      fetch: (url: string, init: { headers: Record<string, string> }) => fetch(url, init),
      rate: new RateGate(100 * 1024 * 1024),
      gate: () => Promise.resolve(),
      cancelled: () => false,
      progress: () => undefined,
    });
    let seen = 0;
    await expect(
      downloadFile({
        ...opts('a.zip'),
        progress: (done) => {
          seen = done;
        },
        cancelled: () => seen >= stopAt,
      }),
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(existsSync(join(dir, 'a.zip.part'))).toBe(true);
    const before = r.served();
    stopAt = Infinity;
    await downloadFile(opts('a.zip'));
    expect(readFileSync(join(dir, 'a.zip')).equals(body)).toBe(true);
    // The second time asked only for the rest.
    expect(r.served() - before).toBeLessThan(body.length);
    await expect(downloadFile(opts('bad.zip'))).rejects.toMatchObject({ code: 'checksum' });
    expect(existsSync(join(dir, 'bad.zip.part'))).toBe(false);
    expect(existsSync(join(dir, 'bad.zip'))).toBe(false);
  });
});

it.each([
  'http://github.com/plain',
  'https://127.0.0.1/private',
  'https://10.0.0.1/private',
  'https://attacker.example/manifest',
  'https://user:pass@github.com/private',
])('U01: refuses update redirect before connecting to %s', async (destination) => {
  let followed = false;
  const manifest = manifestFor(
    'https://github.com/o/r/releases',
    '1.0.1',
    'placeholder.exe',
    Buffer.from('placeholder'),
  );
  const h = service('https://github.com/o/r/releases', {
    packaged: true,
    fetch: (_url, init) => {
      if ((init as RequestInit).redirect !== 'manual') {
        followed = true; // Stand-in for fetch's default automatic following.
        return Promise.resolve(new Response(JSON.stringify(manifest)));
      }
      return Promise.resolve(new Response(null, { status: 302, headers: { Location: destination } }));
    },
  });
  const u = h.make();
  await u.check();
  expect(followed).toBe(false);
  expect(u.view().phase).toBe('error');
});

describe('packaged, an update’s file is one of this repository’s own release downloads (security UPD-2)', () => {
  const body = Buffer.alloc(1000, 4);
  const name = 'Drashti-1.0.1-setup-x64.exe';
  // Built from words at run time: this repository's name comes from UPDATE_BASE.
  const other = ['someone', 'else'].join('-');
  const [, , repo = ''] = new URL(UPDATE_BASE).pathname.split('/');
  /** A packaged Drashti's check, its manifest answered here (never the network), naming its file at `url`. */
  const check = async (url: string) => {
    const manifest = manifestFor(UPDATE_BASE, '1.0.1', name, body);
    manifest.files = manifest.files.map((f) => ({ ...f, url }));
    const t = service(UPDATE_BASE, {
      packaged: true,
      fetch: () =>
        Promise.resolve(
          new Response(JSON.stringify(manifest), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        ),
    });
    return ((await t.make().check()) as { ok: true; view: UpdateView }).view;
  };

  it.each([
    [
      'another owner’s repository of the same name',
      `https://github.com/${other}/${repo}/releases/download/v1.0.1/${name}`,
    ],
    ['the newest release’s download, not this version’s', `${UPDATE_BASE}/latest/download/${name}`],
  ])('is not offered when its file is %s', async (_title, url) => {
    expect(await check(url)).toMatchObject({ phase: 'error', offer: null });
  });

  it('is offered when its file is where the release workflow puts it', async () => {
    expect(await check(`${UPDATE_BASE}/download/v1.0.1/${encodeURIComponent(name)}`)).toMatchObject({
      phase: 'available',
      offer: { version: '1.0.1', size: body.length },
    });
  });
});

describe('a disk that fails while an update downloads (alpha.27 dlerrors; stream sweep CRASH 1)', () => {
  const name = 'Drashti-1.0.1-setup-x64.exe';
  const body = Buffer.alloc(100_000, 6);
  const had = 40_000;

  /**
   * A download carried on from its part onto a disk that fails since (full: ENOSPC): the first write fails a
   * moment later, as a file system's error comes back. `room` is what the stand-in takes before a write waits
   * for room. The rest of the update comes only when the test sends it.
   */
  async function onAFailingDisk(room: number, code = 'ENOSPC') {
    const r = await releases({}, (base) => manifestFor(base, '1.0.1', name, body));
    const feed: { rest?: ReadableStreamDefaultController<Uint8Array> } = {};
    const t = service(r.base, {
      fetch: (url, init) => {
        if (!url.endsWith(`/files/${name}`)) return fetch(url, init);
        const rest = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(body.subarray(had, had + 1000)));
            feed.rest = controller;
          },
        });
        return Promise.resolve(new Response(rest, { status: 206 }));
      },
    });
    const part = join(t.dir, `1.0.1-${name}.part`);
    writeFileSync(part, body.subarray(0, had));
    const disk = new Writable({
      highWaterMark: room,
      write(_chunk, _encoding, done) {
        setImmediate(() => {
          done(Object.assign(new Error('placeholder words: the disk said no'), { code }));
        });
      },
    });
    vi.mocked(createWriteStream).mockReturnValueOnce(disk as unknown as ReturnType<typeof createWriteStream>);
    const u = t.make();
    await u.check();
    expect(u.download()).toMatchObject({ ok: true });
    // The disk has failed, and its file has closed, before the rest of the update comes.
    await vi.waitFor(() => {
      expect(disk.destroyed).toBe(true);
    });
    return { u, part, feed };
  }

  it('stops to a said error, never an uncaught one, when the disk fails while a read waits', async () => {
    // Without the rest of the update (robust27 R27-2): the read waiting for it is let go of at once.
    const { u, part } = await onAFailingDisk(1024 * 1024);
    await vi.waitFor(() => {
      expect(u.view()).toMatchObject({ phase: 'error', progress: null });
    });
    expect(u.view().message).toMatch(/drive is full. Free some space on it/u);
    expect(existsSync(part)).toBe(false);
  });

  it.each([
    ['ENOSPC', /drive is full. Free some space on it/u],
    ['EIO', /could not be saved on this computer’s drive/u],
  ])('stops to a said error when the disk fails (%s) while a write waits for room', async (code, words) => {
    const { u, part } = await onAFailingDisk(1, code);
    await vi.waitFor(() => {
      expect(u.view()).toMatchObject({ phase: 'error', progress: null });
    });
    expect(u.view().message).toMatch(words);
    expect(existsSync(part)).toBe(false);
  });
});
