import { CONSOLE_LINEAR30 } from '../../motion/console-motion30';
import { showpiece31 } from '../../motion/showpiece31';
import { holedCut31 } from '../../motion/stage31';
import { lay31 } from '../../motion/window-change31';
import { seenOf } from '../fold';
import { copyCanvases } from '../motion';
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
 * in the one it had, every word and key as plain as ever. A second press turns all of it round from where it is.
 *
 * The window itself is in its new look from the press on. What the light has not reached yet is covered by the window as
 * it was: a copy of its parts in a closed root of their own, drawn by the window's own styles and the colours it had, as a
 * copy that leaves is (ui/motion.ts). Nothing is captured; the copy takes no press, is read out by nothing and found by
 * nothing, and is gone with the light.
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
/** The answer to the press: with the next frame the light's edge goes out from the knob, so far in so long, by itself. */
const FIRST_FAR = 90;
const FIRST_MS = 480;
const firstAt = (ms: number): number => FIRST_FAR * (1 - (1 - Math.min(1, ms / FIRST_MS)) ** 3);
/** Its bright edge, as a part of its own picture (window-change31.css). */
const EDGE = 0.9 * 256;
/** A window with more in it than this changes at once: to copy it would hold up the press. */
const MOST = 6000;

/** The copy's first element, which is to its styles what the document's is to the page's (window-change31.css, 3). */
const FIRST = 'data-day-first';
/** url(…) but for one that is whole already, or names a part of the page. */
const NAMED_FROM_HERE = /\burl\((["']?)(?![a-z][\w+.-]*:|#)([^"')]+)\1\)/giu;
/** The page's styles for a copy of the window, each made once and gone with its own. */
const kept = new WeakMap<CSSStyleSheet, CSSStyleSheet>();
/** All of them now. The first time takes a moment: it is done as a hand comes near the switch. */
export function windowStyles(): CSSStyleSheet[] {
  return [...document.styleSheets].map((sheet) => {
    const had = kept.get(sheet);
    if (had) return had;
    const made = new CSSStyleSheet();
    const words = [...sheet.cssRules].map((rule) => rule.cssText).join('\n');
    // A picture named from the sheet's own place would be looked for beside the page: the silk behind the glass was gone.
    const whole = words.replace(NAMED_FROM_HERE, (_, quote: string, path: string) => {
      const at = new URL(path, sheet.href ?? document.baseURI).href;
      return `url(${quote}${at}${quote})`;
    });
    made.replaceSync(whole.replaceAll(':root', `[${FIRST}]`));
    kept.set(sheet, made);
    return made;
  });
}

/** The window as it is now, over itself, but for what keeps its place on top of the light: the switches. */
function windowAsItWas(): HTMLElement {
  const was = document.createElement('div');
  was.dataset['part'] = 'was';
  was.inert = true;
  const root = was.attachShadow({ mode: 'closed' });
  root.adoptedStyleSheets = windowStyles();
  const first = document.documentElement.cloneNode() as HTMLElement;
  first.setAttribute(FIRST, '');
  const body = document.body.cloneNode(true) as HTMLElement;
  const [from, to] = [document.body.querySelectorAll('*'), body.querySelectorAll('*')].map((all) => [...all]);
  copyCanvases(from ?? [], to ?? []);
  const scrolled = (from ?? []).flatMap((part, i) =>
    part.scrollTop !== 0 || part.scrollLeft !== 0 ? [[part, to?.[i]] as const] : [],
  );
  for (const part of body.querySelectorAll('[data-showpiece31], script, source, track, iframe'))
    part.remove();
  for (const part of body.querySelectorAll('video, audio')) part.removeAttribute('src');
  first.append(body);
  root.append(first);
  const dialog = [...document.querySelectorAll("[aria-modal='true']")].at(-1);
  const holes = [...document.querySelectorAll('video, [data-day-switch], [data-day-key]')]
    // One under a dialog is not in sight.
    .filter((node) => !dialog || dialog.contains(node))
    .map((node) => ({
      ...seenOf(node),
      round: parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0,
    }));
  first.style.clipPath = holedCut31(innerWidth, innerHeight, holes);
  // Once it has its sizes: a copy starts at its top.
  requestAnimationFrame(() => {
    for (const [part, copy] of scrolled) copy?.scrollTo(part.scrollLeft, part.scrollTop);
  });
  return was;
}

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

const frame = (): Promise<number> => new Promise((next) => requestAnimationFrame(next));
/** Once the next frame is on the screen. */
const onScreen = (): Promise<void> => frame().then(() => new Promise((next) => setTimeout(next)));

/** The light goes out from there; the promise ends as it is gone, with the window in the look it was sent to. */
function spread(from: DOMRect, own: Light, choose: Asked['choose']): Promise<void> {
  const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
  const near = from.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;
  return new Promise((ends) => {
    const run = async () => {
      const over = document.querySelector("[data-showpiece31='day']");
      const edge = document.createElement('i');
      edge.dataset['part'] = 'edge';
      over?.append(edge);
      const ring = (r: number) => `translate(${String(x)}px, ${String(y)}px) scale(${String(r / EDGE)})`;
      const born = performance.now();
      const first = edge.animate(
        Array.from({ length: 13 }, (_, i) => ({ transform: ring(near + firstAt((i / 12) * FIRST_MS)) })),
        { duration: FIRST_MS, easing: CONSOLE_LINEAR30, fill: 'both' },
      );
      await onScreen();
      if (spreading !== own) return;
      let was: HTMLElement | null = null;
      try {
        if (over?.isConnected) was = windowAsItWas();
      } catch {
        // What cannot be copied changes at once: the colour asked for always comes.
      }
      if (!was) {
        await drawnIn(own.is, choose);
        return;
      }
      over?.prepend(was);
      const draw = (part: number) => {
        const r = near + (far - near) * part ** 1.5;
        const [d, whole] = [r.toFixed(1), `M0 0H${String(innerWidth)}V${String(innerHeight)}H0z`];
        const hole = `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${d} ${d} 0 1 0 ${(2 * r).toFixed(1)} 0a${d} ${d} 0 1 0 ${(-2 * r).toFixed(1)} 0z`;
        was.style.clipPath = `path(evenodd, "${whole}${hole}")`;
        edge.style.transform = ring(Math.max(r, near + firstAt(performance.now() - born)));
        edge.style.opacity = String(1 - 0.5 * part);
      };
      draw(0);
      // The copy is drawn in one frame and the new look in the next: together they would be one long one.
      await frame();
      if (!(await drawnIn(own.is, choose))) return;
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
        first.cancel();
        draw(Math.max(0, part));
      }
      // What went live finds the knob where it belongs.
      if (!showpiece31()) for (const move of slides?.moves ?? []) move.finish();
      if (own.way < 0 && spreading === own) await drawnIn(own.was, choose);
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
  const to = standAt(stop);
  const slid = slide([...document.querySelectorAll('[data-day-switch]')], now(pressed) ?? to, to);
  await Promise.all([slid, change(pressed, asked)]);
  await choosing;
}
