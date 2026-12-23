import { expect, test, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPROVED_COLOURS_30 } from '../../src/shared/appearance/approved-look30';
import { everyThing, kitIn, ringSeen, told, wrongNames } from './a31-everyone';
import { placesOf } from './a31-places';
import { faintWords, kindsOn, outOfReach, statesOf, windowPicture, wordsOnWords } from './a31-seen';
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
import { sizeOperatorWindow } from './window-size';

/*
 * Every place of Drashti (a31-places.ts) as every person sees it (alpha.31, the hard tests of 23 Dec 2026).
 *
 * "Every way of seeing": the text at 200 % and 400 %, a contrast theme, more contrast, less transparency, and as a
 * person who does not tell red, green or blue apart, or tells no colour at all, sees it. Every word is read from the
 * picture, every control must be come to, nothing may be cut, the keyboard's place must show.
 *
 * "Every colour": all 55 colours, in every place: words, the keyboard's ring, a press seen, and a button that cannot be
 * pressed told apart.
 *   A31_WAYS=zoom2,zoom4,...   A31_COLOURS=all | s76,s79   A31_PLACES=Pro,library   A31_SEED=7 (which colours, not all)
 */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'a31-places');
const only = process.env['A31_PLACES']?.split(',');
const SEED = Number(process.env['A31_SEED'] ?? '7');

