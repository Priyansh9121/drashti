import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextElement } from '../../../../shared/slides/model';
import type { OrderedSlide } from '../../../../shared/playlists/order';
import { chooseRowPath, FIRST_PATH_KEY, installRowPathTestIfAsked } from './row-path-test';
import { givenHandlers, rowBodyProps } from './slide-row-body';
import { rowPath, SlideRow, type SlideRowProps } from './SlideRow';

const pointer = vi.hoisted(() => ({
  enter: vi.fn(),
  leave: vi.fn(),
  press: vi.fn(),
  focus: vi.fn(),
  blur: vi.fn(),
}));
vi.mock('./point-ahead', () => ({ rowPointer: pointer }));

/*
 * The first-mount A/B's row switch (alpha.27, tests/e2e/playlists/row-mount-ab.spec.ts): a test alone has the operator window
 * draw today's slide row ('kept': a shell that keeps its handlers, and a memoised body) or alpha.25's ('plain': one
 * component taking its parent's handlers as given), to time both rows' first mount in one window. Each must draw the
 * same row and do the same on each input, so that only the shell differs between them. Placeholder content only.
 */

const words: TextElement = {
  id: 'placeholder-words',
  kind: 'text',
  frame: { x: 120, y: 80, width: 1680, height: 400 },
  text: 'Placeholder verse words',
  lang: 'en',
  style: {
    fontFamily: null,
    fontSize: 72,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: false,
  },
};

const at = (position: number, groupName = 'Verse 1'): OrderedSlide => ({
  position,
  occurrence: 0,
  group: { id: 'placeholder-group', name: groupName, color: '#aa5500' },
  slide: {
    id: `placeholder-slide-${String(position)}`,
    index: position,
    label: `Placeholder_${String(position + 1)}`,
    notes: '',
    slide: {
      id: `placeholder-slide-${String(position)}`,
      width: 1920,
      height: 1080,
      background: null,
      elements: [words],
    },
    cues: [],
    transition: null,
    autoAdvanceMs: null,
    macroId: null,
  },
});

const pointAt = { presentationId: 'placeholder-presentation', slideIndex: 3, arrangementId: null };

/** A row as each parent draws it: the library's (Middle) and a playlist's (OpenPlaylist), in their states. */
const cases: [string, SlideRowProps][] = [
  [
    'the library’s row, first of its group, with a double click, a menu and the pointer',
    {
      number: 4,
      label: 'Placeholder_4',
      line: 'Placeholder verse words',
      at: at(3),
      firstOfRun: true,
      live: false,
      found: false,
      pointAt,
      onClick: vi.fn(),
      onDoubleClick: vi.fn(),
      onContextMenu: vi.fn(),
      onKeyDown: vi.fn(),
    },
  ],
  [
    'a playlist’s row, found, a drag over it, its keys said',
    {
      number: 12,
      label: 'Placeholder_12',
      line: 'Placeholder verse words',
      at: at(11),
      firstOfRun: false,
      live: false,
      found: true,
      itemId: 'placeholder-item',
      dropLine: 'before',
      keyShortcuts: 'Alt+ArrowUp Alt+ArrowDown',
      pointAt,
      onClick: vi.fn(),
      onDoubleClick: vi.fn(),
      onContextMenu: vi.fn(),
      onKeyDown: vi.fn(),
      onDragStart: vi.fn(),
    },
  ],
  [
    'the live row, the last of its deck, a drop below it',
    {
      number: 13,
      label: 'Placeholder_13',
      line: '',
      at: at(12, ''),
      firstOfRun: true,
      live: true,
      itemId: 'placeholder-item',
      dropLine: 'after',
      onClick: vi.fn(),
    },
  ],
  [
    'a row under a folded name',
    {
      number: 14,
      label: 'Placeholder_14',
      line: 'Placeholder verse words',
      at: at(13),
      firstOfRun: false,
      live: false,
      hidden: true,
      itemId: 'placeholder-item',
      onClick: vi.fn(),
    },
  ],
];

const drawn = (props: SlideRowProps) => renderToStaticMarkup(createElement(SlideRow, props));

/** The page's sessionStorage, holding `path` as the one a test left (null: none); its reads. */
function left(path: string | null) {
  const getItem = vi.fn((key: string) => (key === FIRST_PATH_KEY ? path : null));
  vi.stubGlobal('sessionStorage', { getItem });
  return getItem;
}

afterEach(() => {
  chooseRowPath('kept');
  vi.unstubAllGlobals();
  delete (globalThis as { drashtiTestRowPath?: unknown }).drashtiTestRowPath;
});

