import type { NodeVideoCueReport } from '../../../shared/nodes/nodes';

/**
 * A page's word on a cue's first frame, as engine:video-cue-ready carries it from a renderer: true (said), false (it
 * failed), or `'withdrawn'` (U4: a ready said before the page drew the cue, taken back: not ready, and no failure).
 * Anything else is refused: null. Main's own pages (index.ts) and a paired computer's hall pages (node-app.ts) read it
 * the same way.
 */
export function cueReadyWord(value: unknown): boolean | 'withdrawn' | null {
  return typeof value === 'boolean' || value === 'withdrawn' ? value : null;
}

/** A paired computer's hall page's word, with what that computer knows as it reads it. */
export interface NodeCueWord {
  readonly kind: unknown;
  readonly cueId: unknown;
  readonly ready: unknown;
  /** The hall screen that page shows here, if it is one. */
  readonly screenId: string | undefined;
  /** The cue waiting now, as this computer has it from Main. */
  readonly cue: { readonly id: string; readonly mediaId: string } | null;
  /** Whether the cue's file has been copied here. */
  readonly cached: (mediaId: string) => boolean;
}

/**
 * What a paired computer tells Main of its hall page's word (node-app.ts), or null when it tells nothing: a picture's word
 * on the cue waiting now, from one of its hall screens, once that cue's file is here (a page's word before then is not
 * of that file). A ready taken back is told as such (U4), so Main stops counting it, never as a failure.
 */
export function nodeCueWord(word: NodeCueWord): NodeVideoCueReport | null {
  const ready = cueReadyWord(word.ready);
  if (
    word.kind !== 'picture' ||
    typeof word.cueId !== 'string' ||
    ready === null ||
    !word.screenId ||
    word.cue?.id !== word.cueId ||
    !word.cached(word.cue.mediaId)
  )
    return null;
  return {
    cueId: word.cueId,
    screenId: word.screenId,
    state: ready === 'withdrawn' ? 'withdrawn' : ready ? 'ready' : 'failed',
  };
}