interface Way {
  name: string;
  zoom?: number;
  media?: Parameters<Page['emulateMedia']>[0];
  features?: { name: string; value: string }[];
  eyes?: 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';
}
const WAYS: Way[] = [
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
      // As a new install starts. The tests' own start is calm: nothing moves there, asked for or not.
      DRASHTI_TEST_MOTION_AT_START: 'lively',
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
    if (!thing) continue;
    let seen = await ringSeen(page, thing);
    // In a contrast theme most things have a line round them already, and the ring is partly on it.
    const enough = (await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) ? 0.6 : 0.9;
    if (seen && seen.share < enough) {
      await letTimePass(page, 500, 'the ring is at rest');
      seen = await ringSeen(page, thing);
    }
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

async function see(way: Way, page: Page, cdp: CDPSession, on: boolean): Promise<void> {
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
        const { faint, words } = await faintWords(page, root);
        read += words;
        seen += 1;
        say(faint.map((f) => `too faint: ${f}`));
        say(await wordsOnWords(page));
        writeFileSync(
          join(OUT, `${way.name}-${place.name}.png`.replace(/[ ,]+/gu, '-')),
          await windowPicture(page),
        );
        if (way.zoom) {
          say((await outOfReach(page, root)).map((o) => `cannot be come to: ${o}`));
          if (root !== '#root')
            say(
              (await problemsNow(page.locator(root).last(), ['access-table']))
                // The window's three columns keep their least width, and the window scrolls (a11y-display.spec.ts).
                .filter(
                  (p) =>
                    page !== win ||
                    // The Library's drawer is as tall as the window's page, and a row lies under its own keys.
                    !/^the window scrolls sideways|library-sheet is not whole|presentation-row and button row-delete/u.test(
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
    console.log(
      `${way.name}: ${String(seen)} places, ${String(read)} lines of words, ${String(ringsRead)} rings, ${String(faults.length)} faults`,
    );
    expect(faults).toEqual([]);
    expect(seen, 'places looked at').toBeGreaterThan(0);
  });

test('every place opened and left with reduced motion: nothing moves', async () => {
  test.setTimeout(600_000);
  await win.evaluate(() => {
    document.getElementById('a31-still')?.remove();
    delete (globalThis as { a31Still?: boolean }).a31Still;
  });
  /** Every frame, what is on its way there: a fade is not a movement, anything that changes where or how large is. */
  const watch = (page: Page) =>
    page.evaluate(() => {
      const g = globalThis as { a31Moves?: Set<string> };
      if (g.a31Moves) return;
      const moves = (g.a31Moves = new Set<string>());
      const MOVES =
        /^(transform|translate|scale|rotate|left|top|right|bottom|inset.*|width|height|margin.*|clipPath|filter|backdropFilter|offset.*|backgroundPosition.*|strokeDash.*|gridTemplate.*|flex.*)$/u;
      const look = () => {
        for (const a of document.getAnimations()) {
          if (a.playState !== 'running' || !(a.effect instanceof KeyframeEffect)) continue;
          const { duration, iterations } = a.effect.getComputedTiming();
          if (typeof duration === 'number' && duration <= 1 && iterations !== Infinity) continue;
          const at = a.effect.target;
          if (at?.closest('[data-a11y-picture], [data-testid="scene"]')) continue;
          const what = [
            ...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((n) => MOVES.test(n)))),
          ];
          if (what.length > 0)
            moves.add(
              `${at?.closest('[data-testid]')?.getAttribute('data-testid') ?? at?.tagName ?? '?'} ${(at?.getAttribute('class') ?? '').slice(0, 40)} ${what.join(' ')} ${String(duration)} ms ${a instanceof CSSAnimation ? a.animationName : a.constructor.name}`,
            );
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  const moved = (page: Page) =>
    page.evaluate(() => {
      const g = globalThis as { a31Moves?: Set<string> };
      if (!g.a31Moves) throw new Error('Nobody watched this page.');
      const all = [...g.a31Moves];
      g.a31Moves.clear();
      return all;
    });
  await watch(win);
  /** A thing of the test's own that moves is seen by the watch: else its silence says nothing. */
  const watched = async (page: Page) => {
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    const all = await moved(page);
    await page.evaluate(async () => {
      const thing = document.body.appendChild(document.createElement('i'));
      thing.dataset['testid'] = 'a31-moves';
      await thing.animate([{ transform: 'none' }, { transform: 'translateX(9px)' }], 200).finished;
      thing.remove();
    });
    expect(
      (await moved(page)).filter((m) => m.startsWith('a31-moves')),
      'the watch sees',
    ).toHaveLength(1);
    return all;
  };
  const places = placesOf(app, win).filter((place) => !only || only.includes(place.name));
  // Without the person's wish the app does move: the same places, or the test would pass where nothing ever moves.
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  let free = 0;
  for (const place of places.slice(0, 4)) {
    await place.go();
    free += (await moved(win)).length;
    await place.back();
    free += (await moved(win)).length;
  }
  console.log(
    `${String(free)} movements in ${String(Math.min(4, places.length))} places with movement allowed`,
  );
  expect(free, 'movements with movement allowed').toBeGreaterThan(0);
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await letTimePass(win, 1000, 'what began before has ended');
  await moved(win);
  const faults: string[] = [];
  let pointed = 0;
  for (const place of places) {
    const { page } = await place.go();
    if (page !== win) {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await watch(page);
    }
    // Something in it is pointed at, each kind once: an answer to the pointer is a movement too.
    for (const kind of (await kindsOn(page, 'body')).slice(0, 12))
      await page
        .locator(`[data-a31-kind="${kind.n}"]`)
        .first()
        .hover({ timeout: 1000 })
        .then(() => (pointed += 1))
        .catch(() => undefined);
    faults.push(...(await watched(page)).map((m) => `${place.name}: ${m}`));
    await place.back();
    faults.push(...(await moved(win)).map((m) => `${place.name}, left: ${m}`));
  }
  writeFileSync(join(OUT, 'moves.txt'), `${faults.join('\n')}\n`);
  console.log(
    `${String(places.length)} places, ${String(pointed)} controls pointed at, ${String(faults.length)} movements`,
  );
  expect(pointed).toBeGreaterThan(places.length);
  expect(faults).toEqual([]);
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
  for (const place of placesOf(app, win)) {
    if (only && !only.includes(place.name)) continue;
    try {
      const { page, root } = await place.go();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const simple = place.name.startsWith('Simple');
      for (const id of ids) {
        const say = (line: string) => faults.push(`${place.name}, ${id}: ${line}`);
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
        await expect
          .poll(() => win.evaluate(() => getComputedStyle(document.body).backgroundColor))
          .toBe(rgb);
        await still(page);
        const { faint, words } = await faintWords(page, root);
        for (const line of await wordsOnWords(page)) say(line);
        read += words;
        for (const f of faint) say(`too faint: ${f}`);
        for (const line of await rings(page, root, known.get(id))) say(line);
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
  }
  writeFileSync(join(OUT, 'colours.txt'), `${faults.join('\n')}\n`);
  console.log(
    `${String(ids.length)} colours, ${String(read)} lines of words, ${String(looked)} kinds of control (${String(small)} could not be read), ${String(ringsRead)} rings, ${String(faults.length)} faults`,
  );
  expect(faults).toEqual([]);
  expect(looked, 'controls looked at').toBeGreaterThan(small);
});
