import { z } from 'zod';
import type { LiveCursor } from '../engine/state';
import { idSchema } from '../slides/model-schema';

/*
 * Today (alpha.28 UI pass, P8): the welcome in the middle of the operator window. The owner's yes (12 Dec 2026) let
 * the pass hold two small pieces of logic, both here:
 * - Continue, its one saved setting: where the operator left off, the playlist last opened and the row and slide last
 *   put up from it. The main process keeps it as the show goes (main/playlists/continue-keeper.ts); the window never
 *   writes it.
 * - Recent, its one read-only call (playlists:today): the playlists last made, changed or opened, from what the
 *   library already keeps (created_at, updated_at, opened_at). Nothing is written to read it.
 */

/** Where the operator left off. */
export interface ContinueAt {
  playlistId: string;
  /** The row last put up from it; null while it was only opened. */
  itemId: string | null;
  /** That row's slide, by its place in the row's order (LiveCursor.slideIndex); null for a picture, a video or none. */
  slideIndex: number | null;
  /** When (an ISO time on this computer's clock). */
  at: string;
}

/** A playlist the operator last made, changed or opened, and when (Today's Recent). */
export interface RecentPlaylist {
  id: string;
  at: string;
}

/** Today's one read: where the operator left off, and the recent playlists. */
export interface TodayFacts {
  continueAt: ContinueAt | null;
  recent: RecentPlaylist[];
}

/** How many recent playlists the read gives at most (Today shows fewer: renderer operator/today/today-view.ts). */
export const RECENT_MAX = 6;

/** The saved setting's name in the library (main/db/base/settings.ts). */
export const CONTINUE_SETTING = 'today.continueAt';

const continueAtSchema = z
  .object({
    playlistId: idSchema,
    itemId: idSchema.nullable(),
    slideIndex: z.number().int().min(0).nullable(),
    at: z.string().min(1).max(64),
  })
  .strict();

/** What was saved, or null when nothing (or nothing that reads as a Continue) was. */
export function readContinueAt(saved: unknown): ContinueAt | null {
  const parsed = continueAtSchema.safeParse(saved);
  return parsed.success ? parsed.data : null;
}

/**
 * The operator window opened a playlist (or closed one: null). Opened again, the same playlist keeps its row and slide;
 * another starts afresh. Closing one leaves Continue where it was.
 */
export function continueFromOpened(
  prev: ContinueAt | null,
  playlistId: string | null,
  at: string,
): ContinueAt | null {
  if (playlistId === null) return prev;
  if (prev?.playlistId === playlistId) return { ...prev, at };
  return { playlistId, itemId: null, slideIndex: null, at };
}

/**
 * The show's cursor moved: a row of a playlist put up (a slide of it, or a picture or video) moves Continue there. The
 * same row and slide gives back `prev` itself, so nothing is saved again; the library's slides and a cleared show
 * leave it where it was.
 */
export function continueFromLive(prev: ContinueAt | null, live: LiveCursor, at: string): ContinueAt | null {
  const from = live.playlist;
  if (!from) return prev;
  const slideIndex = live.presentationId === null ? null : live.slideIndex;
  if (prev?.playlistId === from.playlistId && prev.itemId === from.itemId && prev.slideIndex === slideIndex)
    return prev;
  return { playlistId: from.playlistId, itemId: from.itemId, slideIndex, at };
}
