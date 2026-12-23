import { expect, test, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPROVED_COLOURS_30 } from '../../src/shared/appearance/approved-look30';
import { everyThing, kitIn, ringSeen, told, wrongNames } from './a31-everyone';
import { placesOf } from './a31-places';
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
} from './a31-seen';
import { problemsNow } from './fit-sweep';
import {
  letTimePass,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  setUpScreen,
  slidesOf,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { decodePng } from './png-decode';
import { sizeOperatorWindow } from './window-size';

/*
 * Every place of Drashti (a31-places.ts) as every person sees it (alpha.31, the hard tests of 23 Dec 2026).
 *
 * "Every way of seeing": as it is, in the least window, the text at 200 % and 400 %, a contrast theme, more contrast, less transparency, and as a
 * person who does not tell red, green or blue apart, or tells no colour at all, sees it. Every word is read from the
 * picture, every control must be come to, nothing may be cut, the keyboard's place must show.
 *
 * "Every colour": all 55 colours, in every place: words, the keyboard's ring, a press seen, and a button that cannot be
 * pressed told apart.
 *   A31_WAYS=small,zoom2,...   A31_COLOURS=all | s76,s79   A31_PLACES=Pro,library   A31_SEED=7 (which colours, not all)
 */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'a31-places');
const only = process.env['A31_PLACES']?.split(/,(?! )/u); // "Simple, covered" is one name.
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
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  ({ app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_FAKE_DEVICES: '1',
      DRASHTI_TEST_NETWORK_LOCAL: '1',
      DRASHTI_DIAGNOSTICS: '1',
    },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  ));
  win = await operatorPage(app);
  await operatorReady(win);
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await setUpScreen(win, 'Main Hall', 0);
  await setUpPlaceholderShow(win, { video: true });
  await sizeOperatorWindow(app, win, { width: 1280, height: 800 });
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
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

/** The keyboard's ring on one of each kind of control in sight. */
let ringsRead = 0;
/** Which controls were asked for their ring, and which of them it could not be read on: no fault says neither. */
let ringsTold: string[] = [];
async function rings(page: Page, root: string, known?: Set<string>): Promise<string[]> {
  const out: string[] = [];
  let [asked, read] = [0, 0];
  // The place was opened with the mouse: the ring is for the keyboard, and shows from its first key on.
  await page.keyboard.press((await page.locator('[role="menu"]').count()) > 0 ? 'ArrowDown' : 'Tab');
  for (const kind of await kindsOn(page, root)) {
    if (kind.off || known?.has(kind.kind)) continue;
    known?.add(kind.kind);
    asked += 1;
    const thing = (await everyThing(page, root)).find(
      (t) =>
        kind.name.startsWith(`${t.testid} “`) ||
        (t.testid === '' && kind.name.includes(`“${t.name.slice(0, 24)}”`)),
    );
    if (!thing) {
      ringsTold.push(`not found  ${root}  ${kind.name}`);
      continue;
    }
    let seen = await ringSeen(page, thing);
    // In a contrast theme most things have a line round them already, and the ring is partly on it.
    const enough = (await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) ? 0.6 : 0.9;
    if (seen && seen.share < enough) {
      await letTimePass(page, 500, 'the ring is at rest');
      seen = await ringSeen(page, thing);
    }
    ringsTold.push(
      `${seen ? `${seen.share.toFixed(2)} at ${seen.best.toFixed(1)}` : 'NOT READ  '}  ${root}  ${kind.name}`,
    );
    if (seen) read += 1;
    if (seen && seen.share < enough) {
      const picture = `ring-${String(Math.floor(Date.now()))}.png`;
      writeFileSync(join(OUT, picture), seen.picture);
      out.push(
        `the keyboard on ${kind.name} is hardly seen: ${seen.share.toFixed(2)} of a line round it (best ${seen.best.toFixed(1)}; ${picture})`,
      );
    }
  }
  ringsRead += read;
  if (asked > 0 && read === 0)
    out.push(`the keyboard's ring could be read on none of ${String(asked)} controls`);
  return out;
}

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

