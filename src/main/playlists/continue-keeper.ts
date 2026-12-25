import type { LiveCursor } from '../../shared/engine/state';
import {
  type ContinueAt,
  continueFromLive,
  continueFromOpened,
  readContinueAt,
} from '../../shared/calendar/today';

/*
 * Today's Continue as the main process keeps it (alpha.28 UI pass, P8; the owner's yes to the pass's one saved
 * setting, shared/calendar/today.ts): it follows the playlist the operator window opens (playlists:opened) and the row and
 * slide the show puts up from a playlist (the engine's cursor), and saves only when that changes, through the
 * library's later writes (one waiting write per setting, never in the show's way). The practice show never reaches
 * here (it stays in the window). Today reads it with playlists:today.
 */

export interface ContinueKeeperDeps {
  /** What the library holds (settings.get), read once as Drashti starts. */
  saved: unknown;
  save: (value: ContinueAt) => void;
  now: () => Date;
}

export class ContinueKeeper {
  private at: ContinueAt | null;

  constructor(private readonly deps: ContinueKeeperDeps) {
    this.at = readContinueAt(deps.saved);
  }

  /** The operator window opened a playlist, or closed it (null). */
  opened(playlistId: string | null): void {
    this.keep(continueFromOpened(this.at, playlistId, this.deps.now().toISOString()));
  }

  /** The show's cursor, as the engine says it changed (many times a second while a video or timer runs). */
  live(cursor: LiveCursor): void {
    if (cursor.playlist === null) return;
    this.keep(continueFromLive(this.at, cursor, this.deps.now().toISOString()));
  }

  view(): ContinueAt | null {
    return this.at;
  }

  private keep(next: ContinueAt | null): void {
    if (next === null || next === this.at) return;
    this.at = next;
    this.deps.save(next);
  }
}
