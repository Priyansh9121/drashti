import '../panels/structure-motion.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { sinceShowChanged } from '../../engine/show-changed';
import { QUIET_MS, showQuiet } from '../../engine/show-quiet';
import { wordsOf } from './sheet-words';
import type { FoldMotionLease } from '../panels/fold-motion-owner';
import { leaveNotice31 } from '../../motion/notices/notice';
import type { Folding31 } from '../../motion/showpieces/pour';
import { leaveOperatorPaint, operatorMotionOwned } from '../../motion/operator/operator-owner';

/*
 * Motion in the interface (Session 26g, "Rising"; Session 40: Calm, Lively or Off, chosen in the Appearance
 * window). Things arrive and leave; show controls, thumbnails and the live picture never move. Every duration and easing is a token in app.css
 * (--dur-*, --ease-*): entrances are CSS (`data-motion` in app.css), and the two things CSS cannot
 * do read their timing from the same tokens here: a playlist row sliding to its new place, and a
 * leaving dialog, menu or notice playing its exit. With reduced motion nothing moves.
 */

const REDUCED = '(prefers-reduced-motion: reduce)';

/*
 * The window opens settled (Session 26g): whatever is there when it opens is simply there, and only
 * what arrives afterwards moves. Opening is when a computer without a graphics chip can least spare
 * the frames: Drashti starting, or starting again after a stop in the middle of a show while the
 * screens are put back. Opening lasts until the page has loaded and so has the window's first data
 * (holdOpening: an empty library or playlist list that comes with it is simply there too), and the
 * page is then first idle (within a second); or until the operator's first key or click. Two things alone
 * arrive on opening. The first start's welcome: the lamp lighting is its point. And, since alpha.31 (the owner's
 * hero movements, 23 Dec), the window itself, once, as the opening's photo clears: motion/showpieces/window-build.ts, 0.7 s
 * at most, only after the window has opened, with nothing live, in Lively, on a computer that draws fast enough, and
 * never LIVE, Up next, Back, Next, Oops, the bottom bar or the Wallpaper. Every press counts meanwhile. With no
 * opening, in Calm or Off, after a stop in a show, as the window comes back or its mode changes: settled, as ever.
 */
let opened = false;
let loaded = false;
let holds = 0;

/** The window has opened: what arrives from now on moves (`data-opened` on the page says so). */
function settle(): void {
  opened = true;
  document.documentElement.dataset['opened'] = '';
}

function settleWhenIdle(): void {
  if (opened || !loaded || holds > 0) return;
  const idle = () => {
    if (holds === 0) settle();
  };
  // Within a second however busy the page is, so a window kept busy still settles.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(idle, { timeout: 1000 });
  else setTimeout(idle, 0);
}

if (typeof document !== 'undefined') {
  const whenLoaded = () => {
    loaded = true;
    settleWhenIdle();
  };
  if (document.readyState === 'complete') whenLoaded();
  else window.addEventListener('load', whenLoaded, { once: true });
  window.addEventListener('pointerdown', settle, { once: true, capture: true });
  window.addEventListener('keydown', settle, { once: true, capture: true });
}

/**
 * Keep the window opening while its first data loads; call what it returns when that is in (once is
 * enough; more is harmless). Take it as the window's code loads, before the page can be idle.
 */
export function holdOpening(): () => void {
  holds += 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holds -= 1;
    settleWhenIdle();
  };
}

/**
 * How a thing arrives (its `data-motion`), decided once as it first appears: nothing while the window
 * is still opening, so it never starts moving later on. A notice that comes right after the show changed is simply
 * there, wherever it is said (engine/show-quiet.ts).
 */
export function useArrival<T extends string>(kind: T | null): T | undefined {
  const [arrival] = useState(() =>
    kind !== null && opened && (kind !== 'notice' || showQuiet()) ? kind : undefined,
  );
  return arrival;
}

/** The interface motion chosen in the Appearance window (Session 40), as the preload set it on <html>. */
function chosenMotion(): string | undefined {
  return typeof document === 'undefined' ? undefined : document.documentElement.dataset['interfaceMotion'];
}

/** Nothing in the interface moves: the computer asks for reduced motion, or interface motion is Off. */
export function motionOff(): boolean {
  return (typeof matchMedia === 'function' && matchMedia(REDUCED).matches) || chosenMotion() === 'off';
}

/*
 * Lively (Session 40): more moves, never on a show control, and none started while the show is changing: a
 * slide change, Next to the next item, a clear, anything the engine says changed in the last QUIET_MS. Since alpha.24
 * (the release lead's review of uimotion, MUST-1; a new install starts in Lively) all of it waits for a graphics chip
 * known to be there: without one Lively moves as Calm does (app.css names data-chip on every Lively rule, and the
 * preload's cross-fade asks the same). Streaming on a slow computer, Moving: Off and a hidden window, which also hold a
 * live look's touch, do not hold it.
 */
export { QUIET_MS };

/** What decides whether Lively moves now. */
export interface LivelyFacts {
  /** The interface motion chosen (data-interface-motion). */
  motion: string | undefined;
  /** Nothing moves: reduced motion, or Off (motionOff). */
  off: boolean;
  /** Whether Chromium draws with a graphics chip (data-chip: unknown until it has said). */
  chip: string | undefined;
  /** Milliseconds since the show last changed. */
  sinceShow: number;
}

/** Lively is chosen, the computer allows motion and has a graphics chip, and the show is quiet. */
export function livelyWith(f: LivelyFacts): boolean {
  return f.motion === 'lively' && !f.off && f.chip === 'yes' && f.sinceShow > QUIET_MS;
}

