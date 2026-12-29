import { folderOf, kindRank, partTitle } from '../../../../shared/playlists/folder-order';
import { mediaKindIcon } from '../../library/list/MediaList';
import { Presentation } from '../../ui/drawing/icons';
import { Truncate } from '../../ui/lists/Truncate';
import { WaitWords } from '../../ui/numbers/Waiting';
import { useSmart } from '../panel/smart-store';

const NONE: readonly string[] = [];
const ICONS = [mediaKindIcon.video, Presentation, Presentation, mediaKindIcon.image, mediaKindIcon.audio];

/**
 * The files on their way into a smart playlist's folder shown now (alpha.33): the list said "This playlist is empty" for
 * the half a minute eight files took, and then had them all at once. `folder`: its header's words; null for every one.
 */
export function useComing(playlistId: string, folder: string | null): readonly string[] {
  const coming = useSmart((s) => s.views[playlistId]?.coming) ?? NONE;
  return folder === null ? coming : coming.filter((path) => partTitle(folderOf(path)) === folder);
}

/** A row each, under the rows that are in: its name, and whether it waits or is being brought in. Nothing to press. */
export function ComingRows({ playlistId, coming }: { playlistId: string; coming: readonly string[] }) {
  const now = useSmart((s) => s.views[playlistId]?.now ?? null);
  return coming.map((path) => {
    const KindIcon = ICONS[kindRank(path)] ?? Presentation;
    return (
      <li
        key={path}
        data-testid="coming-row"
        data-now={path === now ? 'true' : undefined}
        className="flex min-h-11 items-center gap-2 rounded-md border border-dashed border-line py-1.5 pr-10 pl-2.5 text-muted"
      >
        <span className="w-6 shrink-0" />
        <span className="flex aspect-video w-20 shrink-0 items-center justify-center rounded-sm border border-line bg-panel-3">
          <KindIcon size={20} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <Truncate text={path.split('/').at(-1) ?? path} className="text-sm" />
          <span className="block text-xs">
            {path === now ? <WaitWords kind="files">Coming in…</WaitWords> : 'Waiting'}
          </span>
        </span>
      </li>
    );
  });
}
