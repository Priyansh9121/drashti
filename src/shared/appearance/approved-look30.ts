import { contrastRatio, luminance, over } from '../contrast';
import approved from './approved-colours30.json';
import { hexToOklch, oklchToHex } from './oklch';
import { oklabMix } from './oklab';

/**
 * The colours: the eleven of glass that keep still ("Day and night", the owner, 25 Dec 2026), then the shiny ones and the
 * two simple ones (23 Dec). A new computer opens in the first dark one, or the first light one. alpha.30's 51 are gone
 * from the list; each says which of these it opens as.
 */
export const APPROVED_COLOURS_30 = approved.keep;
export type ApprovedColour30 = (typeof APPROVED_COLOURS_30)[number];

/**
 * The colour that belongs to this one, as light as it is dark: the one it names (`pair`), else Pearl Day for a dark one
 * and Eclipse Night for a light one. One's own is not in the list: `dark` says what it is.
 */
export function partnerOf31(id: string, dark = true): string {
  const colour = APPROVED_COLOURS_30.find((entry) => entry.id === id);
  return colour?.pair ?? ((colour?.dark ?? dark) ? 's82' : 's83');
}

function rgb(value: string): number[] | null {
  if (!/^#[0-9a-f]{6}$/iu.test(value)) return null;
  return [1, 3, 5].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
}

/** An approved colour as itself; a retired one as the one it names, else the closest approved background. */
export function nearestApprovedColour30(id: string, background: string): ApprovedColour30 {
  const retired = approved.dropped.find((colour) => colour.id === id);
  const now = retired && 'opens' in retired ? retired.opens : id;
  const exact = APPROVED_COLOURS_30.find((colour) => colour.id === now);
  if (exact) return exact;
  const old = rgb(background);
  // The nearest is one of metal, as alpha.30's own were: what a computer saved never becomes glass by itself.
  const metal = APPROVED_COLOURS_30.filter(({ t }) => !('mat' in t));
  const first = metal[0];
  if (!first) throw new Error('The approved colour list is empty.');
  if (!old) return first;
  let closest = first;
  let distance = Infinity;
  for (const colour of metal) {
    const candidate = rgb(colour.t.bg);
    if (!candidate) throw new Error('Invalid approved background.');
    const score = candidate.reduce((sum, channel, index) => sum + (channel - (old[index] ?? 0)) ** 2, 0);
    if (score < distance) {
      closest = colour;
      distance = score;
    }
  }
  return closest;
}

/** Read state fills without introducing a paint outside this palette. */
function stateWords(paints: ApprovedColour30['t'] | undefined, ground: 'live' | 'ac'): string {
  if (!paints) return 'initial';
  if (contrastRatio('#ffffff', paints[ground]) >= 4.5) return '#ffffff';
  return [paints.act, paints.tx, paints.hdt, paints.bg, paints.hd].reduce((best, candidate) =>
    contrastRatio(candidate, paints[ground]) > contrastRatio(best, paints[ground]) ? candidate : best,
  );
}

/** How much of the ground's own colour, in hundredths, lies between the moving light and the middle's words (--l31-veil in
    styles/light31.css says the same): `wbg` in the colours is the ground through it. */
export const VEIL31 = 34;

/** Words of a colour's own on its grounds: as authored where they read (7 or more on each), else the nearest hundredth
    towards the full words that does. */
function inkOn(
  paints: ApprovedColour30['t'],
  authored: string,
  grounds: readonly string[],
  lit: readonly string[] = [],
): string {
  for (let step = 0; step < 100; step++) {
    const ink = over(paints.tx, step / 100, authored);
    if (
      grounds.every((ground) => contrastRatio(ink, ground) >= 7) &&
      lit.every((ground) => contrastRatio(ink, ground) >= 4.5)
    )
      return ink;
  }
  return paints.tx;
}
/** Quiet words: 7 or more on their ground, and where the colour's own moving light is strongest behind it. The light under
    the words is weak enough (styles/light31.css) that the full ones still stay 1.5 or more from them, in every colour. */
const quietOn = (paints: ApprovedColour30['t'], ground: string, lit: string): string =>
  inkOn(paints, paints.mu, [ground, lit]);
/** A plate's ground where the light along its top edge falls (styles/shine31.css: 6 and 7 in a hundred of white). */
const plate = (ground: string): string => over('#ffffff', 0.07, ground);
/** Quiet words on what is chosen: 7 or more on it, and 4.5 in the still, thin light along its top edge. 7 there too left
    21 dark colours' quiet words less than 1.5 from the full ones (1.21 in the worst). */
const quietChosen = (paints: ApprovedColour30['t'], chosen: string): string =>
  inkOn(paints, paints.mu, [chosen], [plate(chosen)]);
/** What is chosen: the colour's own tint laid on its panel, solid. Over a panel of glass the moving light would show
    through it, under its words. */
function chosenOn(paints: ApprovedColour30['t']): string {
  const [r = 0, g = 0, b = 0, strength = 0] = (paints.acs.match(/[\d.]+/gu) ?? []).map(Number);
  const tint = `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  return over(tint, strength, paints.s1);
}
/** Quiet words on any ground of the colour's: where nothing says which they are on (what is pointed at, open or chosen,
    in every window). */
export const quietAnywhere = (paints: ApprovedColour30['t']): string =>
  inkOn(
    paints,
    paints.mu,
    [paints.bg, paints.s1, paints.s2, paints.s3, paints.wbg, paints.w1, chosenOn(paints)],
    [plate(chosenOn(paints))],
  );

/** The Pro / Simple knob (alpha.31): the colour's own metal where it stands out of the dark groove, else polished steel. */
const GROOVE = '#141417';
const STEEL =
  'linear-gradient(100deg,#c9ccd3 0%,#ffffff 18%,#d5d8de 38%,#b9bdc6 54%,#f4f5f7 72%,#c9ccd3 100%)';
function knob(
  paints: ApprovedColour30['t'] | undefined,
): readonly [face: string, words: string, foot: string] {
  if (!paints) return ['initial', 'initial', 'initial'];
  return contrastRatio(paints.acb, GROOVE) >= 3
    ? [paints.acbi === 'none' ? paints.acb : paints.acbi, paints.act, paints.kf]
    : [STEEL, '#121214', '#7d818b'];
}

/** The metal every key is set in (styles/buttons31.css): the ring and the side of the colour's own trim, and the lightest
    paint in it for the light: platinum in every master (the owner, 23 Dec: "blend with other master appearances"). Red is
    LIVE's alone: a colour whose own metal is red names another for its keys (`rm`). The two simple colours have no metal:
    their keys keep the plain ring. */
export function keyMetal30(
  paints: ApprovedColour30['t'] | undefined,
): readonly [top: string, ring: string, side: string] {
  const named = paints && 'rm' in paints ? paints.rm?.split(',') : undefined;
  if (named) {
    const [top = '', ring = '', side = ''] = named;
    return [top, ring, side];
  }
  const metal = paints?.ems.match(/#[0-9a-f]{6}/gu) ?? [];
  const [side, ring] = metal;
  const top = metal.toSorted((a, b) => luminance(b) - luminance(a))[0];
  const [r = 0, g = 0, b = 0] = rgb(ring ?? '') ?? [];
  if (!side || !ring || !top || r > 2.2 * Math.max(g, b)) return ['initial', 'initial', 'initial'];
  return [top, ring, side];
}

/** The bar's keys, where the bar is dark and of a colour (styles/buttons31.css, 8). Their foot is a shade of the bar itself,
    which stands out of gold, silver, orange and black; out of a deep red, blue, green or gunmetal it did not, 1.1 to 1.9,
    and they looked sunk. There they stand in the colour's own metal, or in steel where that is lost on the bar as well, and
    their face is a little lighter than it. */
const STANDS = 2;
export function barKey31(
  paints: ApprovedColour30['t'] | undefined,
): readonly [lit: string, ring: string, side: string] {
  const none = ['initial', 'initial', 'initial'] as const;
  if (!paints || contrastRatio(paints.hdt, '#000000') < 4.5) return none;
  const { l, c, h } = hexToOklch(paints.hd);
  const foot = oklchToHex({ l: l * 0.68 + Math.max(0, 0.45 - l) * 1.2, c, h });
  if (contrastRatio(foot, paints.hd) >= STANDS) return none;
  const [, own, deep] = keyMetal30(paints);
  const [ring, side] =
    own !== 'initial' && contrastRatio(own, paints.hd) >= 3 ? [own, deep] : ['#c3c8cf', '#8d95a0'];
  for (let step = 0; step < 100; step++) {
    const stands = over(ring, step / 100, side);
    if (contrastRatio(stands, paints.hd) >= STANDS) return [over('#ffffff', 0.3, paints.hd), ring, stands];
  }
  return [over('#ffffff', 0.3, paints.hd), ring, ring];
}

/** How far each stop of a metal line is from the ground it lies on: 1.35 along its whole length, and a little over for
    what is mixed and rounded between two of them. */
const TRIM31 = 1.4;
/**
 * The trim as a line on the colour's own ground: a stop too pale to be seen there goes towards the nearest one that is, in
 * the same metal, by as little as shows. Without it a light colour's glints were as white as the panel, and the line under
 * a dialog's name looked cut in two. The metal itself (`ems`) stays: the keys take their light from it.
 */
export function trimAcross31(paints: ApprovedColour30['t']): string {
  const grounds = [paints.bg, paints.s1, paints.wbg, paints.w1];
  const shows = (paint: string) => grounds.every((ground) => contrastRatio(paint, ground) >= TRIM31);
  const stops = paints.ems.match(/#[0-9a-f]{6}/gu) ?? [];
  let at = -1;
  return paints.ems.replace(/#[0-9a-f]{6}/gu, (paint) => {
    at++;
    if (shows(paint)) return paint;
    const near = stops
      .map((stop, i) => ({ stop, far: Math.abs(i - at) }))
      .filter(({ stop }) => shows(stop))
      .toSorted((a, b) => a.far - b.far)[0];
    if (!near) return paint;
    for (let step = 1; step < 100; step++) {
      const nearer = over(near.stop, step / 100, paint);
      if (shows(nearer)) return nearer;
    }
    return near.stop;
  });
}

/**
 * The trim down the tools' rail: the trim's own paints in their order, at the nine stops that were timed without a
 * graphics chip (tests/e2e/measured-ways.ts); a trim of two metals has eleven or thirteen. The short glint of a light
 * colour's is left out there: spread over nine it would cut the line in two.
 */
export function trimDown31(ems: string): string {
  const paints = ems.match(/#[0-9a-f]{6}/gu) ?? [];
  if (paints.length <= 9) return ems;
  const nine = [0, 1, 2, 4, 5, -5, -3, -2, -1].map((at) => paints.at(at) ?? '');
  return nine.map((paint, i) => `${paint} ${String([0, 10, 22, 36, 52, 66, 80, 90, 100][i])}%`).join(',');
}

/**
 * Big words drawn in the colour's own metal (alpha.31: Today's greeting, operator/layout-today.css): a still gradient
 * that ends as it begins. On a dark ground the metal itself under two soft lights; on a light one its shaded side, as
 * letters cut in it. Every paint in it reads 7 or more on the ground, and where the colour's own light is strongest
 * behind it. Red metal is LIVE's alone, a rose one would make them pink, and the two simple colours have none: there the
 * full words' own colour.
 */
export function metalWords31(paints: ApprovedColour30['t']): string {
  const [top, ring, side] = keyMetal30(paints);
  const [r = 0, g = 0, b = 0] = rgb(ring) ?? [];
  if (ring === 'initial' || (r > b && b >= g)) return `${paints.tx},${paints.tx}`;
  const grounds = [paints.bg, paints.wbg];
  const least = (paint: string) => Math.min(...grounds.map((ground) => contrastRatio(paint, ground)));
  /** From one paint towards another by as little as reads; the full words' colour where none of it does. */
  const reads = (from: string, to: string) => {
    for (let step = 0; step <= 100; step++) {
      const paint = over(to, step / 100, from);
      if (least(paint) >= 7) return paint;
    }
    return inkOn(paints, to, grounds);
  };
  if (luminance(paints.bg) > luminance(paints.tx)) {
    const lit = reads(side, '#000000');
    const deep = over('#000000', 0.42, lit);
    return `${deep} 0%,${deep} 4%,${lit} 22%,${deep} 41%,${deep} 58%,${lit} 80%,${deep} 96%,${deep} 100%`;
  }
  const gloss = paints.ems.match(/#[0-9a-f]{6}/gu)?.[2] ?? top;
  const body = reads(ring, gloss);
  const lit = least(gloss) >= 1.4 * least(body) ? gloss : over(paints.tx, 0.6, body);
  const spark = least(top) >= least(lit) ? top : lit;
  return `${body} 0%,${body} 4%,${lit} 16%,${spark} 22%,${lit} 28%,${body} 46%,${body} 60%,${lit} 74%,${spark} 80%,${lit} 86%,${body} 96%,${body} 100%`;
}

/**
 * The edge of a chosen row on a light colour (styles/layouts.css, --d-rail): the shaded side of the metal the keys are
 * set in, as the left list's chosen row has its metal; the main colour is ink in most of them, a black bracket beside
 * gold. Silver is darkened by as little as gives 3:1 on every ground a chosen row has or stands on. A dark colour, a red
 * metal and the two simple colours keep the colour's own.
 */
export function chosenEdge31(paints: ApprovedColour30['t']): string {
  const [, , side] = keyMetal30(paints);
  if (side === 'initial' || luminance(paints.bg) < luminance(paints.tx)) return 'initial';
  const grounds = [paints.bg, paints.wbg, paints.s1, paints.w1, chosenOn(paints)];
  let edge = side;
  for (let step = 1; step <= 100 && grounds.some((ground) => contrastRatio(edge, ground) < 3); step++)
    edge = over('#000000', step / 100, side);
  return edge;
}

/**
 * The one lit line of a drawing (ui/line-figure.css, ui/code-boxes.css): the colour's accent. Where that has no colour,
 * black on white or white on black, the line would be one more of the words': there it is the colour's own gold, wherever
 * it has one (the ring of its keys, its switches, its light), else the first of these that has a colour, as much darker
 * or lighter as gives 3:1 on the grounds a drawing stands on. The two simple colours have none, and keep their accent.
 */
export function litLine(paints: ApprovedColour30['t']): string {
  const tone = (paint: string) => (rgb(paint) ? hexToOklch(paint) : { l: 0, c: 0, h: 0 });
  const coloured = (paint: string) => tone(paint).c >= 0.05;
  if (coloured(paints.ac)) return paints.ac;
  const own = [keyMetal30(paints)[1], paints.tg, paints.h3].filter(coloured);
  const lit = own.find((paint) => tone(paint).h > 70 && tone(paint).h < 100) ?? own[0];
  if (!lit) return paints.ac;
  const { l, c, h } = tone(lit);
  const towards = luminance(paints.bg) > luminance(paints.tx) ? -0.01 : 0.01;
  for (let step = 0; step < 100; step++) {
    const line = oklchToHex({ l: l + step * towards, c, h });
    if ([paints.bg, paints.wbg, paints.s1, paints.w1].every((ground) => contrastRatio(line, ground) >= 3))
      return line;
  }
  return paints.ac;
}

/** The light top of a key, where its face starts (styles/buttons31.css, --k3-face-a): the lightest a ring on it lies on. */
export const keyTop30 = (paints: ApprovedColour30['t']): string =>
  luminance(paints.bg) < luminance(paints.tx)
    ? oklabMix('#ffffff', 0.15, paints.s3)
    : oklabMix('#ffffff', 0.7, paints.s1);

/**
 * The words an empty field shows until something is typed in it (alpha.31): in the quiet words' ink, 7 to 1, they looked
 * typed ("Placeholder name" in a new lower third). The quietest step of that ink that still reads, 4.6 on every ground a
 * field stands on.
 */
export function emptyFieldWords31(paints: ApprovedColour30['t']): string {
  const quiet = quietAnywhere(paints);
  const grounds = [paints.bg, paints.s1, paints.s2, paints.s3, paints.wbg, paints.w1];
  for (let step = 0; step < 100; step++) {
    const ink = over(quiet, step / 100, paints.s2);
    if (grounds.every((ground) => contrastRatio(ink, ground) >= 4.6)) return ink;
  }
  return quiet;
}

/** Every authored paint is available to the Console; custom palettes clear the previous namespace. */
export function approvedConsoleVars30(paints?: ApprovedColour30['t']): Readonly<Record<string, string>> {
  // The ground and the panels, and each with the whole of the colour's own light behind it.
  const on = { bg: 'wbg', s1: 'w1', s2: 's2', s3: 's3' } as const;
  const quiet = Object.fromEntries(
    (['bg', 's1', 's2', 's3'] as const).map((ground) => [
      `--console-quiet-${ground}`,
      paints ? quietOn(paints, paints[ground], paints[on[ground]]) : 'initial',
    ]),
  );
  const [knobFace, knobWords, knobFoot] = knob(paints);
  const [setTop, setRing, setSide] = keyMetal30(paints);
  const [barLit, barRing, barSide] = barKey31(paints);
  const chosen = paints && chosenOn(paints);
  return {
    ...quiet,
    '--console-knob': knobFace,
    '--console-knob-words': knobWords,
    '--console-knob-foot': knobFoot,
    '--console-set-top': setTop,
    '--console-set-ring': setRing,
    '--console-set-side': setSide,
    '--console-bar-lit': barLit,
    '--console-bar-ring': barRing,
    '--console-bar-side': barSide,
    '--console-chosen-edge': paints ? chosenEdge31(paints) : 'initial',
    '--console-ems-across': paints ? trimAcross31(paints) : 'initial',
    '--console-ems-down': paints ? trimDown31(trimAcross31(paints)) : 'initial',
    '--console-big': paints ? metalWords31(paints) : 'initial',
    '--console-lit-line': paints ? litLine(paints) : 'initial',
    '--console-live-words': stateWords(paints, 'live'),
    '--console-onair-words': stateWords(paints, 'ac'),
    '--console-divider-active': paints
      ? ([paints.ac, paints.fr, paints.tx].find((paint) =>
          [paints.bg, paints.s1, paints.s2, paints.s3].every((ground) => contrastRatio(paint, ground) >= 3),
        ) ?? paints.tx)
      : 'initial',
    '--console-selected': chosen ?? 'initial',
    '--console-empty-field': paints ? emptyFieldWords31(paints) : 'initial',
    '--console-quiet-selected': paints && chosen ? quietChosen(paints, chosen) : 'initial',
    // "Up next", in the main button's metal as far as that reads: on its own plate, and on Simple Mode's panel.
    // Of glass, that plate is painted as what is chosen.
    '--console-next-s2':
      paints && chosen
        ? inkOn(
            paints,
            paints.nxt,
            [paints.s2, 'mat' in paints ? chosen : paints.s2].flatMap((on) => [on, plate(on)]),
          )
        : 'initial',
    '--console-next-s1': paints ? inkOn(paints, paints.nxt, [paints.w1]) : 'initial',
    '--console-rail-ring': paints
      ? [paints.s1, paints.s2, paints.s3, keyTop30(paints)].every(
          (ground) => contrastRatio(paints.fr, ground) >= 3,
        )
        ? paints.fr
        : paints.tx
      : 'initial',
    // The light on what is pointed at, which only some of glass have as a paint of its own: on a pane, and on the ground.
    '--console-hv': 'initial',
    '--console-hg': 'initial',
    ...Object.fromEntries(
      Object.keys(APPROVED_COLOURS_30[0]?.t ?? {}).map((key) => [`--console-${key}`, 'initial']),
    ),
    ...Object.fromEntries(Object.entries(paints ?? {}).map(([key, value]) => [`--console-${key}`, value])),
  };
}
