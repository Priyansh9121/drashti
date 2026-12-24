import { TICK31, TICK_WIDE31, tickPath31 } from '../ui/code-figures31';
import { CONSOLE_GLIDE30, CONSOLE_LINEAR30, CONSOLE_OUT30 } from './console-motion30';

/*
 * A typed code's liquid (alpha.31; ui/CodeBoxes31.tsx): the field draws in to a thread, and boxes swell along it like
 * drops, joined by necks that thin and part. When the answer is yes the boxes shrink to drops, and those run together
 * into a tick. One outline, drawn over the boxes while it plays; the figures are the page's own, there from the first
 * frame, and typing never waits. Loaded once a place for a code is on the page.
 */
export const DROPS31 = {
  /** The field to a thread; how far apart the boxes start, how long each swells, and a neck's parting. */
  thread: 90,
  apart: 34,
  swell: 230,
  part: 140,
  /** Right: how far apart they shrink, how long each takes, runs to its place, and the line that joins them. */
  shrinkApart: 30,
  shrink: 190,
  run: 250,
  join: 170,
  /** The boxes' own paint takes over from the drops'. */
  over: 120,
} as const;

/** Half the thread's thickness. */
const THREAD = 1.25;

/** Its middle, half its width and height, and its corners. */
export interface Drop31 {
  x: number;
  a: number;
  b: number;
  r: number;
}
/** Between two drops: a neck this thick at its middle, or, parted, what is left of it at each (0 to 1). */
export interface Neck31 {
  mid: number;
  tip: number;
}

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const mix = (from: number, to: number, at: number): number => from + (to - from) * at;
const out = (t: number): number => 1 - (1 - clamp(t)) ** 3;
const both = (t: number): number => {
  const x = clamp(t);
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
};
const at = (v: number): string => String(Math.round(v * 10) / 10);

/** A stretch of the upper outline: a line, or a curve by its two handles. */
interface Stretch {
  to: [number, number];
  by?: [number, number, number, number];
}
/** How far a corner's handles stand from it: a quarter of a circle. */
const QUARTER = 0.448;
/** How far a neck spreads where it meets its drop, at most. */
const SPREAD = 9;

/**
 * The outline round drops on one line, as a path: `half` is the upper side of each stretch of joined drops, and the
 * lower is the same in the mirror. Heights are from the line's middle, up.
 */
export function outline31(drops: readonly Drop31[], necks: readonly Neck31[], y: number): string {
  let path = '';
  let half: Stretch[] = [];
  const line = (x: number, up: number) => half.push({ to: [x, up] });
  const curve = (x1: number, up1: number, x2: number, up2: number, x: number, up: number) =>
    half.push({ by: [x1, up1, x2, up2], to: [x, up] });
  const close = () => {
    const first = half[0];
    if (!first) return;
    path += `M${at(first.to[0])} ${at(y - first.to[1])}`;
    for (const { to, by } of half.slice(1))
      path += by
        ? `C${at(by[0])} ${at(y - by[1])} ${at(by[2])} ${at(y - by[3])} ${at(to[0])} ${at(y - to[1])}`
        : `L${at(to[0])} ${at(y - to[1])}`;
    for (let i = half.length - 1; i > 0; i--) {
      const to = half[i - 1]?.to ?? first.to;
      const by = half[i]?.by;
      path += by
        ? `C${at(by[2])} ${at(y + by[3])} ${at(by[0])} ${at(y + by[1])} ${at(to[0])} ${at(y + to[1])}`
        : `L${at(to[0])} ${at(y + to[1])}`;
    }
    path += 'Z';
    half = [];
  };
  drops.forEach(({ x, a, b, r }, i) => {
    const before = necks[i - 1];
    const after = necks[i];
    const from = drops[i - 1];
    const next = drops[i + 1];
    /** A neck's thickness where it meets this drop, and how far it spreads there. */
    const meets = (neck: Neck31 | undefined) => {
      const strength = neck ? Math.max(neck.mid > 0 ? 1 : 0, neck.tip) : 0;
      const thick = Math.min(b, THREAD * 1.6 * strength);
      return { thick, spread: Math.min(SPREAD * strength, (b - thick) * 0.55) };
    };
    const left = meets(before);
    const right = meets(after);
    const corner = Math.max(
      0,
      Math.min(r, a, b - Math.max(left.thick + left.spread, right.thick + right.spread)),
    );
    if (before && from && before.mid > 0) {
      const mid = (from.x + from.a + x - a) / 2;
      curve(mix(mid, x - a, 0.45), before.mid, x - a, left.thick, x - a, left.thick + left.spread);
    } else {
      const far = before && from ? (before.tip * (x - a - from.x - from.a)) / 2 : 0;
      line(x - a - far, 0);
      if (far > 0) curve(x - a - far * 0.4, 0, x - a, left.thick * 0.5, x - a, left.thick + left.spread);
    }
    line(x - a, b - corner);
    curve(x - a, b - corner * QUARTER, x - a + corner * QUARTER, b, x - a + corner, b);
    line(x + a - corner, b);
    curve(x + a - corner * QUARTER, b, x + a, b - corner * QUARTER, x + a, b - corner);
    line(x + a, right.thick + right.spread);
    if (after && next && after.mid > 0) {
      const mid = (x + a + next.x - next.a) / 2;
      curve(x + a, right.thick, mix(mid, x + a, 0.45), after.mid, mid, after.mid);
    } else {
      const far = after && next ? (after.tip * (next.x - next.a - x - a)) / 2 : 0;
      if (far > 0) curve(x + a, right.thick * 0.5, x + a + far * 0.4, 0, x + a + far, 0);
      else line(x + a, 0);
      close();
    }
  });
  return path;
}

