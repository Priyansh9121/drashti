import {
  type DeckDrashtiTransition,
  type DeckMedia,
  type DeckMotion,
  type DeckSlide,
  type DeckStep,
  nativeDeckMotion,
  stepCount,
} from './deck';
import { settledDeckElements } from './deck-motion';
import type { SlideLayer, VideoClips } from '../engine/state';
import type { RenderSlide, Transition } from '../slides/model';

/*
 * A deck's slide shown as it was (Session 54, C2; shared/decks/deck.ts), as the engine and every screen read it: the step a
 * slide layer shows, when its clip plays by the engine's clock (from the step's `stepAt`, never the computer's own),
 * which of the slide's elements is the deck's picture (the screens draw the step there), the still a step ends on
 * (the stage's next, a phone, a thumbnail), and the files a deck's slide draws or sounds (what a node copies ahead
 * and the outputs load ahead). The engine's side is main/engine/decks/deck-steps.ts; the screens' render/deck/DeckStep.tsx.
 */

/** The last step of a slide's deck (0 for a slide with no deck). */
export const lastStep = (deck: DeckSlide | undefined): number => stepCount(deck) - 1;

/** The deck's step `index`, kept within its steps; undefined for a slide with no deck, or one saved with none. */
export function deckStep(deck: DeckSlide | undefined, index: number): DeckStep | undefined {
  if (!deck || deck.steps.length === 0) return undefined;
  return deck.steps[Math.min(Math.max(0, Math.floor(index)), deck.steps.length - 1)];
}

/** How long the baked clip or the editable effects of a step run. */
export function stepDurationMs(deck: DeckSlide | undefined, index: number): number {
  const motion = nativeDeckMotion(deck);
  return motion
    ? (motion.stepsMs[Math.min(Math.max(0, Math.floor(index)), motion.stepsMs.length - 1)] ?? 0)
    : (deckStep(deck, index)?.clipMs ?? 0);
}

/** The step a slide layer shows: its own, never past its deck's last (0 for any other slide). */
export function stepOf(layer: Pick<SlideLayer, 'slide' | 'step'>): number {
  return Math.min(Math.max(0, layer.step ?? 0), lastStep(layer.slide.deck));
}

/** A Drashti transition that takes no time is a cut: left out, as the engine leaves a cut out of a slide layer. */
export function takingTime(t: Transition | undefined): Transition | undefined {
  return !t || t.kind === 'cut' || (t.durationMs <= 0 && t.kind !== 'zoom') ? undefined : t;
}

/** When the step a slide layer shows plays, by the engine's clock. */
interface DeckStepClock {
  index: number;
  /** The engine's time at its clip's start (0 ms into it): it may be before the step was shown (`stepFromMs`). */
  clipAt: number;
  /** The engine's time its clip ends: its last frame is held from then, or its hold goes round from then. */
  endsAt: number;
  /** Shown at its last frame at once, with no motion (come back to by Back or Previous). */
  still: boolean;
  /**
   * Drashti's own transition into it (a step's, from 1, set in Drashti's editor), from when it was shown; only when
   * it came by Next (never come back to). Null when none.
   */
  drashti: DeckDrashtiTransition | null;
  /** When the step was shown (`stepAt`). */
  shownAt: number;
}

export interface StepTiming extends DeckStepClock {
  step: DeckStep;
}

export interface NativeStepTiming extends DeckStepClock {
  motion: DeckMotion;
  durationMs: number;
}

export type DeckVideoTiming = StepTiming | NativeStepTiming;
type TimingLayer = Pick<SlideLayer, 'slide' | 'step' | 'stepAt' | 'stepFromMs' | 'shownAt'>;

function stepClock(layer: TimingLayer, index: number, durationMs: number): DeckStepClock {
  const shownAt = layer.stepAt ?? layer.shownAt;
  const from = Math.max(0, layer.stepFromMs ?? 0);
  const clipAt = shownAt - from;
  const own = index > 0 && from === 0 ? layer.slide.deck?.stepTransitions?.[index] : undefined;
  return {
    index,
    clipAt,
    endsAt: clipAt + Math.max(0, durationMs),
    still: from >= durationMs,
    drashti: own && takingTime(own.transition) ? own : null,
    shownAt,
  };
}

/** When a baked step's video plays. */
export function stepTiming(layer: TimingLayer): StepTiming | null {
  const index = stepOf(layer);
  const step = deckStep(layer.slide.deck, index);
  return step ? { ...stepClock(layer, index, step.clipMs), step } : null;
}

/** When an editable step's motion plays, including a zero-length effect waiting for its start. */
export function nativeStepTiming(layer: TimingLayer): NativeStepTiming | null {
  const motion = nativeDeckMotion(layer.slide.deck);
  if (!motion) return null;
  const index = stepOf(layer);
  const durationMs = motion.stepsMs[index] ?? 0;
  const clock = stepClock(layer, index, durationMs);
  return { ...clock, still: clock.still && (layer.stepFromMs ?? 0) > 0, motion, durationMs };
}

/** The change a slide up last came through, and when that began: its latest click's own, else the slide's. */
export function lastChange(layer: TimingLayer & { transition?: Transition }): {
  shownAt: number;
  transition?: Transition;
  slide?: RenderSlide;
} {
  const click = nativeStepTiming(layer);
  return click?.drashti ? { shownAt: click.shownAt, transition: click.drashti.transition } : layer;
}

