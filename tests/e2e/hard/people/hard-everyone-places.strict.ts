import { expect, test, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { NAME_MAX } from '../../../../src/shared/video-and-sound/media-removal';
import { CHAT_POP, kitIn, ringLeast, ringSeen, thingOf, told, wrongNames } from './everyone';
import { faultsIn, inTheirPlace, ownWords, SCRIPTS, seenAs } from '../../every-colour/scripts';
import {
  faintWords,
  hardlyNamed,
  kindsOn,
  outOfReach,
  ringsAtOnce,
  statesOf,
  windowPicture,
  wordKinds,
  wordsOnWords,
} from '../../every-colour/seen';
import { outFolder, roomsNotEnded, showUp, Walk } from '../../helpers/walk';
import { problemsNow } from '../../helpers/seeing/fit-sweep';
import { chooseMenuItem, type PageGlobals, windowShowing } from '../../helpers/helpers';
import { type Decoded, decodePng } from '../../helpers/seeing/png-decode';
import { sizeOperatorWindow } from '../../helpers/seeing/window-size';

/*
 * Every place of Drashti (walk.ts finds them) as every person sees it (alpha.31, the hard tests of 23 Dec 2026).
 *
 * "Every way of seeing": as it is, a contrast theme, more contrast, less transparency, and as a person who does not
 * tell red, green or blue apart, or tells no colour at all, sees it: every word is read from the picture, and the
 * keyboard's place must show. In the least window and with the text at 200 % and 400 %: every control must be come to,
 * and nothing may be cut. What a screen reader is told; a person's own words in every script; and the 55 colours.
 *   A31_WAYS=small,zoom2,...   A31_COLOURS=all | s76,s79   A31_SEED=7 (which colours, not all)   and walk.ts's own
 */
const OUT = outFolder('a31-places');
const SEED = Number(process.env['A31_SEED'] ?? '7');

interface Way {
  name: string;
  zoom?: number;
  /** Each window as small as it goes, the operator's 1024 × 640. */
  small?: true;
  media?: Parameters<Page['emulateMedia']>[0];
  features?: { name: string; value: string }[];
  eyes?: 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';
}
const WAYS: Way[] = [
  { name: 'plain' },
  { name: 'small', small: true },
  { name: 'zoom2', zoom: 2 },
  { name: 'zoom4', zoom: 4 },
  { name: 'forced', media: { forcedColors: 'active' } },
  { name: 'forced light', media: { forcedColors: 'active', colorScheme: 'light' } },
  { name: 'contrast', media: { contrast: 'more' } },
  { name: 'transparency', features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] },
  { name: 'protanopia', eyes: 'protanopia' },
  { name: 'deuteranopia', eyes: 'deuteranopia' },
  { name: 'tritanopia', eyes: 'tritanopia' },
  { name: 'no colour', eyes: 'achromatopsia' },
];
const ways = WAYS.filter(({ name }) => process.env['A31_WAYS']?.split(',').includes(name) ?? true);

/** Some of the colours by chance, the same for the same seed; or all of them; or those asked for. */
function colours(): string[] {
  const all = APPROVED_COLOURS_30.map((c) => c.id);
  const asked = process.env['A31_COLOURS'];
  if (asked === 'all') return all;
  if (asked) return asked.split(',');
  let state = SEED;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  return [...all].sort(() => next() - 0.5).slice(0, 5);
}

