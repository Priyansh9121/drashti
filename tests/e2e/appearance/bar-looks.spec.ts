import { ACTIVE_APPEARANCES, DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, JSHandle, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  openLibrary,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  setUpScreen,
} from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { decodePng } from '../helpers/seeing/png-decode';
import { onWhatIsDrawn, withoutWords } from '../helpers/seeing/under-words';

/*
 * The bar of clears' own looks (alpha.24, the a25 list's items 28 and 33; operator/live/LayerBar.tsx). The Wallpaper and
 * Black-out retain their strong edge and invariant hover appearance in increased contrast:
 * at least 3:1 against what is round it (WCAG 1.4.11), in Depth (Follow the computer, light and dark, Pro and Simple
 * Mode) and in every appearance chosen by name; it was the appearance's divider, 1.17-1.49:1. And a show control's look
 * says what is up, so no button along the bar changes its look while it is pointed at, in any state: a lit Black-out
 * or Wallpaper brightened (brightness(1.1)), a lit clear, Clear all and Put it back took another fill or edge.
 * Placeholder slides only.
 */

/**
 * The covers' test ids, Pro Mode's and Simple Mode's. alpha.29 (lead-approved, 16 Dec, the ruling on a27-bar-centre :85
 * extended here): Pro Mode's arranged bar has no Wallpaper cover by design (design-zones/BUILD-SPEC.md 0a: "?, Help,
 * then Black-out in the end cell. Legacy and Simple retain Wallpaper"; LayerBar.tsx draws it outside the arrangement
 * only). Its Wallpaper is the left column's Wallpaper row (WallpaperRow.tsx), no cover, so Pro's cover is Black-out, and
 * the bar holding no Wallpaper is pinned wherever Pro's covers are read. Simple Mode keeps both.
 */
const COVERS = ['blackout-button'] as const;
const SIMPLE_COVERS = ['simple-wallpaper', 'simple-blackout'] as const;

/**
 * Every colour set chosen by name: the Console catalogue's sets, as the appearance menu lists them (lead-approved, 16
 * Dec, as appearance-professional reads them since a80e420e0). Choosing is by the catalogue now: the strict catalogue
 * service's choose() takes only the arrangement's own list (appearance-service.ts, bc490edcf), so the built-in list's
 * legacy combinations (Sinhasan and the rest, gone in alpha.31) are no longer chosen by name.
 */
const SETS = ACTIVE_APPEARANCES;

/** Pro Mode's arranged bar holds no Wallpaper cover (above). */
const noWallpaperInBar = (win: Page, where: string) =>
  expect(
    win.getByTestId('layer-bar').locator('[data-testid="wallpaper-button"]'),
    `${where}: no Wallpaper cover in Pro Mode's arranged bar`,
  ).toHaveCount(0);

/** A colour the page computed ("rgb(…)", "rgba(…)" or "color(srgb …)") as red, green and blue 0-255 and its alpha. */
function parse(colour: string): [number, number, number, number] {
  const srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/u.exec(colour);
  if (srgb) {
    const [r, g, b] = [srgb[1], srgb[2], srgb[3]].map((x) => Number(x) * 255);
    return [r ?? 0, g ?? 0, b ?? 0, srgb[4] === undefined ? 1 : Number(srgb[4])];
  }
  const rgb = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/u.exec(colour);
  if (!rgb) throw new Error(`a colour this spec cannot read: ${colour}`);
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
}

/** `top` drawn over the opaque `under`. */
function over(top: string, under: string): [number, number, number] {
  const [r, g, b, a] = parse(top);
  const [ur, ug, ub] = parse(under);
  return [r * a + ur * (1 - a), g * a + ug * (1 - a), b * a + ub * (1 - a)];
}

function luminance([r, g, b]: readonly number[]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r ?? 0) + 0.7152 * lin(g ?? 0) + 0.0722 * lin(b ?? 0);
}

/** WCAG's contrast ratio of two colours. */
function ratio(a: readonly number[], b: readonly number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** A button's edge and fill, and the first colour drawn under it (its bar's). */
const drawn = (button: Locator) =>
  button.evaluate((el) => {
    const own = getComputedStyle(el);
    let ground = '';
    for (let up = el.parentElement; up && ground === ''; up = up.parentElement) {
      const bg = getComputedStyle(up).backgroundColor;
      if (bg !== 'transparent' && !/^rgba\(.*, 0\)$/u.test(bg)) ground = bg;
    }
    return { edge: own.borderTopColor, fill: own.backgroundColor, ground };
  });

