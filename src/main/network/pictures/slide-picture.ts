import { designForStyle30 } from '../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { AUDIENCE_TIMER_FADE_MS, timerFadesAt } from '../../../shared/messages-and-timers/audience-timer';
import { nativeStepTiming, stepTiming } from '../../../shared/decks/deck-show';
import { playingNow } from '../../../shared/engine/playing';
import type { EngineState, LowerThirdLayer, MessageItem } from '../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK, shows } from '../../../shared/controls/looks';
import { animationLength, cutIntoUnits } from '../../../shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdLengthAnimation29 } from '../../../shared/lower-thirds/templates/lower-third-template-length';
import { lowerThirdGoesAt } from '../../../shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../shared/lower-thirds/lower-third-words';
import { playbackAtMs, playbackLeftMs, playbackSpanMs } from '../../../shared/video-and-sound/media';
import { messageAnimation } from '../../../shared/messages-and-timers/message-motion';
import { SLOW_ZOOM_MS, type Transition } from '../../../shared/slides/model';
import { ZOOM_GLIDE_MS } from '../../../shared/slides/picture-look';
import { PIP_OUT_MS, pipSwapMs } from '../../../shared/pip/pip';
import { LOWER_THIRD_MAX_LINES } from '../../../shared/screens/program';
import { type ChosenWallpaper, wallpaperFrame } from '../../../shared/wallpapers/wallpapers';

/*
 * When a phone's Save may capture a deck's click (Session 57, C6, and its review): never while anything on the hall
 * screens moves, nor when the engine is to change them by itself within the capture's time. Each by the engine's
 * clock, as the screens draw it; where only the screens know the movement (render/), the longer of Calm's and Bold's.
 * The same rule paces the PNG the network's process then makes of it (whileScreensMove, Session 58).
 */

/** The longest a phone's Save waits for the hall screens to settle. */
export const SETTLE_MS = 3_000;
/** The most quiet time reserved for a capture and encoding together. */
export const CAPTURE_MS = 8_000;
/** The network's process waits 10 s for Main's answer (worker/run.ts). */
export const ANSWER_MS = 9_000;
/** Keep the last second of the quiet window for making the PNG in the network's process. */
export const PNG_MARGIN_MS = 1_000;
/** The longest a phone's PNG waits, in all, for the hall screens to be still again (as long as the settle wait). */
export const PNG_WAIT_MS = SETTLE_MS;
/** A moment past a change that was due, for the engine to have made it before the screens are looked at again. */
const PAST_MS = 50;

/** The band of standard messages comes in over Calm's 250 ms or Bold's 300 (render/transition/entrance.ts). */
const BANNER_IN_MS = 300;
/**
 * A key and fill pair's lower third (render/lower-third/lower-third-motion.ts): coming in or changing, Bold's with six lines the
 * longest (Calm's change takes 400 ms); and going out.
 */
const SLIDE_LOWER_THIRD_MS = { in: 120 + (LOWER_THIRD_MAX_LINES - 1) * 60 + 360, out: 310 };

/** Stop the capture on the engine's own change, as well as on its deadline. */
export async function captureWithShowAbort<T>(
  subscribe: (listener: () => void) => () => void,
  current: () => boolean,
  deadline: AbortSignal,
  capture: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const stop = new AbortController();
  const check = () => {
    if (!current()) stop.abort();
  };
  const off = subscribe(check);
  try {
    check();
    return await capture(AbortSignal.any([deadline, stop.signal]));
  } finally {
    off();
  }
}

const timeOf = (transition: Transition | undefined) =>
  transition?.kind === 'zoom'
    ? Math.max(transition.durationMs, transition.spanMs ?? SLOW_ZOOM_MS)
    : (transition?.durationMs ?? 0);

/** A lower third's in or out: an alpha.29 template's own plan's, whatever it is saved with, as the screens time it. */
function lowerThirdMs(layer: LowerThirdLayer, phase: 'in' | 'out'): number {
  const design30 = designForStyle30(layer.look.style);
  if (design30) return phase === 'in' ? design30.inMs : (design30.outMs ?? design30.inMs);
  const animation = lowerThirdLengthAnimation29(layer, phase);
  return animationLength(animation, phase, cutIntoUnits(shownLines(layer.lines), animation).units);
}

/** A message's in or out, its words cut into units as the screens cut them (render/slide/HallMessages.tsx). */
function messageMs(message: MessageItem, phase: 'in' | 'out'): number {
  const animation = messageAnimation(message.look);
  let units = 0;
  for (const part of message.parts ?? [{ kind: 'text' as const, text: message.text }])
    if (part.kind === 'text') units += cutIntoUnits([part.text], animation).units;
    else if (animation.unit !== 'box') units++;
  return animationLength(animation, phase, units);
}

