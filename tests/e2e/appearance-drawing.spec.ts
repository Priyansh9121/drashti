import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Appearance } from '../../src/shared/appearance/appearances';
import { familyOf } from '../../src/shared/appearance/appearances';
import { ACTIVE_APPEARANCES, activePaint, DEFAULT_DARK } from './approved-appearance-axis';
import type { PageGlobals } from './helpers';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from './helpers';
import { settled } from './a11y';
import { unmeasuredWays } from './measured-ways';
import { barDrawn } from './panel-paints';

/*
 * What Drashti's own windows draw, in every appearance (Sessions 39–40; Session 26g's checks): the mark beside the
 * name in the logo's own colours, plain surfaces in the appearance's colours with no lamp light (nor the phone
 * pages, Black since Session 41), a warning still a filled kesar rail with an icon and words, the live slide's underglow switching
 * at once, and nothing that costs a computer without a graphics chip a new way of drawing. Session 44: the header
 * and the panels' title strips may be a static gradient (decoration only), never moving and never on a show
 * control, the live picture or words; Black and White draw none. Placeholder content only.
 *
 * The appearances are the owner's 55 colours (FAMILY_IDS below).
 */

const style = (l: Locator, prop: string, pseudo: string | null = null) =>
  l.evaluate((el, { p, ps }) => getComputedStyle(el, ps).getPropertyValue(p), { p: prop, ps: pseudo });

/** "#rrggbb" as getComputedStyle writes it. */
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

/**
 * Drashti's Blender picture in a place (alpha.28, ui29 P13), once loaded: at its box's size, and the file for this
 * appearance's base, light or dark (the <picture> follows the window's scheme, which the base sets through
 * themeSource; it switches by itself once the appearance changes). Files small enough are inlined by the build, so
 * the picture's own source lists are compared, not names.
 */
async function artIn(place: Locator, slot: string, size: { width: number; height: number }, a: Appearance) {
  const img = place.locator(`[data-art="${slot}"] img`);
  await expect(img).toBeVisible();
  const got = () =>
    img.evaluate((el: HTMLImageElement) => {
      const urls = (set: string) => set.split(/,\s+/).map((one) => one.trim().split(/\s+/)[0]);
      const dark = el.parentElement?.querySelector('source')?.srcset ?? '';
      const base = urls(dark).includes(el.currentSrc)
        ? 'dark'
        : urls(el.srcset).includes(el.currentSrc)
          ? 'light'
          : null;
      return { loaded: el.complete && el.naturalWidth > 0, base };
    });
  await expect.poll(got, { message: slot }).toEqual({ loaded: true, base: a.base });
  const box = await img.boundingBox();
  // In the layout's own unit, 1/64 px: About's 480 × 270 lays out as 270.000015 read back as a float.
  const unit = (v: number | undefined) => Math.round((v ?? Number.NaN) * 64) / 64;
  expect([unit(box?.width), unit(box?.height)], slot).toEqual([size.width, size.height]);
}

/** Drawn pictures: the Blender art's box or picture, the vector mark, the unlit lamp. */
const PICTURES = '[data-art], img, picture, svg[data-mark], [data-testid="unlit-lamp"]';

async function plainHeader(header: Locator, name: string, a: Appearance) {
  // The heading reads "Drashti", with no diya before it since 11 Dec 2026 (the owner, of the top bar's diya and the
  // empty places': "Both of those"; alpha.28's Blender diya, and the vector mark before it, were here).
  const heading = header.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(name);
  await expect(heading.locator(PICTURES)).toHaveCount(0);
  await expect(header.locator('[data-art]')).toHaveCount(0);
  // No light across the header and no hairline, nothing drawn before it: the colour's own top bar, and since alpha.31
  // (the owner's shiny colours, 23 Dec 2026) its still picture of brushed metal, one file for each metal, or a black and
  // white Ultra Pro Max's soft shade; the two simple colours are plain.
  expect(await style(header, 'background-color')).toBe(rgb(a.decoration.header));
  expect(await style(header, 'background-image'), a.name).toMatch(barDrawn(a.id));
  expect(await style(header, 'content', '::before')).toBe('none');
  // No light behind the name either.
  expect(await style(heading, 'content', '::before')).toBe('none');
}

