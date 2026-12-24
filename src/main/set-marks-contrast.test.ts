import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLACK } from '../shared/appearance/appearances';
import { combinationAppearance } from '../shared/appearance/combination-appearance.fixture';
import { parseDraftCatalogue, type DraftCombination } from '../shared/appearance/draft-combination-schema';
import {
  DIVIDER_COLUMNS,
  DIVIDER_SIDES,
  LAYOUT_SIDES,
  PIP_LIT_TINT,
  SET_ZONES,
  type SetZone,
} from '../shared/appearance/set-words';
import { oklabMix } from '../shared/appearance/oklab';
import { appearanceVars } from '../shared/appearance/vars';
import { contrastRatio, over } from '../shared/contrast';

/*
 * The rest of the contrast findings in every alpha.29 colour set (the lead's batch 4), measured in all 2,000 sets:
 * - a press: a zone's words reach 4.5:1 on every press, and a press the set changes still reads as pressed;
 * - the accent and a warning drawn as words or marks (.text-accent, .text-warning) reach 4.5:1 in every zone;
 * - LIVE's marks (--color-live-edge) reach 3:1 on every ground of every zone, and on the header's lit Picture in Picture
 *   opener; Depth's ring round the live picture (--state-live-ring) on each zone's surface; the Pro bar's lit Black-out
 *   edge on the bar;
 * - LIVE's fill carries white words at 4.5:1 (a LIVE badge, Simple Mode's lit covers), ON AIR's words read on its fill;
 * - outside the columns (a dialog, a menu, Simple Mode): headings, words and secondary words at 4.5:1;
 * - every column boundary shows at 3:1: its line 3:1 off both columns, or the two columns 3:1 apart.
 * Every colour is the set's own wherever it already reads.
 */

