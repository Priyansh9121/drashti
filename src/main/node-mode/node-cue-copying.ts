import type { NodeVideoCueReport } from '../../shared/nodes';

/** One word for each screen, on one cue. */
const words = (
  cueId: string,
  screens: readonly string[],
  state: 'copying' | 'loading',
): NodeVideoCueReport[] => screens.map((screenId) => ({ cueId, screenId, state }));

/**
 * What a paired computer tells Main of a cue whose file it does not have yet (bh-cuemain N2, alpha.29): `copying`, for
 * each of its screens. Its screens' first frame cannot come before the whole file is here (node-app.ts: a page's request
 * for it waits for the copy, and its word is dropped until then), and Main waited for it: a playlist's crossfade into a
 * large video held every hall screen on the outgoing video's last frame until this one computer had copied the file.
 * Told `copying`, Main does not wait for it (engine/cue-participants.ts NodeCopies; Q60-44 A, the video plays on
 * everywhere else). Once the file lands, `loading` for each screen: Main waits for its first frame again, as before N2,
 * so a copy done before Go is waited for as it always was.
 */
export class NodeCueCopying {
  /** The cue it last worked out its words for. */
  private told: string | null = null;
  /** That cue, while this computer said its screens are copying its file. */
  private copying: { readonly id: string; readonly mediaId: string } | null = null;

  /**
   * The cue now, as Main's state says it (`whole`: a whole state, Main's first or again after it started again: said
   * again). `copying` for each screen given, once a cue, while its file is not here; nothing for a cue whose file is.
   */
  changed(
    cue: { readonly id: string; readonly mediaId: string } | null | undefined,
    has: (mediaId: string) => boolean,
    screens: readonly string[],
    whole = false,
  ): NodeVideoCueReport[] {
    if (whole) this.told = null;
    if (!cue) {
      this.told = null;
      this.copying = null;
      return [];
    }
    if (cue.id === this.told) return [];
    this.told = cue.id;
    this.copying = has(cue.mediaId) ? null : { id: cue.id, mediaId: cue.mediaId };
    return this.copying ? words(this.copying.id, screens, 'copying') : [];
  }

  /**
   * A copy landed here (media-cache.ts `landed`): if it is the file of the cue its screens were said copying for,
   * `loading` for each, once, so Main lists them again and waits for their first frame, as before N2.
   */
  landed(mediaId: string, screens: readonly string[]): NodeVideoCueReport[] {
    const cue = this.copying;
    if (cue?.mediaId !== mediaId) return [];
    this.copying = null;
    return words(cue.id, screens, 'loading');
  }
}

/** A screen's page subscribing while a cue waits: loaded again (waited for afresh), or still copying the cue's file. */
export const subscribedWord = (hasFile: boolean): NodeVideoCueReport['state'] =>
  hasFile ? 'loading' : 'copying';
