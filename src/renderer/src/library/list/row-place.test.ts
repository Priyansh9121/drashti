import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteKey, heldAt, keepRowPlace, rowAfter } from './row-place';

/*
 * The keyboard's place as rows of the Library are deleted (alpha.31, the owner's walk), with a small stand-in for the
 * page: a list of rows in the Library, the way React leaves it in the commit that takes a row out (the keyboard on the
 * window's body, no blur said).
 */
class El {
  readonly children: El[] = [];
  parent: El | null = null;
  constructor(readonly attrs: Record<string, string> = {}) {}
  add(attrs: Record<string, string> = {}): El {
    const el = new El(attrs);
    el.parent = this;
    this.children.push(el);
    return el;
  }
  hasAttribute(name: string): boolean {
    return name in this.attrs;
  }
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
  contains(el: El | null): boolean {
    return el === this || this.children.some((child) => child.contains(el));
  }
  closest(selector: string): El | null {
    return selector.slice(1, -1) in this.attrs ? this : (this.parent?.closest(selector) ?? null);
  }
  querySelector(selector: string): El | null {
    const id = /^\[data-structure-row="(.*)"\] \[data-row-main\]$/u.exec(selector)?.[1];
    const row = this.children.find((child) => child.attrs['data-structure-row'] === id);
    return row?.children.find((child) => child.hasAttribute('data-row-main')) ?? null;
  }
  focus(options?: FocusOptions): void {
    // Its ring drawn after a mouse too: the next Delete takes this row.
    expect(options).toEqual({ preventScroll: true, focusVisible: true });
    page.activeElement = this;
  }
}

const page: { body: El; activeElement: El | null } = { body: new El(), activeElement: null };
let library: El;
let list: El;
let search: El;
const html = (el: El) => el as unknown as HTMLElement;

/** The list drawn with these rows; the keyboard is lost with a row that goes. */
function draw(ids: readonly string[]): void {
  list.children.length = 0;
  for (const id of ids) {
    const row = list.add({ 'data-structure-row': id });
    row.add({ 'data-row-main': '' });
    row.add({ 'data-testid': 'row-delete' });
  }
}
const main = (id: string) => list.querySelector(`[data-structure-row="${id}"] [data-row-main]`);
const trash = (id: string) =>
  list.children.find((row) => row.attrs['data-structure-row'] === id)?.children[1] ?? list;

/** `from` has the keyboard, then `now` is drawn in place of `before`: the row that has it then. */
function deleted(from: El, before: readonly string[], now: readonly string[]): string | null {
  const held = heldAt(html(from), html(library), null);
  page.activeElement = page.body;
  draw(now);
  keepRowPlace(html(list), held, before, now);
  return now.find((id) => page.activeElement === main(id)) ?? null;
}

beforeEach(() => {
  vi.stubGlobal('HTMLElement', El);
  vi.stubGlobal('document', page);
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  page.body = new El();
  library = page.body.add({ 'aria-label': 'Library' });
  search = library.add();
  list = library.add();
  draw(['A', 'B', 'C', 'D']);
  page.activeElement = page.body;
});
afterEach(() => vi.unstubAllGlobals());

describe('the row the keyboard goes to', () => {
  it('is the next one, or the one before when the last one went', () => {
    expect(rowAfter(['A', 'B', 'C'], ['A', 'C'], 'B')).toBe('C');
    expect(rowAfter(['A', 'B', 'C'], ['B', 'C'], 'A')).toBe('B');
    expect(rowAfter(['A', 'B', 'C'], ['A', 'B'], 'C')).toBe('B');
  });
  it('is one that is still there, when several went at once', () => {
    expect(rowAfter(['A', 'B', 'C', 'D'], ['A', 'D'], 'B')).toBe('D');
    expect(rowAfter(['A', 'B', 'C', 'D'], ['A'], 'C')).toBe('A');
    expect(rowAfter(['A', 'B'], [], 'A')).toBeNull();
    expect(rowAfter(['A', 'B'], ['A', 'B'], 'Z')).toBeNull();
  });
});