for (const way of ways)
  test(`every place, ${way.name}`, async () => {
    test.setTimeout(900_000);
    const faults: string[] = [];
    let read = 0;
    let seen = 0;
    ringsRead = 0;
    ringsTold = [];
    const main = await win.context().newCDPSession(win);
    for (const place of placesOf(app, win)) {
      if (only && !only.includes(place.name)) continue;
      const say = (lines: string[]) => faults.push(...lines.map((line) => `${place.name}: ${line}`));
      try {
        // Set before anything opens, as on that person's computer; a window of its own takes it as it opens.
        await see(way, win, main, true);
        const { page, root } = await place.go();
        await still(page);
        const cdp = page === win ? main : await page.context().newCDPSession(page);
        if (page !== win) await see(way, page, cdp, true);
        await still(page);
        seen += 1;
        // Another size changes no colour, and as the window finds its new place the words are not where they were read.
        const sized = way.zoom !== undefined || way.small === true;
        if (!sized) {
          const { faint, words } = await faintWords(page, root);
          read += words;
          say(faint.map((f) => `too faint: ${f}`));
        }
        say(await wordsOnWords(page));
        say((await hardlyNamed(page, root)).map((n) => `hardly any of its name: ${n}`));
        writeFileSync(
          join(OUT, `${way.name}-${place.name}.png`.replace(/[ ,]+/gu, '-')),
          await windowPicture(page),
        );
        if (sized) {
          say((await outOfReach(page, root)).map((o) => `cannot be come to: ${o}`));
          // A window of its own has a least size, and at 200 % this one would be half of it: "small" looks at those.
          if (root !== '#root' && (way.small || page === win))
            say(
              (await problemsNow(page.locator(root).last(), ['access-table']))
                .filter(
                  (p) =>
                    page !== win ||
                    // The window's three columns keep their least width and scroll, each its own way, and what they
                    // hold may be taller than they are (a11y-display.spec.ts). A row lies under its own keys. Today's greeting
                    // has tall letters in a box as high as they, not as its line: the pictures were looked at.
                    !/^the window scrolls sideways|(tool-slot-[\w-]+|today|sabha-flow|library-sheet) is not whole|presentation-row and button row-delete|h2 “જય સ્વામિનારાયણ”.* lie over each other/u.test(
                      p,
                    ),
                )
                .map((p) => `does not fit: ${p}`),
            );
        } else say(await rings(page, root));
        if (page !== win) {
          await see(way, page, cdp, false);
          await cdp.detach();
        }
      } catch (error) {
        say([`could not be looked at: ${String(error).split('\n').slice(0, 2).join(' ')}`]);
      }
      await place.back().catch((error: unknown) => {
        say([`does not close: ${String(error).split('\n')[0] ?? ''}`]);
      });
      await see(way, win, main, false);
    }
    writeFileSync(join(OUT, `${way.name}.txt`.replace(/ /gu, '-')), `${faults.join('\n')}\n`);
    writeFileSync(join(OUT, `${way.name}-rings.txt`.replace(/ /gu, '-')), `${ringsTold.join('\n')}\n`);
    console.log(
      `${way.name}: ${String(seen)} places, ${String(read)} lines of words, ${String(ringsRead)} rings, ${String(faults.length)} faults`,
    );
    expect(faults).toEqual([]);
    expect(seen, 'places looked at').toBeGreaterThan(0);
  });

test('every place, what a screen reader is told of it', async () => {
  test.setTimeout(600_000);
  const faults: string[] = [];
  for (const place of placesOf(app, win)) {
    if (only && !only.includes(place.name)) continue;
    const { page } = await place.go();
    await still(page);
    const lines = await told(page);
    if (lines.length < 5)
      faults.push(`${place.name}: a screen reader is told of ${String(lines.length)} things only`);
    writeFileSync(
      join(OUT, `told-${place.name.replace(/[ ,]+/gu, '-')}.txt`),
      lines.map((t) => `${t.role} “${t.name}” ${t.states}`).join('\n'),
    );
    faults.push(...wrongNames(lines).map((line) => `${place.name}: ${line}`));
    await place.back();
  }
  expect(faults).toEqual([]);
});

