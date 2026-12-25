/*
 * The engine's clock, as this page knows it. Drashti's own windows run on the
 * computer the engine runs on, so the offset is 0. A phone, tablet or browser
 * on the network estimates how far its clock is from the engine's
 * (src/renderer/src/web/feed.ts) and sets it here, so timers, the clock,
 * dissolves and video positions agree with the screens.
 *
 * Tests only (Session 26d): an output can be held at one moment, so two
 * screens can be compared pixel for pixel part-way through a transition. The
 * main process sends that only under a test switch, never in a packaged
 * Drashti.
 *
 * The GPU's warm-up (Session 27, WarmUp.tsx) pauses it too, while it draws
 * every transition part-way before the page first draws the show: what it
 * draws then stays still, so the GPU draws it once instead of at every frame.
 * A test's hold comes first.
 */

import { setWallAhead, SurelyOff, wallAhead } from '../../../../shared/messages-and-timers/wall-clock';

let offset = 0;
/** Whether the offset was learned from another computer; on the engine's own it only takes off what was set. */
let learned = false;
/** The moment held, or null for the real clock. */
let held: number | null = null;
/** The warm-up's pause: the moment it draws, or null. */
let paused: number | null = null;
const listeners = new Set<() => void>();
/** How many times the clock has jumped on this page (pip10: a swap held for its new pictures holds no more after one). */
let jumps = 0;
/**
 * How far its offset must move to be a jump (ms; pip10, review11): a node sets its clock again every 5 s whenever it has
 * moved more than 1 ms, and so small a resync must not end a swap held for its pictures.
 */
const OFFSET_JUMP_MS = 20;

/** This computer's clock less the page's own, which nobody can set: further apart than they were, the clock was set. */
// eslint-disable-next-line no-restricted-properties -- only how far apart the two are, never a time drawn
const apartNow = (): number => Date.now() - performance.now();
let apart = apartNow();
/** Drashti's own windows (its nodes' too): a clock that was set is not followed until the engine's word of it. */
let waits = false;
/** When a clock that was set was first seen here, by the page's own clock, no word of it come yet. */
let seenSet: number | null = null;
/** A step this long or longer (ms) is a clock that was set (main/engine/timers/clock-step.ts, CLOCK_STEP_MS). */
const CLOCK_SET_MS = 1000;
/** With no word from the engine for this long it is followed all the same (ms); a node asks Main every 5 s. */
const WORD_WITHIN_MS = 8000;
/**
 * On Windows each program's Date.now() goes on by the processor's ticks and looks at the computer's clock once a minute
 * (Chromium's time_win.cc, V8's time.cc): Main's word, or a node's, may come up to a minute before this page's clock
 * shows it was set, or up to a minute after; and a node then asks Main first.
 */
