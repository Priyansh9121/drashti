import { MORPH31 } from '../../motion/answers/answers';
import { CONSOLE_LINEAR30 } from '../../motion/console/console-motion';
import { brisk31, paced31 } from '../../motion/showpieces/brisk';
import { lay31 } from '../../motion/showpieces/window-change';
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
import { frame, layWas, MOST, near } from './day-was';

export { near };

/*
 * The sun switch's crossing (alpha.31): the knob slides to its stop and its sign changes on the way, while a light spreads
 * from it over the window. Where the light has been the window is in its new look; before it, still in the one it had, every
 * word and key as plain as ever. A second press turns all of it round from where it is.
 *
 * The window itself is in its new look from the press on. What the light has not reached yet is covered by the window as
 * it was (day-was.ts), gone with the light.
 *
 * A round edge that grows has the window as it was painted anew in every frame. A slow computer showed that as 17 pictures
 * a second (alpha.33, an iMac of 2018): there it is one picture that fades, which its graphics chip does by itself.
 */

/** From one stop to the next, two on, and from end to end. */
const LONG = [520, 700, 820, 900] as const;
/** The knob by itself, from any stop to any. */
const GLIDES = 260;
/** One step of the drawing every so many ms; between two the graphics chip fills in. */
const STEP = 36;

/** Where the shadow comes over the light time runs slower, or the eye would miss it. */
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

interface Going {
  way: readonly Stand[];
  moves: Animation[];
}
let slides: Going | null = null;

/** How far a movement is, from 0 to 1, as it is drawn now. */
export const partOf = (moves: readonly Animation[]): number =>
  moves[0]?.effect?.getComputedTiming().progress ?? 1;

/** Where the knob is now: half-way, or where it was last drawn. */
export function now(face: Element): Stand | undefined {
  if (!slides) return standing(face);
  const { way, moves } = slides;
  const at = partOf(moves) * (way.length - 1);
  const [a, b] = [way[Math.floor(at)], way[Math.ceil(at)]];
  return a && b && between(a, b, at % 1);
}

/** Every part of these switches goes that way, from wherever it is; they are painted as they end. */
function go(
  faces: readonly Element[],
  way: readonly Stand[],
  duration: number,
  easing: string,
): Promise<void> {
  const looks = way.map(dayLook);
  const old = slides?.moves ?? [];
  const moves = faces.flatMap((face) =>
    dayParts(face).flatMap(([part, node]) => {
      const frames = looks.map((look): PartLook => look[part] ?? {});
      const first = JSON.stringify(frames[0]);
      return frames.every((frame) => JSON.stringify(frame) === first)
        ? []
        : [node.animate(frames as Keyframe[], { duration, easing, fill: 'both' })];
    }),
  );
  const last = way.at(-1);
  if (last) for (const face of faces) paintDay(face, last);
  for (const move of old) move.cancel();
  const mine = { way, moves };
  slides = mine;
  const over = () => {
    for (const move of moves) move.cancel();
    if (slides === mine) slides = null;
  };
  return Promise.all(moves.map((move) => move.finished)).then(over, over);
}
const every = () => [...document.querySelectorAll('[data-day-switch]')];
/** Straight there, in steps close enough for every part to go its own way, as an answer to the hand moves. */
export const goStraight = (faces: readonly Element[], from: Stand, to: Stand, ms: number): Promise<void> =>
  go(
    faces,
    Array.from({ length: 13 }, (_, i) => between(from, to, i / 12)),
    ms,
    MORPH31,
  );

/** The knob and all that changes with it go there, on every switch. */
function slide(pressed: Element, stop: number): Promise<void> {
  const to = standAt(stop);
  const from = now(pressed) ?? to;
  const ms = paced31(LONG[Math.min(3, Math.round(Math.abs(to.at - from.at)))] ?? 900);
  return go(every(), knobWay(from, to, Math.round(ms / STEP)), ms, CONSOLE_LINEAR30);
}
/** The knob alone, while the window takes its new colours at once: an answer to the press, no showpiece. */
export const glideDay = (pressed: Element, stop: number): Promise<void> =>
  goStraight(every(), now(pressed) ?? standAt(stop), standAt(stop), GLIDES);