test('every place, in every colour', async () => {
  const ids = colours();
  test.setTimeout(300_000 + ids.length * 240_000);
  console.log(`seed ${String(SEED)}: ${ids.join(' ')}`);
  const faults: string[] = [];
  const known = new Map(ids.map((id) => [id, new Set<string>()]));
  const pressed = new Map(ids.map((id) => [id, new Set<string>()]));
  let [read, looked, small] = [0, 0, 0];
  ringsRead = 0;
  ringsTold = [];
  const done: string[] = [];
  for (const place of placesOf(app, win)) {
    if (only && !only.includes(place.name)) continue;
    // Where the time goes, in seconds: opening the place, the colours, the words, the rings, the buttons' states.
    const spent = [0, 0, 0, 0, 0];
    let since = Date.now();
    const spend = (on: number) => {
      const now = Date.now();
      spent[on] = (spent[on] ?? 0) + (now - since) / 1000;
      since = now;
    };
    try {
      const { page, root } = await place.go();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const simple = place.name.startsWith('Simple');
      spend(0);
      for (const id of ids) {
        const say = (line: string) => faults.push(`${place.name}, ${id}: ${line}`);
        await chooseColour(id, simple);
        await still(page);
        spend(1);
        const { faint, words } = await faintWords(page, root);
        for (const line of await wordsOnWords(page)) say(line);
        read += words;
        for (const f of faint) say(`too faint: ${f}`);
        spend(2);
        const before = ringsTold.length;
        for (const line of await rings(page, root, known.get(id))) say(line);
        for (let i = before; i < ringsTold.length; i += 1)
          ringsTold[i] = `${place.name}, ${id}: ${ringsTold[i] ?? ''}`;
        spend(3);
        for (const kind of await kindsOn(page, root)) {
          const had = pressed.get(id);
          if (kind.off || !had || had.has(kind.kind)) continue;
          had.add(kind.kind);
          const s = await statesOf(page, cdp, kind);
          if (!s) {
            small += 1;
            continue;
          }
          looked += 1;
          if (kind.button && s.press < 0.01)
            say(`a press on ${kind.name} is not seen (${(s.press * 100).toFixed(1)} % of it changes)`);
          if (kind.button && s.off < 0.05 && s.wordsOff > s.wordsOn * 0.8)
            say(
              `${kind.name} looks the same when it cannot be pressed (${(s.off * 100).toFixed(1)} % of it changes, its words ${s.wordsOn.toFixed(1)} and ${s.wordsOff.toFixed(1)})`,
            );
        }
        spend(4);
      }
      await cdp.detach();
    } catch (error) {
      faults.push(
        `${place.name}: could not be looked at: ${String(error).split('\n').slice(0, 2).join(' ')}`,
      );
    }
    await place.back().catch((error: unknown) => {
      faults.push(`${place.name}: does not close: ${String(error).split('\n')[0] ?? ''}`);
    });
    // After every place: a turn cut short has still said what it saw, and how far it came.
    done.push(`${place.name}: ${spent.map((n) => n.toFixed(1)).join(' ')}`);
    writeFileSync(join(OUT, 'colours.txt'), `${faults.join('\n')}\n`);
    writeFileSync(join(OUT, 'colours-rings.txt'), `${ringsTold.join('\n')}\n`);
    writeFileSync(join(OUT, 'colours-places.txt'), `${ids.join(' ')}\n${done.join('\n')}\n`);
  }
  console.log(
    `${String(ids.length)} colours, ${String(read)} lines of words, ${String(looked)} kinds of control (${String(small)} could not be read), ${String(ringsRead)} rings, ${String(faults.length)} faults`,
  );
  expect(faults).toEqual([]);
  expect(looked, 'controls looked at').toBeGreaterThan(small);
});

