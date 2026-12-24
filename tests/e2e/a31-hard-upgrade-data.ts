import type { Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import {
  makeTestDeck,
  placeholderDeckMedia,
  type TestDeckSlide,
} from '../../src/main/import/testing/make-deck';
import { TIMER_DIGITS } from '../../src/shared/timer-look';
import { importAndGetIds, type PageGlobals } from './helpers';
import { setUpPlaceholderShow } from './placeholder-show';
import { drawPicture, halves, makeSlides } from './placeholder-slides';

/*
 * A mandir's data folder as an earlier Drashti left it, for a31-hard-upgrade.strict.ts: made by that release itself,
 * through its own window's bridge, and read again through the next one's. Placeholder words only.
 */

/** Steps an older release does not have, or takes otherwise, are said and left out; the rest must be there. */
export interface Filled {
  done: string[];
  left: string[];
  ids: Record<string, string>;
}

/** Everything a volunteer can make or set in a Drashti, a piece of each. */
export async function fillLibrary(win: Page): Promise<Filled> {
  const show = await setUpPlaceholderShow(win, { video: true });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-upgrade-'));
  const wall = await drawPicture(
    win,
    join(dir, 'Placeholder wallpaper.png'),
    halves('120,40,20', '20,40,120'),
  );
  const tune = join(dir, 'Placeholder tune.wav');
  writeFileSync(tune, wav(2));
  return win.evaluate(
    async ({ show, wall, tune }) => {
      const d = (globalThis as PageGlobals).drashti;
      const done: string[] = [];
      const left: string[] = [];
      const ids: Record<string, string> = { ...(show as unknown as Record<string, string>) };
      const step = async (name: string, work: () => Promise<unknown>) => {
        try {
          const said = (await work()) as { ok?: boolean; message?: string } | null | undefined;
          if (said?.ok === false) left.push(`${name}: ${String(said.message)}`);
          else done.push(name);
        } catch (error) {
          left.push(`${name}: ${String(error).slice(0, 160)}`);
        }
      };
      await d.library.importPaths([wall, tune]);
      const media = await d.library.listMedia();
      const wallId = media.find((m) => m.name.startsWith('Placeholder wallpaper'))?.id ?? '';
      const tuneId = media.find((m) => m.name.startsWith('Placeholder tune'))?.id ?? '';
      ids['wallId'] = wallId;
      ids['tuneId'] = tuneId;
      const timer = {
        kind: 'countdown',
        durationMs: 90_000,
        targetTime: null,
        allowsOverrun: false,
      } as const;
      const look = {
        place: 'bottom-right',
        over: 'content',
        size: 2,
        font: 'Noto Sans',
        color: '#ffe08a',
        labelColor: '#ffffff',
        label: 'Activity ends in',
        format: 'auto',
        timeLeft: 'ring',
        timeLeftColor: '#ff8800',
        warn: { fromMs: 30_000, color: '#ff3300' },
        flash: true,
        atZero: 'message',
        zeroText: 'Placeholder time is up',
        stage: true,
      } as const;
      for (const name of ['Corner timer', 'Hall timer'])
        await step(`timer ${name}`, async () => {
          const made = await d.timers.create({
            ...timer,
            name,
            look: { ...look, ...(name === 'Hall timer' ? { place: 'full' as const } : {}) },
          });
          if (made.ok) ids[name] = (made as { id?: string }).id ?? '';
          return made;
        });
      await step('timer to a time', () =>
        d.timers.create({
          name: 'Arti at',
          kind: 'countdown_to_time',
          durationMs: 0,
          targetTime: '19:30',
          allowsOverrun: true,
        }),
      );
      // Until six in the morning 23:59 is the night's before, and refused.
      await step('countdown to the start', () =>
        d.timers.startCountdown(new Date().getHours() < 6 ? '12:00' : '23:59'),
      );
      await step('message', () =>
        d.messages.create({
          name: 'Shoes',
          template: 'Shoes {number} by the door',
          fields: { number: { kind: 'text' } },
          look: {
            place: { row: 'top', column: 'centre' },
            animation: 'slide-left-steady',
            font: 'Noto Sans',
            size: 1,
            color: '#fff4cc',
            weight: 700,
            behind: 'band',
            behindColor: '#402010',
            behindOpacity: 0.8,
          },
          seconds: 20,
        } as never),
      );
      await step('lower third', async () => {
        const made = await d.lowerThirds.save(null, {
          lines: ['Placeholder Speaker', 'નમૂના વક્તા', ''],
          look: {
            text: '#ffffff',
            band: '#7a1f1f',
            bandOpacity: 0.7,
            font: 'Noto Sans',
            weight: 700,
            size: 6,
            align: 'left',
            bottom: 9,
          },
          where: 'both',
          animation: 'slide-left-steady',
        } as never);
        if (made.ok) ids['lowerThird'] = (made as { id?: string }).id ?? '';
        return made;
      });
      await step('repeat slides', async () => {
        const made = await d.playlists.createRepeat(null);
        if (!made.ok) return made;
        const id = made.ids[0] ?? '';
        ids['repeat'] = id;
        const added = await d.playlists.addItems(id, null, [{ kind: 'media', mediaId: wallId }]);
        if (!added.ok) return added;
        return d.playlists.setRepeat(id, { secondsEach: 40, transition: { kind: 'zoom', durationMs: 900 } });
      });
      await step('music', async () => {
        const made = await d.music.create('Placeholder bhajans');
        if (!made.ok) return made;
        const id = (await d.music.view()).playlists.find((p) => p.name === 'Placeholder bhajans')?.id ?? '';
        const added = await d.music.addTracks(id, [tuneId], null);
        return added.ok ? d.music.setOptions(id, { loop: true, shuffle: true }) : added;
      });
      await step('folder of playlists', () => d.playlists.create('Placeholder festivals', null, true));
      await step('item timers', async () => {
        const items = await d.playlists.items(show.playlistId);
        const at = items.find((i) => i.kind === 'presentation');
        const timers = (await d.engine.snapshot()).state.timers;
        const first = Object.values(timers as unknown as Record<string, { id: string }>)[0]?.id ?? '';
        return d.playlists.setTimers(at?.id ?? '', [{ timerId: first, action: 'start' }]);
      });
      await step('when the video ends', async () => {
        const items = await d.playlists.items(show.playlistId);
        return d.playlists.setWhenEnds(items.find((i) => i.kind === 'media')?.id ?? '', 'freeze');
      });
      await step('template', () =>
        d.playlists.saveAsTemplate(show.playlistId, { name: 'Placeholder Sunday', slots: [] }),
      );
      await step('kirtan details', () =>
        d.kirtans.setDetails(show.kirtanId, {
          category: null,
          kavi: 'Placeholder poet',
          raag: 'Placeholder raag',
          occasions: ['Placeholder festival'],
          audioMediaId: null,
        }),
      );
      await step('wallpaper', async () => {
        const added = await d.wallpapers.add([wallId], null);
        if (!added.ok) return added;
        const own = (await d.wallpapers.view()).wallpapers;
        const id = own.at(-1)?.id ?? '';
        ids['wallpaper'] = id;
        await d.wallpapers.setTiming(id, { secondsEach: 25, fadeMs: 1500 });
        return d.wallpapers.choose(id);
      });
      await step('picture look', () =>
        d.media.setLook(show.pictureMediaId, {
          zoom: 1.5,
          x: 0.1,
          y: -0.1,
          brightness: 0.1,
          contrast: 0.1,
          colour: 0.2,
          sharpness: 0,
        }),
      );
      await step('video marks', () =>
        d.media.setMarkers(show.videoMediaId ?? '', { startMs: 200, endMs: 1700, markers: [] }),
      );
      await step('sound levels', () => d.sound.setLevel('video', 0.6));
      await step('default slide change', () =>
        d.library.setDefaultTransition({ kind: 'wipe', durationMs: 700 }),
      );
      await step('screens', async () => {
        const made = await d.screens.createGroup('Placeholder hall');
        if (!made.ok) return made;
        const group = made.snapshot.groups.find((g) => g.name === 'Placeholder hall')?.id ?? '';
        ids['hall'] = group;
        return d.screens.setGroupLanguages(group, ['gu', 'en']);
      });
      await step('stage layout', async () => {
        const made = await d.stageLayouts.save(null, {
          name: 'Placeholder stage',
          background: '#102030',
          boxes: [
            {
              id: 'clock',
              kind: 'clock',
              frame: { x: 48, y: 48, width: 900, height: 300 },
              size: 56,
              color: '#ffffff',
              align: 'left',
              label: '',
            } as never,
          ],
        });
        return made.ok ? d.stageLayouts.choose(made.id) : made;
      });
      await step('MIDI', () =>
        d.midi.set({
          deviceName: 'Placeholder pads',
          mappings: [{ input: { type: 'note', channel: 0, number: 36 }, action: { kind: 'next' } }],
        } as never),
      );
      await step('OSC', () => d.osc.configure({ enabled: false, port: 9123, senders: ['127.0.0.1'] }));
      await step('stream', () =>
        d.stream.saveProfile(null, {
          name: 'Placeholder stream',
          url: 'rtmp://127.0.0.1:1935/live2',
          preset: 'good',
          camera: null,
          sound: null,
          soundDelayMs: 120,
          mixOwnSound: false,
        }),
      );
      await step('scheduled backups', () =>
        d.backups.save({ enabled: false, folder: null, days: [0, 3], time: '22:15', keep: 5, media: true }),
      );
      await step('Wi-Fi card', () =>
        d.wifiJoin.save({
          ssid: 'Placeholder hall',
          password: 'placeholder-wifi',
          authentication: 'WPA',
          hidden: false,
        }),
      );
      await step('single-letter keys', () => d.app.setSingleKeys(false));
      await step('simple features', () => d.app.setSimpleFeature('timers', true));
      await step('picture-in-picture layout', async () => {
        const saved = await d.pip.saveLayout({
          id: 'placeholder-layout',
          name: 'Placeholder layout',
          background: '#102040',
          boxes: [
            { kind: 'slides', x: 0, y: 0, width: 0.7, height: 0.7, border: false, rounded: false },
            { kind: 'speaker', x: 0.7, y: 0.7, width: 0.3, height: 0.3, border: true, rounded: true },
          ],
        });
        return saved;
      });
      await step('own colour', async () => {
        const made = await d.appearance.make({
          name: 'Placeholder saffron',
          base: 'dark',
          accent: '#5aa2ff',
        });
        if (made.ok) ids['ownColour'] = (made as { id?: string }).id ?? '';
        return made;
      });
      await step('a star', async () => d.appearance.setFavourite(ids['ownColour'] ?? '', true));
      await step('a colour of its own', async () => {
        const own = (await d.appearance.view()).list.filter((a) => !a.id.startsWith('own-'));
        ids['colour'] = own.at(-1)?.id ?? '';
        return d.appearance.choose(ids['colour']);
      });
      await step('motion', () =>
        d.appearance.setMotion('bold' as never).then((r) => (r.ok ? r : d.appearance.setMotion('lively'))),
      );
      await step('moving off', () => d.appearance.setMoving(false));
      return { done, left, ids };
    },
    { show, wall, tune },
  );
}

/** The deck converter's and the baker's stand-ins, for fillNewThings. */
export const DECK_STAND_INS = { DRASHTI_TEST_DECK_CONVERTER: '1', DRASHTI_TEST_DECK_BAKER: '1' };

const inch = 914_400;

/** A deck of two slides with a build each, so that a deck slide's own data is in the library. */
function deckFile(): string {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-a31-back-')), 'Placeholder deck.pptx');
  const slide = (n: number): TestDeckSlide => ({
    key: `placeholder${String(n)}`,
    bg: '203050',
    transition: { kind: 'fade', dur: 500 },
    notes: 'Placeholder notes',
    shapes: [
      {
        id: 3,
        type: 'text' as const,
        name: 'Placeholder click words',
        x: inch,
        y: 4.5 * inch,
        w: 10 * inch,
        h: inch,
        paras: [{ text: `Placeholder click ${String(n)}`, size: 28, color: 'FFFFFF' }],
      },
    ],
    effects: [{ kind: 'fade' as const, target: 3, para: 0, dur: 100, start: 'click' as const }],
  });
  writeFileSync(file, makeTestDeck([slide(1), slide(2)], placeholderDeckMedia()));
  return file;
}

/** What alpha.31 brought, a piece of each, over what fillLibrary made. */
export async function fillNewThings(win: Page, repeatId: string): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  const picture = await drawPicture(
    win,
    join(mkdtempSync(join(tmpdir(), 'drashti-a31-back-')), 'Placeholder two halves.png'),
    halves('200,60,20', '20,60,200'),
  );
  const [pictureId = ''] = await importAndGetIds(win, [picture]);
  for (const [kind, durationMs] of [
    ['whirlwind', 2000],
    ['universes', 2800],
    ['curved-reveal', 900],
  ] as const)
    ids[kind] = await makeSlides(
      win,
      `Placeholder ${kind}`,
      [
        { picture: pictureId },
        { words: `Placeholder words after ${kind}`, wordsColor: '#ffffff', background: '#402060' },
        { picture: pictureId },
      ],
      { kind, durationMs },
    );
  [ids['deck'] = ''] = await importAndGetIds(win, [deckFile()]);
  await win.evaluate(
    async ({ ids, repeatId, digits }) => {
      const d = (globalThis as PageGlobals).drashti;
      const ok = async (what: string, r: Promise<{ ok: boolean; message?: string }>) => {
        const said = await r;
        if (!said.ok) throw new Error(`${what}: ${String(said.message)}`);
        return said;
      };
      const opened = await d.library.slidesForEdit(ids['deck'] ?? '');
      if (!opened.ok) throw new Error(opened.message);
      const slides = opened.doc.groups.flatMap((g) => g.slides);
      if (!slides.every((s) => s.deck)) throw new Error('The deck came in without its builds');
      const [first, second] = slides;
      if (first?.deck)
        first.deck.drashti = { transition: { kind: 'curved-reveal', durationMs: 900 }, mode: 'instead' };
      if (second?.deck)
        second.deck.stepTransitions = {
          '0': { transition: { kind: 'whirlwind', durationMs: 2000 }, mode: 'over' },
        };
      await ok('deck', d.library.saveSlides(ids['deck'] ?? '', opened.doc, opened.stamp));
      await ok(
        'repeat',
        d.playlists.setRepeat(repeatId, {
          secondsEach: 40,
          transition: { kind: 'whirlwind', durationMs: 2000 },
        }),
      );
      await ok('default', d.library.setDefaultTransition({ kind: 'curved-reveal', durationMs: 900 }));
      for (const drawn of digits)
        await ok(
          `timer ${drawn}`,
          d.timers.create({
            name: `Drawn ${drawn}`,
            kind: 'countdown',
            durationMs: 125_000,
            targetTime: null,
            allowsOverrun: false,
            look: {
              place: 'full',
              over: 'wallpaper',
              size: 1,
              font: 'Noto Sans',
              color: '#ffd27a',
              labelColor: '#ffffff',
              label: `Placeholder ${drawn}`,
              format: 'auto',
              timeLeft: 'bar',
              timeLeftColor: '#ff8800',
              warn: null,
              flash: false,
              atZero: 'stay',
              zeroText: '',
              stage: false,
              digits: drawn,
            },
          }),
        );
      await ok(
        'colour',
        d.appearance.choose(
          (await d.appearance.view()).list.find((a) => a.name === 'Palace Sunrise')?.id ?? 'none',
        ),
      );
      await ok(
        'motion',
        d.appearance.setMotion('bold' as never).then((r) => (r.ok ? r : d.appearance.setMotion('lively'))),
      );
    },
    { ids, repeatId, digits: TIMER_DIGITS.filter((d) => d !== 'letters') },
  );
  return ids;
}

