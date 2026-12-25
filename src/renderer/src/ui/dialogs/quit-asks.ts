import { useEffect, useEffectEvent } from 'react';
import type { DraftWindow } from '../../../../shared/bridge/drafts';

/**
 * A dialog that holds changes until they are saved (alpha.31): main is told whether it does, so a quit with nothing on
 * the screens has it ask first (main/windows/unsaved-drafts.ts). `answering`: its question is open, or it is saving.
 */
export function useQuitAsks(what: DraftWindow, dirty: boolean, answering: boolean, ask: () => void): void {
  useEffect(() => {
    void window.drashti.drafts.dirty(what, dirty);
  }, [what, dirty]);
  // Told again once the question is gone with the changes kept, as a quit may wait for its answer.
  const stays = dirty && !answering;
  useEffect(() => {
    if (stays) void window.drashti.drafts.dirty(what, true);
  }, [what, stays]);
  const asked = useEffectEvent((which: DraftWindow) => {
    if (which === what) ask();
  });
  useEffect(
    () =>
      window.drashti.drafts.onAskClose((which) => {
        asked(which);
      }),
    [],
  );
  // Gone with the page (Simple Mode, a window that stopped working): nobody is there to ask, so no quit waits for it.
  useEffect(
    () => () => {
      void window.drashti.drafts.dirty(what, false);
    },
    [what],
  );
}
