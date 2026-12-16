import { expect, test, type Page } from '@playwright/test';
import { appendFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slidesOf,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { makeTestVideo } from './test-media';
import { dispatch } from './time-bar-helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * sc-panim, round 5 (PANIM_R5=look or e054; opt-in, tests/ui29-sc-panim.playwright.config.ts). Each build of
 * PANIM_BUILDS ("name=dir,...") in turn, with the graphics chip and Lively, unthrottled; one JSON line a state in
 * PANIM_LINES, for two builds to be compared line by line. Placeholder content only.
 * - look: what a slide row's group colour bars show as the pointer crosses 8 rows, and when: at the pointer's event, in
 *   the next frame's animation callbacks, after that frame's layout (a ResizeObserver made after the app's), at the
 *   frame after, and settled; and what a Lively presentation row hover paints (each paint's style but its moving
 *   transform, its keyframes and timing, and its host's position) as the pointer crosses 5 rows; then, with reduced
 *   motion, that the same hovers paint nothing.
 * - e054: the play bars' group-has rule (LIVE's room shown when what is under it has something) with nothing playing, a
 *   video cued, a video playing, and both; and the deck card's trash reached by the keyboard (Tab from the chosen card,
 *   Enter; Undo puts it back). In each state, what every group-has utility sets.
 */

interface Build {
  name: string;
  dir: string;
}
const WHICH = process.env['PANIM_R5'] ?? '';
const builds: Build[] = (process.env['PANIM_BUILDS'] ?? 'this=.').split(',').map((pair) => {
  const [name = '', dir = '.'] = pair.split('=');
  return { name, dir };
});
const out = process.env['PANIM_LINES'] ?? join(process.cwd(), 'panim-r5.jsonl');
const PARK = { x: 720, y: 880 };

const write = (build: Build, state: string, lines: string[]) => {
  appendFileSync(out, `${JSON.stringify({ build: build.name, mode: WHICH, state, lines })}\n`);
};

async function opened(build: Build) {
  process.env['DRASHTI_E2E_APP_DIR'] = build.dir;
  const { app } = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await setUpPlaceholderShow(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await expect(slidesOf(win, KIRTAN).first()).toBeVisible();
  await letTimePass(win, 1000, 'the show settles before anything is read');
  return { app, win };
}

/** Every element a group-has utility styles, with what those utilities set (as round 2's fingerprint). */
const groupHasLook = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll('[class*="group-has-"]')].map((el, i) => {
      const st = getComputedStyle(el);
      const near = el.closest('[data-testid]')?.getAttribute('data-testid') ?? '';
      return `${String(i)} ${el.localName} in ${near}: ${st.visibility} ${st.opacity} ${st.display} mr ${st.marginRight} w ${st.width} ${st.overflowX} pr ${st.paddingRight}`;
    }),
  );

