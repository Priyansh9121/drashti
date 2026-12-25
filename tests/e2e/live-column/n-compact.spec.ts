import { _electron as electron, expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_DARK, activePaint } from '../helpers/seeing/approved-appearance-axis';
import { approvedConsoleVars30 } from '../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { letInBeforeStart } from '../helpers/access';
import { closeLibrary, openLibrary, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { filledAs } from '../helpers/seeing/panel-paints';
import { chooseView } from '../helpers/seeing/playlist-view';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';

const title = 'પરીક્ષણ સભા · compact slide strip';

function appEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return { ...env, ...extra };
}

/** Actual native content, original commands, no borrowed/fake CSS or gallery fixture. */
async function assertOwnNColours(win: Page) {
  const t = activePaint(DEFAULT_DARK.id);
  // Quiet words on the ground: 7:1 there, and where a moving light is strongest behind it; 1.5:1 from the full ones.
  const quiet = approvedConsoleVars30(t)['--console-quiet-bg'] ?? '';
  expect(contrastRatio(quiet, t.bg)).toBeGreaterThanOrEqual(7);
  expect(contrastRatio(quiet, t.wbg)).toBeGreaterThanOrEqual(7);
  expect(contrastRatio(t.tx, quiet)).toBeGreaterThanOrEqual(1.5);
  // Console's middle uses its authored bg, with exact live CSS tokens rather than retired zone aliases.
  const expected = {
    '--color-fg': t.tx,
    '--color-ink': t.bg,
    '--color-muted': quiet,
    '--color-line': t.ln,
  };
  const actual = await win.evaluate((names) => {
    const middle = document.querySelector('[data-zone="middle"]');
    if (!middle) throw new Error('Missing Console middle');
    const style = getComputedStyle(middle);
    return Object.fromEntries(names.map((role) => [role, style.getPropertyValue(role).trim()]));
  }, Object.keys(expected));
  expect(actual, 'approved Console roles from the active provider').toEqual(expected);
}

async function measureStrip(strip: Locator) {
  return strip.evaluate((node) => {
    const list = node as HTMLElement;
    const box = list.getBoundingClientRect();
    const style = getComputedStyle(list);
    const top = box.top + list.clientTop + Number.parseFloat(style.paddingTop);
    const bottom = box.top + list.clientTop + list.clientHeight - Number.parseFloat(style.paddingBottom);
    const cards = [...list.querySelectorAll<HTMLElement>('[data-testid="slide-thumb"]')].map((card) => {
      const picture = card.querySelector<HTMLElement>('[data-slide-preview]');
      const number = card.querySelector<HTMLElement>('[data-testid="row-number"]');
      if (!picture || !number) throw new Error('Missing native picture or slide number');
      const rect = card.getBoundingClientRect();
      const p = picture.getBoundingClientRect();
      const n = number.getBoundingClientRect();
      return {
        name: card.getAttribute('aria-label'),
        title: card.title,
        fit: picture.dataset['thumbnailFit'],
        objectFit: getComputedStyle(picture).objectFit,
        text: (() => {
          const line = card.querySelector<HTMLElement>('[data-testid="slide-line"]');
          if (!line) throw new Error('Missing native reading extract');
          const css = getComputedStyle(line);
          const r = line.getBoundingClientRect();
          return {
            clamp: css.webkitLineClamp,
            lineHeight: css.lineHeight,
            height: r.height,
            words: line.textContent,
          };
        })(),
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom },
        picture: { x: p.x, y: p.y, width: p.width, height: p.height },
        number: { x: n.x, y: n.y, width: n.width, height: n.height },
        numberInside:
          n.left >= rect.left && n.right <= rect.right && n.top >= rect.top && n.bottom <= rect.bottom,
        pictureInside:
          p.left >= rect.left && p.right <= rect.right && p.top >= rect.top && p.bottom <= rect.bottom,
        topShortfall: Math.max(0, top - rect.top),
        bottomShortfall: Math.max(0, rect.bottom - bottom),
      };
    });
    const verticalAncestors = [];
    for (let parent: HTMLElement | null = list; parent; parent = parent.parentElement) {
      const rect = parent.getBoundingClientRect();
      const css = getComputedStyle(parent);
      verticalAncestors.push({
        tag: parent.tagName,
        testId: parent.getAttribute('data-testid'),
        className: parent.getAttribute('class'),
        y: rect.y,
        height: rect.height,
        clientHeight: parent.clientHeight,
        scrollHeight: parent.scrollHeight,
        scrollTop: parent.scrollTop,
        overflowY: css.overflowY,
        minHeight: css.minHeight,
        flex: css.flex,
      });
    }
    return {
      verticalAncestors,
      layout: document.documentElement.dataset['layout'],
      fonts: document.fonts.status,
      viewport: { width: innerWidth, height: innerHeight },
      overflowNodes: [...document.querySelectorAll<HTMLElement>('body *')]
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const computed = getComputedStyle(element);
          return {
            tag: element.tagName,
            testId: element.getAttribute('data-testid'),
            className: element.getAttribute('class'),
            right: rect.right,
            x: rect.x,
            width: rect.width,
            height: rect.height,
            position: computed.position,
            overflowX: computed.overflowX,
          };
        })
        .filter((element) => element.right > innerWidth && element.height > 0)
        .sort((a, b) => b.right - a.right)
        .slice(0, 20),
      list: {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        clientWidth: list.clientWidth,
        clientHeight: list.clientHeight,
        scrollWidth: list.scrollWidth,
        scrollLeft: list.scrollLeft,
        scrollHeight: list.scrollHeight,
      },
      top,
      bottom,
      gutter:
        list.offsetHeight -
        list.clientHeight -
        Number.parseFloat(style.borderTopWidth) -
        Number.parseFloat(style.borderBottomWidth),
      overlayGutter: Number.parseFloat(style.getPropertyValue('--compact-overlay-gutter')),
      gap: Number.parseFloat(style.columnGap),
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      cards,
      windowSideways: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    };
  });
}

