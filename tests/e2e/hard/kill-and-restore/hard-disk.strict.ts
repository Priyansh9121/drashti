import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NEW_LOWER_THIRD } from '../../../../src/shared/lower-thirds/lower-thirds';
import {
  killApp,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  relaunchApp,
  savedLive,
  setUpScreen,
} from '../../helpers/helpers';
import { instanceLines } from '../../helpers/log-lines';
import { setUpPlaceholderShow } from '../../helpers/shows/placeholder-show';
import { makeTestPhoto } from '../../helpers/shows/test-photo';
import { alive } from '../../helpers/processes';

/*
 * alpha.31, sudden death: the disk with Drashti's data folder is full, may no longer be written, is pulled out, or its
 * library is held by another program, in the middle of a sabha. The folder is on a small disk image of its own, never
 * on this Mac's disk. The show must go on at once each time; whatever is saved meanwhile is either there after the next
 * start or refused in plain words; Drashti quits; and with the disk put right it opens again with everything.
 *   A31_DISK=full,held     those alone
 */
test.skip(process.platform !== 'darwin', 'its disk images are a Mac’s');
const ONLY = process.env['A31_DISK']?.split(',');
const QUIT_MS = 20_000;
/** How long the next slide may take to go up: a hand on the key feels a tenth of a second. */
const SLIDE_MS = 250;

/** The notice of another drive is left out of the window tests unless one asks (helpers.ts). */
const ASKED = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_LIBRARY_DRIVE: '' };
const ANOTHER_DRIVE = 'Drashti’s library is on another drive (“Placeholder';

