import type { LiveCursor } from '../../shared/engine/state';
import type { ContinueAt } from '../../shared/today';

/* RED STUB (alpha.28 UI pass, P8): filled in by the next commit. */

export interface ContinueKeeperDeps {
  saved: unknown;
  save: (value: ContinueAt) => void;
  now: () => Date;
}

export class ContinueKeeper {
  constructor(_deps: ContinueKeeperDeps) {}
  opened(_playlistId: string | null): void {}
  live(_cursor: LiveCursor): void {}
  view(): ContinueAt | null {
    return null;
  }
}