/*
 * Every appearance (Session 60: 64, in families), one family to a launch: the same checks for every one, the suite's
 * time growing by the appearances and not by a start of Drashti for each.
 *
 * alpha.31: the owner's 55 colours (23 Dec 2026) in the five families the menu heads them with, as the app itself lists
 * them. alpha.29's 100 colour sets and their eleven families are gone from the app.
 */
const CATALOGUE = ACTIVE_APPEARANCES;
const FAMILY_IDS = [...new Set(CATALOGUE.map(familyOf))].map((family) => ({
  family,
  list: CATALOGUE.filter((a) => familyOf(a) === family),
}));

/** Back to Pro Mode from Simple Mode (only Pro Mode chooses an appearance). */
async function toProMode(app: Parameters<typeof chooseMenuItem>[0], win: Page): Promise<void> {
  if (!(await win.getByTestId('simple-mode').isVisible())) return;
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toHaveCount(0);
}

for (const { family, list } of FAMILY_IDS) {
  test(`${family} (${list.map((a) => a.name).join(', ')}): the mark in the logo’s colours on plain surfaces, in Pro Mode and Simple Mode; a warning still a filled kesar rail`, async () => {
    test.setTimeout(60_000 * list.length);
    const { app } = await launchApp({ DRASHTI_DIAGNOSTICS: '1' });
    const win = await operatorPage(app);
    await operatorReady(win);
    // The window's own light or dark, as each appearance sets it (Playwright otherwise holds a page in light): Drashti's
    // Blender pictures follow it (alpha.28, ui29 P13).
    await win.emulateMedia({ colorScheme: null });
    // Pro Mode in every one first, while there is no playlist yet: Simple Mode makes the day's sabha playlist as it
    // opens, and its empty place would be gone.
    for (const a of list)
      await test.step(`${a.name} in Pro Mode`, async () => {
        await chooseMenuItem(app, `appearance-${a.id}`);
        await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
        await plainHeader(win.getByTestId('app-header'), 'Drashti', a);
        // Empty places: no lamp since 11 Dec 2026 (the owner: "Both of those"), their own icon, with no light behind
        // it.
        const playlists = win.getByText('No playlists yet');
        await expect(playlists).toBeVisible();
        const empty = win.locator('.lamp-empty').filter({ has: playlists });
        await expect(empty.locator(PICTURES)).toHaveCount(0);
        // Re-pinned 12 Dec 2026 (alpha.28 UI P2, was one svg in all): its icon on the empty places' tile, and its way
        // on's, New playlist's.
        await expect(empty.locator('[data-empty-tile] svg')).toHaveCount(1);
        await expect(empty.locator('svg')).toHaveCount(2);
        expect(await style(empty, 'content', '::before')).toBe('none');
        // Drashti's Blender picture where it stays, About (alpha.28, ui29 P13): this appearance's light or dark.
        await chooseMenuItem(app, 'about');
        const about = win.getByTestId('about');
        await artIn(about, 'about', { width: 480, height: 270 }, a);
        await win.keyboard.press('Escape');
        await expect(about).toHaveCount(0);

        // A warning is a filled kesar rail with an icon and words (the component gallery's), in this appearance.
        const opened = app.waitForEvent('window', { predicate: (w) => w.url().includes('gallery.html') });
        await chooseMenuItem(app, 'component-gallery');
        const gallery: Page = await opened;
        await expect(gallery.locator('html')).toHaveAttribute('data-appearance', a.id);
        const warning = gallery
          .getByText('Sound output not connected')
          .locator('xpath=ancestor::div[contains(@class,"border-l-4")][1]');
        await expect(warning).toBeVisible();
        expect(await style(warning, 'background-color')).toBe(rgb(a.colours['warning-bg']));
        expect(await style(warning, 'border-left-color')).toBe(rgb(a.colours.warning));
        expect(Number.parseFloat(await style(warning, 'border-left-width'))).toBeGreaterThanOrEqual(4);
        await expect(warning.locator('svg').first()).toBeVisible();
        await gallery.close();
      });
    // Then Simple Mode in every one: the same mark and plain header (chosen in Pro Mode, which alone chooses).
    for (const a of list)
      await test.step(`${a.name} in Simple Mode`, async () => {
        await toProMode(app, win);
        await chooseMenuItem(app, `appearance-${a.id}`);
        await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
        await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
        const simple = win.getByTestId('simple-mode');
        await expect(simple).toBeVisible();
        await plainHeader(simple.locator('header').first(), 'Drashti', a);
      });
    await app.close();
  });
}

