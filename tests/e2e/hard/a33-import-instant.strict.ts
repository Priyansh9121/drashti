import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  copyFileSync,
  existsSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  dropFiles,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
} from '../helpers/helpers';
import { type Clip, makeClip, OUT, shown } from '../helpers/seeing/hall-looks';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * A file given to Drashti has its row at once and plays at once, whatever its size, while Drashti copies it (alpha.33,
 * the owner: "importing takes a long time. why? how can we do it in an instant? doesnt matter the size?"). At their
 * worst: a film of 5 GB dropped and put up; its drive pulled out while it is up and not copied; a quit in the middle;
 * 200 files; the same film twice; one that has to be converted. Placeholder clips only.
 */
const GB = 1024 ** 3;
const ROW_MS = 100;
const ROWS_MS = 250;
const HELD_MS = 50;
const LIST = 'Placeholder list';
const ENV = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_FAKE_DEVICES: '1',
  DRASHTI_TEST_NO_TEST_SLIDES: '1',
};

const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-instant-'));
const drives: string[] = [];
test.afterAll(() => {
  for (const at of drives) spawnSync('/usr/bin/hdiutil', ['detach', at, '-force', '-quiet']);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A film that plays `seconds`, made `bytes` longer by an empty box at its end (no room taken where the disk can). */
function film(path: string, seconds: number, bytes: number, clip: Clip = 'h264'): string {
  const file = makeClip(path, clip, seconds);
  if (bytes === 0) return file;
  const { size } = statSync(file);
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1, 0);
  header.write('free', 4, 'latin1');
  header.writeBigUInt64BE(BigInt(bytes), 8);
  const fd = openSync(file, 'r+');
  writeSync(fd, header, 0, header.length, size);
  ftruncateSync(fd, size + bytes);
  closeSync(fd);
  return file;
}

const start = async (made: Awaited<ReturnType<typeof launchApp>>) => {
  const win = await operatorPage(made.app);
  await operatorReady(win);
  return { ...made, win };
};
const list = (win: Page) =>
  win.evaluate(async (name) => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const made = await playlists.create(name, null, false);
    if (!made.ok) throw new Error(made.message);
    return made.ids[0] ?? '';
  }, LIST);
const hallUp = async (app: ElectronApplication, win: Page) => {
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  return hall;
};
const media = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
const notes = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.library.comingNotes());
const itemsOf = (win: Page, id: string) =>
  win.evaluate(async (id) => (globalThis as PageGlobals).drashti.playlists.items(id), id);

interface Seen {
  at: number;
  rows: number;
}
/** Every frame of the window from now on: how many rows the open playlist has. */
const watchRows = (win: Page) =>
  win.evaluate(() => {
    const seen: { at: number; rows: number }[] = [];
    const g = globalThis as unknown as { a33rows: typeof seen; a33drop: number };
    g.a33rows = seen;
    g.a33drop = 0;
    addEventListener('drop', () => (g.a33drop ||= performance.now()), { capture: true });
    const look = () => {
      const rows = document.querySelectorAll(
        '[data-testid="open-playlist"] [data-testid="playlist-item"]',
      ).length;
      if (g.a33drop > 0 && seen.at(-1)?.rows !== rows)
        seen.push({ at: Math.round(performance.now() - g.a33drop), rows });
      requestAnimationFrame(look);
    };
    look();
  });
const rowsSeen = (win: Page): Promise<Seen[]> =>
  win.evaluate(() => (globalThis as unknown as { a33rows: { at: number; rows: number }[] }).a33rows);

/** The hall's video, looked at every frame: how long it stood still, whether it was ever another element or none. */
const watchHall = (hall: Page) =>
  hall.evaluate(() => {
    const g = globalThis as unknown as {
      a33hall: { still: number; gone: number; first: HTMLVideoElement | null; other: number };
    };
    g.a33hall = { still: 0, gone: 0, first: document.querySelector('video'), other: 0 };
    let [time, at] = [g.a33hall.first?.currentTime ?? 0, performance.now()];
    const look = () => {
      const v = document.querySelector('video');
      if (!v) g.a33hall.gone++;
      else if (v !== g.a33hall.first) g.a33hall.other++;
      const now = performance.now();
      if (v && v.currentTime !== time) [time, at] = [v.currentTime, now];
      else g.a33hall.still = Math.max(g.a33hall.still, Math.round(now - at));
      requestAnimationFrame(look);
    };
    look();
  });
