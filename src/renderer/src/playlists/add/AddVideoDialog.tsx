import { OperatorSkeleton30 } from '../../operator/start/OperatorSkeleton';
import { cx } from '../../ui/drawing/cx';
import { SectionTitle } from '../../ui/panels/SectionTitle';
import { FilePlus, Film, Search } from '../../ui/drawing/icons';
import { useEffect, useId, useMemo, useState } from 'react';
import type { PlaylistKind } from '../../../../shared/playlists/playlists';
import { loadMedia, useMedia } from '../../library/list/library-store';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { TextInput } from '../../ui/panels/Field';
import { useRowsDrawn } from '../../ui/lists/rows-drawn';
import { WaitWords } from '../../ui/numbers/Waiting';
import {
  addLibraryVideos,
  importNewVideos,
  libraryVideos,
  pickNewVideos,
  type VideoChoice,
  videoPlace,
} from './add-video';
import { usePlaylists } from '../panel/playlist-store';

/**
 * Add a video…'s two choices (the owner's review, 8 Dec 2026, item 6), side by side in one dialog: the Library's
 * videos to tick (found by name), and Import a new video file…. A smart playlist says what it does with them.
 */
export function AddVideoChoices({
  kind,
  loaded,
  unread = false,
  anyVideos,
  videos,
  chosen,
  query,
  onQuery,
  onToggle,
  onImport,
}: {
  kind: PlaylistKind;
  /** The Library's media read (useMedia's `loaded`). */
  loaded: boolean;
  /** Reading it failed. */
  unread?: boolean;
  /** The Library holds a video at all (else: none by that name). */
  anyVideos: boolean;
  videos: VideoChoice[];
  chosen: readonly string[];
  query: string;
  onQuery: (query: string) => void;
  onToggle: (mediaId: string) => void;
  onImport: () => void;
}) {
  const id = useId();
  const drawn = useRowsDrawn(query, videos.length);
  return (
    // In a low window (a small screen with everything enlarged) the dialog scrolls: the list had no height left at all.
    <div className="flex min-h-0 flex-col gap-4 [@media(max-height:560px)]:shrink-0">
      {kind === 'smart' && (
        <p
          data-testid="add-video-smart"
          className="rounded-md border border-line bg-panel-2 px-3 py-2 text-xs text-muted"
        >
          This playlist follows a folder. A video added here is a row of this playlist only: it is not copied
          into that folder.
        </p>
      )}
      <section aria-labelledby={`${id}-library`} className="flex min-h-0 flex-col gap-2">
        <SectionTitle id={`${id}-library`}>From the Library</SectionTitle>
        <span className="relative flex items-center">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-2 text-faint" />
          <TextInput
            type="search"
            aria-label="Find a video in the Library"
            data-testid="add-video-search"
            className="w-full pl-7"
            placeholder="Part of its name"
            value={query}
            onChange={(e) => {
              onQuery(e.target.value);
            }}
          />
        </span>
        <div className={cx('relative flex min-h-0 flex-col', !loaded && !unread && 'min-h-40')}>
          {!loaded ? (
            <p role="status" className="text-xs text-muted" data-testid="add-video-reading">
              {unread ? (
                'Drashti could not read the Library’s videos: close this and try again, or import a new file below.'
              ) : (
                <WaitWords>Reading the Library…</WaitWords>
              )}
            </p>
          ) : videos.length === 0 ? (
            <p className="text-xs text-muted" data-testid="add-video-none">
              {anyVideos
                ? `No video in the Library has “${query.trim()}” in its name.`
                : 'The Library has no videos yet: import one below.'}
            </p>
          ) : (
            <ul
              data-testid="add-video-list"
              aria-label="The Library’s videos"
              className="max-h-[40vh] min-h-0 space-y-0.5 overflow-y-auto"
            >
              {videos.slice(0, drawn).map((v) => (
                <li key={v.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-panel-2">
                    <input
                      type="checkbox"
                      checked={chosen.includes(v.id)}
                      data-media-id={v.id}
                      className="shrink-0"
                      onChange={() => {
                        onToggle(v.id);
                      }}
                    />
                    <Film size={14} aria-hidden="true" className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate" title={v.name}>
                      {v.name}
                    </span>
                    {v.note && <span className="shrink-0 text-xs text-faint">{v.note}</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <OperatorSkeleton30 identity="add-video" pending={!loaded && !unread} rows />
        </div>
      </section>
      <section
        aria-labelledby={`${id}-new`}
        className="flex flex-col items-start gap-2 border-t border-line pt-3"
      >
        <SectionTitle id={`${id}-new`}>A new video file</SectionTitle>
        <p className="text-xs text-muted">
          Choose a video on this computer: Drashti keeps its own copy in the Library and adds it here. Your
          file stays where it is.
        </p>
        <Button icon={FilePlus} data-testid="add-video-import" onClick={onImport}>
          Import a new video file…
        </Button>
      </section>
    </div>
  );
}

/**
 * Add a video… for `playlistId`, the playlist open when it was asked for (captured: what is added goes there, never
 * to another playlist). From the Library adds the ticked videos (one Undo); Import a new video file… closes this once
 * a file is picked, and the import adds what it makes as it comes in.
 */
export function AddVideoDialog({ playlistId, onClose }: { playlistId: string; onClose: () => void }) {
  const node = usePlaylists((s) => s.tree.find((n) => n.id === playlistId));
  const items = usePlaylists((s) => (s.openId === playlistId ? s.items : null));
  const media = useMedia((s) => s.media);
  const loaded = useMedia((s) => s.loaded);
  const [unread, setUnread] = useState(false);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Read again each time: the Library may have changed since Media was last open.
    loadMedia().catch(() => {
      setUnread(true);
    });
  }, []);
  const here = useMemo(
    () => new Set(items?.flatMap((i) => (i.kind === 'media' ? [i.mediaId] : [])) ?? []),
    [items],
  );
  const videos = useMemo(() => libraryVideos(media, query, here), [media, query, here]);
  if (!node) return null;
  const add = async () => {
    if (chosen.length === 0 || busy) return;
    setBusy(true);
    try {
      if ((await addLibraryVideos(playlistId, chosen)).length > 0) onClose();
    } finally {
      setBusy(false);
    }
  };
  const importNew = async () => {
    const paths = await pickNewVideos();
    if (paths.length === 0) return;
    // Its place is taken as the import starts (importNewVideos), before this closes.
    const done = importNewVideos(playlistId, paths);
    onClose();
    await done;
  };
  return (
    <Dialog
      title={`Add a video to “${node.name}”`}
      subtitle={`One from the Library, or a new video file. It goes ${videoPlace(playlistId).words}.`}
      size="md"
      onClose={onClose}
      testId="add-video-dialog"
      note={chosen.length === 0 && 'Choose a video first.'}
      bodyClassName="flex min-h-0 flex-col gap-3"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            data-testid="add-video-add"
            busy={busy}
            disabled={chosen.length === 0}
            onClick={() => void add()}
          >
            {chosen.length > 1 ? `Add ${String(chosen.length)} videos` : 'Add the video'}
          </Button>
        </>
      }
    >
      <AddVideoChoices
        kind={node.kind}
        loaded={loaded && !unread}
        unread={unread}
        anyVideos={media.some((m) => m.kind === 'video')}
        videos={videos}
        chosen={chosen}
        query={query}
        onQuery={setQuery}
        onToggle={(mediaId) => {
          setChosen((now) => (now.includes(mediaId) ? now.filter((c) => c !== mediaId) : [...now, mediaId]));
        }}
        onImport={() => void importNew()}
      />
    </Dialog>
  );
}
