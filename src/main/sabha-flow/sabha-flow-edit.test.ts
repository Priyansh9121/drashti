import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PicturesResult } from '../../shared/slides/pictures';
import type { SabhaFlowEdit, SabhaFlowItem, SabhaFlowSnapshot } from '../../shared/sabha-flow/sabha-flow';
import { SABHA_FLOW_LIMITS } from '../../shared/sabha-flow/sabha-flow';
import { nextText, nowNext, nowText } from '../../shared/sabha-flow/sabha-flow-lines';
import type { FlowReading } from '../../shared/sabha-flow/sabha-flow-reader';
import { flowAnswer } from '../network/phones/flow-answers';
import { editItems, SabhaFlowStore } from './sabha-flow-store';

/*
 * Sabha flow (alpha.27, flowedit10; the owner: "i can edit, remove or add new stuff in the list (not in pdf off
 * course)"): the operator's changes to the list, kept by Main's store with the flow (an item edited, removed, added),
 * Now staying on its item, each change whole (the record written in full, or not at all), across restarts, refused
 * for a flow replaced or removed since or a list changed since, and gone with Replace (the new PDF read afresh). The
 * pictures window is a stand-in (sabha-flow-store.test.ts). Placeholder words only.
 */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7]);

const item = (no: string, ...cells: string[]): SabhaFlowItem => ({ no, cells });

/** What the reader made of a placeholder table: No. | Program | Duration, rows 1 to `rows`. */
function reading(rows: number, word = 'Item', status: 'read' | 'no-text' = 'read') {
  return {
    status,
    lang: 'en' as const,
    headers: status === 'read' ? ['No.', 'Program', 'Duration'] : [],
    items:
      status === 'read'
        ? Array.from({ length: rows }, (_, k) => item(String(k + 1), `${word} ${String(k + 1)}`, '5 min'))
        : [],
  };
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'drashti-sabha-flow-edit-'));
  const dir = join(root, 'data', 'sabha-flow');
  const changes: SabhaFlowSnapshot[] = [];
  /** Called as each change is told (index.ts: to the operator window and, the same moment, the phones' hint). */
  const told: ((snapshot: SabhaFlowSnapshot) => void)[] = [];
  const log: string[] = [];
  let next: FlowReading = reading(4);
  let ids = 0;
  let failWrite = false;
  let holdWrite = false;
  let writeHeld: (() => void) | null = null;
  let writeStarted: (() => void) | null = null;
  const make = () =>
    new SabhaFlowStore({
      dir,
      draw: async (_pdf, outDir): Promise<PicturesResult> => {
        await Promise.resolve();
        mkdirSync(outDir, { recursive: true });
        const file = join(outDir, 'page-0001.png');
        writeFileSync(file, PNG);
        return {
          ok: true,
          width: 1414,
          height: 2000,
          pages: [{ index: 0, file, notes: '' }],
          total: 1,
          failed: [],
          flowReading: next,
        };
      },
      changed: (snapshot) => {
        changes.push(snapshot);
        for (const t of told) t(snapshot);
      },
      log: (m) => log.push(m),
      newId: () => `flow-${String(++ids).padStart(4, '0')}`,
      whileWriting: async () => {
        if (failWrite) {
          failWrite = false;
          throw new Error('the disk is full');
        }
        if (!holdWrite) return;
        holdWrite = false;
        await new Promise<void>((resolve) => {
          writeHeld = resolve;
          writeStarted?.();
        });
      },
    });
  const pdf = (name: string) => {
    const file = join(root, name);
    writeFileSync(file, '%PDF-1.7 placeholder');
    return file;
  };
  return {
    dir,
    changes,
    told,
    log,
    make,
    pdf,
    read: (r: FlowReading) => {
      next = r;
    },
    failNextWrite: () => {
      failWrite = true;
    },
    holdNextWrite: () => {
      holdWrite = true;
      return new Promise<void>((resolve) => {
        writeStarted = resolve;
      });
    },
    letWriteGo: () => {
      writeHeld?.();
      writeHeld = null;
    },
    record: () =>
      JSON.parse(readFileSync(join(dir, 'current.json'), 'utf8')) as {
        flow: { items: SabhaFlowItem[]; edits?: number };
        now: number | null;
      },
  };
}

