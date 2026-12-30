import { create } from 'zustand';
import type { MediaSummary, PlaylistItemInfo } from '../../../shared/playlists/playlists';
import type { RowTrimView, TrimMediaKind } from '../../../shared/video-and-sound/trim';
import { isComing } from '../library/import/coming-store';
import { openEditVideo } from '../library/videos/edit-video';
import { useNotice } from '../operator/actions';

/*
 * What opens a file's start, end and markers, or a row's trim: a sound's in this dialog, a video's in Edit video…
 * (library/videos/edit-video.ts). The windows themselves come late (operator/LazyDialogs.tsx).
 */
export const useMarkersDialog = create<{ media: MediaSummary | null; trim: RowTrimView | null }>(() => ({
  media: null,
  trim: null,
}));

/** Its start, end and edits are written to Drashti's own copy, which is not there yet: said, never "unavailable". */
const sayComing = (kind?: TrimMediaKind) =>
  useNotice.setState({
    text:
      kind === 'audio'
        ? 'This sound is still being copied into Drashti. It plays already: open Trim once it is in.'
        : 'This video is still being copied into Drashti. It plays already: open Edit video… once it is in.',
  });

export function openMarkers(media: MediaSummary): void {
  if (media.kind === 'video') {
    if (isComing(media.id)) {
      sayComing();
      return;
    }
    openEditVideo(media);
    return;
  }
  useMarkersDialog.setState({ media, trim: null });
}

export async function openPlaylistTrim(
  itemId: string,
  kind?: TrimMediaKind,
  mediaId?: string,
): Promise<void> {
  const trim = await window.drashti.media.rowTrim(itemId);
  if (!trim) {
    if (mediaId !== undefined && isComing(mediaId)) {
      sayComing(kind);
      return;
    }
    useNotice.setState({
      text:
        kind === 'audio'
          ? 'The original audio is unavailable. Add it to the playlist again.'
          : 'The original video is unavailable. Add the original video to the playlist again.',
    });
    return;
  }
  if (trim.kind === 'video') {
    openEditVideo({ id: trim.sourceId, name: trim.sourceName }, trim);
    return;
  }
  useMarkersDialog.setState({
    trim,
    media: {
      id: trim.sourceId,
      name: trim.sourceName,
      kind: trim.kind,
      missing: false,
      unplayable: null,
      format: null,
      convertedTo: null,
    },
  });
}

/** A playlist's media item as this dialog takes it (Session 26e: it opens from a card and the slide grid too). */
export const markersMedia = (item: Extract<PlaylistItemInfo, { kind: 'media' }>): MediaSummary => ({
  id: item.mediaId,
  name: item.label,
  kind: item.media,
  missing: item.missing,
  unplayable: item.unplayable,
  format: null,
  convertedTo: null,
});

export const closeMarkers = () => {
  useMarkersDialog.setState({ media: null, trim: null });
};
