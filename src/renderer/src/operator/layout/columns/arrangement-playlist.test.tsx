import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArrangementId } from '../../../../../shared/appearance/arrangements/arrangements';
import type { ApprovedArrangementId } from '../../../../../shared/appearance/arrangements/arrangement-registration';
import { playlistViewEntries, usePlaylistLayout } from '../../../playlists/panel/PlaylistLayout';
import { gridInsertionIndex } from '../../../playlists/panel/playlist-layout-geometry';
import { ArrangementGrid, type ArrangementSlots } from '../ArrangementGrid';
import { arrangementChoices } from '../arrangement-grid';

type View = ReturnType<typeof usePlaylistLayout>;
const physicalArrangementIds = arrangementChoices().map(({ id }) => id);
// Original A–H plus approved purpose-specific I–T defaults; stored choices always win.
const expectedDefaults = {
  console: { layout: 'list', width: 208 },
  night: { layout: 'list', width: 208 },
  daylight: { layout: 'list', width: 208 },
  mirror: { layout: 'list', width: 208 },
  'slides-first': { layout: 'list', width: 208 },
  studio: { layout: 'list', width: 208 },
  'big-live': { layout: 'grid', width: 208 },
  'cue-list': { layout: 'list', width: 208 },
  'companion-desk': { layout: 'grid', width: 208 },
  'reading-desk': { layout: 'grid', width: 160 },
  'media-workbench': { layout: 'grid', width: 160 },
  'laptop-deck': { layout: 'grid', width: 208 },
  'lyrics-desk': { layout: 'grid', width: 160 },
  'video-watch': { layout: 'grid', width: 160 },
  'stage-cues': { layout: 'list', width: 208 },
  'room-to-read': { layout: 'cards', width: 256 },
  'cross-desk': { layout: 'grid', width: 160 },
  'inner-spine': { layout: 'grid', width: 160 },
  'broadcast-bridge': { layout: 'grid', width: 160 },
  'paired-bays': { layout: 'list', width: 208 },
} satisfies Record<ApprovedArrangementId, { layout: 'list' | 'grid' | 'cards'; width: number }>;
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

function grid(
  arrangement: ArrangementId,
  middle: ArrangementSlots['middle'],
  extra: Partial<ArrangementSlots> = {},
) {
  return createElement(ArrangementGrid, {
    arrangement,
    slots: {
      top: null,
      left: null,
      middle,
      live: null,
      tool: null,
      desk: null,
      wallpaper: null,
      bar: null,
      ...extra,
    },
  });
}

function readView(arrangement: ArrangementId, key = 'one') {
  let latest: View | undefined;
  function Probe() {
    latest = usePlaylistLayout(key);
    return null;
  }
  renderToStaticMarkup(grid(arrangement, createElement(Probe)));
  if (!latest) throw new Error('The playlist view probe did not render.');
  return latest;
}

