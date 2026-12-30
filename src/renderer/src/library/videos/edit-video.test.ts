import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import type { RowTrimView } from '../../../../shared/video-and-sound/trim';
import { fileMenuEntries, type FileTarget } from '../../files/file-menu';
import { openMarkers, openPlaylistTrim, useMarkersDialog } from '../../markers/markers-dialog';
import type { ComingNote } from '../../../../shared/library/import';
import { useNotice } from '../../operator/actions';
import { watchComing } from '../import/coming-store';
import { closeEditVideo, useEditVideo } from './edit-video';

const media = (kind: 'video' | 'audio'): MediaSummary => ({
  id: kind,
  name: `Placeholder ${kind}`,
  kind,
  missing: false,
  unplayable: null,
  format: null,
  convertedTo: null,
});
const row = (kind: 'video' | 'audio'): RowTrimView => ({
  ...{ kind, itemId: 'row', mediaId: 'old-cut', sourceId: kind, sourceName: `Placeholder ${kind}` },
  canReset: true,
  markers: { startMs: 500, endMs: null, markers: [] },
});
afterEach(() => {
  closeEditVideo();
  useMarkersDialog.setState({ media: null, trim: null });
  vi.unstubAllGlobals();
});

describe('Edit video… is a video’s one window (alpha.33)', () => {
  it('is the one entry for a video wherever it is, and only where the video is ready', () => {
    for (const place of ['media', 'playlist', 'library'] as const)
      for (const simple of [false, true]) {
        const target: FileTarget = { kind: 'video', place, mediaId: 'video', name: 'Placeholder.mp4' };
        const labels = (t: FileTarget) => fileMenuEntries(t, 'darwin', { simple }).map((e) => e.label);
        expect(labels({ ...target, trim: () => undefined })).toEqual(['Edit video…']);
        expect(labels(target)).toEqual([]);
      }
  });

  it('opens from Media for every place, and from a row with that row’s own trim, on the original', async () => {
    openMarkers(media('video'));
    expect(useEditVideo.getState()).toEqual({ file: { id: 'video', name: 'Placeholder video' }, row: null });
    expect(useMarkersDialog.getState().media).toBeNull();
    const trim = row('video');
    vi.stubGlobal('window', { drashti: { media: { rowTrim: () => Promise.resolve(trim) } } });
    await openPlaylistTrim('row');
    expect(useEditVideo.getState()).toEqual({ file: { id: 'video', name: 'Placeholder video' }, row: trim });
  });

  it('says of a video still being copied that it is, never that it is unavailable or to be added again', async () => {
    let tell: (word: { rows: []; notes: ComingNote[] }) => void = () => undefined;
    const library = {
      comingNotes: () => Promise.resolve([]),
      onComing: (hear: typeof tell) => {
        tell = hear;
      },
    };
    vi.stubGlobal('window', { drashti: { library, media: { rowTrim: () => Promise.resolve(null) } } });
    watchComing();
    await library.comingNotes();
    tell({ rows: [], notes: [{ id: 'video', note: null }] });
    openMarkers(media('video'));
    expect(useEditVideo.getState().file).toBeNull();
    expect(useNotice.getState().text).toContain('still being copied');
    useNotice.setState({ text: null });
    await openPlaylistTrim('row', 'video', 'video');
    expect(useNotice.getState().text).toContain('still being copied');
    tell({ rows: [], notes: [] });
    await openPlaylistTrim('row', 'video', 'video');
    expect(useNotice.getState().text).toContain('unavailable');
    openMarkers(media('video'));
    expect(useEditVideo.getState().file?.id).toBe('video');
  });

  it('leaves a sound its own window', async () => {
    openMarkers(media('audio'));
    expect(useMarkersDialog.getState().media?.id).toBe('audio');
    vi.stubGlobal('window', { drashti: { media: { rowTrim: () => Promise.resolve(row('audio')) } } });
    await openPlaylistTrim('row', 'audio');
    expect(useMarkersDialog.getState().trim?.kind).toBe('audio');
    expect(useEditVideo.getState().file).toBeNull();
  });
});