describe('the row path switch', () => {
  it('is today’s row unless a test chooses, and goes to alpha.25’s and back', () => {
    expect(rowPath()).toBe('kept');
    const kept = SlideRow;
    expect(chooseRowPath('plain')).toBe('plain');
    // The parents' binding itself is the other row now (read at each draw: no wrapper on either side).
    expect(SlideRow).not.toBe(kept);
    expect(chooseRowPath('kept')).toBe('kept');
    expect(SlideRow).toBe(kept);
  });

  it('refuses a path it does not know, and keeps the one in use', () => {
    chooseRowPath('plain');
    for (const wrong of ['fast', '', null, undefined, 1])
      expect(() => chooseRowPath(wrong)).toThrow(/No such row path/u);
    expect(rowPath()).toBe('plain');
  });

  it('is put in for a test only when the page was loaded for it (rowPathTest=1)', () => {
    const put = () => (globalThis as { drashtiTestRowPath?: unknown }).drashtiTestRowPath;
    const read = left(null);
    for (const search of ['', '?undoLineTest=1', '?rowPathTest=0', '?rowPathTest=yes']) {
      vi.stubGlobal('location', { search });
      installRowPathTestIfAsked();
      expect(put(), search).toBeUndefined();
    }
    // Nor is a path a test left read by a page not loaded for it.
    expect(read).not.toHaveBeenCalled();
    vi.stubGlobal('location', { search: '?undoLineTest=1&rowPathTest=1' });
    installRowPathTestIfAsked();
    expect(put()).toBe(chooseRowPath);
    expect(rowPath()).toBe('kept');
  });

  it('draws a page’s first rows in the path a test left for the page it loads again (a fresh window’s first mount)', () => {
    vi.stubGlobal('location', { search: '?rowPathTest=1' });
    const read = left('plain');
    installRowPathTestIfAsked();
    expect(read).toHaveBeenCalledWith(FIRST_PATH_KEY);
    expect(rowPath()).toBe('plain');
    left('kept');
    installRowPathTestIfAsked();
    expect(rowPath()).toBe('kept');
  });

  it('leaves today’s row for a path left it does not know, and never stops the page loading', () => {
    vi.stubGlobal('location', { search: '?rowPathTest=1' });
    for (const wrong of ['fast', '', 'Plain']) {
      left(wrong);
      expect(() => {
        installRowPathTestIfAsked();
      }).not.toThrow();
      expect(rowPath(), wrong).toBe('kept');
    }
  });
});

describe('both rows draw the same row', () => {
  it.each(cases)('%s', (_name, props) => {
    const today = drawn(props);
    chooseRowPath('plain');
    const alpha25 = drawn(props);
    expect(alpha25).toBe(today);
    // What a screen reader and the tests find in it, the same on both.
    expect(today).toContain('data-testid="slide-thumb"');
    expect(today).toContain(`aria-label="${props.label}`);
    expect(today.includes('aria-current="true"')).toBe(props.live);
    expect(today.includes('draggable="true"')).toBe(props.onDragStart !== undefined);
  });
});

describe('alpha.25’s row does on each input what today’s does', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  const button = (visible: boolean) =>
    ({
      button: 0,
      currentTarget: { matches: (q: string) => q === ':focus-visible' && visible },
    }) as never;

  it('calls the parent’s own handlers, as given', () => {
    const props = cases[1]?.[1];
    if (!props) throw new Error('no case');
    const h = givenHandlers(props);
    expect(h.onClick).toBe(props.onClick);
    expect(h.onDoubleClick).toBe(props.onDoubleClick);
    expect(h.onContextMenu).toBe(props.onContextMenu);
    expect(h.onKeyDown).toBe(props.onKeyDown);
    expect(h.onDragStart).toBe(props.onDragStart);
    // Each attached exactly where today's row attaches it.
    expect(rowBodyProps(props, h)).toMatchObject({
      opens: true,
      menu: true,
      keys: true,
      drags: true,
      points: true,
    });
  });

  it('tells the pointer and the keyboard on it about its slide, as today’s row does', () => {
    const props = cases[0]?.[1];
    if (!props) throw new Error('no case');
    const h = givenHandlers(props);
    h.onPointerEnter();
    expect(pointer.enter).toHaveBeenCalledWith(pointAt);
    h.onPointerDown(button(false));
    expect(pointer.press).toHaveBeenCalledWith(pointAt);
    h.onPointerDown({ ...(button(false) as object), button: 2 } as never);
    expect(pointer.press).toHaveBeenCalledTimes(1);
    // A click's focus is the pointer's; only a focus ring (the keyboard) is said.
    h.onFocus(button(false));
    expect(pointer.focus).not.toHaveBeenCalled();
    h.onFocus(button(true));
    expect(pointer.focus).toHaveBeenCalledWith(pointAt);
    h.onPointerLeave();
    h.onBlur();
    expect(pointer.leave).toHaveBeenCalledTimes(1);
    expect(pointer.blur).toHaveBeenCalledTimes(1);
  });

  it('with no slide to point at, says nothing and attaches none of the pointer’s', () => {
    const props = cases[2]?.[1];
    if (!props) throw new Error('no case');
    const h = givenHandlers(props);
    h.onPointerEnter();
    h.onPointerDown(button(false));
    h.onFocus(button(true));
    h.onPointerLeave();
    h.onBlur();
    for (const f of Object.values(pointer)) expect(f).not.toHaveBeenCalled();
    expect(rowBodyProps(props, h)).toMatchObject({
      opens: false,
      menu: false,
      keys: false,
      drags: false,
      points: false,
    });
  });
});