/** What a Drashti says it has, read through its window as its panels read it; a list this release lacks is left out. */
export async function readEverything(win: Page): Promise<Record<string, unknown>> {
  return win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const out: Record<string, unknown> = {};
    const read = async (name: string, work: () => Promise<unknown>) => {
      try {
        out[name] = await work();
      } catch (error) {
        out[name] = `FAILED ${String(error).slice(0, 200)}`;
      }
    };
    await read('presentations', () => d.library.listPresentations());
    await read('media', () => d.library.listMedia());
    const presentations = await d.library.listPresentations();
    for (const p of presentations) {
      await read(`presentation ${p.name}`, () => d.library.getPresentation(p.id));
      await read(`slides ${p.name}`, async () => {
        const r = await d.library.slidesForEdit(p.id);
        return r.ok ? { doc: r.doc, unreadable: r.unreadable } : r;
      });
      await read(`tracks ${p.name}`, () => d.kirtans.tracks(p.id));
    }
    await read('playlists', () => d.playlists.tree());
    const all = (
      nodes: { id: string; name: string; children?: unknown[] }[],
    ): { id: string; name: string }[] =>
      nodes.flatMap((n) => [n, ...all((n.children ?? []) as { id: string; name: string }[])]);
    for (const p of all(await d.playlists.tree()))
      await read(`items ${p.name}`, () => d.playlists.items(p.id));
    await read('templates', () => d.playlists.templates());
    await read('music', async () => (await d.music.view()).playlists);
    await read('messages', () => d.messages.list());
    await read('timers', async () => (await d.engine.snapshot()).state.timers);
    await read('lowerThirds', () => d.lowerThirds.list());
    await read('wallpapers', async () => {
      const v = await d.wallpapers.view();
      return { wallpapers: v.wallpapers, chosen: (v as { chosenId?: unknown }).chosenId };
    });
    await read('looks', () => d.media.looks());
    await read('sound', () => d.sound.view());
    await read('default slide change', () => d.library.getDefaultTransition());
    await read('screens', async () => (await d.screens.get()).groups);
    await read('stage layouts', () => d.stageLayouts.list());
    await read('MIDI', () => d.midi.get());
    await read('OSC', async () => (await d.osc.status()).settings);
    await read('stream', () => d.stream.profiles());
    await read('backups', async () => (await d.backups.view()).schedule);
    await read('Wi-Fi card', () => d.wifiJoin.read());
    await read('single-letter keys', () => d.app.singleKeys());
    await read('simple features', () => d.app.simpleFeatures());
    await read('picture-in-picture', () => d.pip.layouts());
    await read('categories', () => d.kirtans.categories());
    await read('appearance', async () => {
      const v = await d.appearance.view();
      return {
        choice: v.choice,
        motion: v.motion,
        moving: v.moving,
        own: v.own,
        favourites: v.favourites,
        shown: v.list.filter((a) => a.id === v.shown).map((a) => [a.name, a.base]),
      };
    });
    await read('phones', async () => (await d.network.status()).devices.map((x) => [x.name, x.kind]));
    return out;
  });
}

