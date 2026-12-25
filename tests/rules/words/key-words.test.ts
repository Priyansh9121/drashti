import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { approvedAppearance30 } from '../../../src/shared/appearance/colours/approved-appearance';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  type ApprovedColour30,
} from '../../../src/shared/appearance/colours/approved-look';
import { madeAppearance } from '../../../src/shared/appearance/colours/derive';
import { oklchToHex } from '../../../src/shared/appearance/colours/oklch';
import { ownPaints31 } from '../../../src/shared/appearance/colours/own-paints';
import { appearanceProblems } from '../../../src/shared/appearance/colours/rules';
import { oklabMix } from '../../../src/shared/appearance/colours/oklab';
import { contrastRatio, over } from '../../../src/shared/words/contrast';
import { declarationsOf, styleRulesOf } from '../../../src/main/testing/style-rules/window-style-rules';
import { COLOUR_COUNT } from '../../../src/shared/appearance/colours/colour-count.fixture';

/*
 * The words on every key read, 4.5:1 or more, in every approved colour and every state (alpha.31): at rest, pointed at,
 * while the band of light crosses it, pressed, chosen and on. Worked out from the sheets that draw the keys
 * (styles/buttons.css, styles/calm.css, for those of glass styles/glass-material.css) and the colours themselves:
 * the face's own light, its gloss, what washes over it and the band, at every place a letter can be. "Download" had stood at 1.0 to 2.7 under the mouse in 40 of them.
 * The ten tools stand in one pane of glass (operator/tools/tool-pill.css), under the light that goes with the mouse
 * (ui/lists/follow-light.css): their words, and their signs at 3:1, on both.
 */
type Vars = Record<string, string>;
const rulesOf = (name: string) =>
  styleRulesOf(
    name,
    readFileSync(new URL(`../../../src/renderer/src/styles/${name}`, import.meta.url), 'utf8'),
  );
const KEYS = rulesOf('buttons.css');
const CALM = rulesOf('calm.css');
const PILL = rulesOf('../operator/tools/tool-pill.css');
const LIGHT = rulesOf('../ui/lists/follow-light.css');
const GLASS = rulesOf('glass-material.css');
/** The one rule that says `mark` (its selectors ending as `subject` when given): its declarations. */
function said(sheet: typeof KEYS, mark: string, subject?: RegExp): Vars {
  const found = sheet.filter(
    (r) => r.body.includes(mark) && (subject === undefined || r.selectors.some((s) => subject.test(s))),
  );
  expect(found, `${mark} ${String(subject)}`).toHaveLength(1);
  return Object.fromEntries(declarationsOf(found[0]?.body ?? '').map((d) => [d.property, d.value]));
}