/** Lively moves now (livelyWith, as the page is). */
export function livelyNow(): boolean {
  return livelyWith({
    motion: chosenMotion(),
    off: motionOff(),
    chip: typeof document === 'undefined' ? undefined : document.documentElement.dataset['chip'],
    sinceShow: sinceShowChanged(),
  });
}

/**
 * Whether what `key` names arrives in Lively (a playlist just opened): for a moment after the key changes, once
 * the window has opened, while Lively is on and the show is quiet. Its cards take `data-lively="arrive"` and
 * their place as `--i` (app.css), one after another.
 */
export function useLivelyArrival(key: string | null): boolean {
  // Decided as it first draws and as the key changes (during render): nothing while the window is opening.
  const [seen, setSeen] = useState<{ key: string | null; arriving: boolean }>(() => ({
    key,
    arriving: key !== null && opened && livelyNow() && !operatorMotionOwned(),
  }));
  if (seen.key !== key)
    setSeen({ key, arriving: key !== null && opened && livelyNow() && !operatorMotionOwned() });
  useEffect(() => {
    if (!seen.arriving) return;
    const done = setTimeout(
      () => {
        setSeen((s) => ({ ...s, arriving: false }));
      },
      duration('dur-arrive') + 8 * duration('stagger-arrive') + 200,
    );
    let frame = 0;
    const check = () => {
      if (!livelyNow()) setSeen((s) => ({ ...s, arriving: false }));
      else frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => {
      clearTimeout(done);
      cancelAnimationFrame(frame);
    };
  }, [seen]);
  return seen.arriving && seen.key === key;
}

/**
 * Glide `el` from where `from` was to where it is now (Lively, Session 40): a tab's underline, a chosen row's
 * highlight. Only a transform, over --dur-glide on --ease-glide; nothing when Lively is not on or the show is
 * changing.
 */
export function glideFrom(el: HTMLElement | null, from: DOMRect | null): void {
  if (operatorMotionOwned()) return;
  if (!el || !from || !livelyNow()) return;
  const to = el.getBoundingClientRect();
  if (to.width === 0 || to.height === 0) return;
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  animateMotion(
    el,
    [
      {
        transformOrigin: '0 0',
        transform: `translate(${String(dx)}px, ${String(dy)}px) scale(${String(sx)}, ${String(sy)})`,
      },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    { duration: duration('dur-glide'), easing: easing('ease-glide') },
  );
}

/** Neither a show control nor anything carrying one or an output picture can be a motion target. */
export function motionTargetSafe(node: HTMLElement): boolean {
  return (
    node.isConnected &&
    node.closest('[data-show-control], body.output, [data-a11y-picture]') === null &&
    node.querySelector('[data-show-control], [data-a11y-picture]') === null
  );
}

const movingNodes = new WeakMap<HTMLElement, () => void>();

/**
 * A bounded JavaScript animation in the existing motion system. Recheck before every paint, and settle before a
 * pointer or key can use a moving list. The guard owns only this animation, never an output's animations.
 */
export function animateMotion(
  node: HTMLElement,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
  {
    allowed = () => document.documentElement.dataset['opened'] !== undefined && livelyNow(),
    scope = null,
    done = () => undefined,
    lease,
  }: { allowed?: () => boolean; scope?: HTMLElement | null; done?: () => void; lease?: FoldMotionLease } = {},
): Animation | null {
  // A stale caller cannot retarget another operation's animation or read its DOM.
  if (lease && !lease.current()) return null;
  if (operatorMotionOwned()) {
    done();
    return null;
  }
  movingNodes.get(node)?.();
  if (lease && !lease.current()) return null;
  const held = () => scope?.matches(':hover, :focus-within') === true;
  const current = () => !lease || lease.current();
  const safe = () =>
    current() &&
    !motionOff() &&
    current() &&
    allowed() &&
    current() &&
    motionTargetSafe(node) &&
    current() &&
    !held();
  if (!safe() || Number(options.duration) <= 0) {
    if (lease && !lease.current()) return null;
    done();
    return null;
  }
  if (lease && !lease.current()) return null;
  const animation = node.animate(frames, options);
  let frame: number | null = null;
  let ended = false;
  // Platform callbacks may synchronously finish this operation between adjacent statements.
  const isEnded = (): boolean => ended;
  let unregister: () => void = () => undefined;
  const events = ['pointerenter', 'pointerdown', 'focusin', 'scroll', 'dragstart'] as const;
  const finish = () => {
    if (isEnded()) return;
    ended = true;
    if (frame !== null) cancelAnimationFrame(frame);
    else if (!lease) cancelAnimationFrame(0);
    if (movingNodes.get(node) === stop) movingNodes.delete(node);
    for (const event of events) scope?.removeEventListener(event, stop, true);
    unregister();
    done();
  };
  const stop = () => {
    if (isEnded()) return;
    if (lease) {
      try {
        animation.cancel();
      } finally {
        finish();
      }
    } else {
      animation.cancel();
      finish();
    }
  };
  const check = () => {
    if (isEnded()) return;
    if (lease && !lease.current()) {
      stop();
      return;
    }
    if (lease) frame = null;
    if (!safe()) stop();
    else if (!isEnded() && (!lease || lease.current())) {
      frame = requestAnimationFrame(check);
      if (isEnded() || (lease && !lease.current())) cancelAnimationFrame(frame);
    }
  };
  void animation.finished.then(finish, finish);
  // The platform call can synchronously supersede this lease. Never replace a newer target's registration.
  if (lease && !lease.current()) {
    stop();
    return null;
  }
  movingNodes.set(node, stop);
  if (lease) unregister = lease.own(stop);
  if (isEnded()) return null;
  for (const event of events) {
    if (isEnded() || (lease && !lease.current())) break;
    scope?.addEventListener(event, stop, true);
    if (isEnded() || (lease && !lease.current())) scope?.removeEventListener(event, stop, true);
  }
  if (isEnded() || (lease && !lease.current())) {
    stop();
    return null;
  }
  frame = requestAnimationFrame(check);
  if (isEnded() || (lease && !lease.current())) cancelAnimationFrame(frame);
  return animation;
}

/**
 * A stationary, inert edge acknowledges an edit. Retargets the old Up/Down effect, including its chipless feedback,
 * without translating the row's show button. New membership effects use the newer motion's chip gate.
 */
export function settleRow(row: HTMLElement, legacy = false): void {
  if (operatorMotionOwned()) return;
  if (row.closest('[data-show-control], body.output, [data-a11y-picture]') !== null) return;
  const mode = chosenMotion();
  const allowed = () =>
    document.documentElement.dataset['opened'] !== undefined &&
    chosenMotion() === mode &&
    (legacy || (sinceShowChanged() > QUIET_MS && document.documentElement.dataset['chip'] === 'yes'));
  if (motionOff() || !allowed()) return;
  const mark = document.createElement('span');
  mark.setAttribute('aria-hidden', 'true');
  mark.inert = true;
  mark.dataset['structureFeedback'] = 'settle';
  mark.className = 'pointer-events-none absolute inset-0 rounded-md border border-accent';
  row.append(mark);
  animateMotion(
    mark,
    [{ opacity: mode === 'calm' ? 0.12 : 0.24 }, { opacity: 0 }],
    {
      duration: duration('dur-move'),
      easing: easing('ease-out'),
    },
    { allowed, done: () => mark.remove() },
  );
}

/** A token's value, as app.css sets it on the page. */
function tokenText(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}

/** A duration token in milliseconds (--dur-move: 180ms). */
export function duration(name: string): number {
  const text = tokenText(name);
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n)) return 0;
  return text.endsWith('ms') ? n : n * 1000;
}