/**
 * The element that draws a deck's picture: the slide's picture of one of its steps' last frames (the import makes the
 * slide's picture its last step's), else its first picture. The screens draw the step showing in its place; a
 * thumbnail draws it as it is (the slide whole). Null for a slide with no deck or no picture.
 */
export function deckPictureId(slide: RenderSlide): string | null {
  const deck = slide.deck;
  if (!deck || nativeDeckMotion(deck)) return null;
  const lasts = new Set(deck.steps.map((s) => s.lastId));
  const pictures = slide.elements.filter((e) => e.kind === 'image');
  return (pictures.find((e) => e.kind === 'image' && lasts.has(e.mediaId)) ?? pictures[0])?.id ?? null;
}

/**
 * The slide as step `index` ends: its picture that step's last frame (the stage's next, a phone's next, LIVE's next).
 * The same slide when it has no deck.
 */
export function deckSlideAt(slide: RenderSlide, index: number): RenderSlide {
  const motion = nativeDeckMotion(slide.deck);
  if (motion) {
    const step = Math.min(Math.max(0, Math.floor(index)), lastStep(slide.deck));
    return { ...slide, elements: settledDeckElements(slide, motion, step) };
  }
  const id = deckPictureId(slide);
  const last = deckStep(slide.deck, index)?.lastId;
  if (id === null || !last) return slide;
  return {
    ...slide,
    elements: slide.elements.map((e) => (e.id === id && e.kind === 'image' ? { ...e, mediaId: last } : e)),
  };
}

/**
 * From when one of a deck's videos shows on its slide at the step up, by the engine's time (C review): between its
 * entrance and its exit (shown at steps from `enterStep`, left out 0, until `exitStep`, left out never). At its
 * entrance step, once that step's motion is over (its poster comes in on the step's clip); with no entrance, once the
 * deck's own transition into the slide is; come back to (Back), at once. Null when it does not show at this step: it
 * is hidden there, never its poster.
 */
export function videoShowsFrom(m: DeckMedia, timing: DeckVideoTiming): number | null {
  // Native slides animate the video and its poster in the same wrapper as the other shapes.
  if (!('step' in timing)) return -Infinity;
  const enter = m.enterStep ?? 0;
  if (timing.index < enter || timing.index >= (m.exitStep ?? Infinity)) return null;
  if (timing.index > enter || timing.still) return -Infinity;
  if (m.enterStep === undefined) return timing.clipAt + Math.max(0, timing.step.transitionMs ?? 0);
  return timing.endsAt;
}

/**
 * A deck's sound set to play across slides that starts with its slide or at a click (Session 54): it plays on the
 * audio layer across its slides (main/engine/videos/across-slides.ts), never among its slide's own sounds, its time bar the
 * sound's. One only a click on it starts (a trigger) stays on its slide, waiting for the time bar's Play.
 */
export const playsAcross = (m: DeckMedia): boolean =>
  m.kind === 'audio' && (m.acrossSlides ?? 1) > 1 && 'step' in m.start;

/** The deck's own entry for one of its videos or sounds, by its file. */
export function deckMediaOf(
  slide: RenderSlide,
  mediaId: string,
  kind?: DeckMedia['kind'],
): DeckMedia | undefined {
  return slide.deck?.media.find((m) => m.mediaId === mediaId && (kind === undefined || m.kind === kind));
}

/** Where the deck's videos and sounds play between (its trims), by file: the engine stamps these, not the library's. */
export function deckClips(deck: DeckSlide | undefined): VideoClips {
  const clips: VideoClips = {};
  for (const m of deck?.media ?? []) if (m.clip) clips[m.mediaId] = m.clip;
  return clips;
}

/**
 * The pictures and videos a deck's slide draws: each step's clip, last frame and hold, and its videos and their
 * posters. A node copies them ahead, as any slide's media (§26).
 */
export function deckPictures(deck: DeckSlide | undefined): string[] {
  const ids = new Set<string>();
  if (deck?.sourceStillId) ids.add(deck.sourceStillId);
  for (const s of deck?.steps ?? []) {
    ids.add(s.clipId);
    ids.add(s.lastId);
    if (s.holdId) ids.add(s.holdId);
  }
  for (const m of deck?.media ?? []) {
    if (m.kind === 'video') ids.add(m.mediaId);
    if (m.posterId) ids.add(m.posterId);
  }
  return [...ids];
}

/** The sounds a deck's slide plays: its sounds and its transition's sound (Main's audio player plays them). */
export function deckSounds(deck: DeckSlide | undefined): string[] {
  const ids = new Set<string>();
  for (const m of deck?.media ?? []) if (m.kind === 'audio') ids.add(m.mediaId);
  if (deck?.transition?.soundId) ids.add(deck.transition.soundId);
  return [...ids];
}

/** What a step loads ahead: its clip and hold (videos), and its last frame (a picture). */
export function stepMedia(step: DeckStep | undefined): { mediaId: string; media: 'image' | 'video' }[] {
  if (!step) return [];
  return [
    { mediaId: step.clipId, media: 'video' },
    { mediaId: step.lastId, media: 'image' },
    ...(step.holdId ? [{ mediaId: step.holdId, media: 'video' as const }] : []),
  ];
}
