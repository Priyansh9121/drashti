import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { BLACK, WHITE, BUILT_IN, builtIn } from '../../src/shared/appearance/appearances';
import { settled } from './a11y';
import {
  chooseMenuItem,
  closeLibrary,
  openLibrary,
  launchApp,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  relaunchApp,
} from './helpers';
import type { PageGlobals } from './helpers';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { saralSide } from './saral-sides';

const DESKS = [
  ['broadcast', 'Broadcast'],
  ['stage-desk', 'Stage desk'],
  ['daylight', 'Daylight'],
  ['signal', 'Signal'],
] as const;

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

/** Compare two native palettes in the same Depth structure and six-pixel band. */
async function controls(win: Page) {
  // The startup warm-up draws unseen words inside LIVE. Measure the show controls only once both layers have gone;
  // finite animations settling does not mean the GPU warm-up has finished. Keep every word, box and font in the check.
  await expect(
    win.getByTestId('live-preview').locator('[data-warm-up], [data-testid="panel-warm-up"]'),
  ).toHaveCount(0);
  await settled(win);
  return win.locator('[data-show-control]:visible').evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-testid'),
        words: el.textContent,
        box: [box.x, box.y, box.width, box.height],
        font: getComputedStyle(el).fontFamily,
      };
    }),
  );
}

const forced = (win: Page) =>
  win.evaluate(() => {
    const header = document.querySelector('[data-testid="app-header"]');
    return {
      words: getComputedStyle(document.body).color,
      ground: getComputedStyle(document.body).backgroundColor,
      header: header ? getComputedStyle(header).backgroundColor : null,
    };
  });

for (const [id, name] of DESKS) {
  test(`${name}: its own preview, selected by keyboard, flat controls in place, system colours and restart`, async () => {
    const a = builtIn(id);
    if (!a) throw new Error(`Missing professional appearance: ${id}`);
    const { app, userData } = await launchApp(OWN_APPEARANCE);
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1024, height: 645 });
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await chooseMenuItem(app, 'appearance-dhaja');
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    const baseline = builtIn('dhaja');
    if (!baseline) throw new Error('Missing baseline Dhaja appearance');
    await depthPalette(win, baseline);
    const before = await controls(win);
    expect(before.length).toBeGreaterThan(0);

    await chooseMenuItem(app, 'appearance-window');
    const dialog = win.getByTestId('appearance-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('searchbox', { name: 'Find an appearance' }).fill('Show tools');
    await expect(dialog.getByTestId('appearance-choice')).toHaveCount(4);
    const choice = dialog.locator(`[data-choice="${id}"]`);
    await expect(choice).toContainText(name);
    const preview = choice.getByTestId('appearance-preview');
    await expect(preview).toHaveCount(1);
    await expect(preview).toHaveAttribute('aria-hidden', 'true');
    await expect(preview).toHaveAttribute('data-look', 'depth');
    await expect(preview.locator(':scope > div').first()).toHaveCSS(
      'background-color',
      rgb(a.decoration.header),
    );
    await expect(preview.getByText('Next', { exact: true })).toHaveCSS(
      'background-color',
      rgb(a.colours.primary),
    );
    await choice.focus();
    await win.keyboard.press('Space');
    await expect(choice).toHaveAttribute('aria-checked', 'true');
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
    await expect(dialog.getByTestId('appearance-moving-words')).toContainText(`${name} is still.`);
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await depthPalette(win, a);
    expect(await controls(win)).toEqual(before);
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    await expect(win.locator('html')).toHaveAttribute('data-look-motion', '');
    await expect(win.locator('[data-touch-layer]')).toHaveCount(0);

    // Compare each base with the existing system-colour drawing, including the hidden decoration.
    await win.emulateMedia({ forcedColors: 'active' });
    await chooseMenuItem(app, a.base === 'dark' ? 'appearance-black' : 'appearance-white');
    await expect(win.locator('html')).toHaveAttribute(
      'data-appearance',
      a.base === 'dark' ? 'black' : 'white',
    );
    const system = await forced(win);
    await chooseMenuItem(app, `appearance-${id}`);
    await expect(win.locator('[data-band]')).toBeHidden();
    await expect.poll(() => forced(win)).toEqual(system);
    await win.emulateMedia({ forcedColors: 'none' });
    await app.close();

    const again = await relaunchApp(userData, OWN_APPEARANCE);
    const next = await operatorPage(again.app);
    await operatorReady(next);
    await expect(next.locator('html')).toHaveAttribute('data-appearance', id);
    await expect(next.locator('html')).toHaveAttribute('data-window-look', 'depth');
    await depthPalette(next, a);
    await again.app.close();
  });
}

