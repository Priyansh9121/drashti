import { contrastRatio, over } from '../../words/contrast';
import type { ApprovedColour30 } from './approved-look';
import type { Appearance } from './appearances';
import { deepHue31, neverWantedHue31, ownFamily31 } from './derive';
import { hexToOklch, oklchToHex } from './oklch';

type Paints = ApprovedColour30['t'];

/** LIVE's red, as a hue: nothing else in a colour is red, so another job's hue stops this far from it. */
const LIVE_HUE = 27;
const AWAY = 32;
/** `warm`: on orange's side, never on pink's, unless the hue is well inside pink itself: the main colour's own paints. */
function offRed(hue: number, warm = false): number {
  const h = ((hue % 360) + 360) % 360;
  const from = ((h - LIVE_HUE + 540) % 360) - 180;
  if (Math.abs(from) >= AWAY) return h;
  const pink = warm ? neverWantedHue31(h, -15) : from < 0;
  return (LIVE_HUE + (pink ? -AWAY : AWAY) + 360) % 360;
}

/** The lightness nearest to `from`, towards `to`, whose paint holds `least` against every one of `against`. */
function holding(
  paint: (l: number) => string,
  from: number,
  to: 0 | 1,
  against: readonly string[],
  least: number,
): string {
  for (let step = 0; step < 100; step++) {
    const hex = paint(from + ((to - from) * step) / 100);
    if (against.every((other) => contrastRatio(hex, other) >= least)) return hex;
  }
  return paint(to);
}

/**
 * ON AIR, and what worked, on the page: in the colour's main paint, on its panel and in its words, as the 55 say them
 * (approved-appearance.ts). The rules (rules.ts) still measure the states' own violet and green, so what is allowed,
 * and every colour worked out beside them, stays as it was.
 */
export const ownSigns31 = ({ ac, s1, tx }: Paints): Readonly<Record<string, string>> => ({
  '--color-onair': ac,
  '--color-success': ac,
  '--color-success-bg': s1,
  '--color-success-fg': tx,
});

const seeThrough = (hex: string, alpha: number): string =>
  `rgba(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(',')},${String(alpha)})`;
/** Enamel lit from above: light, itself, a shade under its middle, itself again, and its foot. */
const enamel = (light: string, face: string, shade: string, foot: string): string =>
  `linear-gradient(180deg,${light} 0%,${face} 22%,${shade} 50%,${face} 78%,${foot} 100%)`;

/**
 * Every paint of a colour a person made (alpha.31; the owner, 23 Dec 2026: "bring the button and shiny and other required
 * animations in all appearances"), as the 55 have theirs in approved-colours30.json, worked out from what derive.ts makes
 * of its main colour. Each job has a hue of its own: the main colour's for the next thing to do, what is pointed at and
 * the metal; the second colour's for the keys and the switches; the one as far on the main colour's other side for the
 * levels. Red stays LIVE's alone, and every paint goes as far from its words as they need.
 */
