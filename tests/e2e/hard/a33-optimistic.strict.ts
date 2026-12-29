import { mkdirSync, mkdtempSync, appendFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { openDatabase } from '../../../src/main/db/base/database';
import { PresentationRepo } from '../../../src/main/db/library/presentations';
import { PlaylistRepo } from '../../../src/main/db/playlists/playlists';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';

/*
 * alpha.33: the operator's own lists and switches show a change before Main has answered, and go back when it says no.
 * Main is held busy for 300 ms as it is asked for each change; or refuses it; or answers late, with Undo pressed before
 * it has. From the press to the picture, in a library of 1,500 presentations and a playlist of 1,000 rows. One line for
 * each in A31_OUT. Placeholder words only.
 */

const OUT = process.env['A31_OUT'];
const HELD_MS = 300;
/** A picture sooner than Main could have answered, on a Mac that runs four tests at once. */
const SOON_MS = 200;
const [PRESENTATIONS, ROWS, PICTURES] = [1500, 1000, 12];
const REASON = 'Placeholder reason: not now.';

const slide = (text: string) => ({
  elements: [
    {
      id: 't',
      kind: 'text' as const,
      frame: { x: 100, y: 400, width: 1720, height: 200 },
      text,
      lang: 'en' as const,
      style: {
        fontFamily: null,
        fontSize: 64,
        fontWeight: 400,
        color: '#ffffff',
        align: 'center' as const,
        verticalAlign: 'middle' as const,
        lineHeight: 1.2,
        shadow: true,
      },
    },
  ],
});

function filled(): string {
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-a33-optimistic-'));
  const db = openDatabase(join(userData, 'drashti.sqlite'));
  const presentations = new PresentationRepo(db);
  const playlists = new PlaylistRepo(db);
  const libraryId = presentations.ensureLibrary('Placeholder');
  db.transaction(() => {
    const made = Array.from({ length: PRESENTATIONS }, (_, n) =>
      presentations.insert({
        libraryId,
        name: `Placeholder ${String(n).padStart(4, '0')}`,
        groups: [{ name: 'Verse', slides: [slide(`Placeholder ${String(n)}`)] }],
      }),
    );
    const list = (name: string) => playlists.create(name, null, false) ?? '';
    playlists.addItems(
      list('Placeholder long'),
      null,
      Array.from({ length: ROWS }, (_, n) => {
        const presentationId = made[PRESENTATIONS - 1 - n];
        return n % 4 !== 0 || presentationId === undefined
          ? { kind: 'header', label: `Part ${String(n)}` }
          : { kind: 'presentation', presentationId };
      }),
    );
    list('Placeholder short');
  })();
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  return userData;
}

/** A picture of one colour, as a PNG. */
function png(shade: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(32, 0);
  head.writeUInt32BE(18, 4);
  head.set([8, 0, 0, 0, 0], 8);
  const lines = Buffer.concat(
    Array.from({ length: 18 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(32, shade)])),
  );
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(lines)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

type How = 'busy' | 'refuses' | 'late' | null;
type MainGlobals = typeof globalThis & { a33how?: { how: How; ms: number; asked: string[] } };

/** Every change asked of Main goes through this: how it is met is said by `meet`. */
const listen = (app: ElectronApplication) =>
  app.evaluate(({ ipcMain }, reason) => {
    const met = ((globalThis as MainGlobals).a33how = { how: null as How, ms: 0, asked: [] as string[] });
    type Handler = (...args: unknown[]) => unknown;
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })._invokeHandlers;
    for (const [channel, real] of handlers)
      if (/:(remove|restore|move|rename|set|add-items)/u.test(channel))
        handlers.set(channel, (...args) => {
          const { how, ms } = met;
          if (how === null) return real(...args);
          met.asked.push(channel);
          if (how === 'late')
            return new Promise((go) => {
              // eslint-disable-next-line no-restricted-syntax -- Main itself is slow here
              setTimeout(go, ms);
            }).then(() => real(...args));
          const until = performance.now() + ms;
          while (performance.now() < until);
          return how === 'refuses' ? { ok: false, message: reason } : real(...args);
        });
  }, REASON);
const meet = (app: ElectronApplication, how: How, ms = HELD_MS) =>
  app.evaluate(
    (_, [how, ms]) => {
      const met = (globalThis as MainGlobals).a33how;
      if (!met) throw new Error('nothing listens');
      const { asked } = met;
      Object.assign(met, { how, ms, asked: [] });
      return asked;
    },
    [how, ms] as const,
  );

