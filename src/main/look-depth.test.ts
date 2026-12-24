import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance, over } from '../shared/contrast';
import type { Appearance } from '../shared/appearance/appearances';
import { BLACK, BUILT_IN, onOwnGround, WHITE } from '../shared/appearance/appearances';
import { APPROVED_APPEARANCES_30 } from '../shared/appearance/approved-appearance30';
import { APPROVED_COLOURS_30, approvedConsoleVars30 } from '../shared/appearance/approved-look30';
import { OWN_SAMPLES } from '../shared/appearance/own-samples.fixture';
import { ownPaints31 } from '../shared/appearance/own-paints31';
import { deriveAppearance } from '../shared/appearance/derive';
import { oklchToHex } from '../shared/appearance/oklch';
import { appearanceProblems, gradientPoints } from '../shared/appearance/rules';
import { appearanceVars } from '../shared/appearance/vars';
import { ZONES, type Zone } from '../shared/appearance/zones';
import { COLOUR_COUNT } from '../shared/appearance/colour-count.fixture';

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

/**
 * The text inside the one outer block, or '' when the file is not that block alone: the brace that closes the block
 * OUTER opens must be the file's last character, so a rule written after it (which forced colours would draw) fails.
 */
function innerOf(sheet: string): string {
  const text = sheet.trim();
  if (!text.startsWith(OUTER)) return '';
  const open = text.indexOf('{');
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth += 1;
    if (text[i] === '}') depth -= 1;
    if (depth === 0) return i === text.length - 1 ? text.slice(open + 1, i) : '';
  }
  return '';
}
const inner = innerOf(css);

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

/** Ignore formatting at function delimiters, preserving quoted strings and separators between tokens. */
const normalizeValue = (value: string): string =>
  value
    .split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gu)
    .map((part, index) =>
      index % 2 === 0 ? part.replace(/\s+/gu, ' ').replace(/\(\s+/gu, '(').replace(/\s+\)/gu, ')') : part,
    )
    .join('')
    .trim();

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
        return [d.slice(0, at).trim(), normalizeValue(d.slice(at + 1))];
      }),
  ),
}));

/** The declarations of the rules whose selector is exactly this. */
const block = (selector: string): Record<string, string> =>
  Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decls)) as Record<
    string,
    string
  >;

/**
 * The same, for a rule that must be there and declare something (alpha.27 N17): block() gives {} for a selector no
 * rule has, so a rule renamed or emptied would leave a check of it nothing to fail on.
 */
function present(selector: string): Record<string, string> {
  expect(
    rules.filter((r) => r.selector === selector),
    `look-depth.css has no rule ${selector}`,
  ).not.toEqual([]);
  const decls = block(selector);
  expect(decls, `look-depth.css's rule ${selector} declares nothing`).not.toEqual({});
  return decls;
}

const BASES = { dark: BLACK, light: WHITE } as const;
type Base = keyof typeof BASES;
const CUSTOM_WITH_SECOND = (['dark', 'light'] as const).map((base) =>
  deriveAppearance({
    id: `own-depth-${base}`,
    name: `Placeholder Depth ${base}`,
    base,
    accent: '#16a3a0',
    second: '#3aa0d8',
  }),
);
// Derive exactly 24 candidates once. Rejected profiles never enter checkAccent's nearest-colour search.
const CUSTOM_CANDIDATES = (['dark', 'light'] as const).flatMap((base) =>
  Array.from({ length: 12 }, (_, index) => {
    const hue = index * 30;
    return deriveAppearance({
      id: `own-depth-sweep-${base}-${hue}`,
      name: `Depth hue ${hue}`,
      base,
      accent: oklchToHex({ l: 0.65, c: 0.1, h: hue }),
    });
  }),
);
// These are the same appearance-rule failures that make checkAccent refuse an accent.
const CUSTOM_SWEEP = CUSTOM_CANDIDATES.filter((custom) => appearanceProblems(custom).length === 0);
const CUSTOM = [...CUSTOM_WITH_SECOND, ...CUSTOM_SWEEP];
// Black, White and a person's own: the 84 built-in looks' place is taken by at least as many samples (alpha.31).
const PALETTES: readonly Appearance[] = [...BUILT_IN, ...CUSTOM, ...OWN_SAMPLES];
const COLUMNS = `${SCOPE} :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])`;
const LIGHT_COLUMNS = `${SCOPE}[data-base='light'] :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])`;
const VIEWPORTS = `${SCOPE} :is([data-depth-column-content], [data-testid='column-middle'] > :is(main, section))`;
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

type CssVariables = Readonly<Record<string, string | undefined>>;