/**
 * How far a button stands out from what is round it: its edge's contrast with the bar under it, or its fill's if that
 * is more (a filled button is marked out by its fill).
 */
async function standsOut(button: Locator): Promise<{ edge: number; fill: number; colours: string }> {
  const d = await drawn(button);
  const ground = over(d.ground, 'rgb(0, 0, 0)');
  const g = `rgb(${ground.join(', ')})`;
  return {
    edge: ratio(over(d.edge, g), ground),
    fill: ratio(over(d.fill, g), ground),
    colours: `edge ${d.edge}, fill ${d.fill} on ${d.ground}`,
  };
}

/** The Wallpaper and Black-out off: each marked out at 3:1 at least, soft, so one run names every look that fails. */
async function coversStandOut(win: Page, ids: readonly string[], where: string): Promise<void> {
  for (const id of ids) {
    const cover = win.getByTestId(id);
    await expect(cover, `${where}: ${id} off`).toHaveAttribute('data-dimmed', 'true');
    const s = await standsOut(cover);
    expect
      .soft(Math.max(s.edge, s.fill), `${where}: ${id} off, its edge against the bar (${s.colours})`)
      .toBeGreaterThanOrEqual(3);
  }
}

const turnComputer = (app: ElectronApplication, source: 'light' | 'dark') =>
  app.evaluate(({ nativeTheme }, s) => {
    nativeTheme.themeSource = s;
  }, source);

test('in increased contrast, the Wallpaper and Black-out, off: an edge at 3:1 against the bar, in Depth light and dark (Pro and Simple Mode) and in every appearance chosen by name', async () => {
  // A second for each of the catalogue's sets on top of the 150 s (the built-in list had fewer to choose).
  test.setTimeout(150_000 + 1_000 * SETS.length);
  // Follow the computer (CI's Black job would start every other Drashti in Black, chosen by name).
  const { app } = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  await win.emulateMedia({ contrast: 'more' });
  const html = win.locator('html');
  for (const [source, id] of [
    ['light', DEFAULT_LIGHT.id],
    ['dark', DEFAULT_DARK.id],
  ] as const) {
    await turnComputer(app, source);
    await expect(html).toHaveAttribute('data-appearance', id);
    await expect(html).toHaveAttribute('data-window-look', 'depth');
    await noWallpaperInBar(win, `Depth ${source}, Pro Mode`);
    await coversStandOut(win, COVERS, `Depth ${source}, Pro Mode`);
  }
  // Every colour set by name (SETS above): Depth too since alpha.25 (livelooks), the bar in its zone's own surface as
  // before (Depth keeps the bar's own colours).
  expect(SETS.length, 'the Console catalogue lists its sets').toBeGreaterThan(0);
  for (const a of SETS) {
    const chosen = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
      a.id,
    );
    expect(chosen, a.name).toMatchObject({ ok: true });
    await expect(html, a.name).toHaveAttribute('data-appearance', a.id);
    await expect(html, a.name).toHaveAttribute('data-window-look', 'depth');
    await noWallpaperInBar(win, a.name);
    await coversStandOut(win, COVERS, a.name);
  }
  // Simple Mode, following the computer again: Depth, light and dark.
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('follow')),
  ).toMatchObject({ ok: true });
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'))).toMatchObject({
    ok: true,
  });
  await expect(win.getByTestId('simple-buttons')).toBeVisible();
  for (const [source, id] of [
    ['light', DEFAULT_LIGHT.id],
    ['dark', DEFAULT_DARK.id],
  ] as const) {
    await turnComputer(app, source);
    await expect(html).toHaveAttribute('data-appearance', id);
    await expect(html).toHaveAttribute('data-window-look', 'depth');
    await coversStandOut(win, SIMPLE_COVERS, `Depth ${source}, Simple Mode`);
  }
  await app.close();
});

/** A button's look as drawn: what a pointer resting on it must not change. */
const lookOf = (button: Locator) =>
  button.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      fill: s.backgroundColor,
      edge: s.borderTopColor,
      words: s.color,
      filter: s.filter,
      shadow: s.boxShadow,
      opacity: s.opacity,
      transform: s.transform,
    };
  });

