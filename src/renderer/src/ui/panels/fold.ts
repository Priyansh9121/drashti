import '../movement/motion.css';
import { sinceShowChanged } from '../../engine/show-changed';
import type { FoldMotionLease, FoldMotionOwner } from './fold-motion-owner';
import type { Box31 } from '../../motion/console/console-choice-motion';
import { operatorMotionOwned } from '../../motion/operator/operator-owner';
import {
  animateMotion,
  duration,
  easing,
  leave,
  motionOff,
  motionTargetSafe,
  QUIET_MS,
  tokenNumber,
} from '../movement/motion';

/*
 * A section's fold (alpha.24, uimotion; the owner's QA24-UI-3: "a complete redesign doesnt have to move around
 * features ... a more interactive and more animated, more transitions"). A section under LIVE (and every panel that
 * folds) moves as its heading's button is pressed, never as it is folded or unfolded by anything else:
 *  - Calm: its insides fade in (--dur-open); folding, a copy of them fades out where they were (--dur-exit, on
 *    --ease-in), over the column on its own background. No box moves: the layout is final in the frame the press
 *    lands, so nothing that measures the window (operator-fit, guides, the fit specs) can catch a fold half-open.
 *  - Lively: its insides unroll from the top (clip and opacity, --lively-time longer) while what is under the
 *    section glides from where it was to its new place (transform), in step, so the section seems to grow; folding,
 *    the copy rolls up as the rest glides up. Never when what would glide holds a show control (an open Lower Thirds
 *    or Picture in Picture): then it is where it goes at once, as a show control never moves.
 * It moves only once the window has opened settled, with interface motion not Off and the computer not set to reduce
 * motion, with a graphics chip known to be there (the release lead's rule for anything new), and, as Lively's glides,
 * not while the show is changing. Nothing else holds it (a live look's touch is also held while streaming on a slow
 * computer, by Moving: Off and in a hidden window): a fold is a one-off move on the operator's own press.
 */

export type FoldMove = 'calm' | 'lively';

/** What decides it. */
export interface FoldFacts {
  /** The window has opened settled (ui/movement/motion.ts). */
  opened: boolean;
  /** The interface motion chosen (data-interface-motion). */
  motion: string | undefined;
  /** Nothing moves: reduced motion, or Off (motionOff). */
  off: boolean;
  /** Whether Chromium draws with a graphics chip (data-chip: unknown until it has said). */
  chip: string | undefined;
  /** Milliseconds since the show last changed. */
  sinceShow: number;
}

/** How a fold moves now: Calm's or Lively's, or not at all. */
export function foldMove(f: FoldFacts): FoldMove | null {
  if (!f.opened || f.off || f.motion === 'off' || f.chip !== 'yes' || f.sinceShow <= QUIET_MS) return null;
  return f.motion === 'lively' ? 'lively' : 'calm';
}

/** The operator window's newer motion as the page is now (a fold, a tab's panel arriving). */
export function newMotionNow(): FoldMove | null {
  if (operatorMotionOwned()) return null;
  const root = document.documentElement.dataset;
  return foldMove({
    opened: root['opened'] !== undefined,
    motion: root['interfaceMotion'],
    off: motionOff(),
    chip: root['chip'],
    sinceShow: sinceShowChanged(),
  });
}

/** How long a section's insides take to arrive, and a little: Panel then forgets how they arrived (hands-on, 4). */
export function foldArrivalMs(): number {
  return duration('dur-open') * tokenNumber('lively-time') + 200;
}

/** How far each part glides from: where it was less where it is, by its place in both lists; none it cannot pair. */
export function glides(before: readonly number[], after: readonly number[]): number[] {
  if (before.length !== after.length) return after.map(() => 0);
  return after.map((top, i) => {
    const by = (before[i] ?? top) - top;
    return Math.abs(by) < 1 ? 0 : Math.round(by * 10) / 10;
  });
}

/**
 * The copy of what folds away, Calm's or Lively's; none where it is held (copyHeld: a show control could end up under
 * it). Then the insides go at once, as with Off.
 */
export function foldCopy(move: FoldMove, showControlNear: boolean): 'fold' | 'fold-lively' | null {
  if (showControlNear) return null;
  return move === 'lively' ? 'fold-lively' : 'fold';
}

