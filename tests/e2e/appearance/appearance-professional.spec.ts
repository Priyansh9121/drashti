import {
  ACTIVE_APPEARANCES,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  activePaint,
  expectedRolePaint,
} from '../helpers/seeing/approved-appearance-axis';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Appearance } from '../../../src/shared/appearance/colours/appearances';
import { familyOf } from '../../../src/shared/appearance/colours/appearances';
import { APPROVED_COLOURS_30 } from '../../../src/shared/appearance/colours/approved-look';
import { settled } from '../helpers/a11y';
import {
  chooseMenuItem,
  closeLibrary,
  holdStill,
  openLibrary,
  launchApp,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  relaunchApp,
} from '../helpers/helpers';
import { barGround, filledAs, panelsDrawn, panelsOf } from '../helpers/seeing/panel-paints';
import type { PageGlobals } from '../helpers/helpers';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

/** Compare two native palettes in the same Depth structure. */
async function controls(win: Page) {
  // The startup warm-up draws unseen words inside LIVE. Measure the show controls only once both layers have gone;
  // finite animations settling does not mean the GPU warm-up has finished. Keep every word, box and font in the check.
  await expect(
    win.getByTestId('live-preview').locator('[data-warm-up], [data-testid="panel-warm-up"]'),
  ).toHaveCount(0, { timeout: 120_000 });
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

/**
 * Read browser colours, including Tailwind's translucent color(srgb ...) values and the Layouts' oklab mixes (alpha.28
 * UI pass: Saral's side columns (P2) and a row pointed at are color-mix(in oklab, …), which Chromium gives back as
 * oklab(L a b)), turned into sRGB by Oklab's own matrices and clipped to the screen's range, as Chromium draws it.
 */
function channels(colour: string): [number, number, number, number] {
  const ok = /^oklab\(([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/u.exec(colour);
  if (ok) {
    const [L, a, b] = [Number(ok[1]), Number(ok[2]), Number(ok[3])];
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const linear = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    const [r = 0, g = 0, bl = 0] = linear.map((v) => {
      const c = Math.min(1, Math.max(0, v));
      return (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255;
    });
    return [r, g, bl, ok[4] === undefined ? 1 : Number(ok[4])];
  }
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
 * are Direction A's (alpha.28 UI P1, ui-frame.spec.ts): full-bleed, with no edge, ground ring, rounded panel or
 * inset of their own; the divider's line between two columns is the one line.
 *
 * alpha.29: Pro Mode's columns are the Console arrangement's (68105b6ba DEFAULT_ARRANGEMENT 'console'; 6883eeb92 the
 * grid, ArrangementGrid.tsx), read where each part now is:
 * - the native layer bar: the arranged bottom strip's LayerBar, `layer-bar` (6d21cc92d; alpha.28's first
 *   `[data-zone="bar"]` was that same bar, and the strip's slot now comes before it with the same zone);
 * - the columns: `column-left` and `column-middle` are the grid's slots, each painting its zone's catalogue surface as
 *   supplied (arrangement-grid.css `.arrangement-slot[data-zone=…] { background: var(--zone-…-surface) }`, 6883eeb92;
 *   appearance-service.ts now(): "Curated paints are supplied verbatim", bc490edcf), so a side column is its zone's
 *   surface with no Saral warmth mixed in (layout-left.css only warms --color-panel, which no slot paints). The right
 *   column (`column-right`, `.arrangement-right`) paints nothing of its own: its LIVE is in its own slot straight inside
 *   it, on the right zone's surface, as a11y-gaps:83 reads it (986e18f23), so that slot is the right column's paint and
 *   the surface LIVE's ring and frame lie on;
 * - each column's inner room, with no inset (margins 0): the list column (`.arrangement-list-column`,
 *   ArrangementLeftColumn.tsx), the middle's `main` (Middle.tsx), and LIVE's slot. Depth's inner viewport
 *   (`[data-depth-column-content]`, Layout.tsx) is not in the grid, so the square clip is the column's own, as alpha.28's
 *   left column's already was (overflow-hidden): the left slot's `overflow: hidden` (arrangement-grid.css
 *   `.arrangement-slot`), the middle's and the right column's `overflow: clip` (look-depth.css, unchanged);
 * - the divider lines: the grid's splitters, laid over the columns at their boundary (ArrangementGrid.tsx
 *   `data-arrangement-divider` "list" and "live", 96a5ae10b; as a11y-gaps:305 reads them), no longer each column's next
 *   sibling; each line is its zone's field (`bg-field` in the divider's own `data-zone`, app.css);
 * - LIVE's frame: its seen line is GA28b's, on the corners' box's `::before` over the picture (live-corners.css), and
 *   the frame's own border lies under the picture, where GA28b means it to paint nothing (sc-basics' 7b4d5cd210). So the
 *   frame colour checked is the right zone's `--zone-right-live-edge`, read on this spec's own probe inside LIVE's slot
 *   (it is the lit dot's and the lit corners' colour in arrangement-live.css; 2d2aa5976), not on the frame; Depth's
 *   ring round it is still `--state-live-ring` (look-depth.css). (E106/C117: this said the arranged LIVE draws the
 *   frame in it.)
 */
async function depthPalette(win: Page, appearance: Appearance): Promise<void> {
  const native = await win.evaluate(() => {
    const header = document.querySelector('[data-header]');
    const right = document.querySelector('[data-testid="column-right"]');
    const live = right?.querySelector(':scope > [data-arrangement-slot="live"]') ?? null;
    const lines = ['list', 'live'].map((column) =>
      document.querySelector(`[data-arrangement-divider="${column}"] > [role="separator"] > span`),
    );
    if (!header || !right || !live || lines.some((line) => !line))
      throw new Error('Missing real operator palette surfaces');
    // LIVE's frame as it is drawn, a slide being live (the test puts one up).
    const lit = document.querySelector('[data-testid="live-corners"][data-lit="true"]');
    if (!lit) throw new Error('LIVE’s frame is not lit');
    const frame = getComputedStyle(lit, '::before');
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
    });
    document.body.append(rootProbe);
    live.append(ringProbe);
    try {
      const rooms: Record<string, string> = {
        left: ':scope > .arrangement-list-column',
        middle: ':scope > main',
        right: ':scope > [data-arrangement-slot="live"]',
      };
      const columns = ['left', 'middle', 'right'].map((zone) => {
        const column = document.querySelector(`[data-testid="column-${zone}"]`);
        if (!column) throw new Error(`Missing real ${zone} column`);
        const room = column.querySelector(rooms[zone] ?? ':scope > *');
        if (!room) throw new Error(`Missing square ${zone} inner room`);
        const edge = getComputedStyle(column, '::before');
        const inner = getComputedStyle(room);
        const own = getComputedStyle(column);
        return {
          zone,
          edgeShadow: own.boxShadow,
          ring: {
            content: edge.content,
            z: edge.zIndex,
            pointer: edge.pointerEvents,
            radius: edge.borderTopLeftRadius,
          },
          // Its room's inset, and the column's own square clip (above).
          room: {
            margins: [inner.marginTop, inner.marginRight, inner.marginBottom, inner.marginLeft],
            x: own.overflowX,
            y: own.overflowY,
          },
        };
      });
      return {
        look: document.documentElement.dataset['windowLook'],
        ground: getComputedStyle(rootProbe).backgroundColor,
        header: getComputedStyle(header).backgroundColor,
        columns,
        lines: lines.map((line) => (line ? getComputedStyle(line).backgroundColor : '')),
        ring: getComputedStyle(ringProbe).backgroundColor,
        frame: [frame.borderTopColor, frame.borderTopWidth, frame.borderTopStyle],
        frameLine: frame.boxShadow,
      };
    } finally {
      ringProbe.remove();
      rootProbe.remove();
    }
  });
  expect(native.look, `${appearance.name}: every named/Follow choice uses Depth`).toBe('depth');
  expect(native.ground, `${appearance.name}: native ground`).toBe(rgb(appearance.colours.ink));
  // WHITE-GROUND (lead-approved, 16 Dec, under the owner's delegation): White's ground is the catalogue's White
  // exactly, no longer alpha.28's cream rgb(243, 238, 227) ("this is tooo white"), which went with the old appearances
  // (BUILD-SPEC §8.8 "Core defaults": White's `--zone-left-surface`; console.json as promoted in 1d450e89c "Promote
  // fully validated Console and Daylight catalogues"). Read from console.json: the token the app paints the ground
  // with (look-depth.css --depth-ground = --color-ink, a set's ink being its left zone's surface,
  // combination-appearance.ts).
  if (appearance.id === DEFAULT_LIGHT.id)
    expect(
      native.ground,
      'White stays exactly the catalogue White’s own ground (its --zone-left-surface, console.json)',
    ).toBe(rgb(DEFAULT_LIGHT.colours.ink));
  expect(native.header, `${appearance.name}: native header`).toBe(barGround(appearance.id));
  // The three columns and the show bar: solid, or since alpha.31 one glass over the moving light (panel-paints.ts).
  const own = await panelsOf(win, appearance.id);
  expect(await panelsDrawn(win), `${appearance.name}: its panels`).toEqual(own.zones);
  expect(native.columns).toHaveLength(3);
  // The square clip, the column's own (above): an arrangement slot's `hidden` for the left, Depth's `clip` for the middle
  // and the right column, as alpha.28 (the left column overflow-hidden, the middle and live column clip).
  const clips = { left: 'hidden', middle: 'clip', right: 'clip' } as const;
  for (const column of native.columns) {
    if (column.zone !== 'left' && column.zone !== 'middle' && column.zone !== 'right')
      throw new Error(`Unknown column ${column.zone}`);
    expect(column.edgeShadow, `${appearance.name}: ${column.zone} has no edge of its own`).toBe('none');
    expect(column.ring.content, `${appearance.name}: ${column.zone} has no ground ring`).toBe('none');
    expect(column.room, `${appearance.name}: ${column.zone} full-bleed square inner room`).toEqual({
      margins: column.zone === 'middle' ? ['8px', '8px', '8px', '8px'] : ['0px', '0px', '0px', '0px'],
      x: clips[column.zone],
      y: clips[column.zone],
    });
  }
  // The grounds the red and the lines stand on: the panel; and in a colour with moving light, where the red's frame has a
  // thin line of the ground round it (light.css; appearance-decoration.spec.ts), that ground too.
  const paint = activePaint(appearance.id);
  const grounds = (own.light ? [paint.bg, paint.s1] : [paint.s1]).map((g) => channels(rgb(g)).slice(0, 3));
  const least = (colour: string) =>
    Math.min(...grounds.map((ground) => computedRatio(composite(colour, ground), ground)));
  // Between two columns "one faint line. Never a bright outline" (the owner's approved DESIGN.md, 19 Dec 2026), the
  // colour's own; pointed at or held it is 3:1 on every ground beside it (approved-look.test.ts, all 55).
  expect(native.lines, `${appearance.name}: the faint line of each divider`).toEqual([
    await filledAs(win, paint.ln),
    await filledAs(win, paint.ln),
  ]);
  expect(least(native.ring), `${appearance.name}: actual composited ring paint`).toBeGreaterThanOrEqual(1.5);
  expect(native.frame, `${appearance.name}: native LIVE frame`).toEqual([rgb(paint.live), '3px', 'solid']);
  expect(least(rgb(paint.live)), `${appearance.name}: native LIVE frame contrast`).toBeGreaterThanOrEqual(3);
  if (own.light)
    expect(native.frameLine, `${appearance.name}: the line of the ground round the frame, on the light`).toBe(
      `${rgb(paint.bg)} 0px 0px 0px 1px`,
    );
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
  expect.soft(computedRatio(p.words, p.fill), `${where}: ${JSON.stringify(p)}`).toBeGreaterThanOrEqual(4.5);
}

