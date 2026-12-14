import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import playlistCss from './arrangement-playlists.css?raw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePlaylistLayout } from '../playlists/PlaylistLayout';
import { ArrangementGrid, type ArrangementSlots } from './ArrangementGrid';
import { arrangementChoices } from './arrangement-grid';

afterEach(() => vi.unstubAllGlobals());

const purposes = [
  ['companion-desk', 'grid', 208],
  ['reading-desk', 'grid', 160],
  ['media-workbench', 'grid', 160],
  ['laptop-deck', 'grid', 208],
  ['lyrics-desk', 'grid', 160],
  ['video-watch', 'grid', 160],
  ['stage-cues', 'list', 208],
  ['room-to-read', 'cards', 256],
] as const;
type View = ReturnType<typeof usePlaylistLayout>;

function prepare(entries: Record<string, string> = {}) {
  const values = new Map(Object.entries(entries));
  const setItem = vi.fn((key: string, value: string) => values.set(key, value));
  vi.stubGlobal('window', {
    innerWidth: 1024,
    localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem },
  });
  return { values, setItem };
}

function viewIn(id: string) {
  const selected = arrangementChoices().find((entry) => entry.id === id);
  expect(selected).toBeDefined();
  if (!selected) throw new Error('The approved arrangement is missing.');
  let view: View | undefined;
  function Probe() {
    view = usePlaylistLayout('purpose');
    return null;
  }
  const slots: ArrangementSlots = {
    top: null,
    left: null,
    middle: createElement(Probe),
    live: null,
    tool: null,
    desk: null,
    wallpaper: null,
    bar: null,
  };
  renderToStaticMarkup(createElement(ArrangementGrid, { arrangement: selected.id, slots }));
  if (!view) throw new Error('The original playlist hook did not render.');
  return view;
}

describe('approved I–P purposes use existing native views without replacing remembered preferences', () => {
  for (const [id, layout, width] of purposes) {
    it(`${id}: derives its purpose’s unstored view and preview size without saving a setting`, () => {
      const store = prepare();
      const view = viewIn(id);
      expect(view.layout).toBe(layout);
      expect(view.width).toBe(width);
      expect(view.style).toEqual({ '--playlist-preview-width': `${width}px` });
      expect(store.setItem).not.toHaveBeenCalled();
      expect(store.values.size).toBe(0);
    });

    it(`${id}: every saved native View and whole160–320 size wins exactly`, () => {
      for (const remembered of ['list', 'grid', 'cards']) {
        for (const size of [160, 176, 208, 256, 320]) {
          const entries = {
            'drashti.ui.playlist.layout.purpose': JSON.stringify(remembered),
            'drashti.ui.playlist.previewWidth': String(size),
            unrelated: 'unchanged',
          };
          const store = prepare(entries);
          const view = viewIn(id);
          expect(view.layout).toBe(remembered);
          expect(view.width).toBe(size);
          expect(Object.fromEntries(store.values)).toEqual(entries);
          expect(store.setItem).not.toHaveBeenCalled();
        }
      }
    });
  }

  it('keeps corrupt preview bytes intact while deriving the current arrangement’s unstored size', () => {
    for (const raw of ['null', '159', '321', '208.5', '"208"', '{broken']) {
      const store = prepare({ 'drashti.ui.playlist.previewWidth': raw });
      expect(viewIn('lyrics-desk').width).toBe(160);
      expect(viewIn('room-to-read').width).toBe(256);
      expect(store.values.get('drashti.ui.playlist.previewWidth')).toBe(raw);
      expect(store.setItem).not.toHaveBeenCalled();
    }
  });

  it('applies filmstrip and cue styling to N/O through the actual native grid/List view gates', () => {
    expect(playlistCss).toContain(".arrangement-grid[data-arrangement='video-watch']");
    expect(playlistCss).toContain(".arrangement-grid[data-arrangement='stage-cues']");
    expect(playlistCss).toContain("[data-playlist-layout='grid']");
    expect(playlistCss).toContain("[data-playlist-layout='list']");
  });
});
