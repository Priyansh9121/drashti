import { create } from 'zustand';
import type { PipLayer, PipPlace, PipSource } from '../../../shared/engine/state';
import type { MediaSummary } from '../../../shared/playlists';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import { getCurrentEngineState, useEngine } from '../engine/engine-store';
import { useMedia } from '../library/library-store';
import { pipName } from '../render/pip';
import { dispatch } from './actions';

/*
 * Picture in picture in the operator window (Session 50): its dialog (since alpha.31 the practice show's alone:
 * pip-open.ts; the show has Picture in Picture's own window), the box's place as the library remembers it for next
 * time, and what the box holds in words. The box itself is the engine's (layers.pip): showPip, hidePip, swapPip,
 * placePip.
 */

/**
 * The dialog open or not; and `asked`, when Picture in Picture's panel beside LIVE was last asked for (pip-open.ts
 * openPip, alpha.27 pipux10): the panel comes into view, its first choice focused, when it opens on such an ask.
 */
export const usePipUi = create<{ open: boolean; asked: number }>(() => ({ open: false, asked: 0 }));

/**
 * What was last put in the box this run (alpha.27, pipux10): the panel starts on it next time (pip-panel.ts startKind).
 * Kept while Drashti runs, not in the library.
 */
export const usePipLast = create<{ kind: 'input' | 'media' | 'slides' | null }>(() => ({ kind: null }));

/**
 * The box up on the hall's screens now (the engine's layers.pip), or null: what every Take off and every "on" sign
 * reads (the owner's review, 8 Dec 2026, item 4), the dialog's, LIVE's line, and the top bar's and the bottom strip's
 * (rev8-layout's). The show's box, never the practice show's (which has none).
 */
export const usePipBox = (): PipLayer | null => useEngine((s) => s.state?.layers.pip ?? null);

/** Whether a box is up on the hall's screens now (usePipBox, as a yes or no). */
export const usePipOn = (): boolean => useEngine((s) => Boolean(s.state?.layers.pip));

/**
 * Take off Picture in Picture: the engine's hidePip alone, so only the box comes off, by its move (never the main
 * picture, the background, the slide or the sound). Nothing up, nothing changes. Through the window's one way of
 * sending (operator/actions.ts dispatch), so a tool's own window sends it on its own channel too.
 */
export function takeOffPip(): Promise<void> {
  return dispatch({ type: 'hidePip' });
}

export function openPipDialog(): void {
  usePipUi.setState({ open: true });
}

export function closePipDialog(): void {
  usePipUi.setState({ open: false });
}

/**
 * The place the library remembers, as this window last read it or had it kept (null until then): the Picture in
 * Picture section's preview of where the next box goes follows it (QA24-PIPPREVIEW-1, operator/PipPreview.tsx).
 */
export const usePipPlace = create<{ place: PipPlace | null }>(() => ({ place: null }));

/** Where a new box goes and how it looks, as the library remembers it (Drashti's own when it can't be read). */
export async function rememberedPlace(): Promise<PipPlace> {
  try {
    const place = await window.drashti.pip.place();
    usePipPlace.setState({ place });
    return place;
  } catch {
    return DEFAULT_PIP_PLACE;
  }
}

const NOT_KEPT = 'Drashti could not keep where the box goes for next time: set it again before the next box.';

/**
 * The box's place or look changed (in the dialog, or dragged in LIVE). While a box is up it moves on the screens
 * at once, and the main process remembers the place by itself; with none up, the place is only remembered for
 * the next box (nothing moves). What went wrong, in words, or null.
 */
export async function placeBox(place: PipPlace): Promise<string | null> {
  if (getCurrentEngineState()?.layers.pip) {
    const moved = await window.drashti.engine.dispatch({ type: 'placePip', place });
    if (moved.ok) usePipPlace.setState({ place });
    return moved.ok ? null : moved.message;
  }
  try {
    const saved = await window.drashti.pip.savePlace(place);
    if (saved.ok) usePipPlace.setState({ place: saved.place });
    return saved.ok ? null : saved.message;
  } catch {
    return NOT_KEPT;
  }
}

/** What the box holds, in words: a picture's or video's own name from Media, once the window has the list. */
export function boxName(source: PipSource, media: readonly MediaSummary[]): string {
  if (source.kind === 'media') return media.find((m) => m.id === source.mediaId)?.name ?? pipName(source);
  return pipName(source);
}

/**
 * The box's name (boxName), '' with none up, read from the Library's list by itself (the owner's review, 8 Dec 2026,
 * item 3): the list changing otherwise (an import, a play count) draws nothing that shows it again.
 */
export const useBoxName = (box: PipLayer | null): string =>
  useMedia((s) => (box ? boxName(box.source, s.media) : ''));

/** Where the box's picture and the background are, in words (Swap changes them over). */
export function boxWhere(box: PipLayer): string {
  if (box.source.kind === 'slides')
    return box.swapped
      ? 'Swapped: the slides are full on the screens, and the background is small in the box.'
      : 'The slides are small in the box; the main picture shows the background without them.';
  return box.swapped
    ? 'Swapped: it fills the background’s place, under the slides, and the background is small in the box.'
    : 'It is small in the box, over the show.';
}

/**
 * The section's preview of the next box (QA24-PIPPREVIEW-1): the remembered place read now, and again each time the
 * box comes off, since a box a phone or the API moved while it was up is remembered by the main process
 * (main/engine/pip-places.ts) and this window hears nothing of it otherwise (the review's F2). Only reads. Returns how
 * to stop (the section folded).
 */
export function followRememberedPlace(): () => void {
  void rememberedPlace();
  let wasUp = Boolean(getCurrentEngineState()?.layers.pip);
  return useEngine.subscribe((view) => {
    const up = Boolean(view.state?.layers.pip);
    if (wasUp && !up) void rememberedPlace();
    wasUp = up;
  });
}
