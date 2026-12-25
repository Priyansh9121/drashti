/*
 * The sun switch (alpha.31, the owner's glass pill of 25 Dec): one day of the sun in a glass knob, from sunrise over day
 * and dusk to night. All there is to see is worked out here from where the knob stands, so the knob in the hand, a
 * crossing half-way and a switch at rest are one drawing, and a crossing can turn round from wherever it is.
 *
 * Sunrise to day is the sun rising clear of its line. Day to dusk to night the light goes as the moon's does: the sun draws
 * its rays in and is a full bright disc; the line of a shadow comes over it from the upper right until it is half light, half
 * dark; and the same line goes on to the crescent, the dark half gone clear. What is lit is lit all the way: nowhere is there
 * a dark disc with rays or a ring round it.
 */

/** Where the switch stands: 0 sunrise, 1 day, 2 dusk, 3 night, and all between. */
export interface Stand {
  /** The knob. */
  at: number;
  /** The sign in it. */
  sign: number;
  /** The glass of the pill. */
  glass: number;
  /** 1 the knob; 0 the small bead it waits as while another colour is chosen. */
  knob: number;
}

export const standAt = (stop: number): Stand => ({ at: stop, sign: stop, glass: stop, knob: 1 });
/** Another colour is chosen: no stop is lit; the large pill is day's or night's glass as that colour is light or dark. */
export const beadStand = (dark: boolean): Stand => ({ at: 1.5, sign: 1.5, glass: dark ? 3 : 1, knob: 0 });
export const between = (from: Stand, to: Stand, part: number): Stand => {
  const mix = (a: number, b: number) => a + (b - a) * part;
  // Out of the bead comes the knob with the sign it goes to.
  const sign = from.knob < 0.05 ? to.sign : to.knob < 0.05 ? from.sign : mix(from.sign, to.sign);
  return {
    at: mix(from.at, to.at),
    sign,
    glass: mix(from.glass, to.glass),
    knob: Math.min(1, mix(from.knob, to.knob) * (to.knob > from.knob ? 1.8 : 1)),
  };
};