/** How long the light is on its way to the farthest corner. */
const SPREADS = 620;
/** And how long the window as it was takes to fade on a slow computer. */
const FADES = 180;
/** The answer to the press: with the next frame the light's edge goes out from the knob, so far in so long, by itself. */
const FIRST_FAR = 90;
const FIRST_MS = 480;
const firstAt = (ms: number): number => FIRST_FAR * (1 - (1 - Math.min(1, ms / FIRST_MS)) ** 3);
/** Its bright edge, as a part of its own picture (window-change.css). */
const EDGE = 0.9 * 256;
/** What a crossing asks for: the look to go to, and how one is chosen. */
interface Asked {
  id: string;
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

/** Once the next frame is on the screen. */
const onScreen = (): Promise<void> => frame().then(() => new Promise((next) => setTimeout(next)));

/** The light goes out from there; the promise ends as it is gone, with the window in the look it was sent to. */
function spread(from: DOMRect, own: Light, choose: Asked['choose']): Promise<void> {
  const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
  const knob = from.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;
  return new Promise((ends) => {
    const run = async () => {
      const over = document.querySelector("[data-showpiece='day']");
      const edge = document.createElement('i');
      edge.dataset['part'] = 'edge';
      over?.append(edge);
      const ring = (r: number) => `translate(${String(x)}px, ${String(y)}px) scale(${String(r / EDGE)})`;
      const born = performance.now();
      const first = edge.animate(
        Array.from({ length: 13 }, (_, i) => ({ transform: ring(knob + firstAt((i / 12) * FIRST_MS)) })),
        { duration: FIRST_MS, easing: CONSOLE_LINEAR30, fill: 'both' },
      );
      await onScreen();
      if (spreading !== own) return;
      let laid: ReturnType<typeof layWas> | null = null;
      try {
        if (over?.isConnected) laid = layWas(over);
      } catch {
        // What cannot be copied changes at once: the colour asked for always comes.
      }
      if (!laid) {
        await drawnIn(own.is, choose);
        return;
      }
      const { was, turned } = laid;
      const draw = (part: number) => {
        const r = knob + (far - knob) * part ** 1.5;
        const [d, whole] = [r.toFixed(1), `M0 0H${String(innerWidth)}V${String(innerHeight)}H0z`];
        const hole = `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${d} ${d} 0 1 0 ${(2 * r).toFixed(1)} 0a${d} ${d} 0 1 0 ${(-2 * r).toFixed(1)} 0z`;
        was.style.clipPath = `path(evenodd, "${whole}${hole}")`;
        edge.style.transform = ring(Math.max(r, knob + firstAt(performance.now() - born)));
        edge.style.opacity = String(1 - 0.5 * part);
      };
      const slow = brisk31();
      // Its own picture from the first frame on, not one made as it begins to fade.
      if (slow) was.style.willChange = 'opacity';
      else draw(0);
      // The copy is drawn in one frame and the new look in the next: together they would be one long one.
      await frame();
      if (!(await turned(() => drawnIn(own.is, choose)))) return;
      if (slow) {
        const fades = was.animate(
          { opacity: [1, 0] },
          { duration: FADES, easing: CONSOLE_LINEAR30, fill: 'both' },
        );
        let way = own.way;
        while (over?.isConnected && fades.playState === 'running') {
          if (way !== own.way) fades.reverse();
          way = own.way;
          await frame();
        }
      }
      let part = 0;
      let last = performance.now();
      // Gone from the window: something went live, or another look is on its way.
      while (!slow && over?.isConnected) {
        const at = await frame();
        // A long frame, as the new colours are drawn, holds the light up; it never jumps.
        part += (own.way * Math.min(34, Math.max(0, at - last))) / paced31(SPREADS);
        last = at;
        if (part >= 1) return;
        if (part <= 0 && own.way < 0) break;
        first.cancel();
        draw(Math.max(0, part));
      }
      if (own.way < 0 && spreading === own) await turned(() => drawnIn(own.was, choose));
    };
    lay31('day', [], () => {
      const whole = run();
      void whole.then(ends, ends);
      return whole;
    });
  });
}

/** The window's own part of a crossing. */
async function change(pressed: Element, { id, choose }: Asked): Promise<void> {
  if (spreading && (id === spreading.is || id === spreading.was)) {
    spreading.way = id === spreading.is ? 1 : -1;
    return spreading.done;
  }
  spreading = null;
  const was = shownNow();
  if (id === was) return;
  if (was === undefined || document.getElementsByTagName('*').length > MOST) {
    await drawnIn(id, choose);
    return;
  }
  const knob = pressed.querySelector("[data-day-part='knob']") ?? pressed;
  const own: Light = { was, is: id, way: 1, done: Promise.resolve() };
  spreading = own;
  own.done = spread(knob.getBoundingClientRect(), own, choose).finally(() => {
    if (spreading === own) spreading = null;
  });
  return own.done;
}

/** Go to a stop from wherever the switch stands, half-way too. Over once knob and window have come to rest. */
export async function crossDay(pressed: Element, stop: number, asked: Asked): Promise<void> {
  await Promise.all([slide(pressed, stop), change(pressed, asked)]);
  await choosing;
  // Not at once: the hand is on its way.
  near(pressed, 600);
}
