import type { Appearance } from '../../../../shared/appearance/appearances';
import type { Box31 } from '../../motion/console-choice-motion30';
import { CONSOLE_LINEAR30 } from '../../motion/console-motion30';
import { showpiece31 } from '../../motion/showpiece31';
import { holedCut31, LIT31 } from '../../motion/stage31';
import { lay31 } from '../../motion/window-change31';
import { seenOf } from '../fold';
import {
  between,
  dayLook,
  dayParts,
  paintDay,
  standAt,
  standing,
  type PartLook,
  type Stand,
} from './day-look';

/*
 * The sun switch's crossing (alpha.31, the owner's eclipse): the knob slides to its stop and its sign changes on the way,
 * while a light spreads from it over the window. Where the light has been the window is in its new look; before it, still
 * in the one it had. A second press turns all of it round from where it is.
 *
 * The window is never covered and never dimmed: it takes its new colours in one go, at the press, and what the light has
 * not reached is drawn back by sheets that blend with it. Between a light look and a dark one that turns light and dark
 * over, in the first look's own grey, so every word is as plain as ever; between two alike it only tints. Pictures and
 * slides are left out: they keep their own colours all the time. Nothing is captured, and nothing here takes a press.
 */

/** From one stop to the next, two on, and from end to end. */
const LONG = [520, 700, 820, 900] as const;
/** One step of the drawing every so many ms; between two the graphics chip fills in. */
const STEP = 36;

/** Where the sun is dark time runs slower, or the eye would miss it. */
const slow = (sign: number): number => 1 + 3 * Math.max(0, 1 - Math.abs(sign - 1.6) / 0.3);
/** Out of the hand at once, and softly to rest. */
const eased = (t: number): number => 1 - (1 - t) ** 1.6;

/** The way between two places in even steps of time. */
export function knobWay(from: Stand, to: Stand, steps: number): Stand[] {
  const fine = 120;
  const spent = [0];
  for (let i = 1; i <= fine; i++)
    spent.push((spent[i - 1] ?? 0) + slow(between(from, to, (i - 0.5) / fine).sign));
  const whole = spent[fine] ?? 1;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const due = eased(step / steps) * whole;
    const at = Math.max(
      1,
      spent.findIndex((sum) => sum >= due - 1e-9),
    );
    const before = spent[at - 1] ?? 0;
    return between(from, to, (at - 1 + (due - before) / ((spent[at] ?? whole) - before)) / fine);
  });
}

let slides: { way: Stand[]; born: number; ms: number; moves: Animation[] } | null = null;

/** Where the knob is now: half-way, or where it was last drawn. */
function now(face: Element): Stand | undefined {
  if (!slides) return standing(face);
  const { way, born, ms } = slides;
  const at = Math.min(1, (performance.now() - born) / ms) * (way.length - 1);
  const [a, b] = [way[Math.floor(at)], way[Math.ceil(at)]];
  return a && b && between(a, b, at % 1);
}

/** The knob and all that changes with it go there, on every switch. */
function slide(faces: readonly Element[], from: Stand, to: Stand): Promise<void> {
  const ms = LONG[Math.min(3, Math.round(Math.abs(to.at - from.at)))] ?? 900;
  const way = knobWay(from, to, Math.round(ms / STEP));
  const looks = way.map(dayLook);
  const old = slides?.moves ?? [];
  const moves = faces.flatMap((face) =>
    dayParts(face).flatMap(([part, node]) => {
      const frames = looks.map((look): PartLook => look[part] ?? {});
      const first = JSON.stringify(frames[0]);
      return frames.every((frame) => JSON.stringify(frame) === first)
        ? []
        : [node.animate(frames as Keyframe[], { duration: ms, easing: CONSOLE_LINEAR30, fill: 'both' })];
    }),
  );
  for (const face of faces) paintDay(face, to);
  for (const move of old) move.cancel();
  const mine = { way, born: performance.now(), ms, moves };
  slides = mine;
  const over = () => {
    for (const move of moves) move.cancel();
    if (slides === mine) slides = null;
  };
  return Promise.all(moves.map((move) => move.finished)).then(over, over);
}

/** How long the light is on its way to the farthest corner. */
const SPREADS = 620;
/** Its bright edge, as a part of its own picture (window-change31.css). */
const EDGE = 0.9 * 256;

type Rgb = readonly [number, number, number];
const rgbOf = (hex: string | undefined): Rgb | null => {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/iu.exec(hex ?? '');
  return found && [parseInt(found[1] ?? '', 16), parseInt(found[2] ?? '', 16), parseInt(found[3] ?? '', 16)];
};
const light = ([r, g, b]: Rgb): number => (r + g + b) / 765;
const css = (colour: Rgb, much = 1): string =>
  `rgb(${colour.map((part) => String(Math.round(part))).join(' ')} / ${String(Math.round(much * 1000) / 1000)})`;