/**
 * A cover (Black-out, Wallpaper) and how it is drawn lit: its fill and its words, and how it says it is off.
 *
 * The authored Console cover ON state uses deep #d91e2a and white in both modes. The raw palette live red remains
 * the frame/word paint; it is not the white-word badge ground. All native cover state and geometry checks remain.
 * Every other check on a cover is unchanged: a 1 px solid edge, its box held while lit, the lit edge 3:1 on what is under
 * it and the lit words 4.5:1 on its fill.
 */
interface Cover {
  readonly id: string;
  readonly fill: string;
  readonly words: string;
  readonly off: 'dimmed' | 'unlit';
}

/** One of a Console colour set's own catalogue tokens, as supplied (combination-appearance.ts keeps them on the set). */
function token(a: Appearance, name: string): string {
  return expectedRolePaint(a.id, name);
}

const proCovers = (): Cover[] => [
  {
    id: 'blackout-button',
    fill: rgb('#d91e2a'),
    words: 'rgb(255, 255, 255)',
    off: 'dimmed',
  },
  {
    id: 'wallpaper-button',
    fill: rgb('#d91e2a'),
    words: 'rgb(255, 255, 255)',
    off: 'unlit',
  },
];

const simpleCovers = (): Cover[] =>
  ['simple-blackout', 'simple-wallpaper'].map((id): Cover => ({
    id,
    fill: rgb('#d91e2a'),
    words: 'rgb(255, 255, 255)',
    off: 'dimmed',
  }));

