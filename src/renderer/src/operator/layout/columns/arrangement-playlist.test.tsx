import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playlistViewEntries, usePlaylistLayout } from '../../../playlists/panel/PlaylistLayout';
import { gridInsertionIndex } from '../../../playlists/panel/playlist-layout-geometry';

type View = ReturnType<typeof usePlaylistLayout>;
afterEach(() => vi.unstubAllGlobals());

function prepare(entries: Record<string, string> = {}) {
  const store = new Map(Object.entries(entries));
  const setItem = vi.fn((key: string, value: string) => store.set(key, value));
  vi.stubGlobal('window', {
    innerWidth: 1024,
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem },
  });
  return { store, setItem };
}

function readView(key = 'one') {
  let latest: View | undefined;
  function Probe() {
    latest = usePlaylistLayout(key);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  if (!latest) throw new Error('The playlist view probe did not render.');
  return latest;
}

describe('a playlist’s view: List and Medium until another is chosen', () => {
  it('follows its default without saving a view or preview size', () => {
    const probe = prepare();
    const view = readView();
    expect(view.layout).toBe('list');
    expect(view.width).toBe(208);
    expect(probe.setItem).not.toHaveBeenCalled();
    expect(probe.store.size).toBe(0);
  });

  it('preserves every saved view and all earlier whole preview sizes', () => {
    for (const layout of ['list', 'grid', 'cards'] as const) {
      for (const width of [160, 176, 208, 256, 320]) {
        const entries = {
          'drashti.ui.playlist.layout.one': JSON.stringify(layout),
          'drashti.ui.playlist.previewWidth': String(width),
          'drashti.ui.layout.playlists': '0.42',
          unrelated: 'kept',
        };
        const probe = prepare(entries);
        const view = readView();
        expect(view.layout).toBe(layout);
        expect(view.width).toBe(width);
        expect(view.style).toEqual({ '--playlist-preview-width': `${width}px` });
        expect(Object.fromEntries(probe.store)).toEqual(entries);
        expect(probe.setItem).not.toHaveBeenCalled();
      }
    }
  });

  it('keeps all views and sizes selectable through the existing View actions', () => {
    const probe = prepare();
    let view = readView();
    for (const [label, layout] of [
      ['List', 'list'],
      ['Thumbnail grid', 'grid'],
      ['Large preview cards', 'cards'],
    ] as const) {
      const entry = playlistViewEntries(view).find((entry) => entry.label === label);
      expect(entry, label).toBeDefined();
      entry?.onSelect();
      view = readView();
      expect(view.layout).toBe(layout);
    }
    for (const [name, width] of [
      ['Small', 160],
      ['Medium', 208],
      ['Large', 256],
      ['Extra large', 320],
    ] as const) {
      const entry = playlistViewEntries(view).find((entry) => entry.label === `Preview size: ${name}`);
      expect(entry, name).toBeDefined();
      entry?.onSelect();
      view = readView();
      expect(view.width).toBe(width);
    }
    expect(probe.setItem.mock.calls).toEqual([
      ['drashti.ui.playlist.layout.one', '"list"'],
      ['drashti.ui.playlist.layout.one', '"grid"'],
      ['drashti.ui.playlist.layout.one', '"cards"'],
      ['drashti.ui.playlist.previewWidth', '160'],
      ['drashti.ui.playlist.previewWidth', '208'],
      ['drashti.ui.playlist.previewWidth', '256'],
      ['drashti.ui.playlist.previewWidth', '320'],
    ]);
  });

  it('restores each playlist on a direct switch in the same mounted hook without inheriting the previous choice', () => {
    const probe = prepare({ 'drashti.ui.playlist.previewWidth': '176' });
    const steps = [
      { key: 'one', choose: 'grid' },
      { key: 'two', choose: 'cards' },
      { key: 'one' },
      { key: 'two' },
      { key: 'three' },
    ] as const;
    const seen = new Map<number, [string, number]>();
    function SwitchProbe() {
      const [step, next] = useState(0);
      const current = steps[step];
      if (!current) throw new Error('The direct-switch step is missing.');
      const view = usePlaylistLayout(current.key);
      seen.set(step, [view.layout, view.width]);
      if (step < steps.length - 1) {
        if ('choose' in current) view.setLayout(current.choose);
        next(step + 1);
      }
      return null;
    }
    renderToStaticMarkup(createElement(SwitchProbe));
    expect([...seen.values()]).toEqual([
      ['list', 176],
      ['list', 176],
      ['grid', 176],
      ['cards', 176],
      ['list', 176],
    ]);
    expect(probe.setItem.mock.calls).toEqual([
      ['drashti.ui.playlist.layout.one', '"grid"'],
      ['drashti.ui.playlist.layout.two', '"cards"'],
    ]);
    expect(probe.store.has('drashti.ui.playlist.layout.three')).toBe(false);
  });

  it.each([
    ['layout.one', ['"tiles"', 'null', '{}', '{broken']],
    ['previewWidth', ['null', '159', '321', '208.5', '"208"', '{broken']],
  ] as const)('uses the default for a corrupt %s without overwriting its saved bytes', (name, saved) => {
    for (const raw of saved) {
      const probe = prepare({ [`drashti.ui.playlist.${name}`]: raw });
      const view = readView();
      expect([view.layout, view.width], raw).toEqual(['list', 208]);
      expect(probe.store.get(`drashti.ui.playlist.${name}`)).toBe(raw);
      expect(probe.setItem).not.toHaveBeenCalled();
    }
  });

  it('still has its default when local storage is unavailable', () => {
    vi.stubGlobal('window', { innerWidth: 1024 });
    expect(readView().layout).toBe('list');
    expect(() => readView().setLayout('cards')).not.toThrow();
  });
});

describe('dragging a tile keeps the existing show order', () => {
  it('uses each horizontal tile midpoint with scroll offsets and unequal tile widths', () => {
    const tiles = [
      { left: -120, top: 20, width: 160, height: 100 },
      { left: 50, top: 20, width: 208, height: 100 },
      { left: 268, top: 20, width: 320, height: 100 },
    ];
    for (const [x, index] of [
      [-100, 0],
      [0, 1],
      [100, 1],
      [250, 2],
      [400, 2],
      [580, 3],
    ] as const)
      expect(gridInsertionIndex(tiles, x, 65)).toBe(index);
    expect(gridInsertionIndex(tiles, 0, 121)).toBe(3);
  });
});
