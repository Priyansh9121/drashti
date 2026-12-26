import { sinceShowChanged } from '../../engine/show-changed';
import { showQuiet } from '../../engine/show-quiet';
import { installAnswers31 } from '../../motion/answers/answers-bindings';
import { installConsolePointer30 } from '../../motion/console/console-pointer-bindings';
import { stopConsoleAnimations30 } from '../../motion/console/console-transition';
import { pointIcons, pressIcons } from '../../motion/answers/icon-moves';
import { installSearchLight31 } from '../../motion/showpieces/search-light';
import { useSyncExternalStore } from 'react';
import '../movement/arrows.css';
import { installFollowLight } from '../lists/follow-light';
import '../movement/smooth.css';
import {
  CONSOLE_MOTION30,
  CONSOLE_OUT30,
  CONSOLE_GLIDE30,
  CONSOLE_SPRING30,
  consoleMotionAllowed30,
} from '../../motion/console/console-motion';

const listeners = new Set<() => void>();
let reduced: MediaQueryList | undefined;
let forced: MediaQueryList | undefined;
let stop: (() => void) | undefined;
/** The small answers of the window's fields, tick boxes, search boxes and lists (alpha.31), while its motion is on. */
let stopAnswers: (() => void) | undefined;
function answersOf31(doc: Document): () => void {
  const ends = [installAnswers31(doc), installSearchLight31(doc), installFollowLight(doc)];
  return () => {
    for (const end of ends) end();
  };
}
let active = false;
let pointer = false;
let hand: Element | null = null;
/** What the mouse has only just left: when, and the timer of its rest. */
const left = new Map<Element, { at: number; timer: number }>();
/** Longer than any button's way back (styles/buttons.css). */
const WAY_BACK_MS = 400;
/** The give's way down (styles/buttons.css). */
const GIVE_MS = 80;
/** How the arrows go comes with the first hand on a button, so that a window opens without it. */
const arrows = () => import('../../motion/answers/arrows');
let keyboardEpoch = 0;
/** As a button the mouse was never on. */
function rests(button: Element): void {
  button.removeAttribute('data-hand31');
  void arrows().then(({ arrowRests }) => arrowRests(button));
  back(button);
}
/** Left no longer: at rest, or under the mouse again. */
function back(button: Element): void {
  window.clearTimeout(left.get(button)?.timer);
  left.delete(button);
}
/**
 * The one button the mouse is on, and those it has only just left, for their way back: they alone may swell, shine or
 * give (styles/buttons.css), or have the line under their words drawn (ui/movement/arrows.css). A key leaves them as they
 * are drawn, so nothing moves, and only takes their give away: Space presses a button too.
 */
function handOn(target: EventTarget | null): void {
  const at =
    target instanceof Element
      ? target.closest('button, a[href], summary[data-help-text-link], .today-tile')
      : null;
  // Audience and Stage change the hall's screens: nothing ever moves them (operator/top-bar/ScreenSwitches.tsx, SWITCH_STILL).
  const next = at?.closest("[data-testid='screen-switches']") ? null : at;
  const was = hand;
  hand = next;
  if (was && was !== next)
    left.set(was, {
      at: performance.now(),
      timer: window.setTimeout(() => {
        rests(was);
      }, WAY_BACK_MS),
    });
  const gone = next && left.get(next);
  if (gone) {
    // The show changed while the mouse was away from it: it starts nothing now, as any other button pointed at.
    if (!mayStart(next) && performance.now() - gone.at > sinceShowChanged()) rests(next);
    else back(next);
  }
  if (hand && !['yes', 'down'].includes(hand.getAttribute('data-hand31') ?? '') && mayStart(hand)) {
    hand.setAttribute('data-hand31', 'yes');
    if (active)
      void arrows().then(({ arrowLeads }) => {
        if (hand && hand === next) arrowLeads(hand);
      });
  }
}
/**
 * Right after the show changed nothing starts to move (engine/show-quiet.ts): a button pointed at then swells at the
 * mouse's first move after that. A show control's own face under the finger is as ever.
 */
