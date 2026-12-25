import { TICK, TICK_WIDE, tickPath } from '../../ui/numbers/code-figures';
import { CONSOLE_GLIDE30, CONSOLE_LINEAR30, CONSOLE_OUT30 } from '../console/console-motion';

/*
 * A typed code's liquid (alpha.31; ui/numbers/CodeBoxes.tsx): the field draws in to a bar, and boxes swell out of it like drops,
 * thinning it to necks that snap with a short light. When the answer is yes the boxes shrink to drops in a row, and
 * those gather into a tick. One outline, drawn over the boxes while it plays; the figures are the page's own, there from
 * the first frame, and typing never waits. Loaded once a place for a code is on the page.
 */
export const DROPS = {
  /** The field to a thread; when the second box starts, how far apart the others do, how long each swells. */
  thread: 210,
  begin: 30,
  apart: 46,
  swell: 230,
  /** A neck's parting, and the light in its gap. */
  part: 120,
  snap: 170,
  /** Right: the figures go first; then how far apart the boxes shrink, how long each takes, all gather, and are joined. */
  clear: 50,
  shrinkApart: 14,
  shrink: 100,
  gather: 100,
  join: 150,
  /** The boxes' own paint takes over from the drops'. */
  over: 120,
} as const;

/** Half the thread's thickness. */
const THREAD = 1.25;