/** What holds back the copy of what folds away (lead 2's item 8). */
export interface CopyHolds {
  /** A show control among what moves as the insides go: the sections after it in the column. */
  movingShowControl: boolean;
  /** A show control higher in the column (or in the LIVE block), outside what moves. */
  showControlAbove: boolean;
  /** The LIVE block shares the column's scrolling part (a short window: it scrolls with the sections). */
  liveBlockInScroller: boolean;
  /** The column will scroll back as the insides go. */
  scrollsBack: boolean;
}

/**
 * Whether the copy of what folds away is held, as the glides are: by a show control among what moves (the release lead's
 * review, MUST-2, case 1: Lower Thirds' Show moving up under it), by the LIVE block sharing the column's scrolling part
 * (MUST-2, case 2: a short window, where Next and Back scroll with the sections), or by the column scrolling back (lead
 * 2's hands-on pass, problem 1). A show control higher in the column never moves as a section under it folds, so alone
 * it holds nothing (lead 2's item 8; the review's NOTE-5: held by one anywhere in the column, a real show's Calm fold
 * was mostly at once).
 */
export function copyHeld(h: CopyHolds): boolean {
  return h.movingShowControl || h.liveBlockInScroller || h.scrollsBack;
}

/** The insides as the browser has them: their own animations. */
export interface ArrivingBody {
  getAnimations(): readonly { finished: Promise<unknown>; animationName?: string }[];
  ownerDocument?: Document;
  removeAttribute?(name: string): void;
}

/**
 * Call `done` once the insides have arrived: as soon as their own arrival (a CSS animation on them) ends or is stopped,
 * at once when none runs (a show control in them, Off), and at the latest after `latest` ms (a hidden window draws no
 * frames). A change of motion mid-arrival stops it (Off, reduced motion, Calm from Lively), and the motion coming back
 * started it again while Panel still said how it arrived (lead 2's item 8; the review of uimotion, NOTE-4). Returns a
 * stop, for a section folded or gone first.
 */
export function whenArrived(body: ArrivingBody, done: () => void, latest = foldArrivalMs()): () => void {
  const consume = () => {
    // React may batch `done`. Remove the CSS trigger now, before a preference can re-enable it meanwhile.
    for (const marker of ['data-fold', 'data-lively', 'data-structure']) body.removeAttribute?.(marker);
  };
  // Its own CSS animations (a transition has no name): the arrival.
  const arriving = body.getAnimations().filter((a) => typeof a.animationName === 'string');
  if (arriving.length === 0) {
    consume();
    done();
    return () => undefined;
  }
  let over = false;
  let changes: MutationObserver | undefined;
  const reduced = body.ownerDocument?.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  const clean = () => {
    clearTimeout(timer);
    changes?.disconnect();
    reduced?.removeEventListener('change', end);
  };
  const end = () => {
    if (over) return;
    over = true;
    clean();
    consume();
    done();
  };
  const timer = setTimeout(end, latest);
  const root = body.ownerDocument?.documentElement;
  if (root) {
    const attributes = ['data-interface-motion', 'data-chip'];
    const initial = new Map(attributes.map((name) => [name, root.getAttribute(name)]));
    changes = new MutationObserver((records) => {
      // A cancelled pending CSS animation need not reject `finished` before the next IPC preference arrives.
      // Include oldValue: an away-and-back change can be delivered in one batch with the initial value restored.
      if (
        records.some((record) => {
          const name = record.attributeName;
          return (
            name !== null &&
            (record.oldValue !== initial.get(name) || root.getAttribute(name) !== initial.get(name))
          );
        })
      )
        end();
    });
    changes.observe(root, { attributes: true, attributeOldValue: true, attributeFilter: attributes });
    reduced?.addEventListener('change', end);
  }
  void Promise.all(arriving.map((a) => a.finished)).then(end, end);
  return () => {
    over = true;
    clean();
  };
}

/** Where the parts were in the window (their tops), and where their scrolling part was scrolled to. */
export interface PartsAt {
  tops: readonly number[];
  scroll: number;
}

/**
 * How far each part glides from, measured inside its scrolling part (lead 2's hands-on pass, problem 1): the column
 * scrolling back as a fold at its end shortens it moves everything in sight at once, the section above as much as the
 * one folded, so only what moved within the column glides.
 */