/** A number token (--lively-time: 1.25), or 1 when there is none. */
export function tokenNumber(name: string): number {
  const n = Number.parseFloat(tokenText(name));
  return Number.isFinite(n) ? n : 1;
}

/** An easing token (--ease-out). */
export function easing(name: string): string {
  return tokenText(name) || 'ease-out';
}

/**
 * A list's chosen row: its highlight glides from the row chosen before (Lively, Session 40). A highlight drawn
 * like the row's own (`look`, its classes) moves from `from` to `to` by transform alone, under the rows, while the
 * list holds `data-gliding` (app.css keeps the row's own highlight back till it arrives); then it goes. The list
 * is the highlight's frame (position: relative).
 */
export function glideHighlight(
  list: HTMLElement | null,
  from: DOMRect | null,
  to: HTMLElement | null,
  look: string,
): void {
  if (operatorMotionOwned()) return;
  if (!list || !from || !to || !livelyNow()) return;
  const frame = list.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  if (end.height === 0 || Math.abs(from.top - end.top) < 1) return;
  const mark = document.createElement('span');
  mark.setAttribute('aria-hidden', 'true');
  mark.className = look;
  // It brings no rail of its own (alpha.28 UI pass): the row it glides to has its rail there at once (ui/movement/motion.css,
  // the d-row hook), so a gliding one was a second rail (a28-review-ui #5).
  mark.classList.remove('d-row');
  Object.assign(mark.style, {
    position: 'absolute',
    zIndex: '-1',
    pointerEvents: 'none',
    left: `${String(end.left - frame.left + list.scrollLeft)}px`,
    top: `${String(end.top - frame.top + list.scrollTop)}px`,
    width: `${String(end.width)}px`,
    height: `${String(end.height)}px`,
  });
  list.dataset['gliding'] = '';
  list.prepend(mark);
  const done = () => {
    mark.remove();
    delete list.dataset['gliding'];
  };
  animateMotion(
    mark,
    [
      {
        transform: `translateY(${String(from.top - end.top)}px) scaleY(${String(from.height / end.height)})`,
        transformOrigin: '0 0',
      },
      { transform: 'none', transformOrigin: '0 0' },
    ],
    { duration: duration('dur-glide'), easing: easing('ease-glide') },
    { done },
  );
}

/*
 * Leaving. When a dialog, a menu or a notice goes, React removes it at once; a copy of it then plays
 * its exit where it was (`data-leaving` in app.css, about 70% of its entrance) and goes. The copy is
 * drawn in a closed shadow root under an inert, aria-hidden host: it can't take the focus, be read
 * out, be clicked, block the show's keys (useKeymap looks for aria-modal in the page, which can't see
 * into it), or be found by anything querying the page.
 */

export type Leaving = 'dialog' | 'sheet' | 'pop' | 'notice' | 'fold' | 'fold-lively';

/**
 * Where a section's folded insides leave (alpha.24, ui/panels/fold.ts): over their column on its own background, so the
 * sections moved up under them show only as the copy goes, and clipped to the column's scrolling part (never over
 * the layer bar or LIVE's block); under the window's overlays.
 */
export interface LeavingPlace {
  clip: string;
  background: string;
  /**
   * A sheet that leaves as a fold's fade (any sheet useSheetMotion moves, in Calm: ui/panels/structure-motion.ts) still leaves
   * at a sheet's pace: its copy says so (data-leaving-pace), and the rule that takes it is keyed on that, never a test
   * id (structure-motion.css).
   */
  pace?: 'sheet';
}

/** A section's copy sits just over the column, under menus, notices and dialogs. */
const FOLD_LAYER = 5;
/** Longer than anything goes back into its button, or a card into its page (motion/showpieces/pour.ts). */
const FOLDS_MOST_MS = 700;