async function litCovers(win: Page, covers: readonly Cover[], where: string): Promise<void> {
  for (const { id, fill, words, off } of covers) {
    const cover = win.getByTestId(id);
    const isOff = () =>
      off === 'dimmed'
        ? expect(cover).toHaveAttribute('data-dimmed', 'true')
        : expect(cover).not.toHaveAttribute('data-lit');
    await isOff();
    const before = await cover.boundingBox();
    await cover.click();
    await expect(cover).toHaveAttribute('data-lit', 'true');
    await expect(cover).toHaveCSS('background-color', fill);
    await expect(cover).toHaveCSS('color', words);
    const p = await paints(cover);
    expect(p.width, `${where}: ${id} border width`).toBe('1px');
    expect(p.style, `${where}: ${id} border style`).toBe('solid');
    expect(await cover.boundingBox(), `${where}: ${id} holds its box while lit`).toEqual(before);
    // Said softly: too low still fails the test, and every later cover and colour is measured all the same.
    expect
      .soft(
        computedRatio(p.edge, p.ground),
        `${where}: ${id} lit edge; fill/bar=${computedRatio(p.fill, p.ground)}; ${JSON.stringify(p)}`,
      )
      .toBeGreaterThanOrEqual(3);
    expect.soft(computedRatio(p.words, p.fill), `${where}: ${id} lit words`).toBeGreaterThanOrEqual(4.5);
    await cover.click();
    await isOff();
  }
}

