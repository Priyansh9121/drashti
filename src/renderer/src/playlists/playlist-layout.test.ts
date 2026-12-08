import { gridInsertionIndex } from './playlist-layout-geometry';
import { describe, expect, it } from 'vitest';
import type { PlaylistLayout } from './PlaylistLayout';
import {
  isPlaylistLayout,
  isPlaylistPreviewWidth,
  PLAYLIST_PREVIEW_SIZES,
  playlistViewEntries,
  playlistViewTitle,
} from './PlaylistLayout';

describe('stored playlist view preferences', () => {
  it('accepts only supported layouts and safely rejects old or corrupt values', () => {
    for (const layout of ['list', 'grid', 'cards']) expect(isPlaylistLayout(layout)).toBe(true);
    for (const value of [null, {}, 'tiles', '', 1]) expect(isPlaylistLayout(value)).toBe(false);
  });
  it('bounds preview size without accepting nonnumeric or nonfinite values', () => {
    for (const width of [160, 208, 320]) expect(isPlaylistPreviewWidth(width)).toBe(true);
    for (const value of [159, 321, 208.5, NaN, Infinity, '208', null])
      expect(isPlaylistPreviewWidth(value)).toBe(false);
  });
});

/*
 * The View control is one icon in the open playlist's header and the slides' heading (J1, the owner's "Compact icons,
 * same row", 8 Dec 2026): its menu holds the three views and, for the grid and cards, the preview sizes, each a radio
 * choice ticked when it is the one in use; its name and tooltip begin with View and say what is in use.
 */
describe('the View menu in the header rows', () => {
  const viewOf = (layout: PlaylistLayout, width: number) => {
    const chosen: (['layout', PlaylistLayout] | ['width', number])[] = [];
    return {
      layout,
      width,
      setLayout: (to: PlaylistLayout) => chosen.push(['layout', to]),
      setWidth: (to: number) => chosen.push(['width', to]),
      chosen,
    };
  };
  const shape = (view: ReturnType<typeof viewOf>) =>
    playlistViewEntries(view).map(({ label, checked, radio, separatorBefore }) => ({
      label,
      checked,
      radio,
      separatorBefore: separatorBefore ?? false,
    }));

  it('offers List, Thumbnail grid and Large preview cards as radio choices, the one in use ticked; no sizes in List', () => {
    expect(shape(viewOf('list', 208))).toEqual([
      { label: 'List', checked: true, radio: true, separatorBefore: false },
      { label: 'Thumbnail grid', checked: false, radio: true, separatorBefore: false },
      { label: 'Large preview cards', checked: false, radio: true, separatorBefore: false },
    ]);
  });

  it('offers the preview sizes in the grid and the cards, after a line, the stored size ticked', () => {
    for (const layout of ['grid', 'cards'] as const) {
      const entries = shape(viewOf(layout, 160));
      expect(entries.map((e) => e.label)).toEqual([
        'List',
        'Thumbnail grid',
        'Large preview cards',
        'Preview size: Small',
        'Preview size: Medium',
        'Preview size: Large',
        'Preview size: Extra large',
      ]);
      expect(entries.filter((e) => e.checked).map((e) => e.label)).toEqual([
        layout === 'grid' ? 'Thumbnail grid' : 'Large preview cards',
        'Preview size: Small',
      ]);
      expect(entries.every((e) => e.radio)).toBe(true);
      expect(entries.filter((e) => e.separatorBefore).map((e) => e.label)).toEqual(['Preview size: Small']);
    }
  });

  it('keeps a stored size between the presets (the earlier slider’s) as it is, ticking no size', () => {
    expect(isPlaylistPreviewWidth(176)).toBe(true);
    const entries = shape(viewOf('grid', 176));
    expect(entries.filter((e) => e.label.startsWith('Preview size') && e.checked)).toEqual([]);
    expect(playlistViewTitle('grid', 176)).toBe('View: Thumbnail grid');
  });

  it('sets the view or the size chosen, and nothing else', () => {
    for (const [label, expected] of [
      ['List', ['layout', 'list']],
      ['Thumbnail grid', ['layout', 'grid']],
      ['Large preview cards', ['layout', 'cards']],
      ['Preview size: Small', ['width', 160]],
      ['Preview size: Medium', ['width', 208]],
      ['Preview size: Large', ['width', 256]],
      ['Preview size: Extra large', ['width', 320]],
    ] as const) {
      const view = viewOf('cards', 208);
      const entry = playlistViewEntries(view).find((e) => e.label === label);
      expect(entry, label).toBeDefined();
      entry?.onSelect();
      expect(view.chosen, label).toEqual([expected]);
    }
  });

  it('every preset is a size the stored preference accepts, smallest first, the default among them', () => {
    const widths = PLAYLIST_PREVIEW_SIZES.map((s) => s.width);
    expect(widths).toEqual([160, 208, 256, 320]);
    for (const width of widths) expect(isPlaylistPreviewWidth(width)).toBe(true);
  });

  it('names and titles the button by View and what is in use (it shows its icon alone)', () => {
    expect(playlistViewTitle('list', 160)).toBe('View: List');
    expect(playlistViewTitle('grid', 208)).toBe('View: Thumbnail grid, medium previews');
    expect(playlistViewTitle('cards', 320)).toBe('View: Large preview cards, extra large previews');
  });
});

describe('grid drag insertion in show order', () => {
  const boxes = [
    { left: 0, top: 0, width: 100, height: 60 },
    { left: 110, top: 0, width: 100, height: 60 },
    { left: 0, top: 70, width: 100, height: 60 },
    { left: 110, top: 70, width: 100, height: 60 },
  ];
  it('uses horizontal halves within each row instead of selecting the first vertical match', () => {
    expect(gridInsertionIndex(boxes, 20, 30)).toBe(0);
    expect(gridInsertionIndex(boxes, 90, 30)).toBe(1);
    expect(gridInsertionIndex(boxes, 190, 30)).toBe(2);
    expect(gridInsertionIndex(boxes, 130, 90)).toBe(3);
    expect(gridInsertionIndex(boxes, 190, 90)).toBe(4);
  });
  it('handles row gaps, edges, empty grids and a partially filled final row', () => {
    expect(gridInsertionIndex(boxes, 200, 65)).toBe(2);
    expect(gridInsertionIndex(boxes, 200, -1)).toBe(0);
    expect(gridInsertionIndex(boxes, 0, 140)).toBe(4);
    expect(gridInsertionIndex([], 0, 0)).toBe(0);
    expect(gridInsertionIndex(boxes.slice(0, 3), 200, 90)).toBe(3);
  });
});