/** Every custom property the page's styles set somewhere (its tokens), found as the copy's sheets are made. */
const tokens = new Set<string>();

/** A selector list's selectors, split at its own commas (never at those inside brackets). */
function selectorsOf(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(part.trim());
      part = '';
    } else part += ch;
  }
  if (part.trim() !== '') out.push(part.trim());
  return out;
}

/**
 * A selector list without its :host parts (none left: one that matches nothing). A copy's shadow root takes the page's
 * styles, and Tailwind's `:root, :host { --color-* }` would set the default appearance's colours on its host, over the
 * appearance <html> carries (lead 2's hands-on pass of uilook, problem 1): without them the host inherits the window's.
 */
export function hostless(selector: string): string {
  const kept = selectorsOf(selector).filter((s) => !/:host\b/u.test(s));
  return kept.length > 0 ? kept.join(', ') : ':not(*)';
}

/*
 * A copy draws in the window's look too (alpha.24, lead 2's item 3; the re-reviews of uimotion 198f182cb MUST-1 (b) and
 * a34c0d0cb NOTE-4). A look's rules key on <html> (B · Depth: `:root[data-window-look='depth']`, styles/look-depth.css)
 * and on what the thing copied sat in (a column's `[data-zone]`, LIVE's sections `[data-testid='live-rest'] > div > *`),
 * and a shadow root's rules see neither: in Depth a fold's copy drew flat buttons, 8 px with an edge, and square corners
 * on its rounded row (lead 2's hands-on pass of uilook, row 28). So the copy's host carries what the looks key on in
 * <html> and the copy's rules take <html>'s part as the host's (inCopy); the copy is drawn in a frame of the node's
 * ancestors that draws nothing (frameLike); and a fold's copy takes its row's corners (sharedCorners).
 */

/**
 * What the window's looks key on in <html>'s own attributes, which a copy's host carries: B · Depth's look and its base,
 * and the buttons' keys hidden while Help is off (help/help.css: opacity alone; the release lead's review of copylook
 * ee108ee50, SHOULD-1: a leaving dialog showed its Save key), and the appearance itself. Never the interface motion's
 * (data-interface-motion, data-chip, data-opened), so no rule that moves anything comes alive in a copy.
 */
export const LOOK_KEYS: readonly string[] = [
  'data-window-look',
  'data-base',
  'data-keys-hidden',
  'data-appearance',
  // What the colour is made of (styles/glass-material.css).
  'data-material',
  'data-key-tone',
  // alpha.28 UI pass: the Layout, which every Layout rule keys on (styles/layouts.css and each area layout file).
  'data-layout',
  // Approved Console geometry/paints must survive a leaving copy just like density.
  'data-arrangement',
];

/**
 * What a copy's frame never carries of the ancestors it stands for: their ids, classes and styles (it draws nothing),
 * and every attribute an arrival keys on (src/renderer/src/ui/drawing/copy-look.test.ts), so nothing starts moving in a copy.
 */
export const FRAME_DROPS: readonly string[] = [
  'data-show-control',
  'id',
  'class',
  'style',
  'data-motion',
  'data-lively',
  'data-fold',
  'data-floating',
  'data-lighting',
  'data-console-motion',
  'data-console-pointer',
  'data-hand31',
  'data-operator-skeleton',
  'data-phase',
  'data-moves30',
  'data-console-private',
  'data-console-button',
  'data-console-shine',
  'data-console-ring',
  'data-console-work',
  'data-console-magnetic-face',
  'data-console-band',
  'data-skeleton-cloud',
  'data-skeleton-wipe',
  'data-skeleton-face',
  'data-work-light',
  'data-words',
  'data-still31',
  'data-opens-window',
  'data-fold-chevron',
  'data-variant',
  'data-moves',
  'data-going',
  'data-waiting',
  'data-known',
];

/** The attribute a copy and its frame carry a test id as (and the copy's rules name): nothing querying test ids finds them. */
const COPY_TESTID = 'data-copy-testid';
/** A copy's frame: drawing nothing, its pseudo-elements neither (the copy's sheet says so). */
const FRAME = 'data-leaving-frame';
const HTML_NS = 'http://www.w3.org/1999/xhtml';

/** Where the run of attribute selectors from `from` ends (`[a][b="c"]`), quotes and escapes kept whole. */
function attributesEnd(text: string, from: number): number {
  let at = from;
  while (text[at] === '[') {
    let quote = '';
    let i = at + 1;
    for (; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\\') i += 1;
      else if (quote !== '') {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ']') break;
    }
    if (i >= text.length) return at;
    at = i + 1;
  }
  return at;
}

/**
 * <html>'s part of each selector as the copy's host's (`:root[data-base="light"] .x` → `:host([data-base="light"]) .x`),
 * where it starts a selector and is attributes the looks key on alone; any other (the interface motion's, a `:not()`, a
 * pseudo-class, one inside brackets) is left as it is, and matches nothing in a copy, as before.
 */
// Exact approved Console paint scope only. Never generalize this to arbitrary html/root predicates:
// interface-motion and other root state must remain absent from a leaving copy.
const CONSOLE_COPY_ROOT =
  /^html(\[data-arrangement=(?:"console"|'console')\](?:\[data-window-look=(?:"depth"|'depth')\])?\[data-appearance\])/u;

