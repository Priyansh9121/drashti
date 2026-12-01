import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance, over } from '../shared/contrast';
import type { Appearance } from '../shared/appearance/appearances';
import { BLACK, BUILT_IN, WHITE } from '../shared/appearance/appearances';
import { deriveAppearance } from '../shared/appearance/derive';
import { appearanceProblems, gradientPoints } from '../shared/appearance/rules';
import { ZONES, type Zone } from '../shared/appearance/zones';

/*
 * B · Depth (alpha.24, the owner's QA24-UI-4): src/renderer/src/styles/look-depth.css, read from the source (here, as
 * motion.test.ts and contrast.test.ts read app.css: a renderer's tests have no Node). The operator window alone
 * loads it, once; every rule is the Depth look's (:root[data-window-look='depth']) and none applies in forced colours;
 * it draws nothing that costs a computer without a graphics chip a new way of drawing (no gradient, no blur, no glow,
 * no backdrop filter, no layer of its own, no animation, no number of its own for a transition); its tokens are one
 * radius scale, one elevation scale and one state set; every surface it draws is one the appearance's rules measure
 * (ink, panel, panel-2 and panel-3 of the zone: rules.ts), and the words read on the few colours of its own (a
 * control's hover and press, a section's row, LIVE's tint) at 4.5:1 or more in every named appearance and genuinely
 * derived dark/light custom palettes. Each keeps its native ground, zones, header and band; White stays pure white.
 */

const renderer = join(__dirname, '..', 'renderer', 'src');
const FILE = join(renderer, 'styles', 'look-depth.css');
const source = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
const css = source.replace(/\/\*[\s\S]*?\*\//gu, '');

const SCOPE = ":root[data-window-look='depth']";
const OUTER = '@media not (forced-colors: active)';

/** The text inside the one outer block, or '' when the file is not that block alone. */
const inner = (() => {
  const text = css.trim();
  if (!text.startsWith(OUTER)) return '';
  const open = text.indexOf('{');
  return text.endsWith('}') ? text.slice(open + 1, -1) : '';
})();

/** Split at commas outside brackets. */
function topLevel(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(part.trim());
      part = '';
    } else part += ch;
  }
  if (part.trim() !== '') out.push(part.trim());
  return out;
}

interface Rule {
  selector: string;
  decls: Record<string, string>;
}
const rules: Rule[] = [...inner.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({
  selector: (m[1] ?? '').trim().replace(/\s+/gu, ' '),
  decls: Object.fromEntries(
    (m[2] ?? '')
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d !== '')
      .map((d) => {
        const at = d.indexOf(':');
        return [
          d.slice(0, at).trim(),
          d
            .slice(at + 1)
            .trim()
            .replace(/\s+/gu, ' '),
        ];
      }),
  ),
}));

/** The declarations of the rules whose selector is exactly this. */
const block = (selector: string): Record<string, string> =>
  Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decls)) as Record<
    string,
    string
  >;

const BASES = { dark: BLACK, light: WHITE } as const;
type Base = keyof typeof BASES;
const CUSTOM = (['dark', 'light'] as const).map((base) =>
  deriveAppearance({
    id: `own-depth-${base}`,
    name: `Placeholder Depth ${base}`,
    base,
    accent: '#16a3a0',
    second: '#3aa0d8',
  }),
);
const PALETTES: readonly Appearance[] = [...BUILT_IN, ...CUSTOM];
const COLUMNS = `${SCOPE} :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])`;
const LIGHT_COLUMNS = `${SCOPE}[data-base='light'] :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])`;
const VIEWPORTS = `${SCOPE} :is([data-depth-column-content], [data-testid='column-middle'] > main)`;
const SURFACES = ['ink', 'panel', 'panel-2', 'panel-3'] as const;
type Surface = (typeof SURFACES)[number];