const source = (file: string) => readFileSync(join(__dirname, '..', 'renderer', 'src', file), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

// Both sweeps below read every set of all twenty catalogues, each set's appearance and vars, and each zone's grounds:
// made once for the file and read by both (it was all made twice), as the code under test makes them; neither sweep
// changes what it reads. The first has a case for each catalogue, so none waits on the other nineteen.
const DIR = join(__dirname, '..', 'shared', 'appearance', 'catalogues');
const CATALOGUES = readdirSync(DIR).filter((name) => name.endsWith('.json'));
const setsRead = new Map<string, readonly DraftCombination[]>();
const setsOf = (catalogue: string): readonly DraftCombination[] => {
  let read = setsRead.get(catalogue);
  if (!read) {
    read = parseDraftCatalogue(JSON.parse(readFileSync(join(DIR, catalogue), 'utf8'))).combinations;
    setsRead.set(catalogue, read);
  }
  return read;
};
const looks = new Map<
  DraftCombination,
  { a: ReturnType<typeof combinationAppearance>; vars: ReturnType<typeof appearanceVars> }
>();
/** A set's appearance and the vars it draws (combinationAppearance, appearanceVars), made once. */
const lookOf = (entry: DraftCombination) => {
  let look = looks.get(entry);
  if (!look) {
    const a = combinationAppearance(entry);
    look = { a, vars: appearanceVars(a) };
    looks.set(entry, look);
  }
  return look;
};
const token = (entry: DraftCombination, name: string): string => {
  const value = entry.tokens[name];
  if (typeof value !== 'string') throw new Error(`${entry.arrangement}/${entry.id}: no ${name}`);
  return value.toLowerCase();
};
const hex = (vars: Readonly<Record<string, string>>, name: string): string => {
  const value = vars[name];
  if (value === undefined || !/^#[0-9a-f]{6}$/u.test(value)) throw new Error(`${name} is ${String(value)}`);
  return value;
};
/** A value a set gives only where it changes something ('initial' elsewhere). */
const given = (vars: Readonly<Record<string, string>>, name: string): string | undefined =>
  vars[name] === 'initial' ? undefined : hex(vars, name);
const zonesOf = (entry: DraftCombination): SetZone[] =>
  SET_ZONES.filter((zone) => entry.tokens[`--zone-${zone}-surface`] !== undefined);

/** Every ground a zone draws on in a set (groundsMade, with the vars lookOf made for it), once a set and zone. */
const groundsKept = new Map<DraftCombination, Map<SetZone, readonly [string, string][]>>();
function grounds(entry: DraftCombination, zone: SetZone): readonly [string, string][] {
  let byZone = groundsKept.get(entry);
  if (!byZone) groundsKept.set(entry, (byZone = new Map<SetZone, readonly [string, string][]>()));
  let kept = byZone.get(zone);
  if (!kept) byZone.set(zone, (kept = groundsMade(entry, lookOf(entry).vars, zone)));
  return kept;
}

/** Every ground a zone draws on in a set, as the CSS mixes it (Depth on), with the presses the set gives it. */
function groundsMade(
  entry: DraftCombination,
  vars: Readonly<Record<string, string>>,
  zone: SetZone,
): [string, string][] {
  const surface = token(entry, `--zone-${zone}-surface`);
  const words = token(entry, `--zone-${zone}-text`);
  const next = token(entry, '--zone-right-next-text');
  const dark = entry.base === 'dark';
  const out: [string, string][] = [
    ['its surface', surface],
    ['a resting row', dark ? over(words, 0.03, surface) : oklabMix(surface, 0.94, words)],
  ];
  if (zone === 'left' || zone === 'middle' || zone === 'right')
    out.push(
      ['Depth’s hover', over(words, dark ? 0.03 : 0.06, surface)],
      ['Depth’s fill', dark ? surface : over(words, 0.1, surface)],
      [
        'Depth’s press',
        given(vars, `--set-press-depth-${zone}`) ?? (dark ? surface : over(words, 0.14, surface)),
      ],
    );
  out.push(
    ['Saral’s and Ek’s hover', oklabMix(surface, 0.88, next)],
    ['Saral’s and Ek’s strong hover and press', oklabMix(surface, 0.84, next)],
    ['Rekha’s hover', oklabMix(surface, 0.92, words)],
    [
      'Rekha’s strong hover and press',
      given(vars, `--set-press-rekha-${zone}`) ?? oklabMix(surface, 0.88, words),
    ],
    ['the LIVE row', over('#d42a31', dark ? 0x1c / 255 : 0x14 / 255, surface)],
  );
  if (zone === 'left') out.push(['a chosen row', token(entry, '--zone-left-selected')]);
  return out;
}

describe('the rest of the contrast findings in every alpha.29 colour set', () => {
  it('are drawn from what each set gives (styles/app.css, operator/arrangement-bottom.css)', () => {
    const css = flat(source('styles/app.css'));
    for (const zone of SET_ZONES) {
      const words = zone === 'desk' ? '--window-words' : `--zone-${zone}-text`;
      const at = css.indexOf(`[data-zone='${zone}'] { --zone-words-now: var(${words});`);
      expect(at, zone).toBeGreaterThanOrEqual(0);
      const block = css.slice(at, css.indexOf('}', at));
      for (const line of [
        `--color-live-edge: var(--set-live-edge-${zone}, var(--window-live-edge));`,
        `--state-live-ring: var(--set-live-ring-${zone}, var(--window-live-ring));`,
        `--set-accent-now: var(--set-accent-${zone});`,
        `--set-warning-now: var(--set-warning-${zone});`,
        `--set-press-depth-now: var(--set-press-depth-${zone});`,
        `--set-press-rekha-now: var(--set-press-rekha-${zone});`,
      ])
        expect(block, zone).toContain(line);
    }
    expect(css).toContain(
      '--window-live-edge: var(--color-live-edge); --window-live-ring: var(--state-live-ring); }',
    );
    expect(css).toContain(
      'body { --color-heading: var(--set-heading-window, var(--window-heading)); --color-live-edge: var(--set-live-edge-left, var(--window-live-edge)); --set-accent-now: var(--set-accent-left); --set-warning-now: var(--set-warning-left); --set-press-depth-now: var(--set-press-depth-left); --set-press-rekha-now: var(--set-press-rekha-left); }',
    );
    expect(css).toContain('body [data-strip] { --color-heading: var(--window-heading); }');
    expect(css).toContain(
      ':not([data-zone] *) { --color-muted: var(--set-words-window, var(--window-words-muted)); --color-faint: var(--set-words-window, var(--window-words-faint)); }',
    );
    // The presses fall back to the Layouts' own, word for word.
    const depthPress = 'color-mix(in srgb, var(--color-fg) 14%, var(--color-panel-2))';
    const rekhaPress = 'color-mix(in oklab, var(--d-hover-base) 88%, var(--color-fg) 12%)';
    expect(flat(source('styles/look-depth.css'))).toContain(`--state-press: ${depthPress};`);
    expect(flat(source('styles/layouts.css'))).toContain(`--d-hover-strong: ${rekhaPress};`);
    expect(css).toContain(
      `:root[data-window-look='depth'][data-base='light'] :is(body, [data-zone]):is(body, [data-zone]) { --state-press: var(--set-press-depth-now, ${depthPress}); }`,
    );
    expect(css).toContain(
      `:root[data-layout='rekha'] :is(body, [data-zone]):is(body, [data-zone]) { --d-hover-strong: var( --set-press-rekha-now, ${rekhaPress} ); }`,
    );
    expect(css).toContain(
      '@layer utilities { .text-accent { color: var(--set-accent-now, var(--color-accent)); } .text-warning { color: var(--set-warning-now, var(--color-warning)); } }',
    );
    expect(css).toContain(
      '.bg-onair.text-white { color: var(--console-onair-words, var(--set-onair-words, #fff)); }',
    );
    expect(css).toContain(
      ".arrangement-divider { --divider-own-field: var(--color-field); } [data-arrangement-divider='list'] > * { --color-field: var(--set-divider-list, var(--divider-own-field)); } [data-arrangement-divider='live'] > * { --color-field: var(--set-divider-live, var(--divider-own-field)); } :is([data-testid='column-left'], [data-testid='column-middle']) + [role='separator'] { --divider-own-field: var(--color-field); } [data-testid='column-left'] + [role='separator'] > * { --color-field: var(--set-layout-line-list, var(--divider-own-field)); } [data-testid='column-middle'] + [role='separator'] > * { --color-field: var(--set-layout-line-live, var(--divider-own-field)); }",
    );
    // Approved Console state words meet 4.5:1 on the unchanged fill; custom/legacy appearances keep white.
    expect(css).toContain('.bg-live.text-white { color: var(--console-live-words, #fff); }');
    expect(flat(source('operator/arrangement-bottom.css'))).toContain(
      "[data-arrangement-bottom='true'] [data-testid='blackout-button'][data-lit] { border-color: var(--set-live-edge-bar, var(--color-live-edge));",
    );
  });

  it('give nothing of their own in an appearance that is not a set', () => {
    const vars = appearanceVars(BLACK);
    for (const zone of SET_ZONES)
      for (const name of [
        'set-live-edge',
        'set-live-ring',
        'set-accent',
        'set-warning',
        'set-press-depth',
        'set-press-rekha',
      ])
        expect(vars[`--${name}-${zone}`], `--${name}-${zone}`).toBe('initial');
    expect(vars['--set-words-window']).toBe('initial');
    expect(vars['--set-heading-window']).toBe('initial');
    expect(vars['--set-onair-words']).toBe('initial');
    for (const column of DIVIDER_COLUMNS) {
      expect(vars[`--set-divider-${column}`]).toBe('initial');
      expect(vars[`--set-layout-line-${column}`]).toBe('initial');
    }
  });

  /** The parts of the lines' lengths in a hundred sets, where it is not one part a line: 9,300 in all. */
  const PARTS: Readonly<Record<string, number>> = {
    'big-live.json': 600,
    'broadcast-bridge.json': 600,
    'companion-desk.json': 600,
    'cross-desk.json': 600,
    'laptop-deck.json': 500,
    'studio.json': 600,
    'video-watch.json': 600,
  };
  /** The presses four sets change: the batch 3 report's three, and the side's Depth press in two light ones. */
  const PRESSED: Readonly<Record<string, readonly string[]>> = {
    'companion-desk.json': [
      'companion-desk/companion-desk-crown-and-foundation side: Depth’s press',
      'companion-desk/companion-desk-first-light-relay side: Rekha’s press',
    ],
    'laptop-deck.json': [
      'laptop-deck/laptop-deck-pale-preparation-dark-witness side: Depth’s press',
      'laptop-deck/laptop-deck-pale-preparation-dark-witness side: Rekha’s press',
      'laptop-deck/laptop-deck-two-upper-accents right: Depth’s press',
    ],
  };

  it('are measured in all twenty catalogues', () => {
    expect(CATALOGUES).toHaveLength(20);
    for (const catalogue of [...Object.keys(PARTS), ...Object.keys(PRESSED)])
      expect(CATALOGUES).toContain(catalogue);
    expect(CATALOGUES.reduce((parts, catalogue) => parts + (PARTS[catalogue] ?? 400), 0)).toBe(9300);
  });

  it.each(CATALOGUES)('reach 4.5:1 for words and 3:1 for marks on every ground of %s', (catalogue) => {
    const low: string[] = [];
    const pressed: string[] = [];
    let measured = 0;
    const unseen: string[] = [];
    const boundaries = { lines: 0, parts: 0, byLine: 0, byColumns: 0 };
    let pairs = 0;
    const at = (what: string, ratio: number, least: number, entry: DraftCombination) => {
      pairs += 1;
      if (ratio < least)
        low.push(`${entry.arrangement}/${entry.id} ${entry.base}: ${what} ${ratio.toFixed(2)}:1`);
    };
    for (const entry of setsOf(catalogue)) {
      measured += 1;
      const { a, vars } = lookOf(entry);
      const dark = entry.base === 'dark';
      for (const zone of zonesOf(entry)) {
        const surface = token(entry, `--zone-${zone}-surface`);
        const words = token(entry, `--zone-${zone}-text`);
        const accent = hex(vars, `--set-accent-${zone}`);
        const warning = hex(vars, `--set-warning-${zone}`);
        const mark = hex(vars, `--set-live-edge-${zone}`);
        for (const [fill, ground] of grounds(entry, zone)) {
          at(`${zone} words on ${fill}`, contrastRatio(words, ground), 4.5, entry);
          at(`${zone} accent on ${fill}`, contrastRatio(accent, ground), 4.5, entry);
          at(`${zone} warning on ${fill}`, contrastRatio(warning, ground), 4.5, entry);
          at(`${zone} LIVE’s mark on ${fill}`, contrastRatio(mark, ground), 3, entry);
        }
        // A lit control's tint of LIVE's fill (the header's Picture in Picture opener): its words and its mark.
        const lit = over(a.colours.live, PIP_LIT_TINT, surface);
        at(`${zone} words on a lit control`, contrastRatio(words, lit), 4.5, entry);
        at(`${zone} LIVE’s mark on a lit control`, contrastRatio(mark, lit), 3, entry);
        // Depth's ring round the live picture, on the zone's surface: its own (look-depth.css) unless the set gives one.
        const ring =
          vars[`--set-live-ring-${zone}`] === 'initial' ? undefined : vars[`--set-live-ring-${zone}`];
        if (ring !== undefined) {
          expect(ring, `${zone}: a ring is "#rrggbbaa"`).toMatch(/^#[0-9a-f]{8}$/u);
          // In LIVE's own family: the zone's LIVE mark, at an alpha.
          expect(ring.slice(0, 7), `${zone}: the ring is LIVE’s mark`).toBe(mark);
        }
        const drawn = ring
          ? over(ring.slice(0, 7), parseInt(ring.slice(7, 9), 16) / 255, surface)
          : dark
            ? over(token(entry, '--zone-right-live-edge'), 0.45, surface)
            : over('#d42a31', 0x4b / 255, surface);
        at(`${zone} LIVE’s ring`, contrastRatio(drawn, surface), 3, entry);
        // A press the set changes still reads as pressed: further from the surface than its hover, the same way.
        const depth = given(vars, `--set-press-depth-${zone}`);
        if (depth) {
          pressed.push(`${entry.arrangement}/${entry.id} ${zone}: Depth’s press`);
          expect(dark).toBe(false);
          expect(contrastRatio(depth, surface)).toBeGreaterThan(
            contrastRatio(over(words, 0.06, surface), surface),
          );
        }
        const rekha = given(vars, `--set-press-rekha-${zone}`);
        if (rekha) {
          pressed.push(`${entry.arrangement}/${entry.id} ${zone}: Rekha’s press`);
          expect(contrastRatio(rekha, surface)).toBeGreaterThan(
            contrastRatio(oklabMix(surface, 0.92, words), surface),
          );
        }
      }
      // Outside the columns: the window draws the left zone's colours (its LIVE mark the left's, above). The window's
      // own LIVE edge stays the set's: LIVE's frame (appearance-professional:510).
      expect(a.colours['live-edge'].toLowerCase()).toBe(token(entry, '--zone-right-live-edge'));
      const windowGrounds = grounds(entry, 'left');
      expect(vars['--set-words-window']?.toLowerCase()).toBe(a.colours.fg.toLowerCase());
      for (const [fill, ground] of windowGrounds) {
        at(
          `the window’s heading on ${fill}`,
          contrastRatio(hex(vars, '--set-heading-window'), ground),
          4.5,
          entry,
        );
        at(`the window’s words on ${fill}`, contrastRatio(a.colours.fg, ground), 4.5, entry);
      }
      const windowSurface = token(entry, '--zone-left-surface');
      at('the window’s secondary words at rest', contrastRatio(a.colours.muted, windowSurface), 4.5, entry);
      at('the window’s faint words at rest', contrastRatio(a.colours.faint, windowSurface), 4.5, entry);
      // White words on LIVE's fill and on ON AIR's.
      at('white on LIVE’s fill', contrastRatio('#ffffff', a.colours.live), 4.5, entry);
      at(
        'ON AIR’s words on its fill',
        contrastRatio(hex(vars, '--set-onair-words'), a.colours.onair),
        4.5,
        entry,
      );
      // The lines between the columns (the arrangement's two, and Simple Mode's and Practice's, Layout.tsx): a column
      // boundary shows at 3:1, by its line standing 3:1 off both columns or by the two columns 3:1 apart.
      const sides = DIVIDER_SIDES[entry.arrangement];
      if (!sides) throw new Error(`${entry.arrangement}: no dividers`);
      const lines = DIVIDER_COLUMNS.flatMap((column) => [
        {
          what: `the ${column} line`,
          line: given(vars, `--set-divider-${column}`) ?? token(entry, `--zone-${sides[column].zone}-edge`),
          between: sides[column].between,
        },
        {
          what: `Simple Mode’s ${column} line`,
          line: given(vars, `--set-layout-line-${column}`) ?? token(entry, '--zone-left-edge'),
          between: LAYOUT_SIDES[column].between,
        },
      ]);
      for (const { what, line, between } of lines) {
        boundaries.lines += 1;
        for (const [x, y] of between) {
          const [a, b] = [token(entry, `--zone-${x}-surface`), token(entry, `--zone-${y}-surface`)];
          boundaries.parts += 1;
          if (contrastRatio(line, a) >= 3 && contrastRatio(line, b) >= 3) boundaries.byLine += 1;
          else if (contrastRatio(a, b) >= 3) boundaries.byColumns += 1;
          else
            unseen.push(
              `${entry.arrangement}/${entry.id}: ${what} between ${x} and ${y}, ${line} ${contrastRatio(line, a).toFixed(2)}:1 and ${contrastRatio(line, b).toFixed(2)}:1, the columns ${contrastRatio(a, b).toFixed(2)}:1`,
            );
        }
      }
      // The Pro bar's lit Black-out: its edge on the bar.
      at(
        'the lit Black-out’s edge on the bar',
        contrastRatio(hex(vars, '--set-live-edge-bar'), token(entry, '--zone-bar-surface')),
        3,
        entry,
      );
    }
    expect(low.slice(0, 40)).toEqual([]);
    expect(measured).toBe(100);
    expect(pairs).toBeGreaterThan(100 * 250);
    // Every column boundary shows: the arrangement's two lines and Simple Mode's two, none by neither.
    expect(unseen).toEqual([]);
    expect(boundaries.lines).toBe(400);
    expect(boundaries.parts).toBe(PARTS[catalogue] ?? 400);
    expect(boundaries.byLine + boundaries.byColumns).toBe(boundaries.parts);
    expect(pressed.sort()).toEqual(PRESSED[catalogue] ?? []);
  });

  it('keep the set’s own colours wherever they already read', () => {
    const changed: Record<string, number> = {};
    const count = (what: string) => {
      changed[what] = (changed[what] ?? 0) + 1;
    };
    for (const entry of CATALOGUES.flatMap(setsOf)) {
      const { a, vars } = lookOf(entry);
      const live = token(entry, '--zone-right-live-label');
      if (contrastRatio('#ffffff', live) >= 4.5 && a.colours.live.toLowerCase() !== live) count('live');
      const onair = token(entry, '--tool-audio-list');
      expect(a.colours.onair.toLowerCase()).toBe(onair);
      if (contrastRatio('#ffffff', onair) >= 4.5 && vars['--set-onair-words'] !== '#ffffff') count('onair');
      for (const zone of zonesOf(entry)) {
        const on = grounds(entry, zone).map(([, ground]) => ground);
        const reads = (colour: string, least: number) => on.every((g) => contrastRatio(colour, g) >= least);
        const accent = token(entry, '--zone-left-selected-edge');
        if (reads(accent, 4.5) && vars[`--set-accent-${zone}`] !== accent) count('accent');
        const warning = token(entry, '--zone-desk-meter-hot');
        if (reads(warning, 4.5) && vars[`--set-warning-${zone}`] !== warning) count('warning');
      }
      for (const column of DIVIDER_COLUMNS) {
        const side = DIVIDER_SIDES[entry.arrangement]?.[column];
        if (!side) continue;
        for (const [name, own, between] of [
          ['divider', token(entry, `--zone-${side.zone}-edge`), side.between],
          ['layout-line', token(entry, '--zone-left-edge'), LAYOUT_SIDES[column].between],
        ] as const) {
          const beside = between.flat().map((zone) => token(entry, `--zone-${zone}-surface`));
          if (
            beside.every((g) => contrastRatio(own, g) >= 3) &&
            vars[`--set-${name}-${column}`] !== 'initial'
          )
            count(name);
        }
      }
      const heading = token(entry, '--zone-left-on-band');
      const left = grounds(entry, 'left').map(([, ground]) => ground);
      if (left.every((g) => contrastRatio(heading, g) >= 4.5) && vars['--set-heading-window'] !== heading)
        count('heading');
    }
    expect(changed).toEqual({});
  });
});