const SHOWN_LATE =
  (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent?.includes('Windows') ?? false;
const LATE_WORD_WITHIN_MS = 70_000;
/** What Main, or the node, has said this computer's clock was set by and this page's own does not show yet (ms): not taken off until it does. */
let unshown = 0;
const surely = new SurelyOff();

/**
 * This computer's clock, as far as the show is drawn by it. Set to another time while the show runs (alpha.31), it goes
 * on as it was until the engine's word of it, which says by how much, or that the computer slept (hearClock): so the
 * clock and the moved moments are taken in one step, and never is a picture drawn with one new and the other old.
 */
function computerNow(): number {
  const is = apartNow();
  // eslint-disable-next-line no-restricted-properties -- the page's own clock carries this computer's on while it waits
  const page = performance.now();
  if (waits && Math.abs(is - apart) >= CLOCK_SET_MS) {
    // What Main has said already is no news: taken off from here on, and nothing moves.
    if (Math.abs(is - apart - unshown) >= CLOCK_SET_MS) {
      seenSet ??= page;
      const within = SHOWN_LATE ? LATE_WORD_WITHIN_MS : WORD_WITHIN_MS;
      if (page - seenSet < within) return Math.round(page + apart);
      queueMicrotask(tellListeners);
    }
    offset -= unshown;
    unshown = 0;
  }
  apart = is;
  seenSet = null;
  // eslint-disable-next-line no-restricted-properties -- the engine's clock itself: this computer's, and (engineNow) how far Main's is from it
  return Date.now();
}

/** Drashti's own windows, which hear the engine at once: a clock that is set waits for its word (computerNow). */
export function waitForClockWord(): void {
  waits = true;
}

/** The engine's time now (ms since the epoch): the show's, which goes on as it was when Main's clock is set. */
export const engineNow = (): number => held ?? paused ?? computerNow() + offset;

/**
 * The engine's time at the frame being drawn (Session 27; the skills review's MOT-7): what the page's own
 * animations are timed by, so the words land in their place even on a screen that draws few
 * frames a second. The engine's time now, less how long ago this frame began by the page's own frame
 * clock; held, the moment held. Before, it was the page's start (performance.timeOrigin) plus the frame's
 * time, which can drift from the computer's clock over a long sabha.
 */
export function engineFrameNow(): number {
  if (held !== null) return held;
  if (paused !== null) return paused;
  const frame = Number(document.timeline.currentTime);
  if (!Number.isFinite(frame)) return engineNow();
  // eslint-disable-next-line no-restricted-properties -- how long ago this frame began, by the page's own frame clock: a length of time, not the time
  return engineNow() - Math.max(0, performance.now() - frame);
}

function tellListeners(): void {
  for (const listener of listeners) listener();
}

/** Whatever `change` does to the clock, one that moves the time drawn here is a jump. */
function changeClock(change: () => void): void {
  const by = computerNow() + offset;
  change();
  if (Math.abs(computerNow() + offset - by) > OFFSET_JUMP_MS) jumps += 1;
}

function takeComputersClock(): void {
  apart = apartNow();
  seenSet = null;
}

/**
 * What this computer's clock is said to have been set by, if this page's own does not show it yet; else 0. Told by how
 * far this page's is from the one it was said by (`off`), which nothing else puts as far apart.
 */
function notShown(said: number, off: number): number {
  const shows = Math.abs(apartNow() - apart) >= CLOCK_SET_MS;
  const late = SHOWN_LATE && !shows && Math.abs(off + said) < Math.abs(off);
  return late && Math.abs(said) >= CLOCK_SET_MS ? said : 0;
}

/**
 * How far the show's time is from this computer's clock, as learned from Main (a phone, a node). `at`: the time by the
 * node's own program as it said so to its window.
 */
export function setClockOffset(ms: number, at?: number): void {
  const is = Number.isFinite(ms) ? ms : 0;
  const set = apartNow() - apart;
  if (learned && is === offset - unshown && Math.abs(set) < CLOCK_SET_MS) return;
  surely.set ||= learned && Math.max(Math.abs(is - offset), Math.abs(set)) >= CLOCK_SET_MS;
  changeClock(() => {
    // eslint-disable-next-line no-restricted-properties -- told from the time the node wrote, never drawn
    const off = at === undefined ? 0 : Date.now() - at;
    unshown = learned ? notShown(offset - is, off) : 0;
    learned = true;
    offset = is + unshown;
    // This page saw the clock set and the node has not yet: it waits on for its word.
    if (Math.abs(off) <= Math.abs(off - set)) takeComputersClock();
  });
  tellListeners();
}

/**
 * A word of the engine's: sent at `sentAt` by Main's clock, which has been set by `clockSet` in all since its run began
 * (shared/engine/moments.ts, PageTime). Heard before its state is taken (engine-store.ts). True when what shows the
 * time of day, or everything here, is to be drawn again once it is (clockHeard).
 */
export function hearClock(sentAt: number, clockSet: number): boolean {
  let redraw = clockSet !== wallAhead();
  changeClock(() => {
    setWallAhead(clockSet);
    const set = apartNow() - apart;
    if (!learned) {
      // eslint-disable-next-line no-restricted-properties -- told from the time the engine wrote, never drawn
      unshown = notShown(clockSet + offset, Date.now() - sentAt);
      offset = unshown - clockSet;
    }
    const at = sentAt - clockSet;
    if (Math.abs(set) >= CLOCK_SET_MS) {
      // This computer's clock was set, or it slept: followed as soon as the engine has seen it too.
      // eslint-disable-next-line no-restricted-properties -- told from the time the engine wrote, never drawn
      const late = Date.now() + offset - at;
      if (Math.abs(late) <= Math.abs(late - set)) {
        takeComputersClock();
        redraw = true;
      }
    }
    if (!waits || !SHOWN_LATE) return;
    // A word held up on its way can make those choices wrong ones: the next ones put them right.
    surely.set ||= clockSet !== 0 || unshown !== 0 || Math.abs(set) >= CLOCK_SET_MS;
    const shown = computerNow() + offset;
    const by = surely.told(shown - at, at, unshown !== 0);
    if (by === 0) return;
    const clean = offset - unshown;
    // eslint-disable-next-line no-restricted-properties -- told from the time drawn here, so that only `by` moves it
    const left = shown - by - Date.now() - clean;
    unshown = Math.abs(left) < CLOCK_SET_MS ? 0 : left;
    offset = clean + unshown;
    takeComputersClock();
    redraw = true;
  });
  return redraw;
}

export const clockHeard = tellListeners;

/** Tests only: hold the clock at `ms` (the engine's time), or let it run again (null). */
export function holdClock(ms: number | null): void {
  held = ms !== null && Number.isFinite(ms) ? ms : null;
  jumps += 1;
  for (const listener of listeners) listener();
}

/** The warm-up only: keep the clock at `ms` while it draws, or let it run again (null). */
export function pauseClock(ms: number | null): void {
  const next = ms !== null && Number.isFinite(ms) ? ms : null;
  if (next === paused) return;
  paused = next;
  jumps += 1;
  for (const listener of listeners) listener();
}

/** Whether the clock is held (a test) or paused (the warm-up): the page's own animations stand still. */
export const clockHeld = (): boolean => held !== null || paused !== null;

/** How many times the clock has jumped on this page so far: its offset moved (OFFSET_JUMP_MS), or it was held, paused or let go. */
export const clockJumps = (): number => jumps;

/** Hear when the clock jumps (its offset set, or held or let go). */
export function onClockJump(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
