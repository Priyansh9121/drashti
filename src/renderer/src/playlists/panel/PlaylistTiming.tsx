import { formatDuration } from '../../../../shared/words/format';
import { playbackLeftMs } from '../../../../shared/video-and-sound/media';
import {
  playlistLeftMs,
  playlistTotals,
  type PlaylistPlayback,
} from '../../../../shared/playlists/playlist-playback';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { wallAhead } from '../../../../shared/messages-and-timers/wall-clock';
import { useEngine } from '../../engine/engine-store';
import { useNow } from '../../render/timer/useNow';
import { plural } from '../../ui/drawing/text';
import { useLongWait, WaitWords } from '../../ui/numbers/Waiting';

/** A wait goes unsaid for its first half second; the line keeps its room, so nothing under it moves. */
const Reading = () => (useLongWait() ? <WaitWords>Reading…</WaitWords> : '\u00a0');

/** The only clock here ticks once a second, in this small operator-only line. */
export function PlaylistTiming({
  playlistId,
  items,
  unread,
  playback,
}: {
  playlistId: string;
  items: readonly PlaylistItemInfo[];
  /** Why its rows are not known, so that no number is said: they are on their way, or could not be read. */
  unread?: 'reading' | 'failed' | null;
  playback?: PlaylistPlayback;
}) {
  const now = useNow(1000);
  const state = useEngine((s) => s.state);
  const totals = playlistTotals(items, playback);
  const cursor = state?.live.playlist;
  const item = cursor?.playlistId === playlistId ? items.find((i) => i.id === cursor.itemId) : null;
  const bg = state?.layers.background;
  const audio = state?.layers.audio;
  const layer =
    item?.kind !== 'media'
      ? null
      : item.media === 'video' && bg?.kind === 'media' && bg.mediaId === item.mediaId && !state?.layers.slide
        ? bg
        : item.media === 'audio' && audio?.mediaId === item.mediaId && !audio.music
          ? audio
          : null;
  const duration = layer?.durationMs ?? (item?.kind === 'media' ? item.durationMs : null);
  const left =
    layer &&
    duration != null &&
    !layer.loop &&
    !layer.seek?.paused &&
    !('pausedAtMs' in layer && layer.pausedAtMs !== undefined)
      ? playbackLeftMs(layer, duration, now)
      : null;
  const chain =
    item && left !== null
      ? playlistLeftMs(
          items,
          playback?.playOrder ?? [],
          item.id,
          left,
          playback?.repeatAll ?? false,
          playback?.crossfadeMs ?? 0,
        )
      : null;
  const endsAt = chain !== null && chain > 0 ? now + wallAhead() + chain : null;
  return (
    // Under the playlist's name, not its icon (alpha.27, ui-centre11): 12 px of the header's edge, the 16 px icon and its
    // 6 px gap; where the icon goes, --under-name says so (styles/look.css).
    <div className="flex shrink-0 flex-wrap gap-x-3 gap-y-0.5 border-b border-line py-1 pr-3 pl-[var(--under-name,34px)] text-xs text-muted">
      <span data-testid="playlist-totals">
        {unread ? (
          unread === 'reading' ? (
            <Reading />
          ) : (
            '\u00a0'
          )
        ) : (
          <>
            {plural(totals.rows, 'row')}
            {items.some((item) => item.kind === 'media' && item.media !== 'image')
              ? ` · videos and sounds ${formatDuration(totals.durationMs)}`
              : ''}
            {totals.unknown
              ? ` · ${String(totals.unknown)} length${totals.unknown === 1 ? '' : 's'} not known yet`
              : ''}
          </>
        )}
      </span>
      {endsAt !== null && (
        <span data-testid="playlist-ends-at" data-ends-at={Math.round(endsAt)}>
          Ends at {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(endsAt)}
        </span>
      )}
    </div>
  );
}
