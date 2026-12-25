import type * as Fs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as FsPromises from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAT_HISTORY_MAX, CHAT_OPERATOR_ID, CHAT_OPERATOR_NAME } from '../../shared/phones/chat';
import { ChatStore } from './chat-store';

/**
 * A write off the thread held once its file is whole beside the chat's, before it checks it is still the newest and
 * moves it into place (the quit's race), until the test lets it go; else as node does it. (The move itself is on
 * Main's thread, renameSync: holding fs/promises' rename, as this did before, held nothing. F7Q, lead 19:26.)
 */
const hold = vi.hoisted(() => ({ write: null as null | { hit: () => void; until: Promise<void> } }));
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof FsPromises>();
  return {
    ...fs,
    writeFile: async (...args: Parameters<typeof FsPromises.writeFile>) => {
      await fs.writeFile(...args);
      const held = hold.write;
      if (held) {
        hold.write = null;
        held.hit();
        await held.until;
      }
    },
  };
});

/** Hold the next write off the thread once it is written beside: whether it was held, and its letting go. */
function holdNextWrite() {
  const state = { took: false };
  let hit: () => void = () => undefined;
  const written = new Promise<void>((r) => {
    hit = r;
  });
  let release: () => void = () => undefined;
  hold.write = {
    hit: () => {
      state.took = true;
      hit();
    },
    until: new Promise<void>((r) => {
      release = r;
    }),
  };
  return { state, written, release: () => release() };
}

/**
 * What a rename on Main's thread answers next, one code a call, as Windows does while a scanner holds
 * the file; with none queued, node's own answer.
 */
const lock = vi.hoisted(() => ({ renames: [] as string[] }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof Fs>();
  return {
    ...fs,
    renameSync: (...args: Parameters<typeof Fs.renameSync>) => {
      const code = lock.renames.shift();
      if (code) throw Object.assign(new Error(`${code}: placeholder answer`), { code });
      fs.renameSync(...args);
    },
  };
});

/*
 * The chat's day on the Drashti computer (alpha.23, QA23-CHAT-1): in memory and a small file in the data folder,
 * emptied at the day's change; damaged, it is emptied (never kept aside: it holds people's words); nothing of it in a
 * log line. Placeholder names and words only.
 */