/** From 0 to 1 between two places, gently at both ends. */
function ramp(at: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
/** Comes between the first two places and goes between the last two. */
const spell = (at: number, a: number, b: number, c: number, d: number): number =>
  ramp(at, a, b) * (1 - ramp(at, c, d));

/** What one part of the drawing looks like: only what costs little to change. */
export interface PartLook {
  opacity?: string;
  transform?: string;
  color?: string;
}
const seen = (much: number): string => String(Math.round(much * 1000) / 1000);
const px = (n: number): string => `${String(Math.round(n * 100) / 100)}px`;

/** The knob's step from stop to stop, in hundredths of its own width. */
const STEP = (96.667 / 108) * 100;
/** The disc is as large as the moon's when it has grown; before, the sun is this much of it. */
const SUN = 7.8 / 14.7;
/** The dark goes off to the upper right. */
const AWAY = { x: 0.726, y: -0.688 };
const INKS: readonly (readonly [number, number, number])[] = [
  [58, 33, 8],
  [42, 38, 36],
  [246, 226, 198],
  [242, 239, 236],
];

/** The dark that lies over the light: how large its circle is, and how far off its middle. Up to the half, all but a line. */
function bite(sign: number): { r: number; d: number } {
  if (sign <= 2) return { r: 60, d: 60 + 15.2 * (1 - ramp(sign, 1.4, 2)) };
  const moon = ramp(sign, 2, 2.95);
  const r = 1 / (1 / 60 + (1 / 12.6 - 1 / 60) * moon);
  return { r, d: r + 0.5 * moon };
}

/** How much of a stop's glass lies over the one before it. By the time the shadow comes, day's has gone. */
const over = (at: number, stop: number): number => ramp(at, stop - 1, stop === 2 ? 1.5 : stop);

/** Every part's look with the switch standing there, by the part's name (DaySwitch.tsx). */
export function dayLook({ at, sign, glass, knob }: Stand): Record<string, PartLook> {
  const dark = bite(sign);
  const grown = SUN + (1 - SUN) * ramp(sign, 1, 1.4);
  const sinks = ramp(sign, 0, 0.9);
  const ink = Math.min(2, Math.max(0, Math.floor(glass)));
  const inked = (INKS[ink] ?? []).map((c, i) =>
    Math.round(c + ((INKS[ink + 1]?.[i] ?? c) - c) * ramp(glass - ink, 0.1, 0.35)),
  );
  // The bar's own pill: plain with another colour, in the bar's words' colour, and glass as the knob comes.
  const own = ramp(knob, 0, 0.5);
  const drawn = `rgb(${inked.join(' ')})`;
  return {
    plain: { opacity: seen(1 - own) },
    panes: { opacity: seen(own) },
    knob: {
      transform: `translateX(${seen(at * STEP)}%) scale(${seen(0.3 + 0.7 * knob)})`,
      opacity: seen(own),
    },
    bead: { transform: `scale(${seen(1 + knob)})`, opacity: seen(1 - ramp(knob, 0, 0.6)) },
    ...Object.fromEntries(
      [1, 2, 3].flatMap((i) => [
        [`glass${String(i)}`, { opacity: seen(over(glass, i)) }],
        [`face${String(i)}`, { opacity: seen(over(sign, i)) }],
      ]),
    ),
    // The other stops' signs, in outline: each makes way as the knob comes.
    far: {
      color:
        own === 1
          ? drawn
          : `color-mix(in srgb, ${drawn} ${seen(own * 100)}%, var(--day-plain-ink, ${drawn}))`,
    },
    ...Object.fromEntries(
      [0, 1, 2, 3].map((i) => [
        `far${String(i)}`,
        { opacity: seen(1 - knob * (1 - ramp(Math.abs(at - i), 0.45, 0.9))) },
      ]),
    ),
    // The sun, its line and its rays.
    sun: { transform: `translateY(${px(5.5 * (1 - sinks))})` },
    sky: { transform: `translateY(${px(17 * sinks + (sign > 0.95 ? 20 : 0))})` },
    line: {
      transform: `translateY(${px(17 * sinks)}) scaleX(${seen(1 - 0.45 * sinks)})`,
      opacity: seen(1 - ramp(sign, 0.45, 0.85)),
    },
    // The dark behind the light: a thin rim round the sun, and what the shadow leaves.
    disc: {
      transform: `scale(${seen(grown * (1.09 - 0.09 * ramp(sign, 1.2, 1.5)))})`,
      opacity: seen(1 - ramp(sign, 2.05, 2.7)),
    },
    rays: {
      transform: `scale(${seen(1 - 0.4 * ramp(sign, 1, 1.24))})`,
      opacity: seen(1 - ramp(sign, 1.06, 1.22)),
    },
    light: { transform: `scale(${seen(grown)})` },
    ring: { opacity: seen(spell(sign, 1.5, 2, 2.05, 2.7)) },
    // The evening's light runs along the foot of the glass, and is gone into dusk's own.
    evening: {
      transform: `translateX(${seen(10 + 90 * ramp(glass, 1, 2))}%)`,
      opacity: seen(spell(glass, 1.08, 1.4, 1.7, 2)),
    },
    bite: {
      transform: `translate(${px(AWAY.x * dark.d)}, ${px(AWAY.y * dark.d)}) scale(${seen(dark.r)})`,
    },
  };
}

const stands = new WeakMap<Element, Stand>();
/** Where a switch was last drawn. */
export const standing = (face: Element): Stand | undefined => stands.get(face);

/** The nodes of a switch that change, by the part's name. */
export function dayParts(face: Element): (readonly [part: string, node: SVGElement | HTMLElement])[] {
  return [...face.querySelectorAll<HTMLElement>('[data-day-part]')].map(
    (node) => [node.dataset['dayPart'] ?? '', node] as const,
  );
}

/** Draws a switch as it looks with the knob standing there. */
export function paintDay(face: Element, stand: Stand): void {
  stands.set(face, stand);
  const looks = dayLook(stand);
  for (const [part, node] of dayParts(face)) Object.assign(node.style, looks[part]);
}