/*
 * alpha.31 (the owner's approved picture, 22 Dec 2026): the live slide is marked by a bar of LIVE's red down its start, 4
 * px wide, in place of the red light under it; with more contrast the light under it stays. Either way it is on the live
 * slide alone and moves with it in the same frame.
 */
test('the live slide’s red mark, a bar down its start (with more contrast a glow beneath), is on the live thumbnail alone and moves with it at once', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  const thumbs = win.getByTestId('slide-thumb');
  await expect(thumbs.first()).toBeVisible();
  /** Which thumbnails have the bar, whole, and which glow red beneath (the live colour in their shadow). */
  const red = rgb(activePaint(DEFAULT_DARK.id).live);
  const marked = (how: 'bar' | 'glow') =>
    thumbs.evaluateAll(
      (all, { how, red }) =>
        all.flatMap((t, i) => {
          const s = getComputedStyle(t);
          const bar =
            s.backgroundImage === `linear-gradient(${red}, ${red})` &&
            s.backgroundSize === '4px 100%' &&
            s.backgroundRepeat === 'no-repeat';
          return (how === 'bar' ? bar : s.boxShadow.includes('rgba(212, 42, 49')) ? [i] : [];
        }),
      { how, red },
    );
  // Nothing live yet: no mark.
  expect(await marked('bar')).toEqual([]);
  expect(await marked('glow')).toEqual([]);
  for (const i of [1, 0, 2]) {
    await thumbs.nth(i).click();
    await expect(thumbs.nth(i)).toHaveAttribute('aria-current', 'true');
    // In the same frame as the border: no transition or animation on it.
    expect(await marked('bar')).toEqual([i]);
    expect(await marked('glow'), 'one mark, never both').toEqual([]);
    expect(await style(thumbs.nth(i), 'transition-duration')).toBe('0s');
    expect(await style(thumbs.nth(i), 'animation-name')).toBe('none');
  }
  await win.emulateMedia({ contrast: 'more' });
  for (const i of [1, 2]) {
    await thumbs.nth(i).click();
    await expect(thumbs.nth(i)).toHaveAttribute('aria-current', 'true');
    expect(await marked('glow'), 'with more contrast').toEqual([i]);
  }
  await app.close();
});

/**
 * What in a page costs a computer without a graphics chip (app.css, "Depth"): a soft shadow round a rounded
 * corner, any gradient but the primary's and the decoration's (Session 44: the header and the title strips,
 * static), and a shape filled with a gradient (the mark is flat beside a name), each a new way of drawing for the
 * chip to work out; and a layer of its own (will-change), which is put together again at every frame. A
 * decoration's gradient never moves and is never on a show control or the live picture, and no words are ever
 * filled with one. Slides themselves (inside a scene) are the audience's. So is the graphics chip's own warm-up
 * (Session 60, X21: operator/PanelWarmUp.tsx, marked data-chip-warm-up): it draws only where Chromium draws WITH a
 * chip, the chip's ways of drawing made ahead or kept, and chipWarmUps holds it to its own rules. The new look's
 * measured ways are allowed, each by its exact name (measured-ways.ts).
 */