describe('after a delete in the Library', () => {
  it('goes on from the row that had it, by its name or by its trash', () => {
    expect(deleted(main('B') ?? list, ['A', 'B', 'C', 'D'], ['A', 'C', 'D'])).toBe('C');
    expect(deleted(trash('D'), ['A', 'C', 'D'], ['A', 'C'])).toBe('C');
  });

  it('goes to the row in the place of the first that went, from Delete over the list', () => {
    expect(deleted(search, ['A', 'B', 'C', 'D'], ['A', 'D'])).toBe('D');
  });

  it('goes there from the list itself, which has it after a box drawn over the rows', () => {
    const before = ['A', 'B', 'C', 'D'];
    const held = heldAt(html(list), html(library), null);
    page.activeElement = list;
    draw(['A', 'D']);
    keepRowPlace(html(list), held, before, ['A', 'D']);
    expect(page.activeElement).toBe(main('D'));
  });

  it('comes back from the place the focus keeper gave it meanwhile', () => {
    const held = heldAt(html(main('B') ?? list), html(library), null);
    library.attrs['data-focus-kept'] = '';
    page.activeElement = library;
    expect(heldAt(html(library), html(library), held)).toEqual({ row: 'B' });
    draw(['A', 'C', 'D']);
    keepRowPlace(html(list), held, ['A', 'B', 'C', 'D'], ['A', 'C', 'D']);
    expect(page.activeElement).toBe(main('C'));
  });

  it('is never taken from where the operator has gone, nor brought from outside the Library', () => {
    const before = ['A', 'B', 'C', 'D'];
    const held = heldAt(html(main('B') ?? list), html(library), null);
    draw(['A', 'C', 'D']);
    page.activeElement = search;
    keepRowPlace(html(list), held, before, ['A', 'C', 'D']);
    expect(page.activeElement).toBe(search);
    // Delete… in the middle's menu.
    const middle = page.body.add();
    expect(deleted(middle, before, ['A', 'C', 'D'])).toBeNull();
    expect(page.activeElement).toBe(page.body);
  });

  it('stays nowhere new when its own row is still there, or on Undo', () => {
    expect(deleted(main('A') ?? list, ['A', 'B', 'C'], ['A', 'C'])).toBeNull();
    expect(deleted(main('A') ?? list, ['A', 'C'], ['A', 'B', 'C'])).toBeNull();
  });
});

describe('the Delete key', () => {
  /** What it takes on `el`: a row's id, "the chosen ones" or "nothing". */
  const takes = (
    el: El | null,
    marked: readonly string[],
    anchorId: string | null,
    ringed: boolean,
  ): string => {
    const remove = vi.fn<(row?: string) => void>();
    deleteKey(el as unknown as EventTarget, { marked, anchorId, ringed }, remove);
    const [call] = remove.mock.calls;
    return call ? (call[0] ?? 'the chosen ones') : 'nothing';
  };
  it('takes the row with the keyboard and its ring, never the one the middle went to', () => {
    // B deleted: the middle shows A, the first, and the keyboard is on C.
    expect(takes(main('C'), ['A'], 'A', true)).toBe('C');
    expect(takes(main('C'), [], null, true)).toBe('C');
  });
  it('takes a chosen row, with the others, whether or not its ring is drawn', () => {
    expect(takes(main('B'), ['A', 'B'], 'B', false)).toBe('B');
    expect(takes(main('B'), ['A', 'B'], 'A', true)).toBe('B');
  });
  it('never takes a row that nothing shows: a right click left the keyboard there', () => {
    expect(takes(main('C'), ['A'], 'A', false)).toBe('the chosen ones');
    expect(takes(main('C'), [], null, false)).toBe('nothing');
  });
  it('never takes one a Cmd click just took out of the chosen ones: the others, or nothing', () => {
    expect(takes(main('C'), ['A', 'B'], 'C', false)).toBe('the chosen ones');
    expect(takes(main('C'), ['A', 'B'], 'C', true)).toBe('the chosen ones');
    expect(takes(main('C'), [], 'C', false)).toBe('nothing');
    expect(takes(main('C'), [], 'C', true)).toBe('nothing');
  });
  it('takes the chosen ones on the list itself, and nothing when none is chosen', () => {
    expect(takes(list, ['A', 'B'], 'A', true)).toBe('the chosen ones');
    expect(takes(list, [], null, true)).toBe('nothing');
  });
});