/** Console's approved cards replace the retired horizontal compact strip. Native scroll, art and commands remain. */
async function proveStrip(win: Page, host: Locator, name: string, nativeGutter: number) {
  const strip = host.locator('[data-testid="slide-list"], [data-testid="slide-rows"]');
  const cards = strip.getByTestId('slide-thumb');
  await expect(cards).toHaveCount(16);
  await expect(host).not.toHaveAttribute('data-playlist-filmstrip', 'compact');
  await cards.first().scrollIntoViewIfNeeded();
  const before = await measureStrip(strip);
  writeFileSync(test.info().outputPath(`${name}-geometry.json`), JSON.stringify(before, null, 2));
  expect(before.windowSideways).toBe(0);
  expect(before.list.width).toBeGreaterThan(0);
  // Native mode is measured separately: cards scroll vertically rather than reserving a horizontal 11px track.
  expect(await measuredNativeGutter(win), 'actual requested native scrollbar mode').toBe(nativeGutter);
  for (const card of before.cards) {
    expect(card.rect.width).toBeGreaterThanOrEqual(24);
    expect(card.rect.height).toBeGreaterThanOrEqual(24);
    expect(card.picture.width).toBeGreaterThan(0);
    expect(card.picture.height).toBeGreaterThan(0);
    expect(Math.abs(card.picture.width / card.picture.height - 16 / 9)).toBeLessThan(0.05);
    expect(card.numberInside, `${name}: native number stays inside its card`).toBe(true);
    expect(card.pictureInside, `${name}: picture stays inside its card`).toBe(true);
    // The slide's words are the card's strong line since alpha.31 (8a04a60fc): 14 px on a 20 px line, 15 px of it over
    // the letters' foot and 5 under, where English and Gujarati glyph ink has its room (E4).
    expect(card.text.lineHeight).toBe('20px');
    expect(card.text.height).toBe(20);
    expect(card.text.words).toContain('જય સ્વામિનારાયણ');
    expect(card.title).toMatch(/^પરીક્ષણ સભા · compact slide strip_/u);
    expect(card.name).toContain(card.title);
    expect(card.name).toContain(card.text.words);
  }
  expect(await cutOff(cards.first())).toMatchObject({ height: 0, width: 0 });
  await cards.last().focus();
  // A native keyboard arrival, after the earlier pointer interactions, owns :focus-visible.
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(cards.last()).toBeFocused();
  expect(
    await cards.last().evaluate((node) => ({
      keyboard: node.matches(':focus-visible'),
      width: getComputedStyle(node).outlineWidth,
      offset: getComputedStyle(node).outlineOffset,
    })),
  ).toEqual({ keyboard: true, width: '2px', offset: '2px' });
  expect(await cutOff(cards.last())).toMatchObject({ height: 0, width: 0 });
  await win.screenshot({ path: test.info().outputPath(`${name}-last-focused.png`) });
  await cards.first().click();
  await expect(cards.first()).toHaveAttribute('aria-current', 'true');
  await expect(cards.nth(1)).toHaveAttribute('data-next', 'true');
  const liveMark = cards.first().locator('[data-live-dot]');
  await expect(liveMark).toBeVisible();
  expect(await cutOff(liveMark)).toMatchObject({ height: 0, width: 0 });
  const nextMark = cards.nth(1).locator('[data-next-tag]');
  await cards.nth(1).scrollIntoViewIfNeeded();
  await expect(nextMark).toBeVisible();
  expect(await cutOff(nextMark)).toMatchObject({ height: 0, width: 0 });
  const frames = await cards.evaluateAll((nodes) =>
    nodes.slice(0, 2).map((node) => {
      const css = getComputedStyle(node);
      return {
        border: css.borderTopWidth,
        shadow: css.boxShadow,
        bar: css.backgroundImage,
        at: [css.backgroundSize, css.backgroundPosition, css.backgroundRepeat, css.backgroundOrigin],
        fill: css.backgroundColor,
      };
    }),
  );
  // alpha.31's lists have no boxes (look.css 6): LIVE is lifted, with a red bar down its whole start edge; NEXT has
  // a bar in Next's own colour there. The bar says which, where a ring and an inset did until alpha.30. In a
  // colour of glass LIVE's plate is that of what is chosen (glass-material.css), lighter than any panel round it.
  const bar = { border: '2px', shadow: 'none', at: ['4px 100%', '0% 0%', 'no-repeat', 'border-box'] };
  const drawn = (paint: string) =>
    win.evaluate((image) => {
      const probe = document.createElement('div');
      probe.style.backgroundImage = image;
      document.body.append(probe);
      const seen = getComputedStyle(probe).backgroundImage;
      probe.remove();
      return seen;
    }, paint);
  const red = await drawn('linear-gradient(var(--console-live), var(--console-live))');
  const gold = await drawn('linear-gradient(var(--console-nx), var(--console-nx))');
  expect(red, 'a bar of its own for each').not.toBe(gold);
  expect(frames[0], 'LIVE: its red bar, on the lifted card').toEqual({
    ...bar,
    bar: red,
    fill: await filledAs(win, 'var(--console-selected)'),
  });
  expect(frames[1], "NEXT: its bar in Next's colour").toMatchObject({ ...bar, bar: gold });
  await win.screenshot({ path: test.info().outputPath(`${name}-current-next.png`) });
}