const each = (now: Rgb, was: Rgb, make: (now: number, was: number) => number): Rgb => [
  make(now[0], was[0]),
  make(now[1], was[1]),
  make(now[2], was[2]),
];

type Blend = 'difference' | 'color' | 'multiply' | 'color-dodge';
/** What has to lie over a ground in its new colour for it to be seen in the one it had; over words too. */
export function drawnBack(now: Rgb, was: Rgb): [blend: Blend, paint: string][] {
  if (Math.abs(light(now) - light(was)) <= 0.4)
    return light(was) < light(now)
      ? [['multiply', css(each(now, was, (a, b) => 255 * Math.min(1, b / Math.max(1, a))))]]
      : [['color-dodge', css(each(now, was, (a, b) => 255 * Math.max(0, 1 - a / Math.max(1, b))))]];
  const sum = each(now, was, (a, b) => a + b);
  // Two that are more than white together: turned over by all but a little of itself, or the dark one would be black.
  const [a, b] = [255 * light(now), 255 * light(was)];
  const much = Math.max(...sum) > 255 && a > b ? Math.min(1, (a - b) / (2 * a - 255)) : 1;
  return [
    ['difference', css(much < 1 ? [255, 255, 255] : each(sum, sum, (part) => Math.min(255, part)), much)],
    ['color', css(was)],
  ];
}

/** What keeps its own colours in every look. */
const OWN_COLOURS = [
  'img',
  'video',
  'canvas',
  "[data-testid='slide-thumb']",
  "[data-testid='live-preview']",
  "[data-testid='appearance-choice'] > :first-child",
  '[data-day-switch]',
  '[data-day-small]',
].join(', ');
/** How much of the window a dialog's dim lets through (ui/Dim31.tsx). */
const DIMMED = 0.4;

interface Place {
  box: Box31;
  of: 'bar' | 'page';
  dim: number;
  cut: string;
}
/** The top bar, the rest, and a dialog over them: each a ground of one colour, with what is no part of it cut out. */
function places(): Place[] {
  const dialog = document.querySelector('[data-dim31]')?.parentElement?.querySelector("[aria-modal='true']");
  const over = dialog?.getBoundingClientRect();
  const foot = document.querySelector('[data-top-group]')?.closest('header')?.getBoundingClientRect().bottom ?? 0;
  const width = over ? over.left : innerWidth;
  const inside = (node: Element) => Boolean(dialog?.contains(node));
  const own = [...document.querySelectorAll<HTMLElement>(OWN_COLOURS)];
  const place = (box: Box31, of: 'bar' | 'page', dim: number, holes: readonly Element[]): Place => ({
    box,
    of,
    dim,
    cut: holedCut31(
      box.width,
      box.height,
      holes.map((node) => {
        const seen = seenOf(node);
        const [left, top] = [Math.max(0, seen.left - box.left), Math.max(0, seen.top - box.top)];
        return {
          left,
          top,
          width: Math.min(box.width, seen.left + seen.width - box.left) - left,
          height: Math.min(box.height, seen.top + seen.height - box.top) - top,
          round: parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0,
        };
      }),
    ),
  });
  const behind = own.filter((node) => !inside(node));
  const lit = over ? [...document.querySelectorAll(LIT31)] : [];
  const dim = over ? DIMMED : 1;
  return [
    place({ left: 0, top: 0, width, height: foot }, 'bar', dim, behind),
    place({ left: 0, top: foot, width, height: innerHeight - foot }, 'page', dim, [...lit, ...behind]),
    ...(over ? [place(over, 'page', 1, own.filter(inside))] : []),
  ];
}

/** What a crossing asks for: the look to go to, the one the window has now, and how one is chosen. */
interface Asked {
  id: string;
  looks: readonly Appearance[];
  choose: (id: string) => Promise<void>;
}
interface Light {
  was: string;
  is: string;
  way: 1 | -1;
  done: Promise<void>;
}
let spreading: Light | null = null;

const shownNow = (): string | undefined => document.documentElement.dataset['appearance'];
/** The choice last made, until every window and the switch's own store have heard of it. */
let choosing: Promise<void> = Promise.resolve();
/** Chooses a look; true in the very turn the window is drawn in it, before that is seen, false if it was refused. */
function drawnIn(id: string, choose: Asked['choose']): Promise<boolean> {
  return new Promise((ends) => {
    const seen = new MutationObserver(() => {
      if (shownNow() === id) end();
    });
    const end = () => {
      seen.disconnect();
      ends(shownNow() === id);
    };
    seen.observe(document.documentElement, { attributeFilter: ['data-appearance'] });
    choosing = choose(id).then(end, end);
  });
}