/** Its middle, half its width and height, and its corners. */
export interface Drop {
  x: number;
  a: number;
  b: number;
  r: number;
}
/** Between two drops: a neck this thick at its middle, or, parted, what is left of it at each (0 to 1). */
interface Neck {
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
export function outlineOf(drops: readonly Drop[], necks: readonly Neck[], y: number): string {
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
    const meets = (neck: Neck | undefined) => {
      const strength = neck ? Math.max(neck.mid > 0 ? 1 : 0, neck.tip) : 0;
      const thick = Math.min(b, Math.max(neck?.mid ?? 0, THREAD * 1.6 * strength));
      const spread = Math.min(SPREAD * strength, (b - thick) * 0.55);
      return { thick, spread, corner: Math.max(0, Math.min(r, a, b - thick - spread)) };
    };
    const left = meets(before);
    const right = meets(after);
    if (before && from && before.mid > 0) {
      const mid = (from.x + from.a + x - a) / 2;
      curve(mix(mid, x - a, 0.45), before.mid, x - a, left.thick, x - a, left.thick + left.spread);
    } else {
      const far = before && from ? (before.tip * (x - a - from.x - from.a)) / 2 : 0;
      line(x - a - far, 0);
      if (far > 0) curve(x - a - far * 0.4, 0, x - a, left.thick * 0.5, x - a, left.thick + left.spread);
    }
    line(x - a, b - left.corner);
    curve(x - a, b - left.corner * QUARTER, x - a + left.corner * QUARTER, b, x - a + left.corner, b);
    line(x + a - right.corner, b);
    curve(x + a - right.corner * QUARTER, b, x + a, b - right.corner * QUARTER, x + a, b - right.corner);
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
export interface Place {
  x: number;
  w: number;
  h: number;
  r: number;
}
interface Row {
  w: number;
  h: number;
  r: number;
}

/** When a box after the first starts to swell, and when the neck before it has snapped. */
const starts = (box: number): number => DROPS.begin + (box - 1) * DROPS.apart;
const snaps = (box: number): number => starts(box) + DROPS.swell * 0.55 + DROPS.part * 0.4;
export const swellMs = (boxes: number): number => snaps(boxes - 1) + DROPS.snap;

/** The field and the boxes in it, `ms` after it was entered; and how bright the light is in each gap. */
export function swelling(
  places: readonly Place[],
  row: Row,
  ms: number,
): { edge: string; lights: readonly number[] } {
  const bar = mix((row.h - 1) / 2, THREAD, both(ms / DROPS.thread));
  const drops = places.map((place, i): Drop => {
    const t = clamp((ms - starts(i)) / DROPS.swell);
    // The first is what the field draws in to at its beginning: it only gives a little, and fills again.
    const size = i === 0 ? 1 - 0.16 * Math.sin(Math.PI * clamp(ms / DROPS.thread)) : out(t);
    // A little taller than it will be as it fills, and back: 2 % at most, as all that goes too far here.
    const tall = i > 0 && t > 0.45 ? 1 + 0.02 * Math.sin((Math.PI * (t - 0.45)) / 0.55) : 1;
    const half = i === 0 ? place.w / 2 : mix(THREAD, place.w / 2, size);
    // The field's far end comes in to the last of them, and is met there by its box.
    const far = i === places.length - 1 ? mix(row.w - 0.5, place.x + THREAD, both(ms / DROPS.thread)) : 0;
    const right = Math.max(place.x + half, far);
    return {
      x: (place.x - half + right) / 2,
      a: (right - place.x + half) / 2,
      b: Math.max(bar, (place.h / 2) * size * tall),
      r: place.r,
    };
  });
  const gaps = places.slice(1).map((_, i) => ms - snaps(i + 1));
  const necks = gaps.map((since) => {
    const parted = since / DROPS.part + 0.4;
    return { mid: since < 0 ? bar * (1 - clamp(parted * 2.5)) : 0, tip: 1 - both((parted - 0.4) / 0.6) };
  });
  return {
    edge: outlineOf(drops, necks, row.h / 2),
    lights: gaps.map((since) => (since < 0 ? 0 : 1 - out(since / DROPS.snap))),
  };
}

/** When the last of them is a drop, and all of them set out. */
const gathers = (boxes: number): number => DROPS.clear + (boxes - 1) * DROPS.shrinkApart + DROPS.shrink * 0.9;
export const togetherMs = (boxes: number): number => gathers(boxes) + DROPS.gather * 0.8 + DROPS.join;

/** A share of the way along the tick's line, as a point from its middle. */
export function onTick(share: number): [number, number] {
  const [a, b, c] = TICK;
  const short = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const long = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const along = share * (short + long);
  return along <= short
    ? [mix(a[0], b[0], along / short), mix(a[1], b[1], along / short)]
    : [mix(b[0], c[0], (along - short) / long), mix(b[1], c[1], (along - short) / long)];
}
/** The boxes shrinking, the drops they leave gathering in the tick, and how much of its line is drawn (0 to 1). */
export function together(
  places: readonly Place[],
  row: Row,
  ms: number,
): { boxes: string; drops: string; line: number } {
  const y = row.h / 2;
  const least = TICK_WIDE / 2;
  const boxes: Drop[] = [];
  let drops = '';
  const gone = both((ms - gathers(places.length)) / DROPS.gather);
  places.forEach((place, i) => {
    const since = ms - DROPS.clear - i * DROPS.shrinkApart;
    const size = both(since / DROPS.shrink);
    if (size < 0.98) {
      boxes.push({
        x: place.x,
        a: mix(place.w / 2, least, size),
        b: mix(place.h / 2, least, size),
        r: mix(place.r, least, size),
      });
      return;
    }
    const [dx, dy] = onTick(i / Math.max(1, places.length - 1));
    const x = mix(place.x, row.w / 2 + dx, gone);
    const down = y + dy * gone;
    const round = `a${String(least)} ${String(least)} 0 1 0 `;
    drops += `M${at(x - least)} ${at(down)}${round}${String(TICK_WIDE)} 0${round}${String(-TICK_WIDE)} 0Z`;
  });
  const apart = boxes.slice(1).map(() => ({ mid: 0, tip: 0 }));
  const joins = togetherMs(places.length) - DROPS.join;
  return { boxes: outlineOf(boxes, apart, y), drops, line: both((ms - joins) / DROPS.join) };
}

const NS = 'http://www.w3.org/2000/svg';
/** Paint over a row of boxes, measured as they stand. */
function over(row: HTMLElement) {
  const { ownerDocument: doc, offsetWidth: w, offsetHeight: h } = row;
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['codePaint'] = '';
  row.append(svg);
  const path = (kind: string) => {
    const node = doc.createElementNS(NS, 'path');
    node.dataset['codePart'] = kind;
    svg.append(node);
    return node;
  };
  const places = [...row.querySelectorAll<HTMLElement>('[data-code-box]')].map((box) => ({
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
export function swellOut(row: HTMLElement): () => void {
  const { svg, path, places, field } = over(row);
  const edge = path('edge');
  const lights = places.slice(1).map((place, i) => {
    const before = places[i] ?? place;
    const x = (before.x + before.w / 2 + place.x - place.w / 2) / 2;
    const light = path('light');
    light.setAttribute('d', `M${at(x)} ${at(field.h * 0.2)}V${at(field.h * 0.8)}`);
    light.style.opacity = '0';
    return light;
  });
  row.dataset['codePlays'] = 'open';
  return plays(
    swellMs(places.length),
    (ms) => {
      const now = swelling(places, field, ms);
      edge.setAttribute('d', now.edge);
      for (const [i, light] of lights.entries()) light.style.opacity = String(now.lights[i] ?? 0);
    },
    () => {
      delete row.dataset['codePlays'];
      const fade = svg.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: DROPS.over,
        easing: CONSOLE_LINEAR30,
      });
      const gone = () => svg.remove();
      fade.addEventListener('finish', gone);
      fade.addEventListener('cancel', gone);
    },
  );
}

/** The boxes run together into the tick, which then stands there as the page draws it. */
export function runTogether(row: HTMLElement, done: () => void): () => void {
  const { svg, path, places, field } = over(row);
  const boxes = path('edge');
  const drops = path('drop');
  const line = path('line');
  line.setAttribute('d', tickPath(field.w / 2, field.h / 2));
  const long = line.getTotalLength();
  line.style.strokeDasharray = `${String(long)} ${String(long + TICK_WIDE)}`;
  row.dataset['codePlays'] = 'taken';
  for (const cell of row.querySelectorAll('[data-code-cell]'))
    cell.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DROPS.clear, easing: CONSOLE_LINEAR30 });
  return plays(
    togetherMs(places.length),
    (ms) => {
      const now = together(places, field, ms);
      boxes.setAttribute('d', now.boxes);
      drops.setAttribute('d', now.drops);
      line.style.strokeDashoffset = String(long * (1 - now.line));
      line.style.visibility = now.line > 0 ? 'visible' : 'hidden';
    },
    () => {
      delete row.dataset['codePlays'];
      svg.remove();
      done();
    },
  );
}

/** A figure rolls in from below as it is typed; a whole code pasted, one after another. */
export const rollIn = (cell: HTMLElement, after: number): Animation =>
  cell.animate(
    [
      { opacity: 0, transform: 'translateY(55%)', filter: 'blur(2px)' },
      { opacity: 1, transform: 'none', filter: 'blur(0px)' },
    ],
    {
      duration: DROPS.shrink,
      delay: Math.min(after, 6) * DROPS.apart,
      easing: CONSOLE_OUT30,
      fill: 'backwards',
    },
  );

/** One taken away falls out of its box, drawn from an attribute: nothing reads it, and the box is empty already. */
export function fallOut(cell: HTMLElement, letter: string): void {
  cell.dataset['was'] = letter;
  const falls = cell.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(45%)' },
    ],
    { duration: DROPS.over, easing: CONSOLE_LINEAR30, pseudoElement: '::after' },
  );
  const gone = () => delete cell.dataset['was'];
  falls.addEventListener('finish', gone);
  falls.addEventListener('cancel', gone);
}

/** Waiting for the answer: a shade goes along the boxes, three times at most, then they rest. */
export const waitsAlong = (boxes: readonly HTMLElement[]): Animation[] =>
  boxes.map((box, i) =>
    box.animate(
      [{ opacity: 1 }, { opacity: 0.5, offset: 0.3 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }],
      {
        duration: DROPS.swell * 4,
        delay: i * DROPS.apart * 2,
        iterations: 3,
        easing: CONSOLE_GLIDE30,
      },
    ),
  );