/** Where a box stands in the row: its middle, its size and its corners. */
export interface Place31 {
  x: number;
  w: number;
  h: number;
  r: number;
}
interface Row31 {
  w: number;
  h: number;
  r: number;
}

export const swellMs31 = (boxes: number): number =>
  DROPS31.thread + (boxes - 1) * DROPS31.apart + DROPS31.swell * 0.55 + DROPS31.part;

/** The field and the boxes in it, `ms` after it was entered. */
export function swelling31(places: readonly Place31[], row: Row31, ms: number): string {
  const y = row.h / 2;
  const thread = both(ms / DROPS31.thread);
  const first = places[0];
  const last = places.at(-1);
  if (!first || !last) return '';
  if (thread < 1) {
    const from = mix(0.5, first.x, thread);
    const to = mix(row.w - 0.5, last.x, thread);
    const b = mix((row.h - 1) / 2, THREAD, thread);
    return outline31([{ x: (from + to) / 2, a: (to - from) / 2, b, r: Math.min(row.r, b) }], [], y);
  }
  const since = ms - DROPS31.thread;
  const drops = places.map((place, i) => {
    const t = clamp((since - i * DROPS31.apart) / DROPS31.swell);
    const size = out(t);
    // A little taller than it will be as it fills, and back: 2 % at most, as all that goes too far here.
    const tall = t > 0.45 ? 1 + 0.02 * Math.sin((Math.PI * (t - 0.45)) / 0.55) : 1;
    return {
      x: place.x,
      a: mix(THREAD, place.w / 2, size),
      b: mix(THREAD, place.h / 2, size) * tall,
      // Small, it is round.
      r: mix(place.h / 2, place.r, size),
    };
  });
  const necks = places.slice(1).map((_, i) => {
    const parted = (since - (i + 1) * DROPS31.apart - DROPS31.swell * 0.55) / DROPS31.part;
    return { mid: THREAD * (1 - clamp(parted * 2.5)), tip: 1 - both((parted - 0.4) / 0.6) };
  });
  return outline31(drops, necks, y);
}

export const togetherMs31 = (boxes: number): number =>
  (boxes - 1) * DROPS31.shrinkApart + DROPS31.shrink * 0.8 + DROPS31.run + DROPS31.join * 0.6;

/** A share of the way along the tick's line, as a point from its middle. */
export function onTick31(share: number): [number, number] {
  const [a, b, c] = TICK31;
  const short = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const long = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const along = share * (short + long);
  return along <= short
    ? [mix(a[0], b[0], along / short), mix(a[1], b[1], along / short)]
    : [mix(b[0], c[0], (along - short) / long), mix(b[1], c[1], (along - short) / long)];
}
/** The boxes shrinking, the drops they leave running to the tick, and how much of its line is drawn (0 to 1). */
export function together31(
  places: readonly Place31[],
  row: Row31,
  ms: number,
): { boxes: string; drops: string; line: number } {
  const y = row.h / 2;
  const least = TICK_WIDE31 / 2;
  const boxes: Drop31[] = [];
  let drops = '';
  places.forEach((place, i) => {
    const since = ms - i * DROPS31.shrinkApart;
    const size = both(since / DROPS31.shrink);
    if (size < 0.98) {
      boxes.push({
        x: place.x,
        a: mix(place.w / 2, least, size),
        b: mix(place.h / 2, least, size),
        r: mix(place.r, least, size),
      });
      return;
    }
    const gone = both((since - DROPS31.shrink * 0.8) / DROPS31.run);
    const [dx, dy] = onTick31(i / Math.max(1, places.length - 1));
    const x = mix(place.x, row.w / 2 + dx, gone);
    // Not straight there: they hang a little on their way, as drops on a thread.
    const down = y + dy * gone + 5 * Math.sin(Math.PI * gone);
    const round = `a${String(least)} ${String(least)} 0 1 0 `;
    drops += `M${at(x - least)} ${at(down)}${round}${String(TICK_WIDE31)} 0${round}${String(-TICK_WIDE31)} 0Z`;
  });
  const apart = boxes.slice(1).map(() => ({ mid: 0, tip: 0 }));
  const joins = togetherMs31(places.length) - DROPS31.join;
  return { boxes: outline31(boxes, apart, y), drops, line: both((ms - joins) / DROPS31.join) };
}

