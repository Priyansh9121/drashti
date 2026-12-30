import type { BrowserWindow } from 'electron';
import { ACTIVE_PAINTS, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  slidesOf,
} from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { makeTestTone } from '../helpers/shows/test-media';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { dispatch, row } from '../helpers/seeing/time-bar-helpers';

/*
 * The accessibility checks' gaps, closed (Sessions 31–36, A11Y-3): Shift+Tab in a dialog, a check with a
 * tooltip open, forced colours (Windows' contrast themes), and an output under reduced motion. Placeholder
 * words only.
 */

test('Shift+Tab goes round inside a dialog, never out of it', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.keyboard.press('Shift+Slash');
  const sheet = win.getByTestId('keys-sheet');
  await expect(sheet).toBeVisible();
  const inside = () =>
    win.evaluate(() => {
      const dialog = document.querySelector('[data-testid="keys-sheet"]');
      return dialog !== null && document.activeElement !== null && dialog.contains(document.activeElement);
    });
  const stops = new Set<string>();
  for (let i = 0; i < 30; i++) {
    await win.keyboard.press('Shift+Tab');
    expect(await inside(), `Shift+Tab ${String(i + 1)} left the dialog`).toBe(true);
    stops.add(await win.evaluate(() => document.activeElement?.outerHTML.slice(0, 60) ?? ''));
  }
  // It went round (more than one stop), always inside.
  expect(stops.size).toBeGreaterThan(1);
  await app.close();
});

test('with a tooltip open the window passes the accessibility checks, and the tooltip says what it is for', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // The computer's own pointer, wherever it lies, is told to a window just opened, once: come after the hover below, it
  // took the mouse off the key before its card was up (30 Dec 2026; sound-rails.spec.ts).
  await letTimePass(win, 1500, 'the computer’s own pointer has been told to the new window');
  // The mouse has the bar's card, a picture of what the key's own words say (alpha.31); the keyboard the tip.
  await win.getByTestId('open-stream').hover();
  await expect(win.getByTestId('top-card')).toContainText('Off air');
  await expectNoSeriousA11yIssues(win, 'the operator window with a card open');
  await win.mouse.move(1, 1);
  await expect(win.getByTestId('top-card')).toHaveCount(0);
  await win.getByTestId('open-network').focus();
  await win.keyboard.press('Shift+Tab');
  await expect(win.getByTestId('open-stream')).toBeFocused();
  const tip = win.getByRole('tooltip');
  await expect(tip).toBeVisible();
  // Its name first since alpha.24 (uitop), as it may show its icon alone.
  await expect(tip).toContainText('Stream: to YouTube, and recording');
  await expectNoSeriousA11yIssues(win, 'the operator window with a tooltip open');
  await app.close();
});

/** What forced colours keep that tells the chosen tab from the others: its underline, outline or border. */
const tabMarks = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
      .filter((t) => t.offsetParent !== null)
      .map((t) => {
        const s = getComputedStyle(t);
        return {
          chosen: t.getAttribute('aria-selected') === 'true',
          mark: `${s.textDecorationLine} ${s.outlineStyle} ${s.borderBottomStyle}`,
        };
      }),
  );

test('in forced colours (a Windows contrast theme) the chosen tab and the focus can still be seen, and the checks pass', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // The library's tabs (Session 44: in its sheet over the left column).
  await openLibrary(win);
  // P1 Direction A: full-bleed columns, one divider line (a28-ui-frame; appearance-professional 434ad1d50).
  // The former inset and ground ring are absent in normal colours too; the divider contrast is checked below.
  // alpha.29: Pro Mode's right column is the Console arrangement's (68105b6ba, d10581c36; ArrangementGrid.tsx), its LIVE
  // in its own slot straight inside it, with no inner viewport of Depth's between (BUILD-SPEC.md §1: "right: LIVE ...").
  const depthPaint = () =>
    win.getByTestId('column-right').evaluate((el) => {
      const room = el.querySelector(':scope > [data-arrangement-slot="live"]');
      return [
        document.documentElement.getAttribute('data-window-look'),
        room ? getComputedStyle(room).marginTop : null,
        getComputedStyle(el, '::before').content,
      ];
    });
  expect(await depthPaint(), "Depth's full-bleed frame (P1 Direction A)").toEqual(['depth', '0px', 'none']);
  await win.emulateMedia({ forcedColors: 'active' });
  expect(await depthPaint(), 'forced colours: none of Depth paints').toEqual(['depth', '0px', 'none']);
  const marks = await tabMarks(win);
  const chosen = marks.filter((m) => m.chosen).map((m) => m.mark);
  const others = marks.filter((m) => !m.chosen).map((m) => m.mark);
  expect(chosen.length).toBeGreaterThan(0);
  expect(others.length).toBeGreaterThan(0);
  // Every chosen tab carries a mark no other tab has (backgrounds, which showed it, are the system's own here).
  for (const mark of chosen) expect(others, `the chosen tab's ${mark}`).not.toContain(mark);
  // The keyboard's place: an outline, which forced colours keep.
  await win.keyboard.press('Tab');
  expect(
    await win.evaluate(() => getComputedStyle(document.activeElement ?? document.body).outlineStyle),
  ).not.toBe('none');
  // The system's theme sets every colour here: axe's contrast reading is left out (a11y.ts says why). It never
  // measured here before either: at d032357 all 87 words were "incomplete", the lamp's light (a ::before) under them.
  await expectNoSeriousA11yIssues(win, 'the operator window in forced colours', undefined, [
    'color-contrast',
  ]);
  await app.close();
});