const dirs: string[] = [];
afterEach(() => {
  hold.write = null;
  for (const d of dirs.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const DAY_MS = 24 * 60 * 60 * 1000;
/** 10:00 UTC on a placeholder day. */
const MORNING = Date.UTC(2026, 10, 25, 10, 0);

function setup(start = MORNING) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-chat-store-'));
  dirs.push(dir);
  const file = join(dir, 'chat', 'today.json');
  const clock = { t: start };
  const logs: string[] = [];
  const pending: (() => void)[] = [];
  const make = () =>
    new ChatStore({
      file,
      now: () => clock.t,
      timeZone: 'UTC',
      later: (run) => {
        pending.push(run);
      },
      log: (_level, message) => {
        logs.push(message);
      },
    });
  const flushWrites = () => {
    for (const run of pending.splice(0)) run();
  };
  return { dir, file, clock, logs, make, flushWrites };
}

const person = (n: number) => ({ id: `device-${String(n)}`, name: `Person ${String(n)}` });

describe('the chat’s store', () => {
  it('starts empty, with the day and the operator among the people', () => {
    const { make } = setup();
    const store = make();
    store.load();
    expect(store.state()).toEqual({
      day: '2026-11-25',
      messages: [],
      people: [{ id: CHAT_OPERATOR_ID, name: CHAT_OPERATOR_NAME }],
    });
  });

  it('keeps messages oldest first, each with an id and the time Drashti took it', () => {
    const { make, clock } = setup();
    const store = make();
    store.load();
    const a = store.add(person(1), 'Placeholder one');
    clock.t += 1000;
    const b = store.add(person(2), 'Placeholder two');
    expect(a.id).not.toBe(b.id);
    expect(a).toMatchObject({
      at: new Date(MORNING).toISOString(),
      from: person(1),
      text: 'Placeholder one',
    });
    expect(store.state().messages.map((m) => m.text)).toEqual(['Placeholder one', 'Placeholder two']);
  });

  it('keeps at most CHAT_HISTORY_MAX messages: the oldest go first', () => {
    const { make } = setup();
    const store = make();
    store.load();
    for (let i = 0; i < CHAT_HISTORY_MAX + 5; i++) store.add(person(1), `Placeholder ${String(i)}`);
    const texts = store.state().messages.map((m) => m.text);
    expect(texts).toHaveLength(CHAT_HISTORY_MAX);
    expect(texts[0]).toBe('Placeholder 5');
    expect(texts.at(-1)).toBe(`Placeholder ${String(CHAT_HISTORY_MAX + 4)}`);
  });

  it('keeps the people in the order they gave a name, a changed name in its place', () => {
    const { make } = setup();
    const store = make();
    store.load();
    store.setName('device-2', 'Person 2');
    store.setName('device-1', 'Person 1');
    store.setName('device-2', 'Person Two');
    expect(store.state().people).toEqual([
      { id: CHAT_OPERATOR_ID, name: CHAT_OPERATOR_NAME },
      { id: 'device-2', name: 'Person Two' },
      { id: 'device-1', name: 'Person 1' },
    ]);
    expect(store.person('device-2')).toEqual({ id: 'device-2', name: 'Person Two' });
    expect(store.person('device-3')).toBeNull();
    expect(store.peopleCount()).toBe(2);
  });

  it('forgets a person (their messages stay as they were sent)', () => {
    const { make } = setup();
    const store = make();
    store.load();
    store.setName('device-1', 'Person 1');
    store.add(person(1), 'Placeholder');
    expect(store.forget('device-1')).toBe(true);
    expect(store.forget('device-1')).toBe(false);
    expect(store.person('device-1')).toBeNull();
    expect(store.state().messages[0]?.from).toEqual(person(1));
  });

  it('Clear chat empties the messages; the people and the chat’s phones stay', () => {
    const { make } = setup();
    const store = make();
    store.load();
    store.setName('device-1', 'Person 1');
    const phone = store.addDevice('a'.repeat(64));
    store.add(person(1), 'Placeholder');
    store.clearMessages();
    expect(store.state().messages).toEqual([]);
    expect(store.person('device-1')).not.toBeNull();
    expect(store.device(phone.id)).not.toBeNull();
  });

  it('pairs chat phones for the day: each named "Chat n", by its token’s hash only', () => {
    const { make } = setup();
    const store = make();
    store.load();
    const one = store.addDevice('a'.repeat(64));
    const two = store.addDevice('b'.repeat(64));
    expect(one.name).toBe('Chat 1');
    expect(two.name).toBe('Chat 2');
    expect(one.id).not.toBe(two.id);
    expect(store.devices().map((d) => d.tokenHash)).toEqual(['a'.repeat(64), 'b'.repeat(64)]);
    expect(store.removeDevice(one.id)).toBe(true);
    expect(store.removeDevice(one.id)).toBe(false);
    expect(store.addDevice('c'.repeat(64)).name).toBe('Chat 1');
  });

  it('is kept in its file, and read back by a new start the same day', async () => {
    const { make, flushWrites, file } = setup();
    const store = make();
    store.load();
    store.setName('device-1', 'Person 1');
    const phone = store.addDevice('a'.repeat(64));
    store.add(person(1), 'Placeholder <b>one</b> 👍🏽');
    // Written after a moment, never on each message at once.
    expect(existsSync(file)).toBe(false);
    flushWrites();
    await store.settled();
    expect(existsSync(file)).toBe(true);
    const again = make();
    again.load();
    expect(again.state()).toEqual(store.state());
    expect(again.device(phone.id)).toEqual(store.device(phone.id));
    // The words are kept as typed, as JSON: never HTML-encoded.
    expect(readFileSync(file, 'utf8')).toContain('Placeholder <b>one</b> 👍🏽');
  });

  it('S1: writes its file off Main’s thread: under way after a change, never done in it', async () => {
    const { make, flushWrites, file } = setup();
    const store = make();
    store.load();
    store.add(person(1), 'Placeholder one');
    flushWrites();
    expect(existsSync(file)).toBe(false);
    // A change while that write is under way is written after it, never lost under it.
    store.add(person(1), 'Placeholder two');
    flushWrites();
    await store.settled();
    const kept = JSON.parse(readFileSync(file, 'utf8')) as { messages: { text: string }[] };
    expect(kept.messages.map((m) => m.text)).toEqual(['Placeholder one', 'Placeholder two']);
  });

  it('at quit, a write already under way never lands over the file flushed after it', async () => {
    const { make, flushWrites, file } = setup();
    const store = make();
    store.load();
    store.add(person(1), 'Placeholder one');
    const held = holdNextWrite();
    flushWrites();
    await Promise.race([held.written, store.settled()]);
    // Its file is whole beside the chat's, not yet moved into place: the quit comes now, mid-write.
    expect(held.state.took, 'the write held mid-way').toBe(true);
    store.add(person(1), 'Placeholder two');
    store.flush();
    held.release();
    await store.settled();
    const kept = JSON.parse(readFileSync(file, 'utf8')) as { messages: { text: string }[] };
    expect(kept.messages.map((m) => m.text)).toEqual(['Placeholder one', 'Placeholder two']);
  });

  it('a write moves its file at once after it checks it is the newest: a quit at any moment after never has it land over the quit’s', async () => {
    // Nothing may come between that check and the move (no await): a quit there would be missed by the check, and the
    // older file moved over the quit's. So the quit comes at each moment after the held write lets go, one at a time.
    for (let ticks = 0; ticks <= 40; ticks++) {
      const { make, flushWrites, file } = setup();
      const store = make();
      store.load();
      store.add(person(1), 'Placeholder one');
      const held = holdNextWrite();
      flushWrites();
      await Promise.race([held.written, store.settled()]);
      expect(held.state.took, 'the write held mid-way').toBe(true);
      held.release();
      for (let i = 0; i < ticks; i++) await Promise.resolve();
      store.add(person(1), 'Placeholder two');
      store.flush();
      await store.settled();
      const kept = JSON.parse(readFileSync(file, 'utf8')) as { messages: { text: string }[] };
      expect(
        kept.messages.map((m) => m.text),
        `a quit ${String(ticks)} moments after the write let go`,
      ).toEqual(['Placeholder one', 'Placeholder two']);
    }
  });

  it('flush writes what is waiting at once (Drashti quitting)', () => {
    const { make, file } = setup();
    const store = make();
    store.load();
    store.add(person(1), 'Placeholder');
    store.flush();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ day: '2026-11-25' });
  });

  it('is emptied at the day’s change: messages, people and the chat’s phones, in memory and its file', async () => {
    const { make, clock, flushWrites, file } = setup(Date.UTC(2026, 10, 25, 23, 59));
    const store = make();
    store.load();
    store.setName('device-1', 'Person 1');
    store.addDevice('a'.repeat(64));
    store.add(person(1), 'Placeholder');
    flushWrites();
    await store.settled();
    expect(store.newDay()).toBe(false);
    clock.t += 2 * 60 * 1000;
    expect(store.newDay()).toBe(true);
    expect(store.state()).toEqual({
      day: '2026-11-26',
      messages: [],
      people: [{ id: CHAT_OPERATOR_ID, name: CHAT_OPERATOR_NAME }],
    });
    expect(store.devices()).toEqual([]);
    expect(store.newDay()).toBe(false);
    flushWrites();
    await store.settled();
    expect(readFileSync(file, 'utf8')).not.toContain('Placeholder');
  });

  it('a file from an earlier day is emptied at the start, not read', async () => {
    const { make, clock, flushWrites, file } = setup();
    const store = make();
    store.load();
    store.add(person(1), 'Placeholder from yesterday');
    store.addDevice('a'.repeat(64));
    flushWrites();
    await store.settled();
    clock.t += DAY_MS;
    const next = make();
    next.load();
    expect(next.state().messages).toEqual([]);
    expect(next.devices()).toEqual([]);
    expect(existsSync(file) && readFileSync(file, 'utf8').includes('Placeholder')).toBe(false);
  });

  it('a damaged file is emptied (never kept aside), and the log says so without a word of it', () => {
    const { make, file, logs } = setup();
    mkdirSync(join(file, '..'), { recursive: true });
    // Cut short: JSON.parse's own message would quote it.
    writeFileSync(file, '{"day":"2026-11-25","messages":[{"text":"Placeholder secret words');
    const store = make();
    store.load();
    expect(store.state().messages).toEqual([]);
    expect(existsSync(file)).toBe(false);
    expect(logs).toHaveLength(1);
    expect(logs.join('\n')).not.toContain('Placeholder');
    expect(logs.join('\n')).not.toContain('secret');
    // Not in Drashti's form either.
    writeFileSync(file, JSON.stringify({ day: '2026-11-25', messages: [{ text: 'Placeholder secret' }] }));
    const other = make();
    other.load();
    expect(other.state().messages).toEqual([]);
    expect(logs.join('\n')).not.toContain('secret');
  });

  it('never writes a name or a word to the log, whatever happens', async () => {
    const { make, flushWrites, logs, dir } = setup();
    const store = make();
    store.load();
    store.setName('device-1', 'Person Secretname');
    store.add({ id: 'device-1', name: 'Person Secretname' }, 'Placeholder secret words');
    // The folder taken by a file: the write fails.
    rmSync(join(dir, 'chat'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    writeFileSync(join(dir, 'chat'), 'not a folder');
    flushWrites();
    await store.settled();
    store.flush();
    expect(logs.length).toBeGreaterThan(0);
    for (const line of logs) {
      expect(line).not.toContain('Secretname');
      expect(line).not.toContain('secret words');
    }
  });

  it('on Windows, EBUSY once as its file goes in place (a scanner): tried again, the day kept', async () => {
    // codex win27 WIN27-2, reviewer27 NIT-2: a scanner reads the file just written, so it is held here.
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    // Main's thread waits with Atomics.wait (state-file.ts pause): counted here, never waited.
    const waits: number[] = [];
    const counted = (...args: Parameters<typeof Atomics.wait>) => {
      waits.push(args[3] ?? Infinity);
      return 'timed-out' as const;
    };
    const waiting = vi.spyOn(Atomics, 'wait').mockImplementation(counted);
    try {
      const { make, flushWrites, file, logs } = setup();
      const store = make();
      store.load();
      store.add(person(1), 'Placeholder one');
      lock.renames = ['EBUSY'];
      flushWrites();
      await store.settled();
      expect(lock.renames).toEqual([]);
      expect(waits).toEqual([25]);
      expect(logs).toEqual([]);
      expect(existsSync(`${file}.writing`)).toBe(false);
      const kept = JSON.parse(readFileSync(file, 'utf8')) as { messages: { text: string }[] };
      expect(kept.messages.map((m) => m.text)).toEqual(['Placeholder one']);
    } finally {
      waiting.mockRestore();
      lock.renames = [];
      if (platform) Object.defineProperty(process, 'platform', platform);
    }
  });
});

describe('a message deleted for everyone (alpha.27)', () => {
  it('goes from the day’s messages, its id kept as deleted, and both are kept in the file over a restart', async () => {
    const { make, flushWrites } = setup();
    const store = make();
    store.load();
    const one = store.add(person(1), 'Placeholder one');
    const two = store.add(person(2), 'Placeholder two');
    expect(store.message(one.id)).toEqual(one);
    expect(store.deleteMessage(one.id)).toEqual(one);
    expect(store.deleteMessage(one.id)).toBeNull();
    expect(store.message(one.id)).toBeNull();
    expect(store.state().messages).toEqual([two]);
    expect(store.deletedIds()).toEqual([one.id]);
    flushWrites();
    await store.settled();
    const again = make();
    again.load();
    expect(again.state().messages).toEqual([two]);
    expect(again.deletedIds()).toEqual([one.id]);
  });

  it('Clear chat says how many it took, and starts the deleted ones again; a file from before them reads', () => {
    const { make, file } = setup();
    const store = make();
    store.load();
    const one = store.add(person(1), 'Placeholder one');
    store.add(person(1), 'Placeholder two');
    store.add(person(1), 'Placeholder three');
    store.deleteMessage(one.id);
    expect(store.clearMessages()).toBe(2);
    expect(store.deletedIds()).toEqual([]);
    // An alpha.26 file has no deleted ids: read as it is.
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({ version: 1, day: '2026-11-25', messages: [], people: [person(1)], devices: [] }),
    );
    const older = make();
    older.load();
    expect(older.state().people.map((p) => p.id)).toEqual([CHAT_OPERATOR_ID, 'device-1']);
    expect(older.deletedIds()).toEqual([]);
  });
});