async function newWaysToDraw(page: Page) {
  const ways = await page.evaluate(() => {
    const found: string[] = [];
    const parts = (list: string) => {
      const out: string[] = [];
      let depth = 0;
      let part = '';
      for (const ch of list) {
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) {
          out.push(part);
          part = '';
        } else part += ch;
      }
      if (part.trim() !== '') out.push(part);
      return out;
    };
    // The moving light is named as such, and whether the page says a graphics chip is there (measured-ways.ts).
    const name = (el: Element, pseudo: string | null) =>
      el.closest('.light31')
        ? `the moving light${document.documentElement.dataset['chip'] === 'yes' ? '' : ', without a chip'}: ${el.tagName.toLowerCase()}${pseudo ?? ''}`
        : // The window's name is its heading's letters, whichever part of it wears the metal (styles/shine31.css).
          `${el.matches('h1 [data-press31]') ? 'h1' : (el.getAttribute('data-testid') ?? el.tagName.toLowerCase())}${pseudo ?? ''} ${(el.getAttribute('class') ?? '').slice(0, 60)}`;
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('[data-testid="scene"]')) continue;
      // The graphics chip's own warm-up (chipWarmUps below holds it to its own rules).
      if (el.closest('[data-chip-warm-up]')) continue;
      // A live look's touch (Session 60, the owner's Q60-36 (3)): only where Chromium draws with a graphics chip,
      // after the window has opened; lookTouches below holds it to its own rules.
      if (el.closest('[data-touch-layer]')) continue;
      for (const pseudo of [null, '::before', '::after']) {
        const st = getComputedStyle(el, pseudo);
        if (pseudo !== null && st.content === 'none') continue;
        if (st.boxShadow !== 'none') {
          const corner = Math.max(
            ...[
              st.borderTopLeftRadius,
              st.borderTopRightRadius,
              st.borderBottomLeftRadius,
              st.borderBottomRightRadius,
            ].map((r) => Number.parseFloat(r) || 0),
          );
          for (const shadow of parts(st.boxShadow)) {
            if (shadow.includes('inset')) continue;
            const [, , blur = 0, spread = 0] = [
              ...shadow.replace(/rgba?\([^)]*\)/gu, '').matchAll(/(-?[\d.]+)px/gu),
            ].map((m) => Number(m[1]));
            if (blur > 0 && spread + corner > 0)
              found.push(
                `${name(el, pseudo)}: a blur round a ${String(corner)} px corner (${shadow.trim()})`,
              );
          }
        }
        if (st.backgroundImage.includes('gradient(')) {
          const primary = pseudo === null && el.getAttribute('data-variant') === 'primary';
          const decoration = pseudo === null && el.matches('[data-header], [data-strip], [data-decoration]');
          // The owner's alpha.25 surface light is a separate decoration category. Do not exempt its host:
          // every old blur, layer, SVG, text-fill and static-decoration check below still applies.
          const surface =
            pseudo === '::after' &&
            st.animationName === 'live-surface-drift' &&
            el.matches(
              // The middle's host is its direct main in every look (live-surfaces.css, CI run 46805865714): the
              // column itself is no host, so a light on it is reported as a new way of drawing (a second light).
              '[data-testid="column-left"], [data-testid="column-middle"] > main, [data-testid="column-left"] > [data-depth-column-content], [data-testid="column-middle"] > [data-depth-column-content], [data-testid="column-left"] [data-strip], [data-testid="column-middle"] [data-strip]',
            );
          if (surface) {
            const root = document.documentElement.dataset;
            const state = root['liveSurfaces'];
            const safe =
              root['chip'] === 'yes' &&
              root['opened'] !== undefined &&
              root['moving'] === 'on' &&
              (root['interfaceMotion'] === 'calm' || root['interfaceMotion'] === 'lively') &&
              !matchMedia('(prefers-reduced-motion: reduce)').matches &&
              !matchMedia('(forced-colors: active)').matches &&
              (state === 'moving' || state === 'paused');
            if (!safe) found.push(`${name(el, pseudo)}: surface light outside its motion holds`);
            if (
              st.pointerEvents !== 'none' ||
              st.position !== 'absolute' ||
              st.zIndex !== '-1' ||
              st.content !== '""'
            )
              found.push(`${name(el, pseudo)}: surface light is not decoration below its content`);
            const host = getComputedStyle(el);
            if (host.transform !== 'none' || host.opacity !== '1' || host.animationName !== 'none')
              found.push(`${name(el, pseudo)}: a surface host moves or fades its content`);
            const animations = document
              .getAnimations()
              .filter(
                (a) =>
                  a instanceof CSSAnimation &&
                  a.animationName === 'live-surface-drift' &&
                  (a.effect as KeyframeEffect | null)?.target === el,
              );
            if (animations.length !== 1)
              found.push(
                `${name(el, pseudo)}: expected one surface timeline, got ${String(animations.length)}`,
              );
            for (const animation of animations) {
              const expected = state === 'paused' ? 'paused' : 'running';
              if (animation.playState !== expected)
                found.push(`${name(el, pseudo)}: surface timeline is not ${expected}`);
              for (const frame of (animation.effect as KeyframeEffect).getKeyframes())
                if (
                  Object.keys(frame).some(
                    (key) => !['offset', 'computedOffset', 'easing', 'composite', 'transform'].includes(key),
                  )
                )
                  found.push(`${name(el, pseudo)}: surface animation uses a non-compositor property`);
            }
          }
          if (!primary && !decoration && !surface) found.push(`${name(el, pseudo)}: ${st.backgroundImage}`);
          if (decoration) {
            const seconds = (list: string) =>
              Math.max(...list.split(',').map((t) => Number.parseFloat(t) || 0));
            const moving =
              st.animationName !== 'none' ||
              (seconds(st.transitionDuration) > 0 && /all|background/u.test(st.transitionProperty));
            if (moving) found.push(`${name(el, pseudo)}: a gradient that moves`);
            if (
              el.matches('[data-show-control]') ||
              el.querySelector('[data-show-control], [data-testid="live-preview"]')
            )
              found.push(`${name(el, pseudo)}: a gradient under a show control or the live picture`);
          }
        }
        if (st.backgroundClip === 'text' || st.getPropertyValue('-webkit-background-clip') === 'text')
          found.push(`${name(el, pseudo)}: words filled with a picture or a gradient`);
        if (st.willChange !== 'auto')
          found.push(`${name(el, pseudo)}: a layer of its own (${st.willChange})`);
        if (pseudo === null && el instanceof SVGElement && `${st.fill} ${st.stroke}`.includes('url('))
          found.push(`${name(el, pseudo)}: a shape filled with a gradient`);
      }
    }
    // Wherever the surface light is on, the middle's is drawn, on its direct main, and only there: the column's own
    // ::after (its host before CI run 46805865714) draws nothing, so the middle never has two lights.
    const html = document.documentElement.dataset;
    const lit =
      html['chip'] === 'yes' &&
      html['opened'] !== undefined &&
      html['moving'] === 'on' &&
      (html['interfaceMotion'] === 'calm' || html['interfaceMotion'] === 'lively') &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !matchMedia('(forced-colors: active)').matches &&
      (html['liveSurfaces'] === 'moving' || html['liveSurfaces'] === 'paused');
    const middle = document.querySelector('[data-testid="column-middle"]');
    if (lit && middle) {
      const host = middle.querySelector(':scope > main');
      const light = host ? getComputedStyle(host, '::after') : null;
      if (
        light?.content !== '""' ||
        light.animationName !== 'live-surface-drift' ||
        !light.backgroundImage.includes('gradient(')
      )
        found.push("column-middle > main::after: the middle's surface light is not drawn on its host");
      const old = getComputedStyle(middle, '::after');
      if (old.content !== 'none' || old.animationName !== 'none' || old.backgroundImage !== 'none')
        found.push('column-middle::after: the old surface host still draws (a second light)');
    }
    return [...new Set(found)];
  });
  return unmeasuredWays(ways);
}

