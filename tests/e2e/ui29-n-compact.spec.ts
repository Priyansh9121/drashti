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
      },
      top,
      bottom,
      gutter:
        list.offsetHeight -
        list.clientHeight -
        Number.parseFloat(style.borderTopWidth) -
        Number.parseFloat(style.borderBottomWidth),
      gap: Number.parseFloat(style.columnGap),
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      cards,
      windowSideways: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    };
  });
}

async function proveStrip(win: Page, host: Locator, name: string) {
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
  expect(
    before.gutter,
    'actual classic scrollbar consumes11px; overlay-scrollbar evidence is insufficient',
  ).toBe(11);
  expect(before.windowSideways).toBe(0);
  expect(before.gap % 4).toBe(0);
  for (const padding of before.padding) expect(Number.parseFloat(padding) % 4).toBe(0);
  for (const card of before.cards) {
    expect(card.topShortfall, `${name}: ${card.name} top`).toBe(0);
    expect(card.bottomShortfall, `${name}: ${card.name} under scrollbar`).toBe(0);
    expect(card.picture.width * 9).toBe(card.picture.height * 16);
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
  expect(await cards.first().evaluate((node) => getComputedStyle(node).borderTopWidth)).toBe('2px');
  expect(await cards.nth(1).evaluate((node) => getComputedStyle(node).borderTopStyle)).toBe('dashed');
  await win.screenshot({ path: test.info().outputPath(`${name}-current-next.png`) });
}

for (const viewport of [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
]) {
  test(`N116 compact native cards clear classic scrollbar at ${viewport.width}x${viewport.height}`, async () => {
    const profiles = test.info().outputPath('profiles');
    mkdirSync(profiles, { recursive: true });
    const userData = mkdtempSync(join(profiles, 'profile-'));
    const access = await letInBeforeStart(userData);
    // Put the app path first; the native NSArgumentDomain receives the exact two macOS arguments.
    const app = await electron.launch({
      args: [process.env['DRASHTI_E2E_APP_DIR'] ?? '.', '-AppleShowScrollBars', 'Always'],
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
      const argv = await app.evaluate(() => process.argv);
      expect(
        argv.slice(argv.indexOf('-AppleShowScrollBars'), argv.indexOf('-AppleShowScrollBars') + 2),
      ).toEqual(['-AppleShowScrollBars', 'Always']);
      expect(
        await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.appearance.choose('arrangement:video-watch'),
        ),
      ).toEqual({ ok: true });
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('black')),
      ).toEqual({ ok: true });
      await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', 'video-watch');
      const made = await win.evaluate(async (name) => {
        const d = (globalThis as PageGlobals).drashti;
        const deck = await d.library.newFromWords(
          name,
          Array.from({ length: 16 }, (_, i) => `જય સ્વામિનારાયણ ${i + 1} · Native slide ${i + 1}`).join(
            '\n\n',
          ),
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
        await proveStrip(win, host, `${viewport.width}-presentation-${layout}`);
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
        await proveStrip(win, playlist, `${viewport.width}-playlist-${layout}`);
      }
      // Retain the own-colour gate, while recording native geometry if that later provider is absent.
      await assertOwnNColours(win);
    } finally {
      await app.close();
    }
  });
}