export function glidesIn(before: PartsAt, after: PartsAt): number[] {
  return glides(
    before.tops.map((t) => t + before.scroll),
    after.tops.map((t) => t + after.scroll),
  );
}

/** Whether `going` pixels leaving the scrolling part will scroll it back (it is scrolled further than it then can be). */
export function scrollsBack(
  scroller: { scrollTop: number; clientHeight: number; scrollHeight: number },
  going: number,
): boolean {
  return scroller.scrollTop > Math.max(0, scroller.scrollHeight - going - scroller.clientHeight) + 0.5;
}

/** A clip of the window to `box` (the column's scrolling part), as a clip-path. */
export function clipInside(
  box: { top: number; right: number; bottom: number; left: number },
  window: { width: number; height: number },
): string {
  const px = (n: number) => `${String(Math.max(0, Math.round(n)))}px`;
  return `inset(${px(box.top)} ${px(window.width - box.right)} ${px(window.height - box.bottom)} ${px(box.left)})`;
}

/** The part of the window that scrolls or clips `el`: the live column's sections, or none (the window). */
function clipperOf(el: Element | null): HTMLElement | null {
  for (let at = el?.parentElement ?? null; at && at !== document.body; at = at.parentElement) {
    const y = getComputedStyle(at).overflowY;
    if (y === 'auto' || y === 'scroll' || y === 'hidden' || y === 'clip') return at;
  }
  return null;
}

/** The part of `el` that is in sight: whatever scrolls or clips it ends it there. */
export function seenOf(el: Element): Box31 {
  let { left, top, width, height } = el.getBoundingClientRect();
  for (let by = clipperOf(el); by; by = clipperOf(by)) {
    const box = by.getBoundingClientRect();
    const [right, bottom] = [Math.min(left + width, box.right), Math.min(top + height, box.bottom)];
    left = Math.max(left, box.left);
    top = Math.max(top, box.top);
    width = Math.max(0, right - left);
    height = Math.max(0, bottom - top);
  }
  return { left, top, width, height };
}

/** A colour's opacity, from its computed value (rgb(), rgba(), or a / alpha). */
function alphaOf(colour: string): number {
  const slash = /\/\s*([0-9.]+)(%?)\s*\)$/u.exec(colour);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const rgba = /^rgba\([^)]*,\s*([0-9.]+)\s*\)$/u.exec(colour);
  if (rgba) return Number(rgba[1]);
  return colour === 'transparent' ? 0 : 1;
}

/** What is drawn behind `el`: the first background on it or around it that hides what is under it. */
export function backgroundOf(el: Element): string {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const colour = getComputedStyle(at).backgroundColor;
    if (alphaOf(colour) >= 0.99) return colour;
  }
  return 'var(--color-panel)';
}

/** The section and everything after it in the column, up to its scrolling part: what a fold moves. */
function partsFrom(section: HTMLElement, clipper: HTMLElement | null): HTMLElement[] {
  const parts: HTMLElement[] = [section];
  for (let at: Element | null = section; at && at !== clipper && at !== document.body; at = at.parentElement)
    for (let next = at.nextElementSibling; next; next = next.nextElementSibling)
      if (next instanceof HTMLElement) parts.push(next);
  return parts;
}

const holdsShowControl = (parts: readonly HTMLElement[]) =>
  parts.some((p) => p.hasAttribute('data-show-control') || p.querySelector('[data-show-control]') !== null);

/** The LIVE block (operator/live/LiveColumn.tsx): in a short window it scrolls with the sections, in one scrolling part. */
const LIVE_BLOCK = '[data-testid="live-still"]';

/** What could hold the copy of `body` folding away in `section` (copyHeld): the show controls around it, the column. */
function copyHolds(section: HTMLElement, body: HTMLElement, clipper: HTMLElement | null): CopyHolds {
  const moving = partsFrom(section, clipper).slice(1);
  const among = (c: Element) => moving.some((p) => p === c || p.contains(c));
  const others = [...(clipper ?? document.body).querySelectorAll('[data-show-control]')].filter(
    (c) => !body.contains(c),
  );
  return {
    movingShowControl: others.some(among),
    showControlAbove: others.some((c) => !among(c)),
    liveBlockInScroller: clipper?.querySelector(LIVE_BLOCK) !== null,
    scrollsBack: clipper !== null && scrollsBack(clipper, body.getBoundingClientRect().height),
  };
}