const pointedAt = (button: Locator) => button.evaluate((el) => el.matches(':hover'));

/** The button's look with the pointer away from it and resting on it: the same (soft). */
async function samePointedAt(win: Page, button: Locator, what: string): Promise<void> {
  await win.mouse.move(0, 0);
  await expect.poll(() => pointedAt(button), `${what}: the pointer away`).toBe(false);
  const away = await lookOf(button);
  await button.hover();
  await expect.poll(() => pointedAt(button), `${what}: the pointer on it`).toBe(true);
  expect.soft(await lookOf(button), `${what}: its look, pointed at`).toEqual(away);
}

test('in increased contrast, no button along the bar changes its look while pointed at, in any state: the Wallpaper and Black-out off and on, Clear all, a lit clear, Put it back (Pro and Simple Mode)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  await win.emulateMedia({ contrast: 'more' });
  await setUpScreen(win);
  const [first] = await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listPresentations());
  const goLive = { type: 'goLive', presentationId: first?.id ?? '', slideIndex: 0 } as const;
  const slideUp = () => win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), goLive);

  for (const simple of [false, true]) {
    const mode = simple ? 'Simple Mode' : 'Pro Mode';
    if (simple) {
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
      ).toMatchObject({ ok: true });
      await expect(win.getByTestId('simple-buttons')).toBeVisible();
    }
    const bar = win.getByTestId(simple ? 'simple-buttons' : 'layer-bar');
    // Pro Mode: Black-out its one cover, no Wallpaper in its bar (COVERS above); Simple Mode: both.
    const blackout = win.getByTestId(simple ? 'simple-blackout' : 'blackout-button');
    const wallpaper = simple ? win.getByTestId('simple-wallpaper') : null;
    if (!simple) await noWallpaperInBar(win, mode);
    // Off (nothing up but a slide): the Wallpaper and Black-out dimmed, Clear all and the slide's clear lit.
    await slideUp();
    const clearSlide = simple
      ? win.getByTestId('simple-clear-slide')
      : bar.getByRole('button', { name: /^Clear slide/u });
    await expect(clearSlide).toHaveAttribute('data-lit', 'true');
    const clearAll = simple
      ? win.getByTestId('simple-clear-all')
      : bar.getByRole('button', { name: /^Clear all/u });
    await expect(clearAll).toBeEnabled();
    const off: (readonly [Locator, string])[] = [
      ...(wallpaper ? [[wallpaper, 'the Wallpaper off'] as const] : []),
      [blackout, 'Black-out off'],
      [clearAll, 'Clear all, something up'],
      [clearSlide, 'the slide’s clear, lit'],
    ];
    for (const [button, what] of off) await samePointedAt(win, button, `${mode}, ${what}`);
    // On: in LIVE's red, saying so; pointed at, the same red (it brightened).
    const on: (readonly [Locator, string])[] = [
      ...(wallpaper ? [[wallpaper, 'the Wallpaper on'] as const] : []),
      [blackout, 'Black-out on'],
    ];
    for (const [button, what] of on) {
      await button.click();
      await expect(button, `${mode}, ${what}`).toHaveAttribute('data-lit', 'true');
      await samePointedAt(win, button, `${mode}, ${what}`);
      await button.click();
      await expect(button, `${mode}, ${what}, off again`).toHaveAttribute('data-dimmed', 'true');
    }
    // Clear all: Put it back in its place; pointed at, the same.
    await win.keyboard.press('F1');
    const putBack = win.getByTestId(simple ? 'simple-put-back' : 'put-back');
    await expect(putBack).toBeVisible();
    await samePointedAt(win, putBack, `${mode}, Put it back`);
    await putBack.click();
    await expect(putBack).toHaveCount(0);
  }
  await app.close();
});