/*
 * The shared consumers must remain compatible with all 68 named appearances and both Follow bases.
 *
 * alpha.29 (CHANGES-29 Colour §1–2: the old appearances are gone; each layout has its own colour sets, the same ten
 * defaults among them): every colour set the menu lists in Console, the arrangement Pro opens in (68105b6ba), as the
 * app presents them (appearance-service.ts listFor: combinations.list(arrangement).map(combinationAppearance);
 * bc490edcf, 0a52754d5), and both Follow bases, which are the catalogue's Black and White (Colour §3;
 * combination-selection.ts RUNTIME_COLOUR_POLICY). Every set gets every check, one family to a launch (as
 * appearance-drawing.spec.ts, d8f4441da), the sets in their families as the menu heads them (familyOf: the ten
 * defaults under Default, then the catalogue's own families); Follow dark and Follow light each a launch of its own, as
 * before.
 */
const CATALOGUE = ACTIVE_APPEARANCES;

interface ContrastLook {
  readonly a: Appearance;
  readonly source: 'dark' | 'light' | null;
}

const CONTRAST_GROUPS: readonly { group: string; looks: readonly ContrastLook[] }[] = [
  ...[...new Set(CATALOGUE.map(familyOf))].map((family) => {
    const sets = CATALOGUE.filter((a) => familyOf(a) === family);
    return {
      group: `${family} (${sets.map((a) => a.name).join(', ')})`,
      looks: sets.map((a): ContrastLook => ({ a, source: null })),
    };
  }),
  ...(['dark', 'light'] as const).map((source) => ({
    group: `Follow ${source}`,
    looks: [{ a: source === 'dark' ? DEFAULT_DARK : DEFAULT_LIGHT, source }],
  })),
];