const mayStart = (button: Element): boolean => showQuiet() || button.closest('[data-show-control]') !== null;
/**
 * The press gives for as long as its way down takes, however short the tap: a trackpad's lets go within a few ms, before
 * a frame is drawn, and :active alone then shows nothing. The click is not held up; a show control stays as it was.
 */
function give(button: Element): void {
  if (button.closest('[data-show-control]')) return;
  if (!showQuiet()) {
    // As a key leaves it: drawn as it was, and nothing gives.
    if (button.hasAttribute('data-hand31')) button.setAttribute('data-hand31', 'key');
    return;
  }
  button.setAttribute('data-hand31', 'down');
  // From the frame that draws it: what the click opens can take longer than the way down, and none was drawn then.
  requestAnimationFrame(() =>
    window.setTimeout(() => {
      if (button.getAttribute('data-hand31') === 'down') button.setAttribute('data-hand31', 'yes');
    }, GIVE_MS),
  );
}
/** Where the mouse last pressed, and on what: what that press adds to a playlist leaves from there (motion/cards/fly.ts). */
let press: { x: number; y: number; on: Element } | null = null;
export const consolePress31 = () => press;
export const consoleKeyboardEpoch30 = (): number => keyboardEpoch;
/** A movement of the window's own may start now: for the mouse, with motion on, and not right after the show changed. */
export function consolePointerMotion30(): boolean {
  return consoleAnswerMotion30() && showQuiet();
}
/**
 * An answer in its place may play, right after a change of the show too, for the mouse and with motion on: the ring round
 * a Next that was done or a button whose work is, and the icon that says what a press has changed (alpha.30).
 */
export function consoleAnswerMotion30(): boolean {
  return active && pointer;
}
/**
 * The movements the owner's nine rules ask for (alpha.31: a ring once work is done, a list that gives at its end): for
 * the mouse, in Lively alone. Calm and reduced motion keep still. There while something is live too: they are small, and
 * answer the hand that made them.
 */
export function handMotion31(doc?: Document): boolean {
  return (
    consolePointerMotion30() && (doc ?? document).documentElement.dataset['interfaceMotion'] === 'lively'
  );
}

