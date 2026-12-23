import { OPENING_UNSEEN_HOLD_MS } from '../../../shared/opening';
import type { CapabilityProfile } from '../../../shared/capability-profile';
import type { ScreensSnapshot } from '../../../shared/screens';

/*
 * Drashti's start in the operator window with the opening over it (Session 57, item 6: the opening starts on time and
 * runs its exact two seconds, smoothly, on Mac and Windows; the window under it is usable no later than before): what
 * may happen when, decided here from what the window knows, so a unit test can hold the order (OpeningAtStart.tsx
 * follows it).
 *
 * The window underneath starts as soon as the opening's black covers it, never later: its controls, its first data
 * and its first drawing are the heaviest work of the start (on CI's Mac they took the main thread for a second at a
 * time). The opening holds, black, until that is done (the window has opened), and until the hall's screens have
 * drawn, as before. The window can still miss frames after it reports that it opened. Give it a short frame interval
 * before the animation so the first visible frame starts near the start of the timeline.
 *
 * And until the window's own GPU warm-up is over (Session 58, C4: Q57-32): its LIVE picture draws every kind of the
 * show's drawing, unseen, as it starts (render/WarmUp.tsx), so the GPU makes each "pipeline" before the show needs it,
 * and while the GPU makes one every window waits (100-600 ms each on CI's Mac, some twenty after the window had opened:
 * the opening's first move came 0.3-3 s late and it lost that much of its two seconds; on this Mac a few ms each, and
 * on a computer without a graphics chip none). Its two seconds then never share the GPU with it.
 *
 * But with a hall screen here (alpha.31): the LIVE picture's warm-up then waits for the hall's own, seconds on a slow
 * computer, and the opening held over the controls for all of it, 15 s at worst. So there the opening goes as soon as
 * the window is ready, and that warm-up begins only once the hall's is over and the opening gone (LivePreview.tsx):
 * its two seconds still never share the GPU with it. And on a weak computer with no hall screen too, where it takes
 * seconds: the owner's very old Intel Mac stood under its photo for all of it.
 *
 * Its two waits have their own limits: the screens' OPENING_HOLD_MS, then it plays still; the window's
 * OPENING_START_HOLD_MS (longer: the window's warm-up is over by its own limits before then, its cap and its last
 * step), then it goes on as it would.
 *
 * Since the owner's look at his third alpha.28 app (11 Dec ~23:54: "startup is very slow and coulnt see the photo"),
 * these waits hold its hand-off alone: its photo is prepared at once and it moves over it at once
 * (OpeningPlayer.tsx), and only its going into the window waits for them.
 */

/** What the operator window knows as Drashti starts. */
export interface StartFacts {
  /** The main process's answer: not yet, no opening, or it plays. */
  plan: 'asking' | 'none' | 'plays';
  /** The opening's black has drawn its first frame over the window. */
  covered: boolean;
  /** The hall's screens are still getting ready (the plan's hold, until they have all drawn). */
  screensWarming: boolean;
  /** The window underneath has opened: its controls drawn with their first data, the page then idle (ui/motion.ts). */
  windowOpened: boolean;
  /** The renderer has drawn frames in a row without a long gap after opening, its own GPU warm-up over, fonts idle. */
  windowFrameReady: boolean;
  /** The window's own GPU warm-up (its LIVE picture's, render/WarmUp.tsx) is still drawing. */
  windowWarming: boolean;
  /** It has held for OPENING_HOLD_MS: the screens' limit. */
  waitedOut: boolean;
  /** It has held for OPENING_START_HOLD_MS: the window's limit. */
  startWaitedOut: boolean;
  /**
   * The window was covered from its start and is not yet on screen (alpha.28, a-openshown: a Mac with one display, a
   * show screen restored over it; OPENING_UNSEEN_HOLD_MS at most). Always false otherwise.
   */
  windowUnseen: boolean;
  /** It ended: a key, a click, or by itself. */
  ended: boolean;
}

/**
 * Whether the opening's hand-off holds (it waits, whole, before going into the window): until the hall's screens have drawn (OPENING_HOLD_MS at most), and
 * until the window underneath has opened, its own GPU warm-up is over and its frames come on time (OPENING_START_HOLD_MS
 * at most).
 */
export function openingHolds(f: StartFacts): boolean {
  if (f.plan !== 'plays' || f.ended) return false;
  // Covered from its start: until the window is on screen, past every other limit (it has one of its own).
  if (f.windowUnseen) return true;
  const screens = f.screensWarming && !f.waitedOut;
  const starting = !f.startWaitedOut && (!f.windowOpened || f.windowWarming || !f.windowFrameReady);
  return screens || starting;
}

/** The LIVE picture's mark (data-warm-up) while its warm-up waits for a hall screen's, and then for the opening's end. */
export const LIVE_WAITS = 'waits';

/** Whether the window's own GPU warm-up holds the opening, from the LIVE picture's marks: not one that waits for it. */
export function windowWarms(marks: readonly (string | null)[]): boolean {
  return marks.some((mark) => mark !== null && mark !== LIVE_WAITS);
}