function rootAsHost(selector: string): string {
  let out = '';
  let depth = 0;
  let quote = '';
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i] ?? '';
    if (ch === '\\') {
      out += ch + (selector[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (quote !== '') {
      if (ch === quote) quote = '';
      out += ch;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (depth === 0 && selector.startsWith('html', i) && /^$|[\s,>+~]/u.test(selector[i - 1] ?? '')) {
      const consoleRoot = CONSOLE_COPY_ROOT.exec(selector.slice(i));
      if (consoleRoot && /^$|[\s,>+~]/u.test(selector[i + consoleRoot[0].length] ?? '')) {
        out += `:host(${consoleRoot[1] ?? ''})`;
        i += consoleRoot[0].length - 1;
        continue;
      }
    } else if (depth === 0 && selector.startsWith(':root', i) && /^$|[\s,>+~]/u.test(selector[i - 1] ?? '')) {
      const end = attributesEnd(selector, i + 5);
      const compound = selector.slice(i + 5, end);
      const keys = [...compound.matchAll(/\[\s*([\w-]+)/gu)].map((m) => m[1] ?? '');
      if (
        compound !== '' &&
        !/[\w:.#-]/u.test(selector[end] ?? '') &&
        keys.every((k) => LOOK_KEYS.includes(k))
      ) {
        out += `:host(${compound})`;
        i = end - 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/** A test id named by a selector, never one inside an escaped class name. */
const TESTID = /(?<!\\)\[(\s*)data-testid(?=[\s\]=~|^$*])/gu;

/**
 * A page rule's selector as a copy's shadow root takes it: no :host parts (hostless); <html>'s part, where a look keys on
 * it, as the host's (rootAsHost); and its test ids as the copy and its frame carry them.
 */
export function inCopy(selector: string): string {
  return rootAsHost(hostless(selector)).replace(TESTID, `[$1${COPY_TESTID}`);
}

/** A copy's four corners. */
export interface Corners {
  topLeft: string;
  topRight: string;
  bottomRight: string;
  bottomLeft: string;
}

/** The corners of `frame` (its radii) that `box` shares, within a pixel; '' where it does not. */
export function sharedCorners(
  box: { top: number; right: number; bottom: number; left: number },
  frame: { top: number; right: number; bottom: number; left: number },
  radii: Corners,
): Corners {
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  const top = near(box.top, frame.top);
  const bottom = near(box.bottom, frame.bottom);
  const left = near(box.left, frame.left);
  const right = near(box.right, frame.right);
  return {
    topLeft: top && left ? radii.topLeft : '',
    topRight: top && right ? radii.topRight : '',
    bottomRight: bottom && right ? radii.bottomRight : '',
    bottomLeft: bottom && left ? radii.bottomLeft : '',
  };
}

/**
 * A fold's copy is drawn on the background of what painted it around the node (ui/panels/fold.ts, backgroundOf): where the
 * node's box meets that one's corners, it takes their radii (Depth's rounded rows); none when the node painted it.
 */
function cornersFor(node: Element, box: DOMRect, background: string): Corners | null {
  for (let at: Element | null = node; at && at !== document.body; at = at.parentElement) {
    const st = getComputedStyle(at);
    if (st.backgroundColor !== background) continue;
    if (at === node) return null;
    return sharedCorners(box, at.getBoundingClientRect(), {
      topLeft: st.borderTopLeftRadius,
      topRight: st.borderTopRightRadius,
      bottomRight: st.borderBottomRightRadius,
      bottomLeft: st.borderBottomLeftRadius,
    });
  }
  return null;
}

/**
 * One of the node's ancestors as part of a copy's frame: its tag and attributes (a test id as the copy's rules name it),
 * so a look's rules about it reach the copy inside; drawing nothing (display: contents), moving nothing.
 */
function frameLike(el: Element): HTMLElement {
  const tag = el.namespaceURI === HTML_NS && !el.localName.includes('-') ? el.localName : 'div';
  const frame = document.createElement(tag);
  for (const { name, value } of el.attributes)
    if (!FRAME_DROPS.includes(name) && !name.startsWith('on'))
      frame.setAttribute(name === 'data-testid' ? COPY_TESTID : name, value);
  frame.setAttribute(FRAME, '');
  frame.style.setProperty('display', 'contents', 'important');
  frame.style.setProperty('animation', 'none', 'important');
  frame.style.setProperty('transition', 'none', 'important');
  return frame;
}

/** What a selector has that inCopy changes. */
const CHANGED_IN_COPY = /:root|:host|html\[|data-testid/u;
/**
 * Every style rule of these, however deep in layers and groups, as a copy's shadow root takes it (inCopy), and the
 * custom properties it sets; a step for each, so that they can be made a few at a time.
 */
function* forCopy(rules: CSSRuleList): Generator<void, void> {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      const { selectorText, style } = rule;
      if (CHANGED_IN_COPY.test(selectorText)) {
        const kept = inCopy(selectorText);
        if (kept !== selectorText) rule.selectorText = kept;
      }
      for (let i = 0; i < style.length; i++) {
        const name = style.item(i);
        if (name.startsWith('--')) tokens.add(name);
      }
      yield;
    }
    if ('cssRules' in rule) yield* forCopy((rule as CSSGroupingRule).cssRules);
  }
}

/** Each of the page's sheets for its copies, made once, and what is still to be made of it. */
const copied = new WeakMap<CSSStyleSheet, { sheet: CSSStyleSheet; left: Generator<void, void> }>();
function copiedSheet(from: CSSStyleSheet) {
  const had = copied.get(from);
  if (had) return had;
  const sheet = new CSSStyleSheet();
  try {
    sheet.replaceSync(wordsOf(from));
  } catch {
    // A style sheet from elsewhere can't be read; Drashti has none.
  }
  // The copy draws in the window's own appearance, never the default one's (hostless), and in its look (inCopy).
  const made = { sheet, left: forCopy(sheet.cssRules) };
  copied.set(from, made);
  return made;
}

/** A copy's frame draws nothing, nor its pseudo-elements (Depth's ring of the ground over a column's corners is one). */
let frameSheet: CSSStyleSheet | null = null;

/** The page's own styles, for the copy's shadow root: what of them is not ready yet is made now. */
function pageStyles(): CSSStyleSheet[] {
  if (!frameSheet) {
    frameSheet = new CSSStyleSheet();
    frameSheet.insertRule(`[${FRAME}]::before, [${FRAME}]::after { content: none !important; }`, 0);
  }
  const made = [...document.styleSheets].map(copiedSheet);
  for (const { left } of made) while (!left.next().done);
  return [...made.map(({ sheet }) => sheet), frameSheet];
}

/** So many rules are made ready in one go: a few milliseconds on an old computer. */
const RULES_A_GO = 100;
/**
 * The styles of what leaves, made ready before anything does (alpha.33): they were made in the press that closed the first
 * window, list or panel, and all of them again in the first one after another sheet had come. `rest` waits until nobody is
 * at work; `gone`: the window has let go of it.
 */
export async function readyToLeave(rest: () => Promise<void>, gone: () => boolean): Promise<void> {
  for (const from of [...document.styleSheets]) {
    await rest();
    if (gone()) return;
    const { left } = copiedSheet(from);
    for (let n = 1; !left.next().done; n++) {
      if (n % RULES_A_GO !== 0) continue;
      await rest();
      if (gone()) return;
    }
  }
}

/**
 * A copy's canvases show what their originals show (lead 2's item 12): cloneNode copies a canvas's size but not what is
 * drawn on it, so a fold's copy showed level meters and pictures blank for its 0.2 s. Each copied canvas (at the same
 * place in both lists) is drawn once with its original's picture as it is now; an empty one, or one that cannot be read
 * (a canvas a worker draws), is left as it is. How many it drew.
 */
export function copyCanvases(originals: readonly Element[], copies: readonly Element[]): number {
  let drawn = 0;
  originals.forEach((from, i) => {
    const to = copies[i];
    if (from.localName !== 'canvas' || to?.localName !== 'canvas') return;
    const source = from as HTMLCanvasElement;
    if (source.width === 0 || source.height === 0) return;
    try {
      const pen = (to as HTMLCanvasElement).getContext('2d');
      if (!pen) return;
      pen.drawImage(source, 0, 0);
      drawn += 1;
    } catch {
      // Not to be read: it stays blank in the copy, as before.
    }
  });
  return drawn;
}

/** Play `node`'s exit as a copy, where it is now. Call it just before React removes the node. */
export function leave(
  node: Element | null,
  kind: Leaving,
  place?: LeavingPlace,
  lease?: FoldMotionLease,
  /** It goes back into what it came out of (motion/showpieces/pour.ts): the copy is played by that, in place of its own exit. */
  folds?: Folding31 | null,
): void {
  if (lease && !lease.current()) return;
  if (kind === 'notice' && node instanceof HTMLElement && leaveNotice31(node)) return;
  if (!folds && leaveOperatorPaint(node, kind)) return;
  if (!(node instanceof HTMLElement) || !node.isConnected || motionOff()) return;
  if (lease && !lease.current()) return;
  const box = node.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return;
  const seen = getComputedStyle(node);
  if (lease && !lease.current()) return;
  const privateSelector = `[${REPORT_PRIVATE_ATTR}]`;
  const privateCopy = node.closest(privateSelector) !== null || node.querySelector(privateSelector) !== null;
  const host = document.createElement('div');
  // The report collector sees this light-DOM host, while the painted copy stays in its closed root.
  if (privateCopy) host.setAttribute(REPORT_PRIVATE_ATTR, '');
  let guarding: number | null = null;
  let cap: ReturnType<typeof setTimeout> | null = null;
  let ended = false;
  let ownedCopy: HTMLElement | null = null;
  let animationEnd: ((event: AnimationEvent) => void) | null = null;
  let unregister: () => void = () => undefined;
  const ownedAnimations = lease ? new Set<Animation>() : null;
  const gone = () => {
    if (!lease) {
      // Keep the legacy exit's lifetime and timing unchanged when no owner was supplied.
      cancelAnimationFrame(guarding ?? 0);
      host.remove();
      return;
    }
    if (ended) return;
    ended = true;
    if (guarding !== null) cancelAnimationFrame(guarding);
    if (cap !== null) clearTimeout(cap);
    if (ownedCopy && animationEnd) ownedCopy.removeEventListener('animationend', animationEnd);
    let failed = false;
    let firstError: unknown;
    for (const animation of ownedAnimations ?? []) {
      try {
        if (animation.playState !== 'finished' && animation.playState !== 'idle') animation.cancel();
      } catch (error) {
        if (!failed) firstError = error;
        failed = true;
      }
    }
    ownedAnimations?.clear();
    host.remove();
    unregister();
    if (failed) throw firstError;
  };
  const current = () => !lease || (!ended && lease.current());
  if (lease) unregister = lease.own(gone);
  if (!current()) return;
  host.setAttribute('aria-hidden', 'true');
  host.inert = true;
  host.dataset['leavingHost'] = kind;
  // In its own layer when it has one, so a dialog that goes under Keep these screens? leaves under it too
  // (Session 51); otherwise over everything.
  const layer = Number.parseInt(seen.zIndex, 10);
  host.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${String(place ? FOLD_LAYER : Number.isNaN(layer) ? 70 : layer)}`;
  if (place) host.style.clipPath = place.clip;
  // The window's look (lead 2's item 3): what the looks key on in <html>, so the copy's rules that take <html>'s part as
  // the host's match as the page's match.
  for (const key of LOOK_KEYS) {
    const value = document.documentElement.getAttribute(key);
    if (value !== null) host.setAttribute(key, value);
  }
  // Where it was, the tokens it drew with: a colourful look's column has colours of its own ([data-zone], app.css),
  // which the host under <body> would not inherit (the Mac run of 9db112236: Sandalwood's copy took the window's panel
  // colour, not the right column's).
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.adoptedStyleSheets = pageStyles();
  const around = getComputedStyle(node.parentElement ?? document.documentElement);
  for (const name of tokens) {
    const value = around.getPropertyValue(name);
    if (value !== '') host.style.setProperty(name, value);
  }
  if (!current()) return;
  const copy = node.cloneNode(true) as HTMLElement;
  // Cloning can run a custom element's constructor before the new node is returned.
  if (!current()) return;
  ownedCopy = copy;
  // Where its scrolling parts were scrolled to (a copy starts at their tops): set again once it is drawn.
  const originals = [node, ...node.querySelectorAll('*')];
  if (!current()) return;
  const copies = [copy, ...copy.querySelectorAll('*')];
  if (!current()) return;
  const scrolled = originals.flatMap((el, i) => {
    const to = copies[i];
    return to && (el.scrollTop !== 0 || el.scrollLeft !== 0)
      ? [{ to, top: el.scrollTop, left: el.scrollLeft }]
      : [];
  });
  if (!current()) return;
  // What its canvases show, drawn on theirs (a clone's are blank).
  copyCanvases(originals, copies);
  if (!current()) return;
  for (const el of [copy, ...copy.querySelectorAll('*')]) {
    if (!current()) return;
    el.removeAttribute('id');
    if (!current()) return;
    // Its test id as the copy's rules name it (inCopy): a look's rules about it reach it, and no query of the page's
    // test ids finds it.
    const testId = el.getAttribute('data-testid');
    if (!current()) return;
    if (testId !== null) {
      el.removeAttribute('data-testid');
      if (!current()) return;
      el.setAttribute(COPY_TESTID, testId);
      if (!current()) return;
    }
    el.removeAttribute('data-motion');
    if (!current()) return;
    // Nor a structure's arrival (U11): a sheet leaving mid-arrival still says data-structure, and the rules that stop
    // an arrival (structure-motion.css: a show control in it, reduced motion, a pointer over it) would stop its exit.
    el.removeAttribute('data-structure');
  }
  if (!current()) return;
  // A picture of it, never a player: a copied video or sound never loads or plays, and a page in it never loads.
  for (const media of copy.querySelectorAll<HTMLMediaElement>('video, audio')) {
    if (!current()) return;
    media.removeAttribute('src');
    if (!current()) return;
    media.removeAttribute('autoplay');
    if (!current()) return;
    media.preload = 'none';
    if (!current()) return;
    for (const source of media.querySelectorAll('source')) {
      if (!current()) return;
      source.remove();
    }
  }
  if (!current()) return;
  for (const page of copy.querySelectorAll('iframe, webview, object, embed')) {
    if (!current()) return;
    page.remove();
  }
  if (!current()) return;
  const copyStyle = {
    position: 'fixed',
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
    margin: '0',
    translate: 'none',
    color: seen.color,
    fontFamily: seen.fontFamily,
    fontSize: seen.fontSize,
    lineHeight: seen.lineHeight,
    ...(place ? { backgroundColor: place.background, overflow: 'hidden' } : {}),
  };
  if (lease) {
    // Each style write may run a custom element's observed-attribute reaction.
    for (const [name, value] of Object.entries(copyStyle)) {
      if (!current()) return;
      Object.assign(copy.style, { [name]: value });
    }
  } else Object.assign(copy.style, copyStyle);
  if (!current()) return;
  // A fold's copy: the corners of the row it folds out of, where they meet (Depth's rows are rounded).
  const corners = place ? cornersFor(node, box, place.background) : null;
  if (!current()) return;
  if (corners) {
    if (corners.topLeft !== '') copy.style.borderTopLeftRadius = corners.topLeft;
    if (!current()) return;
    if (corners.topRight !== '') copy.style.borderTopRightRadius = corners.topRight;
    if (!current()) return;
    if (corners.bottomRight !== '') copy.style.borderBottomRightRadius = corners.bottomRight;
    if (!current()) return;
    if (corners.bottomLeft !== '') copy.style.borderBottomLeftRadius = corners.bottomLeft;
  }
  if (!current()) return;
  copy.dataset['leaving'] = folds ? 'folds' : kind;
  if (folds) copy.style.animation = 'none';
  if (!current()) return;
  if (place?.pace !== undefined) copy.dataset['leavingPace'] = place.pace;
  if (!current()) return;
  // Drawn inside a frame of the node's ancestors up to <body> (frameLike): a look's rules about the column, the zone and
  // the row it sat in reach it there as they reach it in the page.
  let outer: Element = copy;
  for (
    let at = node.parentElement;
    at && at !== document.body && at !== document.documentElement;
    at = at.parentElement
  ) {
    if (!current()) return;
    const frame = frameLike(at);
    frame.append(outer);
    outer = frame;
  }
  if (!current()) return;
  shadow.append(outer);
  if (!current()) return;
  document.body.append(host);
  if (!current()) {
    // A connection hook may have invalidated the lease before append completed.
    host.remove();
    return;
  }
  if (privateCopy) {
    const r = host.getBoundingClientRect();
    if (!(
      r.width > 0 &&
      r.height > 0 &&
      r.left <= 0 &&
      r.top <= 0 &&
      r.right >= innerWidth &&
      r.bottom >= innerHeight
    )) {
      // Not over the whole window: no copy at all. Through gone(), as any exit ends: a leased exit ends and lets its
      // owner go; without a lease it is the host's removal (no guard was started yet).
      gone();
      return;
    }
  }
  for (const { to, top, left } of scrolled) {
    if (!current()) return;
    to.scrollTop = top;
    to.scrollLeft = left;
  }
  if (!current()) return;
  if (lease && ownedAnimations) {
    // Only animations on this newly created copy itself, never a subtree or an unrelated node.
    for (const animation of copy.getAnimations()) {
      if (!current()) return;
      ownedAnimations.add(animation);
      const completed = () => {
        ownedAnimations.delete(animation);
      };
      void animation.finished.then(completed, completed);
    }
  }
  const guard = () => {
    if (!current()) {
      gone();
      return;
    }
    if (lease) guarding = null;
    if (!host.isConnected) {
      if (lease) gone();
      return;
    }
    if (motionOff() || (place && sinceShowChanged() <= QUIET_MS)) gone();
    else if (current()) {
      guarding = requestAnimationFrame(guard);
      if (!current()) cancelAnimationFrame(guarding);
    }
  };
  guarding = requestAnimationFrame(guard);
  if (!current()) {
    cancelAnimationFrame(guarding);
    return;
  }
  animationEnd = (e) => {
    if (!current()) {
      gone();
      return;
    }
    if (e.target === copy) gone();
  };
  copy.addEventListener('animationend', animationEnd);
  if (!current()) {
    copy.removeEventListener('animationend', animationEnd);
    return;
  }
  folds?.(copy, gone);
  // In case its animation never runs (a hidden window): never longer than its exit and a little (Lively's longer).
  cap = setTimeout(gone, folds ? FOLDS_MOST_MS : duration('dur-exit') * tokenNumber('lively-time') + 200);
  if (!current()) clearTimeout(cap);
}

/** An element that plays its exit when it goes: give it this ref. `folds`: how it goes back into its button, asked then. */
export function useLeaving<T extends HTMLElement>(
  kind: Leaving,
  folds?: (node: T) => Folding31 | null,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const back = useRef(folds);
  useLayoutEffect(() => {
    // Its root element stays the same while it is open.
    const node = ref.current;
    const asks = back.current;
    return () => {
      leave(node, kind, undefined, undefined, node && asks?.(node));
    };
  }, [kind]);
  return ref;
}

/*
 * A row moving Up or Down (a playlist item): the list is drawn in its new order at once, then each
 * row that moved slides from where it was to where it is, over --dur-move.
 */

/** Where each row is inside its scroller: scrolling is never mistaken for a membership change. */
export function rowTops(list: HTMLElement | null, attribute: string): Map<string, number> {
  const tops = new Map<string, number>();
  for (const row of list?.querySelectorAll<HTMLElement>(`[${attribute}]`) ?? [])
    tops.set(row.getAttribute(attribute) ?? '', row.getBoundingClientRect().top + (list?.scrollTop ?? 0));
  return tops;
}

/** An overflow that clips what is drawn past a box's inside edge (every value but visible). */
const CLIPS = new Set(['hidden', 'clip', 'auto', 'scroll']);

/**
 * What can be seen of `list`, top to bottom: its own box, cut at the inside edge of every box around it that clips
 * what overflows it, and by the window (U13: PresentationList's <ul> is inside a TabPanel that can scroll too, and the
 * window alone let a row the panel cut off glide or take an edge nobody saw).
 */
function seenOf(list: HTMLElement): { top: number; bottom: number } {
  const view = list.getBoundingClientRect();
  let top = Math.max(view.top, 0);
  let bottom = Math.min(view.bottom, innerHeight);
  for (let around = list.parentElement; around; around = around.parentElement) {
    if (!CLIPS.has(getComputedStyle(around).overflowY)) continue;
    const inside = around.getBoundingClientRect().top + around.clientTop;
    top = Math.max(top, inside);
    bottom = Math.min(bottom, inside + around.clientHeight);
  }
  return { top, bottom };
}

/**
 * Quiet, idle library rows glide into their final layout. Show rows and lists in use acknowledge the edit with a
 * stationary edge instead: the final hit boxes are in place immediately and no show target travels under a pointer.
 */
export function slideRows(list: HTMLElement | null, attribute: string, before: Map<string, number>): void {
  if (operatorMotionOwned()) return;
  if (!list || motionOff()) return;
  const allowed = () => document.documentElement.dataset['opened'] !== undefined && livelyNow();
  // Only what the operator can see of the list moves or takes an edge (review N5): removing one row of a long playlist
  // acknowledges the rows in view, not every row after it with an edge, an animation and a frame loop of its own.
  const { top, bottom } = seenOf(list);
  for (const row of list.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
    const was = before.get(row.getAttribute(attribute) ?? '');
    if (was === undefined) continue;
    const box = row.getBoundingClientRect();
    const by = was - box.top - list.scrollTop;
    if (Math.abs(by) < 1) continue;
    // Out of view where it was and where it is now.
    if (Math.min(box.top, box.top + by) >= bottom || Math.max(box.bottom, box.bottom + by) <= top) continue;
    if (
      !allowed() ||
      !motionTargetSafe(row) ||
      list.matches(':hover, :focus-within') ||
      Math.abs(by) > innerHeight / 3
    ) {
      settleRow(row);
      continue;
    }
    animateMotion(
      row,
      [{ transform: `translateY(${String(by)}px)` }, { transform: 'none' }],
      {
        duration: duration('dur-move'),
        easing: easing('ease-out'),
      },
      { allowed, scope: list },
    );
  }
}