const hallSeen = (hall: Page) =>
  hall.evaluate(() => {
    const { still, gone, other } = (
      globalThis as unknown as { a33hall: { still: number; gone: number; other: number } }
    ).a33hall;
    return { still, gone, other };
  });

type Held = typeof globalThis & { a33held?: { longest: number; over: boolean } };
/** The longest Main went without a turn, from now on (its timer begun on its own turn). */
const watchMain = (app: ElectronApplication) =>
  app.evaluate(() => {
    const seen: NonNullable<Held['a33held']> = { longest: 0, over: false };
    (globalThis as Held).a33held = seen;
    setImmediate(() => {
      let last = performance.now();
      const timer = setInterval(() => {
        const at = performance.now();
        seen.longest = Math.max(seen.longest, Math.round(at - last - 5));
        last = at;
        if (seen.over) clearInterval(timer);
      }, 5);
    });
  });
const heldMain = (app: ElectronApplication) =>
  app.evaluate(() => {
    const seen = (globalThis as Held).a33held;
    if (!seen) return Infinity;
    seen.over = true;
    return seen.longest;
  });

/** A small drive of its own, of a kind that makes no clones, and the way to pull it out and put it back. */
function drive(name: string, size: string) {
  const [image, mount] = [join(dir, `${name}.sparseimage`), join(dir, name)];
  mkdirSync(mount);
  drives.push(mount);
  const hdiutil = (...args: string[]) => {
    const made = spawnSync('/usr/bin/hdiutil', args);
    if (made.status !== 0) throw new Error(made.stderr.toString());
  };
  hdiutil('create', '-type', 'SPARSE', '-size', size, '-fs', 'HFS+', '-volname', name, '-quiet', image);
  const put = () => {
    hdiutil('attach', image, '-nobrowse', '-quiet', '-mountpoint', mount);
  };
  put();
  return {
    mount,
    pull: () => {
      hdiutil('detach', mount, '-force', '-quiet');
    },
    put: () => {
      mkdirSync(mount, { recursive: true });
      put();
    },
  };
}

