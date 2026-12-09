import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SabhaFlow,
  SabhaFlowEdit,
  SabhaFlowEditResult,
  SabhaFlowItem,
  SabhaFlowSnapshot,
} from '../../../shared/sabha-flow';
import { undoRemoval, useUndo } from '../library/undo';
import { FlowNowNext } from './FlowNowNext';
import { itemChange, itemColumns, NEEDS_NUMBER } from './FlowItemDialog';
import { ChosenRowRoom, type FlowListEdits, FlowReadList, rowMenu } from './FlowViews';
import {
  canAddItem,
  EDIT_NOT_MADE,
  editFlow,
  editWords,
  numberFor,
  removeFlowItem,
  undoOf,
  useFlow,
} from './flow-store';

/*
 * Changing the Sabha flow's list in the operator window (alpha.27, flowedit10; the owner: "i can edit, remove or add
 * new stuff in the list (not in pdf off course)"): each change asked of Main (which keeps it and tells the phones), one
 * Undo each, the dialog's words as a change, an added item's number, and the read list's Edit, More and Add item (Pro
 * Mode's; none without them). Main stood in for. Placeholder words only.
 */

const item = (no: string, ...cells: string[]): SabhaFlowItem => ({ no, cells });

const flow = (over: Partial<SabhaFlow> = {}): SabhaFlow => ({
  id: 'flow-edit-0001',
  fileName: 'placeholder-flow.pdf',
  pageCount: 1,
  drawnPages: 1,
  status: 'read',
  lang: 'en',
  headers: ['No.', 'Program', 'Details', 'Duration'],
  items: [
    item('1', 'Opening', 'Placeholder words one', '10 min'),
    item('2', 'Talk', 'Placeholder words two', '15 min'),
    item('3', 'Video', 'Placeholder clip', '5 min'),
  ],
  ...over,
});

/** The placeholder flow's item (from 0). */
function nth(i: number): SabhaFlowItem {
  const found = flow().items[i];
  if (!found) throw new Error('no such placeholder item');
  return found;
}

/** Main stood in for: the list changed as asked (Now kept as the test says), or a refusal. */
let answer: (flowId: string, edit: SabhaFlowEdit) => Promise<SabhaFlowEditResult>;
let asked: [string, SabhaFlowEdit][] = [];

const snapshotOf = (f: SabhaFlow, now: number | null): SabhaFlowSnapshot => ({
  flow: f,
  state: { flowId: f.id, now },
});