/**
 * Lively: once React has drawn the fold (before the next frame is painted), what moved glides from where it was, over
 * the insides' own time and curve.
 */
function glideAfter(
  section: HTMLElement,
  clipper: HTMLElement | null,
  opening: boolean,
  lease?: FoldMotionLease,
): void {
  if (lease && !lease.current()) return;
  const parts = partsFrom(section, clipper);
  if (holdsShowControl(parts)) return;
  const at = (): PartsAt | null => {
    const tops: number[] = [];
    for (const part of parts) {
      if (lease && !lease.current()) return null;
      tops.push(part.getBoundingClientRect().top);
    }
    if (lease && !lease.current()) return null;
    return { tops, scroll: clipper?.scrollTop ?? 0 };
  };
  const before = at();
  if (before === null || (lease && !lease.current())) return;
  const time = duration(opening ? 'dur-open' : 'dur-exit') * tokenNumber('lively-time');
  const curve = easing(opening ? 'ease-out' : 'ease-in');
  if (lease && !lease.current()) return;
  let unregister: () => void = () => undefined;
  const frame = requestAnimationFrame(() => {
    unregister();
    if (lease && !lease.current()) return;
    if (newMotionNow() !== 'lively' || (lease && !lease.current())) return;
    if (holdsShowControl(parts) || (lease && !lease.current())) return;
    for (const part of parts.slice(1)) {
      if (lease && !lease.current()) return;
      if (part.matches(':hover, :focus-within')) return;
    }
    const after = at();
    if (after === null) return;
    const by = glidesIn(before, after);
    for (const [i, part] of parts.entries()) {
      if (lease && !lease.current()) return;
      const from = by[i] ?? 0;
      if (from === 0 || !motionTargetSafe(part)) continue;
      if (lease && !lease.current()) return;
      // Long folds keep intermediate keyframes no more than a third of the window apart.
      const steps = Math.max(1, Math.ceil(Math.abs(from) / Math.max(1, innerHeight / 3)));
      const frames = Array.from({ length: steps + 1 }, (_, step) => ({
        transform: step === steps ? 'none' : `translateY(${String(from * (1 - step / steps))}px)`,
      }));
      animateMotion(
        part,
        frames,
        {
          duration: time,
          easing: curve,
        },
        { allowed: () => newMotionNow() === 'lively', scope: part, lease },
      );
    }
  });
  if (lease) unregister = lease.own(() => cancelAnimationFrame(frame));
}

/**
 * A fold's button pressed (a click, or Enter): call it just before the section opens or folds. It plays the fold's
 * motion and says how the insides arrive if it is opening (the body's data-fold: Calm's or Lively's), or null.
 */
export function pressFold(
  button: HTMLElement,
  opening: boolean,
  bodyId: string,
  owner?: FoldMotionOwner,
): FoldMove | null {
  // Invalidate the previous operation before even reading this press's document or geometry.
  const lease = owner?.begin();
  if (lease && !lease.current()) return null;
  const move = newMotionNow();
  if (move === null || (lease && !lease.current())) return null;
  const section = button.closest('section');
  const clipper = clipperOf(section);
  const body = opening ? null : document.getElementById(bodyId);
  // No copy where a show control could come under it, nor where the column will scroll back under it (copyHeld).
  const held =
    body !== null &&
    section !== null &&
    (!motionTargetSafe(body) || copyHeld(copyHolds(section, body, clipper)));
  const kind = body && section ? foldCopy(move, held) : null;
  if (body && kind) {
    const box = clipper?.getBoundingClientRect() ?? {
      top: 0,
      right: innerWidth,
      bottom: innerHeight,
      left: 0,
    };
    if (lease && !lease.current()) return null;
    leave(
      body,
      kind,
      {
        clip: clipInside(box, { width: innerWidth, height: innerHeight }),
        background: backgroundOf(body),
      },
      lease,
    );
  }
  if (move === 'lively' && section) glideAfter(section, clipper, opening, lease);
  if (lease && !lease.current()) return null;
  return move;
}