export function ownPaints31({ base, colours: c, decoration: d }: Appearance): Paints {
  const dark = base === 'dark';
  const towards = dark ? 1 : 0;
  const own = hexToOklch(c.primary);
  // A yellow's paints are in gold.
  const main = { ...own, h: own.h > 88 && own.h < 115 ? 80 : own.h };
  const second = hexToOklch(d.second);
  const grounds = [c.ink, c.panel, c['panel-2'], c['panel-3']];
  const blue = (x: typeof main) => x.c >= 0.02 && x.h > 230 && x.h < 290;
  // A grey main colour keeps grey metal; its second colour still tells the keys and the switches from it.
  const inHue = (hue: number, most: number) => (l: number) =>
    oklchToHex({ l, c: Math.min(main.c, most), h: offRed(l < 0.6 ? deepHue31(hue) : hue, true) });
  const inSecond = (most: number) => (l: number) =>
    oklchToHex({ l, c: Math.min(second.c, most), h: offRed(second.h) });
  const mu = holding(inHue(main.h, 0.015), dark ? 0.72 : 0.46, towards, [c.ink, c.panel, c['panel-2']], 7.05);

  // 1. The keys and what is pointed at: enamel deep enough for the full words, or white with a breath of the colour.
  const deep = (paint: (l: number) => string, from: number, least: number, quiet: number) => {
    for (let l = from; ; l -= 0.01) {
      const faces = [l, l - 0.06, l - 0.12].map((at) => paint(Math.max(0, at))) as [string, string, string];
      const reads = faces.every(
        (face) => contrastRatio(c.fg, face) >= least && contrastRatio(mu, face) >= quiet,
      );
      if (reads || l <= 0.12) return faces;
    }
  };
  // A gold as deep as a key is a bronze: copper brown instead, as the approved dark keys are.
  const copper = (l: number) => oklchToHex({ l, c: Math.min(second.c, 0.08), h: 52 });
  const [k1, k2, k3] = dark
    ? deep(second.h > 62 && second.h < 115 ? copper : inSecond(0.11), 0.4, 7, 4.5)
    : (['#ffffff', inSecond(0.008)(0.982), inSecond(0.022)(0.93)] as const);
  const [h1, h2, h3] = dark
    ? // Room for the light that crosses it (styles/calm.css): 4.5 under that too. Duller than a deep main button.
      deep(inHue(main.h, main.l < 0.5 ? Math.min(0.07, main.c / 2) : 0.12), 0.5, 6.2, 1)
    : ([inHue(main.h, 0.025)(0.965), inHue(main.h, 0.065)(0.885), inHue(main.h, 0.09)(0.8)] as const);

  // 2. A switch that is on, and the Pro / Simple knob: light with dark words, or dark with white ones.
  const knobWords = dark ? inSecond(0.02)(0.17) : '#ffffff';
  // Beside a blue about as dark as itself, a blue one takes a darker step, or Next would look switched on.
  const alike = !dark && blue(main) && blue(second) && Math.abs(main.l - 0.47) < 0.11;
  const tg = holding(
    inSecond(0.16),
    dark ? 0.78 : alike ? 0.3 : 0.54,
    towards,
    [knobWords, c['panel-3']],
    4.6,
  );
  const track = hexToOklch(tg).l;
  const tgi = enamel(
    dark ? inSecond(0.05)(Math.min(1, track + 0.13)) : tg,
    tg,
    inSecond(0.16)(track - (dark ? 0.06 : 0.04)),
    inSecond(0.16)(track - (dark ? 0.12 : 0.1)),
  );

  // 3. The metal: its shaded side, its ring, its gloss. What is chosen has its edge in it, 3:1 on every ground.
  const metal = inHue(main.h, 0.12);
  const side = holding(metal, dark ? 0.52 : 0.46, towards, [c.ink], dark ? 1.5 : 4.5);
  const ring = metal(dark ? 0.77 : 0.66);
  const gloss = inHue(main.h, 0.045)(0.94);
  const ch = holding(metal, dark ? 0.77 : 0.52, towards, grounds, 3.05);

  // 4. The levels, on the main colour's other side; in the second colour's hue where that side is one never wanted; and
  // in copper beside two blues, as a blue on light has them.
  const across = main.h - (((second.h - main.h + 540) % 360) - 180);
  const other =
    !dark && blue(main) && blue(second)
      ? LIVE_HUE + AWAY
      : neverWantedHue31(across, 6) && !ownFamily31(c.primary)
        ? second.h
        : across;
  const sl = holding(inHue(other, 0.1), dark ? 0.84 : 0.5, towards, grounds, 3.05);

  // 5. The bar: its own deep shade in long, soft reflections, none so light that its words are hard to read.
  const words = d['on-header'];
  const lit = (most: number): string => {
    for (let share = most; share > 0; share -= 0.01) {
      const paint = over('#ffffff', share, d.header);
      if (contrastRatio(words, paint) >= 4.6) return paint;
    }
    return d.header;
  };
  const [soft, bright] = [lit(0.06), lit(0.11)];
  const live = dark ? '#ff453a' : '#d91e2a';
  const darkWords = contrastRatio(c['on-primary'], '#000000') < 4.5;
  const foot = oklchToHex({ ...main, l: Math.max(0, main.l - 0.2) });
  return {
    bg: c.ink,
    s1: c.panel,
    s2: c['panel-2'],
    s3: c['panel-3'],
    tx: c.fg,
    mu,
    ln: dark ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.1)',
    ac: c.accent,
    acs: seeThrough(c.accent, dark ? 0.2 : 0.14),
    acg: seeThrough(c.accent, dark ? 0.32 : 0.26),
    acb: c.primary,
    acbi: enamel(c['primary-hi'], c.primary, c['primary-lo'], c['primary-lo']),
    act: c['on-primary'],
    ach: c['primary-hi'],
    acp: c['primary-lo'],
    fr: c.accent,
    live,
    lvs: seeThrough(live, 0.18),
    nx: c.accent,
    nxt: c.accent,
    hdc: over(words, 0.25, d.header),
    ned: 'transparent',
    sl,
    hd: d.header,
    hdt: words,
    hdd: words,
    hdi: `linear-gradient(180deg,rgba(255,255,255,0.3) 0%,rgba(255,255,255,0) 10%,rgba(0,0,0,0) 88%,rgba(0,0,0,0.2) 100%),linear-gradient(105deg,${d.header} 0%,${bright} 14%,${soft} 30%,${bright} 48%,${soft} 64%,${bright} 82%,${d.header} 100%)`,
    tl: words,
    tli: 'none',
    tlt: d.header,
    lvp: '#d91e2a',
    lvpt: '#ffffff',
    shn: '0.09',
    ks: '100% 100%',
    kf: foot,
    kg: darkWords ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.11)',
    ems: `${side} 0%,${ring} 10%,${gloss} 22%,${ring} 36%,${side} 52%,${ring} 66%,${gloss} 80%,${ring} 90%,${side} 100%`,
    eds: `${ch} 0%,${ch} 28%,${dark ? gloss : ring} 46%,${ch} 64%,${ch} 100%`,
    ic: c.accent,
    p1: 'transparent',
    p2: 'transparent',
    p3: 'transparent',
    p4: 'transparent',
    p5: 'transparent',
    pa: '100%',
    w1: c.panel,
    wbg: c.ink,
    run: 'transparent,transparent',
    wms: 'var(--console-hdt),var(--console-hdt)',
    k1,
    k2,
    k3,
    h1,
    h2,
    h3,
    tg,
    tgi,
    tgt: knobWords,
    tgf: inSecond(0.12)(dark ? 0.4 : 0.32),
    ch,
  };
}