for (const { group, looks } of CONTRAST_GROUPS) {
  test(`${group}: search marks in all three row states and lit covers in Pro and Simple meet contrast`, async () => {
    test.setTimeout(60_000 * looks.length);
    const { app } = await launchApp(OWN_APPEARANCE);
    try {
      const win = await operatorPage(app);
      await win.setViewportSize({ width: 1024, height: 645 });
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await operatorReady(win);
      // Three genuine library results: a title, slide text and a kirtan detail, plus an unrelated selection (once a
      // launch, for every set in it).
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
      for (const { a, source } of looks) {
        const name = source ? `Follow ${source}` : a.name;
        await test.step(name, async () => {
          // Back to Pro Mode from the last set's Simple Mode: only Pro Mode chooses an appearance (main/index.ts).
          if (await win.getByTestId('simple-mode').isVisible()) {
            expect(
              await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro')),
            ).toMatchObject({ ok: true });
            await expect(win.getByTestId('simple-mode')).toHaveCount(0);
            await expect(win.getByTestId('arrangement-grid')).toBeVisible();
          }
          await chooseMenuItem(app, `appearance-${source ? 'follow' : a.id}`);
          if (source)
            await app.evaluate(({ nativeTheme }, value) => {
              nativeTheme.themeSource = value;
            }, source);
          await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
          await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
          await openLibrary(win);
          // As at a start: no search yet (the last set's is cleared), the unrelated presentation selected.
          await win.getByTestId('library-search').fill('');
          await win
            .getByTestId('presentation-row')
            .filter({ hasText: 'Placeholder neutral selection' })
            .click();
          await win.getByTestId('library-search').fill('contrastprobe');
          const hits = win.getByTestId('search-hit');
          await expect(hits).toHaveCount(3);
          await expect(hits.getByTestId('search-line')).toHaveCount(1);
          await expect(hits.getByTestId('search-detail')).toHaveCount(1);
          for (const title of [
            'Contrastprobe title',
            'Placeholder text result',
            'Placeholder detail result',
          ]) {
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
          await litCovers(win, proCovers(), `${name}, Pro Mode`);
          expect(
            await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
          ).toMatchObject({ ok: true });
          await expect(win.getByTestId('simple-buttons')).toBeVisible();
          await litCovers(win, simpleCovers(), `${name}, Simple Mode`);
        });
      }
    } finally {
      await app.close();
    }
  });
}

/*
 * Each colour set: its own preview, selected by keyboard, the show's controls flat and in place, system colours and
 * restart.
 *
 * alpha.28 read the four Show tools looks (Broadcast, Stage desk, Daylight, Signal) against Dhaja. alpha.29 has
 * neither: the old appearances are gone, each layout has its own colour sets with the same ten defaults among them,
 * and the old ids (dhaja, …) now stand for Black or White (CHANGES-29 Colour §1, §4; legacy-appearance-ids.v1.json).
 * Lead-approved, 16 Dec (SC-SPECS2B-REPORT "Needs owner", appearance-professional:61): one test per Console catalogue
 * family, as the contrast tests above (CATALOGUE, familyOf), each of its sets a step with every check the old test
 * made on its look:
 * - its preview, found by its family's name (the search finds a word of a name or of a family, AppearanceDialog.tsx):
 *   the family's sets and whatever else has that word, no other (foundBy);
 * - the preview's header in the set's `--zone-top-surface` (its decoration.header, combination-appearance.ts), and its
 *   Next in the set's own Next fill: a catalogue picture draws Next in `--zone-right-text` (AppearancePreview.tsx;
 *   bc490edcf, held by appearance-catalogue-dialog.test.tsx), where alpha.28's drew the look's primary;
 * - Space selects it, and the window says how it moves, or that it is still (the owner's moving colours, 23 Dec 2026);
 *   with Reduce motion on its light rests; then Depth's palette, and the show's controls equal to Black's, the baseline in
 *   Dhaja's place (Pro opens in Console, 68105b6ba; both read in Console);
 * - under forced colours, the system's drawing equal to Black's or White's by its base (the Follow pair, Colour §3);
 * - after a restart, the family's last set is kept.
 */
const FAMILIES = [...new Set(CATALOGUE.map(familyOf))].map((family) => ({
  family,
  sets: CATALOGUE.filter((a) => familyOf(a) === family),
}));

/** What the search finds by a family's name: a word of a colour's name or of its family ("Simple" is in both). */
const foundBy = (words: string) =>
  CATALOGUE.filter((a) => `${a.name}\n${familyOf(a)}`.toLowerCase().includes(words.toLowerCase()));

/** Where each part of the moving light is, and how strong (appearance/MovingLight.tsx). */
const lightsNow = (win: Page) =>
  win
    .locator('.light31 > canvas, .light31[data-run31] > span')
    .evaluateAll((all) => all.map((el) => el.getAttribute('style')));

for (const { family, sets } of FAMILIES) {
  test(`${family} (${sets.map((a) => a.name).join(', ')}): each its own preview, selected by keyboard, flat controls in place, system colours and restart`, async () => {
    test.setTimeout(120_000 + 60_000 * sets.length);
    const last = sets.at(-1);
    if (!last) throw new Error(`${family} has no colour set`);
    const { app, userData } = await launchApp(OWN_APPEARANCE);
    try {
      const win = await operatorPage(app);
      await win.setViewportSize({ width: 1024, height: 645 });
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await operatorReady(win);
      await setUpPlaceholderShow(win);
      await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
      const html = win.locator('html');
      await chooseMenuItem(app, `appearance-${DEFAULT_DARK.id}`);
      await expect(html).toHaveAttribute('data-appearance', DEFAULT_DARK.id);
      await expect(html).toHaveAttribute('data-window-look', 'depth');
      const before = await controls(win);
      expect(before.length).toBeGreaterThan(0);

      for (const a of sets) {
        await test.step(a.name, async () => {
          await chooseMenuItem(app, 'appearance-window');
          const dialog = win.getByTestId('appearance-dialog');
          await expect(dialog).toBeVisible();
          await dialog.getByRole('searchbox', { name: 'Find an appearance' }).fill(family);
          await expect(dialog.getByTestId('appearance-choice')).toHaveCount(foundBy(family).length);
          const choice = dialog.locator(`[data-choice="${a.id}"]`);
          await expect(choice).toContainText(a.name);
          const preview = choice.getByTestId('appearance-preview');
          await expect(preview).toHaveCount(1);
          await expect(preview).toHaveAttribute('aria-hidden', 'true');
          await expect(preview).toHaveAttribute('data-look', 'depth');
          await expect(preview.locator(':scope > div').first()).toHaveCSS(
            'background-color',
            rgb(token(a, '--zone-top-surface')),
          );
          await expect(preview.getByText('Next', { exact: true })).toHaveCSS(
            'background-color',
            rgb(a.colours.primary),
          );
          await choice.focus();
          await win.keyboard.press('Space');
          await expect(choice).toHaveAttribute('aria-checked', 'true');
          await expect(html).toHaveAttribute('data-appearance', a.id);
          await expect(dialog.getByTestId('appearance-moving-words')).toHaveText(
            `${a.name}${a.moving ? ` moves: ${a.moving.words}` : ' is still'}. LIVE and the show’s controls stay still.`,
          );
          await win.keyboard.press('Escape');
          await expect(dialog).toHaveCount(0);
          expect(await controls(win)).toEqual(before);
          await expect(html).toHaveAttribute('data-window-look', 'depth');
          // What of it moves, and with Reduce motion on (above) all of that rests.
          await expect(html).toHaveAttribute('data-look-motion', a.moving?.kinds.join(' ') ?? '');
          await expect(win.locator('[data-touch-layer]')).toHaveCount(0);
          const lights = await lightsNow(win);
          expect(lights.length > 0, `${a.name}: its light is behind the panels`).toBe(
            a.moving?.kinds.includes('light') ?? false,
          );
          await holdStill(
            async () => JSON.stringify(await lightsNow(win)) === JSON.stringify(lights),
            300,
            `${a.name}: its light rests`,
          );

          // Compare each base with the existing system-colour drawing, including the hidden decoration.
          const system = a.base === 'dark' ? DEFAULT_DARK.id : DEFAULT_LIGHT.id;
          await win.emulateMedia({ forcedColors: 'active' });
          await chooseMenuItem(app, `appearance-${system}`);
          await expect(html).toHaveAttribute('data-appearance', system);
          const drawn = await forced(win);
          await chooseMenuItem(app, `appearance-${a.id}`);
          await expect(html).toHaveAttribute('data-appearance', a.id);
          await expect.poll(() => forced(win)).toEqual(drawn);
          await win.emulateMedia({ forcedColors: 'none' });
        });
      }
    } finally {
      await app.close();
    }

    const again = await relaunchApp(userData, OWN_APPEARANCE);
    try {
      const next = await operatorPage(again.app);
      await operatorReady(next);
      await expect(next.locator('html')).toHaveAttribute('data-appearance', last.id);
      await expect(next.locator('html')).toHaveAttribute('data-window-look', 'depth');
    } finally {
      await again.app.close();
    }
  });
}

/*
 * What each colour paints on the window's own parts (depthPalette). It was the first step of every test above, where a
 * changed paint hid their search, contrast, keyboard, forced colours and restart checks; since alpha.31 it stands alone,
 * for every colour and both Follow bases as before, in the paints of the owner's 55 colours (23 Dec 2026).
 */
test('every colour, and both Follow bases: the ground, header, layer bar, columns, dividers and LIVE frame in its own paints', async () => {
  test.setTimeout(20_000 * (CATALOGUE.length + 2));
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1024, height: 645 });
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await operatorReady(win);
    // The dividers are read at rest: the Mac's own pointer lay on one as the window opened (30 Dec 2026).
    await win.mouse.move(0, 0);
    // A slide live throughout, so LIVE's frame is read as it is drawn.
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [p] = await d.library.listPresentations();
      await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex: 0 });
    });
    await expect(win.getByTestId('live-corners')).toHaveAttribute('data-lit', 'true');
    for (const { looks } of CONTRAST_GROUPS)
      for (const { a, source } of looks)
        await test.step(source ? `Follow ${source}` : a.name, async () => {
          await chooseMenuItem(app, `appearance-${source ? 'follow' : a.id}`);
          if (source)
            await app.evaluate(({ nativeTheme }, value) => {
              nativeTheme.themeSource = value;
            }, source);
          await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
          await depthPalette(win, a);
        });
  } finally {
    await app.close();
  }
});

