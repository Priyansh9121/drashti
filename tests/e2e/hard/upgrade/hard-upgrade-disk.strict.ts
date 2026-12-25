import { expect, test } from '@playwright/test';
import { type ChildProcess, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statfsSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fillLibrary, libraryRows, readEverything } from './hard-upgrade-data';
import { differences, hallReady, keep, NEW, OLD, start, troubles } from './hard-upgrade-run';
import { launchApp, operatorPage, outputPage, setUpScreen } from '../../helpers/helpers';
import { goLive } from '../../helpers/shows/placeholder-slides';

/*
 * An update on a computer whose disk is full (alpha.31's hard testing): the data folder on a small disk image of its
 * own, never this Mac's disk. How it is run: hard-upgrade.strict.ts.
 */

/** An error box is no window a test can find: what it says goes into a file instead. */
function boxesInto(file: string): string[] {
  const hook = join(mkdtempSync(join(tmpdir(), 'drashti-boxes-')), 'boxes.cjs');
  writeFileSync(
    hook,
    `const { dialog } = require('electron');
     const said = (title, text) => require('node:fs').appendFileSync(${JSON.stringify(file)}, title + '\\n' + text + '\\n');
     Object.defineProperty(dialog, 'showErrorBox', { get: () => said, set: () => undefined });`,
  );
  return ['-r', hook];
}

/** Started, or null when it had gone before the test could take hold of it (the disk took not one byte more). */
const launched = (userData: string, box: string) =>
  launchApp({}, userData, {}, boxesInto(box)).then(
    (started) => started.app,
    () => null,
  );

test('an update on a full disk: said in plain words, nothing lost, and it opens once there is room', async () => {
  test.skip(process.platform !== 'darwin', 'a disk image is a Mac’s');
  const old = OLD.get('25') ?? OLD.get('24');
  test.skip(!old, 'A31_OLD_APPS names no alpha.24 or alpha.25');
  test.setTimeout(420_000);
  const home = mkdtempSync(join(tmpdir(), 'drashti-a31-disk-'));
  const image = join(home, 'small.dmg');
  const disk = join(home, 'disk');
  mkdirSync(disk);
  execFileSync('hdiutil', [
    'create',
    '-size',
    '200m',
    '-fs',
    'APFS',
    '-volname',
    'x10small',
    '-quiet',
    image,
  ]);
  execFileSync('hdiutil', ['attach', image, '-nobrowse', '-quiet', '-mountpoint', disk]);
  const filler = join(disk, 'filler');
  const free = () => {
    const s = statfsSync(disk);
    return s.bavail * s.bsize;
  };
  /**
   * Fills the small disk but for `room` bytes, kept by a file of their own that goes last: a disk that takes nothing more
   * (it says 5 MB are free then, which only the system may use) does not even cut a file shorter.
   */
  const fill = (room: number) => {
    const kept = join(disk, 'room');
    writeFileSync(kept, Buffer.alloc(room, 7));
    for (const size of [1 << 20, 4096])
      try {
        for (;;) appendFileSync(filler, Buffer.alloc(size, 7));
      } catch {
        // Full.
      }
    rmSync(kept);
    return free();
  };
  const running: ChildProcess[] = [];
  try {
    const userData = join(home, 'data');
    mkdirSync(userData);
    const first = await start(old ?? '', userData);
    running.push(first.app.process());
    const filled = await fillLibrary(first.win);
    const before = await readEverything(first.win);
    await first.app.close();
    // Filled where there is room (an import keeps 2 GB free), then moved to the small disk, by the same name.
    cpSync(userData, join(disk, 'data'), { recursive: true });
    rmSync(userData, { recursive: true });
    symlinkSync(join(disk, 'data'), userData);
    const library = join(userData, 'drashti.sqlite');
    const rows = libraryRows(library);
    const size = statSync(library).size;
    const libraryRowsOf = () =>
      ['presentations', 'slides', 'playlists', 'timers'].map((t) => libraryRows(library).get(t)?.rows);
    for (const room of [0, Math.round(size / 2), size + 100_000]) {
      const left = fill(room);
      const box = join(home, `said-${String(room)}`);
      const app = await launched(userData, box);
      const child = app?.process();
      if (child) running.push(child);
      const ended = () => child?.exitCode !== null || child.signalCode !== null;
      const open = () => app?.windows().some((w) => w.url().includes('index.html')) ?? false;
      await expect
        .poll(() => ended() || open(), {
          timeout: 60_000,
          message: `with ${String(left)} bytes free, Drashti neither opened nor said why`,
        })
        .toBe(true);
      const words = existsSync(box) ? readFileSync(box, 'utf8') : '';
      console.log(
        `${String(left)} bytes free of a ${String(size)} library: ${ended() ? 'it went' : 'it opened'}; it said: ${words.trim() || 'nothing'}`,
      );
      if (!app || ended()) {
        expect(words, 'what it said before it went').toContain('drive is full');
        expect(words).not.toMatch(/SQLITE|ENOSPC/u);
      } else {
        await keep(await operatorPage(app), `disk-${String(room)}`);
        await app.close();
      }
      rmSync(filler, { force: true });
      const now = libraryRows(library);
      for (const table of [
        'presentations',
        'slides',
        'slide_elements',
        'playlists',
        'playlist_items',
        'timers',
        'messages',
      ])
        if (rows.has(table))
          expect(now.get(table)?.rows, `${table} after a start on a full disk`).toEqual(
            rows.get(table)?.rows,
          );
    }
    // Room again: it opens, all of it there.
    const again = await start(NEW, userData);
    running.push(again.app.process());
    const after = await readEverything(again.win);
    await keep(again.win, 'disk-room-again', { other: differences(before, after), log: troubles(userData) });
    expect((after['presentations'] as unknown[]).length).toBe((before['presentations'] as unknown[]).length);
    await setUpScreen(again.win, 'Placeholder big screen');
    const hall = await outputPage(again.app);
    await hallReady(hall);
    // The disk fills while it is open: the show goes on.
    const kept = libraryRowsOf();
    fill(0);
    expect(await goLive(again.win, filled.ids['welcomeId'] ?? '', 0)).toMatchObject({ ok: true });
    await expect(hall.getByTestId('output-root')).toContainText('Placeholder welcome');
    await keep(hall, 'disk-full-hall');
    await keep(again.win, 'disk-full-operator', troubles(userData));
    await again.app.close();
    // Started again with no room, and nothing to upgrade: the same words, and the library as it was.
    const box = join(home, 'said-again');
    const last = (await launched(userData, box))?.process();
    if (last) running.push(last);
    await expect.poll(() => last?.exitCode, { timeout: 60_000 }).not.toBeNull();
    expect(readFileSync(box, 'utf8'), 'what it said before it went').toContain('drive is full');
    rmSync(filler, { force: true });
    expect(libraryRowsOf()).toEqual(kept);
  } finally {
    // Gone first, whatever happened: its mapped files taken away with the disk would crash it, a fault of the test's own.
    for (const child of running) child.kill('SIGKILL');
    execFileSync('hdiutil', ['detach', disk, '-force', '-quiet']);
    rmSync(home, { recursive: true, force: true });
  }
});