/**
 * The graphics chip's own warm-up in the operator window (Session 60, X21: operator/PanelWarmUp.tsx), marked
 * data-chip-warm-up and passed over by newWaysToDraw: the Stream panel's pieces drawn unseen while the LIVE picture
 * warms up (in its black box, under brightness(0)), and the keeper of the primary button's kind (a speck under a
 * cover of the heading's own colour). Where Chromium draws without a graphics chip there is none of it at all; where it
 * draws with one, the keeper is always there; and each is unreachable and unread, and as small and unseen as built.
 * The structural motion's warm-up (s60-motion, ui/structure-warm-up.tsx) is the chip's own too, made another way, so it
 * has rules of its own: the Library sheet's pieces in colour under the LIVE warm-up's black covers, and two tiles on the
 * window each under black covers of its own, only while the LIVE picture warms up. It draws the Library's own search
 * field as the native input it is, as the Library draws it, so its rule is that nothing in it can take focus (inert,
 * out of the tab order), not that none of it is a field.
 */
async function chipWarmUps(page: Page, what: string): Promise<void> {
  const { chipless, warming, marks } = await page.evaluate(async () => ({
    chipless: await (globalThis as PageGlobals).drashti.app.noGpu(),
    warming: document.querySelector('[data-testid="live-preview"] [data-warm-up]') !== null,
    marks: [...document.querySelectorAll('[data-chip-warm-up]')].map((el) => {
      const box = el.getBoundingClientRect();
      const black = (c: Element) => {
        const st = getComputedStyle(c);
        return st.backgroundColor === 'rgb(0, 0, 0)' && Number(st.opacity) >= 0.999;
      };
      const over = (c: Element) => {
        const b = c.getBoundingClientRect();
        return b.left <= box.left && b.top <= box.top && b.right >= box.right && b.bottom >= box.bottom;
      };
      const tile = el.matches('[data-warm-native-window], [data-warm-native-empty]');
      return {
        id:
          el.getAttribute('data-testid') ??
          (el.matches('[data-warm-structure]')
            ? 'structure-warm-up'
            : tile
              ? 'structure-warm-tile'
              : el.tagName.toLowerCase()),
        hidden: el.getAttribute('aria-hidden') === 'true',
        inert: el instanceof HTMLElement && el.inert,
        width: box.width,
        height: box.height,
        where: el.parentElement?.closest('[data-testid="live-preview"]')
          ? 'the LIVE picture'
          : el.closest('#live-preview-title')
            ? 'the LIVE heading'
            : 'elsewhere',
        // Its own layers each drawn black (the tray's), and nothing in it that can be reached.
        unfiltered: [...el.querySelectorAll('*')].filter((inner) => {
          const st = getComputedStyle(inner);
          return st.willChange !== 'auto' && st.filter !== 'brightness(0)';
        }).length,
        reachable: el.querySelectorAll('button, a[href], input, select, textarea, [tabindex]').length,
        // What could take focus: anything not under an inert root, or in the tab order.
        focusable: [...el.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')].filter(
          (t) => t.closest('[inert]') === null || (t instanceof HTMLElement && t.tabIndex >= 0),
        ).length,
        onBody: el.parentElement === document.body,
        // Under black: the root under the LIVE warm-up's last cover, beside it and above it; each tile under its own.
        covered: tile
          ? [...el.children].some((c) => black(c) && over(c))
          : [...(el.parentElement?.children ?? [])].some(
              (c) =>
                c.matches('[data-warm-final-cover]') &&
                black(c) &&
                over(c) &&
                Number(getComputedStyle(c).zIndex) > Number(getComputedStyle(el).zIndex),
            ),
      };
    }),
  }));
  if (chipless) {
    expect(marks, `${what}: none of the chip's warm-up without a graphics chip`).toEqual([]);
    return;
  }
  expect(
    marks.map((m) => m.id),
    `${what}: the primary's kind kept, with a graphics chip`,
  ).toContain('panel-kind-keeper');
  const structure = marks.filter((m) => m.id === 'structure-warm-up').length;
  const tiles = marks.filter((m) => m.id === 'structure-warm-tile').length;
  expect(
    structure,
    `${what}: one structural warm-up at most, and only while the LIVE picture warms up`,
  ).toBeLessThanOrEqual(warming ? 1 : 0);
  expect([0, 2 * structure], `${what}: the structural warm-up's two window tiles, only with it`).toContain(
    tiles,
  );
  for (const m of marks) {
    expect(m, `${what}: ${m.id}`).toMatchObject({ hidden: true, inert: true, focusable: 0 });
    if (m.id === 'structure-warm-up' || m.id === 'structure-warm-tile') {
      const unseen = `${what}: the structural warm-up, in colour under black, nothing in it can take focus`;
      expect(m, unseen).toMatchObject(
        m.id === 'structure-warm-up'
          ? { where: 'the LIVE picture', covered: true }
          : { onBody: true, covered: true },
      );
      continue;
    }
    expect(m, `${what}: ${m.id}`).toMatchObject({ reachable: 0 });
    if (m.id === 'panel-kind-keeper') {
      const speck = `${what}: the keeper, a speck in the LIVE heading`;
      expect(m, speck).toMatchObject({ where: 'the LIVE heading' });
      expect(m.width * m.height, speck).toBeLessThanOrEqual(32 * 16);
    } else {
      const tray = `${what}: the warm-up's pieces in the LIVE picture's black box, each layer black`;
      expect(m, tray).toMatchObject({ id: 'panel-warm-up', where: 'the LIVE picture', unfiltered: 0 });
    }
  }
}

