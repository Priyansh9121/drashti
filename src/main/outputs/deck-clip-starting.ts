import type { EngineState } from '../../shared/engine/state';
import type { NotOnScreen } from '../../shared/not-on-screens';
import type { ReportedDeckClip } from '../../shared/screens';

/** RED stub. */
export function deckClipsIn(_raw: unknown): ReportedDeckClip[] | null {
  return null;
}

/** RED stub. */
export class DeckClipStarting {
  heard(
    _screenId: string,
    _clips: ReportedDeckClip[] | null,
    _state: EngineState | null,
    _now: number,
    _screenName: string,
  ): { changed: boolean; log: string | null } {
    return { changed: false, log: null };
  }

  showChanged(_state: EngineState | null): boolean {
    return false;
  }

  screenGone(_screenId: string): boolean {
    return false;
  }

  naming(): boolean {
    return false;
  }

  list(_nameOf: (screenId: string) => string | undefined): NotOnScreen[] {
    return [];
  }
}
