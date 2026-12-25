import { useMemo } from 'react';
import type { EngineState, UpNext } from '../../../../shared/engine/state';
import { backgroundCueOf, soundCueOf } from '../../../../shared/library/library';
import { itemPlayOrder, playOrder } from '../../../../shared/playlists/order';
import { playbackTranslationSlide } from '../../../../shared/library/prepared-translation-view';
import { useEngine } from '../../engine/engine-store';
import { useLibrary } from '../../library/list/library-store';
import { nextAt, nextKey } from '../../playlists/rows/next-row';
import { usePractice } from '../../practice/practice-store';
import { isUp31, nextOpens, nextWaits31, useGoing31 } from '../actions';
import { useMode } from '../top-bar/mode-store';

type Opened = Pick<ReturnType<typeof useLibrary.getState>, 'doc' | 'item'>;

/**
 * What is open in the middle, as Next puts it up (actions.ts): a picture, a video, a sound, a video input, or a
 * presentation's first slide in the order it plays, with what its cues put behind it, said as the engine says what comes
 * next (main/engine/show/show-engine.ts, slideUpNext). Null while its slides are not read yet, or it has none.
 */
export function openedAsNext(
  { doc, item }: Opened,
  up: Pick<EngineState['layers'], 'background' | 'audio'>,
): UpNext | null {
  if (item?.kind === 'media')
    return { kind: 'media', itemId: item.id, mediaId: item.mediaId, media: item.media, label: item.label };
  // By its name, as each computer finds its own (render: NextPicture); which input it is here is the engine's to say.
  if (item?.kind === 'input')
    return { kind: 'input', itemId: item.id, inputId: '', name: item.name, label: item.label };
  if (!doc || (item && (item.kind !== 'presentation' || item.presentationId !== doc.id))) return null;
  const { slides } = item
    ? itemPlayOrder(doc, item.order, item.id)
    : playOrder(doc, doc.selectedArrangementId);
  const first = slides[0]?.slide;
  if (!first) return null;
  const cue = backgroundCueOf(first.cues);
  const behind = cue?.background;
  const sound = soundCueOf(first.cues);
  // A file that is gone but still up, or still playing, is carried on: never said to be missing.
  const gone =
    cue?.missing === true &&
    behind?.kind === 'media' &&
    !(up.background?.kind === 'media' && up.background.mediaId === behind.mediaId);
  const unheard =
    sound?.missing === true &&
    up.audio?.mediaId !== sound.mediaId &&
    up.audio?.over?.mediaId !== sound.mediaId;
  return {
    kind: 'slide',
    presentationId: doc.id,
    slideIndex: 0,
    slide: playbackTranslationSlide(first.slide),
    background: cue?.unplayable === null && !cue.missing && behind?.kind === 'media' ? behind : null,
    ...(behind?.kind === 'input' ? { input: behind.name } : {}),
    ...(gone ? { fileMissing: cue.name } : {}),
    ...(unheard ? { soundMissing: sound.name } : {}),
    ...(first.slide.deck ? { step: 0 } : {}),
    // Chosen, not the next in line: its words never say "(next item)".
    itemId: null,
    notes: first.notes,
  };
}

/** What the middle has open; while a go this window sent is not up yet, what it had as it was sent (useGoing31). */
function useOpen31(): Parameters<typeof nextOpens>[1] {
  const selectedId = useLibrary((s) => s.selectedId);
  const doc = useLibrary((s) => s.doc);
  const item = useLibrary((s) => s.item);
  const going = useGoing31((s) => s.going);
  const waits = useEngine((s) => going !== null && !isUp31(s.state?.live, going.asked));
  return waits && going ? going.open : { selectedId, doc, item };
}

/** Whether Next starts what is open though something else is up or next: with neither, Up next has its own words. */
function startsOpen(state: EngineState | null, open: Parameters<typeof nextOpens>[1]): boolean {
  const live = state?.live;
  const going =
    live?.presentationId != null ||
    live?.playlist != null ||
    (state?.next ?? null) !== null ||
    (state?.layers.background != null && state.layers.slide === null);
  return going && nextOpens(live, open) !== null;
}

/**
 * What this window's Next puts up, for Up next under LIVE. The engine's `next` goes on from what is live; but in Pro
 * Mode, Next starts what is open in the middle while that is not what is live (actions.ts), and Up next named the live
 * one's next slide all the same (alpha.31, the critic's walk). Simple Mode's Next and the practice show's go on from what
 * is live, whatever is open. `opens`: Next starts what is open, though its picture is not here yet. Chosen but it could
 * not be read, Next puts up nothing, so nothing is next.
 */
export function useNextPuts31(state: EngineState | null): { next: UpNext | null; opens: boolean } {
  const simple = useMode((s) => s.mode === 'simple');
  const practising = usePractice((s) => s.on);
  const { selectedId, doc, item } = useOpen31();
  const pro = !simple && !practising;
  const opens = pro && startsOpen(state, { selectedId, doc, item });
  const unread = useLibrary((s) => s.unreadId !== null && s.unreadId === selectedId);
  const background = state?.layers.background ?? null;
  const audio = state?.layers.audio ?? null;
  const opened = useMemo(
    () => (opens ? openedAsNext({ doc, item }, { background, audio }) : null),
    [opens, doc, item, background, audio],
  );
  if (pro && unread && nextWaits31(state?.live, { selectedId, doc, item }))
    return { next: null, opens: false };
  return { next: opens ? opened : (state?.next ?? null), opens };
}

/** The row of the opened one's first slide, as nextKey's string (playlists/rows/next-row.ts); null where it has no slides. */
function openedRowKey({ doc, item }: Opened): string | null {
  if (item && item.kind !== 'presentation') return null;
  const presentationId = item?.presentationId ?? doc?.id;
  if (presentationId === undefined) return null;
  // From its item, or, with none, in the order the presentation's own rows are drawn in.
  const order = doc && !item ? playOrder(doc, doc.selectedArrangementId) : null;
  return nextKey({
    presentationId,
    slideId: order?.slides[0]?.slide.id ?? '',
    itemId: item?.id ?? null,
    slideIndex: 0,
    live: { presentationId, itemId: null, arrangementId: order?.arrangementId ?? null },
  });
}

/**
 * The slide's row to mark NEXT in the middle, as nextKey's string: the one Up next shows (useNextPuts31), so with
 * something open that Next starts, its first slide's, never the live one's next.
 */
export function useNextRowKey31(): string | null {
  const simple = useMode((s) => s.mode === 'simple');
  const practising = usePractice((s) => s.on);
  const { selectedId, doc, item } = useOpen31();
  const unread = useLibrary((s) => s.unreadId !== null && s.unreadId === selectedId);
  const opened = useMemo(() => openedRowKey({ doc, item }), [doc, item]);
  return useEngine((s) => {
    const open = { selectedId, doc, item };
    if (!simple && !practising) {
      if (startsOpen(s.state, open)) return opened;
      if (unread && nextWaits31(s.state?.live, open)) return null;
    }
    return nextKey(nextAt(s.state?.next, s.state?.live));
  });
}