// D6: the approved Console keeps its quiet 1px rest line. Hold the original3:1 floor on BOTH
// neighbours during hover, keyboard focus and actual dragging, for every approved palette.
// At one pixel to a px, as most halls' screens draw: half a pixel off, a line of 1 px is smeared over two there.
test('Console divider lines retain their quiet paint and meet 3:1 on both neighbours when active, in every colour', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_LIGHT.id }, undefined, {}, [
    ...PLAIN_COLOURS,
    '--force-device-scale-factor=1',
  ]);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'))).toEqual(
      { ok: true },
    );
    /** Both dividers on both their sides; `as`, the state asked of a divider's target: whether it has it. */
    const readPairs = (quiet: string, as = '*') =>
      win.evaluate(
        ({ quiet, as }) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('No colour reader');
          const pixel = () =>
            `#${[...ctx.getImageData(0, 0, 1, 1).data]
              .slice(0, 3)
              .map((c) => c.toString(16).padStart(2, '0'))
              .join('')}`;
          const columns = ['left', 'middle', 'right'].map((zone) => {
            const column = document.querySelector(`[data-testid="column-${zone}"]`);
            if (!column) throw new Error(`Missing ${zone} column`);
            if (zone !== 'right') return column;
            const live = column.querySelector(':scope > [data-arrangement-slot="live"]');
            if (!live) throw new Error("Missing the right column's LIVE slot");
            return live;
          });
          return ['list', 'live'].flatMap((divider, i) => {
            const zone = ['left', 'middle'][i] ?? '';
            const line = document.querySelector(
              `[data-arrangement-divider="${divider}"] > [role="separator"] > span`,
            );
            if (!line) throw new Error(`Missing ${divider} divider line`);
            return [columns[i], columns[i + 1]].map((column) => {
              if (!column) throw new Error('Missing divider neighbour');
              const backgrounds: string[] = [];
              for (let el: Element | null = column; el; el = el.parentElement)
                backgrounds.unshift(getComputedStyle(el).backgroundColor);
              ctx.clearRect(0, 0, 1, 1);
              for (const background of backgrounds) {
                ctx.fillStyle = background;
                ctx.fillRect(0, 0, 1, 1);
              }
              if (ctx.getImageData(0, 0, 1, 1).data[3] !== 255)
                throw new Error('Unresolved native column background');
              const neighbour = pixel();
              ctx.fillStyle = getComputedStyle(line).backgroundColor;
              ctx.fillRect(0, 0, 1, 1);
              return {
                divider: zone,
                neighbour: column.closest('[data-testid^="column-"]')?.getAttribute('data-testid') ?? null,
                ground: neighbour,
                line: pixel(),
                approved: (() => {
                  ctx.fillStyle = neighbour;
                  ctx.fillRect(0, 0, 1, 1);
                  ctx.fillStyle = quiet;
                  ctx.fillRect(0, 0, 1, 1);
                  return pixel();
                })(),
                is: line.parentElement?.matches(as) === true,
                width: line.getBoundingClientRect().width,
                box: (({ x, y, width, height }) => ({ x, y, width, height }))(line.getBoundingClientRect()),
              };
            });
          });
        },
        { quiet, as },
      );
    // The line as it is drawn and the pixel on each side of it, at three heights: a column's own colour does not say what
    // stands beside the line where the still silk, or a gap between two panes, does (styles/glass-material.css). Read by
    // Main: the page's own screenshot takes the mouse off what it points at.
    const operator = await app.browserWindow(win);
    // One small picture for both sides.
    const ratiosDrawn = async (box: { x: number; y: number; width: number; height: number }) => {
      const part = {
        x: Math.floor(box.x) - 4,
        y: Math.round(box.y),
        width: Math.ceil(box.width) + 8,
        height: Math.floor(box.height),
      };
      const drawn = await operator.evaluate(
        async (w: BrowserWindow, { part, from, to }) => {
          const picture = await w.webContents.capturePage(part, { stayHidden: true });
          const { width, height } = picture.getSize();
          if (width !== part.width || height !== part.height)
            throw new Error(`Not one pixel to a px: ${String(width)} × ${String(height)}`);
          const bits = picture.toBitmap();
          return [0.25, 0.5, 0.75].map((share) =>
            [Math.floor((from + to) / 2), from - 1, to].map((x) => {
              const start = (Math.floor(height * share) * width + x) * 4;
              const [b = 0, g = 0, r = 0] = bits.subarray(start, start + 3);
              return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
            }),
          );
        },
        { part, from: Math.round(box.x) - part.x, to: Math.round(box.x + box.width) - part.x },
      );
      return drawn.flatMap(([line = '', ...beside]) => beside.map((ground) => contrastRatio(line, ground)));
    };
    const evidence: { id: string; name: string; state: string; divider: string; ratios: number[] }[] = [];
    for (const palette of ACTIVE_PAINTS) {
      expect(
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), palette.id),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', palette.id);
      await win.mouse.move(1, 1);
      await win.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      const rest = await readPairs(palette.t.ln);
      expect(rest).toHaveLength(4);
      for (const pair of rest) {
        expect(pair.width, `${palette.name}: quiet1px line`).toBe(1);
        expect(pair.line, `${palette.name}: approved quiet paint`).toBe(pair.approved);
      }
      for (const [index, divider] of ['list', 'live'].entries()) {
        const zone = ['left', 'middle'][index];
        const splitter = win.locator(`[data-arrangement-divider="${divider}"] > [role="separator"]`);
        const check = async (state: string, as: ':hover' | ':focus-visible' | ':active') => {
          let ratios: number[] = [];
          const held: boolean[] = [];
          await expect
            .poll(
              async () => {
                const pairs = (await readPairs(palette.t.ln, as)).filter((pair) => pair.divider === zone);
                held.push(...pairs.map((pair) => pair.is));
                const [one] = pairs;
                if (!one || pairs.length !== 2) return false;
                ratios = pairs.map((pair) => contrastRatio(pair.line, pair.ground));
                if (ratios.some((ratio) => ratio < 3)) return false;
                ratios.push(...(await ratiosDrawn(one.box)));
                return ratios.every((ratio) => ratio >= 3);
              },
              {
                message: `${palette.name}: ${divider} ${state}, both neighbours at3:1`,
                intervals: [20, 50, 100, 250, 500],
              },
            )
            .toBe(true);
          expect(held.every(Boolean), `${palette.name}: ${divider} is ${as} whenever it is read`).toBe(true);
          expect(ratios).toHaveLength(8);
          for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(3);
          evidence.push({ id: palette.id, name: palette.name, state, divider, ratios });
        };
        await splitter.hover();
        await check('hover', ':hover');
        await win.mouse.move(1, 1);
        await splitter.focus();
        await win.keyboard.press('Shift+Tab');
        await win.keyboard.press('Tab');
        await check('keyboard', ':focus-visible');
        const box = await splitter.evaluate((el) => {
          (el as HTMLElement).blur();
          const { x, y, width, height } = el.getBoundingClientRect();
          return { x, y, width, height };
        });
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        await win.mouse.move(x, y);
        await win.mouse.down();
        try {
          await win.mouse.move(x + 8, y);
          await check('drag', ':active');
          await win.mouse.move(x, y);
        } finally {
          await win.mouse.up();
        }
        await win.mouse.move(1, 1);
      }
    }
    expect(evidence).toHaveLength(ACTIVE_PAINTS.length * 2 * 3);
    await test.info().attach('active-divider-contrast', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});