const run = (command: string, args: string[]) => {
  const done = spawnSync(command, args, { encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`${command} ${args.join(' ')}: ${done.stderr}`);
  return done.stdout;
};

interface Disk {
  /** Drashti's data folder on it. */
  dir: string;
  attach(): void;
  detach(): void;
  remove(): void;
}
/** `asADrive`: where a Mac puts every drive that is plugged in; else in the test's own folder. */
function disk(asADrive: boolean): Disk {
  const at = mkdtempSync(join(tmpdir(), 'drashti-disk-'));
  const image = join(at, 'small.sparseimage');
  const name = `Placeholder ${String(process.pid)}`;
  const mount = asADrive ? join('/Volumes', name) : join(at, 'mount');
  if (!asADrive) mkdirSync(mount);
  // Drashti imports only with 2 GB left beside the show: 3 GB to those who ask, some 15 MB of this Mac's own.
  run('/usr/bin/hdiutil', [
    'create',
    '-type',
    'SPARSE',
    '-size',
    '3g',
    '-fs',
    'APFS',
    '-volname',
    name,
    '-quiet',
    image,
  ]);
  const attach = () => {
    run('/usr/bin/hdiutil', [
      'attach',
      image,
      '-nobrowse',
      '-quiet',
      ...(asADrive ? [] : ['-mountpoint', mount]),
    ]);
  };
  const detach = () => {
    spawnSync('/usr/bin/hdiutil', ['detach', mount, '-force', '-quiet']);
  };
  attach();
  mkdirSync(join(mount, 'data'));
  return {
    dir: join(mount, 'data'),
    attach,
    detach,
    remove: () => {
      detach();
      rmSync(at, { recursive: true, force: true });
    },
  };
}

/** Keeps room for a file without writing it (F_PREALLOCATE), so this Mac's own disk is not filled with it. */
const KEEP_ROOM = `import fcntl, os, struct, sys
fd = os.open(sys.argv[1], os.O_CREAT | os.O_WRONLY, 0o600)
size = 2 << 30
while size >= 4096:
    try:
        fcntl.fcntl(fd, 42, struct.pack('Iiqqq', 4, 3, 0, size, 0))
    except OSError:
        size //= 2
`;
/** Fill the disk to its last byte; what gives the room back. */
function fill(dir: string): () => void {
  const file = join(dir, '..', 'filler');
  const kept = `${file}-kept`;
  // Open before the room goes: a full disk makes no new file.
  const fd = openSync(file, 'w');
  run('/usr/bin/python3', ['-I', '-c', KEEP_ROOM, kept]);
  for (const size of [8 << 20, 1 << 20, 64 << 10, 4096, 512, 1])
    for (;;)
      try {
        writeSync(fd, Buffer.alloc(size, 1));
      } catch {
        break;
      }
  closeSync(fd);
  expect(() => {
    writeFileSync(join(dir, '..', 'probe'), Buffer.alloc(65_536, 1));
  }, 'the disk is full').toThrow('ENOSPC');
  return () => {
    for (const one of [file, kept]) rmSync(one, { force: true });
  };
}

/** Each way the disk goes wrong: done, and put right again. */
const TROUBLES: Record<string, (d: Disk) => Promise<() => void>> = {
  full: (d) => Promise.resolve(fill(d.dir)),
  'read-only': (d) => {
    const all = ['.', ...readdirSync(d.dir, { recursive: true, encoding: 'utf8' })];
    const modes = (dirs: number, files: number) => {
      for (const path of all)
        try {
          const at = join(d.dir, path);
          chmodSync(at, existsSync(join(at, '.')) ? dirs : files);
        } catch {
          // Gone meanwhile (a journal, a lock).
        }
    };
    modes(0o555, 0o444);
    return Promise.resolve(() => modes(0o755, 0o644));
  },
  'pulled out': (d) => {
    d.detach();
    return Promise.resolve(() => d.attach());
  },
  held: async (d) => {
    const other = spawn('/usr/bin/sqlite3', [join(d.dir, 'drashti.sqlite')], {
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    other.stdin.write("BEGIN IMMEDIATE;\nSELECT 'held';\n");
    await once(other.stdout, 'data');
    return () => {
      other.kill('SIGKILL');
    };
  },
};

interface Did {
  what: string;
  /** told: the request had no place for words, and a notice says them in the operator window. */
  how: 'done' | 'refused' | 'told' | 'threw';
  words: string;
  ms: number;
  /** What the library must have after the next start, when it was done. */
  has?: string;
}
/** The song that gets a new name. */
const TO_RENAME = 'Sample kirtan (placeholder)';
/** One of each thing an operator saves, each under a name of its own. */
const saveEverything = (win: Page, tag: string, files: string[], third: unknown): Promise<Did[]> =>
  win.evaluate(
    async ({ tag, files, third, toRename }) => {
      const d = (globalThis as PageGlobals).drashti;
      const did: Did[] = [];
      const notices: string[] = [];
      const stop = d.app.onNotice((text) => {
        notices.push(text);
      });
      const go = async (what: string, act: () => Promise<unknown>, has?: string) => {
        const from = performance.now();
        const ms = () => Math.round(performance.now() - from);
        try {
          const got = (await act()) as { ok?: boolean; message?: string; has?: string } | null;
          if (got?.ok === false) did.push({ what, how: 'refused', words: got.message ?? '', ms: ms() });
          else {
            has ??= got?.has;
            did.push({ what, how: 'done', words: got?.message ?? '', ms: ms(), ...(has ? { has } : {}) });
          }
        } catch (error) {
          const told = notices.findLast((text) => text.startsWith('Not saved: '));
          did.push({ what, how: told ? 'told' : 'threw', words: told ?? String(error), ms: ms() });
        }
      };
      const song =
        (await d.library.listPresentations()).find(
          (p) => p.name === toRename || p.name.startsWith('Renamed '),
        )?.id ?? '';
      const list = (await d.playlists.tree())[0]?.id ?? '';
      await go('a new song', () => d.library.newFromWords(`Song ${tag}`, 'Placeholder line'), `Song ${tag}`);
      await go('a new name', () => d.library.renamePresentation(song, `Renamed ${tag}`), `Renamed ${tag}`);
      await go('words changed', async () => {
        const opened = await d.library.slidesForEdit(song);
        if (!opened.ok) return opened;
        const slides = opened.doc.groups.flatMap((g) => g.slides);
        const box = slides.flatMap((s) => s.elements).find((el) => el.kind === 'text');
        if (box?.kind !== 'text') throw new Error('no words');
        box.text = `Placeholder words ${tag}`;
        delete box.runs;
        return d.library.saveSlides(song, opened.doc, opened.stamp);
      });
      await go('a playlist', () => d.playlists.create(`List ${tag}`, null, false), `List ${tag}`);
      await go('a playlist item', () =>
        d.playlists.addItems(list, null, [{ kind: 'header', label: `Header ${tag}` }]),
      );
      await go(
        'a message',
        () => d.messages.create({ name: `Message ${tag}`, template: 'Placeholder', fields: {} }),
        `Message ${tag}`,
      );
      await go(
        'a timer',
        () =>
          d.timers.create({
            name: `Timer ${tag}`,
            kind: 'countdown',
            durationMs: 60_000,
            targetTime: null,
            allowsOverrun: false,
          }),
        `Timer ${tag}`,
      );
      await go('a lower third', () =>
        d.lowerThirds.save(null, { ...(third as object), lines: [`Third ${tag}`, '', ''] } as never),
      );
      await go('music', () => d.music.create(`Music ${tag}`), `Music ${tag}`);
      await go('a screen', () => d.screens.createGroup(`Screen ${tag}`), `Screen ${tag}`);
      await go('the appearance', () => d.appearance.setMotion('off'));
      await go('a setting', () => d.app.setSingleKeys(true));
      for (const file of files)
        await go(`an import (${file.slice(-3)})`, async () => {
          const got = await d.library.importPaths([file]);
          if (!got.ok) return got;
          const item = (await d.library.getImportReport(got.run.id))?.items[0];
          if (!item) return { ok: false, message: 'The import has no report' };
          const said = [item.outcome, item.message, ...item.issues.map((issue) => issue.message)].join('; ');
          return { ok: item.outcome !== 'failed', message: said, has: item.name ?? undefined };
        });
      stop();
      return did;
    },
    { tag, files, third, toRename: TO_RENAME },
  );

/** Long songs saved one after another until the library takes no more: each one, and the last as it was refused. */
const fillLibrary = (win: Page): Promise<Did[]> =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const did: Did[] = [];
    const slide = Array.from({ length: 10 }, () => 'Placeholder long line '.repeat(20)).join('\n');
    const words = Array.from({ length: 40 }, () => slide).join('\n\n');
    for (let n = 1; n <= 200; n++) {
      const has = `Long song ${String(n)}`;
      const from = performance.now();
      const got = await d.library
        .newFromWords(has, words)
        .catch((error: unknown) => ({ ok: false, message: `threw: ${String(error)}` }));
      const ms = Math.round(performance.now() - from);
      if (got.ok) did.push({ what: has, how: 'done', words: '', ms, has });
      else {
        const said = 'message' in got ? got.message : '';
        did.push({ what: has, how: said.startsWith('threw') ? 'threw' : 'refused', words: said, ms });
        break;
      }
    }
    return did;
  });

/** Every name in the library, for what must be there. */
const names = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    return [
      ...(await d.library.listPresentations()).map((p) => p.name),
      ...(await d.library.listMedia()).map((m) => m.name),
      ...(await d.playlists.tree()).map((p) => p.name),
      ...(await d.messages.list()).map((m) => m.name),
      ...(await d.engine.snapshot()).state.timers.map((t) => t.name),
      ...(await d.music.view()).playlists.map((p) => p.name),
      ...(await d.screens.get()).groups.map((g) => g.name),
    ];
  });

