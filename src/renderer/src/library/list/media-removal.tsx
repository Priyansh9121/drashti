import { create } from 'zustand';
import type { MediaUsage } from '../../../../shared/video-and-sound/media-removal';
import { usageLines } from '../../../../shared/video-and-sound/media-removal';
import { useNotice } from '../../operator/actions';
import { readAfterChange } from '../../playlists/panel/playlist-store';
import { ConfirmDialog } from '../../ui/dialogs/Dialog';
import { mediaAfterChange, useMedia } from './library-store';
import { describeSome, pushRemoval } from '../undo/undo';
import { dustAway31, gatherBack31 } from '../../motion/showpieces/dust';
import { ownNames } from '../../ui/own-names';

/*
 * Deleting media (Session 26a): the media list's Delete key, its rows' trash
 * buttons and their menus all come here, then delete with Undo (shared/video-and-sound/media-removal.ts). Since Session 55 (Part 14,
 * the one right-click menu) it asks first only when the media is on the screens or used (in a playlist, an audio
 * playlist, a slide…), saying where; used nowhere, it is deleted at once, and Undo brings it back.
 */

interface Pending {
  ids: string[];
  names: string[];
  usage: MediaUsage;
}

const usePending = create<{ pending: Pending | null }>(() => ({ pending: null }));

/** Ask before deleting the marked media, or `of` (a row's trash or menu: the marked ones when it is one of them). */
export async function requestMediaRemoval(of?: string): Promise<void> {
  const { marked, media } = useMedia.getState();
  const ids = of !== undefined && !marked.includes(of) ? [of] : marked;
  if (ids.length === 0) return;
  const names = ids.map((id) => media.find((m) => m.id === id)?.name ?? '').filter((n) => n !== '');
  const usage = await window.drashti.media.usage(ids);
  // Used nowhere and not up: nothing to ask; Undo is there.
  if (!usage.live && usageLines(usage, ids.length).length === 0) {
    await confirm({ ids, names, usage });
    return;
  }
  usePending.setState({ pending: { ids, names, usage } });
}

/** Before a removal or its Undo, and what it gives after it: the lists that showed it read again. */
function readAllAfter(): () => Promise<unknown> {
  const [media, playlists] = [mediaAfterChange(), readAfterChange()];
  return () => Promise.all([media(), playlists()]);
}

async function confirm(pending: Pending): Promise<void> {
  usePending.setState({ pending: null });
  const readAgain = readAllAfter();
  const asked = window.drashti.media.remove(pending.ids);
  dustAway31(pending.ids);
  const result = await asked;
  if (!result.ok) {
    useNotice.setState({ text: result.message });
    return;
  }
  // They leave the list at once: what is read again for the rest comes after.
  const gone = new Set(result.ids);
  useMedia.setState((s) => {
    const marked = s.marked.filter((id) => !gone.has(id));
    // The one last clicked, while it is one of the chosen ones left: no longer "just taken out" of those that went.
    const media = s.media.filter((m) => !gone.has(m.id));
    return {
      media,
      marked,
      anchorId: s.anchorId !== null && marked.includes(s.anchorId) ? s.anchorId : null,
    };
  });
  const { ids } = result;
  // Before the lists are read again: an Undo pressed meanwhile took back the change before this one (alpha.31).
  pushRemoval({
    text: `Deleted ${describeSome(pending.names, ids.length, 'media file')}`,
    restore: async () => {
      gatherBack31(ids);
      const again = readAllAfter();
      const back = await window.drashti.media.restore(ids);
      await again();
      return back;
    },
  });
  await readAgain();
}

export function cancelMediaRemoval(): void {
  usePending.setState({ pending: null });
}

/** "Delete “Darshan.jpg”?", saying where it is used. Cancel has the focus; Undo brings it back. */
export function MediaRemoveConfirm({ undoKey }: { undoKey: string }) {
  const pending = usePending((s) => s.pending);
  if (!pending) return null;
  const count = pending.ids.length;
  const what = count === 1 ? `“${pending.names[0] ?? 'this media file'}”` : `${String(count)} media files`;
  const lines = usageLines(pending.usage, count);
  return (
    <ConfirmDialog
      title={`Delete ${what}?`}
      confirmLabel="Delete"
      onCancel={cancelMediaRemoval}
      onConfirm={() => void confirm(pending)}
      testId="media-remove-confirm"
    >
      {lines.length === 0 ? (
        <p data-testid="media-usage">Nothing uses {count === 1 ? 'it' : 'them'}.</p>
      ) : (
        <>
          <p>{count === 1 ? 'It is used in:' : 'They are used in:'}</p>
          <ul className="list-disc space-y-0.5 pl-5" data-testid="media-usage">
            {lines.map((line) => (
              <li key={line}>{ownNames(line)}</li>
            ))}
          </ul>
        </>
      )}
      {pending.usage.live && (
        <p className="text-warning-fg">
          {count === 1 ? 'It is' : 'One of them is'} on the screens now. It stays up until you change it.
        </p>
      )}
      <p>
        You can bring {count === 1 ? 'it' : 'them'} back with Undo ({undoKey}), with everything it was in.
      </p>
    </ConfirmDialog>
  );
}