/** The chosen wallpaper is on a hall screen: under the Wallpaper, or on a group's screens with nothing up there. */
function wallpaperShows(state: EngineState): boolean {
  if (state.wallpaper) return true;
  const { background, slide, pip } = state.layers;
  // A group the state does not list draws with the defaults (shared/controls/looks.ts groupLookIn); the slides in the box show
  // only with the slide (render/Scene.tsx).
  return [DEFAULT_LIVE_GROUP_LOOK, ...Object.values(state.look.groups)].some(
    (group) =>
      (background === null || !shows(group, 'background')) &&
      (slide === null || !shows(group, 'slide')) &&
      (pip === null || pip.source.kind === 'slides' || !shows(group, 'pip')),
  );
}

/** The chosen wallpaper where it shows and goes round (one picture never changes), else null. */
function wallpaperGoingRound(state: EngineState): ChosenWallpaper | null {
  const wallpaper = state.chosenWallpaper;
  return wallpaper && wallpaper.pictures.length > 1 && wallpaperShows(state) ? wallpaper : null;
}

/** A wallpaper's pictures' time each, and its fade (shared/wallpapers/wallpapers.ts wallpaperFrame). */
function wallpaperTimes(
  wallpaper: ChosenWallpaper,
  now: number,
): { each: number; fade: number; start: number } {
  const each = Math.max(1, wallpaper.secondsEach) * 1000;
  const fade = Math.min(Math.max(0, wallpaper.fadeMs), each / 2);
  const start = wallpaper.since + Math.floor(Math.max(0, now - wallpaper.since) / each) * each;
  return { each, fade, start };
}

/** When the timed changes on the screens will have ended. A live source may keep moving. */
export function slidePictureReadyAt(state: EngineState, now: number): number {
  const { slide, background, pip, lowerThird, timer, messages } = state.layers;
  if (
    timer ||
    slide?.timer ||
    background?.kind === 'input' ||
    pip?.source.kind === 'input' ||
    (lowerThird?.look.motion && lowerThird.look.motion !== 'none') ||
    // A message's live timer changes every second.
    messages.some((m) => m.parts?.some((part) => part.kind === 'timer'))
  )
    return Infinity;
  const native = slide ? nativeStepTiming(slide) : null;
  const baked = slide ? stepTiming(slide) : null;
  if (baked?.step.holdId && !baked.still) return Infinity;
  const click = native ?? baked;
  const fade = background && 'fade' in background ? background.fade : undefined;
  const pipMs = pipSwapMs(['bold']);
  let readyAt = Math.max(
    now,
    slide ? slide.shownAt + timeOf(slide.transition) : now,
    click?.endsAt ?? now,
    click?.drashti ? click.shownAt + timeOf(click.drashti.transition) : now,
    fade ? fade.at + fade.durationMs : now,
    state.slideOff ? state.slideOff.at + timeOf(state.slideOff.layer.transition) : now,
    pip ? Math.max(pip.shownAt, pip.changed?.at ?? 0) + pipMs : now,
    state.pipOff ? state.pipOff.at + PIP_OUT_MS.bold : now,
    lowerThird ? lowerThird.shownAt + lowerThirdMs(lowerThird, 'in') : now,
    state.lowerThirdOff ? state.lowerThirdOff.at + lowerThirdMs(state.lowerThirdOff.layer, 'out') : now,
    // A timer for the audience fading out (render/timer/AudienceTimer.tsx), and the live zoom's glide: a pinch or a drag,
    // from the window or a phone, starts it again.
    state.timerOff ? timerFadesAt(state, state.timerOff) + AUDIENCE_TIMER_FADE_MS : now,
    state.liveZoom ? state.liveZoom.at + ZOOM_GLIDE_MS : now,
  );
  // Messages with a look of their own come in and go out (render/slide/HallMessages.tsx); the band of the standard ones
  // comes in from when the first of them went up (render/Scene.tsx MessageBanner), simply there for one put back.
  for (const message of messages)
    if (message.look && message.shownAt !== undefined)
      readyAt = Math.max(readyAt, message.shownAt + messageMs(message, 'in'));
  for (const off of state.messagesOff ?? [])
    if (off.message.look && !messages.some((m) => m.id === off.message.id))
      readyAt = Math.max(readyAt, off.at + messageMs(off.message, 'out'));
  const standard = messages.filter((m) => !m.look);
  if (standard.length > 0 && standard.every((m) => m.shownAt !== undefined))
    readyAt = Math.max(readyAt, Math.min(...standard.map((m) => m.shownAt ?? now)) + BANNER_IN_MS);
  // A key and fill pair draws the slide's words as a lower third that moves by itself.
  if (Object.values(state.look.groups).some((g) => g.slides === 'lowerThird' && shows(g, 'slide')))
    readyAt = Math.max(
      readyAt,
      slide ? slide.shownAt + SLIDE_LOWER_THIRD_MS.in : now,
      state.slideOff ? state.slideOff.at + SLIDE_LOWER_THIRD_MS.out : now,
    );
  // The chosen wallpaper fading into its next picture, where it shows.
  const wallpaper = wallpaperGoingRound(state);
  if (wallpaper && (wallpaperFrame(wallpaper, now)?.fade ?? 0) > 0) {
    const { each, start } = wallpaperTimes(wallpaper, now);
    readyAt = Math.max(readyAt, start + each);
  }
  for (const video of playingNow(state)) {
    if (video.ref.layer === 'audio' || video.sound || video.paused) continue;
    if (!video.durationMs || video.clock.loop) return Infinity;
    readyAt = Math.max(
      readyAt,
      now +
        playbackSpanMs(video.clock.clip, video.durationMs).end -
        playbackAtMs(video.clock, video.durationMs, now),
    );
  }
  return readyAt;
}