/*
 * In forced colours too the playlist's rows that are up say so (alpha.24, uitop; the release lead's review, MUST-1):
 * their dot and their red edge are backgrounds, the system's own colour there, so each says Live in words, in the
 * theme's own text colour, as LIVE's badge did before.
 */
test('in forced colours (a Windows contrast theme) the playlist’s rows on the screens say Live in words, and the checks pass', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  const slide = slidesOf(win, KIRTAN).nth(1);
  await slide.click();
  await expect(slide).toHaveAttribute('aria-current', 'true');
  // The presentation's name row and its slide's row.
  const dots = win.getByTestId('open-playlist').locator('[data-live-dot]');
  await expect(dots).toHaveCount(2);
  await win.emulateMedia({ forcedColors: 'active' });
  await win.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  const words = dots.getByText('Live', { exact: true });
  await expect(words).toHaveCount(2);
  for (const word of await words.all()) {
    await expect(word).toBeInViewport();
    expect((await word.boundingBox())?.width ?? 0, 'Live, in words').toBeGreaterThan(8);
  }
  await expectNoSeriousA11yIssues(win, 'a playlist row up, in forced colours', undefined, ['color-contrast']);
  await win.emulateMedia({ forcedColors: 'none' });
  await app.close();
});

test('with the computer set to reduce motion, the audience screens still dissolve', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const id = await makeSlides(
    win,
    'Placeholder dissolves under reduced motion',
    [
      { words: 'Placeholder one', background: '#000000' },
      { words: 'Placeholder two', background: '#ffffff' },
    ],
    { kind: 'dissolve', durationMs: 2000 },
  );
  await setUpScreen(win);
  const out = await outputPage(app);
  await outputReady(out);
  await out.emulateMedia({ reducedMotion: 'reduce' });
  const goLive = (slideIndex: number) =>
    win.evaluate(
      ({ id, slideIndex }) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: id,
          slideIndex,
        }),
      { id, slideIndex },
    );
  await goLive(0);
  await expect(out.locator('[data-layer="slide"]')).toContainText('Placeholder one');
  await goLive(1);
  // Part-way through the dissolve the new slide is neither gone nor whole.
  await expect
    .poll(
      () =>
        out.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-layer="slide"] *')].some((part) => {
            const o = Number(part.style.opacity);
            return part.style.opacity !== '' && o > 0.05 && o < 0.95;
          }),
        ),
      { timeout: 10_000, intervals: [50] },
    )
    .toBe(true);
  await app.close();
});

