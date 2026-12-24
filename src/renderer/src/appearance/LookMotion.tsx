import { useEffect, useRef, useState } from 'react';
import type { MotionKind } from '../../../shared/appearance/appearances';
import { MOTION_KINDS } from '../../../shared/appearance/appearances';
import { movingNow, type MovingNow } from '../../../shared/appearance/moving';
import { useStream } from '../stream/stream-store';
import { usePageReducedMotion } from '../render/page-reduced-motion';
import { easing } from '../ui/motion';
import { followPace31 } from './light-pace31';

/*
 * A live appearance's moving touch (Session 60, the owner's Q60-36 (3), his motion safety rule "Yes, A" and Q60-45),
 * with the browser’s Web Animations API (transform and opacity only, started when a touch first moves).
 * One layer, decoration only (aria-hidden, inert, no pointer events, gone in forced colours), behind everything in the
 * header (its words, its controls and LIVE's panel stay on top, still): a soft white light that passes over the bar, as
 * strong as the colour's own words allow (`shn`, a31-approved-colours.test.ts), so no word ever loses its contrast.
 * Nothing here is ever on the screens in the hall, the stream, nodes or phones: only the operator window (Pro Mode
 * and Simple Mode) draws it.
 *
 * It moves only when nothing holds it (shared/appearance/moving.ts): Moving: On, interface motion not Off and the
 * computer not set to reduce motion, a graphics chip known to be there, not streaming or recording on a slow
 * computer, the window opened settled and not hidden. Anything that holds it takes the layer away at once and the
 * header is as it always was; it comes back by itself. While anything is live, on air or
 * recorded, and for five minutes after, the light over a shiny bar rests where it is, its layer with it (light-pace31.ts).
 */

/**
 * What <html> says (the preload sets it): the look's motions, Moving, interface motion, a slow computer, whether a
 * graphics chip is known to be there (only "yes" lets a touch move: unknown until Chromium has said), opened.
 */
interface RootFacts {
  look: readonly MotionKind[];
  on: boolean;
  interfaceOff: boolean;
  slow: boolean;
  chip: boolean;
  opened: boolean;
  visible: boolean;
  /** A computer that draws slowly, known once the window is idle (render/capability.ts): the lights behind it rest. */
  weak: boolean;
}

export function rootFacts(): RootFacts {
  const d = document.documentElement.dataset;
  return {
    look: (d['lookMotion'] ?? '')
      .split(' ')
      .filter((k): k is MotionKind => (MOTION_KINDS as readonly string[]).includes(k)),
    on: d['moving'] !== 'off',
    interfaceOff: d['interfaceMotion'] === 'off',
    slow: d['slow'] === 'true',
    chip: d['chip'] === 'yes',
    opened: d['opened'] !== undefined,
    visible: d['windowVisible'] !== 'no',
    weak: d['perf'] === 'light' || d['perf'] === 'minimal',
  };
}

function useRootFacts(): RootFacts {
  const [facts, setFacts] = useState(rootFacts);
  useEffect(() => {
    const seen = new MutationObserver(() => {
      setFacts((before) => {
        const now = rootFacts();
        return JSON.stringify(now) === JSON.stringify(before) ? before : now;
      });
    });
    seen.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'data-look-motion',
        'data-moving',
        'data-interface-motion',
        'data-chip',
        'data-slow',
        'data-perf',
        'data-opened',
        'data-window-visible',
      ],
    });
    return () => {
      seen.disconnect();
    };
  }, []);
  return facts;
}

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const list = matchMedia(query);
    const changed = () => {
      setMatches(list.matches);
    };
    list.addEventListener('change', changed);
    return () => {
      list.removeEventListener('change', changed);
    };
  }, [query]);
  return matches;
}

function useHidden(): boolean {
  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden');
  useEffect(() => {
    const changed = () => {
      setHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', changed);
    return () => {
      document.removeEventListener('visibilitychange', changed);
    };
  }, []);
  return hidden;
}

/** Moving now, or what holds the touch still (shared/appearance/moving.ts), with the shown look's motions. */
export function useLookMoving(): { now: MovingNow; look: readonly MotionKind[]; weak: boolean } {
  const root = useRootFacts();
  const reduced = usePageReducedMotion();
  const forced = useMedia('(forced-colors: active)');
  const hidden = useHidden();
  const busy = useStream((s) =>
    s.status === null ? false : s.status.live.state !== 'off' || s.status.recording.state !== 'off',
  );
  const now = movingNow({
    look: root.look,
    on: root.on,
    interfaceOff: root.interfaceOff,
    reduced: reduced || forced,
    noGpu: !root.chip,
    busy,
    slow: root.slow,
    opened: root.opened,
    hidden: hidden || !root.visible,
  });
  return { now, look: root.look, weak: root.weak };
}

/** The light over a shiny bar: how long it takes to cross, and from one crossing to the next. */
const SWEEP_MS = 6500;
const SWEEP_REST_MS = 26_000;

type Running = Pick<Animation, 'cancel'>;

type TouchAnimation = KeyframeAnimationOptions & { transform?: string[]; opacity?: number[] };

/** Whole native properties, so every moving touch stays on the compositor. */
export function animateTouch(el: HTMLElement, { transform, opacity, ...options }: TouchAnimation): Animation {
  return el.animate(
    { ...(transform ? { transform } : {}), ...(opacity ? { opacity } : {}) },
    { fill: 'both', ...options },
  );
}

/**
 * The light over a shiny bar, once and again. While the show is on, and five minutes more, it stands where it is, and so
 * does the wait for the next: both go on from there.
 */
export function passOver(el: HTMLElement, ease: string): Running {
  let passing: Animation | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let left = SWEEP_REST_MS / 10;
  let since = 0;
  const wait = () => {
    since = performance.now();
    timer = setTimeout(() => {
      left = SWEEP_REST_MS;
      wait();
      passing = animateTouch(el, {
        transform: ['translateX(-100%)', 'translateX(300%)'],
        opacity: [0, 1, 1, 0],
        duration: SWEEP_MS,
        easing: ease,
      });
    }, left);
  };
  const leave = followPace31((pace) => {
    if (pace === 1) wait();
    else if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      left = Math.max(0, left - (performance.now() - since));
    }
    if (!passing || passing.playState === 'finished') return;
    if (pace === 0) passing.pause();
    else {
      passing.updatePlaybackRate(pace);
      if (passing.playState === 'paused') passing.play();
    }
  });
  return {
    cancel: () => {
      leave();
      clearTimeout(timer);
      passing?.cancel();
    },
  };
}

/** The light's layer: it runs from when it is there, and is taken away with it. */
function Layer() {
  const light = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!light.current) return;
    // Once over the bar, then nothing runs at all until the next: a resting light costs no frame.
    const passing = passOver(light.current, easing('ease-look'));
    return () => {
      passing.cancel();
    };
  }, []);
  // data-touch-layer, not data-look-motion: <html> carries data-look-motion (the shown look's motions, draw.ts).
  return (
    <div
      aria-hidden="true"
      inert
      data-touch-layer="header"
      data-testid="look-motion-header"
      className="look-layer"
    >
      <span ref={light} data-look-touch="sweep" className="look-sweep" />
    </div>
  );
}

/** The passing light, placed first inside the header, behind everything in it. Nothing at all while it does not move. */
export function LookMotion() {
  const { now, look } = useLookMoving();
  return now === 'moving' && look.includes('sweep') ? <Layer /> : null;
}