/** The next slides go up one after another on the hall: the slowest, in ms, by the operator's own clock. */
async function slowestSlide(win: Page, id: string): Promise<number> {
  return win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    let slowest = 0;
    for (const slideIndex of [0, 1, 2, 3, 4, 3, 2, 1]) {
      const from = performance.now();
      const done = await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex });
      if (!done.ok) return Number.POSITIVE_INFINITY;
      slowest = Math.max(slowest, performance.now() - from);
    }
    return Math.round(slowest);
  }, id);
}

async function gone(app: ElectronApplication, pid: number): Promise<number | null> {
  await app.evaluate(({ app: drashti }) => {
    setImmediate(() => {
      drashti.quit();
    });
  });
  const asked = Date.now();
  await expect
    .poll(() => alive(pid), { timeout: QUIT_MS, intervals: [100] })
    .toBe(false)
    .catch(() => undefined);
  return alive(pid) ? null : Date.now() - asked;
}

for (const [trouble, make] of Object.entries(TROUBLES))
  test(`the disk with the library ${trouble} in the middle of a sabha: the show goes on, nothing is lost unsaid`, async () => {
    test.skip(ONLY !== undefined && !ONLY.includes(trouble), 'not asked for');
    test.setTimeout(300_000);
    const d = disk(trouble === 'pulled out');
    const wrong: string[] = [];
    let app: ElectronApplication | null = null;
    let mend: () => void = () => undefined;
    try {
      ({ app } = await launchApp(ASKED, d.dir));
      let win = await operatorPage(app);
      await operatorReady(win);
      if (trouble === 'pulled out') await expect(win.getByText(ANOTHER_DRIVE)).toBeVisible();
      await setUpScreen(win);
      const hall = await outputPage(app);
      await outputReady(hall);
      const show = await setUpPlaceholderShow(win);
      const files = mkdtempSync(join(tmpdir(), 'drashti-files-'));
      const text = join(files, 'Placeholder import.txt');
      writeFileSync(text, 'Placeholder import words\n');
      const picture = join(files, 'Placeholder picture.jpg');
      await makeTestPhoto(win, picture, 600, 400);
      console.log(`${trouble}: slowest slide before ${String(await slowestSlide(win, show.kirtanId))} ms`);

      const pid = await app.evaluate(() => process.pid);
      const before = await names(win);
      // The show is saved a quarter of a second after a change, never in the press itself (live-state.ts): the first slide
      // of all went up less than that before the drive was pulled out, and no start could know of it.
      await savedLive(d.dir, (saved) => saved.slide?.slideIndex === 1);
      mend = await make(d);
      const did: Did[] = [];
      let slides = 0;
      let after = 0;
      try {
        slides = await slowestSlide(win, show.kirtanId);
        did.push(...(await saveEverything(win, trouble, [text, picture], NEW_LOWER_THIRD)));
        if (trouble === 'full') {
          // The library's journal has room of its own from before: small saves go into it for a while. Until it is full too.
          const long = await fillLibrary(win);
          expect(long.at(-1)?.how, 'a full disk takes no more songs').not.toBe('done');
          did.push(...long);
          did.push(...(await saveEverything(win, 'full to the last byte', [text, picture], NEW_LOWER_THIRD)));
          expect(() => {
            writeFileSync(join(d.dir, '..', 'probe'), Buffer.alloc(65_536, 1));
          }, 'the disk was full all the time').toThrow('ENOSPC');
        }
        after = await slowestSlide(win, show.kirtanId);
      } catch (error) {
        // SQLite reads its journal's index straight from the drive: the system ends (SIGBUS) whoever reads it there when
        // the drive is gone, and no program can refuse that. The library is on the computer's own drive, always.
        if (trouble !== 'pulled out' || alive(pid)) throw error;
        console.log(`${trouble}: the system ended Drashti; what it had must be there with the drive`);
        app = null;
      }
      console.log(`${trouble}: slowest slide ${String(slides)} ms, after the saves ${String(after)} ms`);
      for (const one of did) {
        console.log(`  ${one.what}: ${one.how} in ${String(one.ms)} ms ${one.words.slice(0, 260)}`);
        if (one.how === 'threw') wrong.push(`${one.what}: no plain answer: ${one.words.slice(0, 200)}`);
        if (
          /SQLITE|ENOSPC|EACCES|EPERM|EROFS|EIO|ENOENT|errno|undefined|database|disk image/iu.test(one.words)
        )
          wrong.push(`${one.what}: said in the system's words: ${one.words.slice(0, 300)}`);
      }
      if (Math.max(slides, after) > SLIDE_MS)
        wrong.push(`a slide took ${String(Math.max(slides, after))} ms to go up`);
      if (app) {
        await expect(hall.locator('[data-layer="slide"]').last()).toContainText('Placeholder');
        const seen = await win.evaluate(() =>
          [...document.querySelectorAll('[role="alert"],[role="status"],[role="alertdialog"]')]
            .map((e) => e.textContent.trim().slice(0, 300))
            .filter(Boolean),
        );
        console.log(`  the window says: ${JSON.stringify(seen)}`);

        const quit = await gone(app, pid);
        console.log(`  quit: ${quit === null ? 'NEVER' : `${String(quit)} ms`}`);
        if (quit === null) {
          wrong.push(`Drashti had not quit ${String(QUIT_MS)} ms after it was asked`);
          await killApp(app);
        }
        app = null;
      }

      mend();
      mend = () => undefined;
      ({ app } = await relaunchApp(d.dir, ASKED));
      win = await operatorPage(app);
      await operatorReady(win);
      if (trouble === 'pulled out') {
        await expect(win.getByText(ANOTHER_DRIVE), 'said once for one place').toHaveCount(0);
        // As after any stop by itself: the show is on the hall's screen again, with no hand on anything.
        await expect((await outputPage(app)).locator('[data-layer="slide"]').last()).toContainText(
          'Placeholder',
        );
      }
      const now = await names(win);
      // A song given two new names has the second.
      const renamed = did.findLast((one) => one.has?.startsWith('Renamed') && one.how === 'done');
      for (const name of before)
        if (!now.includes(name) && !(renamed && name === TO_RENAME))
          wrong.push(`${name}: in the library before, and gone after the next start`);
      for (const one of did)
        if (
          one.how === 'done' &&
          one.has &&
          !now.includes(one.has) &&
          (one === renamed || !one.has.startsWith('Renamed'))
        )
          wrong.push(`${one.what}: said to be saved, and gone after the next start`);
      const errors = instanceLines(d.dir).filter((l) => l.includes('[error]'));
      if (errors.length > 0) wrong.push(`the next start: ${errors.map((l) => l.slice(0, 200)).join(' | ')}`);
      await app.close();
      app = null;
    } finally {
      if (app) await killApp(app);
      mend();
      d.remove();
    }
    expect(wrong, wrong.join('\n')).toEqual([]);
  });