/** The theme's own colours, as a window resolves them in forced colours: a probe that keeps what it is given. */
const systemColours = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.setProperty('forced-color-adjust', 'none');
    document.body.append(probe);
    const resolve = (name: string) => {
      probe.style.setProperty('color', name);
      return getComputedStyle(probe).color;
    };
    const colours = {
      Canvas: resolve('Canvas'),
      CanvasText: resolve('CanvasText'),
      Highlight: resolve('Highlight'),
    };
    probe.remove();
    return colours;
  });

/** What a part draws, as the window computes it. */
const paintOf = (part: Locator) =>
  part.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      adjust: s.getPropertyValue('forced-color-adjust'),
      background: s.backgroundColor,
      border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`,
      outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`,
    };
  });

/*
 * What a background alone drew, which a contrast theme paints in its Canvas, drawn again in the theme's own colours
 * (alpha.27, report n-splitter §9 and §10): the splitter's line (ui/panels/splitter-forced-colors.css), the time bar's
 * parts (F6), the keyboard's corner in Adjust the picture… (F7) and a progress bar (F5). Their sheets are pinned from
 * the source by tests/rules/look/lists-and-live/splitter-contrast.test.ts and tests/rules/look/colours-and-movement/forced-colors.test.ts; this reads what the windows
 * draw. Placeholder media only.
 */