/** The app's own call for a colour, and the window drawn in it. */
async function chooseColour(id: string, simple: boolean): Promise<void> {
  const ground = APPROVED_COLOURS_30.find((c) => c.id === id)?.t.bg;
  if (!ground) throw new Error(`No colour ${id}.`);
  await win.evaluate(
    async ([id, simple]) => {
      const d = (globalThis as PageGlobals).drashti;
      if (simple) await d.app.setMode('pro');
      const chosen = await d.appearance.choose(id);
      if (!chosen.ok) throw new Error('not chosen');
      if (simple) await d.app.setMode('simple');
    },
    [id, simple] as const,
  );
  const rgb = `rgb(${[1, 3, 5].map((i) => String(parseInt(ground.slice(i, i + 2), 16))).join(', ')})`;
  await expect.poll(() => win.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(rgb);
}

let app: ElectronApplication;
let win: Page;
test.beforeAll(async () => {
  ({ app, win } = await showUp({ width: 1280, height: 800 }, { DRASHTI_DIAGNOSTICS: '1' }));
  await win.emulateMedia({ reducedMotion: 'reduce' });
});
test.afterAll(async () => {
  await app.close();
});

/** At rest: no movement, no tooltip, the pointer away. */
async function still(page: Page): Promise<void> {
  if (!(await page.evaluate(() => 'a31Still' in globalThis))) {
    const style = await page.addStyleTag({
      content:
        '*, *::before, *::after { transition: none !important; } [role="tooltip"] { visibility: hidden !important; }',
    });
    await style.evaluate((el) => {
      (el as HTMLElement).id = 'a31-still';
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => Object.assign(globalThis, { a31Still: true }));
  }
  await kitIn(page);
  await page.mouse.move(1, 1);
  await page.evaluate(async () => {
    const until = performance.now() + 2000;
    while (
      performance.now() < until &&
      document
        .getAnimations()
        .some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
    )
      await new Promise((next) => requestAnimationFrame(next));
  });
}
const zoomTo = (page: Page, factor: number) =>
  app.evaluate(
    ({ BrowserWindow }, { url, factor }) => {
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL() === url) w.webContents.setZoomFactor(factor);
    },
    { url: page.url(), factor },
  );

/** The keyboard's ring on each kind of control these eyes have not met yet. */
const ringsRead: string[] = [];
async function rings(
  page: Page,
  cdp: CDPSession,
  root: string,
  met: Set<string>,
  rest: Decoded,
): Promise<string[]> {
  const kinds = (await kindsOn(page, root)).filter(
    (k) => !k.off && !met.has(k.kind) && !CHAT_POP.test(k.name),
  );
  if (kinds.length === 0) return [];
  const contrast = await page.evaluate(() => matchMedia('(forced-colors: active)').matches);
  const read = await ringsAtOnce(page, cdp, kinds, rest);
  for (const k of kinds) met.add(k.kind);
  const out: string[] = [];
  for (let ring of read) {
    const testid = ring.name.split(' ')[0] ?? '';
    const enough = contrast ? 0.9 : ringLeast(testid);
    // It had the keyboard already, or stands half out of its list's sight: the keyboard itself is put on it, and shown.
    if (ring.share < enough) ring = { ...ring, ...(await ringSeen(page, await thingOf(page, ring.n))) };
    const line = `${ring.share.toFixed(2)} at ${ring.best.toFixed(1)}  ${ring.name}`;
    ringsRead.push(`${root}  ${line}`);
    if (ring.share >= enough) continue;
    const picture = `ring-${String(ringsRead.length)}.png`;
    writeFileSync(join(OUT, picture), ring.picture);
    out.push(`the keyboard on ${ring.name} is hardly seen: ${line} (${picture})`);
  }
  if (read.length < kinds.length)
    out.push(`${String(kinds.length - read.length)} of ${String(kinds.length)} rings could not be read`);
  return out;
}

/** Each window as small as it goes. */
const leastSize = (page: Page) =>
  app.evaluate(({ BrowserWindow }, url) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL() === url);
    if (!w) throw new Error(`No window shows ${url}`);
    const [width = 0, height = 0] = w.getMinimumSize();
    // The list of the interface's parts, which no volunteer opens, has none.
    if (width > 0 && height > 0) w.setSize(width, height);
    return w.getSize();
  }, page.url());

