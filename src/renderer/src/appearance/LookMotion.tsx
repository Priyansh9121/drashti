import { useEffect, useRef, useState } from 'react';
import type { MotionKind } from '../../../shared/appearance/appearances';
import { HEADER_MOTIONS, MOTION_KINDS } from '../../../shared/appearance/appearances';
import { movingNow, type MovingNow } from '../../../shared/appearance/moving';
import { useStream } from '../stream/stream-store';
import { duration, easing } from '../ui/motion';
import { followPace31 } from './light-pace31';

/*
 * A live appearance's moving touch (Session 60, the owner's Q60-36 (3), his motion safety rule "Yes, A" and Q60-45),
 * with the browser’s Web Animations API (transform and opacity only, started when a touch first moves).
 * Two layers, both decoration only (aria-hidden, inert, no pointer events, gone in forced colours):
 * one behind everything in the header (its words, its controls and LIVE's panel stay on top, still), one over the
 * band (which carries no words). The header's touch draws only in the header's colours and the look's touch colour,
 * which rules.ts measures with the header's words and controls (measureMoving), so no word ever loses its contrast.
 * Nothing here is ever on the screens in the hall, the stream, nodes or phones: only the operator window (Pro Mode
 * and Simple Mode) draws it.
 *
 * It moves only when nothing holds it (shared/appearance/moving.ts): Moving: On, interface motion not Off and the
 * computer not set to reduce motion, a graphics chip known to be there, not streaming or recording on a slow
 * computer, the window opened settled and not hidden. Anything that holds it takes the layer away at once and the
 * header and band are as they always were; it comes back by itself, fading in. While anything is live, on air or
 * recorded, and for five minutes after, the light over a shiny bar rests where it is, its layer with it (light-pace31.ts).
 */

/** The touches each kind draws: how many, and where. */
const COUNTS: Readonly<Record<MotionKind, number>> = {
  drift: 1,
  shimmer: 1,
  sparkle: 3,
  glint: 1,
  glow: 1,
  petals: 5,
  puffs: 4,
  rain: 12,
  kites: 3,
  clouds: 3,
  light: 0,
  blaze: 0,
  sweep: 1,
};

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
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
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

/*
 * Each kind's animations, started on its touches. Only whole `transform` and `opacity` properties,
 * so the graphics chip moves them without the page drawing again.
 */