function compute(): boolean {
  if (typeof document === 'undefined' || typeof window.matchMedia !== 'function') return false;
  reduced ??= window.matchMedia('(prefers-reduced-motion: reduce)');
  forced ??= window.matchMedia('(forced-colors: active)');
  const root = document.documentElement;
  const body = document.body;
  return consoleMotionAllowed30({
    privateUi:
      body.classList.contains('operator') ||
      body.classList.contains('editor') ||
      body.hasAttribute('data-console-private'),
    output:
      body.classList.contains('output') ||
      body.classList.contains('web') ||
      body.classList.contains('program'),
    console: root.dataset['arrangement'] === 'console',
    opened: root.hasAttribute('data-opened'),
    chip: root.dataset['chip'] === 'yes',
    off: root.dataset['interfaceMotion'] === 'off',
    reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    forced: window.matchMedia('(forced-colors: active)').matches,
    hidden: document.hidden,
  });
}
/**
 * Followed from a page's start, before its first draw (operator/main.tsx): its lengths and curves are custom properties
 * on <html>, which every element inherits, so set by the first button to mount they restyled the whole window again.
 */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!stop && typeof document !== 'undefined') {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    forced = window.matchMedia('(forced-colors: active)');
    const root = document.documentElement;
    for (const name of [
      'press',
      'hover',
      'move',
      'swap',
      'ring',
      'progress',
      'handoff',
      'sheen',
      'shine',
      'hold',
    ] as const)
      root.style.setProperty('--a30-' + name, String(CONSOLE_MOTION30[name]) + 'ms');
    for (const [name, value] of Object.entries({
      'press-scale': CONSOLE_MOTION30.pressScale,
      'icon-scale': CONSOLE_MOTION30.iconScale,
      'ring-x': CONSOLE_MOTION30.ringX,
      'ring-y': CONSOLE_MOTION30.ringY,
    }))
      root.style.setProperty('--a30-' + name, String(value));
    root.style.setProperty('--a30-out', CONSOLE_OUT30);
    root.style.setProperty('--a30-glide', CONSOLE_GLIDE30);
    root.style.setProperty('--a30-heart-spring', CONSOLE_SPRING30);
    root.style.setProperty('--a30-spring', CONSOLE_SPRING30);
    const say = () => {
      for (const notify of listeners) notify();
    };
    const changed = () => {
      active = compute();
      root.dataset['consoleMotion'] = active ? 'on' : 'off';
      if (active) stopAnswers ??= answersOf31(document);
      else {
        stopConsoleAnimations30();
        stopAnswers?.();
        stopAnswers = undefined;
      }
      // Every button draws itself again as motion comes on: once the page is idle, or the window's first press waited for
      // it (30 ms on a fast Mac; alpha.31).
      if (active && !document.hidden) requestIdleCallback(say, { timeout: 1000 });
      else say();
    };
    const input = (event: Event) => {
      if (event.type === 'keydown') keyboardEpoch++;
      const next = event.type !== 'keydown' && (event as PointerEvent).pointerType !== 'touch';
      // What a key opens stands there at once (transient-motion.css).
      document.body.toggleAttribute('data-by-key', event.type === 'keydown');
      if (event.type === 'keydown')
        for (const button of [hand, ...left.keys()]) button?.setAttribute('data-hand31', 'key');
      // Dragged off with the button still down, it stays given until it is let go.
      else if (event.type === 'pointerdown' || (event as PointerEvent).buttons === 0) {
        handOn(next ? event.target : null);
        pointIcons(next ? event.target : null);
      }
      if (event.type === 'pointerdown' && event.target instanceof Element) {
        const { clientX, clientY } = event as PointerEvent;
        press = { x: clientX, y: clientY, on: event.target };
      }
      if (event.type === 'pointerdown' && (event as PointerEvent).button === 0) {
        if (hand) give(hand);
        pressIcons(event.target);
      }
      if (pointer === next && root.dataset['consolePointer'] !== undefined) return;
      pointer = next;
      root.dataset['consolePointer'] = pointer ? 'yes' : 'no';
      if (!pointer) stopConsoleAnimations30();
    };
    root.dataset['consolePointer'] = 'no';
    document.addEventListener('pointerdown', input, { capture: true, passive: true });
    document.addEventListener('pointermove', input, { capture: true, passive: true });
    // On the window: a menu, a number box and a find box take their own keys there and let them go no further, so heard
    // on the document Escape left the pointer's motion on, and the menu it closed still played its exit (alpha.31).
    window.addEventListener('keydown', input, true);
    const stopPointer = installConsolePointer30(document);
    changed();
    const observer = new MutationObserver(changed);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-arrangement', 'data-interface-motion', 'data-opened', 'data-chip'],
    });
    reduced.addEventListener('change', changed);
    forced.addEventListener('change', changed);
    document.addEventListener('visibilitychange', changed);
    stop = () => {
      stopPointer();
      stopConsoleAnimations30();
      stopAnswers?.();
      stopAnswers = undefined;
      document.removeEventListener('pointerdown', input, true);
      document.removeEventListener('pointermove', input, true);
      window.removeEventListener('keydown', input, true);
      pointer = false;
      press = null;
      handOn(null);
      delete root.dataset['consolePointer'];
      document.body.removeAttribute('data-by-key');
      observer.disconnect();
      reduced?.removeEventListener('change', changed);
      forced?.removeEventListener('change', changed);
      document.removeEventListener('visibilitychange', changed);
      delete root.dataset['consoleMotion'];
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    // Pro and Simple Mode take each other's place in one go: every listener leaves and the new ones come at once. Only
    // when none has come is it over, or the mouse was forgotten and the mode's own movement stopped in its first frame.
    queueMicrotask(() => {
      if (listeners.size > 0 || !stop) return;
      stop();
      stop = undefined;
      active = false;
    });
  };
}

/** One document-local preference observer, irrespective of the number of buttons/icons. */
export function useConsoleMotion30(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => active,
    () => false,
  );
}
