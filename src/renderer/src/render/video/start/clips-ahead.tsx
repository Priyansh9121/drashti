import { useSyncExternalStore } from 'react';
import { deckStep } from '../../../../../shared/decks/deck-show';
import type { UpNext } from '../../../../../shared/engine/state';
import type { Pointed, PointedClip } from '../../../../../shared/playlists/point-ahead';
import { hearPointing, onPointed, pointedNow } from '../../warm-up/pointed';

/*
 * A deck slide's first clip loaded ahead (Session 57, item 6; C3, Session 58: Q57-26): the slide Next shows (by
 * Next, from its start), and the slide the operator points at in the operator window (a click on its row is a jump,
 * from past the deck's own transition). The Preloader loads both beside what else comes next, on the hall's screens
 * and (Session 58, Q57-35: one loader there, not two) the stream's page, which had held the slide going away on both
 * while the hall's screens were on time (C3). At most two clips a page; each let go of as Next or the pointer moves on.
 */

/**
 * The clip of a deck's step Next plays (Session 57, item 6): a slide's first (`first`), loaded and decoded in an
 * element its step takes as the slide comes in (DeckStep.tsx's DeckClipAhead), so it plays from the press; or the
 * slide up's next click's, which its step keeps loaded itself, so it is not loaded twice. Null for anything else (a
 * clip with no motion is never played).
 */
export function deckClip(next: UpNext | null): { mediaId: string; first: boolean } | null {
  if (next?.kind !== 'slide') return null;
  const index = next.step ?? 0;
  const step = deckStep(next.slide.deck, index);
  if (!step || step.clipMs <= 0) return null;
  return { mediaId: step.clipId, first: index === 0 };
}

function subscribePointed(listener: () => void): () => void {
  hearPointing();
  return onPointed(listener);
}

/**
 * The deck slide's first clip the operator points at in the operator window (pointed.ts); null: none, or this computer
 * is short of memory.
 */
export function usePointedClip(): PointedClip | null {
  return useSyncExternalStore(subscribePointed, () => pointedNow().clip);
}

/** The slide changes of what is open in the operator window, for this page to make ready (pointed.ts). */
export const usePointedChanges = (): Pointed['changes'] =>
  useSyncExternalStore(subscribePointed, () => pointedNow().changes);

/** The pointed clip unless it is Next's own, from the same frame (loaded once). */
export function pointedBeside(
  pointed: PointedClip | null,
  next: { mediaId: string; first: boolean } | null,
): PointedClip | null {
  return pointed && !(next?.first && next.mediaId === pointed.mediaId && pointed.fromMs === 0)
    ? pointed
    : null;
}