async function see(way: Way, page: Page, cdp: CDPSession, on: boolean): Promise<void> {
  if (way.small && page === win)
    await sizeOperatorWindow(app, win, on ? { width: 1024, height: 640 } : { width: 1280, height: 800 });
  else if (way.small && on) {
    const [width = 0] = await leastSize(page);
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(width);
  }
  if (way.zoom) {
    await zoomTo(page, on ? way.zoom : 1);
    const full = await page.evaluate(() => outerWidth);
    await expect
      .poll(() => page.evaluate(() => innerWidth))
      [on ? 'toBeLessThanOrEqual' : 'toBeGreaterThan'](on ? full / way.zoom + 2 : full * 0.9);
  }
  await page.emulateMedia({
    reducedMotion: 'reduce',
    ...(on ? way.media : { forcedColors: null, contrast: null, colorScheme: null }),
  });
  // Last: Playwright sends every feature it knows anew, and does not know this one.
  if (way.features && on)
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, ...way.features],
    });
  if (way.eyes) await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: on ? way.eyes : 'none' });
  // The page itself must say that it is so: a way that never took would find no fault.
  const asks = [
    ...Object.entries(way.media ?? {}).map(([name, value]) => [
      name
        .replace(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`)
        .replace(/^(contrast|color-scheme)$/u, 'prefers-$1'),
      String(value),
    ]),
    ...(way.features ?? []).map(({ name, value }) => [name, value]),
  ].map(([name, value]) => `(${name}: ${value})`);
  if (on)
    for (const asked of asks)
      if (!(await page.evaluate((asked) => matchMedia(asked).matches, asked)))
        throw new Error(`The page does not know that it is ${asked}.`);
}

/** A session of the browser's own tools with this page, for as long as `use` takes. */
async function tools<T>(page: Page, use: (cdp: CDPSession) => Promise<T>): Promise<T> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  return use(cdp).finally(() => cdp.detach().catch(() => undefined));
}
const kept = (name: string) => join(OUT, name.replace(/[^\p{L}\p{N}.]+/gu, '-').slice(0, 120));

const eyes = ways.filter((way) => way.zoom === undefined && !way.small);
if (eyes.length > 0)
  test('every place, every way of seeing it', async () => {
    const met = new Map(eyes.map((way) => [way.name, new Set<string>()]));
    let read = 0;
    const walk: Walk = new Walk(app, win, async ({ page, root, key }) => {
      await still(page);
      await tools(page, async (cdp) => {
        for (const way of eyes) {
          const say = (lines: string[]) => {
            for (const line of lines) walk.bad(`${key}, ${way.name}`, line);
          };
          await see(way, page, cdp, true);
          await still(page);
          const shown = await windowPicture(page);
          writeFileSync(kept(`${way.name} ${key}.png`), shown);
          const { faint, words } = await faintWords(page, root, decodePng(shown));
          read += words;
          // Zoom's window is one picture (what it is to be, a screen reader's walk below asks): no words, none faint.
          if (words > 0 || !key.startsWith('window zoom')) say(faint.map((f) => `too faint: ${f}`));
          say(await wordsOnWords(page));
          say(await rings(page, cdp, root, met.get(way.name) ?? new Set(), decodePng(shown)));
          await see(way, page, cdp, false);
        }
      });
      for (const line of await hardlyNamed(page, root)) walk.bad(key, `hardly any of its name: ${line}`);
    });
    try {
      await walk.everywhere('ways', OUT);
    } finally {
      writeFileSync(join(OUT, 'rings.txt'), `${ringsRead.join('\n')}\n`);
      console.log(`${String(read)} lines of words, ${String(ringsRead.length)} rings`);
    }
  });

for (const way of ways.filter((way) => !eyes.includes(way)))
  test(`every place, ${way.name}`, async () => {
    // Set before anything opens, as on that person's computer; a window of its own takes it as it opens.
    await tools(win, (cdp) => see(way, win, cdp, true));
    const walk: Walk = new Walk(app, win, async ({ page, root, key }) => {
      if (page !== win) await tools(page, (cdp) => see(way, page, cdp, true));
      await still(page);
      writeFileSync(kept(`${way.name} ${key}.png`), await windowPicture(page));
      for (const line of await wordsOnWords(page)) walk.bad(key, line);
      for (const line of await hardlyNamed(page, root)) walk.bad(key, `hardly any of its name: ${line}`);
      // Zoom's window is one picture, with nothing to press.
      if (!key.startsWith('window zoom'))
        for (const line of await outOfReach(page, root)) walk.bad(key, `cannot be come to: ${line}`);
      // A window of its own has a least size, and at 200 % this one would be half of it: "small" looks at those.
      if (root === '#root' || (!way.small && page !== win)) return;
      for (const line of await problemsNow(page.locator(root).last(), ['access-table']))
        // The window's three columns keep their least width and scroll, each its own way, and what they
        // hold may be taller than they are (a11y-display.spec.ts). A row lies under its own keys. Today's greeting
        // has tall letters in a box as high as they, not as its line: the pictures were looked at.
        if (
          page !== win ||
          !/^the window scrolls sideways|(tool-slot-[\w-]+|today|sabha-flow|library-sheet) is not whole|presentation-row and button row-delete|h2 “જય સ્વામિનારાયણ”.* lie over each other/u.test(
            line,
          )
        )
          walk.bad(key, `does not fit: ${line}`);
    });
    await walk.everywhere(way.name, OUT).finally(() => tools(win, (cdp) => see(way, win, cdp, false)));
  });

test('every place, what a screen reader is told of it', async () => {
  const walk: Walk = new Walk(app, win, async ({ page, key }) => {
    const lines = await told(page);
    // Zoom's window is one picture and nothing else (zoom/main.tsx): right only while it is that, and has a name.
    const [, picture] = lines;
    const onlyPicture =
      key.startsWith('window zoom') &&
      lines.length === 2 &&
      picture?.role === 'Video' &&
      picture.name.trim() !== '';
    if (lines.length < 5 && !onlyPicture)
      walk.bad(key, `a screen reader is told of ${String(lines.length)} things only`);
    writeFileSync(kept(`told ${key}.txt`), lines.map((t) => `${t.role} “${t.name}” ${t.states}`).join('\n'));
    for (const line of wrongNames(lines)) walk.bad(key, line);
  });
  await walk.everywhere('reader', OUT);
});

/*
 * A walk is as long as A31_MINUTES, and each begins at the same room: the last ones, the slide editor's, had no time left.
 * From the room the reader's walk was in when it stopped, each is gone through here to open all it has, for as long as
 * that takes (hard-everyone-met reads what was met).
 */
test('the rooms the reader’s walk had no time for: everything in them opens and closes', async () => {
  const walk: Walk = new Walk(app, win, () => Promise.resolve(), {
    minutes: 25,
    rooms: (names) => roomsNotEnded(names, join(OUT, 'reader.txt')),
  });
  await walk.everywhere('rest', OUT);
});

test('every place, with a person’s own words in every script', async () => {
  const known = new Set<string>();
  let looked = 0;
  const walk: Walk = new Walk(app, win, async ({ page, root, key }) => {
    await still(page);
    const { own, wrongWay } = await ownWords(page, root, known);
    for (const field of wrongWay)
      walk.bad(key, `words from right to left would be written the wrong way in ${field}`);
    looked += own.length;
    if (own.length === 0) return;
    const fit = () => problemsNow(page.locator(root).last(), ['access-table']);
    const before = await fit();
    for (const [script, words] of [
      ...Object.entries(SCRIPTS).map(([name, { words }]) => [name, words] as const),
      ['One long word', 'Placeholder'.padEnd(NAME_MAX, 'word')] as const,
    ]) {
      await inTheirPlace(page, own, words);
      for (const { n, name } of own)
        for (const line of faultsIn(name, script, {
          ...(await seenAs(page, `[data-a31-own="${n}"]`, words)),
          // Cut with "…", rightly; whether it is cut well is asked of the whole place.
          outside: [],
        }))
          walk.bad(key, line);
      for (const line of (await fit()).filter((l) => !before.includes(l)))
        walk.bad(key, `${script}: does not fit: ${line}`);
      if (script === 'One long word') writeFileSync(kept(`long ${key}.png`), await windowPicture(page));
      await inTheirPlace(page, own, null);
    }
  });
  await walk.everywhere('scripts', OUT);
  expect(looked, 'words of a person’s own met').toBeGreaterThan(0);
});

/*
 * Many colours to a turn: a place is looked at only for kinds of words and controls no earlier place had, for a kind is
 * drawn from the colour alone. Each colour's picture at rest gives its words, and a few more its rings.
 */
test('the colours, many at once', async () => {
  const ids = colours();
  const met = { words: new Set<string>(), controls: new Map<string, Set<string>>() };
  // Simple Mode's controls are looked at anew: the same button stands on another ground there.
  const had = (id: string, simple: boolean) => {
    const its = `${id} ${String(simple)}`;
    const kinds = met.controls.get(its) ?? new Set<string>();
    met.controls.set(its, kinds);
    return kinds;
  };
  let read = 0;
  const walk: Walk = new Walk(app, win, async ({ page, root, key, trail }) => {
    // Simple Mode is left for each colour, and what is open over it goes: its own window is looked at, no more.
    const simple = trail.startsWith('Simple');
    if (simple && root !== '#root') return;
    await still(page);
    const newWords = (await wordKinds(page, root)).filter((k) => !met.words.has(k));
    const first = had(ids[0] ?? '', simple);
    const newControls = (await kindsOn(page, root)).some((k) => !k.off && !first.has(k.kind));
    if (newWords.length === 0 && !newControls) return;
    for (const k of newWords) met.words.add(k);
    await tools(page, async (cdp) => {
      for (const id of ids) {
        await chooseColour(id, simple);
        await still(page);
        const rest = decodePng(await windowPicture(page));
        const { faint, words } = await faintWords(page, root, rest);
        read += words;
        for (const f of faint) walk.bad(`${key}, ${id}`, `too faint: ${f}`);
        for (const line of await rings(page, cdp, root, had(id, simple), rest))
          walk.bad(`${key}, ${id}`, line);
      }
    });
  });
  try {
    await walk.everywhere(`colours ${ids.join(' ')}`, OUT);
  } finally {
    writeFileSync(join(OUT, 'rings.txt'), `${ringsRead.join('\n')}\n`);
    console.log(
      `${String(ids.length)} colours, ${String(read)} lines of words, ${String(ringsRead.length)} rings`,
    );
  }
  expect(Math.min(read, ringsRead.length), 'words and rings read').toBeGreaterThan(ids.length * 20);
});

/*
 * One room, for a kind is drawn from the colour alone: Pro Mode, or with A31_ROOM=parts the list of the interface's parts,
 * which has every button in each size, and switched off.
 */
/**
 * By design: Audience and Stage stand still under a press, for they change the hall (SWITCH_STILL). Simple Mode takes two
 * presses: the knob beside it leans, one press alone is answered in words, and it is never switched off.
 */
const STAND_STILL = /^(switch-audience|switch-stage|simple-mode-switch) /u;
test('a button pressed, lit and switched off, in every colour', async () => {
  const ids = colours();
  test.setTimeout(900_000);
  const parts = process.env['A31_ROOM'] === 'parts';
  if (parts) await chooseMenuItem(app, 'component-gallery');
  const page = parts ? await windowShowing(app, (p) => p.url().includes('gallery.html'), 'the parts') : win;
  await still(page);
  const faults: string[] = [];
  const read: string[] = [];
  await tools(page, async (cdp) => {
    for (const id of ids) {
      await chooseColour(id, false);
      await still(page);
      for (const kind of (await kindsOn(page, '#root')).filter((k) => k.button)) {
        const seen = await statesOf(page, cdp, kind);
        if (!seen) faults.push(`${id}: ${kind.name} is no longer there, or in no sight`);
        for (const [state, share] of Object.entries(seen ?? {}) as [string, number][]) {
          read.push(`${id} ${state} ${(share * 100).toFixed(1)}  ${kind.name}`);
          if (STAND_STILL.test(kind.name) && state !== 'lit') continue;
          if (share < 0.03)
            faults.push(`${id}: ${kind.name} looks the same ${state} or not (${(share * 100).toFixed(1)} %)`);
        }
      }
      writeFileSync(join(OUT, 'states.txt'), `${read.join('\n')}\n\n${faults.join('\n')}\n`);
      console.log(`${id}: ${String(read.length)} looks, ${String(faults.length)} faults`);
    }
  });
  expect(faults).toEqual([]);
  expect(read.length, 'looks read').toBeGreaterThan(ids.length * 10);
});

/* The looks above are told to Chromium. Here a real mouse goes down on one button of each kind: it sinks, and is heard. */
const PRESSED = {
  'a key': 'show-next',
  'a round key': 'playlist-view',
  'a tool': 'tool-rail-audio',
  'a switch': 'switch-audience',
};
test('a real press arrives on each kind of button, and is seen to', async () => {
  await still(win);
  for (const [kind, testId] of Object.entries(PRESSED)) {
    const button = win.getByTestId(testId).first();
    await button.scrollIntoViewIfNeeded();
    // Heard, and kept from doing its work: nothing goes on the screens here.
    await button.evaluate((el) => {
      addEventListener(
        'click',
        (e) => {
          if (!el.contains(e.target as Node)) return;
          e.stopImmediatePropagation();
          e.preventDefault();
          el.toggleAttribute('data-a31-heard', true);
        },
        { capture: true, once: true },
      );
    });
    const look = () => button.evaluate((el) => getComputedStyle(el).boxShadow);
    const is = (state: string) => button.evaluate((el, state) => el.matches(state), state);
    const box = await button.boundingBox();
    if (!box) throw new Error(`${kind} (${testId}) is not in sight.`);
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => is(':hover'), `${kind}: pointed at`).toBe(true);
    const up = await look();
    await win.mouse.down();
    await expect.poll(() => is(':active'), `${kind}: down`).toBe(true);
    // Audience and Stage stand still as they are pressed: they change the hall (ui/movement/motion.css, SWITCH_STILL).
    if (kind !== 'a switch') await expect.poll(look, `${kind}: seen to go down`).not.toBe(up);
    await win.mouse.up();
    await expect(button, `${kind}: heard`).toHaveAttribute('data-a31-heard', '');
  }
});