/** A comma list split at its own commas. */
function parts(list: string, at = ','): string[] {
  const out = [''];
  let depth = 0;
  for (const ch of list) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === at && depth === 0) out.push('');
    else out.push((out.pop() ?? '') + ch);
  }
  return out.map((p) => p.trim()).filter((p) => p !== '');
}
/** What stands between a function's brackets, where it starts at `at`. */
function inside(text: string, at: number): { args: string; end: number } {
  let depth = 0;
  for (let i = text.indexOf('(', at); i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    if (text[i] === ')' && (depth -= 1) === 0)
      return { args: text.slice(text.indexOf('(', at) + 1, i), end: i + 1 };
  }
  throw new Error(`Not closed: ${text}`);
}
/** A value with its var() and light-dark() gone. */
function plain(value: string, vars: Vars, dark: boolean, deep = 0): string {
  if (deep > 40) throw new Error(`Goes round: ${value}`);
  const at = /\b(?:var|light-dark)\(/u.exec(value);
  if (!at) return value;
  const { args, end } = inside(value, at.index);
  const [first = '', ...rest] = parts(args);
  const known = vars[first];
  const now = at[0].startsWith('light')
    ? dark
      ? rest[0]
      : first
    : known === undefined || !says(known, vars, dark, deep + 1)
      ? rest.join(', ')
      : known;
  if (now === undefined || now === '') throw new Error(`Nothing says ${first}`);
  return plain(value.slice(0, at.index) + now + value.slice(end), vars, dark, deep + 1);
}

/** Whether a value says anything: none does that needs one the colour does not have, and then its var()'s other holds. */
function says(value: string, vars: Vars, dark: boolean, deep: number): boolean {
  if (value === 'initial') return false;
  try {
    plain(value, vars, dark, deep);
    return true;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Nothing says')) return false;
    throw e;
  }
}

interface Paint {
  hex: string;
  a: number;
}
const hexOf = (channels: number[]) =>
  `#${channels
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** OKLab's lightness, from the linear light of its three cones. */
function lightness(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) +
    0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) -
    0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  );
}
/** The grey of an OKLab lightness. */
function grey(l: number): string {
  const y = Math.min(1, Math.max(0, l)) ** 3;
  const c = 255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055);
  return hexOf([c, c, c]);
}
/** A plain colour as the sheets write them. */
function paint(said: string): Paint {
  // A long one is broken over lines, with room inside its brackets.
  const value = said.replace(/\(\s+/gu, '(').replace(/\s+\)/gu, ')');
  if (value === 'transparent') return { hex: '#000000', a: 0 };
  if (/^#[0-9a-f]{6}$/iu.test(value)) return { hex: value.toLowerCase(), a: 1 };
  const { args } = inside(value, 0);
  // Plain light on light: how see-through each is counts too, as "transparent" does.
  if (value.startsWith('color-mix(in srgb')) {
    const [, one = '', two = ''] = parts(args);
    const [[a, sa], [b, sb]] = [one, two].map(
      (p) => /^(.*?)(?:\s+([\d.]+)%)?$/u.exec(p)?.slice(1) ?? ['', undefined],
    ) as [[string, string?], [string, string?]];
    const share = sa !== undefined ? Number(sa) / 100 : sb !== undefined ? 1 - Number(sb) / 100 : 0.5;
    const [x, y] = [paint(a), paint(b)];
    const alpha = x.a * share + y.a * (1 - share);
    const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
    const mixed = [1, 3, 5].map(
      (i) => (at(x.hex, i) * x.a * share + at(y.hex, i) * y.a * (1 - share)) / (alpha || 1),
    );
    return { hex: hexOf(mixed), a: alpha };
  }
  if (value.startsWith('color-mix(in oklab')) {
    const [, one = '', two = ''] = parts(args);
    const [[a, sa], [b, sb]] = [one, two].map(
      (p) => /^(.*?)(?:\s+([\d.]+)%)?$/u.exec(p)?.slice(1) ?? ['', undefined],
    ) as [[string, string?], [string, string?]];
    const share = sa !== undefined ? Number(sa) / 100 : sb !== undefined ? 1 - Number(sb) / 100 : 0.5;
    const [x, y] = [paint(a), paint(b)];
    if (x.a !== 1 || y.a !== 1) throw new Error(`A see-through mix: ${value}`);
    return { hex: oklabMix(x.hex, share, y.hex), a: 1 };
  }
  if (value.startsWith('color-mix(in srgb')) {
    const [, one = '', two = ''] = parts(args);
    const [, of = '', share = ''] = /^(.*) ([\d.]+)%$/u.exec(one) ?? [];
    const [x, y] = [paint(of), paint(two)];
    if (x.a !== 1 || y.a !== 1) throw new Error(`A see-through mix: ${value}`);
    return { hex: over(x.hex, Number(share) / 100, y.hex), a: 1 };
  }
  // A grey away from, or the other way round from, a colour's own lightness.
  const from = /^oklch\(from (.+) calc\((.+)\) 0 0(?: \/ ([\d.]+)%)?\)$/u.exec(value);
  if (from) {
    const [, of = '', how = '', a = '100'] = from;
    const l = lightness(paint(of).hex);
    const sums: Record<string, number> = {
      '(0.6 - l) * 100': (0.6 - l) * 100,
      '1 - l': 1 - l,
      '(1 - l) * 1.25': (1 - l) * 1.25,
    };
    const at = sums[how];
    if (at === undefined) throw new Error(`Not known here: ${how}`);
    return { hex: grey(at), a: Number(a) / 100 };
  }
  const again = /^rgb\(from (.+) r g b \/ ([\d.]+)%\)$/u.exec(value);
  if (again) return { hex: paint(again[1] ?? '').hex, a: Number(again[2]) / 100 };
  const [r = 0, g = 0, b = 0, a = 1] = args
    .split(/[\s,/]+/u)
    .filter(Boolean)
    .map((n) => (n.endsWith('%') ? Number(n.slice(0, -1)) / 100 : Number(n)));
  if ([r, g, b, a].some(Number.isNaN)) throw new Error(`Not a colour: ${value}`);
  return { hex: hexOf([r, g, b]), a };
}

/** The room a letter can be in: not nearer the key's edges than this. A key is about three times as wide as high. */
const ACROSS = Array.from({ length: 9 }, (_, i) => 0.12 + i * 0.095);
const WIDE = 3;
/** A gradient, read once: its paint at a place of the key, 0 to 1 across and down. */
function gradient(value: string, size: string): (x: number, y: number) => Paint {
  const { args } = inside(value, 0);
  const [how = '', ...list] = parts(args);
  const stops = (/deg|at /u.test(how) ? list : [how, ...list]).flatMap((stop) => {
    const [, colour = '', at = ''] = /^(.+?)((?:\s+[\d.]+%?)*)$/u.exec(stop) ?? [];
    const { hex, a } = paint(colour);
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) * a);
    const where = at.trim().split(/\s+/u).filter(Boolean);
    return (where.length === 0 ? [undefined] : where).map((w) => ({ rgb, a, w }));
  });
  const places = stops.map(({ w }, i) => (w === undefined ? (i === 0 ? 0 : 1) : parseFloat(w) / 100));
  const radial = value.startsWith('radial');
  const [rx = 0, ry = 0, cx = 0, cy = 0] = [...how.matchAll(/-?[\d.]+(?=%)/gu)].map(
    (m) => Number(m[0]) / 100,
  );
  const turn = (parseFloat(how) * Math.PI) / 180;
  const w = (WIDE * parseFloat(size)) / 100;
  const length = Math.abs(w * Math.sin(turn)) + Math.abs(Math.cos(turn));
  return (x, y) => {
    const t = radial
      ? Math.hypot((x - cx) / rx, (y - cy) / ry)
      : ((x * WIDE - w / 2) * Math.sin(turn) - (0.5 - y) * Math.cos(turn)) / length + 0.5;
    const next = places.findIndex((p) => p >= t);
    const b = next === -1 ? stops.length - 1 : next;
    const a = next === -1 ? b : Math.max(0, b - 1);
    const [from, to] = [stops[a], stops[b]];
    if (!from || !to) throw new Error(`No stops: ${value}`);
    const run = (places[b] ?? 0) - (places[a] ?? 0);
    const k = run === 0 ? 0 : (t - (places[a] ?? 0)) / run;
    const alpha = from.a * (1 - k) + to.a * k;
    if (alpha === 0) return { hex: '#000000', a: 0 };
    return { hex: hexOf(from.rgb.map((c, i) => (c * (1 - k) + (to.rgb[i] ?? 0) * k) / alpha)), a: alpha };
  };
}
/** The least contrast of a key's words on its face, from `top` to `foot` of it, under `washes`. */
function least(
  key: { words: string; ground: string; image: string; fit?: string; washes?: string[] },
  [top, foot]: readonly [number, number],
  across = ACROSS,
): number {
  const fits = parts(key.fit ?? '100% 100%');
  const layers = parts(key.image)
    .map((layer, i) => (layer === 'none' ? null : gradient(layer, fits[i % fits.length] ?? '100% 100%')))
    .reverse();
  const words = paint(key.words).hex;
  const washes = (key.washes ?? []).map(paint);
  let worst = Infinity;
  for (let y = top; y <= foot + 1e-9; y += 0.05)
    for (const x of across) {
      let under = paint(key.ground).hex;
      for (const layer of layers) {
        const p = layer?.(x, y);
        if (p) under = over(p.hex, p.a, under);
      }
      for (const wash of washes) under = over(wash.hex, wash.a, under);
      worst = Math.min(worst, contrastRatio(words, under));
    }
  return worst;
}

const ROOM = said(KEYS, '--k3-face-a:', /:not\(#k3\)$/u);
const KEY = said(KEYS, '--k3-stand:');
const MAIN = said(KEYS, '--k3-words: var(--console-act)');
const MAIN_DOWN = said(KEYS, '--k3-face: linear-gradient(180deg, rgb(0 0 0 / 26%)');
const CARE = said(KEYS, '--k3-words: var(--color-warning-fg)');
const RED = said(KEYS, '--k3-words: #ffffff');
const RED_ON = said(KEYS, '--k3-face: linear-gradient(180deg, rgb(0 0 0 / 24%)');
const QUIET = said(KEYS, '--k3-words: var(--console-quiet-s2)');
const CHOSEN = said(KEYS, 'inset 0 0 0 2px var(--console-rail-ring)');
const POINTED = said(KEYS, '--k3-wash: var(--k3-tint)');
const DOWN = said(KEYS, '--k3-wash: var(--k3-shade)');
const OFF = said(KEYS, 'opacity:');
const BAR = said(KEYS, '--k3-bar-key:');
const CALM_ROOM = said(CALM, '--calm-lit:');
const EDGE = said(PILL, '--pill-line:');
const GLASS_EDGE = said(GLASS, '--glass-line:');
const PANE = said(PILL, 'var(--console-s2)) 46%');
const TOOL = said(PILL, 'color: var(--console-tx)');
const LIT = said(PILL, 'var(--console-rail-ring) 14%');
/** Where the keys have a tone of their own, so have their signs: these stand on the pane. */
const SIGNS = said(PILL, '--console-ic:');
const GLIDE = said(LIGHT, '--follow31-edge:');
/** Dark keys in a light window: its light is the colour's own glow. */
const GLOW = said(LIGHT, 'var(--console-acb)');
const TRAY = said(KEYS, '--follow31:');
const CALM_POINTED = said(CALM, '--k3-face-a: var(--console-h1)');
const CALM_QUIET = said(CALM, '--k3-face-a: color-mix(in oklab, var(--console-k1) 60%');
const COPPER = said(CALM, '--k3-band: transparent');
const SILVER = said(CALM, '--k3-on:');
/** Of glass: the room, every key and the quiet ones; and keys of another tone than the window's. */
const GLASS_ROOM = said(GLASS, '--glass-pane:');
const GLASS_KEY = said(GLASS, '--glass-foot: var(--k3-foot)');
const GLASS_QUIET = said(GLASS, '--k3-face-a: var(--console-k1)', /\[aria-checked='true'\]\s*\)\s*\)$/u);
const GLASS_DOWN = said(GLASS, '--k3-face-a: var(--console-s3)');
const TONE_ROOM = said(GLASS, '--k3-on: color-mix(', /\[data-key-tone='own'\] \*\)$/u);
const TONE_KEY = said(GLASS, '--color-faint: var(--console-kt)');
const TONE_RING = said(GLASS, '--console-rail-ring:');
/** The words on this colour's keys: its own where they are of another tone than the window's. */
function keyWords(t: ApprovedColour30['t']): string {
  const own = approvedConsoleVars30(t)['--console-kt'] ?? 'initial';
  return own === 'initial' ? t.tx : own;
}
/** What the glass sheet lays over the others for this colour, on any key. */
const glassOf = ({ t }: ApprovedColour30, onKey: boolean): Vars =>
  'mat' in t
    ? {
        ...GLASS_ROOM,
        ...KEY,
        ...GLASS_KEY,
        ...(!onKey || keyWords(t) === t.tx ? {} : { ...TONE_ROOM, ...TONE_KEY, ...TONE_RING }),
      }
    : {};

/** Words in the middle of a key, and under a tool's or a choice's picture. */
const MIDDLE = [0.28, 0.72] as const;
const ANYWHERE = [0.28, 0.88] as const;

/**
 * Everything a key of this colour is drawn from; not `onKey`, what stands on a pane, in the window's own words and ring
 * also where the keys have a tone of their own.
 */
function roomOf({ id, t, dark }: ApprovedColour30, onKey = true): Vars {
  const colours = approvedAppearance30({
    ...(APPROVED_COLOURS_30.find((c) => c.id === id) ?? APPROVED_COLOURS_30[0]),
    t,
    dark,
  } as ApprovedColour30).colours as unknown as Vars;
  return {
    ...approvedConsoleVars30(t),
    '--console-primary-image': t.acbi,
    ...Object.fromEntries(Object.entries(colours).map(([k, v]) => [`--color-${k}`, v])),
    ...ROOM,
    ...CALM_ROOM,
    ...(id === 's76' ? COPPER : {}),
    ...(id === 's80' ? SILVER : {}),
    ...KEY,
    ...glassOf({ id, t, dark } as ApprovedColour30, onKey),
  };
}

/** A key on a bar of glass, at rest and pointed at: white light on it, less of it where the bar is dark. */
function glassPanes(words: string): (readonly [string, Paint, string])[] {
  const dark = lightness(words) > 0.5 ? 1 : 0;
  const white = (most: number, less: number) => ({ hex: '#ffffff', a: most - less * dark });
  // The sheet's own sums.
  const sheet = GLASS.map((rule) => rule.body).join('\n');
  for (const sum of ['0.44 - 0.36', '0.4 - 0.32', '0.7 - 0.54'])
    expect(sheet, sum).toContain(`1 0 0 / calc(${sum} * var(--bar-dark))`);
  const shine = `rgb(255 255 255 / ${String(100 * white(0.4, 0.32).a)}%)`;
  return [
    ['at rest', white(0.44, 0.36), `linear-gradient(180deg, ${shine} 0%, transparent 48%, transparent 100%)`],
    ['pointed at', white(0.7, 0.54), 'none'],
  ];
}
/** The light that goes from key to key in the tray on such a bar. */
function glassLight(words: string): string {
  const dark = lightness(words) > 0.5 ? 1 : 0;
  const light = GLASS.map((rule) => rule.body).find((body) => body.includes('--follow31:')) ?? '';
  const stops = [...light.matchAll(/1 0 0 \/ calc\(([\d.]+) - ([\d.]+) \* var\(--bar-dark\)\)/gu)];
  expect(stops).toHaveLength(2);
  return `linear-gradient(180deg, ${stops
    .map(([, most, less]) => `rgb(255 255 255 / ${String(100 * (Number(most) - Number(less) * dark))}%)`)
    .join(', ')})`;
}

function every(colour: ApprovedColour30): Record<string, number> {
  const { t, dark } = colour;
  const base = roomOf(colour);
  const glass = 'mat' in t;
  const ownTone = keyWords(t) !== t.tx;
  const out: Record<string, number> = {};
  /** One kind of key in each state: `own` says what it is, `pointed` what it takes when pointed at. */
  const kind = (name: string, own: Vars, pointed: Vars, down: Vars, band: readonly [number, number]) => {
    const drawn = (state: string, says: Vars, lit = false) => {
      const vars = { ...base, ...own, ...says };
      const now = (value: string) => plain(value, vars, dark);
      out[`${name}, ${state}`] = least(
        {
          words: now('var(--k3-words)'),
          ground: now('var(--k3-face-b)'),
          image: now(says['background-image'] ?? 'var(--k3-face)'),
          fit: now('var(--k3-fit)'),
          washes: [now('var(--k3-wash)'), ...(lit ? [now('var(--k3-band)')] : [])],
        },
        band,
      );
    };
    drawn('at rest', {});
    drawn('pointed at', { ...pointed, ...POINTED });
    drawn('with the light on it', { ...pointed, ...POINTED }, true);
    drawn('pressed', { ...pointed, ...DOWN, ...down });
    if (name === 'a plain key') {
      drawn('chosen', CHOSEN);
      drawn('chosen, pointed at', { ...pointed, ...POINTED, ...CHOSEN });
      drawn('chosen, pressed', { ...pointed, ...DOWN, ...CHOSEN });
    }
  };
  const hover = CALM_POINTED;
  // Paper keys sink into the panel's own shade.
  const down = glass && !ownTone && !dark ? GLASS_DOWN : {};
  kind('a plain key', {}, hover, down, ANYWHERE);
  kind('the main button', MAIN, {}, MAIN_DOWN, MIDDLE);
  kind('a key that asks for care', CARE, {}, {}, MIDDLE);
  kind('a red key', RED, {}, {}, MIDDLE);
  out['a red key, on'] = least(
    { words: '#ffffff', ground: RED['--k3-face-b'] ?? '', image: RED_ON['--k3-face'] ?? '' },
    MIDDLE,
  );
  {
    const vars = {
      ...base,
      ...QUIET,
      ...CALM_QUIET,
      ...(glass ? GLASS_QUIET : {}),
      ...(ownTone ? TONE_KEY : {}),
    };
    const now = (value: string) => plain(value, vars, dark);
    out['a quiet key, at rest'] = least(
      { words: now('var(--k3-words)'), ground: now('var(--k3-face-b)'), image: now('var(--k3-face)') },
      MIDDLE,
    );
  }
  const pane = roomOf(colour, false);
  const tone = t.kt !== undefined && t.kt !== t.tx;
  // A tool: anywhere in the column's one pane, the light over it when it is pointed at, and the open one's lit glass.
  for (const [what, words] of [
    ['', TOOL['color'] ?? ''],
    ['’s sign', 'var(--console-ic)'],
  ] as const) {
    // In some colours a sign is as its words are.
    const now = (value: string) =>
      plain(
        value,
        { ...pane, ...(tone ? SIGNS : {}), ...GLIDE, ...(tone && !dark ? GLOW : {}) },
        dark,
      ).replace(/^currentcolor$/iu, t.tx);
    const onPane = (washes: string[]) =>
      least({ words: now(words), ground: t.s1, image: now(PANE['background-image'] ?? ''), washes }, [0, 1]);
    // The light where it is thickest, at its top.
    const [, thickest = ''] =
      /linear-gradient\(\s*180deg,\s*color-mix\(in srgb, .+? (\d+)%, transparent\)/u.exec(
        GLIDE['--follow31'] ?? '',
      ) ?? [''];
    const glide = `rgb(from ${now('var(--follow31-wash)')} r g b / ${thickest}%)`;
    out[`a tool${what}, at rest`] = onPane([]);
    out[`a tool${what}, pointed at`] = onPane([glide]);
    out[`a tool${what}, chosen`] = least(
      { words: now(words), ground: t.s2, image: now(LIT['background-image'] ?? '') },
      what === '' ? ANYWHERE : [0.1, 0.6],
    );
  }
  // On the metal bar: over the darkest and the lightest of it.
  // One of glass is seen through: its stops lie over the window's ground.
  const seen = glass ? (t.hdi.match(/rgba\([^)]+\)/giu) ?? []).map(paint) : [];
  const metal = [
    t.hd,
    ...(t.hdi.match(/#[0-9a-f]{6}/giu) ?? []),
    ...seen.map(({ hex, a }) => over(hex, a, t.bg)),
  ];
  const barred = { ...base, ...BAR };
  const now = (value: string) => plain(value, barred, dark);
  const panes = glass
    ? glassPanes(t.hdt)
    : (
        [
          ['at rest', '20%'],
          ['pointed at', '44%'],
        ] as const
      ).map(
        ([state, share]) =>
          [
            state,
            paint(now((BAR['background-color'] ?? '').replace('20%', share))),
            now(BAR['background-image'] ?? ''),
          ] as const,
      );
  const onBar = (fill: Paint, image: string) =>
    Math.min(
      ...metal.map((ground) =>
        least({ words: t.hdt, ground: over(fill.hex, fill.a, ground), image }, MIDDLE),
      ),
    );
  for (const [state, fill, image] of panes) out[`a key on the bar, ${state}`] = onBar(fill, image);
  // In the bar's tray the light goes from key to key; the one whose panel is open is the bar turned about.
  const [tray] = panes;
  if (tray)
    out['a key in the tray, pointed at'] = onBar(
      tray[1],
      `${glass ? glassLight(t.hdt) : now(TRAY['--follow31'] ?? '')}, ${tray[2]}`,
    );
  out['a key in the tray, its panel open'] = contrastRatio(t.hd, t.hdt);
  // Off: its words, thinned, on whatever it lies; one that is chosen keeps its face, thinned as much.
  const thin = Number(OFF['opacity']);
  for (const ground of [t.bg, t.s1, t.s2, t.wbg, t.w1]) {
    const words = over(t.tx, thin, ground);
    out['off'] = Math.min(out['off'] ?? Infinity, contrastRatio(words, ground));
    const chosen = (value: string) => plain(value, { ...base, ...CHOSEN }, dark);
    out['chosen, off'] = Math.min(
      out['chosen, off'] ?? Infinity,
      least(
        {
          words: over(keyWords(t), thin, ground),
          ground: chosen('var(--k3-face-b)'),
          image: chosen(CHOSEN['background-image'] ?? ''),
          washes: [`rgb(from ${ground} r g b / ${String(100 - thin * 100)}%)`],
        },
        ANYWHERE,
      ),
    );
  }
  return out;
}

/** Colours a person might make, dark and light, as the window draws them (own-paints.ts). */
const HUES = Array.from({ length: 12 }, (_, i) => i * 30);
const OWN: ApprovedColour30[] = (['dark', 'light'] as const).flatMap((base) =>
  ['#888888', ...HUES.flatMap((h) => [0.45, 0.65, 0.8].map((l) => oklchToHex({ l, c: 0.13, h })))]
    .map((accent) => madeAppearance(`own-${base}${accent}`, accent, base, accent))
    .filter((made) => appearanceProblems(made).length === 0)
    .map(
      (made) =>
        ({
          ...APPROVED_COLOURS_30[0],
          id: made.id,
          name: made.name,
          dark: base === 'dark',
          t: ownPaints31(made),
        }) as ApprovedColour30,
    ),
);

describe('the words on every key', () => {
  it('read as well in a colour of one’s own', () => {
    expect(OWN.length).toBeGreaterThan(25);
    const short = OWN.flatMap((colour) =>
      Object.entries(every(colour))
        .filter(([where, ratio]) => ratio < (where.includes('’s sign') ? 3 : 4.5))
        .map(([where, ratio]) => `${colour.id} ${where}: ${ratio.toFixed(2)}`),
    );
    expect(short).toEqual([]);
  });

  it('read at 4.5:1 or more in every colour, in every state, under every light', () => {
    expect(APPROVED_COLOURS_30).toHaveLength(COLOUR_COUNT);
    const short = APPROVED_COLOURS_30.flatMap((colour) =>
      Object.entries(every(colour))
        .filter(([where, ratio]) => ratio < (where.includes('’s sign') ? 3 : 4.5))
        .map(([where, ratio]) => `${colour.id} ${where}: ${ratio.toFixed(2)}`),
    );
    expect(short).toEqual([]);
  });

  it('read at 7:1 or more on a chosen key in every light colour, whose fill is its own metal', () => {
    const light = APPROVED_COLOURS_30.filter((colour) => !colour.dark);
    expect(light.length).toBeGreaterThan(20);
    const short = light.flatMap((colour) => {
      const { 'a plain key, chosen': chosen = 0, 'a tool, chosen': tool = 0 } = every(colour);
      return Math.min(chosen, tool) < 7 ? [`${colour.id}: ${chosen.toFixed(2)}, ${tool.toFixed(2)}`] : [];
    });
    expect(short).toEqual([]);
  });

  it('are one colour on a choice card: its second line takes the first one’s, worked out above', () => {
    expect(said(KEYS, '--color-muted:')['--color-muted']).toBe('var(--k3-words)');
  });
});

describe('the ring of what is chosen, and the keyboard’s on a tool', () => {
  it('is 3:1 or more on every ground it crosses, to the edges of the key, in every colour', () => {
    const short = APPROVED_COLOURS_30.flatMap((colour) => {
      const { id, t, dark } = colour;
      const now = (vars: Vars) => (value: string) => plain(value, vars, dark);
      const [pane, key] = [now(roomOf(colour, false)), now({ ...roomOf(colour), ...CHOSEN })];
      const words = pane('var(--console-rail-ring)');
      expect(words, id).toBe(t.ch);
      // Inside a key of another tone than the window's it is as its words are.
      expect(key('var(--console-rail-ring)'), id).toBe(keyWords(t) === t.tx ? t.ch : keyWords(t));
      const [tool, chosenTool, chosenKey] = [PANE, LIT, CHOSEN].map((own) => {
        const on = own === CHOSEN ? key : pane;
        return {
          words: on('var(--console-rail-ring)'),
          ground: on('var(--k3-face-b)'),
          image: on(own['background-image'] ?? ''),
        };
      });
      const on: Record<string, number> = {};
      for (const [what, key] of Object.entries({
        'a tool': tool,
        'a chosen tool': chosenTool,
        'a chosen key': chosenKey,
      }))
        if (key) on[what] = least(key, [0, 1], [0, 0.25, 0.5, 0.75, 1]);
      // Outside it: the page, and the rail's glass with the whole of the colour's own light behind it.
      on['the page'] = Math.min(
        ...[t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg].map((ground) => contrastRatio(t.ch, ground)),
      );
      return Object.entries(on).flatMap(([what, ratio]) =>
        ratio < 3 ? [`${id} on ${what}: ${ratio.toFixed(2)}`] : [],
      );
    });
    expect(short).toEqual([]);
  });
});

describe('the edge of the tools’ pane', () => {
  it('is in sight in every colour on all it can stand on, as the metal line down the tools was', () => {
    const short = APPROVED_COLOURS_30.flatMap((colour) => {
      const { id, t, dark } = colour;
      const base = roomOf(colour);
      const glass = base['--console-mat'] === 'glass' ? GLASS_EDGE : {};
      // Round it, and along its top, where the light lies.
      return ['--pill-line', '--pill-lit'].flatMap((line) => {
        const { hex } = paint(plain(`var(${line})`, { ...base, ...glass, ...EDGE }, dark));
        const least = Math.min(...[t.bg, t.s1, t.wbg, t.w1].map((ground) => contrastRatio(hex, ground)));
        return least < 1.35 ? [`${id} ${line}: ${least.toFixed(2)}`] : [];
      });
    });
    expect(short).toEqual([]);
  });
});

describe('a key in a light window', () => {
  it('has an edge on all four sides, the top one too, on every panel it can stand on', () => {
    // It was white on white, 1.0 to 1.2: the ring ran round three sides and was gone at the top.
    const short = APPROVED_COLOURS_30.filter((colour) => !colour.dark).flatMap((colour) => {
      const { t } = colour;
      const vars = roomOf(colour);
      return ['--k3-ring-top', '--k3-ring'].flatMap((side) => {
        const { hex } = paint(plain(`var(${side})`, vars, false));
        const least = Math.min(...[t.bg, t.s1, t.s2].map((ground) => contrastRatio(hex, ground)));
        return least < 1.35 ? [`${colour.id} ${side}: ${least.toFixed(2)}`] : [];
      });
    });
    expect(short).toEqual([]);
  });
});