/** sRGB's 0–255 channels of an oklab colour (Björn Ottosson's OKLab), as the screen draws it. */
function fromOklab(l: number, a: number, b: number): [number, number, number] {
  const cube = (v: number) => v * v * v;
  const lms = [
    cube(l + 0.3963377774 * a + 0.2158037573 * b),
    cube(l - 0.1055613458 * a - 0.0638541728 * b),
    cube(l - 0.0894841775 * a - 1.291485548 * b),
  ] as const;
  const linear = [
    4.0767416621 * lms[0] - 3.3077115913 * lms[1] + 0.2309699292 * lms[2],
    -1.2684380046 * lms[0] + 2.6097574011 * lms[1] - 0.3413193965 * lms[2],
    -0.0041960863 * lms[0] - 0.7034186147 * lms[1] + 1.707614701 * lms[2],
  ];
  const encode = (v: number) => {
    const c = Math.min(1, Math.max(0, v));
    return (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255;
  };
  return [encode(linear[0] ?? 0), encode(linear[1] ?? 0), encode(linear[2] ?? 0)];
}

/**
 * Read browser colours, including Tailwind's translucent color(srgb ...) values and the oklab mixes Saral's side
 * columns are drawn in (alpha.28 UI P2: Chromium writes a color-mix in oklab as oklab(...)).
 */
function channels(colour: string): [number, number, number, number] {
  const o = /^oklab\(([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/u.exec(colour);
  if (o)
    return [...fromOklab(Number(o[1]), Number(o[2]), Number(o[3])), o[4] === undefined ? 1 : Number(o[4])];
  const s = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/u.exec(colour);
  if (s)
    return [
      Number(s[1]) * 255,
      Number(s[2]) * 255,
      Number(s[3]) * 255,
      s[4] === undefined ? 1 : Number(s[4]),
    ];
  const r = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/u.exec(colour);
  if (!r) throw new Error(`Cannot read computed colour: ${colour}`);
  return [Number(r[1]), Number(r[2]), Number(r[3]), r[4] === undefined ? 1 : Number(r[4])];
}

function composite(colour: string, under: readonly number[]): number[] {
  const [r, g, b, alpha] = channels(colour);
  return [r, g, b].map((v, i) => v * alpha + (under[i] ?? 0) * (1 - alpha));
}

function computedRatio(a: readonly number[], b: readonly number[]): number {
  const light = (rgb: readonly number[]) =>
    rgb.reduce((sum, channel, i) => {
      const s = channel / 255;
      return (
        sum + (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * ([0.2126, 0.7152, 0.0722][i] ?? 0)
      );
    }, 0);
  const [hi = 0, lo = 0] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Native palette and actual CSS-resolved ring/frame paint on every named appearance and both Follow bases. The columns
 * are Direction A's (alpha.28 UI P1, a28-ui-frame.spec.ts): full-bleed, with no edge, ground ring, rounded panel or
 * inset of their own; the divider's line between two columns is the one line.
 */
async function depthPalette(win: Page, appearance: (typeof BUILT_IN)[number]): Promise<void> {
  const native = await win.evaluate(() => {
    const header = document.querySelector('[data-header]');
    const bar = document.querySelector('[data-zone="bar"]');
    const right = document.querySelector('[data-testid="column-right"]');
    const lines = ['left', 'middle'].map((zone) =>
      document.querySelector(`[data-zone="${zone}"] + [role="separator"] > span`),
    );
    if (!header || !bar || !right || lines.some((line) => !line))
      throw new Error('Missing real operator palette surfaces');
    const rootProbe = document.createElement('span');
    const ringProbe = document.createElement('span');
    Object.assign(rootProbe.style, {
      position: 'fixed',
      width: '0',
      height: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      backgroundColor: 'var(--depth-ground)',
    });
    Object.assign(ringProbe.style, {
      position: 'fixed',
      width: '0',
      height: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      backgroundColor: 'var(--state-live-ring)',
      borderTopColor: 'var(--color-live-edge)',
    });
    document.body.append(rootProbe);
    right.append(ringProbe);
    try {
      const columns = ['left', 'middle', 'right'].map((zone) => {
        const column = document.querySelector(`[data-testid="column-${zone}"]`);
        if (!column) throw new Error(`Missing real ${zone} column`);
        const room = column.querySelector(':scope > [data-depth-column-content], :scope > main');
        if (!room) throw new Error(`Missing square ${zone} inner room`);
        const edge = getComputedStyle(column, '::before');
        const inner = getComputedStyle(room);
        return {
          zone,
          paint: getComputedStyle(column).backgroundColor,
          edgeShadow: getComputedStyle(column).boxShadow,
          ring: {
            content: edge.content,
            z: edge.zIndex,
            pointer: edge.pointerEvents,
            radius: edge.borderTopLeftRadius,
          },
          room: {
            margins: [inner.marginTop, inner.marginRight, inner.marginBottom, inner.marginLeft],
            x: inner.overflowX,
            y: inner.overflowY,
          },
        };
      });
      return {
        look: document.documentElement.dataset['windowLook'],
        ground: getComputedStyle(rootProbe).backgroundColor,
        header: getComputedStyle(header).backgroundColor,
        bar: getComputedStyle(bar).backgroundColor,
        columns,
        lines: lines.map((line) => (line ? getComputedStyle(line).backgroundColor : '')),
        ring: getComputedStyle(ringProbe).backgroundColor,
        frame: getComputedStyle(ringProbe).borderTopColor,
        surface: getComputedStyle(right).backgroundColor,
      };
    } finally {
      ringProbe.remove();
      rootProbe.remove();
    }
  });
  expect(native.look, `${appearance.name}: every named/Follow choice uses Depth`).toBe('depth');
  expect(native.ground, `${appearance.name}: native ground`).toBe(rgb(appearance.colours.ink));
  if (appearance.id === 'white')
    expect(
      native.ground,
      'White stays exactly its light cream (alpha.28, the owner: “this is tooo white”)',
    ).toBe('rgb(243, 238, 227)');
  expect(native.header, `${appearance.name}: native header`).toBe(rgb(appearance.decoration.header));
  expect(native.bar, `${appearance.name}: native layer bar`).toBe(rgb(appearance.zones.bar.panel));
  expect(native.columns).toHaveLength(3);
  // The side columns as Saral, the default Layout, warms them: re-pinned 12 Dec 2026 (alpha.28 UI P2, with P0's
  // Layouts; was each its zone's panel-2 as it is).
  const sides = {
    left: await saralSide(win, appearance.zones.left['panel-2'], appearance.colours.next),
    right: await saralSide(win, appearance.zones.right['panel-2'], appearance.colours.next),
  };
  for (const column of native.columns) {
    if (column.zone !== 'left' && column.zone !== 'middle' && column.zone !== 'right')
      throw new Error(`Unknown column ${column.zone}`);
    expect(column.paint, `${appearance.name}: ${column.zone} native zone`).toBe(
      column.zone === 'middle' ? rgb(appearance.zones.middle.panel) : sides[column.zone],
    );
    expect(column.edgeShadow, `${appearance.name}: ${column.zone} has no edge of its own`).toBe('none');
    expect(column.ring.content, `${appearance.name}: ${column.zone} has no ground ring`).toBe('none');
    expect(column.room, `${appearance.name}: ${column.zone} full-bleed square inner room`).toEqual({
      margins: ['0px', '0px', '0px', '0px'],
      x: 'clip',
      y: 'clip',
    });
  }
  // Pure White stays crisp: the divider's line, the one line between two columns, stands 3:1 off each of them.
  if (appearance.id === 'white')
    for (const [i, line] of native.lines.entries())
      for (const column of [native.columns[i], native.columns[i + 1]])
        expect(
          computedRatio(
            composite(line, channels(column?.paint ?? '').slice(0, 3)),
            channels(column?.paint ?? '').slice(0, 3),
          ),
          `White: the line between the ${native.columns[i]?.zone ?? ''} column and the next, on the ${column?.zone ?? ''}`,
        ).toBeGreaterThanOrEqual(3);
  expect(native.surface).toBe(sides.right);
  const surface = channels(native.surface).slice(0, 3);
  expect(
    computedRatio(composite(native.ring, surface), surface),
    `${appearance.name}: actual composited ring paint`,
  ).toBeGreaterThanOrEqual(1.5);
  expect(native.frame, `${appearance.name}: native LIVE frame paint`).toBe(
    rgb(appearance.colours['live-edge']),
  );
  expect(
    computedRatio(composite(native.frame, surface), surface),
    `${appearance.name}: native LIVE frame paint contrast`,
  ).toBeGreaterThanOrEqual(3);
}

/** Include every ancestor background: idle rows are transparent; hovering and selection supply their own fill. */
async function paints(target: Locator) {
  const drawn = await target.evaluate((el) => {
    const s = getComputedStyle(el);
    const backgrounds: string[] = [];
    for (let up = el.parentElement; up; up = up.parentElement)
      backgrounds.unshift(getComputedStyle(up).backgroundColor);
    return {
      backgrounds,
      fill: s.backgroundColor,
      words: s.color,
      edge: s.borderTopColor,
      width: s.borderTopWidth,
      style: s.borderTopStyle,
    };
  });
  const ground = drawn.backgrounds.reduce((under, top) => composite(top, under), [0, 0, 0]);
  const fill = composite(drawn.fill, ground);
  return { ...drawn, ground, fill, edge: composite(drawn.edge, fill), words: composite(drawn.words, fill) };
}

async function markedWords(win: Page, hit: Locator, where: string): Promise<void> {
  await settled(win);
  const marks = hit.locator('mark');
  await expect(marks, where).toHaveCount(1);
  const p = await paints(marks);
  expect(computedRatio(p.words, p.fill), `${where}: ${JSON.stringify(p)}`).toBeGreaterThanOrEqual(4.5);
}

async function litCovers(win: Page, simple: boolean, live: string, where: string): Promise<void> {
  for (const id of simple
    ? ['simple-blackout', 'simple-wallpaper']
    : ['blackout-button', 'wallpaper-button']) {
    const cover = win.getByTestId(id);
    await expect(cover).toHaveAttribute('data-dimmed', 'true');
    const before = await cover.boundingBox();
    await cover.click();
    await expect(cover).toHaveAttribute('data-lit', 'true');
    await expect(cover).toHaveCSS('background-color', rgb(live));
    await expect(cover).toHaveCSS('color', 'rgb(255, 255, 255)');
    const p = await paints(cover);
    expect(p.width, `${where}: ${id} border width`).toBe('1px');
    expect(p.style, `${where}: ${id} border style`).toBe('solid');
    expect(await cover.boundingBox(), `${where}: ${id} holds its box while lit`).toEqual(before);
    expect(
      computedRatio(p.edge, p.ground),
      `${where}: ${id} lit edge; fill/bar=${computedRatio(p.fill, p.ground)}; ${JSON.stringify(p)}`,
    ).toBeGreaterThanOrEqual(3);
    expect(computedRatio(p.words, p.fill), `${where}: ${id} lit words`).toBeGreaterThanOrEqual(4.5);
    await cover.click();
    await expect(cover).toHaveAttribute('data-dimmed', 'true');
  }
}

// The shared consumers must remain compatible with all 68 named appearances and both Follow bases.
const CONTRAST_LOOKS = [
  ...BUILT_IN.map((a) => ({ a, source: null })),
  ...(['dark', 'light'] as const).map((source) => ({ a: source === 'dark' ? BLACK : WHITE, source })),
];

for (const { a, source } of CONTRAST_LOOKS) {
  const name = source ? `Follow ${source}` : a.name;
  test(`${name}: search marks in all three row states and lit covers in Pro and Simple meet contrast`, async () => {
    const { app } = await launchApp(OWN_APPEARANCE);
    try {
      const win = await operatorPage(app);
      await win.setViewportSize({ width: 1024, height: 645 });
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await operatorReady(win);
      await chooseMenuItem(app, `appearance-${source ? 'follow' : a.id}`);
      if (source)
        await app.evaluate(({ nativeTheme }, value) => {
          nativeTheme.themeSource = value;
        }, source);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
      await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
      await depthPalette(win, a);
      // Three genuine library results: a title, slide text and a kirtan detail, plus an unrelated selection.
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        for (const [title, words] of [
          ['Contrastprobe title', 'Placeholder title words'],
          ['Placeholder text result', 'Contrastprobe line'],
          ['Placeholder detail result', 'Placeholder detail words'],
          ['Placeholder neutral selection', 'Placeholder neutral words'],
        ]) {
          const made = await d.library.newFromWords(title ?? '', words ?? '');
          if (!made.ok) throw new Error(made.message);
          if (title === 'Placeholder detail result') {
            const saved = await d.kirtans.setDetails(made.id, {
              category: 'Kirtan',
              kavi: 'Contrastprobe poet',
              raag: null,
              occasions: [],
              audioMediaId: null,
            });
            if (!saved.ok) throw new Error(saved.message);
          }
        }
      });
      await openLibrary(win);
      await win.getByTestId('presentation-row').filter({ hasText: 'Placeholder neutral selection' }).click();
      await win.getByTestId('library-search').fill('contrastprobe');
      const hits = win.getByTestId('search-hit');
      await expect(hits).toHaveCount(3);
      await expect(hits.getByTestId('search-line')).toHaveCount(1);
      await expect(hits.getByTestId('search-detail')).toHaveCount(1);
      for (const title of ['Contrastprobe title', 'Placeholder text result', 'Placeholder detail result']) {
        const hit = hits.filter({ hasText: title });
        await expect(hit).not.toHaveAttribute('aria-current', 'true');
        await win.mouse.move(0, 0);
        await expect.poll(() => hit.evaluate((el) => el.matches(':hover'))).toBe(false);
        await markedWords(win, hit, `${name}, ${title}, idle`);
        await hit.hover();
        await expect.poll(() => hit.evaluate((el) => el.matches(':hover'))).toBe(true);
        await markedWords(win, hit, `${name}, ${title}, hover`);
        await hit.click();
        await expect(hit).toHaveAttribute('aria-current', 'true');
        await win.mouse.move(0, 0);
        await markedWords(win, hit, `${name}, ${title}, selected`);
      }
      await closeLibrary(win);
      await litCovers(win, false, a.colours.live, `${name}, Pro Mode`);
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
      ).toMatchObject({ ok: true });
      await expect(win.getByTestId('simple-buttons')).toBeVisible();
      await litCovers(win, true, a.colours.live, `${name}, Simple Mode`);
    } finally {
      await app.close();
    }
  });
}