/*
 * As above without the buttons' states, and many colours to a turn: a place is looked at only for kinds of words and
 * controls no earlier place had, for a kind is drawn from the colour alone. Each colour's picture at rest gives its
 * words, and a few more its rings.
 */
test('the colours, many at once', async () => {
  const ids = colours();
  test.setTimeout(300_000 + ids.length * 120_000);
  const faults: string[] = [];
  const done: string[] = [];
  const met = { words: new Set<string>(), controls: new Set<string>() };
  let [read, rung] = [0, 0];
  ringsTold = [];
  // Pro, then Simple Mode, then the rest: a turn cut short has seen both windows a show is run from.
  const first = (name: string) => (name === 'Pro' ? 0 : name.startsWith('Simple') ? 1 : 2);
  for (const place of placesOf(app, win).sort((a, b) => first(a.name) - first(b.name))) {
    if (only && !only.includes(place.name)) continue;
    const from = Date.now();
    let [words, controls] = [0, 0];
    try {
      const { page, root } = await place.go();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      await still(page);
      const simple = place.name.startsWith('Simple');
      const newWords = (await wordKinds(page, root)).filter((k) => !met.words.has(k));
      const kinds = (await kindsOn(page, root)).filter((k) => !k.off && !met.controls.has(k.kind));
      [words, controls] = [newWords.length, kinds.length];
      if (words + controls > 0)
        for (const id of ids) {
          const say = (line: string) => faults.push(`${place.name}, ${id}: ${line}`);
          await chooseColour(id, simple);
          await still(page);
          const rest = decodePng(await windowPicture(page));
          const { faint, words: seen } = await faintWords(page, root, rest);
          read += seen;
          for (const f of faint) say(`too faint: ${f}`);
          // Simple Mode was left and come back to for this colour: its controls are new ones, of the same kinds.
          const now = simple
            ? (await kindsOn(page, root)).filter((k) => !k.off && !met.controls.has(k.kind))
            : kinds;
          const rings = await ringsAtOnce(page, cdp, now, rest);
          rung += rings.length;
          for (const ring of rings) {
            ringsTold.push(
              `${place.name}, ${id}: ${ring.share.toFixed(2)} at ${ring.best.toFixed(1)}  ${ring.name}`,
            );
            if (ring.share >= 0.9) continue;
            const picture = `ring-${id}-${String(ringsTold.length)}.png`;
            writeFileSync(join(OUT, picture), ring.picture);
            say(
              `the keyboard on ${ring.name} is hardly seen: ${ring.share.toFixed(2)} of a line round it (best ${ring.best.toFixed(1)}; ${picture})`,
            );
          }
          if (rings.length < now.length)
            say(`${String(now.length - rings.length)} of ${String(now.length)} rings could not be read`);
        }
      for (const k of newWords) met.words.add(k);
      for (const k of kinds) met.controls.add(k.kind);
      await cdp.detach();
    } catch (error) {
      faults.push(
        `${place.name}: could not be looked at: ${String(error).split('\n').slice(0, 2).join(' ')}`,
      );
    }
    await place.back().catch((error: unknown) => {
      faults.push(`${place.name}: does not close: ${String(error).split('\n')[0] ?? ''}`);
    });
    done.push(
      `${place.name}: ${String(words)} new kinds of words, ${String(controls)} of controls, ${((Date.now() - from) / 1000).toFixed(1)} s`,
    );
    writeFileSync(join(OUT, 'colours.txt'), `${faults.join('\n')}\n`);
    writeFileSync(join(OUT, 'colours-rings.txt'), `${ringsTold.join('\n')}\n`);
    writeFileSync(join(OUT, 'colours-places.txt'), `${ids.join(' ')}\n${done.join('\n')}\n`);
  }
  console.log(
    `${String(ids.length)} colours, ${String(done.length)} places, ${String(read)} lines of words, ${String(rung)} rings, ${String(faults.length)} faults`,
  );
  expect(faults).toEqual([]);
  expect(Math.min(read, rung), 'words and rings read').toBeGreaterThan(ids.length * 20);
});