/**
 * The gutter this platform's own native scrollbar takes beside a sideways scroller, measured live: a probe that every
 * element's style reaches as it reaches the strip (app.css `*`: thin), scrolling sideways as the strip does, read as
 * the strip and the app read their gutter (offsetHeight − clientHeight). Never a number taken from one runner.
 */
async function measuredNativeGutter(win: Page): Promise<number> {
  return win.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:100px;height:40px;overflow-x:scroll;overflow-y:hidden;visibility:hidden;border:0;padding:0';
    const wide = document.createElement('div');
    wide.style.cssText = 'width:400px;height:1px';
    probe.append(wide);
    document.body.append(probe);
    const gutter = probe.offsetHeight - probe.clientHeight;
    probe.remove();
    return gutter;
  });
}

type ElectronApp = Awaited<ReturnType<typeof electron.launch>>;

/**
 * Console's native cards, in the presentation and the playlist and approved Layout, at `viewport`. `args` go to the app
 * after its path; `nativeGutter` says (and checks) the native scrollbar gutter this run must measure on the strip.
 */
async function proveNativeCards(
  viewport: { width: number; height: number },
  name: string,
  args: readonly string[],
  nativeGutter: (app: ElectronApp, win: Page) => Promise<number>,
) {
  const profiles = test.info().outputPath('profiles');
  mkdirSync(profiles, { recursive: true });
  const userData = mkdtempSync(join(profiles, 'profile-'));
  const access = await letInBeforeStart(userData);
  const app = await electron.launch({
    args: [
      ...(process.env['DRASHTI_E2E_DPR1'] === '1' ? ['--force-device-scale-factor=1'] : []),
      process.env['DRASHTI_E2E_APP_DIR'] ?? '.',
      ...args,
    ],
    env: appEnv({
      ...access.env,
      DRASHTI_USER_DATA_DIR: userData,
      DRASHTI_NO_QUIT_CONFIRM: '1',
      DRASHTI_TEST_NO_WIZARD: '1',
      DRASHTI_ROLE: 'main',
      DRASHTI_TEST_QUIET: '1',
      DRASHTI_TEST_KEEP_SCREENS: '0',
      DRASHTI_TEST_AUTO_SCREENS: '0',
      DRASHTI_TEST_SEED_PLACEHOLDERS: '1',
      DRASHTI_TEST_MOTION_AT_START: 'off',
    }),
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, viewport);
    const gutter = await nativeGutter(app, win);
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('arrangement:console')),
    ).toEqual({ ok: true });
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), DEFAULT_DARK.id),
    ).toEqual({
      ok: true,
    });
    await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', 'console');
    const made = await win.evaluate(async (name) => {
      const d = (globalThis as PageGlobals).drashti;
      const deck = await d.library.newFromWords(
        name,
        Array.from({ length: 16 }, (_, i) => `જય સ્વામિનારાયણ ${i + 1} · Native slide ${i + 1}`).join('\n\n'),
      );
      if (!deck.ok) throw new Error(deck.message);
      const list = await d.playlists.create('પરીક્ષણ compact playlist', null, false);
      if (!list.ok || !list.ids[0]) throw new Error('Native playlist not created');
      const added = await d.playlists.addItems(list.ids[0], null, [
        { kind: 'presentation', presentationId: deck.id },
      ]);
      if (!added.ok) throw new Error(added.message);
      return { presentationId: deck.id, playlistId: list.ids[0] };
    }, title);
    const library = await openLibrary(win);
    await library.getByTestId('presentation-row').filter({ hasText: title }).click();
    await closeLibrary(win);
    for (const layout of ['saral'] as const) {
      expect(
        await win.evaluate(
          (value) => (globalThis as PageGlobals).drashti.appearance.setLayout(value),
          layout,
        ),
      ).toEqual({ ok: true });
      const host = win.getByTestId('slide-grid');
      await chooseView(host, 'grid');
      await expect(host).toHaveAttribute('data-playlist-layout', 'grid');
      await proveStrip(win, host, `${name}-${viewport.width}-presentation-${layout}`, gutter);
    }
    await win.locator(`[data-testid="playlist-node"][data-node-id="${made.playlistId}"]`).click();
    const playlist = win.getByTestId('open-playlist');
    await chooseView(playlist, 'grid');
    for (const layout of ['saral'] as const) {
      expect(
        await win.evaluate(
          (value) => (globalThis as PageGlobals).drashti.appearance.setLayout(value),
          layout,
        ),
      ).toEqual({ ok: true });
      await proveStrip(win, playlist, `${name}-${viewport.width}-playlist-${layout}`, gutter);
    }
    // Retain the own-colour gate, while recording native geometry if that later provider is absent.
    await assertOwnNColours(win);
  } finally {
    await app.close();
  }
}

