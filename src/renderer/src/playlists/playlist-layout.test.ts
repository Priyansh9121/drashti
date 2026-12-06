import { gridInsertionIndex } from './playlist-layout-geometry';
import { describe, expect, it } from 'vitest';
import { isPlaylistLayout, isPlaylistPreviewWidth } from './PlaylistLayout';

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
