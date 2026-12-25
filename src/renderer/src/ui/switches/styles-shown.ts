import { useSyncExternalStore, type ComponentType } from 'react';
import {
  switchStyleOf,
  type DrawnSwitch,
  type SwitchStyle,
} from '../../../../shared/appearance/switches/switches';
import type { FaceProps } from './SwitchFace';
import type { Drawing } from './kit';

/*
 * Which switches this window draws (alpha.31), for Toggle.tsx. Plain needs nothing more; each of the others is a file of
 * its own that comes when it is chosen, or when the Appearance window shows them all. Until it has come its room is kept
 * and empty; should it never come, and in a contrast theme, the switches are Plain.
 */

const DRAWINGS: Readonly<Record<DrawnSwitch, () => Promise<{ default: Drawing }>>> = {
  ink: () => import('./ink'),
  'snow-globe': () => import('./snow-globe'),
  mercury: () => import('./mercury'),
  'dot-lamps': () => import('./dot-lamps'),
  'rolling-stone': () => import('./rolling-stone'),
  tide: () => import('./tide'),
  neon: () => import('./neon'),
  'power-core': () => import('./power-core'),
  'paper-crane': () => import('./paper-crane'),
  daybreak: () => import('./daybreak'),
  'sleepy-ball': () => import('./sleepy-ball'),
};

interface SwitchesShown {
  style: SwitchStyle;
  /** What it is drawn with has come. */
  ready: boolean;
  /** Null for Plain and Glass, which are styles alone, and while a drawing is on its way. */
  drawn: { Face: ComponentType<FaceProps>; drawing: Drawing } | null;
  dark: boolean;
  /** Screen px per window px. */
  dpr: number;
}
const PLAIN: SwitchesShown = { style: 'plain', ready: true, drawn: null, dark: true, dpr: 1 };

const loaded = new Map<SwitchStyle, SwitchesShown['drawn']>();
const failed = new Set<SwitchStyle>();
const asked = new Set<SwitchStyle>();
const listeners = new Set<() => void>();
let shown = PLAIN;
let stop: (() => void) | null = null;

/** Bring a style's drawing in, once. */
export function bringSwitches(style: SwitchStyle): void {
  if (style === 'plain' || asked.has(style)) return;
  asked.add(style);
  const come =
    style === 'glass'
      ? import('./glass.css').then(() => null)
      : Promise.all([import('./SwitchFace'), DRAWINGS[style]()]).then(([face, drawing]) => ({
          Face: face.SwitchFace,
          drawing: drawing.default,
        }));
  come.then(
    (drawn) => {
      loaded.set(style, drawn);
      changed();
    },
    () => {
      failed.add(style);
      changed();
    },
  );
}

/** One style as it can be drawn now, wherever it is shown. */
export const switchesNow = (style: SwitchStyle): SwitchesShown => ({
  ...shown,
  style: failed.has(style) ? 'plain' : style,
  ready: style === 'plain' || failed.has(style) || loaded.has(style),
  drawn: loaded.get(style) ?? null,
});

function styleNow(): SwitchStyle {
  const contrast = window.matchMedia('(forced-colors: active)').matches;
  return contrast ? 'plain' : switchStyleOf(document.documentElement.dataset['switches']);
}
/** What this window's switches are now; the very same answer while nothing of it has changed. */
function read(): SwitchesShown {
  const dark = document.documentElement.dataset['base'] !== 'light';
  const next: SwitchesShown = { ...switchesNow(styleNow()), dark, dpr: window.devicePixelRatio };
  const same = (Object.keys(next) as (keyof SwitchesShown)[]).every((key) => next[key] === shown[key]);
  return same ? shown : next;
}
function changed(): void {
  bringSwitches(styleNow());
  // A new answer every time, though this window's own style be the same: the cards of the Appearance window each wait for
  // another style's drawing, and are drawn again only when the answer is a new one.
  shown = { ...read() };
  for (const say of listeners) say();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!stop) {
    const seen = new MutationObserver(changed);
    seen.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-switches', 'data-base'],
    });
    const contrast = window.matchMedia('(forced-colors: active)');
    contrast.addEventListener('change', changed);
    // Another screen's sharpness, or a larger window: every switch is drawn again as sharp as it can be.
    window.addEventListener('resize', sharper);
    stop = () => {
      seen.disconnect();
      contrast.removeEventListener('change', changed);
      window.removeEventListener('resize', sharper);
    };
    changed();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stop?.();
    stop = null;
  };
}
function sharper(): void {
  if (window.devicePixelRatio !== shown.dpr) changed();
}

// Brought as the window is first idle, so the first switch a dialog shows is there with it.
if (typeof document !== 'undefined' && typeof requestIdleCallback === 'function')
  requestIdleCallback(() => {
    bringSwitches(switchStyleOf(document.documentElement.dataset['switches']));
  });

/** While no switch listens nothing keeps it up to date: it is read, so the first one shown is right in its first frame. */
export function switchesShown(): SwitchesShown {
  if (!stop) shown = read();
  return shown;
}
export const useSwitchesShown = (): SwitchesShown =>
  useSyncExternalStore(subscribe, switchesShown, () => PLAIN);