/** A key as the page draws it, its face and its light, wall and tray, at rest or pointed at (styles/buttons.css, 1 and 3). */
const keyDrawn = (win: Page, pointed: boolean) =>
  win.evaluate((on) => {
    const probe = document.createElement('div');
    // The enamel and the metal it is set in are worked out on a key; pointed at, the ring takes its brightest light, and
    // the enamel the colour's own for it (styles/calm.css).
    probe.dataset['variant'] = 'probe';
    if (on) {
      probe.style.setProperty('--k3-ring', 'var(--k3-ring-top)');
      for (const [part, paint] of [
        ['face-a', 'h1'],
        ['face-b', 'h2'],
        ['foot', 'h3'],
      ] as const)
        if (getComputedStyle(document.body).getPropertyValue(`--console-${paint}`))
          probe.style.setProperty(`--k3-${part}`, `var(--console-${paint})`);
    }
    probe.style.backgroundImage = 'var(--k3-face)';
    probe.style.boxShadow = [
      'inset 0 1px 0 var(--k3-top)',
      'inset 0 0 0 1px var(--k3-rim)',
      'inset 0 -7px 8px -6px var(--k3-roll)',
      `inset 0 0 0 99px ${on ? 'var(--k3-tint)' : 'transparent'}`,
      'var(--k3-stand)',
      `${on ? '0 20px 20px -8px' : '0 14px 14px -7px'} var(--k3-cast)`,
    ].join(', ');
    document.body.append(probe);
    probe.style.backgroundColor = 'var(--k3-face-b)';
    const { backgroundImage: face, backgroundColor: fill, boxShadow: shadow } = getComputedStyle(probe);
    probe.remove();
    return { face, fill, shadow };
  }, pointed);

// alpha.31 (the owner, 23 Dec 2026): pointed at and pressed, the calendar's words lie on a tint of the top bar's own. In a dark colour
// with a bright metal bar they lay on the panels' dark fill, dark on dark.
test('the calendar’s words on the top bar read while pointed at and pressed, in every colour', async () => {
  test.setTimeout(90_000 + 1_000 * SETS.length);
  const { app } = await launchApp({}, undefined, {}, PLAIN_COLOURS);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ contrast: 'no-preference' });
    const calendar = win.getByTestId('today-calendar');
    const operator = (await app.browserWindow(win)) as JSHandle<BrowserWindow>;
    await withoutWords(win, '[data-testid="today-calendar"]');
    for (const a of SETS) {
      await win.mouse.move(0, 400);
      expect(
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), a.id),
      ).toMatchObject({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
      await calendar.hover();
      const read = async (how: string) => {
        await expect
          .poll(() => calendar.evaluate((el) => el.getAnimations().length), {
            message: `${a.id}: the calendar's fill has arrived, ${how}`,
          })
          .toBe(0);
        await expect
          .poll(async () => (await onWhatIsDrawn(operator, calendar)).words.ratio, {
            message: `${a.id}: the calendar's words, ${how}`,
          })
          .toBeGreaterThanOrEqual(4.5);
      };
      await read('pointed at');
      await win.mouse.down();
      expect(await calendar.evaluate((el) => el.matches(':active')), `${a.id}: held down`).toBe(true);
      await read('pressed');
      // Let go beside it, so nothing opens.
      await win.mouse.move(0, 400);
      await win.mouse.up();
    }
  } finally {
    await app.close();
  }
});

