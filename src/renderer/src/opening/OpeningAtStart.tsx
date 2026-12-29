import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  OPENING_START_HOLD_MS,
  type OpeningEnd,
  type OpeningFigures,
  type OpeningPlan,
} from '../../../shared/wallpapers/opening';
import {
  afterCoverFrame,
  openingHolds,
  type StartFacts,
  waitToBeSeen,
  windowMayStart,
} from './opening-order';
import { OpeningPlayer } from './OpeningPlayer';

/*
 * The opening as Drashti starts (Session 55, shared/wallpapers/opening.ts): asked for once as the operator window opens
 * (the main process decides whether it plays), over the whole window while that starts underneath, in Pro and Simple Mode
 * alike (opening-order.ts). Any key ends it at once: the main process keeps that key from the show and says so here. A
 * click or a tap ends it at once too, and lands on nothing beneath: the cover stays, unseen, until the button or the
 * finger is up and its click has come.
 *
 * On a Mac with one display, a show screen restored over the whole window before the window was ever on screen
 * (alpha.28, a-openshown): the main process says so with its plan (`unseen`), and it holds, preparing neither its photo
 * nor its sound, until the window is on screen (opening:shown), OPENING_UNSEEN_HOLD_MS at most. A Mac never counts such a
 * window as shown, and a sound made in it stayed silent (CI's Mac, P10). Its other wait then counts from there.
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

export function OpeningAtStart({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<OpeningPlan | null>(null);
  const [state, setState] = useState<'playing' | 'shield' | 'over'>('playing');
  /** It has drawn its first frame over the window. */
  const [covered, setCovered] = useState(false);
  const [windowOpened, setWindowOpened] = useState(false);
  /** It has held for OPENING_START_HOLD_MS (the window's limit). */
  const [startWaitedOut, setStartWaitedOut] = useState(false);
  /** The window is covered from its start and not yet on screen (OPENING_UNSEEN_HOLD_MS at most): a-openshown. */
  const [windowUnseen, setWindowUnseen] = useState(false);
  const seenUp = useRef(false);
  const playing = useRef(false);
  const dismissed = useRef(false);
  const end = useRef<(how: OpeningEnd) => void>(() => undefined);
  /** For the log (openingFiguresSchema): when the main process said it plays, and when its photo was up. */
  const askedAt = useRef(0);
  const upAt = useRef<number | null>(null);
  useEffect(() => {
    let live = true;
    // Listened for before it is asked, so a word that comes with the answer is never missed.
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
      askedAt.current = performance.now();
      if (dismissed.current) {
        end.current('key');
        return;
      }
      setWindowUnseen(p.unseen === true && !seenUp.current);
      setPlan(p);
    });
    return () => {
      live = false;
      offShown();
    };
  }, []);
  const facts: StartFacts = {
    plan: plan ? 'plays' : state === 'over' ? 'none' : 'asking',
    covered,
    windowOpened,
    startWaitedOut,
    windowUnseen,
    ended: state !== 'playing',
  };
  const mountApp = windowMayStart(facts);
  const held = openingHolds(facts);
  useEffect(() => {
    end.current = (how) => {
      if (!playing.current) return;
      playing.current = false;
      const at = upAt.current;
      const figures: OpeningFigures = {
        upMs: at === null ? null : at - askedAt.current,
        stoodMs: at === null ? null : performance.now() - at,
        releasedBy: startWaitedOut && !windowOpened ? 'limit' : 'ready',
      };
      // Ended while it held, none.
      void window.drashti.opening.ended(how, held ? undefined : figures);
      setState(how === 'click' ? 'shield' : 'over');
    };
  });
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
  // Covered from its start, it waits for the window to be on screen OPENING_UNSEEN_HOLD_MS at most, then as at any start.
  useEffect(() => {
    if (!plan) return;
    return waitToBeSeen(windowUnseen, () => {
      setWindowUnseen(false);
    });
  }, [plan, windowUnseen]);
  // Counted from when the window is on screen (at once, unless it was covered from its start).
  useEffect(() => {
    if (!plan || windowUnseen) return;
    const limit = setTimeout(() => {
      setStartWaitedOut(true);
    }, OPENING_START_HOLD_MS);
    return () => {
      clearTimeout(limit);
    };
  }, [plan, windowUnseen]);
  // The window underneath has opened: its controls drawn with their first data, the page then idle (ui/movement/motion.ts).
  useEffect(() => {
    if (!plan) return;
    const root = document.documentElement;
    const watch = new MutationObserver(look);
    function look() {
      if (!root.hasAttribute('data-opened')) return;
      watch.disconnect();
      setWindowOpened(true);
    }
    watch.observe(root, { attributes: true, attributeFilter: ['data-opened'] });
    look();
    return () => {
      watch.disconnect();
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

  if (!plan || state === 'over') return <>{mountApp && children}</>;
  const cover = createPortal(
    <div
      data-testid="opening-start"
      data-state={state}
      className="fixed inset-0 z-[1000]"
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
          held={held}
          prepare={!windowUnseen}
          // A press lands on the cover, which stays, never on the picture, which that press takes away: Chromium gives no
          // click for that, so the cover stayed, unseen, 400 ms more over the window and took the next press (alpha.31).
          className="pointer-events-none absolute inset-0"
          onUp={() => {
            upAt.current ??= performance.now();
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