for (const { family, list } of FAMILY_IDS)
  test(`${family} (${list.map((a) => a.name).join(', ')}): in the window, Simple Mode, the Appearance window and every component: no new way of drawing, no layer of its own`, async () => {
    // Each new way of drawing costs a computer without a graphics chip a pause the first time (CI's Mac:
    // 100–600 ms each, in the Performance check's slide changes), and each layer costs it every frame,
    // so every appearance keeps to the few ways it needs and adds no layer.
    // Said softly: a way not allowed fails the test, and every later colour and window is looked at all the same.
    test.setTimeout(90_000 * list.length);
    const { app } = await launchApp({ DRASHTI_DIAGNOSTICS: '1' });
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const a of list)
      await test.step(a.name, async () => {
        await toProMode(app, win);
        // Nothing live, as the window first is.
        await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
        await chooseMenuItem(app, `appearance-${a.id}`);
        await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
        expect.soft(await newWaysToDraw(win), 'the window, nothing live').toEqual([]);
        await chipWarmUps(win, 'the window, nothing live');
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          const [p] = await d.library.listPresentations();
          await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex: 0 });
        });
        await expect(win.getByTestId('live-preview')).toHaveClass(/border-live/u);
        expect.soft(await newWaysToDraw(win), 'the window in a show').toEqual([]);
        await chipWarmUps(win, 'the window in a show');
        await chooseMenuItem(app, 'keyboard-shortcuts');
        await expect(win.getByRole('dialog')).toBeVisible();
        expect.soft(await newWaysToDraw(win), 'a dialog').toEqual([]);
        await win.keyboard.press('Escape');
        await expect(win.getByRole('dialog')).toHaveCount(0);
        await chooseMenuItem(app, 'appearance-window');
        await expect(win.getByTestId('appearance-dialog')).toBeVisible();
        // Mac's large appearance sheet needs its actual entrance paint before background timelines are enumerated.
        await settled(win);
        await expect
          .configure({ soft: true, timeout: 5000 })
          .poll(() => newWaysToDraw(win), { message: 'the Appearance window' })
          .toEqual([]);
        await win.keyboard.press('Escape');
        await expect(win.getByRole('dialog')).toHaveCount(0);

        const opened = app.waitForEvent('window', { predicate: (w) => w.url().includes('gallery.html') });
        await chooseMenuItem(app, 'component-gallery');
        const gallery: Page = await opened;
        await expect(gallery.getByRole('heading', { name: 'Component gallery' })).toBeVisible();
        expect.soft(await newWaysToDraw(gallery), 'the component gallery').toEqual([]);
        await gallery.getByRole('button', { name: 'Open a dialog' }).click();
        await expect(gallery.getByRole('dialog')).toBeVisible();
        // The key that opened it is still coming up under the mouse: its shadow is read at rest, not halfway.
        await settled(gallery);
        expect.soft(await newWaysToDraw(gallery), 'the gallery’s dialog').toEqual([]);
        await gallery.close();

        await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
        await expect(win.getByTestId('simple-mode')).toBeVisible();
        await settled(win);
        expect.soft(await newWaysToDraw(win), 'Simple Mode').toEqual([]);
        await lookTouches(win, a);
      });
    await app.close();
  });

