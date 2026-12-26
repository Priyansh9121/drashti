import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  OPENING_HOLD_MS,
  OPENING_START_HOLD_MS,
  openingTimesOf,
  type OpeningEnd,
  type OpeningFigures,
  type OpeningPlan,
} from '../../../shared/wallpapers/opening';
import { subscribeReducedMotion } from '../motion/policy';
import { BUILD31, buildWindow31, endBuild31 } from '../motion/showpieces/window-build';
import { cx } from '../ui/drawing/cx';
import { motionOff } from '../ui/movement/motion';
import { type OpeningFrame, openingFigures } from './opening-figures';
import {
  afterCoverFrame,
  type FrameWatch,
  openingHolds,
  openingPrepares,
  releasedBy,
  stillAfterHold,
  type StartFacts,
  waitToBeSeen,
  watchFrame,
  windowMayStart,
  windowWarms,
} from './opening-order';
import { OpeningPlayer } from './OpeningPlayer';
import './opening-start.css';

/*
 * The opening as Drashti starts (Session 55, shared/wallpapers/opening.ts): asked for once as the operator window opens (the main
 * process decides whether it plays), over the whole window while the window finishes starting underneath it, in Pro
 * and Simple Mode alike. Any key ends it at once: the main process keeps that key from the show and says so here. A
 * click or a tap ends it at once too, and lands on nothing beneath: the opening stays, unseen, until the button or the
 * finger is up and its click has come. It never moves while the hall's screens are still getting ready (their warm-up
 * waits for frames on time): it holds, still, on its warm field (alpha.28: never black), until the main process says they have all drawn, and plays still if that
 * takes longer than OPENING_HOLD_MS.
 *
 * The window starts underneath as soon as the opening's field covers it (Session 57, item 6; opening-order.ts), and
 * the opening holds, still, until the window has opened (its controls drawn with their first data, the page then
 * idle: ui/movement/motion.ts), so its two seconds run with nothing starting under them: on CI's Mac the window's start had
 * taken the main thread for a second at a time while it moved. And until the window's own GPU warm-up is over
 * (Session 58: its LIVE picture's, render/warm-up/WarmUp.tsx), so its two seconds never share the GPU with it: on CI's Mac
 * the GPU was still making that warm-up's pipelines, every window waiting, as the opening moved. That hold is
 * OPENING_START_HOLD_MS at most, and then it moves as it would.
 *
 * As its photo clears, the window underneath builds itself (alpha.31, motion/showpieces/window-build.ts: with nothing live, in
 * Lively, on a computer that draws fast enough). From the moment that begins, half the photo gone and the window's keys
 * in sight, a press is the window's own: it lands on what is under the pointer, and takes the rest of the photo away.
 *
 * On a Mac with one display, a show screen restored over the whole window before the window was ever on screen
 * (alpha.28, a-openshown): the main process says so with its plan (`unseen`), and it holds, still, preparing neither
 * its photo nor its sound, until the window is on screen (opening:shown), OPENING_UNSEEN_HOLD_MS at most. A Mac never
 * counts such a window as shown, and a sound made in it stayed silent (CI's Mac, P10). Its other waits then count from
 * there.
 */

/**
 * The page's warm first frame has done its work (alpha.28, preload/opening-start.ts): the opening's own field covers the
 * window, or none plays. The body's own colour is the page's again.
 */
function startMarkOff(): void {
  const root = document.documentElement;
  if (root.dataset['openingStart'] === undefined) return;
  delete root.dataset['openingStart'];
  for (const property of [
    'background-color',
    'background-image',
    'background-position',
    'background-size',
    'background-repeat',
    'background-attachment',
  ])
    root.style.removeProperty(property);
}

/** Asked once a page (StrictMode's second effect, or a window loaded again, is told no by the main process anyway). */
let asked: Promise<OpeningPlan | null> | null = null;

/** Whether the window underneath has opened: its controls drawn with their first data, the page then idle (ui/movement/motion.ts). */
const windowOpen = () => document.documentElement.hasAttribute('data-opened');