async function look(build: Build) {
  const { app, win } = await opened(build);
  try {
    // The bars: when each value is there, from a listener the page's own come after.
    await win.evaluate(() => {
      const seen: Record<string, string>[] = [];
      Reflect.set(globalThis, '__panimBars', seen);
      const values = (row: Element) =>
        [...row.querySelectorAll<HTMLElement>('[data-group-colour-bar]')]
          .map((bar) => bar.style.getPropertyValue('--identity-group-display') || '-')
          .join(' ');
      document.addEventListener(
        'pointerover',
        (event) => {
          const row =
            event.target instanceof Element ? event.target.closest('[data-testid="slide-thumb"]') : null;
          if (!row || (event.relatedTarget instanceof Node && row.contains(event.relatedTarget))) return;
          const at: Record<string, string> = { event: values(row) };
          requestAnimationFrame(() => {
            at['frame'] = values(row);
            const after = new ResizeObserver(() => {
              at['layout'] = values(row);
              after.disconnect();
            });
            after.observe(row);
            requestAnimationFrame(() => {
              at['next'] = values(row);
              seen.push(at);
            });
          });
        },
        true,
      );
    });
    const rows = win.locator('[data-testid="slide-thumb"]:has([data-group-colour-bar])');
    const n = Math.min(await rows.count(), 8);
    const settled: string[] = [];
    for (let i = 0; i < n; i++) {
      const box = await rows.nth(i).boundingBox();
      if (!box) continue;
      await win.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 4 });
      await letTimePass(win, 200, 'the row under the pointer settles');
      settled.push(
        `row ${String(i)}: ${(
          await rows
            .nth(i)
            .locator('[data-group-colour-bar]')
            .evaluateAll((bars) =>
              bars.map(
                (bar) =>
                  `${(bar as HTMLElement).style.getPropertyValue('--identity-group-display') || '-'} ${getComputedStyle(bar).backgroundColor}`,
              ),
            )
        ).join(' | ')}`,
      );
    }
    await win.mouse.move(PARK.x, PARK.y, { steps: 4 });
    await letTimePass(win, 200, 'the last row left');
    const timed = await win.evaluate(
      () => Reflect.get(globalThis, '__panimBars') as Record<string, string>[],
    );
    write(
      build,
      'bars when',
      timed.map((at, i) => `${String(i)} ${JSON.stringify(at)}`),
    );
    write(build, 'bars settled', settled);

    // The Lively row hover's paints, each read as soon as the pointer is on its row; each hover's paints ended first.
    await openLibrary(win);
    const library = win.getByTestId('presentation-row');
    const m = Math.min(await library.count(), 5);
    const paints: string[] = [];
    for (let i = 0; i < m; i++) {
      const box = await library.nth(i).boundingBox();
      if (!box) continue;
      await win.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 4 });
      paints.push(
        ...(await win.evaluate((i) => {
          const hosts = [...document.querySelectorAll('[data-testid="presentation-row"]')];
          return [
            ...document.querySelectorAll<HTMLElement>(
              '[data-testid="presentation-row"] [data-operator-motion-paint]',
            ),
          ].map((paint) => {
            const host = paint.parentElement;
            if (!host) return `hover ${String(i)}: a paint with no host`;
            const style = [...Array.from(paint.style)]
              .filter((name) => name !== 'transform')
              .map((name) => `${name}:${paint.style.getPropertyValue(name)}`)
              .join(';');
            const animations = paint.getAnimations().map((animation) => {
              const effect = animation.effect as KeyframeEffect;
              const timing = effect.getTiming();
              return JSON.stringify({
                keyframes: effect
                  .getKeyframes()
                  .map((frame) => Object.entries(frame).filter(([name]) => name !== 'computedOffset')),
                duration: timing.duration,
                delay: timing.delay,
                easing: timing.easing,
                iterations: timing.iterations,
                fill: timing.fill,
              });
            });
            return `hover ${String(i)}: row ${String(hosts.indexOf(host))} ${paint.dataset['operatorMotionPaint'] ?? ''} host ${host.style.position || '-'}/${host.style.isolation || '-'} | ${style} | ${animations.join(' ')}`;
          });
        }, i)),
      );
      await letTimePass(win, 600, "the hover's paints end");
    }
    write(build, 'row paints', paints);
    // Reduced motion: the same hovers paint nothing.
    await win.emulateMedia({ reducedMotion: 'reduce' });
    const reduced: string[] = [];
    for (let i = 0; i < m; i++) {
      const box = await library.nth(i).boundingBox();
      if (!box) continue;
      await win.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 4 });
      reduced.push(
        `hover ${String(i)}: ${String(await win.locator('[data-operator-motion-paint]').count())} paints`,
      );
    }
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    write(build, 'row paints, reduced motion', reduced);
  } finally {
    await app.close();
  }
}