/** What the page shows once a change is there: the `nth` of these has these words or this; or none of them has. */
interface Wanted {
  sel: string;
  nth?: number;
  words?: string;
  is?: readonly [attribute: string, value: string];
  gone?: true;
}
interface Seen {
  pressed: number;
  shown: number;
  /** Frames without it after the first with it, and when the last of them was. */
  lost: number;
  lostAt: number;
  on: boolean;
}
type Watch = typeof globalThis & { a33seen?: Seen; a33values?: string[] };

const watch = (win: Page, wanted: Wanted) =>
  win.evaluate((wanted) => {
    const before = (globalThis as Watch).a33seen;
    if (before) before.on = false;
    const seen: Seen = { pressed: 0, shown: 0, lost: 0, lostAt: 0, on: true };
    (globalThis as Watch).a33seen = seen;
    const press = () => {
      seen.pressed ||= performance.now();
    };
    for (const kind of ['pointerdown', 'keydown'])
      addEventListener(kind, press, { capture: true, once: true });
    const there = () => {
      const all = [...document.querySelectorAll(wanted.sel)].filter((el) =>
        wanted.words === undefined || wanted.nth !== undefined ? true : el.textContent.includes(wanted.words),
      );
      if (wanted.gone) return all.length === 0;
      const one = all[wanted.nth ?? 0];
      if (!one) return false;
      if (wanted.is) return one.getAttribute(wanted.is[0]) === wanted.is[1];
      return one.textContent.includes(wanted.words ?? '');
    };
    const step = () => {
      if (!seen.on) return;
      if (seen.pressed > 0) {
        const now = performance.now() - seen.pressed;
        if (there()) {
          if (seen.shown === 0) {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = () => {
              seen.shown = performance.now() - seen.pressed;
            };
            port2.postMessage(null);
            seen.shown = now;
          }
        } else if (seen.shown > 0) {
          seen.lost += 1;
          seen.lostAt = now;
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, wanted);
const watched = (win: Page) =>
  win.evaluate(() => {
    const seen = (globalThis as Watch).a33seen;
    if (!seen) throw new Error('nothing was watched');
    return {
      pressed: Math.round(seen.pressed),
      shown: Math.ceil(seen.shown),
      lost: seen.lost,
      lostAt: Math.round(seen.lostAt),
    };
  });

test('the operator’s lists and switches change at once, and go back when Main says no', async () => {
  test.setTimeout(900_000);
  const { app } = await launchApp({ DRASHTI_TEST_NO_TEST_SLIDES: '1' }, filled());
  const wrong: string[] = [];
  const say = (line: object) => {
    console.log(JSON.stringify(line));
    if (OUT) appendFileSync(join(OUT, 'optimistic.jsonl'), `${JSON.stringify(line)}\n`);
  };
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-optimistic-'));
    mkdirSync(dir, { recursive: true });
    const files = Array.from({ length: PICTURES }, (_, n) => {
      const path = join(dir, `Placeholder picture ${String(n).padStart(2, '0')}.png`);
      writeFileSync(path, png(20 * n));
      return path;
    });
    expect((await importAndGetIds(win, files)).filter((id) => id === '')).toEqual([]);
    const node = (name: string) =>
      win.getByTestId('playlist-tree').getByTestId('playlist-node').filter({ hasText: name });
    await node('Placeholder long').click();
    const whole = `[data-testid="playlist-items"][data-count="${String(ROWS)}"]`;
    await expect(win.locator(whole)).toHaveCount(1, { timeout: 60_000 });
    await letTimePass(win, 8000, 'the start is over');
    await listen(app);

    const longId = await win.evaluate(
      async () =>
        (await (globalThis as PageGlobals).drashti.playlists.tree()).find(
          (n) => n.name === 'Placeholder long',
        )?.id ?? '',
    );
    /** What Main has, whatever the window shows. */
    const kept = () =>
      win.evaluate(async (id) => {
        const { playlists, library } = (globalThis as PageGlobals).drashti;
        const tree = await playlists.tree();
        return JSON.stringify([
          tree.map((n) => n.name),
          (await playlists.items(id)).map((i) => [i.id, i.label]),
          (await library.listPresentations()).map((p) => p.id).sort(),
          (await library.listMedia()).map((m) => m.id).sort(),
        ]);
      }, longId);
    const undo = win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' });

    /**
     * One change three times: Main refuses it; Main is busy; and, where it has an Undo, Main answers late and Undo is
     * pressed before. `ready` is what comes before the press; `there` what it shows; `was` what was there.
     */
    const change = async (
      what: string,
      {
        ready,
        press,
        there,
        was,
        undoes,
      }: {
        ready: () => Promise<unknown>;
        press: () => Promise<unknown>;
        there: Wanted;
        was: Wanted;
        undoes: boolean;
      },
    ) => {
      const seen = async (wanted: Wanted, most = 10_000) => {
        await win
          .waitForFunction(() => ((globalThis as Watch).a33seen?.shown ?? 0) > 0, null, { timeout: most })
          .catch((error: unknown) => {
            console.log(String(error).slice(0, 300));
          });
        return { ...(await watched(win)), wanted };
      };
      const rest = () => letTimePass(win, 1500, 'what follows a change');
      const before = await kept();
      const line: Record<string, unknown> = { build: process.env['A31_BUILD'] ?? 'this', what };

      await ready();
      await meet(app, 'refuses');
      await watch(win, there);
      await press();
      const refused = await seen(there, 3000);
      const said = win.getByText(REASON).first();
      const why = await said.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      );
      if (!why) wrong.push(`${what}: refused, and not said why`);
      await meet(app, null);
      await watch(win, was);
      await win.keyboard.press('Shift');
      const again = await seen(was);
      expect(again.shown, `${what}: refused, it is as it was (${JSON.stringify(again)})`).toBeGreaterThan(0);
      expect(await kept(), `${what}: refused, Main has it as it was`).toBe(before);
      line['refused, shown'] = refused.shown;
      await rest();

      await ready();
      await meet(app, 'busy');
      await watch(win, there);
      await press();
      const busy = await seen(there);
      await rest();
      const asked = await meet(app, null);
      const after = await watched(win);
      expect(asked.length, `${what}: Main was asked`).toBeGreaterThan(0);
      Object.assign(line, { busy: busy.shown, 'frames without it after': after.lost });
      if (busy.shown > SOON_MS) wrong.push(`${what}: shown after ${String(busy.shown)} ms`);
      if (after.lost > 0) wrong.push(`${what}: gone again for ${String(after.lost)} frames`);
      expect(await kept(), `${what}: Main has it`).not.toBe(undoes ? before : '');

      if (undoes) {
        await meet(app, 'busy');
        await watch(win, was);
        await undo.click();
        const back = await seen(was);
        await rest();
        await meet(app, null);
        line['Undo, busy'] = back.shown;
        if (back.shown > SOON_MS) wrong.push(`Undo of ${what}: shown after ${String(back.shown)} ms`);
        expect(await kept(), `${what}: undone, Main has it as it was`).toBe(before);

        await ready();
        await meet(app, 'late', 1500);
        await watch(win, there);
        await press();
        await seen(there);
        if (await undo.isVisible()) {
          await watch(win, was);
          await undo.click();
          const early = await seen(was);
          await letTimePass(win, 4500, 'Main answers both');
          const all = await watched(win);
          Object.assign(line, { 'Undo before the answer': early.shown, 'frames without it': all.lost });
          if (early.shown > SOON_MS)
            wrong.push(`Undo of ${what} before the answer: ${String(early.shown)} ms`);
          if (all.lost > 0) wrong.push(`Undo of ${what}: gone again for ${String(all.lost)} frames`);
        } else wrong.push(`${what}: no Undo before Main has answered`);
        await meet(app, null);
        await expect.poll(kept, { message: `${what}: both done, Main has it as it was` }).toBe(before);
        await rest();
      }
      say(line);
    };

    const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
    const ROW = '[data-testid="open-playlist"] [data-testid="playlist-item"]';
    await change('a row taken out', {
      ready: () => rows.nth(3).focus(),
      press: () => win.keyboard.press('Delete'),
      there: { sel: `[data-testid="playlist-items"][data-count="${String(ROWS - 1)}"]` },
      was: { sel: whole },
      undoes: true,
    });
    await change('a row moved', {
      ready: () => rows.nth(1).focus(),
      press: () => win.keyboard.press('Alt+ArrowDown'),
      there: { sel: ROW, nth: 2, words: 'Part 1' },
      was: { sel: ROW, nth: 1, words: 'Part 1' },
      undoes: true,
    });
    const title = '[data-testid="playlist-title"]';
    let round = 0;
    await change('a playlist renamed', {
      ready: async () => {
        round += 1;
        await node('Placeholder long').click({ button: 'right' });
        await win.getByRole('menuitem', { name: 'Rename…' }).click();
        await win.getByTestId('rename-field').fill('Placeholder other');
      },
      press: () => win.keyboard.press('Enter'),
      there: { sel: title, words: 'Placeholder other' },
      was: { sel: title, words: 'Placeholder long' },
      undoes: false,
    });
    expect(round).toBe(2);
    const NODE = '[data-testid="playlist-node"]';
    await change('a playlist deleted', {
      ready: async () => {
        await node('Placeholder short').click({ button: 'right' });
        await win.getByRole('menuitem', { name: /^Delete/u }).click();
        await expect(win.getByTestId('remove-confirm')).toBeVisible();
      },
      press: () =>
        win
          .getByTestId('remove-confirm')
          .getByRole('button', { name: /^Delete/u })
          .click(),
      there: { sel: NODE, words: 'Placeholder short', gone: true },
      was: { sel: NODE, words: 'Placeholder short' },
      undoes: true,
    });

    await openLibrary(win);
    await win.getByTestId('library-tab-presentations').click();
    const SONG = '[data-testid="presentation-row"]';
    const song = win.getByTestId('presentation-row').filter({ hasText: 'Placeholder 0002' });
    const LINE = '[data-testid="playlist-items"] > li';
    await change('a presentation added to the playlist', {
      ready: () => song.click(),
      press: () => win.getByTestId('library-sheet').getByTestId('add-to-playlist').click(),
      there: { sel: LINE, words: 'Placeholder 0002' },
      was: { sel: LINE, words: 'Placeholder 0002', gone: true },
      undoes: true,
    });
    await change('a presentation deleted', {
      ready: () => song.click(),
      press: () => win.keyboard.press('Delete'),
      there: { sel: SONG, words: 'Placeholder 0002', gone: true },
      was: { sel: SONG, words: 'Placeholder 0002' },
      undoes: true,
    });
    await win.getByTestId('library-tab-media').click();
    const FILE = '[data-testid="media-item"]';
    await change('a picture deleted', {
      ready: () => win.getByTestId('media-item').filter({ hasText: 'picture 03' }).click(),
      press: () => win.keyboard.press('Delete'),
      there: { sel: FILE, words: 'picture 03', gone: true },
      was: { sel: FILE, words: 'picture 03' },
      undoes: true,
    });
    await closeLibrary(win);

    await openSection(win, 'audio');
    const aside = win.getByTestId('music-steps-aside-switch');
    const ASIDE = '[data-testid="music-steps-aside-switch"]';
    const on = await aside.evaluate(
      (el) =>
        (el.matches('[role="switch"]') ? el : el.querySelector('[role="switch"]'))?.getAttribute(
          'aria-checked',
        ) ?? 'none',
    );
    const SWITCH = `${ASIDE}[role="switch"], ${ASIDE} [role="switch"]`;
    await change('Music steps aside', {
      ready: () => aside.scrollIntoViewIfNeeded(),
      press: () => aside.click(),
      there: { sel: SWITCH, is: ['aria-checked', on === 'true' ? 'false' : 'true'] },
      was: { sel: SWITCH, is: ['aria-checked', on] },
      undoes: false,
    });

    // A level: Main is so busy that it answers long after the thumb used to go back to where it was.
    const slider = win.getByTestId('sound-level-audio-slider');
    await slider.focus();
    await meet(app, 'late', 1800);
    const values = win.evaluate(
      () =>
        new Promise<string[]>((done) => {
          const seen: string[] = ((globalThis as Watch).a33values = []);
          const from = performance.now();
          const step = () => {
            const at = document.querySelector<HTMLInputElement>('[data-testid="sound-level-audio-slider"]');
            if (at && seen.at(-1) !== at.value) seen.push(at.value);
            if (performance.now() - from > 4000) done(seen);
            else requestAnimationFrame(step);
          };
          step();
        }),
    );
    // Looked at from before the press: a quick computer had moved it by the first look.
    await win.waitForFunction(() => ((globalThis as Watch).a33values?.length ?? 0) > 0);
    await win.keyboard.press('Home');
    const moved = await values;
    await meet(app, null);
    say({ what: 'a level, Main answering after 1.8 s', values: moved });
    if (moved.length !== 2) wrong.push(`a level went ${moved.join(', ')}`);

    await chooseMenuItem(app, 'appearance-window');
    // One colour chosen: Follow the computer, chosen from the start, has no star.
    await win.getByTestId('appearance-dialog').locator('[data-choice="s55"]').click();
    const star = win.getByTestId('appearance-dialog').getByTestId('appearance-favourite');
    const STAR = '[data-testid="appearance-favourite"]';
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await change('a colour starred', {
      ready: () => star.scrollIntoViewIfNeeded(),
      press: () => star.click(),
      there: { sel: STAR, is: ['aria-pressed', 'true'] },
      was: { sel: STAR, is: ['aria-pressed', 'false'] },
      undoes: false,
    });
    say({ wrong });
    expect(wrong).toEqual([]);
  } catch (error) {
    // What the window showed then, with the test's own output.
    if (OUT) {
      const win = await operatorPage(app);
      await win.screenshot({ path: join(OUT, 'failed.png') });
      const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
      console.log(JSON.stringify((await rows.allTextContents()).slice(0, 8)));
    }
    throw error;
  } finally {
    await app.close();
  }
});