beforeEach(() => {
  asked = [];
  useUndo.setState({ stack: [] });
  answer = async () => Promise.resolve({ ok: true, snapshot: snapshotOf(flow(), null) });
  vi.stubGlobal('window', {
    drashti: {
      flow: {
        edit: (flowId: string, edit: SabhaFlowEdit) => {
          asked.push([flowId, edit]);
          return answer(flowId, edit);
        },
      },
    },
  });
  useFlow.setState({ flow: flow(), now: 1, loaded: true, problem: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a change to the list, asked of Main', () => {
  it('asks Main for it, shows the list Main kept, and gives it one Undo that asks for the opposite', async () => {
    const after = flow({
      items: [nth(0), nth(2)],
      edits: 1,
    });
    answer = async () => Promise.resolve({ ok: true, snapshot: snapshotOf(after, 0) });
    const was = nth(1);
    expect(await editFlow({ kind: 'remove', at: 1, was })).toBeNull();
    expect(asked).toEqual([['flow-edit-0001', { kind: 'remove', at: 1, was }]]);
    expect(useFlow.getState().flow).toEqual(after);
    expect(useFlow.getState().now).toBe(0);
    expect(useUndo.getState().stack.map((s) => s.text)).toEqual(['Removed “2 · Talk” from the Sabha flow']);
    // Undo: the item back where it was, and (it was Now) Now with it.
    answer = async () => Promise.resolve({ ok: true, snapshot: snapshotOf(flow({ edits: 2 }), 1) });
    expect(await undoRemoval('pro')).toBe(true);
    expect(asked[1]).toEqual(['flow-edit-0001', { kind: 'add', at: 1, item: was, now: true }]);
    expect(useFlow.getState().now).toBe(1);
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('a row’s Remove asks with the item as the window shows it, and no question', async () => {
    removeFlowItem(2);
    await Promise.resolve();
    expect(asked).toEqual([['flow-edit-0001', { kind: 'remove', at: 2, was: flow().items[2] }]]);
  });

  it('says Main’s refusal in the panel and makes no Undo step; an ask that fails on its way says so', async () => {
    answer = async () =>
      Promise.resolve({
        ok: false,
        message: 'The Sabha flow has been replaced since: its list was not changed.',
      });
    const edit: SabhaFlowEdit = { kind: 'add', at: 3, item: item('4', 'Added') };
    expect(await editFlow(edit)).toBe('The Sabha flow has been replaced since: its list was not changed.');
    expect(useFlow.getState().problem).toBe(
      'The Sabha flow has been replaced since: its list was not changed.',
    );
    expect(useFlow.getState().flow).toEqual(flow());
    answer = async () => Promise.reject(new Error('gone'));
    expect(await editFlow(edit)).toBe(EDIT_NOT_MADE);
    expect(useFlow.getState().problem).toBe(EDIT_NOT_MADE);
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('an Undo Main refuses (the flow replaced since) goes, saying why, and is not said as undone', async () => {
    await editFlow({
      kind: 'edit',
      at: 0,
      was: nth(0),
      item: item('1', 'Changed'),
    });
    answer = async () =>
      Promise.resolve({
        ok: false,
        message: 'The Sabha flow has been replaced since: its list was not changed.',
      });
    expect(await undoRemoval('pro')).toBe(false);
    expect(useUndo.getState().stack).toEqual([]);
    expect(useFlow.getState().problem).toBe(
      'The Sabha flow has been replaced since: its list was not changed.',
    );
  });

  it('each change’s opposite, and what the Undo line says of it', () => {
    const a = item('2', 'Talk', 'Placeholder words two');
    const b = item('2', 'Talk', 'Other words');
    expect(undoOf({ kind: 'edit', at: 1, was: a, item: b })).toEqual({
      kind: 'edit',
      at: 1,
      was: b,
      item: a,
    });
    expect(undoOf({ kind: 'remove', at: 1, was: a })).toEqual({ kind: 'add', at: 1, item: a });
    expect(undoOf({ kind: 'remove', at: 1, was: a }, true)).toEqual({
      kind: 'add',
      at: 1,
      item: a,
      now: true,
    });
    expect(undoOf({ kind: 'add', at: 4, item: a })).toEqual({ kind: 'remove', at: 4, was: a });
    expect(editWords({ kind: 'edit', at: 1, was: a, item: b })).toBe('Changed “2 · Talk” in the Sabha flow');
    expect(editWords({ kind: 'add', at: 1, item: item('2a', '', 'Clip') })).toBe(
      'Added “2a · Clip” to the Sabha flow',
    );
    expect(editWords({ kind: 'remove', at: 1, was: item('9', 'x'.repeat(200)) })).toHaveLength(
      'Removed “” from the Sabha flow'.length + 60,
    );
  });
});

describe('Now and Next up after an edit: the panel and a phone, in the same words', () => {
  const lineIn = (html: string, testId: string) =>
    (new RegExp(`data-testid="${testId}"[^>]*>(.*?)</p>`, 'u').exec(html)?.[1] ?? '')
      .replace(/<span class="sr-only">[^<]*<\/span>/gu, '')
      .replace(/<[^>]+>/gu, '')
      .replace(/\s+/gu, ' ')
      .trim();

  it('shows the edited Now and Next up items’ new words in the panel as Main tells it, as a phone shows them', async () => {
    // Main's answer: item 2 (Now) and item 3 (Next up) edited; the very snapshot a phone reads.
    const after = flow({
      items: [nth(0), item('2', 'Talk', 'New words two', '15 min'), item('3', 'Video', 'New clip', '5 min')],
      edits: 2,
    });
    const told = snapshotOf(after, 1);
    answer = async () => Promise.resolve({ ok: true, snapshot: told });
    await editFlow({ kind: 'edit', at: 1, was: nth(1), item: item('2', 'Talk', 'New words two', '15 min') });
    const { flow: shown, now } = useFlow.getState();
    if (!shown) throw new Error('no flow shown');
    const panel = renderToStaticMarkup(
      createElement(FlowNowNext, {
        flow: shown,
        now,
        size: 'panel',
        onBack: () => undefined,
        onNext: () => undefined,
      }),
    );
    const phone = renderToStaticMarkup(
      createElement(FlowNowNext, {
        flow: after,
        now: told.state?.now ?? null,
        size: 'phone',
      }),
    );
    expect(lineIn(panel, 'flow-now')).toBe('Now: 2 · Talk · New words two');
    expect(lineIn(panel, 'flow-next')).toBe('Next up: 3 · Video · New clip · 5 min');
    expect([lineIn(phone, 'remote-flow-now'), lineIn(phone, 'remote-flow-next')]).toEqual([
      lineIn(panel, 'flow-now'),
      lineIn(panel, 'flow-next'),
    ]);
  });
});

describe('an added item’s number', () => {
  const list = (...nos: string[]) => nos.map((no) => item(no));
  it('is the number after the one above when that is free, else the one above with a letter', () => {
    expect(numberFor(list('1', '2', '3'), 3)).toBe('4');
    expect(numberFor(list('1', '2', '3'), 1)).toBe('1a');
    expect(numberFor(list('1', '1a', '2'), 2)).toBe('1b');
    expect(numberFor(list('1', '3'), 1)).toBe('2');
    expect(numberFor(list('A', 'B'), 1)).toBe('Aa');
  });
  it('at the top: 1 in an empty list, the number before the first when free, else 0', () => {
    expect(numberFor([], 0)).toBe('1');
    expect(numberFor(list('3', '4'), 0)).toBe('2');
    expect(numberFor(list('1', '2'), 0)).toBe('0');
  });
});

describe('the item dialog’s words, as a change', () => {
  it('has a field for each of the PDF’s columns, by its headers ("Item" for a numbered list)', () => {
    expect(itemColumns(flow())).toEqual(['Program', 'Details', 'Duration']);
    expect(itemColumns(flow({ headers: [], items: [item('1', 'Opening')] }))).toEqual(['Item']);
    expect(itemColumns(flow({ items: [] }))).toEqual(['Program', 'Details', 'Duration']);
  });

  it('trims the words, needs a number, and an edit that changes nothing is none', () => {
    const f = flow();
    expect(itemChange(f, { kind: 'add', at: 1 }, ' 1a ', [' New ', '', ''])).toEqual({
      kind: 'add',
      at: 1,
      item: item('1a', 'New', '', ''),
    });
    expect(itemChange(f, { kind: 'add', at: 1 }, '  ', ['New'])).toBe(NEEDS_NUMBER);
    expect(
      itemChange(f, { kind: 'edit', at: 0 }, '1', ['Opening', 'Placeholder words one', '10 min']),
    ).toBeNull();
    expect(itemChange(f, { kind: 'edit', at: 0 }, '1', ['Opening', 'Other words', '10 min'])).toEqual({
      kind: 'edit',
      at: 0,
      was: f.items[0],
      item: item('1', 'Opening', 'Other words', '10 min'),
    });
    // A short row keeps its own length unless a part is filled in.
    const short = flow({ items: [item('1', 'Opening'), item('2', 'Talk', 'Words', '5 min')] });
    expect(itemChange(short, { kind: 'edit', at: 0 }, '1', ['Opening', '', ''])).toBeNull();
    expect(itemChange(short, { kind: 'edit', at: 0 }, '1', ['Opening', '', '3 min'])).toEqual({
      kind: 'edit',
      at: 0,
      was: item('1', 'Opening'),
      item: item('1', 'Opening', '', '3 min'),
    });
  });

  it('can add while the list has room (300 items at most)', () => {
    expect(canAddItem(flow())).toBe(true);
    expect(canAddItem(flow({ items: Array.from({ length: 300 }, (_, k) => item(String(k + 1))) }))).toBe(
      false,
    );
  });
});

describe('the read list’s Edit, More and Add item (Pro Mode)', () => {
  const edits = (over: Partial<FlowListEdits> = {}): FlowListEdits => ({
    onEdit: () => undefined,
    onAdd: () => undefined,
    onRemove: () => undefined,
    canAdd: true,
    ...over,
  });
  const html = (e?: FlowListEdits) =>
    renderToStaticMarkup(
      createElement(FlowReadList, {
        flow: flow(),
        now: 1,
        onPick: () => undefined,
        ...(e ? { edits: e } : {}),
      }),
    );
  const count = (h: string, id: string) => h.split(`data-testid="${id}"`).length - 1;

  it('shows each row’s Edit, Add item below and Remove, and Add item under the list; none without them (Simple Mode)', () => {
    const pro = html(edits());
    for (const id of ['flow-row-edit', 'flow-row-add', 'flow-row-remove']) expect(count(pro, id)).toBe(3);
    expect(count(pro, 'flow-add-item')).toBe(1);
    expect(pro).toContain('aria-label="Edit item 2…"');
    expect(pro).toContain('aria-label="Add an item after item 1…"');
    expect(pro).toContain('aria-label="Remove item 3"');
    const full = html(edits({ canAdd: false }));
    expect(full).toContain('aria-label="The Sabha flow is full: remove an item first"');
    const simple = html();
    for (const id of ['flow-row-edit', 'flow-row-add', 'flow-row-remove', 'flow-row-more', 'flow-add-item'])
      expect(count(simple, id)).toBe(0);
    // The rows themselves are as they were: a click marks Now.
    expect(count(pro, 'flow-row')).toBe(3);
  });

  it('folds a row’s three into one ⋯ in a narrow list: named for its item, opening its menu (the list’s width decides)', () => {
    const pro = html(edits());
    expect(count(pro, 'flow-row-more')).toBe(3);
    expect(pro).toContain('aria-label="Actions for item 2"');
    expect(
      pro
        .match(/<button[^>]*data-testid="flow-row-more"[^>]*>/gu)
        ?.every((b) => b.includes('aria-haspopup="menu"')),
    ).toBe(true);
    // The list is the container its rows ask: the three from 15rem, the ⋯ under it (the e2e spec sees each width).
    expect(pro).toMatch(/<ol[^>]*class="[^"]*@container\/flow-rows/u);
    expect(pro).toContain('hidden gap-0.5 rounded-sm bg-panel-2 pl-1 @[15rem]/flow-rows:flex');
    expect(pro).toMatch(
      /class="[^"]*@\[15rem\]\/flow-rows:hidden[^"]*"[^>]*>\s*(?:<[^>]+>\s*)*<button[^>]*data-testid="flow-row-more"/u,
    );
  });

  // docs10 (9 Dec): in the left column (~265 px) each row kept ~90 px for its hidden three, so its words ran to 3 or 4
  // lines (tests/e2e/sabha-flow-edit.spec.ts pins the lines at 1280 × 900).
  it('keeps no room on a row for its hidden buttons: they go over its end, on a backdrop, under the mouse or the keyboard', () => {
    const pro = html(edits());
    // The row spans its item: its words take the list's width.
    const rows = pro.match(/<button[^>]*data-testid="flow-row"[^>]*>/gu) ?? [];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatch(/class="[^"]*\bw-full\b/u);
      expect(row).not.toMatch(/class="[^"]*\bflex-1\b/u);
    }
    // Each item holds its buttons' place: the three's (from 15rem) and the ⋯'s (under it).
    const items = pro.match(/<li[^>]*data-index="\d+"[^>]*>/gu) ?? [];
    expect(items).toHaveLength(3);
    for (const li of items) expect(li).toMatch(/class="[^"]*\brelative\b/u);
    const places = [
      ...pro.matchAll(/<span[^>]*class="([^"]*@\[15rem\]\/flow-rows:(?:flex|hidden)[^"]*)"/gu),
    ].map((m) => (m[1] ?? '').split(' '));
    expect(places).toHaveLength(6);
    for (const place of places) {
      // Out of the row's flow, ending at its end and 1 px down as before (under the flow's Remove, on the first line's
      // middle: a27-ui-flows).
      for (const name of ['absolute', 'right-0', 'top-px']) expect(place).toContain(name);
      // On a backdrop over the words it covers, drawn only with its buttons: under the mouse, or on the chosen row.
      for (const name of ['bg-panel-2', 'invisible', 'group-hover:visible']) expect(place).toContain(name);
    }
    // No row is chosen yet: none keeps room for its buttons (the chosen row's first line does: the e2e spec).
    expect(count(pro, 'flow-row-room')).toBe(0);
  });

  it('gives the chosen row’s first line its shown buttons’ room: a float one line tall, 88 px beside the three, 28 beside the ⋯', () => {
    expect(renderToStaticMarkup(createElement(ChosenRowRoom, { chosen: false }))).toBe('');
    const room = renderToStaticMarkup(createElement(ChosenRowRoom, { chosen: true }));
    expect(room).toContain('aria-hidden="true"');
    expect(room).toContain('data-testid="flow-row-room"');
    const names = /class="([^"]*)"/u.exec(room)?.[1]?.split(' ') ?? [];
    for (const name of ['float-right', 'h-5', 'w-7', '@[15rem]/flow-rows:w-[5.5rem]'])
      expect(names).toContain(name);
  });

  it('a row’s menu: Edit…, Add item above…, Add item below… (at the row, after it) and Remove', () => {
    const calls: string[] = [];
    const menu = rowMenu(
      edits({
        onEdit: (i) => calls.push(`edit ${String(i)}`),
        onAdd: (at) => calls.push(`add ${String(at)}`),
        onRemove: (i) => calls.push(`remove ${String(i)}`),
      }),
      1,
    );
    expect(menu.map((m) => m.label)).toEqual(['Edit…', 'Add item above…', 'Add item below…', 'Remove']);
    for (const m of menu) m.onSelect();
    expect(calls).toEqual(['edit 1', 'add 1', 'add 2', 'remove 1']);
    expect(menu.at(-1)?.danger).toBe(true);
    const full = rowMenu(edits({ canAdd: false }), 0);
    expect(full.filter((m) => m.disabled === true).map((m) => m.label)).toEqual([
      'Add item above…',
      'Add item below…',
    ]);
  });
});