const VIEWPORTS = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;

// macOS: both of its scrollbar modes, asked for by its own setting (-AppleShowScrollBars, which only macOS reads).
for (const scrollbar of [
  { name: 'classic', preference: 'Always', gutter: 11 },
  { name: 'overlay', preference: 'WhenScrolling', gutter: 0 },
])
  for (const viewport of VIEWPORTS) {
    test(`Console native cards clear ${scrollbar.name} scrollbar at ${viewport.width}x${viewport.height}`, async () => {
      test.skip(
        process.platform !== 'darwin',
        "-AppleShowScrollBars is macOS's setting; Windows has its own case",
      );
      // Put the app path first; the native NSArgumentDomain receives the exact two macOS arguments.
      await proveNativeCards(
        viewport,
        scrollbar.name,
        ['-AppleShowScrollBars', scrollbar.preference],
        async (app) => {
          const argv = await app.evaluate(() => process.argv);
          expect(
            argv.slice(argv.indexOf('-AppleShowScrollBars'), argv.indexOf('-AppleShowScrollBars') + 2),
          ).toEqual(['-AppleShowScrollBars', scrollbar.preference]);
          return scrollbar.gutter;
        },
      );
    });
  }

// Windows uses its native classic scrollbar, measured live. Cards must remain reachable and clear of its track.
for (const viewport of VIEWPORTS)
  test(`Console native cards clear Windows' own classic scrollbar at ${viewport.width}x${viewport.height}`, async () => {
    test.skip(process.platform !== 'win32', "Windows' own classic scrollbar");
    await proveNativeCards(viewport, 'windows', [], async (_app, win) => {
      const gutter = await measuredNativeGutter(win);
      expect(gutter, "Windows' own classic scrollbar takes room beside a sideways scroller").toBeGreaterThan(
        0,
      );
      return gutter;
    });
  });