test('a film of 5 GB dropped on a playlist has its row at once, plays at once, and goes over to the copy unseen', async () => {
  test.setTimeout(5 * 60_000);
  const given = film(join(dir, 'Placeholder film.mp4'), 240, 5 * GB);
  const { app, win, userData } = await start(await launchApp(ENV));
  try {
    const hall = await hallUp(app, win);
    const id = await list(win);
    await win.getByTestId('playlist-node').filter({ hasText: LIST }).click();
    await letTimePass(win, 5000, 'the start is over');
    await watchRows(win);
    await watchMain(app);
    await dropFiles(win, win.getByTestId('open-playlist'), [given], { overlay: false });
    await expect.poll(() => rowsSeen(win).then((s) => s.at(-1)?.rows)).toBe(1);
    const row = (await rowsSeen(win)).find((s) => s.rows === 1)?.at ?? Infinity;
    const [item] = await itemsOf(win, id);
    const mediaId = item?.kind === 'media' ? item.mediaId : '';
    const asGiven = await heldMain(app);
    const pressed = Date.now();
    await win.evaluate(
      ([playlistId, itemId]) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
      [id, item?.id ?? ''] as const,
    );
    await expect.poll(() => shown(hall, OUT), { intervals: [20] }).toBe('VIDEO');
    const up = Date.now() - pressed;
    const coming = (await notes(win)).map((n) => n.id);
    expect(coming, 'it is up while it is still being copied').toContain(mediaId);
    // Its picture for the rows is drawn from where it lies too, by a page that may read it (CORS).
    const redOf = () =>
      win.evaluate(async (id) => {
        const picture = new Image();
        picture.crossOrigin = 'anonymous';
        picture.src = `drashti-media://still/${id}?${String(performance.now())}`;
        const made = await picture.decode().then(
          () => true,
          () => false,
        );
        const pen = document.createElement('canvas').getContext('2d');
        if (!made || !pen) return 0;
        pen.drawImage(picture, 0, 0, 8, 8);
        return pen.getImageData(4, 4, 1, 1).data[0] ?? 0;
      }, mediaId);
    const asked = Date.now();
    await expect.poll(redOf, { intervals: [50] }).toBeGreaterThan(150);
    const still = Date.now() - asked;
    expect(
      (await notes(win)).map((n) => n.id),
      'made before it was copied',
    ).toContain(mediaId);
    // From here on only the import is at work: the press of Go is measured elsewhere (press-output-latency.spec.ts).
    await watchMain(app);
    await watchHall(hall);
    await expect.poll(() => notes(win).then((n) => n.length), { timeout: 120_000 }).toBe(0);
    await letTimePass(hall, 6000, 'it plays on from the copy');
    // Read anew from the copy: a place it has not come to yet.
    const seen = await hallSeen(hall);
    const held = Math.max(asGiven, await heldMain(app));
    console.log(JSON.stringify({ row, up, still, hall: seen, asGiven, held }));
    expect(await media(win)).toMatchObject([{ id: mediaId, missing: false }]);
    expect(seen).toMatchObject({ gone: 0, other: 0 });
    expect(seen.still).toBeLessThan(400);
    expect(row).toBeLessThanOrEqual(ROW_MS);
    expect(held).toBeLessThanOrEqual(HELD_MS);
    const at = join(userData, 'Media', '.coming');
    await expect.poll(() => (existsSync(at) ? readdirSync(at) : [])).toEqual([]);
  } finally {
    await app.close();
  }
});

test('its drive pulled out while it is up and not copied: the hall keeps its picture, it is said, and it goes on', async () => {
  test.skip(process.platform !== 'darwin', 'a small drive is made as a Mac makes one');
  test.setTimeout(6 * 60_000);
  const stick = drive('Placeholder stick', '3g');
  // As a camera makes it, so that no screen can have read all of it ahead.
  const from = film(join(dir, 'Placeholder reel.mp4'), 60, 2 * GB, 'owner');
  const given = join(stick.mount, 'Placeholder reel.mp4');
  copyFileSync(from, given);
  const { app, win } = await start(await launchApp(ENV));
  try {
    const hall = await hallUp(app, win);
    const id = await list(win);
    await win.getByTestId('playlist-node').filter({ hasText: LIST }).click();
    await dropFiles(win, win.getByTestId('open-playlist'), [given], { overlay: false });
    await expect.poll(() => itemsOf(win, id).then((i) => i.length)).toBe(1);
    const [item] = await itemsOf(win, id);
    await win.evaluate(
      ([playlistId, itemId]) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
      [id, item?.id ?? ''] as const,
    );
    await expect.poll(() => shown(hall, OUT), { intervals: [20] }).toBe('VIDEO');
    expect(await notes(win), 'not copied yet').toHaveLength(1);
    stick.pull();
    await expect.poll(() => notes(win).then((n) => n[0]?.note ?? ''), { timeout: 60_000 }).toContain('gone');
    await letTimePass(hall, 15_000, 'what the hall had read ahead is over');
    const held = await shown(hall, OUT);
    const up = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.background?.kind,
    );
    console.log(JSON.stringify({ held, up }));
    expect(up, 'nothing was taken off').toBe('media');
    expect(held, 'its last picture').toBe('VIDEO');
    await expect(win.getByText('went away before Drashti had copied it').first()).toBeVisible();
    const stood = await hall.evaluate(() => document.querySelector('video')?.currentTime ?? 0);
    stick.put();
    await expect
      .poll(() => hall.evaluate(() => [...document.querySelectorAll('video')].at(-1)?.currentTime ?? 0), {
        timeout: 30_000,
      })
      .toBeGreaterThan(stood + 1);
    await expect.poll(() => notes(win).then((n) => n.length), { timeout: 180_000, intervals: [500] }).toBe(0);
    expect(await media(win)).toMatchObject([{ name: 'Placeholder reel.mp4', missing: false }]);
    expect(await itemsOf(win, id)).toHaveLength(1);
  } finally {
    await app.close();
  }
});