/** Custom properties resolve at their element before inheritance, including the guaranteed-invalid initial value. */
function cssResolver(variables: CssVariables) {
  const cyclic = new Set<string>();
  const visited = new Set<string>();
  const visit = (name: string, path: string[]) => {
    const index = path.indexOf(name);
    if (index !== -1) {
      for (const member of path.slice(index)) cyclic.add(member);
      return;
    }
    if (visited.has(name)) return;
    for (const match of (variables[name] ?? '').matchAll(/var\(\s*(--[\w-]+)/gu))
      visit(match[1] ?? '', [...path, name]);
    visited.add(name);
  };
  for (const name of Object.keys(variables)) visit(name, []);
  const cached = new Map<string, string | undefined>();
  const property = (name: string): string | undefined => {
    if (cached.has(name)) return cached.get(name);
    if (cyclic.has(name)) return undefined;
    const result = resolve(variables[name]);
    cached.set(name, result);
    return result;
  };
  const resolve = (value: string | undefined): string | undefined => {
    if (value === undefined || /^initial$/iu.test(value.trim())) return undefined;
    let out = '';
    let from = 0;
    for (;;) {
      const start = value.indexOf('var(', from);
      if (start === -1) return (out + value.slice(from)).trim();
      out += value.slice(from, start);
      let nesting = 1;
      let comma = -1;
      let end = start + 4;
      for (; end < value.length; end++) {
        const ch = value[end];
        if (ch === '(') nesting += 1;
        else if (ch === ')' && --nesting === 0) break;
        else if (ch === ',' && nesting === 1 && comma === -1) comma = end;
      }
      if (nesting !== 0) throw new Error(`unclosed CSS variable in ${value}`);
      const name = value.slice(start + 4, comma === -1 ? end : comma).trim();
      if (!/^--[\w-]+$/u.test(name)) throw new Error(`invalid CSS variable ${name}`);
      const resolved = property(name) ?? (comma === -1 ? undefined : resolve(value.slice(comma + 1, end)));
      if (resolved === undefined) return undefined;
      out += resolved;
      from = end + 1;
    }
  };
  return { property, resolve };
}

function computedVariables(specified: CssVariables): CssVariables {
  const resolver = cssResolver(specified);
  return Object.fromEntries(Object.keys(specified).map((name) => [name, resolver.property(name)]));
}

/** Only selectors this file actually uses; rank retains specificity before source order. */
function cascade(selectors: Readonly<Record<string, number>>): Record<string, string> {
  return Object.assign(
    {},
    ...rules
      .map((rule, order) => ({ rule, order, rank: selectors[rule.selector] }))
      .filter((match): match is { rule: Rule; order: number; rank: number } => match.rank !== undefined)
      .sort((a, b) => a.rank - b.rank || a.order - b.order)
      .map(({ rule }) => rule.decls),
  ) as Record<string, string>;
}

/** Real published palette variables plus stylesheet declarations; no substitute state paints are supplied. */
function stateContext(a: Appearance, zone?: Zone): CssVariables {
  const root = computedVariables({
    ...block(SCOPE),
    ...block(`${SCOPE}[data-base='${a.base}']`),
    ...appearanceVars(a),
  });
  const common = {
    [`${SCOPE} :is(body, [data-zone])`]: 3,
    [`${SCOPE}[data-base='${a.base}'] :is(body, [data-zone])`]: 4,
  };
  const body = computedVariables({
    ...root,
    ...cascade({ ...common, [`${SCOPE} body`]: 2.01, [`${SCOPE}[data-base='${a.base}'] body`]: 3.01 }),
  });
  if (zone === undefined) return body;
  const colours = { ...a.colours, ...a.zones[zone], ...surfacesOf(a, a.base, zone) };
  return computedVariables({
    ...body,
    ...Object.fromEntries(Object.entries(colours).map(([name, value]) => [`--color-${name}`, value])),
    ...cascade({
      ...common,
      [`${SCOPE} [data-zone]`]: 3,
      [`${SCOPE}[data-base='${a.base}'] [data-zone]`]: 4,
      [`${SCOPE} [data-zone='${zone}']`]: 3,
      [`${SCOPE}[data-base='${a.base}'] [data-zone='${zone}']`]: 4,
    }),
  });
}

interface Paint {
  channels: number[];
  alpha: number;
}
function paintOf(value: string): Paint {
  const text = value.trim();
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/iu.exec(text);
  if (hex)
    return {
      channels: [0, 2, 4].map((at) => parseInt((hex[1] ?? '').slice(at, at + 2), 16)),
      alpha: hex[2] === undefined ? 1 : parseInt(hex[2], 16) / 255,
    };
  if (text === 'transparent') return { channels: [0, 0, 0], alpha: 0 };
  const mix = /^color-mix\(([\s\S]*)\)$/u.exec(text);
  if (!mix) throw new Error(`unsupported CSS paint ${value}`);
  const parts = topLevel(mix[1] ?? '');
  if (parts.length !== 3 || parts[0] !== 'in srgb') throw new Error(`unsupported CSS mix ${value}`);
  const stop = (part: string) => {
    const weighted = /^([\s\S]+)\s+(\d+(?:\.\d+)?)%$/u.exec(part);
    const share = weighted === null ? undefined : Number(weighted[2]) / 100;
    if (share !== undefined && (!Number.isFinite(share) || share < 0 || share > 1))
      throw new Error(`invalid CSS mix share ${part}`);
    return { paint: paintOf(weighted?.[1] ?? part), share };
  };
  const first = stop(parts[1] ?? '');
  const second = stop(parts[2] ?? '');
  const x = first.share ?? (second.share === undefined ? 0.5 : 1 - second.share);
  const y = second.share ?? (first.share === undefined ? 0.5 : 1 - first.share);
  const total = x + y;
  if (total === 0) throw new Error(`zero CSS mix weights ${value}`);
  const alpha = (first.paint.alpha * x + second.paint.alpha * y) / total;
  return {
    channels: [0, 1, 2].map((channel) =>
      alpha === 0
        ? 0
        : ((first.paint.channels[channel] ?? 0) * first.paint.alpha * x +
            (second.paint.channels[channel] ?? 0) * second.paint.alpha * y) /
          (total * alpha),
    ),
    alpha: alpha * Math.min(total, 1),
  };
}

/** A strictly resolved CSS colour composited over its actual opaque surface, in the existing eight-bit hex model. */
function drawn(value: string, variables: CssVariables, under: string): string {
  const resolved = cssResolver(variables).resolve(value);
  if (resolved === undefined) throw new Error(`invalid CSS paint ${value}`);
  const paint = paintOf(resolved);
  if (paint.alpha < 1 && !/^#[0-9a-f]{6}$/iu.test(under))
    throw new Error(`translucent paint ${value} has no opaque backing`);
  const behind = paint.alpha === 1 ? [0, 0, 0] : paintOf(under).channels;
  return `#${paint.channels
    .map((channel, index) =>
      Math.round(channel * paint.alpha + (behind[index] ?? 0) * (1 - paint.alpha))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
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
  it('resolves nested CSS fallbacks and alpha mixes without inventing missing or cyclic paints', () => {
    const variables = {
      '--invalid': 'initial',
      '--alias': 'var(--missing, #123456)',
      '--cycle-a': 'var(--cycle-b, #ff0000)',
      '--cycle-b': 'var(--cycle-a, #0000ff)',
    };
    expect(drawn('var(--invalid, var(--alias))', variables, '#ffffff')).toBe('#123456');
    expect(drawn('var(--cycle-a, #abcdef)', variables, '#ffffff')).toBe('#abcdef');
    expect(drawn('color-mix(in srgb, #ff0000 50%, #0000ff)', {}, '#ffffff')).toBe('#800080');
    expect(drawn('color-mix(in srgb, #ff0000 50%, transparent)', {}, '#000000')).toBe('#800000');
    expect(drawn('#ff000080', {}, '#ffffff')).toBe(over('#ff0000', 128 / 255, '#ffffff'));
    expect(() => drawn('var(--missing)', variables, '#ffffff')).toThrow('invalid CSS paint');
    expect(() => drawn('var(--invalid)', variables, '#ffffff')).toThrow('invalid CSS paint');
    expect(() => drawn('rgb(0, 0, 0)', {}, '#ffffff')).toThrow('unsupported CSS paint');
    expect(() => drawn('color-mix(in srgb, #ff0000 101%, #000000)', {}, '#ffffff')).toThrow(
      'invalid CSS mix share',
    );
  });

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

  it('counts a rule written after the forced-colours block as outside it: forced colours would draw that one', () => {
    const rule = `${SCOPE} a { color: red; }`;
    expect(innerOf(`${OUTER} {\n  ${rule}\n}\n`), 'the block alone').toBe(`\n  ${rule}\n`);
    expect(
      innerOf(`${OUTER} {\n  ${rule}\n}\n${SCOPE} b { border-color: transparent; }\n`),
      'a rule after it',
    ).toBe('');
    expect(
      innerOf(`${OUTER} {\n  ${rule}\n}\n@media print {\n  ${rule}\n}\n`),
      'a second block after it',
    ).toBe('');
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
      '--depth-gap': '0px',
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
      const legacy =
        base === 'dark'
          ? {
              hover: 'color-mix(in srgb, var(--color-fg) 3%, var(--color-panel-3))',
              press: 'color-mix(in srgb, var(--color-panel-3) 60%, var(--color-panel))',
            }
          : {
              fill: 'color-mix(in srgb, var(--color-fg) 10%, var(--color-panel-3))',
              hover: 'color-mix(in srgb, var(--color-fg) 6%, var(--color-panel-2))',
              press: 'color-mix(in srgb, var(--color-fg) 14%, var(--color-panel-2))',
            };
      for (const [state, fallback] of Object.entries(legacy))
        expect(own[`--state-${state}`], `${base}: original ${state} fallback`).toBe(fallback);
      // A panel's light along its top, seen (the mockup's 1 px inset highlight): at least 9 % white on a dark panel,
      // and on a light one all but white.
      const light = look['--elev-light'] ?? '';
      expect(light, `${base}: a panel's light`).toMatch(/^#ffffff([0-9a-f]{2})?$/u);
      const lightAlpha = light.length === 9 ? parseInt(light.slice(7), 16) / 255 : 1;
      expect(lightAlpha, `${base}: a panel's light`).toBeGreaterThanOrEqual(base === 'dark' ? 0.09 : 0.7);
      expect(look, `${base}: no fixed base overrides the palette ground`).not.toHaveProperty(
        '--depth-ground',
      );
      // The tint retains its original LIVE hue and translucent bound. Ring strength is measured below instead.
      const tintFallback = base === 'dark' ? '#d42a311c' : '#d42a3114';
      expect(look['--state-live-tint'], `${base}: original tint fallback`).toBe(tintFallback);
      const tint = cssResolver(stateContext(BASES[base])).resolve('var(--state-live-tint)') ?? '';
      expect(tint.slice(0, 7), `${base}: LIVE tint hue`).toBe(BASES[base].colours.live);
      const alpha = parseInt(tint.slice(7), 16) / 255;
      expect(alpha, `${base}: LIVE tint alpha`).toBeGreaterThan(0);
      expect(alpha, `${base}: LIVE tint alpha`).toBeLessThan(0.3);
      const ring = look['--state-live-ring'] ?? '';
      if (base === 'dark') {
        const mix = /^color-mix\(in srgb, var\(--color-live-edge\) (\d+(?:\.\d+)?)%, transparent\)$/u.exec(
          ring,
        );
        expect(mix, 'dark ring keeps each palette’s actual LIVE-frame hue').not.toBeNull();
        const share = Number(mix?.[1]) / 100;
        expect(share, 'the ring stays translucent').toBeGreaterThan(0);
        expect(share, 'the ring stays translucent').toBeLessThan(1);
      } else expect(ring, 'light ring keeps its existing LIVE paint').toBe('#d42a314b');
    }
    const onDarkRow = present(`${SCOPE}[data-base='dark'] [data-testid='live-rest'] > div > *`);
    for (const [state, fallback] of Object.entries({
      fill: 'color-mix(in srgb, var(--color-fg) 3%, var(--color-panel-3))',
      hover: 'var(--color-panel-3)',
      press: 'var(--color-ink)',
    }))
      expect(onDarkRow[`--state-${state}`], `dark section: original ${state} fallback`).toBe(fallback);
  });

  it('reaches the sections under LIVE by its four rules, each declaring something', () => {
    // The sections are the children of the rest's root, right inside live-rest (live-column.test.ts holds that side).
    // Every rule that reaches them is counted (alpha.27 N17), so one renamed or dropped, as when review M1's wrapper
    // went between, leaves the count short rather than a read of it empty.
    const SECTIONS = "[data-testid='live-rest'] > div > *";
    const reaching = rules.filter((r) => r.selector.includes(SECTIONS));
    expect(reaching.map((r) => r.selector)).toEqual([
      `${SCOPE} ${SECTIONS}`,
      `${SCOPE} ${SECTIONS} > header [aria-expanded='true']`,
      `${SCOPE}[data-base='dark'] ${SECTIONS}`,
      `${SCOPE}[data-base='dark'] ${SECTIONS} [data-variant='ghost']:not([data-show-control], :disabled):hover:not(:active)`,
    ]);
    for (const rule of reaching) expect(rule.decls, `${rule.selector} declares nothing`).not.toEqual({});
  });

  it('draws full-bleed square columns: no ring, no inset, no edge of their own (alpha.28 UI, Direction A)', () => {
    // The release lead's review, S1: a rounded overflow clip over a column's scrolling parts may cost a layer drawn
    // afresh at every frame, so every viewport stays square. Since alpha.28's UI (ui29 R3) the columns are not panels
    // at all: no ::before ring, no inset and no edge line; the divider's 1 px line is the one line between them.
    const columns = rules.filter(
      (r) => r.selector.includes("[data-testid='column-middle']") && !r.selector.endsWith('::before'),
    );
    for (const r of columns) {
      const rounded = r.decls['border-radius'];
      if (rounded !== undefined) expect(rounded, r.selector).toBe('0');
      if (r.decls['overflow'] !== undefined) expect(r.decls['overflow'], r.selector).toBe('clip');
    }
    expect(block(`${COLUMNS}::after`)).toEqual({});
    expect(block(`${COLUMNS}::before`)).toEqual({ content: 'none' });
    expect(block(COLUMNS)['box-shadow']).toBe('none');
    expect(block(VIEWPORTS)).toMatchObject({ margin: 'var(--depth-gap)', overflow: 'clip' });
    expect(block(VIEWPORTS)['border-radius'] ?? '0').toBe('0');
    expect(block(LIGHT_COLUMNS)['box-shadow']).toBeUndefined();
    expect(rules.some((rule) => rule.selector.includes('[data-appearance'))).toBe(false);
  });

  it('keeps the live picture at the width and place it had before Depth: it reaches the gaps’ room back', () => {
    // a24-lookgap: the columns' 4 px gaps (border-inline) made the live picture 8 px narrower and 4 px over, and the
    // graphics chip drew a wide deck's first Cover a new way mid-show (CI's Mac, deck-cover-pipelines.spec.ts:144).
    // The square inner viewport's 4 px replaces that border gap (the lead's ruling on CI run 46805865714, where both
    // together left every column's content 8 px narrower than the layout's least widths allow): no column border, so
    // the inset is the only room Depth takes from the content, and the picture reaches exactly that inset back.
    const gap = block(
      `${SCOPE} :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])`,
    )['border-inline'];
    expect(gap).toBe('0 solid transparent');
    expect(block(VIEWPORTS)).toMatchObject({ margin: 'var(--depth-gap)' });
    expect(block(`${SCOPE} [data-testid='column-right'] [data-testid='live-preview']`)['margin-inline']).toBe(
      'calc(-1 * var(--room-live-outset, var(--depth-gap)))',
    );
    // Back, Next and the next picture's row and Up next's line with it (Oops's line until alpha.28 UI P5), so they line up with the picture's edges as in a
    // flat look (lead 2's lookcheck of a24-lookgap: they were 4 px inside them; look-depth.spec measures it): by their
    // own padding (px-3) less the inner viewport's inset, never a margin beyond the column.
    expect(
      block(
        `${SCOPE} [data-testid='column-right'] :is(:has(> [data-testid='show-back']), :has(> [data-testid='next-up']))`,
      )['padding-inline'],
    ).toBe('var(--room-panel, calc(var(--spacing) * 3 - var(--depth-gap)))');
    // And every other line of the LIVE block (alpha.27, ui-live11's audit: each 4 px inside the picture's edges): the
    // LIVE word's line reaches out as the picture does; the levels, the caption, what plays, LIVE's own lines, Resume,
    // the markers, the video input and Record by their own padding less the inset.
    expect(block(`${SCOPE} [data-testid='column-right'] :has(> #live-preview-title)`)['margin-inline']).toBe(
      'calc(-1 * var(--room-live-outset, var(--depth-gap)))',
    );
    const lines = rules.find(
      (rule) =>
        rule.selector.startsWith(`${SCOPE} [data-testid='column-right'] [data-testid='live-still'] :is(`) &&
        rule.selector.includes("[data-testid='sound-levels']"),
    );
    expect(lines?.decls['padding-inline']).toBe(
      'var(--room-panel, calc(var(--spacing) * 3 - var(--depth-gap)))',
    );
    for (const part of [
      "[data-testid='sound-levels']",
      // Simple Mode's words line (next-caption, its words alone, inside it since alpha.28 UI P5).
      "[data-testid='next-line']",
      "[data-testid='live-lines']",
      "[data-testid='resume-offer']",
      "[data-testid='marker-jumps']",
      '[data-live-under]',
      ":has(> [data-testid='time-bars'])",
      ":has(> [data-testid='time-bar-room'])",
      ":has(> [data-testid='input-on-audience'])",
      "[data-testid='start-recording']",
    ])
      expect(lines?.selector, part).toContain(part);
  });

  it('keeps the bar’s first button a focus ring’s 4 px in from the window’s edge, and its last the usual 12 px', () => {
    // alpha.27, ui-live11's audit: at the bar's own px-1.5 its ends sat 2 px inside the panels above (each at the
    // inner viewport's --depth-gap). The start is that gap, which is also the least a focus ring needs (a 2 px outline
    // 2 px out). The end is the normal 12 px every other look has since alpha.28 (P7's pr-3), so Black-out never meets
    // the window's corner (the owner's "Yes, 12 px", 11 Dec 2026): a27-bar-centre.spec measures both ends against the
    // panels.
    expect(
      present(`${SCOPE} :is([data-testid='layer-bar'], [data-testid='simple-buttons'])`)['padding-inline'],
    ).toBe('4px 12px');
    expect(rules.find((rule) => rule.decls['--depth-gap'] !== undefined)?.decls['--depth-gap']).toBe('0px');
  });

  it('covers Black, White and derived dark/light custom palettes, without fixed header or bar repainting', () => {
    expect(PALETTES.length).toBeGreaterThanOrEqual(84);
    expect(CUSTOM_WITH_SECOND.map((a) => a.base)).toEqual(['dark', 'light']);
    expect(CUSTOM_CANDIDATES).toHaveLength(24);
    for (const base of ['dark', 'light'] as const)
      expect(
        CUSTOM_SWEEP.filter((custom) => custom.base === base).length,
        `accepted sweep profiles: ${base}`,
      ).toBeGreaterThanOrEqual(4);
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
    it(`${a.name} (${a.base}): native palette, words at 4.5:1, frames at 3:1 and ring at 1.5:1${onOwnGround(a) ? ' on every state' : ''}`, () => {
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
      expect(
        onGround.map(([word, colour]) => `${word} ${contrastRatio(colour, ground).toFixed(2)}:1`),
      ).toEqual([]);
      // Header words/edges stay on their own native gradient, not on a substituted fixed ground.
      for (const paint of gradientPoints(a.decoration.header, a.decoration['header-2'], 101))
        for (const [token, least] of [
          ['on-header', 4.5],
          ['on-header-muted', 4.5],
          ['header-field', 3],
          ['header-ring', 3],
        ] as const)
          expect(
            contrastRatio(a.decoration[token], paint),
            `${token} on header ${paint}`,
          ).toBeGreaterThanOrEqual(least);
      expect(zones.left.panel).toBe(a.zones.left['panel-2']);
      expect(zones.right.panel).toBe(a.zones.right['panel-2']);
      expect(zones.middle.ink).toBe(a.zones.middle.panel);
      expect(zones.bar.panel).toBe(a.zones.bar.panel);
      for (const word of ['fg', 'muted', 'faint', 'accent'] as const)
        expect(contrastRatio(a.colours[word], zones.bar.panel), `bar ${word}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(a.zones.bar.field, zones.bar.panel), 'bar control edge').toBeGreaterThanOrEqual(3);
      for (const zone of ['left', 'middle', 'right'] as const) {
        for (const surface of SURFACES)
          expect(
            contrastRatio(a.zones[zone].field, zones[zone][surface]),
            `${zone} ${surface}: control edge`,
          ).toBeGreaterThanOrEqual(3);
        if (onOwnGround(a) && a.base === 'light') {
          // White: one exact ground: a light cream since alpha.28 (12 Dec, the owner: “this is tooo white”; his cream #e8e0cc
          // and the rose-ivory #fdf9f9 before it, pure #FFFFFF before them).
          expect(ground).toBe('#f3eee3');
          expect(luminance(ground)).toBe(luminance('#f3eee3'));
          for (const surface of SURFACES)
            expect(zones[zone][surface], `${zone} ${surface}: White's one ground`).toBe('#f3eee3');
          expect(
            contrastRatio(a.zones[zone].line, zones[zone].panel),
            `${zone}: White's crisp column edge`,
          ).toBeGreaterThanOrEqual(3);
        } else
          expect(
            contrastRatio(zones[zone].panel, ground),
            `${zone} stands off its native ground`,
          ).toBeGreaterThan(1.04);
      }

      const right = stateContext(a, 'right');
      // Measure the actual native LIVE hue composited over this zone's actual Depth panel; no alpha relaxation.
      const ring = drawn('var(--state-live-ring)', right, zones.right.panel);
      expect(contrastRatio(ring, zones.right.panel), 'LIVE’s ring by itself').toBeGreaterThanOrEqual(1.5);
      expect(
        contrastRatio(a.colours['live-edge'], zones.right.panel),
        'LIVE’s actual frame',
      ).toBeGreaterThanOrEqual(3);
      // The look's own state paints lie on these surfaces in Black and White alone: a colour of one's own is drawn with
      // the Console's (own-paints31.ts), measured as drawn in the next case and in own-paints31.test.ts.
      if (!onOwnGround(a)) return;

      const low: string[] = [];
      for (const scope of [undefined, 'bar'] as const) {
        const variables = stateContext(a, scope);
        const panel = scope === undefined ? a.colours.panel : zones.bar.panel;
        const places = {
          rest: drawn('var(--state-fill)', variables, panel),
          hover: drawn('var(--state-hover)', variables, panel),
          press: drawn('var(--state-press)', variables, panel),
          row: drawn('var(--state-row)', variables, panel),
          live: drawn('var(--state-live-tint)', variables, drawn('var(--state-live-base)', variables, '')),
        };
        for (const [place, bg] of Object.entries(places)) {
          const field = scope === undefined ? a.colours.field : a.zones.bar.field;
          expect(
            contrastRatio(field, bg),
            `${scope ?? 'window'} ${place}: actual control edge`,
          ).toBeGreaterThanOrEqual(3);
          for (const word of WORDS) {
            const ratio = contrastRatio(a.colours[word], bg);
            if (ratio < 4.5) low.push(`${scope ?? 'window'} ${place} (${bg}): ${word} ${ratio.toFixed(2)}:1`);
          }
        }
      }
      for (const zone of ['left', 'middle', 'right'] as const) {
        const variables = stateContext(a, zone);
        const places: Record<string, string> = {
          rest: drawn('var(--state-fill)', variables, zones[zone].panel),
          hover: drawn('var(--state-hover)', variables, zones[zone].panel),
          press: drawn('var(--state-press)', variables, zones[zone].panel),
          row: drawn('var(--state-row)', variables, zones[zone].panel),
          // The live row: its tint over its own surface (--state-live-base, in place of SlideRow.tsx's bg-panel-3).
          live: drawn('var(--state-live-tint)', variables, drawn('var(--state-live-base)', variables, '')),
        };
        if (onOwnGround(a)) {
          const colours = { ...a.colours, ...a.zones[zone], ...zones[zone] };
          expect(places, `${a.name}: ${zone} keeps every original fallback paint`).toEqual({
            rest: base === 'dark' ? colours['panel-3'] : over(colours.fg, 0.1, colours['panel-3']),
            hover:
              base === 'dark'
                ? over(colours.fg, 0.03, colours['panel-3'])
                : over(colours.fg, 0.06, colours['panel-2']),
            press:
              base === 'dark'
                ? over(colours['panel-3'], 0.6, colours.panel)
                : over(colours.fg, 0.14, colours['panel-2']),
            row: over(colours.fg, 0.03, colours.panel),
            live: over(
              colours.live,
              base === 'dark' ? 28 / 255 : 20 / 255,
              base === 'dark' ? colours['panel-3'] : colours['panel-2'],
            ),
          });
        }
        for (const [place, bg] of Object.entries(places)) {
          expect(
            contrastRatio(a.zones[zone].field, bg),
            `${zone} ${place}: actual control edge`,
          ).toBeGreaterThanOrEqual(3);
          for (const word of WORDS) {
            const ratio = contrastRatio(a.colours[word], bg);
            if (ratio < 4.5) low.push(`${zone} ${place} (${bg}): ${word} ${ratio.toFixed(2)}:1`);
          }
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
      const row = drawn('var(--state-row)', right, zones.right.panel);
      // Weighed only if they are there: cascade() leaves out a selector no rule has (N17). Light has no row rule.
      present(`${SCOPE} [data-testid='live-rest'] > div > *`);
      if (base === 'dark') present(`${SCOPE}[data-base='dark'] [data-testid='live-rest'] > div > *`);
      const onRow = computedVariables({
        ...right,
        ...cascade({
          [`${SCOPE} [data-testid='live-rest'] > div > *`]: 3,
          [`${SCOPE}[data-base='${base}'] [data-testid='live-rest'] > div > *`]: 4,
        }),
      });
      const pill: Record<string, string> = {
        rest: drawn('var(--state-fill)', onRow, row),
        hover: drawn('var(--state-hover)', onRow, row),
        press: drawn('var(--state-press)', onRow, row),
      };
      if (onOwnGround(a) && a.base === 'dark') {
        const colours = { ...a.colours, ...a.zones.right, ...zones.right };
        expect(pill, 'Black’s section pills keep their original fallback paints').toEqual({
          rest: over(colours.fg, 0.03, colours['panel-3']),
          hover: colours['panel-3'],
          press: colours.ink,
        });
      } else if (onOwnGround(a)) {
        const colours = { ...a.colours, ...a.zones.right, ...zones.right };
        expect(pill, 'White’s section pills keep their original fallback paints').toEqual({
          rest: over(colours.fg, 0.1, colours['panel-3']),
          hover: over(colours.fg, 0.06, colours['panel-2']),
          press: over(colours.fg, 0.14, colours['panel-2']),
        });
      }
      for (const [place, bg] of Object.entries(pill)) {
        expect(
          contrastRatio(a.zones.right.field, bg),
          `a section's row, ${place}: actual control edge`,
        ).toBeGreaterThanOrEqual(3);
        for (const word of WORDS) {
          const ratio = contrastRatio(a.colours[word], bg);
          if (ratio < 4.5) low.push(`a section's row, ${place} (${bg}): ${word} ${ratio.toFixed(2)}:1`);
        }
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
      expect(low).toEqual([]);
    });

  /*
   * As the window draws them (alpha.31), with the paints Main sends (appearance-service.ts now()): outside the columns, in
   * dialogs and menus, the state paints are this file's own over the Console's surfaces, and the live row is its tint on the
   * column's own (console-look30.css). Every colour and every sample of one's own, by the words' same limit.
   */
  it('as drawn, words at 4.5:1 on every state outside the columns and on the live row: every colour and one’s own', () => {
    const console30 = readFileSync(join(FILE, '..', 'console-look30.css'), 'utf8')
      .replaceAll(/\/\*[\s\S]*?\*\//gu, '')
      .replaceAll(/\s+/gu, ' ');
    expect(console30).toContain(
      '[data-appearance] body { --color-muted: var(--console-quiet-bg); --color-faint: var(--console-quiet-bg); }',
    );
    for (const [step, paint] of [
      ['ink', 'bg'],
      ['panel', 's1'],
      ['panel-2', 's2'],
      ['panel-3', 's3'],
    ])
      expect(console30, `the middle's ${String(step)}`).toContain(
        `--color-${String(step)}: var(--console-${String(paint)});`,
      );
    // Its danger, accent and live words are the full words' colour.
    expect(console30).toContain(
      ':is(.text-live, .text-accent, .text-danger, .text-next) { color: var(--color-fg); }',
    );

    const low: string[] = [];
    let measured = 0;
    for (const a of [...APPROVED_APPEARANCES_30, ...OWN_SAMPLES]) {
      const paints = APPROVED_COLOURS_30.find((entry) => entry.id === a.id)?.t ?? ownPaints31(a);
      const sent = { ...appearanceVars(a), ...approvedConsoleVars30(paints) } as CssVariables;
      const quiet = sent['--console-quiet-bg'];
      const scope = (surfaces: Readonly<Record<string, string | undefined>>) =>
        computedVariables({
          ...block(SCOPE),
          ...block(`${SCOPE}[data-base='${a.base}']`),
          ...sent,
          '--color-muted': quiet,
          '--color-faint': quiet,
          ...surfaces,
          ...cascade({
            [`${SCOPE} :is(body, [data-zone])`]: 3,
            [`${SCOPE}[data-base='${a.base}'] :is(body, [data-zone])`]: 4,
          }),
        });
      const body = scope({});
      const panel = body['--color-panel'] ?? '';
      const middle = scope({
        '--color-ink': sent['--console-bg'],
        '--color-panel': sent['--console-s1'],
        '--color-panel-2': sent['--console-s2'],
        '--color-panel-3': sent['--console-s3'],
      });
      const places = {
        rest: drawn('var(--state-fill)', body, panel),
        hover: drawn('var(--state-hover)', body, panel),
        press: drawn('var(--state-press)', body, panel),
        row: drawn('var(--state-row)', body, panel),
        live: drawn('var(--state-live-tint)', middle, drawn('var(--state-live-base)', middle, '')),
      };
      for (const [place, ground] of Object.entries(places))
        for (const word of ['fg', 'muted', 'faint', 'warning-fg', 'success-fg', 'danger-fg'] as const) {
          measured++;
          const ratio = contrastRatio(body[`--color-${word}`] ?? '', ground);
          if (ratio < 4.5) low.push(`${a.name}, ${place} (${ground}): ${word} ${ratio.toFixed(2)}:1`);
        }
      expect(places.hover, `${a.name}: hover`).not.toBe(places.rest);
      expect(places.press, `${a.name}: press`).not.toBe(places.rest);
      expect(places.press, `${a.name}: press`).not.toBe(places.hover);
    }
    expect(measured).toBe((COLOUR_COUNT + OWN_SAMPLES.length) * 5 * 6);
    expect(low).toEqual([]);
  });

  /*
   * The two column splitters (the a11y review's A11Y-01, carried into Depth): Depth paints their line itself, over
   * ui/Splitter.tsx's. The line is the splitter's only mark: 1 px (3 px with the keyboard on it) in the middle of its
   * 20 px gap (ui/splitter-targets.css), so the ground lies on both sides of it, with the columns' panels at the gap's
   * edges. WCAG 1.4.11: at rest, pointed at, and with the keyboard on it or pressed, the line as drawn stands 3:1 off
   * the ground and off the columns on each side, in every built-in and derived palette.
   */
  it('the column splitters: the line stands 3:1 off the ground and the columns, at rest, pointed at and focused', () => {
    const splitter = `${SCOPE} :is([data-zone='left'], [data-zone='middle']) + [role='separator']`;
    const paints = {
      rest: block(`${splitter} > span`)['background-color'],
      hover: block(`${splitter}:hover > span`)['background-color'],
      'focus or press': block(`${splitter}:is(:focus-visible, :active) > span`)['background-color'],
    };
    for (const [state, paint] of Object.entries(paints))
      expect(paint, `${state}: Depth paints the line`).toBeDefined();
    const low: string[] = [];
    for (const a of PALETTES) {
      const ground = groundOf(a);
      const variables = stateContext(a);
      const beside = {
        ground,
        'the left column': surfacesOf(a, a.base, 'left').panel,
        'the middle': surfacesOf(a, a.base, 'middle').ink,
        'the right column': surfacesOf(a, a.base, 'right').panel,
      };
      for (const [state, paint] of Object.entries(paints)) {
        const line = drawn(paint ?? '', variables, ground);
        for (const [place, surface] of Object.entries(beside)) {
          const ratio = contrastRatio(line, surface);
          if (ratio < 3)
            low.push(`${a.name} (${a.base}) ${state}: ${line} on ${place} ${surface}, ${ratio.toFixed(2)}:1`);
        }
      }
    }
    expect(low).toEqual([]);
  });
});
