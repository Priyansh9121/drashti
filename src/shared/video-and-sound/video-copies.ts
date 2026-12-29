import { z } from 'zod';
import { idSchema } from '../slides/model-schema';
import { CLIP_PARTS_MOST, clipPartsInOrder, type ClipPart } from '../playlists/clip-parts';
export interface VideoProxy {
  mediaId: string;
  state: 'checking' | 'waiting' | 'preparing' | 'ready' | 'not-needed' | 'failed' | 'stopped';
  required: boolean;
  readyMediaId: string | null;
  progress: number | null;
  width: number | null;
  height: number | null;
  note: string | null;
  message: string | null;
  /**
   * N34 S2 (alpha.27): a ready copy this computer can do without (it is not slow). Stop then plays the original again
   * until Retry, which uses the same copy. Left out otherwise.
   */
  stoppable?: boolean;
}
export type VideoProxyResult = { ok: true; proxy: VideoProxy } | { ok: false; message: string };
export interface ClipExportRequest {
  mediaId: string;
  startMs: number;
  endMs: number;
  frame: 'original' | 'edited';
  shape: 'source' | 'vertical';
  container: 'mp4' | 'webm';
  addToLibrary: boolean;
  /** An edited export must match the editor's saved revision. */
  revision: number | null;
  /**
   * Two or more parts of the video joined into one clip, in time order, from the original picture and sound
   * (alpha.24, shared/playlists/clip-parts.ts); startMs is then the first one's start and endMs the last one's end. Left out for
   * one part, as before.
   */
  parts?: ClipPart[];
}
const ms = z.number().int().min(0).max(86_400_000);
export const clipExportRequestSchema: z.ZodType<ClipExportRequest> = z
  .object({
    mediaId: idSchema,
    startMs: ms,
    endMs: ms,
    frame: z.enum(['original', 'edited']),
    shape: z.enum(['source', 'vertical']),
    container: z.enum(['mp4', 'webm']),
    addToLibrary: z.boolean(),
    revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
    parts: z
      .array(z.object({ startMs: ms, endMs: ms }).strict())
      .min(2)
      .max(CLIP_PARTS_MOST)
      .optional(),
  })
  .strict()
  .refine((r) => r.endMs > r.startMs)
  .refine(
    (r) =>
      r.parts === undefined ||
      (clipPartsInOrder(r.parts) &&
        r.parts[0]?.startMs === r.startMs &&
        r.parts[r.parts.length - 1]?.endMs === r.endMs),
  );
export interface ClipExportJob {
  id: string;
  mediaId: string;
  name: string;
  state: 'waiting' | 'preparing' | 'done' | 'failed' | 'stopped';
  progress: number | null;
  note: string | null;
  message: string | null;
  path: string | null;
  added: boolean;
}
export type ClipExportResult = { ok: true; job: ClipExportJob | null } | { ok: false; message: string };

/*
 * Combine videos… (alpha.22; the owner, 24 Nov 2026: "new feature, combine 2 videos", "Yes, one after other"): two or
 * more videos in Media, in the operator's order, made into ONE new video that plays them one after the other, added to
 * Media. The originals are never changed. Pro Mode's.
 */
/** The most videos one combine takes: a playlist's clips. Each is read only while its part is made (alpha.31). */
export const COMBINE_MOST = 50;
/**
 * What goes between them (the owner, 24 Nov 2026: "transition between 2 merged videos"): Dissolve (picture and sound
 * cross over), Fade through black (the sound dipping), or Cut (none); the same at every join.
 */
export type CombineTransition = 'dissolve' | 'fade-black' | 'cut';
/** A transition's length: 0.5 to 3 s, 1 s unless chosen. */
export const COMBINE_TRANSITION_MS = { least: 500, most: 3000, usual: 1000 } as const;
/**
 * Combine videos… from the open playlist (combine27, the owner's O30 "A, after them"): that playlist and the chosen
 * rows of the videos combined, in its order. Main reads both again at the finish and trusts neither.
 */
export interface CombineInto {
  playlistId: string;
  /** Chosen playlist rows; empty appends a combine started from Media. */
  itemIds: string[];
}
/** The most chosen rows a combine from a playlist names. */
export const COMBINE_INTO_MOST = 100;
export interface CombineRequest {
  /** The videos, in the order they play. */
  mediaIds: string[];
  transition: CombineTransition;
  transitionMs: number;
  /** Also save a copy to a file chosen in the system's save dialog, before it combines. */
  saveCopy: boolean;
  /** Combined from the open playlist (combine27): the new video goes there too. An empty row list appends a combine started from Media. */
  into?: CombineInto;
  /** The playlist rows the videos were chosen in: each goes in as its row plays it, with that row's own trim. */
  rows?: string[];
}
export const combineRequestSchema: z.ZodType<CombineRequest> = z
  .object({
    mediaIds: z.array(idSchema).min(2).max(COMBINE_MOST),
    transition: z.enum(['dissolve', 'fade-black', 'cut']),
    transitionMs: z.number().int().min(COMBINE_TRANSITION_MS.least).max(COMBINE_TRANSITION_MS.most),
    saveCopy: z.boolean(),
    into: z
      .object({ playlistId: idSchema, itemIds: z.array(idSchema).max(COMBINE_INTO_MOST) })
      .strict()
      .optional(),
    rows: z.array(idSchema).max(COMBINE_INTO_MOST).optional(),
  })
  .strict()
  .refine((r) => new Set(r.mediaIds).size === r.mediaIds.length);
export interface CombineJob {
  id: string;
  /** The new video's name in Media. */
  name: string;
  mediaIds: string[];
  transition: CombineTransition;
  transitionMs: number;
  /** The videos too short for the transition, by name: each joined with a plain cut. */
  short: string[];
  /** The videos with a damaged part, by name: it was gone past, so a moment of their picture or sound may be missing. */
  damaged: string[];
  /** The videos whose picture stops long before their file ends, by name: their last one stands still from there. */
  stops: string[];
  /** The videos whose Edit Video copy was not ready, by name: their originals were taken. */
  unedited: string[];
  state: 'waiting' | 'preparing' | 'done' | 'failed' | 'stopped';
  progress: null | number;
  /** About how long it still takes (ms), while it is being made. */
  leftMs: number | null;
  /** One of its videos could not be joined as it is: it is made again, so it takes longer than was said. */
  longer: boolean;
  note: string | null;
  message: string | null;
  /** The new video in Media, once it is there. */
  mediaId: string | null;
  /** The file a copy was saved to (Also save a copy to a file), once it is there. */
  savedTo: string | null;
}
/** A combine queued (null: the save dialog of Also save a copy to a file was cancelled, so none), or why not. */
export type CombineResult = { ok: true; job: CombineJob | null } | { ok: false; message: string };