const frame = (): Promise<number> => new Promise((next) => requestAnimationFrame(next));

/** The light goes out from there; the promise ends as it is gone, with the window in the look it was sent to. */
function spread(from: DOMRect, at: readonly Place[], own: Light, { looks, choose }: Asked): Promise<void> {
  const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
  const near = from.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;
  const ground = (id: string, { of, dim }: Place): Rgb | null => {
    const look = looks.find((one) => one.id === id);
    const colour = rgbOf(of === 'bar' ? look?.decoration.header : look?.colours.panel);
    return colour && each(colour, colour, (part) => part * dim);
  };
  return new Promise((ends) => {
    lay31('day', [], () => {
      const over = document.querySelector("[data-showpiece31='day']");
      const sheets = new Map<Blend, HTMLElement>();
      for (const place of at) {
        const [now, was] = [ground(own.is, place), ground(own.was, place)];
        if (!now || !was) continue;
        for (const [blend, paint] of drawnBack(now, was)) {
          const sheet = sheets.get(blend) ?? document.createElement('i');
          sheet.style.mixBlendMode = blend;
          sheets.set(blend, sheet);
          const part = document.createElement('b');
          Object.assign(part.style, {
            left: `${String(place.box.left)}px`,
            top: `${String(place.box.top)}px`,
            width: `${String(place.box.width)}px`,
            height: `${String(place.box.height)}px`,
            background: paint,
            clipPath: place.cut,
          });
          sheet.append(part);
        }
      }
      const edge = document.createElement('i');
      edge.dataset['part'] = 'edge';
      // In the order made: light and dark are turned over first, and only then given their grey.
      over?.append(...sheets.values(), edge);
      const draw = (part: number) => {
        const r = near + (far - near) * part ** 1.5;
        const [d, whole] = [r.toFixed(1), `M0 0H${String(innerWidth)}V${String(innerHeight)}H0z`];
        const hole = `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${d} ${d} 0 1 0 ${(2 * r).toFixed(1)} 0a${d} ${d} 0 1 0 ${(-2 * r).toFixed(1)} 0z`;
        for (const sheet of sheets.values()) sheet.style.clipPath = `path(evenodd, "${whole}${hole}")`;
        edge.style.transform = `translate(${String(x)}px, ${String(y)}px) scale(${String(r / EDGE)})`;
        edge.style.opacity = String(1 - 0.5 * part);
      };
      draw(0);
      const run = async () => {
        let part = 0;
        let last = performance.now();
        // Gone from the window: something went live, or another look is on its way.
        while (over?.isConnected) {
          const at = await frame();
          // A long frame, as the new colours are drawn, holds the light up; it never jumps.
          part += (own.way * Math.min(34, Math.max(0, at - last))) / SPREADS;
          last = at;
          if (part >= 1) return;
          if (part <= 0 && own.way < 0) break;
          draw(Math.max(0, part));
        }
        // What went live finds the knob where it belongs.
        if (!showpiece31()) for (const move of slides?.moves ?? []) move.finish();
        if (own.way < 0 && spreading === own) await drawnIn(own.was, choose);
      };
      const whole = run();
      void whole.then(ends, ends);
      return whole;
    });
  });
}

/** The window's own part of a crossing. */
async function change(pressed: Element, asked: Asked): Promise<void> {
  if (spreading && (asked.id === spreading.is || asked.id === spreading.was)) {
    spreading.way = asked.id === spreading.is ? 1 : -1;
    return spreading.done;
  }
  spreading = null;
  const was = shownNow();
  if (asked.id === was) return;
  // Asked now: as the new colours are drawn, all of the window is measured anew.
  const knob = (pressed.querySelector("[data-day-part='knob']") ?? pressed).getBoundingClientRect();
  const at = places();
  const drawn = await drawnIn(asked.id, asked.choose);
  if (!drawn || was === undefined || !showpiece31()) return;
  const own: Light = { was, is: asked.id, way: 1, done: Promise.resolve() };
  spreading = own;
  own.done = spread(knob, at, own, asked).finally(() => {
    if (spreading === own) spreading = null;
  });
  return own.done;
}

/** Go to a stop from wherever the switch stands, half-way too. Over once knob and window have come to rest. */
export async function crossDay(pressed: Element, stop: number, asked: Asked): Promise<void> {
  const to = standAt(stop);
  const slid = slide([...document.querySelectorAll('[data-day-switch]')], now(pressed) ?? to, to);
  await Promise.all([slid, change(pressed, asked)]);
  await choosing;
}