test('a quit in the middle loses nothing: the row is there at the next start, plays, and comes in', async () => {
  test.setTimeout(5 * 60_000);
  const given = film(join(dir, 'Placeholder long.mp4'), 20, 5 * GB);
  const first = await start(await launchApp(ENV));
  const id = await list(first.win);
  await first.win.getByTestId('playlist-node').filter({ hasText: LIST }).click();
  await dropFiles(first.win, first.win.getByTestId('open-playlist'), [given], { overlay: false });
  await expect.poll(() => itemsOf(first.win, id).then((i) => i.length)).toBe(1);
  expect(await notes(first.win)).toHaveLength(1);
  await first.app.close();
  const { app, win } = await start(await relaunchApp(first.userData, ENV));
  try {
    expect(await itemsOf(win, id)).toMatchObject([{ kind: 'media', missing: false }]);
    await expect.poll(() => notes(win).then((n) => n.length), { timeout: 120_000 }).toBe(0);
    expect(await media(win)).toMatchObject([{ name: 'Placeholder long.mp4', missing: false }]);
  } finally {
    await app.close();
  }
});

test('200 files, the same film twice and one to convert: rows at once, in their order, each once, Main never held', async () => {
  test.setTimeout(6 * 60_000);
  const at = join(dir, 'many');
  mkdirSync(at);
  const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30,noise=alls=24:allf=t'],
    ...['-frames:v', '197', '-q:v', '5', join(at, 'Placeholder photo %03d.jpg')],
  ]);
  if (made.status !== 0) throw new Error(made.stderr.toString());
  const film1 = film(join(at, 'Placeholder a film.mp4'), 3, 0);
  const twin = join(at, 'Placeholder a film again.mp4');
  copyFileSync(film1, twin);
  const old = join(at, 'Placeholder an old film.avi');
  spawnSync(testFfmpeg() ?? 'ffmpeg', [
    '-y',
    '-v',
    'error',
    '-i',
    film1,
    '-c:v',
    'mpeg4',
    '-c:a',
    'mp3',
    old,
  ]);
  const given = [
    film1,
    twin,
    old,
    ...readdirSync(at)
      .filter((n) => n.endsWith('.jpg'))
      .sort()
      .map((n) => join(at, n)),
  ];
  expect(given).toHaveLength(200);
  const { app, win } = await start(await launchApp(ENV));
  try {
    const id = await list(win);
    await win.getByTestId('playlist-node').filter({ hasText: LIST }).click();
    await letTimePass(win, 5000, 'the start is over');
    await watchMain(app);
    await watchRows(win);
    await dropFiles(win, win.getByTestId('open-playlist'), given, { overlay: false });
    await expect.poll(() => itemsOf(win, id).then((i) => i.length), { intervals: [20] }).toBe(200);
    await expect.poll(() => notes(win).then((n) => n.length), { timeout: 180_000 }).toBe(0);
    const held = await heldMain(app);
    const all = await media(win);
    const seen = await rowsSeen(win);
    console.log(JSON.stringify({ seen, held, media: all.length }));
    expect(seen.find((s) => s.rows > 0)?.at ?? Infinity, 'the first rows').toBeLessThanOrEqual(ROWS_MS);
    expect(seen.find((s) => s.rows === 200)?.at ?? Infinity, 'all of them').toBeLessThanOrEqual(1000);
    // The twin went over to the first; the old film's copy is made by itself.
    expect(all.filter((m) => m.name.startsWith('Placeholder a film'))).toHaveLength(1);
    expect(all.filter((m) => m.missing)).toEqual([]);
    const rows = await itemsOf(win, id);
    expect(rows).toHaveLength(200);
    expect(rows.slice(3).map((r) => r.label)).toEqual(given.slice(3).map((p) => p.split('/').at(-1)));
    expect(held).toBeLessThanOrEqual(HELD_MS);
  } finally {
    await app.close();
  }
});