/** A picture asked for from a style of its own was looked for beside the page, not beside the sheets (25 Dec 2026). */
test('the small picture of each colour of glass has its silk: every file it asks for is there', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const missing: string[] = [];
    win.on('requestfailed', (request) => missing.push(request.url().replace(/^.*\//u, '')));
    await chooseMenuItem(app, 'appearance-window');
    const dialog = win.getByTestId('appearance-dialog');
    const silks = new Set<string>();
    for (const { id, t } of APPROVED_COLOURS_30) {
      if (!('rib' in t) || t.mat !== 'glass') continue;
      const choice = dialog.locator(`[data-choice="${id}"]`);
      await choice.scrollIntoViewIfNeeded();
      // The picture's ground and the first of its shares.
      const drawn = choice.locator('[data-silk]');
      await expect(drawn).toHaveCount(2);
      const files = await drawn.evaluateAll((parts) =>
        Promise.all(
          parts.map(async (part) => {
            const picture = new Image();
            picture.src = /url\("([^"]+)"\)/u.exec(getComputedStyle(part).backgroundImage)?.[1] ?? '';
            await picture.decode();
            return `${picture.src.replace(/^.*\//u, '')} ${String(picture.naturalWidth > 0)}`;
          }),
        ),
      );
      expect(files[0], id).toMatch(/^[\w-]+\.webp true$/u);
      expect(files[1], id).toBe(files[0]);
      silks.add(files[0] ?? '');
    }
    expect(silks.size).toBeGreaterThanOrEqual(19);
    expect(missing).toEqual([]);
  } finally {
    await app.close();
  }
});