describe('arrangements choose only an unstored playlist view default', () => {
  it('checks all twenty approved physical choices in their canonical order', () => {
    expect(physicalArrangementIds).toEqual(Object.keys(expectedDefaults));
  });

  for (const arrangement of physicalArrangementIds) {
    it(`${arrangement}: follows its default without saving a view or preview size`, () => {
      const probe = prepare();
      const view = readView(arrangement);
      expect(view.layout).toBe(expectedDefaults[arrangement].layout);
      expect(view.width).toBe(expectedDefaults[arrangement].width);
      expect(probe.setItem).not.toHaveBeenCalled();
      expect(probe.store.size).toBe(0);
    });

    it(`${arrangement}: preserves every saved view and all earlier whole preview sizes`, () => {
      for (const layout of ['list', 'grid', 'cards'] as const) {
        for (const width of [160, 176, 208, 256, 320]) {
          const entries = {
            'drashti.ui.playlist.layout.one': JSON.stringify(layout),
            'drashti.ui.playlist.previewWidth': String(width),
            'drashti.ui.layout.playlists': '0.42',
            unrelated: 'kept',
          };
          const probe = prepare(entries);
          const view = readView(arrangement);
          expect(view.layout).toBe(layout);
          expect(view.width).toBe(width);
          expect(view.style).toEqual({ '--playlist-preview-width': `${width}px` });
          expect(Object.fromEntries(probe.store)).toEqual(entries);
          expect(probe.setItem).not.toHaveBeenCalled();
        }
      }
    });

    it(`${arrangement}: keeps all views and sizes selectable through the existing View actions`, () => {
      const probe = prepare();
      let view = readView(arrangement);
      for (const [label, layout] of [
        ['List', 'list'],
        ['Thumbnail grid', 'grid'],
        ['Large preview cards', 'cards'],
      ] as const) {
        const entry = playlistViewEntries(view).find((entry) => entry.label === label);
        expect(entry, label).toBeDefined();
        entry?.onSelect();
        view = readView(arrangement);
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
        view = readView(arrangement);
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
  }

  it('changes an unstored default across arrangements while a manual List choice stays remembered', () => {
    const probe = prepare();
    expect(readView('console').layout).toBe('list');
    expect(readView('big-live').layout).toBe('grid');
    expect(readView('cue-list').layout).toBe('list');
    expect(probe.setItem).not.toHaveBeenCalled();
    readView('big-live').setLayout('list');
    for (const arrangement of physicalArrangementIds) expect(readView(arrangement).layout).toBe('list');
    expect(probe.setItem.mock.calls).toEqual([['drashti.ui.playlist.layout.one', '"list"']]);
  });

  it('restores each playlist on a direct switch in the same mounted hook without inheriting the previous choice', () => {
    const probe = prepare({ 'drashti.ui.playlist.previewWidth': '176' });
    const steps = [
      { key: 'one', choose: 'list' },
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
    renderToStaticMarkup(grid('big-live', createElement(SwitchProbe)));
    expect([...seen.values()]).toEqual([
      ['grid', 176],
      ['grid', 176],
      ['list', 176],
      ['cards', 176],
      ['grid', 176],
    ]);
    expect(probe.setItem.mock.calls).toEqual([
      ['drashti.ui.playlist.layout.one', '"list"'],
      ['drashti.ui.playlist.layout.two', '"cards"'],
    ]);
    expect(probe.store.has('drashti.ui.playlist.layout.three')).toBe(false);
  });

  it('limits the arrangement default to the middle and leaves callers outside its scaffold on List', () => {
    prepare();
    const seen: Record<string, string> = {};
    function Probe({ place }: { place: string }) {
      seen[place] = usePlaylistLayout(place).layout;
      return null;
    }
    renderToStaticMarkup(
      grid('big-live', createElement(Probe, { place: 'middle' }), {
        left: createElement(Probe, { place: 'left' }),
        live: createElement(Probe, { place: 'live' }),
      }),
    );
    renderToStaticMarkup(createElement(Probe, { place: 'legacy-simple' }));
    expect(seen).toEqual({ left: 'list', middle: 'grid', live: 'list', 'legacy-simple': 'list' });
  });

  it('uses the arrangement default for corrupt preferences without overwriting their saved bytes', () => {
    for (const raw of ['"tiles"', 'null', '{}', '{broken']) {
      const probe = prepare({ 'drashti.ui.playlist.layout.one': raw });
      expect(readView('big-live').layout).toBe('grid');
      expect(readView('cue-list').layout).toBe('list');
      expect(probe.store.get('drashti.ui.playlist.layout.one')).toBe(raw);
      expect(probe.setItem).not.toHaveBeenCalled();
    }
  });

  it('still follows defaults when local storage is unavailable', () => {
    vi.stubGlobal('window', { innerWidth: 1024 });
    expect(readView('big-live').layout).toBe('grid');
    expect(readView('cue-list').layout).toBe('list');
    expect(() => readView('big-live').setLayout('cards')).not.toThrow();
  });
});

describe('filmstrip drag insertion keeps the existing show order', () => {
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
