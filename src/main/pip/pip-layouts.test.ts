import { describe, expect, it, vi } from 'vitest';
import { initialEngineState, type PipLayer } from '../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../shared/pip/pip';
import {
  BUILT_IN_PIP_LAYOUTS,
  builtInPipLayout,
  MAX_PIP_LAYOUTS,
  newPipLayout,
  PIP_SIDE_BY_SIDE,
  PIP_SLIDES_BIG,
  type PipLayout,
} from '../../shared/pip/pip-layouts';
import { PIP_LAYOUT_SETTING, PIP_LAYOUTS_SETTING, PipLayoutsLibrary } from './pip-layouts';

/*
 * P10 (alpha.28): the operator's own Picture in Picture layouts and the one chosen for the next box, kept in the
 * library's settings, read whole and in bounds. The built-ins are never changed or deleted. Placeholder names only.
 */

function setup(kept: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(kept));
  const settings = {
    get: (name: string) => store.get(name),
    set: vi.fn((name: string, value: unknown) => {
      store.set(name, value);
    }),
  };
  let n = 0;
  const changed = vi.fn();
  const library = new PipLayoutsLibrary({ settings, newId: () => `new-${String(++n)}`, onChanged: changed });
  return { library, store, settings, changed };
}

const mine = (id: string, name: string): PipLayout => newPipLayout(id, name);

describe('the operator’s own layouts', () => {
  it('start with none, Slides big chosen', () => {
    const { library } = setup();
    expect(library.state()).toEqual({ own: [], chosenId: PIP_SLIDES_BIG });
    expect(library.find(PIP_SIDE_BY_SIDE)).toEqual(BUILT_IN_PIP_LAYOUTS[1]);
    expect(library.find('nope')).toBeNull();
  });

  it('a new one is saved under a new id, and every page is told', () => {
    const { library, store, changed } = setup();
    const r = library.save({ ...mine('', 'Placeholder layout') });
    expect(r).toMatchObject({ ok: true, id: 'new-1' });
    expect(library.state().own.map((l) => [l.id, l.name])).toEqual([['new-1', 'Placeholder layout']]);
    expect(store.get(PIP_LAYOUTS_SETTING)).toEqual(library.state().own);
    expect(changed).toHaveBeenLastCalledWith(library.state());
    // Saved again with its id: changed in place.
    const again = library.save({ ...mine('new-1', 'Placeholder renamed') });
    expect(again).toMatchObject({ ok: true, id: 'new-1' });
    expect(library.state().own.map((l) => l.name)).toEqual(['Placeholder renamed']);
  });

  it('refuses a built-in, a name another layout has, a damaged layout, and more than the most it keeps', () => {
    const { library } = setup();
    expect(library.save({ ...BUILT_IN_PIP_LAYOUTS[1], name: 'Mine' })).toMatchObject({ ok: false });
    expect(library.save(mine('', 'Side by side'))).toMatchObject({ ok: false });
    library.save(mine('', 'Placeholder one'));
    expect(library.save(mine('', 'placeholder ONE'))).toMatchObject({ ok: false });
    expect(library.save({ ...mine('', 'Broken'), boxes: [] })).toMatchObject({ ok: false });
    expect(library.save('a layout')).toMatchObject({ ok: false });
    for (let i = 1; i < MAX_PIP_LAYOUTS; i++) library.save(mine('', `Placeholder ${String(i + 1)}`));
    expect(library.state().own).toHaveLength(MAX_PIP_LAYOUTS);
    expect(library.save(mine('', 'One too many'))).toMatchObject({ ok: false });
  });

  it('Delete takes his own away (never a built-in); one chosen goes back to Slides big', () => {
    const { library } = setup();
    library.save(mine('', 'Placeholder layout'));
    library.choose('new-1');
    expect(library.remove(PIP_SIDE_BY_SIDE)).toMatchObject({ ok: false });
    expect(library.remove('new-1')).toMatchObject({ ok: true, state: { own: [], chosenId: PIP_SLIDES_BIG } });
    expect(library.remove('new-1')).toMatchObject({ ok: false });
  });

  it('reads the library whole: a damaged layout is left out, a chosen one no longer there is Slides big', () => {
    const good = mine('own-1', 'Placeholder layout');
    const { library } = setup({
      [PIP_LAYOUTS_SETTING]: [good, { ...good, id: 'own-2', boxes: 'two' }, 'x'],
      [PIP_LAYOUT_SETTING]: 'gone',
    });
    expect(library.state()).toEqual({ own: [good], chosenId: PIP_SLIDES_BIG });
    expect(setup({ [PIP_LAYOUTS_SETTING]: 'all of them' }).library.state().own).toEqual([]);
  });
});

describe('the layout chosen for the next box', () => {
  it('is kept in the library, a built-in or his own; one not in the list is refused', () => {
    const { library, store } = setup();
    expect(library.choose(PIP_SIDE_BY_SIDE)).toMatchObject({
      ok: true,
      state: { chosenId: PIP_SIDE_BY_SIDE },
    });
    expect(store.get(PIP_LAYOUT_SETTING)).toBe(PIP_SIDE_BY_SIDE);
    expect(library.chosen()).toBe(PIP_SIDE_BY_SIDE);
    expect(library.choose('gone')).toMatchObject({ ok: false });
    expect(library.chosen()).toBe(PIP_SIDE_BY_SIDE);
  });

  it('follows the box up: the layout it was put in, or moved into, is the next one’s too', () => {
    const { library, changed } = setup();
    const box: PipLayer = {
      source: { kind: 'slides' },
      place: DEFAULT_PIP_PLACE,
      swapped: false,
      shownAt: 1,
      layout: builtInPipLayout('speaker-big'),
    };
    const state = initialEngineState();
    library.follow({ ...state, layers: { ...state.layers, pip: box } });
    expect(library.chosen()).toBe('speaker-big');
    expect(changed).toHaveBeenCalledTimes(1);
    // The same box again: nothing to tell.
    library.follow({ ...state, layers: { ...state.layers, pip: box } });
    expect(changed).toHaveBeenCalledTimes(1);
    // Moved into Slides big (no layout on it).
    const { layout: _l, ...plain } = box;
    library.follow({ ...state, layers: { ...state.layers, pip: plain } });
    expect(library.chosen()).toBe(PIP_SLIDES_BIG);
    // Taken off: it stays as it was.
    library.follow(state);
    expect(library.chosen()).toBe(PIP_SLIDES_BIG);
  });
});