async function e054(build: Build) {
  const { app, win } = await opened(build);
  try {
    const states: [string, string[]][] = [];
    const room = async (state: string) => {
      const bars = win.locator('.group\\/playing-bars > div:first-child');
      const shown = await bars.evaluateAll((list) =>
        list.map((el) => {
          const under = el.parentElement?.querySelector('[data-live-under]');
          return `room ${getComputedStyle(el).display}, rows ${String(el.querySelectorAll('[data-testid="time-bar-row"]').length)}, under ${under && under.childElementCount > 0 ? 'has something' : 'empty'}`;
        }),
      );
      states.push([state, [...shown, ...(await groupHasLook(win))]]);
    };
    const dir = mkdtempSync(join(tmpdir(), 'drashti-panim-r5-'));
    const file = await makeTestVideo(win, join(dir, 'Placeholder cue clip.webm'), { seconds: 12, hue: 90 });
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await room('play bars: nothing');
    expect((await dispatch(win, { type: 'cueVideo', mediaId })).ok).toBe(true);
    await expect(win.getByTestId('video-cue')).toBeVisible();
    await room('play bars: a video cued, nothing playing');
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
    });
    await expect(win.getByTestId('time-bar-row').first()).toBeVisible({ timeout: 15_000 });
    await room('play bars: a video cued and one playing');
    expect((await dispatch(win, { type: 'cancelVideoCue' })).ok).toBe(true);
    await expect(win.getByTestId('video-cue')).toHaveCount(0);
    await room('play bars: a video playing');
    await dispatch(win, { type: 'clearLayer', layer: 'background' });
    await expect(win.getByTestId('time-bar-row')).toHaveCount(0, { timeout: 15_000 });
    await room('play bars: nothing again');

    // The deck's card: chosen, then its trash by the keyboard alone.
    const open = win.getByTestId('open-playlist');
    const cards = open.getByTestId('playlist-item');
    const before = await cards.count();
    const deck = cards.filter({ hasText: KIRTAN }).first();
    await deck.click();
    await win.mouse.move(PARK.x, PARK.y);
    const trash = open.getByRole('button', { name: `Remove “${KIRTAN}” from the playlist` });
    await deck.focus();
    const tabs: string[] = [];
    for (let i = 0; i < 8 && !(await trash.evaluate((el) => el === document.activeElement)); i++) {
      await win.keyboard.press('Tab');
      tabs.push(
        await win.evaluate(
          () =>
            document.activeElement?.getAttribute('aria-label') ??
            document.activeElement?.textContent.slice(0, 30) ??
            '',
        ),
      );
    }
    await expect(trash).toBeFocused();
    const shown = await trash.evaluate((el) => {
      const st = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return `trash: ${st.visibility} ${st.opacity} ${String(Math.round(box.width))}x${String(Math.round(box.height))} tabindex ${el.getAttribute('tabindex') ?? '-'}`;
    });
    states.push(['deck trash focused', [`tabs: ${tabs.join(' > ')}`, shown, ...(await groupHasLook(win))]]);
    await win.keyboard.press('Enter');
    await expect(cards).toHaveCount(before - 1);
    const undo = win.getByTestId('undo-removal');
    await expect(undo).toContainText(KIRTAN);
    states.push([
      'deck trash pressed',
      [
        `cards ${String(before)} -> ${String(await cards.count())}`,
        `undo: ${(await undo.textContent()) ?? ''}`,
      ],
    ]);
    await undo.getByRole('button', { name: /Undo/u }).click();
    await expect(cards).toHaveCount(before);
    states.push(['deck put back', [`cards ${String(await cards.count())}`, ...(await groupHasLook(win))]]);
    for (const [state, lines] of states) write(build, state, lines);
  } finally {
    await app.close();
  }
}

if (WHICH === 'look' || WHICH === 'e054')
  for (const build of builds)
    test(`${WHICH} (${build.name})`, async () => {
      test.setTimeout(180_000);
      await (WHICH === 'look' ? look(build) : e054(build));
    });