test('in forced colours (a Windows contrast theme) the splitter’s line, the time bar, the keyboard’s corner and a progress bar are drawn in the theme’s colours', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_DIAGNOSTICS: '1', DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // A sound playing (its row of the time bar under LIVE) and a screen (its Adjust the picture…).
  const dir = mkdtempSync(join(tmpdir(), 'drashti-forced-paint-'));
  const [toneId = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder forced tone.wav'), { seconds: 60, hz: 440 }),
  ]);
  expect(toneId).not.toBe('');
  await setUpScreen(win);
  await outputReady(await outputPage(app));
  await win.bringToFront();
  await dispatch(win, {
    type: 'playAudio',
    audio: { id: 'placeholder-sound', title: 'Placeholder sound', mediaId: toneId, volume: 1, loop: false },
  });
  const bar = row(win, 'audio').getByRole('slider');
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(bar.locator("[data-time-bar='played']")).toHaveCount(1);

  await win.emulateMedia({ forcedColors: 'active' });
  const c = await systemColours(win);
  // Three different colours, or the checks below could pass on a theme that draws everything alike.
  const distinct = new Set([c.Canvas, c.CanvasText, c.Highlight]).size;
  expect(distinct, `the theme's colours: ${JSON.stringify(c)}`).toBe(3);

  // The splitter's line: the theme's text colour at rest, its highlight when pointed at (painted twice: its
  // background and an outline inside it). alpha.29: the playlists' splitter is the Console arrangement's, drawn over the
  // grid at the list column's end (ArrangementGrid.tsx `data-arrangement-divider`, 96a5ae10b; d10581c36), no longer the
  // left column's next sibling.
  const splitter = win.locator('[data-arrangement-divider="list"] > [role="separator"]');
  await expect(splitter, "the playlists' splitter").toHaveAccessibleName('Resize the playlists');
  const line = splitter.locator(':scope > span');
  await expect
    .poll(() => paintOf(line), { message: 'the splitter at rest' })
    .toMatchObject({ adjust: 'none', background: c.CanvasText, outline: `1px solid ${c.CanvasText}` });
  await splitter.hover();
  await expect
    .poll(() => paintOf(line), { message: 'the splitter pointed at' })
    .toMatchObject({ background: c.Highlight, outline: `1px solid ${c.Highlight}` });
  await win.mouse.move(0, 0);

  // The time bar: the rail the theme's ground inside an edge of its text colour, the part played its highlight,
  // the head a dot of its text colour edged in its ground.
  await expect
    .poll(() => paintOf(bar.locator("[data-time-bar='rail']")), { message: 'the rail' })
    .toMatchObject({ adjust: 'none', background: c.Canvas, outline: `1px solid ${c.CanvasText}` });
  await expect
    .poll(() => paintOf(bar.locator("[data-time-bar='played']")), { message: 'the part played' })
    .toMatchObject({ adjust: 'none', background: c.Highlight });
  await expect
    .poll(() => paintOf(bar.locator("[data-time-bar='head']")), { message: 'the head' })
    .toMatchObject({ adjust: 'none', background: c.CanvasText, border: `1px solid ${c.Canvas}` });

  // Adjust the picture…: Tab to a corner, as the keyboard would. It shows by a thicker stroke in the theme's
  // highlight and an outline of it; the other corners are drawn in its text colour.
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await win.getByTestId('screen-row').first().getByTestId('adjust-picture-open').click();
  const dialog = win.getByTestId('adjust-picture');
  await expect(dialog).toBeVisible();
  const HANDLE = "circle[data-corner][role='button']";
  await expect(dialog.locator(HANDLE)).toHaveCount(4);
  const onHandle = () => win.evaluate((h) => document.activeElement?.matches(h) ?? false, HANDLE);
  for (let i = 0; i < 40 && !(await onHandle()); i++) await win.keyboard.press('Tab');
  expect(await onHandle(), 'Tab reaches a corner').toBe(true);
  const corners = () =>
    win.evaluate((h) => {
      const on = document.activeElement;
      const other = [...document.querySelectorAll(h)].find((x) => x !== on);
      if (!on || !other) return null;
      const s = getComputedStyle(on);
      return {
        focusVisible: on.matches(':focus-visible'),
        stroke: s.stroke,
        thicker: Number.parseFloat(s.strokeWidth) > 3,
        outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`,
        other: getComputedStyle(other).stroke,
      };
    }, HANDLE);
  await expect.poll(corners, { message: 'the corner the keyboard is on, and another' }).toEqual({
    focusVisible: true,
    stroke: c.Highlight,
    thicker: true,
    outline: `2px solid ${c.Highlight}`,
    other: c.CanvasText,
  });
  await dialog.getByTestId('adjust-done').click();
  await expect(dialog).toHaveCount(0);

  // A progress bar (the component gallery's): its track edged in the theme's text colour, the part done its
  // highlight.
  const opened = app.waitForEvent('window', { predicate: (w) => w.url().includes('gallery.html') });
  await chooseMenuItem(app, 'component-gallery');
  const gallery = await opened;
  await expect(gallery.getByTestId('gallery')).toBeVisible();
  await gallery.emulateMedia({ forcedColors: 'active' });
  const g = await systemColours(gallery);
  const progress = gallery.getByRole('progressbar', { name: 'Copying the media' });
  await expect
    .poll(() => paintOf(progress), { message: 'the track' })
    .toMatchObject({ border: `1px solid ${g.CanvasText}` });
  await expect
    .poll(() => paintOf(progress.locator(':scope > div')), { message: 'the part done' })
    .toMatchObject({ adjust: 'none', background: g.Highlight });
  await win.emulateMedia({ forcedColors: 'none' });
  await app.close();
});