function animateKind(kind: MotionKind, touches: HTMLElement[]): Running[] {
  const fade = duration('dur-look-fade');
  const calm = easing('ease-look');
  const steady = easing('ease-look-steady');
  const stagger = duration('stagger-look');
  const all: Running[] = [];
  const each = (f: (el: HTMLElement, i: number) => Running) => {
    touches.forEach((el, i) => all.push(f(el, i)));
  };
  switch (kind) {
    case 'light': // both drawn behind the whole window (MovingLight31.tsx)
    case 'blaze':
      break;
    case 'sweep':
      // Once over the shiny bar, then nothing runs at all until the next: a resting light costs no frame.
      each((el) => passOver(el, calm));
      break;
    case 'drift':
      // The header's colours drift by one period (the header's width), round and round, after fading in.
      each((el) => animateTouch(el, { opacity: [0, 1], duration: fade, easing: calm }));
      each((el) =>
        animateTouch(el, {
          transform: ['translateX(0%)', 'translateX(-33.333%)'],
          duration: duration('dur-look-drift'),
          easing: steady,
          iterations: Infinity,
        }),
      );
      break;
    case 'shimmer':
    case 'glint':
      // A light passes along the band, then rests: the first quarter of each turn sweeps, the rest waits.
      each((el) =>
        animateTouch(el, {
          transform: [
            'translateX(-100%)',
            'translateX(700%)',
            'translateX(700%)',
            'translateX(700%)',
            'translateX(700%)',
          ],
          opacity: [0, 1, 0, 0, 0],
          duration: duration(kind === 'shimmer' ? 'dur-look-shimmer' : 'dur-look-glint'),
          easing: calm,
          iterations: Infinity,
        }),
      );
      break;
    case 'sparkle':
      each((el, i) =>
        animateTouch(el, {
          opacity: [0, 1, 0, 0],
          transform: ['scale(0.6)', 'scale(1)', 'scale(0.6)', 'scale(0.6)'],
          duration: duration('dur-look-sparkle'),
          delay: i * stagger,
          easing: calm,
          iterations: Infinity,
        }),
      );
      break;
    case 'glow':
      each((el) =>
        animateTouch(el, {
          opacity: [0.35, 0.95, 0.35],
          duration: duration('dur-look-glow'),
          easing: calm,
          iterations: Infinity,
        }),
      );
      break;
    case 'petals':
      each((el, i) =>
        animateTouch(el, {
          transform: ['translate(0px, -24px) rotate(0deg)', 'translate(48px, 64px) rotate(160deg)'],
          opacity: [0, 0.9, 0.9, 0],
          duration: duration('dur-look-petal'),
          delay: i * stagger,
          easing: steady,
          iterations: Infinity,
        }),
      );
      break;
    case 'puffs':
      each((el, i) =>
        animateTouch(el, {
          transform: ['translateX(-10vw) scale(0.7)', 'translateX(30vw) scale(1.1)'],
          opacity: [0, 0.8, 0],
          duration: duration('dur-look-puff'),
          delay: i * stagger,
          easing: calm,
          iterations: Infinity,
        }),
      );
      break;
    case 'rain':
      each((el, i) =>
        animateTouch(el, {
          transform: ['translateY(-24px)', 'translateY(64px)'],
          opacity: [0, 0.7, 0],
          duration: duration('dur-look-rain'),
          delay: (i * stagger) / 6,
          easing: steady,
          iterations: Infinity,
        }),
      );
      break;
    case 'kites':
      each((el, i) =>
        animateTouch(el, {
          transform: [
            'translate(-8vw, 0px)',
            'translate(21vw, -5px)',
            'translate(50vw, 0px)',
            'translate(79vw, 5px)',
            'translate(108vw, 0px)',
          ],
          duration: duration('dur-look-kite'),
          delay: i * stagger * 3,
          easing: steady,
          iterations: Infinity,
        }),
      );
      break;
    case 'clouds':
      each((el, i) =>
        animateTouch(el, {
          transform: ['translateX(-20vw)', 'translateX(110vw)'],
          opacity: [0, 0.85, 0.85, 0],
          duration: duration('dur-look-cloud'),
          delay: i * stagger * 6,
          easing: steady,
          iterations: Infinity,
        }),
      );
      break;
  }
  return all;
}

/** The layer's touches, started as it mounts and taken away (reverted) as it goes. */
function Layer({ where, kinds }: { where: 'header' | 'band'; kinds: readonly MotionKind[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = kinds.join(' ');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const running: Running[] = [];
    for (const kind of key.split(' ') as MotionKind[]) {
      const touches = [...el.querySelectorAll<HTMLElement>(`[data-look-touch="${kind}"]`)];
      running.push(...animateKind(kind, touches));
    }
    return () => {
      for (const a of running) a.cancel();
    };
  }, [key]);
  // data-touch-layer, not data-look-motion: <html> carries data-look-motion (the shown look's motions, draw.ts).
  const layer = (
    <div
      ref={ref}
      aria-hidden="true"
      inert
      data-touch-layer={where}
      data-testid={`look-motion-${where}`}
      className="look-layer"
    >
      {kinds.flatMap((kind) =>
        Array.from({ length: COUNTS[kind] }, (_, i) => (
          <span
            key={`${kind}-${String(i)}`}
            data-look-touch={kind}
            className={`look-${kind}`}
            style={{ '--n': i } as never}
          />
        )),
      )}
    </div>
  );
  return where === 'header' ? layer : <div className="look-band-place">{layer}</div>;
}

/**
 * The moving touch for `where`: the header's (placed first inside the header, behind everything in it) or the band's
 * (placed just after the band). Nothing at all while it does not move.
 */
export function LookMotion({ where }: { where: 'header' | 'band' }) {
  const { now, look } = useLookMoving();
  const kinds = look.filter(
    (k) => k !== 'light' && k !== 'blaze' && HEADER_MOTIONS.includes(k) === (where === 'header'),
  );
  if (now !== 'moving' || kinds.length === 0) return null;
  return <Layer where={where} kinds={kinds} />;
}