const NS = 'http://www.w3.org/2000/svg';
/** Paint over a row of boxes, measured as they stand. */
function over(row: HTMLElement) {
  const { ownerDocument: doc, offsetWidth: w, offsetHeight: h } = row;
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['codePaint31'] = '';
  row.append(svg);
  const path = (kind: string) => {
    const node = doc.createElementNS(NS, 'path');
    node.dataset['codePart31'] = kind;
    svg.append(node);
    return node;
  };
  const places = [...row.querySelectorAll<HTMLElement>('[data-code-box31]')].map((box) => ({
    x: box.offsetLeft + box.offsetWidth / 2,
    // The line lies on the box's own edge.
    w: box.offsetWidth - 1,
    h: box.offsetHeight - 1,
    r: parseFloat(getComputedStyle(box).borderRadius) || 0,
  }));
  return { svg, path, places, field: { w, h, r: parseFloat(getComputedStyle(row).borderRadius) || 0 } };
}

/** Draws `frame` until `ms` have gone by; `done` once, then or when it is stopped (the answer). */
function plays(ms: number, frame: (at: number) => void, done: () => void): () => void {
  let next = 0;
  let ended = false;
  const start = performance.now();
  const end = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(next);
    clearTimeout(late);
    done();
  };
  const step = (now: number) => {
    if (now - start >= ms) end();
    else {
      frame(Math.max(0, now - start));
      next = requestAnimationFrame(step);
    }
  };
  // A page put aside half-way is given no more frames.
  const late = setTimeout(end, ms * 2);
  frame(0);
  next = requestAnimationFrame(step);
  return end;
}

/** The field becomes its boxes. What it answers ends it at once. */
export function swell31(row: HTMLElement): () => void {
  const { svg, path, places, field } = over(row);
  const edge = path('edge');
  row.dataset['codePlays31'] = 'open';
  return plays(
    swellMs31(places.length),
    (ms) => edge.setAttribute('d', swelling31(places, field, ms)),
    () => {
      delete row.dataset['codePlays31'];
      const fade = svg.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: DROPS31.over,
        easing: CONSOLE_LINEAR30,
      });
      const gone = () => svg.remove();
      fade.addEventListener('finish', gone);
      fade.addEventListener('cancel', gone);
    },
  );
}

/** The boxes run together into the tick, which then stands there as the page draws it. */
export function runTogether31(row: HTMLElement, done: () => void): () => void {
  const { svg, path, places, field } = over(row);
  const boxes = path('edge');
  const drops = path('drop');
  const line = path('line');
  line.setAttribute('d', tickPath31(field.w / 2, field.h / 2));
  const long = line.getTotalLength();
  line.style.strokeDasharray = `${String(long)} ${String(long + TICK_WIDE31)}`;
  row.dataset['codePlays31'] = 'taken';
  for (const cell of row.querySelectorAll('[data-code-cell31]'))
    cell.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DROPS31.over, easing: CONSOLE_LINEAR30 });
  return plays(
    togetherMs31(places.length),
    (ms) => {
      const now = together31(places, field, ms);
      boxes.setAttribute('d', now.boxes);
      drops.setAttribute('d', now.drops);
      line.style.strokeDashoffset = String(long * (1 - now.line));
      line.style.visibility = now.line > 0 ? 'visible' : 'hidden';
    },
    () => {
      delete row.dataset['codePlays31'];
      svg.remove();
      done();
    },
  );
}

/** A figure rolls in from below as it is typed; a whole code pasted, one after another. */
export const rollIn31 = (cell: HTMLElement, after: number): Animation =>
  cell.animate(
    [
      { opacity: 0, transform: 'translateY(55%)', filter: 'blur(2px)' },
      { opacity: 1, transform: 'none', filter: 'blur(0px)' },
    ],
    {
      duration: DROPS31.shrink,
      delay: Math.min(after, 6) * DROPS31.apart,
      easing: CONSOLE_OUT30,
      fill: 'backwards',
    },
  );

/** One taken away falls out of its box, drawn from an attribute: nothing reads it, and the box is empty already. */
export function fallOut31(cell: HTMLElement, letter: string): void {
  cell.dataset['was31'] = letter;
  const falls = cell.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(45%)' },
    ],
    { duration: DROPS31.over, easing: CONSOLE_LINEAR30, pseudoElement: '::after' },
  );
  const gone = () => delete cell.dataset['was31'];
  falls.addEventListener('finish', gone);
  falls.addEventListener('cancel', gone);
}

/** Waiting for the answer: a shade goes along the boxes, three times at most, then they rest. */
export const waits31 = (boxes: readonly HTMLElement[]): Animation[] =>
  boxes.map((box, i) =>
    box.animate(
      [{ opacity: 1 }, { opacity: 0.5, offset: 0.3 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }],
      {
        duration: DROPS31.swell * 4,
        delay: i * DROPS31.apart * 2,
        iterations: 3,
        easing: CONSOLE_GLIDE30,
      },
    ),
  );