/**
 * A live look's touch (Session 60): never where Chromium draws without a graphics chip; with one, only in the header
 * and over the band, unreachable and unread, no layer of its own (will-change) and nothing in it a show control;
 * and a still look draws none.
 */
async function lookTouches(page: Page, a: Appearance): Promise<void> {
  // Once Chromium has said whether it draws with a graphics chip (data-chip: unknown until then).
  await expect(page.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
  const { chipless, layers } = await page.evaluate(() => ({
    chipless: document.documentElement.dataset['chip'] === 'no',
    layers: [...document.querySelectorAll('[data-touch-layer]')].map((el) => ({
      where: el.getAttribute('data-touch-layer'),
      inHeader: el.parentElement?.matches('[data-header]') === true,
      hidden: el.getAttribute('aria-hidden') === 'true',
      inert: el instanceof HTMLElement && el.inert,
      willChange: [el, ...el.querySelectorAll('*')].filter((x) => getComputedStyle(x).willChange !== 'auto')
        .length,
      reachable: el.querySelectorAll(
        'button, a[href], input, select, textarea, [tabindex], [data-show-control]',
      ).length,
    })),
  }));
  if (chipless || a.moving === undefined) {
    expect(layers, `${a.name}: no touch ${chipless ? 'without a graphics chip' : 'in a still look'}`).toEqual(
      [],
    );
    return;
  }
  for (const l of layers) {
    expect(l, `${a.name}: its touch`).toMatchObject({
      hidden: true,
      inert: true,
      willChange: 0,
      reachable: 0,
    });
    if (l.where === 'header')
      expect(l.inHeader, `${a.name}: the header's touch is inside the header`).toBe(true);
    else expect(l.where).toBe('band');
  }
}
