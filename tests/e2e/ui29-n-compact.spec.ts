import { _electron as electron, expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { coreSurfaceBasis } from '../../src/shared/appearance/core-surface-basis';
import { letInBeforeStart } from './access';
import { closeLibrary, openLibrary, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { chooseView } from './playlist-view';
import { cutOff, sizeOperatorWindow } from './window-size';

const title = 'પરીક્ષણ સભા · compact slide strip';

function appEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return { ...env, ...extra };
}

/** Actual native content, original commands, no borrowed/fake CSS or gallery fixture. */
async function assertOwnNColours(win: Page) {
  const expected = coreSurfaceBasis('video-watch', 'black').tokens;
  const actual = await win.evaluate((roles) => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(roles.map((role) => [role, style.getPropertyValue(role).trim()]));
  }, Object.keys(expected));
  expect(
    actual,
    'the real active provider must apply N own supplied core roles before a BASICS claim',
  ).toEqual(expected);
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
        numberInside: n.left >= p.left && n.right <= p.right && n.top >= p.top && n.bottom <= p.bottom,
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

async function proveStrip(win: Page, host: Locator, name: string, nativeGutter: number) {
  const strip = host.locator('[data-testid="slide-list"], [data-testid="slide-rows"]');
  const cards = strip.getByTestId('slide-thumb');
  await expect(cards).toHaveCount(16);
  await expect
    .poll(() =>
      strip.evaluate((node) => (node as HTMLElement).style.getPropertyValue('--compact-card-height')),
    )
    .not.toBe('');
  await strip.focus();
  await strip.press('Home');
  const before = await measureStrip(strip);
  const geometryPath = test.info().outputPath(`${name}-geometry.json`);
  writeFileSync(geometryPath, JSON.stringify(before, null, 2));
  await test.info().attach(`${name}-geometry.json`, {
    path: geometryPath,
    contentType: 'application/json',
  });
  expect(before.gutter, 'actual requested native scrollbar mode').toBe(nativeGutter);
  expect(before.gutter + before.overlayGutter, 'equal11px total scrollbar reservation').toBe(11);
  expect(before.list.height).toBe(88);
  expect(before.list.scrollHeight, 'the strip must never scroll vertically').toBe(before.list.clientHeight);
  expect(before.windowSideways).toBe(0);
  expect(before.gap % 4).toBe(0);
  for (const padding of before.padding.slice(0, 2)) expect(Number.parseFloat(padding) % 4).toBe(0);
  expect((Number.parseFloat(before.padding[2] ?? '') - before.overlayGutter) % 4).toBe(0);
  expect(Number.parseFloat(before.padding[3] ?? '') % 4).toBe(0);
  for (const card of before.cards) {
    expect(card.topShortfall, `${name}: ${card.name} top`).toBe(0);
    expect(card.bottomShortfall, `${name}: ${card.name} under scrollbar`).toBe(0);
    expect({ width: card.rect.width, height: card.rect.height }).toEqual({ width: 123, height: 69 });
    expect({ width: card.picture.width, height: card.picture.height }).toEqual({ width: 123, height: 69 });
    expect(card.fit).toBe('cover');
    expect(card.objectFit).toBe('cover');
    expect(card.text.clamp).toBe('3');
    expect(card.text.lineHeight).toBe('13px');
    expect(card.text.height).toBeGreaterThan(0);
    expect(card.text.height).toBeLessThanOrEqual(39);
    expect(card.text.words).toContain('જય સ્વામિનારાયણ');
    expect(Object.values(card.rect).every(Number.isInteger), `${name}: whole card bounds`).toBe(true);
    expect(Object.values(card.picture).every(Number.isInteger), `${name}: whole thumbnail bounds`).toBe(true);
    expect(Object.values(card.number).every(Number.isInteger), `${name}: whole number badge bounds`).toBe(
      true,
    );
    expect(card.rect.width).toBeGreaterThanOrEqual(24);
    expect(card.rect.height).toBeGreaterThanOrEqual(24);
    expect(card.numberInside, `${name}: number stays inside thumbnail`).toBe(true);
    expect(card.title).toMatch(/^પરીક્ષણ સભા · compact slide strip_/u);
    expect(card.name).toContain(card.title);
  }
  expect(await cutOff(cards.first())).toMatchObject({ height: 0, width: 0 });
  await strip.press('End');
  const end = await measureStrip(strip);
  const ancestors = await cards.last().evaluate((node) => {
    const rows = [];
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const box = parent.getBoundingClientRect();
      const style = getComputedStyle(parent);
      rows.push({
        tag: parent.tagName,
        id: parent.id,
        testId: parent.getAttribute('data-testid'),
        x: box.x,
        width: box.width,
        right: box.right,
        clientLeft: parent.clientLeft,
        clientWidth: parent.clientWidth,
        overflowX: style.overflowX,
        gutter: style.scrollbarGutter,
      });
    }
    return rows;
  });
  writeFileSync(test.info().outputPath(`${name}-end.json`), JSON.stringify({ end, ancestors }, null, 2));
  await win.screenshot({ path: test.info().outputPath(`${name}-end.png`) });
  expect(await cutOff(cards.last())).toMatchObject({ height: 0, width: 0 });
  await cards.last().focus();
  expect(
    await cards.last().evaluate((node) => ({
      keyboard: node.matches(':focus-visible'),
      width: getComputedStyle(node).outlineWidth,
      offset: getComputedStyle(node).outlineOffset,
    })),
  ).toEqual({ keyboard: true, width: '2px', offset: '-2px' });
  expect(await cutOff(cards.last())).toMatchObject({ height: 0, width: 0 });
  await win.screenshot({ path: test.info().outputPath(`${name}-last-focused.png`) });
  await strip.focus();
  await strip.press('Home');
  await cards.first().click();
  await expect(cards.first()).toHaveAttribute('aria-current', 'true');
  await expect(cards.nth(1)).toHaveAttribute('data-next', 'true');
  const liveMark = cards.first().locator('[data-live-dot]');
  await expect(liveMark).toBeVisible();
  expect(await cutOff(liveMark)).toMatchObject({ height: 0, width: 0 });
  await expect(cards.nth(1).locator('[data-next-tag]')).toBeVisible();
  expect(await cutOff(cards.nth(1).locator('[data-next-tag]'))).toMatchObject({ height: 0, width: 0 });
  for (const [index, border] of [
    [0, 'solid'],
    [1, 'dashed'],
  ] as const) {
    const frame = await cards.nth(index).evaluate((node) => {
      const own = getComputedStyle(node),
        edge = getComputedStyle(node, '::after');
      const box = node.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        ownBackground: own.backgroundColor,
        edgeBackground: edge.backgroundColor,
        edgeImage: edge.backgroundImage,
        border: edge.borderTopWidth,
        style: edge.borderTopStyle,
        insets: [edge.top, edge.right, edge.bottom, edge.left],
        zone: node.matches('.arrangement-slot[data-zone]'),
      };
    });
    const framePath = test.info().outputPath(`${name}-frame-${String(index)}.json`);
    writeFileSync(framePath, JSON.stringify(frame, null, 2));
    expect(frame).toEqual({
      width: 123,
      height: 69,
      ownBackground: 'rgba(0, 0, 0, 0)',
      edgeBackground: 'rgba(0, 0, 0, 0)',
      edgeImage: 'none',
      border: '2px',
      style: border,
      insets: ['0px', '0px', '0px', '0px'],
      zone: false,
    });
  }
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
 * N's native cards, in the presentation and the playlist and in each Layout, at `viewport`. `args` go to the app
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
    args: [process.env['DRASHTI_E2E_APP_DIR'] ?? '.', ...args],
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
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.appearance.choose('arrangement:video-watch'),
      ),
    ).toEqual({ ok: true });
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('black'))).toEqual({
      ok: true,
    });
    await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', 'video-watch');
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
    for (const layout of ['saral', 'ek', 'rekha'] as const) {
      expect(
        await win.evaluate(
          (value) => (globalThis as PageGlobals).drashti.appearance.setLayout(value),
          layout,
        ),
      ).toEqual({ ok: true });
      const host = win.getByTestId('slide-grid');
      await expect(host).toHaveAttribute('data-playlist-filmstrip', 'compact');
      expect((await host.boundingBox())?.height).toBe(116);
      await proveStrip(win, host, `${name}-${viewport.width}-presentation-${layout}`, gutter);
    }
    await win.locator(`[data-testid="playlist-node"][data-node-id="${made.playlistId}"]`).click();
    const playlist = win.getByTestId('open-playlist');
    await chooseView(playlist, 'grid');
    for (const layout of ['saral', 'ek', 'rekha'] as const) {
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
    test(`N116 fixed123x69 native cards clear ${scrollbar.name} scrollbar at ${viewport.width}x${viewport.height}`, async () => {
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

// Windows: its scrollbars are always classic, with no setting to ask; the strip must take the gutter Windows' own
// scrollbar takes, measured live, and keep the same 11 px reservation with every card clear of it.
for (const viewport of VIEWPORTS)
  test(`N116 fixed123x69 native cards clear Windows' own classic scrollbar at ${viewport.width}x${viewport.height}`, async () => {
    test.skip(process.platform !== 'win32', "Windows' own classic scrollbar");
    await proveNativeCards(viewport, 'windows', [], async (_app, win) => {
      const gutter = await measuredNativeGutter(win);
      expect(gutter, "Windows' own classic scrollbar takes room beside a sideways scroller").toBeGreaterThan(
        0,
      );
      return gutter;
    });
  });
