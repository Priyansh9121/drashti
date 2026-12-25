import type { NodeVideoCueReport } from '../../shared/nodes/nodes';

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
 * Told `copying`, Main does not wait for it (engine/videos/cue-participants.ts NodeCopies; Q60-44 A, the video plays on
 * everywhere else). Once the file lands, `loading` for each screen: Main waits for its first frame again, as before N2,
 * so a copy done before Go is waited for as it always was. A page that says a cue ready before it draws it (its warm-up,
 * or a key and fill screen under a cover: K27) says so once a cue, and this computer drops that word while the file is
 * copying (engine/videos/cue-ready-word.ts nodeCueWord): it is kept, and said, `ready`, as the file lands (K30, bh-review
 * B2-1). Before, Main listed that screen again as loading and Go waited for good.
 */
export class NodeCueCopying {
  /** The cue it last worked out its words for. */
  private told: string | null = null;
  /** That cue, while this computer said its screens are copying its file, and the screens that said it ready since. */
  private copying: { readonly id: string; readonly mediaId: string; readonly said: Set<string> } | null =
    null;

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
    const said = this.copying?.id === cue.id ? this.copying.said : new Set<string>();
    this.copying = has(cue.mediaId) ? null : { id: cue.id, mediaId: cue.mediaId, said };
    return this.copying ? words(this.copying.id, screens, 'copying') : [];
  }

  /**
   * A hall page's picture word that node-app.ts dropped (`word` as engine/videos/cue-ready-word.ts cueReadyWord reads it): one
   * on the cue whose file is still copying is kept, a ready (K30) until the file lands, anything else forgetting it.
   */
  dropped(cueId: unknown, screenId: string | undefined, word: boolean | 'withdrawn' | null): void {
    const cue = this.copying;
    if (word === null || !screenId || cue === null || cue.id !== cueId) return;
    if (word === true) cue.said.add(screenId);
    else cue.said.delete(screenId);
  }

  /**
   * A copy landed here (media-cache.ts `landed`): if it is the file of the cue its screens were said copying for,
   * `loading` for each, once, so Main lists them again and waits for their first frame, as before N2; `ready` for a
   * screen that said it meanwhile (`dropped`, K30), so Main lists it again and counts it.
   */
  landed(mediaId: string, screens: readonly string[]): NodeVideoCueReport[] {
    const cue = this.copying;
    if (cue?.mediaId !== mediaId) return [];
    this.copying = null;
    return screens.map((screenId): NodeVideoCueReport => ({
      cueId: cue.id,
      screenId,
      state: cue.said.has(screenId) ? 'ready' : 'loading',
    }));
  }
}

/** A screen's page subscribing while a cue waits: loaded again (waited for afresh), or still copying the cue's file. */
export const subscribedWord = (hasFile: boolean): NodeVideoCueReport['state'] =>
  hasFile ? 'loading' : 'copying';