/**
 * When the engine next changes the screens by itself (C6's review, MEDIUM 2): the slide moving on (Repeat Slides, a
 * slide's timing), a message's or a lower third's time up, the chosen wallpaper's next fade where it shows, and the
 * background video's end with nothing over it (show-engine.ts videoEndFor: the wallpaper or the next row). Infinity
 * when nothing is due; a moment already past counts (the engine is about to act).
 */
export function nextScheduledChange(state: EngineState, now: number): number {
  const { messages, lowerThird, background, slide, pip } = state.layers;
  const due = [
    state.autoAdvance ? state.autoAdvance.startedAt + state.autoAdvance.durationMs : Infinity,
    ...messages.map((m) => m.until ?? Infinity),
    lowerThirdGoesAt(lowerThird) ?? Infinity,
  ];
  const wallpaper = wallpaperGoingRound(state);
  if (wallpaper) {
    // Its next fade, or its next cut with none; the one under way is motion now.
    const { each, fade, start } = wallpaperTimes(wallpaper, now);
    const fades = start + each - fade;
    due.push(fades >= now ? fades : fades + each);
  }
  if (
    background?.kind === 'media' &&
    background.media === 'video' &&
    !background.loop &&
    background.seek?.paused !== true &&
    background.durationMs &&
    !slide &&
    !pip
  ) {
    // Only while still to come: one that ended and stayed (Freeze, or no wallpaper chosen) is still.
    const left = playbackLeftMs(background, background.durationMs, now);
    if (left > 0) due.push(now + left);
  }
  return Math.min(...due);
}

/**
 * Wait (SETTLE_MS at most) until nothing on the hall screens moves and nothing the engine has scheduled falls within a
 * capture and PNG encode from then; then the end of that quiet window (within ANSWER_MS of the ask), or
 * null for a picture from the slide instead.
 */
export async function waitForSlidePicture(
  state: () => EngineState,
  now: () => number,
): Promise<number | null> {
  const asked = now();
  const endsFrom = (start: number) => Math.min(start + CAPTURE_MS, asked + ANSWER_MS);
  for (;;) {
    const at = now();
    const screens = state();
    const ready = slidePictureReadyAt(screens, at);
    if (ready - asked > SETTLE_MS) return null;
    const due = nextScheduledChange(screens, at);
    if (ready <= at && due > endsFrom(at)) return endsFrom(at);
    // Past a change due before a capture from then could end (looked at again once the engine has made it), else to
    // the end of what moves.
    const until = due <= endsFrom(ready) ? Math.max(due, at) + PAST_MS : ready;
    if (until - asked > SETTLE_MS) return null;
    await new Promise<void>((resolve) => setTimeout(resolve, until - at));
  }
}

/**
 * The pace of a phone's PNG in the network's process (png.ts; C18's review, LOW-2): before each slice of its rows,
 * wait while anything on the hall screens moves, by the copy of the engine state that process follows, PNG_WAIT_MS at
 * most in all; then go on. The capture was made in a quiet moment, but the operator can press Next as the PNG is made:
 * on a two-core laptop the show's frames come first, and the PNG a moment later. Straight on before the state has
 * come, and once the time is spent.
 */
export function whileScreensMove(
  state: () => EngineState | null,
  now: () => number = Date.now,
): () => Promise<void> {
  let waited = 0;
  return async () => {
    for (;;) {
      const screens = state();
      const at = now();
      const moving = screens ? slidePictureReadyAt(screens, at) - at : 0;
      if (!(moving > 0) || waited >= PNG_WAIT_MS) return;
      await new Promise<void>((resolve) => setTimeout(resolve, Math.min(moving, PNG_WAIT_MS - waited)));
      waited += now() - at;
    }
  };
}