// alpha.31 (the owner's 3D keys, 23 Dec 2026): what is lit or shaded on Next never comes near its words' own colour. Held
// down, eight colours of metal were shaded under dark words: 3.7 to 4.3. Real pixels, with the words themselves left out.
test('Next’s words read on the key as it is drawn, at rest, pointed at and held down, in every colour', async () => {
  test.setTimeout(90_000 + 3_000 * SETS.length);
  const { app } = await launchApp({}, undefined, {}, PLAIN_COLOURS);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ contrast: 'no-preference' });
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Language test slides/u })
      .click();
    await win.getByTestId('slide-thumb').first().click();
    const next = win.getByTestId('show-next');
    await expect(next).toBeEnabled();
    const operator = await app.browserWindow(win);
    await withoutWords(win, '[data-testid="show-next"]');
    for (const a of SETS) {
      await win.mouse.move(0, 400);
      expect(
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), a.id),
      ).toMatchObject({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
      const read = async (how: 'at rest' | 'pointed at' | 'held down') => {
        // Asked again after the picture: one that took the pointer off the key was read at rest, whatever it was called.
        const standsAt = async () => {
          const is = await next.evaluate((el) => ({
            hover: el.matches(':hover'),
            active: el.matches(':active'),
          }));
          expect(is, `${a.id}: Next is ${how}`).toEqual({
            hover: how !== 'at rest',
            active: how === 'held down',
          });
        };
        await expect
          .poll(() => next.evaluate((el) => el.getAnimations({ subtree: true }).length), {
            message: `${a.id}: Next is still, ${how}`,
          })
          .toBe(0);
        const { ink, part } = await next.getByText('Next', { exact: true }).evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const { left, right, top, height } = range.getBoundingClientRect();
          // The letters' own height, not the line's.
          const [x, y] = [Math.floor(left), Math.floor(top + height * 0.22)];
          return {
            ink: getComputedStyle(el).color,
            part: { x, y, width: Math.ceil(right) - x, height: Math.ceil(top + height * 0.78) - y },
          };
        });
        await standsAt();
        // Main's own picture: the page's (win.screenshot) takes the pointer off the key.
        const png = await operator.evaluate(
          async (w: BrowserWindow, part) =>
            (await w.webContents.capturePage(part, { stayHidden: true })).toPNG().toString('base64'),
          part,
        );
        await standsAt();
        const { rgba } = decodePng(Buffer.from(png, 'base64'));
        const words = parse(ink).slice(0, 3);
        const against = Array.from({ length: rgba.length / 4 }, (_, i) =>
          ratio(words, [...rgba.slice(i * 4, i * 4 + 3)]),
        ).sort((x, y) => x - y);
        // Soft, so one run names every colour that falls short.
        expect
          .soft(against[Math.floor(against.length * 0.05)], `${a.id}: Next's words, ${how}`)
          .toBeGreaterThanOrEqual(4.5);
      };
      await read('at rest');
      await next.hover();
      await read('pointed at');
      await win.mouse.down();
      await read('held down');
      // Let go beside it, so the show stays where it is.
      await win.mouse.move(0, 400);
      await win.mouse.up();
    }
  } finally {
    await app.close();
  }
});

// alpha.31 (the owner's 3D keys, 22 Dec 2026): off, a cover is a key like its neighbours. Pointed at, only the light on
// it, its shadow and its enamel change (23 Dec: every colour has one of its own for what is pointed at): never red, so
// it cannot be taken for one that is on.
test('normal Console OFF covers are keys in the colour’s own paint, the same paint pointed at, in both modes', async () => {
  test.setTimeout(150_000 + 2_000 * SETS.length);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ contrast: 'no-preference' });
    // Each colour is chosen in Pro Mode, the only one that chooses (Simple refuses), then read in both.
    for (const a of SETS) {
      for (const mode of ['pro', 'simple'] as const) {
        expect(
          await win.evaluate((value) => (globalThis as PageGlobals).drashti.app.setMode(value), mode),
        ).toMatchObject({ ok: true });
        await expect(win.getByTestId(mode === 'simple' ? 'simple-buttons' : 'layer-bar')).toBeVisible();
        if (mode === 'pro')
          expect(
            await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), a.id),
          ).toMatchObject({ ok: true });
        await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
        const [rest, pointed] = [await keyDrawn(win, false), await keyDrawn(win, true)];
        for (const id of mode === 'simple' ? SIMPLE_COVERS : COVERS) {
          const cover = win.getByTestId(id);
          await expect(cover).toHaveAttribute('data-dimmed', 'true');
          await win.mouse.move(0, 0);
          await expect(cover).toHaveCSS('background-color', rest.fill);
          await expect(cover).toHaveCSS('background-image', rest.face);
          await expect(cover).toHaveCSS('border-radius', '11px');
          await expect(cover).toHaveCSS('box-shadow', rest.shadow);
          // Pointed at anew each time: a window out of sight can lose where the pointer is.
          await expect(async () => {
            await win.mouse.move(0, 0);
            await cover.hover();
            const drawn = { timeout: 3_000 };
            await expect(cover).toHaveCSS('box-shadow', pointed.shadow, drawn);
            await expect(cover).toHaveCSS('background-color', pointed.fill, drawn);
            await expect(cover).toHaveCSS('background-image', pointed.face, drawn);
          }).toPass({ timeout: 20_000 });
          await expect(cover).toHaveAttribute('data-dimmed', 'true');
        }
      }
    }
  } finally {
    await app.close();
  }
});