/** Two seconds of a quiet tone, as a WAV file. */
function wav(seconds: number): Buffer {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(800 * Math.sin((i * 440 * 2 * Math.PI) / rate)), 44 + i * 2);
  return b;
}

/** Every row of every table of a closed library, by table. */
export function libraryRows(file: string): Map<string, { columns: string[]; rows: string[] }> {
  const db = new Database(file, { readonly: true });
  try {
    const out = new Map<string, { columns: string[]; rows: string[] }>();
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .pluck()
      .all() as string[];
    for (const table of tables) {
      const columns = db.prepare('SELECT name FROM pragma_table_info(?)').pluck().all(table) as string[];
      const rows = db.prepare(`SELECT * FROM "${table}"`).raw().all() as unknown[][];
      out.set(table, {
        columns,
        rows: rows
          .map((r) => JSON.stringify(r, (_k, v: unknown) => (Buffer.isBuffer(v) ? v.toString('base64') : v)))
          .sort(),
      });
    }
    return out;
  } finally {
    db.close();
  }
}

/** The rows a library lost or gained since, by table, for the tables whose rows a start may never touch by itself. */
export function rowsChanged(
  before: ReturnType<typeof libraryRows>,
  after: ReturnType<typeof libraryRows>,
): string[] {
  const out: string[] = [];
  for (const [table, was] of before) {
    const now = after.get(table);
    if (!now) {
      out.push(`${table}: the whole table went`);
      continue;
    }
    const nowRows = new Set(now.rows);
    const wasRows = new Set(was.rows);
    for (const r of was.rows) if (!nowRows.has(r)) out.push(`${table} lost ${r.slice(0, 260)}`);
    for (const r of now.rows) if (!wasRows.has(r)) out.push(`${table} gained ${r.slice(0, 260)}`);
  }
  return out;
}

/** The data folder's own files (the browser's caches and the logs aside), with their sizes. */
export function folderFiles(root: string): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      if (e.isDirectory()) walk(path);
      else if (e.isFile()) out.set(relative(root, path), statSync(path).size);
    }
  };
  walk(root);
  return out;
}

export const jsonFile = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
