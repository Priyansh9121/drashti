import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useArrangementColumnState, type ArrangementColumnState } from './arrangement-column-state';

afterEach(() => vi.unstubAllGlobals());

function prepare(entries: Record<string, string> = {}) {
  const store = new Map(Object.entries(entries));
  const setItem = vi.fn((key: string, value: string) => store.set(key, value));
  vi.stubGlobal('window', { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem } });
  let latest: ArrangementColumnState | undefined;
  function Probe() {
    latest = useArrangementColumnState();
    return null;
  }
  const read = () => {
    renderToStaticMarkup(createElement(Probe));
    if (!latest) throw new Error('The column state probe did not render.');
    return latest;
  };
  return { read, store, setItem };
}

describe('arranged columns reuse the existing alpha28 local UI width settings', () => {
  it('keeps a fresh start on live geometry defaults without writing new keys or a null list value', () => {
    const probe = prepare();
    expect(probe.read().columnSizes).toEqual({ list: null, live: null });
    expect(probe.setItem).not.toHaveBeenCalled();
    expect(probe.store.size).toBe(0);
  });

  it('reads existing list/live intent exactly and leaves playlist/flow/unrelated keys alone', () => {
    const entries = {
      'drashti.ui.layout.left': '316',
      'drashti.ui.layout.right': '500',
      'drashti.ui.layout.playlists': '0.42',
      'drashti.ui.panel.sabha-flow.open': 'true',
      unrelated: 'kept',
    };
    const probe = prepare(entries);
    expect(probe.read().columnSizes).toEqual({ list: 316, live: 500 });
    expect(Object.fromEntries(probe.store)).toEqual(entries);
    expect(probe.setItem).not.toHaveBeenCalled();
  });

  it('saves numeric changes to those two keys and keeps the existing live-default null on reset', () => {
    const probe = prepare({ 'drashti.ui.layout.playlists': '0.42' });
    const state = probe.read();
    state.onColumnResize('list', 270);
    state.onColumnResize('live', 420);
    expect(probe.read().columnSizes).toEqual({ list: 270, live: 420 });
    probe.read().onColumnResize('live', null);
    expect(probe.read().columnSizes).toEqual({ list: 270, live: null });
    expect(probe.setItem.mock.calls).toEqual([
      ['drashti.ui.layout.left', '270'],
      ['drashti.ui.layout.right', '420'],
      ['drashti.ui.layout.right', 'null'],
    ]);
    expect(probe.store.get('drashti.ui.layout.playlists')).toBe('0.42');
  });

  it('does not overwrite stored geometry with invalid values or write an unsupported left-null value', () => {
    const probe = prepare({ 'drashti.ui.layout.left': '316', 'drashti.ui.layout.right': '380' });
    const state = probe.read();
    state.onColumnResize('list', null);
    state.onColumnResize('list', Number.NaN);
    state.onColumnResize('live', Number.POSITIVE_INFINITY);
    expect(probe.read().columnSizes).toEqual({ list: 316, live: 380 });
    expect(probe.setItem).not.toHaveBeenCalled();
  });

  it('treats malformed stored widths as unstored defaults without migrating any saved setting', () => {
    for (const raw of ['"saral"', '{}', '[]', '1e999', '{broken']) {
      const probe = prepare({ 'drashti.ui.layout.left': raw, 'drashti.ui.layout.right': raw });
      expect(probe.read().columnSizes).toEqual({ list: null, live: null });
      expect(probe.store.get('drashti.ui.layout.left')).toBe(raw);
      expect(probe.store.get('drashti.ui.layout.right')).toBe(raw);
      expect(probe.setItem).not.toHaveBeenCalled();
    }
  });
});
