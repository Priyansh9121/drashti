import { contrastRatio, over } from '../contrast';
import approved from './approved-colours30.json';

/**
 * The colours: the owner's two simple ones and the shiny ones (23 Dec 2026). A new computer opens in the first dark one,
 * or the first light one. alpha.30's 51 are gone from the list; each says which of these it opens as.
 */
export const APPROVED_COLOURS_30 = approved.keep;
export type ApprovedColour30 = (typeof APPROVED_COLOURS_30)[number];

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
  const first = APPROVED_COLOURS_30[0];
  if (!first) throw new Error('The approved colour list is empty.');
  if (!old) return first;
  let closest = first;
  let distance = Infinity;
  for (const colour of APPROVED_COLOURS_30) {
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

/** The quiet words on a ground: the authored ones where they read (7 or more), else the quietest step towards the full
    words that does. */
function quietOn(paints: ApprovedColour30['t'], ground: string): string {
  for (let step = 0; step < 1; step += 0.05) {
    const ink = over(paints.tx, step, paints.mu);
    if (contrastRatio(ink, ground) >= 7) return ink;
  }
  return paints.tx;
}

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

/** Every authored paint is available to the Console; custom palettes clear the previous namespace. */
export function approvedConsoleVars30(paints?: ApprovedColour30['t']): Readonly<Record<string, string>> {
  // On the ground and the panels, as they are with the whole of the colour's own light behind them.
  const quiet = Object.fromEntries(
    (['bg', 's1', 's2', 's3'] as const).map((ground) => [
      `--console-quiet-${ground}`,
      paints
        ? quietOn(paints, ground === 'bg' ? paints.wbg : ground === 's1' ? paints.w1 : paints[ground])
        : 'initial',
    ]),
  );
  const [knobFace, knobWords, knobFoot] = knob(paints);
  let selectedQuiet = paints?.tx ?? 'initial';
  const tint = paints?.acs.match(/[\d.]+/gu)?.map(Number);
  if (paints && tint?.length === 4) {
    const colour = `#${tint
      .slice(0, 3)
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')}`;
    const ground = over(colour, tint[3] ?? 0, paints.s1);
    selectedQuiet = quietOn(paints, ground);
  }
  return {
    ...quiet,
    '--console-knob': knobFace,
    '--console-knob-words': knobWords,
    '--console-knob-foot': knobFoot,
    '--console-live-words': stateWords(paints, 'live'),
    '--console-onair-words': stateWords(paints, 'ac'),
    '--console-divider-active': paints
      ? ([paints.ac, paints.fr, paints.tx].find((paint) =>
          [paints.bg, paints.s1, paints.s2, paints.s3].every((ground) => contrastRatio(paint, ground) >= 3),
        ) ?? paints.tx)
      : 'initial',
    '--console-quiet-selected': selectedQuiet,
    '--console-rail-ring': paints
      ? [paints.s1, paints.s2, paints.s3].every((ground) => contrastRatio(paints.fr, ground) >= 3)
        ? paints.fr
        : paints.tx
      : 'initial',
    ...Object.fromEntries(
      Object.keys(APPROVED_COLOURS_30[0]?.t ?? {}).map((key) => [`--console-${key}`, 'initial']),
    ),
    ...Object.fromEntries(Object.entries(paints ?? {}).map(([key, value]) => [`--console-${key}`, value])),
  };
}