/** A store with the placeholder flow chosen (4 items), Now at `now`. */
async function chosen(now: number | null = null) {
  const s = setup();
  const store = s.make();
  await store.load();
  const choice = await store.choose(s.pdf('Order.pdf'));
  expect(choice.ok).toBe(true);
  if (now !== null) await store.setNow('flow-0001', now);
  return { s, store };
}

const items = (store: SabhaFlowStore) => store.snapshot().flow?.items.map((i) => i.no) ?? [];
const nowOf = (store: SabhaFlowStore) => store.snapshot().state?.now ?? null;
const four = reading(4).items;
const at = (i: number): SabhaFlowItem => {
  const found = four[i];
  if (!found) throw new Error('no such placeholder item');
  return found;
};

describe('Sabha flow edits: the list and Now after a change (editItems)', () => {
  it('edits an item in its place, Now staying on it', () => {
    const changed = editItems(four, 1, {
      kind: 'edit',
      at: 1,
      was: at(1),
      item: item('2', 'Changed', '9 min'),
    });
    expect(changed).toEqual({ items: [at(0), item('2', 'Changed', '9 min'), at(2), at(3)], now: 1 });
  });

  it('adds an item before Now or at it (Now moves with its item), after it (Now stays), or at the end', () => {
    const added = item('2a', 'Added');
    const list = (r: ReturnType<typeof editItems>) => (typeof r === 'string' ? r : r.items.map((i) => i.no));
    const now = (r: ReturnType<typeof editItems>) => (typeof r === 'string' ? r : r.now);
    expect(now(editItems(four, 2, { kind: 'add', at: 0, item: added }))).toBe(3);
    expect(now(editItems(four, 2, { kind: 'add', at: 2, item: added }))).toBe(3);
    expect(now(editItems(four, 2, { kind: 'add', at: 3, item: added }))).toBe(2);
    expect(now(editItems(four, null, { kind: 'add', at: 0, item: added }))).toBeNull();
    expect(list(editItems(four, null, { kind: 'add', at: 4, item: added }))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '2a',
    ]);
    expect(list(editItems(four, null, { kind: 'add', at: 2, item: added }))).toEqual([
      '1',
      '2',
      '2a',
      '3',
      '4',
    ]);
  });

  it('removes an item: before Now, Now moves up with its item; Now itself, Now goes to the item before (none: not started)', () => {
    const now = (r: ReturnType<typeof editItems>) => (typeof r === 'string' ? r : r.now);
    expect(now(editItems(four, 2, { kind: 'remove', at: 0, was: at(0) }))).toBe(1);
    expect(now(editItems(four, 2, { kind: 'remove', at: 3, was: at(3) }))).toBe(2);
    expect(now(editItems(four, 2, { kind: 'remove', at: 2, was: at(2) }))).toBe(1);
    expect(now(editItems(four, 0, { kind: 'remove', at: 0, was: at(0) }))).toBeNull();
    expect(now(editItems(four, null, { kind: 'remove', at: 1, was: at(1) }))).toBeNull();
  });

  it('an Undo putting back the Now item makes it Now again, only while Now is where its removal left it', () => {
    const back: SabhaFlowEdit = { kind: 'add', at: 2, item: at(2), now: true };
    const without = [at(0), at(1), at(3)];
    expect(editItems(without, 1, back)).toEqual({ items: four, now: 2 });
    // Next pressed since: Now stays where the operator put it (moved down with its item).
    expect(editItems(without, 2, back)).toEqual({ items: four, now: 3 });
    expect(editItems([at(1), at(2), at(3)], null, { kind: 'add', at: 0, item: at(0), now: true })).toEqual({
      items: four,
      now: 0,
    });
  });

  it('refuses a change to a list that has changed since (another item there now, or none), and a full list', () => {
    const moved = 'The Sabha flow’s list has changed since: nothing was changed. Try again.';
    expect(editItems(four, null, { kind: 'remove', at: 1, was: at(2) })).toBe(moved);
    expect(editItems(four, null, { kind: 'edit', at: 4, was: at(3), item: item('9') })).toBe(moved);
    expect(editItems(four, null, { kind: 'add', at: 5, item: item('9') })).toBe(moved);
    const full = Array.from({ length: SABHA_FLOW_LIMITS.maxItems }, (_, k) => item(String(k + 1)));
    expect(editItems(full, null, { kind: 'add', at: 0, item: item('0') })).toBe(
      `The Sabha flow holds at most ${String(SABHA_FLOW_LIMITS.maxItems)} items.`,
    );
  });
});

