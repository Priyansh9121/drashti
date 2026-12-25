import type { Size } from '../../../../../shared/screens/scaling';
import type { SlidePlace } from '../transition-frame';
import type { PartFrame } from '../transition-parts';

/*
 * Curved reveal (alpha.31, the owner's 23 Dec picture "7. Curved reveal"): the next slide comes up from the foot of the
 * screen like a sheet pulled up by its middle. Its edge is one arc of a circle, off both sides of the screen, that
 * bows most half-way and is flat as it lands; the slide before goes up behind it more slowly, a little darker.
 *
 * Whole slides, pictures and words together, so every layer of one slide has the very same clip and move. Each slide is
 * cut on the same arc, one below it and one above: a slide with no picture of its own over a playing video never shows
 * two slides' words in one place, and the two halves of the edge's soft pixels add up to one picture (the picture layers
 * are added light for light), with no line between them. The shade is a plain gradient about the arc's own middle: no
 * blur, no filter, no capture, and nothing to lay out. Everything is in shares of the layer, so a hall, the stream and
 * a phone cut it in the same place.
 */

/** Its movement is over by then at any length; a longer one ends at rest, as the other reveals' words do. */
const LONGEST_MS = 1000;
/** How much sooner than evenly it goes, so that it is nearly up by 600 ms and the rest is a long, soft landing. */
const EAGER = 1.75;
/** From here the edge is within half a line of the top of a 1080-line screen: the slide is simply there. */
const LANDED = 0.9995;
/** How far the middle leads the sides at most, in heights of a 16:9 slide; under 1 it leads most before half-way. */
const BOW = 0.28;
const LEADS = 0.75;
/** How much of the sheet's way its own picture and words come up, and how much of it the slide before goes. */
const CARRIED = 0.5;
const TRAILS = 0.2;
/** The shade the sheet throws on the slide before: its strength at the edge, its depth in heights, and everywhere. */
const SHADE = 0.34;
const SHADE_DEEP = 0.075;
const DIM = 0.07;
/** The arc runs on past both sides of the screen, so neither end of it is ever seen. */
const PAST = 0.02;

const clamp = (x: number) => (Number.isNaN(x) ? 0 : Math.min(1, Math.max(0, x)));
const num = (n: number, digits = 4) => String(Number(n.toFixed(digits)) || 0);

/** How far up the sides of the edge are `progress` through a change of `durationMs`: still, then gone, then landing. */
export function curvedRise31(progress: number, durationMs: number): number {
  const at = clamp(clamp(progress) * Math.max(1, durationMs / LONGEST_MS));
  const u = 1 - (1 - at) ** EAGER;
  const rise = u ** 3 * (u * (u * 6 - 15) + 10);
  return rise >= LANDED ? 1 : rise;
}

const wholeOf = (size: Size): SlidePlace => ({ x: 0, y: 0, width: size.width, height: size.height });

/** The part of the layer the two slides cover between them: a 4:3 deck's bars stay as they are. */
export function sheetPlace31(size: Size, places: readonly (SlidePlace | undefined)[]): SlidePlace {
  const all = places.filter((place): place is SlidePlace => !!place && place.width > 0 && place.height > 0);
  if (all.length === 0) return wholeOf(size);
  const x = Math.max(0, Math.min(...all.map((place) => place.x)));
  const y = Math.max(0, Math.min(...all.map((place) => place.y)));
  return {
    x,
    y,
    width: Math.min(size.width, Math.max(...all.map((place) => place.x + place.width))) - x,
    height: Math.min(size.height, Math.max(...all.map((place) => place.y + place.height))) - y,
  };
}

/** The edge at `rise`, in heights of the place from its foot: at the screen's sides, and in its middle. */
export function curvedEdge31(rise: number, aspect: number): { side: number; middle: number } {
  const bow = Math.min(0.32, Math.max(0.12, BOW * Math.sqrt(aspect / (16 / 9))));
  return { side: rise, middle: Math.min(1, rise + bow * Math.sin(Math.PI * rise ** LEADS)) };
}

export interface CurvedSheet31 {
  /** Every layer of the slide coming on, and every layer of the one before. */
  in: PartFrame;
  out: PartFrame;
  /** Over the slide before alone. */
  shade: PartFrame & { background: string };
}

