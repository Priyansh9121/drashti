import { describe, expect, it } from 'vitest';
import type { OrderedSlide } from '../../../../shared/playlists/order';
import type { SlideRowProps } from './SlideRow';
import { rowBodyProps, type RowHandlers } from './slide-row-body';

/*
 * A slide's row draws again only when what it shows changed (responsiveness, owner's item 7): its body is a memo, which
 * draws again when any of its props is not the same as before (React's shallow comparison, as `same` here). A parent
 * draws its rows with new handlers each time and spreads a file menu's touch handlers onto them; neither may reach
 * the body. Placeholder content only.
 */

const at = {
  position: 3,
  slide: { id: 's3' },
  group: { name: 'Verse', color: null },
} as unknown as OrderedSlide;
const handlers = {} as RowHandlers;

/** React.memo's own comparison: the same keys, each the same value. */
const same = (a: object, b: object) => {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  return (
    keys.length === Object.keys(y).length && keys.every((k) => Object.hasOwn(y, k) && Object.is(x[k], y[k]))
  );
};

/** One draw of a parent: new handlers, a new pointAt, and a file menu's spread, as Middle and OpenPlaylist give. */
const drawn = (over: Partial<SlideRowProps> = {}): SlideRowProps => ({
  number: 4,
  label: 'Placeholder_4',
  line: 'a placeholder line',
  at,
  firstOfRun: false,
  live: false,
  found: false,
  itemId: 'item-1',
  dropLine: null,
  keyShortcuts: 'Alt+ArrowUp Alt+ArrowDown',
  pointAt: { presentationId: 'p1', slideIndex: 3, arrangementId: null },
  onClick: () => undefined,
  onDoubleClick: () => undefined,
  onDragStart: () => undefined,
  // fileMenuProps: its menu's handlers, and the touch long-press ones the row never used.
  ...{
    onContextMenu: () => undefined,
    onKeyDown: () => undefined,
    onPointerDown: () => undefined,
    onPointerMove: () => undefined,
    onPointerUp: () => undefined,
    onPointerCancel: () => undefined,
    onPointerLeave: () => undefined,
    onClickCapture: () => undefined,
  },
  ...over,
});

describe("a slide row's body", () => {
  it('is the same when its parent draws again with new handlers and a file menu spread', () => {
    const before = rowBodyProps(drawn(), handlers);
    const again = rowBodyProps(drawn(), handlers);
    expect(same(before, again)).toBe(true);
    // Nothing of the spread's own reaches it.
    expect(Object.keys(again)).not.toContain('onPointerMove');
    expect(Object.keys(again)).not.toContain('onClickCapture');
  });

  it('is not the same when what it shows changed', () => {
    const before = rowBodyProps(drawn(), handlers);
    for (const over of [
      { live: true },
      { next: true },
      { found: true },
      { dropLine: 'before' as const },
      { hidden: true },
      { number: 5 },
      { label: 'Placeholder_5' },
      { line: 'another line' },
      { firstOfRun: true },
      { at: { ...at } },
      { itemId: 'item-2' },
      { keyShortcuts: undefined },
      { onDoubleClick: undefined },
      { onDragStart: undefined },
      { onContextMenu: undefined },
      { onKeyDown: undefined },
      { pointAt: undefined },
    ]) {
      expect(same(before, rowBodyProps(drawn(over), handlers)), JSON.stringify(Object.keys(over))).toBe(
        false,
      );
    }
  });

  it('forwards the approved compact thumbnail mode without changing native handlers or show state', () => {
    const body = rowBodyProps({ ...drawn(), compact: true }, handlers);
    expect(body).toHaveProperty('compact', true);
    expect(body.handlers).toBe(handlers);
    expect(body.at).toBe(at);
    expect(body.live).toBe(false);
    expect(same(rowBodyProps(drawn(), handlers), rowBodyProps(drawn(), handlers))).toBe(true);
  });

  it('says which handlers it has, as the row had them', () => {
    expect(rowBodyProps(drawn(), handlers)).toMatchObject({
      opens: true,
      menu: true,
      keys: true,
      drags: true,
      points: true,
    });
    const library = rowBodyProps(
      drawn({
        onDoubleClick: undefined,
        onDragStart: undefined,
        onContextMenu: undefined,
        onKeyDown: undefined,
        pointAt: undefined,
      }),
      handlers,
    );
    expect(library).toMatchObject({ opens: false, menu: false, keys: false, drags: false, points: false });
    expect(library.handlers).toBe(handlers);
  });
});