describe('Sabha flow edits: the store', () => {
  it('edits, removes and adds items, tells the panel and the phones, and keeps the PDF’s copy and pages as they were', async () => {
    const { s, store } = await chosen(1);
    const told = s.changes.length;
    const edited = await store.edit('flow-0001', {
      kind: 'edit',
      at: 1,
      was: at(1),
      item: item('2', 'Placeholder talk', '20 min'),
    });
    expect(edited).toEqual({ ok: true, snapshot: store.snapshot() });
    expect(store.snapshot().flow?.items[1]).toEqual(item('2', 'Placeholder talk', '20 min'));
    expect(await store.edit('flow-0001', { kind: 'remove', at: 0, was: at(0) })).toMatchObject({ ok: true });
    expect(
      await store.edit('flow-0001', { kind: 'add', at: 3, item: item('5', 'Added at the end') }),
    ).toMatchObject({ ok: true });
    expect(items(store)).toEqual(['2', '3', '4', '5']);
    // Now stayed on its item (the one edited), moved up as the first was removed.
    expect(nowOf(store)).toBe(0);
    expect(store.snapshot().flow?.edits).toBe(3);
    expect(store.snapshot().flow?.id).toBe('flow-0001');
    expect(s.changes.slice(told)).toHaveLength(3);
    expect(s.changes.at(-1)).toEqual(store.snapshot());
    // A phone reads the very same list (GET /api/v1/flow).
    expect(
      flowAnswer({ snapshot: () => store.snapshot(), page: () => Promise.resolve(null) }).body,
    ).toMatchObject({
      flow: { items: store.snapshot().flow?.items },
      state: { flowId: 'flow-0001', now: 0 },
    });
    // The PDF's copy and its page are as they were.
    expect(await store.page('flow-0001', 0)).toEqual(new Uint8Array(PNG));
    expect(s.log.slice(-3)).toEqual([
      'Sabha flow: an item was edited (4 item(s))',
      'Sabha flow: an item was removed (3 item(s))',
      'Sabha flow: an item was added (4 item(s))',
    ]);
    // Nothing of the words in the log.
    expect(s.log.join('\n')).not.toContain('Placeholder');
  });

  it('the operator window and a phone get the same Now and Next up, in the edited item’s new words, the moment it is told', async () => {
    const { s, store } = await chosen(1);
    const seen: { operator: string[]; phone: string[] }[] = [];
    const lines = (snapshot: SabhaFlowSnapshot) => {
      if (!snapshot.flow) return [];
      const nn = nowNext(snapshot.flow, snapshot.state?.now ?? null);
      return [nowText(nn), nextText(nn)];
    };
    // As each change is told, what the operator window is sent and what a phone reads (GET /api/v1/flow) at that moment.
    s.told.push((snapshot) => {
      const phone = flowAnswer({ snapshot: () => store.snapshot(), page: () => Promise.resolve(null) }).body;
      seen.push({ operator: lines(snapshot), phone: lines(phone as SabhaFlowSnapshot) });
    });
    // Next up (item 3) edited, then Now (item 2).
    await store.edit('flow-0001', {
      kind: 'edit',
      at: 2,
      was: at(2),
      item: item('3', 'Changed next', '7 min'),
    });
    await store.edit('flow-0001', {
      kind: 'edit',
      at: 1,
      was: at(1),
      item: item('2', 'Changed now', '8 min'),
    });
    expect(seen).toEqual([
      {
        operator: ['Now: 2 · Item 2 · 5 min', 'Next up: 3 · Changed next · 7 min'],
        phone: ['Now: 2 · Item 2 · 5 min', 'Next up: 3 · Changed next · 7 min'],
      },
      {
        operator: ['Now: 2 · Changed now · 8 min', 'Next up: 3 · Changed next · 7 min'],
        phone: ['Now: 2 · Changed now · 8 min', 'Next up: 3 · Changed next · 7 min'],
      },
    ]);
  });

  it('keeps the edited list and Now across a restart', async () => {
    const { s, store } = await chosen(2);
    await store.edit('flow-0001', { kind: 'remove', at: 0, was: at(0) });
    await store.edit('flow-0001', { kind: 'add', at: 1, item: item('2a', 'Added') });
    const again = s.make();
    await again.load();
    expect(again.snapshot()).toEqual(store.snapshot());
    expect(items(again)).toEqual(['2', '2a', '3', '4']);
    expect(nowOf(again)).toBe(2);
    expect(s.record().flow.edits).toBe(2);
  });

  it('refuses a flow replaced or removed since, a list changed since, no read list, and an item it cannot keep, changing nothing', async () => {
    const { s, store } = await chosen(1);
    const before = store.snapshot();
    const record = s.record();
    const told = s.changes.length;
    const refused = async (flowId: unknown, edit: unknown, message: string) => {
      expect(await store.edit(flowId, edit)).toEqual({ ok: false, message });
    };
    await refused(
      'flow-9999',
      { kind: 'remove', at: 0, was: at(0) },
      'The Sabha flow has been replaced since: its list was not changed.',
    );
    await refused(
      'flow-0001',
      { kind: 'remove', at: 0, was: at(1) },
      'The Sabha flow’s list has changed since: nothing was changed. Try again.',
    );
    const bad = 'That item can’t be kept: give it a number, and keep each part shorter.';
    await refused('flow-0001', { kind: 'add', at: 0, item: item('  ') }, bad);
    await refused('flow-0001', { kind: 'add', at: 0, item: item('1'.repeat(17)) }, bad);
    await refused('flow-0001', { kind: 'add', at: 0, item: item('1', 'x'.repeat(1001)) }, bad);
    await refused('flow-0001', { kind: 'add', at: 0, item: { no: '1', cells: Array(13).fill('x') } }, bad);
    await refused('flow-0001', { kind: 'rename', at: 0 }, bad);
    await refused('flow-0001', { kind: 'remove', at: -1, was: at(0) }, bad);
    await refused('flow-0001', null, bad);
    expect(store.snapshot()).toEqual(before);
    expect(s.record()).toEqual(record);
    expect(s.changes.length).toBe(told);

    await store.remove();
    await refused(
      'flow-0001',
      { kind: 'remove', at: 0, was: at(0) },
      'The Sabha flow has been removed since: its list was not changed.',
    );

    // A PDF whose words could not be read has no list to change.
    s.read(reading(0, 'Item', 'no-text'));
    await store.choose(s.pdf('Scan.pdf'));
    await refused(
      'flow-0002',
      { kind: 'add', at: 0, item: item('1', 'Added') },
      'This Sabha flow has no read list to change: its page is shown instead.',
    );
  });

  it('Replace starts afresh: the new PDF’s list as read, no edits, Now none', async () => {
    const { s, store } = await chosen(1);
    await store.edit('flow-0001', { kind: 'remove', at: 0, was: at(0) });
    s.read(reading(3, 'Other'));
    await store.choose(s.pdf('Other.pdf'));
    const flow = store.snapshot().flow;
    expect(flow?.id).toBe('flow-0002');
    expect(flow?.items).toEqual(reading(3, 'Other').items);
    expect(flow?.edits).toBeUndefined();
    expect(nowOf(store)).toBeNull();
    // An edit asked of the old flow is refused.
    expect(await store.edit('flow-0001', { kind: 'remove', at: 0, was: at(1) })).toMatchObject({ ok: false });
  });

  it('a change that cannot be kept changes nothing: not in the window, not on disk, not after a restart', async () => {
    const { s, store } = await chosen(1);
    const before = store.snapshot();
    const told = s.changes.length;
    s.failNextWrite();
    expect(await store.edit('flow-0001', { kind: 'remove', at: 1, was: at(1) })).toEqual({
      ok: false,
      message: 'Drashti couldn’t keep that change to the Sabha flow: check there is room on the drive.',
      // Only for now: its Undo stays, to be pressed again (library/undo/undo.ts).
      again: true,
    });
    expect(store.snapshot()).toEqual(before);
    expect(s.changes.length).toBe(told);
    // Its part-written file is gone at once, before any restart, choice or Remove (security review).
    expect(readdirSync(s.dir).sort()).toEqual(['current.json', 'flow-0001']);
    const again = s.make();
    await again.load();
    expect(again.snapshot()).toEqual(before);
    // The next one goes.
    expect(await store.edit('flow-0001', { kind: 'remove', at: 1, was: at(1) })).toMatchObject({ ok: true });
    expect(items(store)).toEqual(['1', '3', '4']);
  });

  it('a record that cannot be written leaves no part-written file behind, whatever was being kept (an edit, Now, a choice)', async () => {
    const { s, store } = await chosen(1);
    const tmp = () => readdirSync(s.dir).filter((name) => name.endsWith('.tmp'));
    s.failNextWrite();
    expect(await store.edit('flow-0001', { kind: 'add', at: 0, item: item('0', 'Added') })).toMatchObject({
      ok: false,
    });
    expect(tmp()).toEqual([]);
    // Now's own record not kept: Now still moves in the window (as before), and nothing part-written stays.
    s.failNextWrite();
    expect(await store.setNow('flow-0001', 2)).toMatchObject({ ok: true });
    expect(tmp()).toEqual([]);
    expect(s.log).toContain('Sabha flow: Now could not be kept for the next start');
    // Another PDF whose record cannot be kept: refused, its copy and any part-written record gone, the old flow kept.
    s.failNextWrite();
    expect(await store.choose(s.pdf('Other.pdf'))).toEqual({
      ok: false,
      message: 'Drashti could not keep the Sabha flow: check there is room on the drive.',
    });
    expect(tmp()).toEqual([]);
    expect(readdirSync(s.dir).sort()).toEqual(['current.json', 'flow-0001']);
    expect(store.snapshot().flow?.id).toBe('flow-0001');
  });

  it('is written whole: while its record is being written, the one on disk is the old one; Now waits its turn', async () => {
    const { s, store } = await chosen(2);
    const writing = s.holdNextWrite();
    const removed = store.edit('flow-0001', { kind: 'remove', at: 0, was: at(0) });
    await writing;
    // Stopped here, the old record would be read at the next start.
    expect(s.record().flow.items.map((i) => i.no)).toEqual(['1', '2', '3', '4']);
    expect(s.record().flow.edits).toBeUndefined();
    // Next pressed meanwhile: it waits, and is answered on the list as changed.
    const next = store.setNow('flow-0001', 2);
    s.letWriteGo();
    expect(await removed).toMatchObject({ ok: true });
    expect(await next).toEqual({ ok: true, state: { flowId: 'flow-0001', now: 2 } });
    expect(s.record().flow.items.map((i) => i.no)).toEqual(['2', '3', '4']);
    expect(s.record().now).toBe(2);
  });

  it('reads a record kept before edits existed (alpha.27 rc5): its list as read', async () => {
    const { s } = await chosen(1);
    const record = s.record();
    expect(record.flow.edits).toBeUndefined();
    const again = s.make();
    await again.load();
    expect(items(again)).toEqual(['1', '2', '3', '4']);
  });
});