const WHOLE: PartFrame = { opacity: 1, transform: '', clip: '' };
const NONE: PartFrame = { opacity: 0, transform: '', clip: '' };

/** What each layer draws with the sheet's sides `rise` up the `place` the slides have on a layer of `size`. */
export function curvedSheet31(rise: number, size: Size, place: SlidePlace = wholeOf(size)): CurvedSheet31 {
  if (!(rise > 0) || place.width <= 0 || place.height <= 0)
    return { in: { ...NONE }, out: { ...WHOLE }, shade: { ...NONE, background: '' } };
  if (rise >= 1) return { in: { ...WHOLE }, out: { ...NONE }, shade: { ...NONE, background: '' } };
  const past = PAST * size.width;
  const foot = place.y + place.height;
  // To the pixel where a slide ends inside the screen (beside it are bars), past the edge where the screen does.
  const bottom = foot > size.height - 0.5 ? size.height + past : foot;
  const top = place.y < 0.5 ? -past : place.y;
  const edge = curvedEdge31(rise, place.width / place.height);
  const side = foot - edge.side * place.height;
  const bow = (edge.middle - edge.side) * place.height;
  const half = place.width / 2 + past;
  const middle = place.x + place.width / 2;
  const [left, right] = [middle - half, middle + half];
  // One cubic that is the circle through the two ends and the middle, to half a pixel; flat, it is a line.
  const along = ((half * half - bow * bow) * 2) / (3 * half);
  const up = side - (bow * 4) / 3;
  const x = (px: number) => `${num((px / size.width) * 100)}%`;
  const cut = (moved: number, end: number) => {
    const y = (px: number) => `${num(((px - moved) / size.height) * 100)}%`;
    return (
      `shape(from ${x(left)} ${y(side)}, ` +
      `curve to ${x(right)} ${y(side)} with ${x(left + along)} ${y(up)} / ${x(right - along)} ${y(up)}, ` +
      `line to ${x(right)} ${y(end)}, line to ${x(left)} ${y(end)}, close)`
    );
  };
  // Never more than the edge has gone: neither slide's own edge is ever seen past it.
  const lower = CARRIED * (1 - edge.middle) * place.height;
  const higher = -TRAILS * edge.side * place.height;
  const move = (by: number) => `translateY(${num((by / size.height) * 100)}%)`;
  const near = Math.max(bow, 0.5);
  const radius = (half * half + near * near) / (2 * near);
  // On an upright slide the circle closes again above the foot: below that only the slide coming on is left.
  const low = Math.min(foot, side + 2 * Math.max(0, radius - near));
  const deep = SHADE_DEEP * place.height;
  const dim = DIM * rise;
  // It comes with the first of the sheet and goes with the last of the slide before: it never starts or stops.
  const strong = SHADE * Math.min(1, edge.middle / 0.12);
  const stops = [0, 0.18, 0.4, 0.68, 1].map(
    (at) => `rgb(0 0 0 / ${num(dim + strong * (1 - at) ** 2.2)}) ${num(radius + at * deep, 3)}px`,
  );
  return {
    in: { opacity: 1, transform: move(lower), clip: cut(lower, bottom) },
    out: { opacity: 1, transform: move(higher), clip: cut(higher, top) },
    shade: {
      opacity: Math.min(1, (1 - edge.side) / 0.02),
      transform: '',
      clip:
        low >= foot && place.width >= size.width - 0.5 && place.height >= size.height - 0.5
          ? ''
          : `inset(${num(place.y, 3)}px ${num(size.width - place.x - place.width, 3)}px ${num(size.height - low, 3)}px ${num(place.x, 3)}px)`,
      background:
        `radial-gradient(circle ${num(radius + deep, 3)}px at ${num(middle, 3)}px ${num(side - near + radius, 3)}px, ` +
        `transparent ${num(radius - 0.5, 3)}px, ${stops.join(', ')})`,
    },
  };
}

/**
 * The kinds this page's browser cannot cut (clip-path's shape(), new in 2025): an older phone's, or a streaming app's
 * own browser. There it would cover the slide before at once, so it is the plain Fade.
 */
export const notCutHere31 = (): readonly 'curved-reveal'[] =>
  typeof CSS === 'undefined' ||
  CSS.supports('clip-path', curvedSheet31(0.5, { width: 16, height: 9 }).in.clip)
    ? []
    : ['curved-reveal'];