/** Resolve the actual root token; a fixed base ground would discard a named or custom palette. */
const groundOf = (a: Appearance): string => {
  const value = block(`${SCOPE}[data-base='${a.base}']`)['--depth-ground'] ?? block(SCOPE)['--depth-ground'];
  if (value === 'var(--color-ink)') return a.colours.ink;
  if (value !== undefined && /^#[0-9a-f]{6}$/u.test(value)) return value;
  throw new Error(`${a.id}: cannot resolve Depth ground ${String(value)}`);
};

/** A zone's surfaces as Depth draws them in this base: the zone's own, moved as look-depth.css says. */
function surfacesOf(a: Appearance, base: Base, zone: Zone): Record<Surface, string> {
  const own = a.zones[zone];
  const moved = {
    ...block(`${SCOPE} [data-zone='${zone}']`),
    ...block(`${SCOPE}[data-base='${base}'] [data-zone='${zone}']`),
  };
  const out = Object.fromEntries(SURFACES.map((s) => [s, own[s]])) as Record<Surface, string>;
  for (const s of SURFACES) {
    const v = moved[`--color-${s}`];
    if (v === undefined) continue;
    if (v === 'var(--depth-ground)') {
      out[s] = groundOf(a);
      continue;
    }
    const to = new RegExp(`^var\\(--zone-${zone}-(ink|panel|panel-2|panel-3)\\)$`, 'u').exec(v)?.[1];
    if (!to) throw new Error(`${zone}: --color-${s} is ${v}, not one of the zone's measured surfaces`);
    out[s] = own[to as Surface];
  }
  return out;
}

/** A Depth colour (a token's value) over a surface, as the page draws it: "#rrggbb". */
function drawn(value: string, colours: Record<string, string>, under: string): string {
  const named = (v: string) => {
    const name = /^var\(--color-([\w-]+)\)$/u.exec(v.trim())?.[1];
    const hex = name === undefined ? undefined : colours[name];
    if (hex === undefined) throw new Error(`cannot read ${v}`);
    return hex;
  };
  const mix =
    /^color-mix\(in srgb, (var\(--color-[\w-]+\)) (\d+(?:\.\d+)?)%, (transparent|var\(--color-[\w-]+\))\)$/u.exec(
      value,
    );
  if (mix) {
    const top = named(mix[1] ?? '');
    const share = Number(mix[2]) / 100;
    return over(top, share, mix[3] === 'transparent' ? under : named(mix[3] ?? ''));
  }
  const hex8 = /^#([0-9a-f]{6})([0-9a-f]{2})$/u.exec(value);
  if (hex8) return over(`#${hex8[1] ?? ''}`, parseInt(hex8[2] ?? '0', 16) / 255, under);
  return named(value);
}

/** The words that sit on controls, rows and sections: they read at 4.5:1 there (WCAG 1.4.3). */
const WORDS = [
  'fg',
  'muted',
  'faint',
  'accent',
  'danger',
  'warning-fg',
  'success-fg',
  'danger-fg',
  'rec',
] as const; // every text colour rules.ts measures on every surface (the release lead's review, S2)

describe('B · Depth: styles/look-depth.css', () => {
  it('is there, loaded by the operator window alone, once (never the screens in the hall, the stream or the phones)', () => {
    expect(source, 'look-depth.css').not.toBe('');
    const mains: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        // An import of it (a comment that names it is no import).
        else if (
          /\.(tsx?|css)$/u.test(name) &&
          /(?:^import\s+|@import\s+)['"][^'"]*look-depth\.css['"]/mu.test(readFileSync(path, 'utf8'))
        )
          mains.push(relative(renderer, path).split('\\').join('/'));
      }
    };
    walk(renderer);
    expect(mains.filter((m) => !m.endsWith('.test.ts'))).toEqual(['operator/main.tsx']);
    const main = readFileSync(join(renderer, 'operator', 'main.tsx'), 'utf8');
    expect(main.match(/^import '\.\.\/styles\/look-depth\.css';$/gmu)?.length).toBe(1);
  });

  it('is all the Depth look’s, and none of it in forced colours', () => {
    expect(inner, `the whole file in one ${OUTER} block`).not.toBe('');
    expect(rules.length).toBeGreaterThan(10);
    const outside = rules.flatMap((r) => topLevel(r.selector).filter((s) => !s.startsWith(SCOPE)));
    expect(outside).toEqual([]);
  });

  it('draws no new way: no gradient, blur, glow, backdrop filter, layer, animation or timing of its own', () => {
    const all = rules.flatMap((r) => Object.entries(r.decls).map(([p, v]) => `${r.selector} { ${p}: ${v} }`));
    const banned = all.filter((d) =>
      /gradient\(|backdrop-filter|blur\(|will-change|translateZ|translate3d|animation|!important|filter:/u.test(
        d,
      ),
    );
    expect(banned).toEqual([]);
    expect(css).not.toMatch(/@keyframes/u);
    // A transition only of colours, on the motion's tokens.
    const transitions = all.filter((d) => /\btransition/u.test(d));
    expect(transitions.filter((d) => /\d+(?:\.\d+)?m?s\b/u.test(d.replace(/var\([^)]*\)/gu, '')))).toEqual(
      [],
    );
    // Every shadow a ring or an inset light: never blurred (a blur round a rounded corner is a new way of drawing).
    const blurred = rules.flatMap((r) => {
      const shadow = r.decls['box-shadow'];
      if (shadow === undefined || shadow === 'none') return [];
      return topLevel(shadow)
        .filter((part) => !part.includes('inset'))
        .filter((part) => {
          const lengths = [...part.replace(/var\([^)]*\)/gu, '').matchAll(/(-?[\d.]+)(?:px)?\b/gu)].map((m) =>
            Number(m[1]),
          );
          return (lengths[2] ?? 0) !== 0;
        })
        .map((part) => `${r.selector}: ${part}`);
    });
    expect(blurred).toEqual([]);
  });

  it('has one radius scale, one elevation scale and one state set', () => {
    expect(block(SCOPE)).toMatchObject({
      '--radius-row': 'var(--radius-md)',
      '--radius-panel': 'var(--radius-lg)',
      '--radius-pill': '9999px',
      '--depth-gap': '4px',
      '--type-title': '1.0625rem',
      '--depth-ground': 'var(--color-ink)',
    });
    const states = block(`${SCOPE} :is(body, [data-zone])`);
    expect(states).toMatchObject({
      '--state-fill': 'var(--color-panel-3)',
      // A section's row an opaque colour of its own (a 3 % lift of its column's panel): a fold's fading copy of the
      // section's insides is drawn on the first opaque colour round them (uimotion's ui/fold.ts), so the row's own.
      '--state-row': 'color-mix(in srgb, var(--color-fg) 3%, var(--color-panel))',
    });
    for (const base of ['dark', 'light'] as const) {
      const look = block(`${SCOPE}[data-base='${base}']`);
      const own = block(`${SCOPE}[data-base='${base}'] :is(body, [data-zone])`);
      expect(own['--state-hover'], `${base}: hover`).toBeDefined();
      expect(own['--state-press'], `${base}: press`).toBeDefined();
      expect(own['--state-live-base'], `${base}: the live row's own surface`).toMatch(
        /^var\(--color-panel-[23]\)$/u,
      );
      // A panel's light along its top, seen (the mockup's 1 px inset highlight): at least 9 % white on a dark panel,
      // and on a light one all but white.
      const light = look['--elev-light'] ?? '';
      expect(light, `${base}: a panel's light`).toMatch(/^#ffffff([0-9a-f]{2})?$/u);
      const lightAlpha = light.length === 9 ? parseInt(light.slice(7), 16) / 255 : 1;
      expect(lightAlpha, `${base}: a panel's light`).toBeGreaterThanOrEqual(base === 'dark' ? 0.09 : 0.7);
      expect(look, `${base}: no fixed base overrides the palette ground`).not.toHaveProperty('--depth-ground');
      // The tint retains its original LIVE hue and translucent bound. Ring strength is measured below instead.
      const tint = look['--state-live-tint'] ?? '';
      expect(tint.slice(0, 7), `${base}: LIVE tint hue`).toBe(BASES[base].colours.live);
      const alpha = parseInt(tint.slice(7), 16) / 255;
      expect(alpha, `${base}: LIVE tint alpha`).toBeGreaterThan(0);
      expect(alpha, `${base}: LIVE tint alpha`).toBeLessThan(0.3);
      const ring = look['--state-live-ring'] ?? '';
      if (base === 'dark') {
        const mix = /^color-mix\(in srgb, var\(--color-live-edge\) (\d+(?:\.\d+)?)%, transparent\)$/u.exec(ring);
        expect(mix, 'dark ring keeps each palette’s actual LIVE-frame hue').not.toBeNull();
        const share = Number(mix?.[1]) / 100;
        expect(share, 'the ring stays translucent').toBeGreaterThan(0);
        expect(share, 'the ring stays translucent').toBeLessThan(1);
      } else expect(ring, 'light ring keeps its existing LIVE paint').toBe('#d42a314b');
    }
  });

  it('rounds the columns with a static under-content ring and square four-pixel inner viewports', () => {
    // The release lead's review, S1: a rounded overflow clip over a column's scrolling parts may cost a layer drawn
    // afresh at every frame; a square clip and a no-blur ring in the ground's colour round the corners instead.
    // Only the static outer ::before ring is rounded; all scrolling viewports stay square.
    const columns = rules.filter(
      (r) => r.selector.includes("[data-testid='column-middle']") && !r.selector.endsWith('::before'),
    );
    for (const r of columns) {
      const rounded = r.decls['border-radius'];
      if (rounded !== undefined) expect(rounded, r.selector).toBe('0');
      if (r.decls['overflow'] !== undefined) expect(r.decls['overflow'], r.selector).toBe('clip');
    }
    expect(block(`${COLUMNS}::after`)).toEqual({});
    expect(block(`${COLUMNS}::before`)).toMatchObject({
      content: "''",
      position: 'absolute',
      inset: '0',
      'z-index': '-1',
      'border-radius': 'var(--radius-panel)',
      'box-shadow': '0 0 0 var(--radius-panel) var(--depth-ground)',
      'pointer-events': 'none',
    });
    expect(block(VIEWPORTS)).toMatchObject({ margin: 'var(--depth-gap)', overflow: 'clip' });
    expect(block(VIEWPORTS)['border-radius'] ?? '0').toBe('0');
    expect(block(LIGHT_COLUMNS)['box-shadow']).toContain('inset 0 0 0 1px var(--color-line)');
    expect(rules.some((rule) => rule.selector.includes('[data-appearance'))).toBe(false);
  });

  it('keeps the live picture at the width and place it had before Depth: it reaches the gaps’ room back', () => {
    // a24-lookgap: the columns' 4 px gaps (border-inline) made the live picture 8 px narrower and 4 px over, and the
    // graphics chip drew a wide deck's first Cover a new way mid-show (CI's Mac, deck-cover-pipelines.spec.ts:144).
    const gap = block(
      `${SCOPE} :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])`,
    )['border-inline'];
    expect(gap).toBe('var(--depth-gap) solid transparent');
    expect(block(`${SCOPE} [data-testid='column-right'] [data-testid='live-preview']`)['margin-inline']).toBe(
      'calc(-2 * var(--depth-gap))',
    );
    // Back, Next and the next picture's row and Oops's line with it, so they line up with the picture's edges as in a
    // flat look (lead 2's lookcheck of a24-lookgap: they were 4 px inside them; look-depth.spec measures it): by their
    // own padding (px-3) less both the outer gap and inner viewport inset, never a margin beyond the column.
    expect(
      block(
        `${SCOPE} [data-testid='column-right'] :is(:has(> [data-testid='show-back']), :has(> [data-testid='show-oops']))`,
      )['padding-inline'],
    ).toBe('calc(var(--spacing) * 3 - 2 * var(--depth-gap))');
  });

  it('covers every built-in plus derived dark/light custom palettes, without fixed header or bar repainting', () => {
    expect(BUILT_IN).toHaveLength(68);
    expect(CUSTOM.map((a) => a.base)).toEqual(['dark', 'light']);
    for (const custom of CUSTOM) expect(appearanceProblems(custom), custom.id).toEqual([]);
    for (const token of ['--color-header', '--color-header-2'])
      expect(block(`${SCOPE} body`)).not.toHaveProperty(token);
    expect(block(`${SCOPE} [data-header]`)).not.toHaveProperty('border-bottom-color');
    expect(block(`${SCOPE} [data-zone='bar']`)).not.toHaveProperty('--color-panel');
    expect(block(`${SCOPE} [data-zone='bar']`)).not.toHaveProperty('border-top-color');
    // Actual Follow + all named/custom preview paint parity is exercised by real renderToStaticMarkup in
    // src/renderer/src/appearance/follow-preview.test.ts. That renderer unit must run with this CSS unit; replacing
    // the old fixed DEPTH_COLOURS source pin here does not substitute source matching for its runtime paint checks.
  });

  it('LIVE is a red ring and a light red tint, never a glow: the live picture and the live row', () => {
    // Inside its frame exactly as before (the light along its top: warm-up.spec compares the picture's own pixels).
    expect(block(`${SCOPE} [data-testid='live-preview']`)['box-shadow']).toBe(
      'inset 0 1px 0 var(--depth-light)',
    );
    const picture = block(`${SCOPE} [data-testid='live-preview'].border-live-edge`)['box-shadow'] ?? '';
    expect(picture).toMatch(/^inset 0 1px 0 var\(--depth-light\), 0 0 0 \d+px var\(--state-live-ring\)$/u);
    const row = block(`${SCOPE} [data-testid='slide-thumb'][aria-current='true']`)['box-shadow'] ?? '';
    // The tint inside the row's red frame; the red in its shadow, as appearance-drawing.spec reads it.
    expect(row).toMatch(/^inset 0 0 0 \d+px var\(--state-live-tint\)$/u);
  });

  for (const a of PALETTES)
    it(`${a.name} (${a.base}): native palette, words at 4.5:1, frames at 3:1 and ring at 1.5:1 on every state`, () => {
      const base = a.base;
      const zones = Object.fromEntries(ZONES.map((z) => [z, surfacesOf(a, base, z)])) as Record<
        Zone,
        Record<Surface, string>
      >;
      const ground = groundOf(a);
      expect(ground, 'Depth uses this palette’s native root ink').toBe(a.colours.ink);
      const onGround = [
        ...(['fg', 'muted', 'faint', 'accent'] as const).map((word) => [word, a.colours[word], 4.5] as const),
        ['field', a.colours.field, 3] as const,
      ].filter(([, colour, least]) => contrastRatio(colour, ground) < least);
      expect(onGround.map(([word, colour]) => `${word} ${contrastRatio(colour, ground).toFixed(2)}:1`)).toEqual([]);
      // Header words/edges stay on their own native gradient, not on a substituted fixed ground.
      for (const paint of gradientPoints(a.decoration.header, a.decoration['header-2'], 101))
        for (const [token, least] of [
          ['on-header', 4.5], ['on-header-muted', 4.5], ['header-field', 3], ['header-ring', 3],
        ] as const)
          expect(contrastRatio(a.decoration[token], paint), `${token} on header ${paint}`).toBeGreaterThanOrEqual(least);
      expect(zones.left.panel).toBe(a.zones.left['panel-2']);
      expect(zones.right.panel).toBe(a.zones.right['panel-2']);
      expect(zones.middle.ink).toBe(a.zones.middle.panel);
      expect(zones.bar.panel).toBe(a.zones.bar.panel);
      for (const word of ['fg', 'muted', 'faint', 'accent'] as const)
        expect(contrastRatio(a.colours[word], zones.bar.panel), `bar ${word}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(a.zones.bar.field, zones.bar.panel), 'bar control edge').toBeGreaterThanOrEqual(3);
      for (const zone of ['left', 'middle', 'right'] as const) {
        for (const surface of SURFACES)
          expect(contrastRatio(a.zones[zone].field, zones[zone][surface]), `${zone} ${surface}: control edge`).toBeGreaterThanOrEqual(3);
        if (a.id === WHITE.id) {
          expect(ground).toBe('#ffffff');
          expect(luminance(ground)).toBe(1);
          for (const surface of SURFACES) expect(zones[zone][surface], `${zone} ${surface}: pure White`).toBe('#ffffff');
          expect(contrastRatio(a.zones[zone].line, zones[zone].panel), `${zone}: White's crisp column edge`).toBeGreaterThanOrEqual(3);
        } else expect(contrastRatio(zones[zone].panel, ground), `${zone} stands off its native ground`).toBeGreaterThan(1.04);
      }

      const own = {
        ...block(`${SCOPE} :is(body, [data-zone])`),
        ...block(`${SCOPE}[data-base='${base}'] :is(body, [data-zone])`),
      };
      const look = block(`${SCOPE}[data-base='${base}']`);
      const low: string[] = [];
      for (const zone of ['left', 'middle', 'right'] as const) {
        const colours: Record<string, string> = { ...a.colours, ...a.zones[zone], ...zones[zone] };
        const places: Record<string, string> = {
          rest: drawn(own['--state-fill'] ?? '', colours, zones[zone].panel),
          hover: drawn(own['--state-hover'] ?? '', colours, zones[zone].panel),
          press: drawn(own['--state-press'] ?? '', colours, zones[zone].panel),
          row: drawn(own['--state-row'] ?? '', colours, zones[zone].panel),
          // The live row: its tint over its own surface (--state-live-base, in place of SlideRow.tsx's bg-panel-3).
          live: drawn(
            look['--state-live-tint'] ?? '',
            colours,
            drawn(own['--state-live-base'] ?? '', colours, ''),
          ),
        };
        for (const [place, bg] of Object.entries(places))
          for (const word of WORDS) {
            const ratio = contrastRatio(a.colours[word], bg);
            if (ratio < 4.5) low.push(`${zone} ${place} (${bg}): ${word} ${ratio.toFixed(2)}:1`);
          }
        // Hover and press are seen: apart from the control at rest.
        expect(places['hover'], `${zone}: hover`).not.toBe(places['rest']);
        expect(places['press'], `${zone}: press`).not.toBe(places['hover']);
        expect(places['press'], `${zone}: press`).not.toBe(places['rest']);
        // A pill stands off its column (lead 2's hands-on pass: 1.06–1.14:1 was too faint to see).
        expect(
          contrastRatio(places['rest'] ?? '', zones[zone].panel),
          `${zone}: a pill off its column`,
        ).toBeGreaterThanOrEqual(1.1);
      }
      // The sections under LIVE (the alpha.25 list's item 10, uilook's hands-on row 7): a pill on a section's row stands
      // off the row, not only off its column, at rest and pressed (dark was 1.06:1 and 1.00:1), its three states apart,
      // and every word at 4.5:1 on each.
      const right: Record<string, string> = { ...a.colours, ...a.zones.right, ...zones.right };
      const row = drawn(own['--state-row'] ?? '', right, zones.right.panel);
      const onRow = {
        ...own,
        ...block(`${SCOPE} [data-testid='live-rest'] > div > *`),
        ...block(`${SCOPE}[data-base='${base}'] [data-testid='live-rest'] > div > *`),
      };
      const pill: Record<string, string> = {
        rest: drawn(onRow['--state-fill'] ?? '', right, row),
        hover: drawn(onRow['--state-hover'] ?? '', right, row),
        press: drawn(onRow['--state-press'] ?? '', right, row),
      };
      for (const [place, bg] of Object.entries(pill))
        for (const word of WORDS) {
          const ratio = contrastRatio(a.colours[word], bg);
          if (ratio < 4.5) low.push(`a section's row, ${place} (${bg}): ${word} ${ratio.toFixed(2)}:1`);
        }
      expect(contrastRatio(pill['rest'] ?? '', row), 'a pill off its section’s row').toBeGreaterThanOrEqual(
        1.1,
      );
      expect(contrastRatio(pill['press'] ?? '', row), 'a pressed pill off its row').toBeGreaterThanOrEqual(
        1.1,
      );
      expect(pill['hover'], 'on a row: hover').not.toBe(pill['rest']);
      expect(pill['press'], 'on a row: press').not.toBe(pill['rest']);
      expect(pill['press'], 'on a row: press').not.toBe(pill['hover']);
      // Measure the actual native LIVE hue composited over this zone's actual Depth panel; no alpha relaxation.
      const ring = drawn(look['--state-live-ring'] ?? '', right, zones.right.panel);
      expect(contrastRatio(ring, zones.right.panel), 'LIVE’s ring by itself').toBeGreaterThanOrEqual(1.5);
      expect(contrastRatio(a.colours['live-edge'], zones.right.panel), 'LIVE’s actual frame').toBeGreaterThanOrEqual(3);
      expect(low).toEqual([]);
    });
});