/** Whether one of this computer's own screens that warm up (never a stage screen) has its output window open. */
export function hallScreenHere(snapshot: ScreensSnapshot | null): boolean {
  if (!snapshot) return false;
  const here = snapshot.groups
    .filter((group) => group.role !== 'stage')
    .flatMap((group) => group.screens.filter((screen) => screen.nodeId === null).map((screen) => screen.id));
  return snapshot.status.some((status) => status.state === 'showing' && here.includes(status.screenId));
}

/** Whether the LIVE picture's warm-up waits for the opening's end, and not the opening for it (see the top). */
export function liveWarmsUpAfter(snapshot: ScreensSnapshot | null, computer: CapabilityProfile): boolean {
  return computer !== 'capable' || hallScreenHere(snapshot);
}

/** Once no opening is over the window (its cover, on the page's body: OpeningAtStart.tsx); at once where none is. */
export function openingGone(): Promise<void> {
  const gone = () => document.querySelector('[data-testid="opening-start"]') === null;
  if (gone()) return Promise.resolve();
  return new Promise((resolve) => {
    const watch = new MutationObserver(() => {
      if (!gone()) return;
      watch.disconnect();
      resolve();
    });
    watch.observe(document.body, { childList: true });
  });
}

/** What let it go, for its figures: everything it waits for ready, or a limit with something still not. */
export function releasedBy(f: StartFacts): 'ready' | 'limit' {
  return f.screensWarming || !f.windowOpened || f.windowWarming || !f.windowFrameReady ? 'limit' : 'ready';
}

/**
 * Its watch of the window's frames before it moves: when the last frame began, how many in a row came on time, and
 * whether the window's own GPU warm-up was seen drawing.
 */
export interface FrameWatch {
  previous: number | null;
  steady: number;
  warmedUp: boolean;
}

/**
 * The watch after one more frame of the window (Session 58): `at` when the frame began, `now` when it is read (ms, the
 * page's clock), `warming` while the window's own GPU warm-up still draws and `fontsLoading` while its fonts load (its
 * frames then are theirs, and the frame that lays the fonts out may come long). A frame counts when it began within
 * `budget` of the one before and is read within `budget` of its start; a busy, late or long one starts the count again.
 * Ready at the first frame on time, as before Session 58; once a warm-up was seen, at `afterWarmUp` in a row, for what
 * comes just after it (the LIVE picture's first Scene, the studio's fonts two frames on).
 */
export function watchFrame(
  w: FrameWatch,
  f: { at: number; now: number; warming: boolean; fontsLoading: boolean },
  budget: number,
  afterWarmUp: number,
): FrameWatch & { ready: boolean } {
  const warmedUp = w.warmedUp || f.warming;
  if (f.warming || f.fontsLoading) return { previous: null, steady: 0, warmedUp, ready: false };
  const onTime = w.previous !== null && f.at - w.previous <= budget && f.now - f.at <= budget;
  const steady = onTime ? w.steady + 1 : 0;
  return { previous: f.at, steady, warmedUp, ready: steady >= (warmedUp ? afterWarmUp : 1) };
}

/** Whether the window underneath may start (the App mounts): at once with no opening, else once its black covers it. */
export function windowMayStart(f: StartFacts): boolean {
  return f.plan === 'none' || f.ended || (f.plan === 'plays' && f.covered);
}

/**
 * Whether it may prepare its photo and sound: at once, so the photo is up as the window opens (the owner, 11 Dec
 * ~23:54: "startup is very slow and coulnt see the photo"; it waited for the hall's screens before), and, covered from
 * its start, once the window is on screen, so its sound is made in a window on screen (a Mac's covered window left it
 * silent: P10).
 */
export function openingPrepares(f: Pick<StartFacts, 'windowUnseen'>): boolean {
  return !f.windowUnseen;
}

/**
 * Covered from its start, wait for the window to be on screen OPENING_UNSEEN_HOLD_MS at most: `over` then, and it
 * plays as at any start. Not covered, no timer at all. Returns what stops waiting (the window came on screen first).
 */
export function waitToBeSeen(
  unseen: boolean,
  over: () => void,
  limitMs: number = OPENING_UNSEEN_HOLD_MS,
): () => void {
  if (!unseen) return () => undefined;
  const limit = setTimeout(over, limitMs);
  return () => {
    clearTimeout(limit);
  };
}

/** Whether it plays still once it moves: the hall's screens had not drawn within OPENING_HOLD_MS. */
export function stillAfterHold(f: Pick<StartFacts, 'waitedOut' | 'screensWarming'>): boolean {
  return f.waitedOut && f.screensWarming;
}

/**
 * How long waiting for its photo may still hold the opening up before the lamp lights in its place (ms, from now), or
 * null for no limit yet: while something else holds it, the photo holds nothing up, and the window starting underneath
 * can keep the page busy for longer than the limit (CI's Mac, Session 57).
 */
export function photoWait(held: boolean, limitMs: number): number | null {
  return held ? null : limitMs;
}

/** Start the app underneath the opening once the black cover can draw. */
export function afterCoverFrame(covered: () => void): () => void {
  let waiting = true;
  const cancel = () => {
    waiting = false;
    cancelAnimationFrame(frame);
    clearTimeout(limit);
  };
  const ready = () => {
    if (!waiting) return;
    cancel();
    covered();
  };
  const frame = requestAnimationFrame(ready);
  // A minimized or covered window can stop getting frames. The black cover is already mounted.
  const limit = setTimeout(ready, 100);
  return cancel;
}
