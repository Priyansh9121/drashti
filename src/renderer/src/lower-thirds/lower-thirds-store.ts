import { create } from 'zustand';
import type { LowerThird, LowerThirdsResult, StudioOpen } from '../../../shared/lower-thirds/lower-thirds';
import {
  lowerThirdName,
  STUDIO_CLOSED_PRACTICE,
  STUDIO_KEPT_PRACTICE,
} from '../../../shared/lower-thirds/lower-third-words';
import { atOnce, backIn } from '../library/undo/at-once';
import { describeSome } from '../library/undo/undo';
import { dispatch, useNotice } from '../operator/actions';
import { stopPractice, usePractice } from '../practice/practice-store';
import { dustAway31, gatherBack31 } from '../motion/showpieces/dust';
import { SAVED_STYLES } from '../render/lower-third/films-load';
import { writePersisted } from '../ui/panels/persist';

/*
 * The Lower Thirds panel's state (Session 44): the library's lower thirds, and those chosen together to delete at
 * once. They are made and changed in the Lower Thirds studio, a window of its own (Session 55, Part 16).
 */

interface LowerThirdsState {
  list: LowerThird[] | null;
  /** Chosen together (Session 44's choosing many). */
  marked: string[];
  anchor: string | null;
}

export const useLowerThirds = create<LowerThirdsState>(() => ({
  list: null,
  marked: [],
  anchor: null,
}));

/** Their styles are kept for the screens' own pages, which make those ready first (render/lower-third/films/ahead.ts). */
function heard(list: LowerThird[]): void {
  lists.told(list);
  writePersisted(SAVED_STYLES, [...new Set(list.map((l) => l.look.style))]);
}

/** The list as Main has it, and laid over it what is on its way there (library/undo/at-once.ts). */
const lists = atOnce<LowerThird[] | null>(
  () => useLowerThirds.getState().list,
  (list) => {
    useLowerThirds.setState({ list });
  },
);

let connected = false;
/** Read the list, and follow it as it changes (once per window). */
export function connectLowerThirds(): void {
  if (connected) return;
  connected = true;
  window.drashti.lowerThirds.onChanged(heard);
  void window.drashti.lowerThirds.list().then(heard);
}

/**
 * The Lower Thirds studio (Session 55, Part 16), on one, a new one, or as it was. Not in the practice show (rc4
 * review 9, finding 1): the studio's Show and Hide work the hall's real screens, and it is a window of its own that
 * never hears of the practice show, so the bar's Lower Thirds and the Tools menu open nothing there and say why (one
 * open already closes as it begins: closeStudioAsPracticeBegins).
 */
export async function openStudio(open: StudioOpen): Promise<void> {
  if (usePractice.getState().on) {
    useNotice.setState({
      text: 'Practice is on: Lower Thirds work the hall’s screens. Stop practising first.',
    });
    return;
  }
  const r = await window.drashti.lowerThirds.studio(open);
  if (!r.ok) useNotice.setState({ text: r.message });
}

/**
 * A studio open before the practice show began closes as it begins (rc4 review 9): its Show and Hide work the hall's
 * screens, and it never hears of the practice show. Only that is asked of the main process; the practice itself stays
 * in the operator window. Followed once by the operator window (App); gives back the unfollow.
 */
export function closeStudioAsPracticeBegins(): () => void {
  return usePractice.subscribe((now, was) => {
    if (!now.on || was.on) return;
    // Review 10: with changes not saved, the studio asks first; kept open, practice stops. One line says which.
    void window.drashti.lowerThirds.closeStudio('practice').then(
      (how) => {
        if (how === 'closed') useNotice.setState({ text: STUDIO_CLOSED_PRACTICE });
        if (how !== 'kept' || !usePractice.getState().on) return;
        stopPractice();
        useNotice.setState({ text: STUDIO_KEPT_PRACTICE });
      },
      () => null,
    );
  });
}

/** Show it, or hide it when it is the one up (one button for both). */
export function showOrHide(lowerThird: LowerThird, up: boolean): Promise<void> {
  return up ? dispatch({ type: 'hideLowerThird' }) : dispatch({ type: 'showLowerThird', lowerThird });
}

/** Delete several at once; one Undo brings them all back. */
export async function deleteLowerThirds(ids: readonly string[]): Promise<void> {
  const { list: all, marked, anchor } = useLowerThirds.getState();
  const names = ids.map((id) => lowerThirdName(all?.find((l) => l.id === id)?.lines ?? []));
  const gone = new Set(ids);
  dustAway31(ids);
  useLowerThirds.setState({ marked: [], anchor: null });
  const out = lists.change(
    (list) => list?.filter((l) => !gone.has(l.id)) ?? null,
    () => window.drashti.lowerThirds.remove([...ids]),
    {
      refused: (text) => {
        useNotice.setState({ text });
        useLowerThirds.setState((s) => (s.marked.length === 0 ? { marked, anchor } : s));
      },
      undo: {
        text: `Deleted ${describeSome(names, ids.length, 'lower third')}`,
        restore: () => {
          gatherBack31(ids);
          return lists.change(
            (list) => list && backIn(all ?? [], gone)(list),
            async (): Promise<LowerThirdsResult> => {
              const removed = await out.answer;
              return removed.ok
                ? window.drashti.lowerThirds.restore([...removed.ids])
                : { ok: true, ids: [] };
            },
          ).answer;
        },
      },
    },
  );
  await out.answer;
}