/**
 * Whether the window's own GPU warm-up still draws: its LIVE picture's (render/warm-up/WarmUp.tsx, there from when the window
 * starts until it is over), but for one that waits for a hall screen's and for this opening's end (opening-order.ts).
 */
const windowWarming = () =>
  windowWarms(
    Array.from(document.querySelectorAll('[data-testid="live-preview"] [data-warm-up]'), (el) =>
      el.getAttribute('data-warm-up'),
    ),
  );

// Allow regular frames on slow displays and reject the long gaps caused by loading the operator window.
const OPENING_FRAME_BUDGET_MS = 50;
/**
 * Frames in a row within that budget before it moves once the window's own warm-up was seen (Session 58): its start's
 * last chores come a few frames after it (the LIVE picture's first Scene, the Lower Thirds studio's fonts two frames
 * on: CI's Mac drew one frame of 115-560 ms for them, 40-125 ms after the warm-up ended). With none, one, as before.
 */
const OPENING_STEADY_FRAMES = 4;

export function OpeningAtStart({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<OpeningPlan | null>(null);
  const [state, setState] = useState<'playing' | 'shield' | 'over'>('playing');
  /** Waiting for the hall's screens to draw (the plan's hold). */
  const [screensWarming, setScreensWarming] = useState(false);
  /** Its field has drawn its first frame over the window. */
  const [covered, setCovered] = useState(false);
  const [windowFrameReady, setWindowFrameReady] = useState(false);
  /** It has held for OPENING_HOLD_MS (the screens' limit). */
  const [waitedOut, setWaitedOut] = useState(false);
  /** It has held for OPENING_START_HOLD_MS (the window's limit). */
  const [startWaitedOut, setStartWaitedOut] = useState(false);
  /** The window is covered from its start and not yet on screen (OPENING_UNSEEN_HOLD_MS at most): a-openshown. */
  const [windowUnseen, setWindowUnseen] = useState(false);
  const screensUp = useRef(false);
  const seenUp = useRef(false);
  const warming = useRef(false);
  const playing = useRef(false);
  const dismissed = useRef(false);
  /** The window builds itself as the photo clears: not asked yet, or whether it does; and since it began, it takes the presses. */
  const builds = useRef<boolean | null>(null);
  const [handed, setHanded] = useState(false);
  const end = useRef<(how: OpeningEnd) => void>(() => undefined);
  /**
   * Its figures for the log (Session 58, opening-figures.ts): when the main process said it plays, when it might move
   * and what let it go (on the page's clock), and each frame it then drew until its end.
   */
  const figures = useRef<{
    askedAt: number;
    releasedAt: number | null;
    releasedBy: OpeningFigures['releasedBy'];
    frames: OpeningFrame[];
  }>({ askedAt: 0, releasedAt: null, releasedBy: 'ready', frames: [] });
  useEffect(() => {
    let live = true;
    // Listened for before it is asked, so a word that comes with the answer is never missed.
    const off = window.drashti.opening.onScreens(() => {
      screensUp.current = true;
      setScreensWarming(false);
    });
    const offShown = window.drashti.opening.onShown(() => {
      seenUp.current = true;
      setWindowUnseen(false);
    });
    asked ??= window.drashti.opening.atStart().catch(() => null);
    void asked.then((p) => {
      if (!live) return;
      asked = Promise.resolve(null);
      if (!p) {
        setState('over');
        return;
      }
      playing.current = true;
      figures.current.askedAt = performance.now();
      if (dismissed.current) {
        end.current('key');
        return;
      }
      setScreensWarming(p.hold === true && !screensUp.current);
      setWindowUnseen(p.unseen === true && !seenUp.current);
      setPlan(p);
    });
    return () => {
      live = false;
      off();
      offShown();
    };
  }, []);
  useEffect(() => {
    end.current = (how) => {
      if (!playing.current) return;
      playing.current = false;
      // With its figures once it might have moved (ended while it held, none).
      const f = figures.current;
      void window.drashti.opening.ended(
        how,
        f.releasedAt === null
          ? undefined
          : openingFigures(f.frames, {
              askedAt: f.askedAt,
              releasedAt: f.releasedAt,
              releasedBy: f.releasedBy,
              end: openingTimesOf(plan ?? {}).end,
            }),
      );
      if (how === 'key') endBuild31();
      // The window has that press itself by then: nothing is left for the cover to take.
      setState(how === 'click' && !handed ? 'shield' : 'over');
    };
  });
  useEffect(() => {
    if (!handed) return;
    const press = () => {
      end.current('click');
    };
    window.addEventListener('pointerdown', press, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
    };
  }, [handed]);
  // A key, from the main process (which kept it from the show).
  useEffect(
    () =>
      window.drashti.opening.onEnd(() => {
        if (playing.current) end.current('key');
        else dismissed.current = true;
      }),
    [],
  );
  // And here, should one reach the page all the same: taken before the window's own keys (they listen as it rises),
  // with its repeats and its release, so the show never hears it.
  useEffect(() => {
    if (!plan) return;
    let held: string | null = null;
    const keep = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const down = (e: KeyboardEvent) => {
      if (playing.current) {
        held = e.code;
        keep(e);
        end.current('key');
      } else if (held !== null && e.code === held) {
        // Its repeats are kept; pressed again, it is the show's.
        if (e.repeat) keep(e);
        else held = null;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (held === null || e.code !== held) return;
      held = null;
      keep(e);
    };
    window.addEventListener('keydown', down, { capture: true });
    window.addEventListener('keyup', up, { capture: true });
    return () => {
      window.removeEventListener('keydown', down, { capture: true });
      window.removeEventListener('keyup', up, { capture: true });
    };
  }, [plan]);
  // Gone while playing (the window locked, say): said ended, so the keys are the show's again.
  useEffect(
    () => () => {
      end.current('itself');
    },
    [],
  );
  // Still with reduced motion or Interface motion Off, as it starts, or as soon as either comes on while it plays.
  const [still, setStill] = useState(motionOff);
  useEffect(() => {
    warming.current = screensWarming;
  });
  // Covered from its start, it waits for the window to be on screen OPENING_UNSEEN_HOLD_MS at most, then as before.
  useEffect(() => {
    if (!plan) return;
    return waitToBeSeen(windowUnseen, () => {
      setWindowUnseen(false);
    });
  }, [plan, windowUnseen]);
  // Its hand-off holds for the screens OPENING_HOLD_MS at most; not drawn by then, it plays still (and stays still
  // should they draw while it plays). For the window underneath, OPENING_START_HOLD_MS.
  // Both count from when the window is on screen (at once, unless it was covered from its start).
  useEffect(() => {
    if (!plan || windowUnseen) return;
    const wait = setTimeout(() => {
      setWaitedOut(true);
      if (stillAfterHold({ waitedOut: true, screensWarming: warming.current })) setStill(true);
    }, OPENING_HOLD_MS);
    const start = setTimeout(() => {
      setStartWaitedOut(true);
    }, OPENING_START_HOLD_MS);
    return () => {
      clearTimeout(wait);
      clearTimeout(start);
    };
  }, [plan, windowUnseen]);
  // The opened attribute can arrive before the window has caught up with painting, and its own GPU warm-up goes on
  // after it. Hold still until that is over and across any long gaps that follow. The window's limit above caps this
  // wait; it begins once the screens have drawn (or their limit came), so the frames are read just before it moves.
  useEffect(() => {
    if (!plan || !covered || state !== 'playing' || startWaitedOut || windowFrameReady) return;
    if (screensWarming && !waitedOut) return;
    // Its frames are read once the window is on screen.
    if (windowUnseen) return;
    let watched: FrameWatch = { previous: null, steady: 0, warmedUp: false };
    let frame = 0;
    const sample = (at: number) => {
      // Its frames while it warms up are the warm-up's (on time between the pipelines the GPU makes for it), and while
      // fonts load (the studio's, after the warm-up) a frame that lays them out may come long.
      const next = watchFrame(
        watched,
        {
          at,
          now: performance.now(),
          warming: windowWarming(),
          fontsLoading: document.fonts.status !== 'loaded',
        },
        OPENING_FRAME_BUDGET_MS,
        OPENING_STEADY_FRAMES,
      );
      if (next.ready) {
        setWindowFrameReady(true);
        return;
      }
      watched = next;
      frame = requestAnimationFrame(sample);
    };
    const watch = new MutationObserver(begin);
    function begin() {
      if (!windowOpen()) return;
      watch.disconnect();
      frame = requestAnimationFrame(sample);
    }
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-opened'] });
    begin();
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [covered, plan, screensWarming, startWaitedOut, state, waitedOut, windowFrameReady, windowUnseen]);
  useEffect(() => {
    if (!plan) return;
    const check = () => {
      if (motionOff()) setStill(true);
    };
    const leave = subscribeReducedMotion(check);
    const chosen = new MutationObserver(check);
    chosen.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-interface-motion'],
    });
    return () => {
      leave();
      chosen.disconnect();
    };
  }, [plan]);
  // Its warm field covers the window (or no opening plays): the page's own colours from here.
  useEffect(() => {
    if (covered || state !== 'playing') startMarkOff();
  }, [covered, state]);
  // The cover is mounted. Give it a frame before starting the window underneath when one is available.
  useEffect(() => {
    if (!plan || state !== 'playing') return;
    return afterCoverFrame(() => setCovered(true));
  }, [plan, state]);

  const facts: StartFacts = {
    plan: plan ? 'plays' : state === 'over' ? 'none' : 'asking',
    covered,
    screensWarming,
    windowOpened: windowOpen(),
    windowFrameReady,
    windowWarming: windowWarming(),
    waitedOut,
    startWaitedOut,
    windowUnseen,
    ended: state !== 'playing',
  };
  const mountApp = windowMayStart(facts);
  const held = openingHolds(facts);
  // When it might move, and what let it go, for its figures.
  useLayoutEffect(() => {
    if (!plan || held || state !== 'playing' || figures.current.releasedAt !== null) return;
    figures.current.releasedAt = performance.now();
    figures.current.releasedBy = releasedBy(facts);
  });
  if (!plan || state === 'over') return <>{mountApp && children}</>;
  const cover = createPortal(
    <div
      data-testid="opening-start"
      data-state={state}
      className={cx('fixed inset-0 z-[1000]', handed && 'pointer-events-none')}
      onPointerDown={(e) => {
        e.preventDefault();
        end.current('click');
      }}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      // The click that ended it stops here; a tap's click may come late or not at all.
      onClick={() => {
        setState('over');
      }}
      onPointerUp={() => {
        setTimeout(() => {
          setState('over');
        }, 400);
      }}
      onPointerCancel={() => {
        setState('over');
      }}
    >
      {state === 'playing' && (
        <OpeningPlayer
          plan={plan}
          still={still}
          held={held}
          prepare={openingPrepares({ windowUnseen })}
          // A press lands on the cover, which stays, never on the picture, which that press takes away: Chromium gives no
          // click for that, so the cover stayed, unseen, 400 ms more over the window and took the next press (alpha.31).
          className="pointer-events-none absolute inset-0"
          // The window starts under its warm field, which stays until the photo is ready.
          coverWhilePreparing
          onFrame={(frame) => {
            figures.current.frames.push(frame);
            const clearing = (frame.progress ?? 0) - openingTimesOf(plan).fadeOut.start;
            if (held || still || clearing <= 0) return;
            builds.current ??= buildWindow31(Math.max(0, BUILD31.into - clearing));
            if (builds.current && clearing >= BUILD31.into) setHanded(true);
          }}
          onDone={() => {
            end.current('itself');
          }}
        />
      )}
    </div>,
    document.body,
  );
  return (
    <>
      {mountApp && children}
      {cover}
    </>
  );
}
