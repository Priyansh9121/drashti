import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import type * as Fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHAT_LOG_MAX,
  CHAT_OPERATOR_ID,
  CHAT_OPERATOR_NAME,
  type ChatMessage,
} from '../../shared/phones/chat';
import { ChatLogs } from './chat-logs';
import { ChatService } from './chat-service';
import { ChatStore } from './chat-store';

/** The quit's own additions answered as a disk or a Windows lock can (`opens`: its file's opening; `syncs`: its sync). */
const failing = vi.hoisted(() => ({ opens: [] as string[], syncs: [] as string[], short: 0 }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof Fs>();
  const answer = (queue: string[]) => {
    const code = queue.shift();
    if (code) throw Object.assign(new Error(`${code}: placeholder answer`), { code });
  };
  return {
    ...fs,
    openSync: (...args: Parameters<typeof Fs.openSync>) => {
      // Only an opening to add (a log read for its last byte opens it 'r').
      if (args[1] !== 'r') answer(failing.opens);
      return fs.openSync(...args);
    },
    fdatasyncSync: (...args: Parameters<typeof Fs.fdatasyncSync>) => {
      answer(failing.syncs);
      fs.fdatasyncSync(...args);
    },
    // `short`: that many additions put only their first half in (a disk filled part-way), as a write may.
    writeSync: (fd: number, text: string): number => {
      const bytes = Buffer.from(text);
      const cut = failing.short > 0 ? Math.floor(bytes.length / 2) : bytes.length;
      if (failing.short > 0) failing.short--;
      return fs.writeSync(fd, bytes.subarray(0, cut));
    },
  };
});

/*
 * The chat logs (alpha.27; the owner: "we can delete chat in the chat option (for both)", then "but save the logs"):
 * every message kept on this computer, a plain-text file a day in the data folder's chat/logs, deleted and cleared ones
 * too; lines only ever added at the file's end (a restart keeps the day's file as it is); a new file at the day's change,
 * and the next one when a file is full; this user's only; never a word or a name in Drashti's own log. Placeholder
 * names and words only.
 */

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  failing.opens = [];
  failing.syncs = [];
  failing.short = 0;
  vi.restoreAllMocks();
});

const DAY_MS = 24 * 60 * 60 * 1000;
/** 10:00 UTC on a placeholder day. */
const MORNING = Date.UTC(2026, 10, 25, 10, 0);

function setup(start = MORNING) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-chat-logs-'));
  dirs.push(dir);
  const folder = join(dir, 'chat', 'logs');
  const clock = { t: start };
  const logs: string[] = [];
  const pending: (() => void)[] = [];
  const make = () =>
    new ChatLogs({
      folder,
      now: () => clock.t,
      timeZone: 'UTC',
      later: (run) => {
        pending.push(run);
      },
      log: (_level, message) => {
        logs.push(message);
      },
    });
  const written = async (logsNow: ChatLogs) => {
    for (const run of pending.splice(0)) run();
    await logsNow.settled();
  };
  const read = (name = '2026-11-25.txt') => readFileSync(join(folder, name), 'utf8');
  return { dir, folder, clock, logs, make, written, read };
}

let made = 0;
const message = (at: number, from: { id: string; name: string }, text: string): ChatMessage => ({
  id: `m-${String(++made)}`,
  at: new Date(at).toISOString(),
  from,
  text,
});
const ONE = { id: 'device-1', name: 'Person 1' };
const TWO = { id: 'device-2', name: 'Person 2' };
const OPERATOR = { id: CHAT_OPERATOR_ID, name: CHAT_OPERATOR_NAME };

describe('the chat logs', () => {
  it('keeps each message on a line of its own, with its time and who sent it, under the day’s heading', async () => {
    const { make, written, read, clock } = setup();
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder words 🙏'));
    clock.t += 65_000;
    logs.message(message(clock.t, OPERATOR, 'Placeholder first line\nPlaceholder second line'));
    await written(logs);
    expect(read()).toBe(
      [
        'Drashti chat log, Wednesday 25 November 2026 (this computer’s time)',
        '',
        '10:00:00  Person 1: Placeholder words 🙏',
        '10:01:05  Operator: Placeholder first line',
        '          Placeholder second line',
        '',
      ].join('\n'),
    );
  });

  it('keeps a deleted message, and says who deleted it and when; and a Clear chat with how many it took', async () => {
    const { make, written, read, clock } = setup();
    const logs = make();
    const first = message(clock.t, ONE, 'Placeholder one');
    const second = message(clock.t + 1000, TWO, `${'Placeholder long words '.repeat(5)}\nmore`);
    logs.message(first);
    logs.message(second);
    clock.t += 60_000;
    logs.deleted(first, ONE);
    logs.deleted(second, OPERATOR);
    clock.t += 60_000;
    logs.cleared(1);
    logs.cleared(0);
    await written(logs);
    const lines = read().split('\n');
    expect(lines).toContain('10:00:00  Person 1: Placeholder one');
    expect(lines).toContain('10:01:00  Person 1 deleted their message of 10:00:00 (“Placeholder one”)');
    expect(lines).toContain(
      `10:01:00  Operator deleted Person 2’s message of 10:00:01 (“${'Placeholder long words '.repeat(5).slice(0, 60)}…”)`,
    );
    expect(lines).toContain('10:02:00  The operator cleared the chat (1 message)');
    expect(lines).toContain('10:02:00  The operator cleared the chat (0 messages)');
  });

  it('(lead) the operator’s own messages are kept; a deleted one keeps its own line, words whole, the deletion a later line', async () => {
    const { make, written, read, clock } = setup();
    const logs = make();
    const words = `Placeholder operator words ${'long '.repeat(20)}\nPlaceholder second line`;
    const own = message(clock.t, OPERATOR, words);
    logs.message(own);
    logs.message(message(clock.t + 1000, ONE, 'Placeholder after it'));
    clock.t += 60_000;
    logs.deleted(own, OPERATOR);
    await written(logs);
    const lines = read().split('\n');
    const said = lines.indexOf(`10:00:00  Operator: Placeholder operator words ${'long '.repeat(20)}`);
    expect(said).toBeGreaterThan(0);
    expect(lines[said + 1]).toBe('          Placeholder second line');
    const deleted = lines.findIndex((l) =>
      l.startsWith('10:01:00  Operator deleted their message of 10:00:00 (“'),
    );
    expect(deleted).toBeGreaterThan(said + 2);
    // Each line stays as it was written: the message's own line is not changed by its deletion.
    expect(lines.filter((l) => l.includes('Placeholder operator words'))).toHaveLength(2);
  });

  it('a restart the same day keeps the day’s file as it is, and the new lines follow it', async () => {
    const { make, written, read, clock } = setup();
    const before = make();
    before.message(message(clock.t, ONE, 'Placeholder before'));
    await written(before);
    const after = make();
    clock.t += 1000;
    after.message(message(clock.t, ONE, 'Placeholder after'));
    await written(after);
    const text = read();
    expect(text.match(/Drashti chat log/gu)).toHaveLength(1);
    expect(text).toContain('10:00:00  Person 1: Placeholder before\n10:00:01  Person 1: Placeholder after\n');
  });

  it('the day’s change begins a new file; the day before’s stays whole, its last lines written too', async () => {
    const { make, written, read, folder, clock } = setup(Date.UTC(2026, 10, 25, 23, 59, 59));
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder late'));
    // Midnight comes before the first line is written.
    clock.t += 2000;
    logs.message(message(clock.t, ONE, 'Placeholder early'));
    await written(logs);
    expect(readdirSync(folder).sort()).toEqual(['2026-11-25.txt', '2026-11-26.txt']);
    expect(read('2026-11-25.txt')).toContain('23:59:59  Person 1: Placeholder late\n');
    expect(read('2026-11-25.txt')).not.toContain('Placeholder early');
    expect(read('2026-11-26.txt')).toMatch(/^Drashti chat log, Thursday 26 November 2026/u);
    expect(read('2026-11-26.txt')).toContain('00:00:01  Person 1: Placeholder early\n');
    // A day later still, the older files are kept as they are: nothing here deletes a log.
    clock.t += DAY_MS;
    logs.message(message(clock.t, ONE, 'Placeholder next'));
    await written(logs);
    expect(readdirSync(folder).sort()).toEqual(['2026-11-25.txt', '2026-11-26.txt', '2026-11-27.txt']);
  });

  it('at quit, writes what waits at once, on both sides of midnight', () => {
    const { make, read, clock } = setup(Date.UTC(2026, 10, 25, 23, 59, 59));
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder late'));
    clock.t += 2000;
    logs.message(message(clock.t, ONE, 'Placeholder early'));
    logs.flush();
    expect(read('2026-11-25.txt')).toContain('Placeholder late');
    expect(read('2026-11-26.txt')).toContain('Placeholder early');
    // Nothing more is taken after it.
    logs.message(message(clock.t, ONE, 'Placeholder after quit'));
    logs.flush();
    expect(read('2026-11-26.txt')).not.toContain('Placeholder after quit');
  });

  it('review11 C1: an addition under way, then the quit: the last lines stay in order, each once', async () => {
    // The quit at every step of the addition under way: opening its file, putting its lines in, on the disk.
    for (let steps = 0; steps <= 40; steps++) {
      const { make, written, read, clock, logs: said } = setup();
      const logs = make();
      logs.message(message(clock.t, ONE, 'Placeholder first'));
      const underWay = written(logs);
      for (let i = 0; i < steps; i++) await new Promise((resolve) => setImmediate(resolve));
      clock.t += 1000;
      logs.message(message(clock.t, ONE, 'Placeholder second'));
      logs.flush();
      await underWay;
      expect(read(), `the quit ${String(steps)} steps in`).toBe(
        [
          'Drashti chat log, Wednesday 25 November 2026 (this computer’s time)',
          '',
          '10:00:00  Person 1: Placeholder first',
          '10:00:01  Person 1: Placeholder second',
          '',
        ].join('\n'),
      );
      expect(said).toEqual([]);
    }
  });

  it('review11 C1: the quit’s own addition, failed once, is tried once more: its lines kept, nothing said', () => {
    // The last chance for the day's last lines: lost before when it failed (an opening refused for a moment).
    for (const code of ['EIO', 'EMFILE', 'ENOENT']) {
      const { make, read, clock, logs: said } = setup();
      const logs = make();
      logs.message(message(clock.t, ONE, 'Placeholder last'));
      failing.opens = [code];
      logs.flush();
      expect(failing.opens, code).toEqual([]);
      expect(read(), code).toContain('10:00:00  Person 1: Placeholder last\n');
      expect(said, code).toEqual([]);
    }
  });

  it('review11 C1: the quit’s addition, failed twice, is said once in Drashti’s log and the quit goes on; tried no more', () => {
    const { make, clock, folder, logs: said } = setup();
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder last'));
    failing.opens = ['EIO', 'EIO', 'EIO'];
    expect(() => {
      logs.flush();
    }).not.toThrow();
    expect(failing.opens, 'tried twice, no more').toEqual(['EIO']);
    expect(said).toEqual(['Chat: the day’s chat log could not be kept on disk (EIO)']);
    expect(readdirSync(folder)).toEqual([]);
  });

  it('review11 C1: the quit’s lines once in their file are never added again, though its sync fails', () => {
    const { make, read, clock, logs: said } = setup();
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder last'));
    failing.syncs = ['EIO', 'EIO'];
    logs.flush();
    expect(failing.syncs, 'synced once: its lines were in').toEqual(['EIO']);
    expect(read().split('Placeholder last')).toHaveLength(2);
    expect(said).toEqual(['Chat: the day’s chat log could not be kept on disk (EIO)']);
  });

  it('review10 A3: an addition that put only part of its lines in (a disk filling) says so; never added again, at quit or after', async () => {
    // At quit: said, not tried again (its first part is in), nothing more.
    const quit = setup();
    const atQuit = quit.make();
    atQuit.message(message(quit.clock.t, ONE, 'Placeholder last'));
    failing.short = 1;
    atQuit.flush();
    expect(failing.short).toBe(0);
    expect(quit.logs).toEqual(['Chat: the day’s chat log could not be kept on disk (ENOSPC)']);
    expect(quit.read()).not.toContain('Placeholder last');
    // Off Main's thread: said; its lines are not put back, so the quit adds only what came after.
    const { make, written, read, clock, logs: said } = setup();
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder first'));
    failing.short = 1;
    await written(logs);
    expect(said).toEqual(['Chat: the day’s chat log could not be kept on disk (ENOSPC)']);
    clock.t += 1000;
    logs.message(message(clock.t, ONE, 'Placeholder second'));
    logs.flush();
    const text = read();
    expect(text).not.toContain('Placeholder first');
    expect(text.split('Placeholder second')).toHaveLength(2);
    expect(said).toHaveLength(1);
  });

  it('review11 C1: on Windows the quit’s addition waits through a moment’s lock (a scanner), as every addition does; no wait when none holds it', () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    // Main's thread waits with Atomics.wait (state-file.ts pause): counted here, never waited.
    const waits: number[] = [];
    vi.spyOn(Atomics, 'wait').mockImplementation((...args: Parameters<typeof Atomics.wait>) => {
      waits.push(args[3] ?? Infinity);
      return 'timed-out';
    });
    try {
      const plain = setup();
      const quiet = plain.make();
      quiet.message(message(plain.clock.t, ONE, 'Placeholder plain'));
      quiet.flush();
      expect(plain.read()).toContain('Placeholder plain');
      expect(waits, 'nothing holds it: the quit waits on nothing').toEqual([]);
      const { make, read, clock, logs: said } = setup();
      const logs = make();
      logs.message(message(clock.t, ONE, 'Placeholder last'));
      failing.opens = ['EBUSY', 'EPERM', 'EACCES'];
      logs.flush();
      expect(failing.opens).toEqual([]);
      expect(waits).toEqual([25, 50, 100]);
      expect(read()).toContain('10:00:00  Person 1: Placeholder last\n');
      expect(said).toEqual([]);
    } finally {
      if (platform) Object.defineProperty(process, 'platform', platform);
    }
  });

  it('a file of the day it cannot read is left alone, and the day’s lines go to the next name', async () => {
    const { make, written, read, folder, clock, logs: said } = setup();
    mkdirSync(join(folder, '2026-11-25.txt'), { recursive: true });
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder words'));
    await written(logs);
    expect(statSync(join(folder, '2026-11-25.txt')).isDirectory()).toBe(true);
    expect(read('2026-11-25-2.txt')).toContain('10:00:00  Person 1: Placeholder words\n');
    expect(said).toEqual([]);
  });

  it('is written this user’s only, in a folder that is this user’s only', async () => {
    if (process.platform === 'win32') return;
    const { make, written, folder, clock } = setup();
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder words'));
    await written(logs);
    expect(statSync(join(folder, '2026-11-25.txt')).mode & 0o777).toBe(0o600);
    expect(statSync(folder).mode & 0o077).toBe(0);
    expect(readdirSync(folder)).toEqual(['2026-11-25.txt']);
  });

  it('sec10 S2: past a file’s most, the day goes on in the next file; no message goes unkept', async () => {
    const { make, written, read, clock, logs: said, folder } = setup();
    mkdirSync(folder, { recursive: true });
    const before = `${'x'.repeat(CHAT_LOG_MAX - 100)}\n`;
    writeFileSync(join(folder, '2026-11-25.txt'), before);
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder words '.repeat(10).trim()));
    logs.message(message(clock.t, ONE, 'Placeholder more'));
    await written(logs);
    // The full one is kept as it was, with one line saying where the day goes on.
    expect(read()).toBe(`${before}10:00:00  Continued in 2026-11-25-2.txt\n`);
    expect(read('2026-11-25-2.txt')).toBe(
      [
        'Drashti chat log, Wednesday 25 November 2026 (this computer’s time), part 2',
        '',
        `10:00:00  Person 1: ${'Placeholder words '.repeat(10).trim()}`,
        '10:00:00  Person 1: Placeholder more',
        '',
      ].join('\n'),
    );
    expect(said).toEqual([]);
    // A restart the same day goes on in the day's last file, never back in the full one (a little room is left in it).
    const again = make();
    again.message(message(clock.t, ONE, 'Placeholder after a restart'));
    await written(again);
    expect(read('2026-11-25-2.txt').endsWith('10:00:00  Person 1: Placeholder after a restart\n')).toBe(true);
    expect(read()).toBe(`${before}10:00:00  Continued in 2026-11-25-2.txt\n`);
    expect(readdirSync(folder).sort()).toEqual(['2026-11-25-2.txt', '2026-11-25.txt']);
  });

  it('sec10 S3: adds only the new lines at the file’s end, never the whole file again; still this user’s only', async () => {
    const { make, written, read, clock, folder } = setup();
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder first'));
    await written(logs);
    const file = join(folder, '2026-11-25.txt');
    // What is on the disk now stands for everything written before: a rewrite would bring the first line back.
    writeFileSync(file, 'EARLIER\n', { mode: 0o600 });
    clock.t += 1000;
    logs.message(message(clock.t, ONE, 'Placeholder second'));
    await written(logs);
    expect(read()).toBe('EARLIER\n10:00:01  Person 1: Placeholder second\n');
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
    // A line a power cut left half added ends before the next begins.
    writeFileSync(file, 'EARLIER\n10:00:02  Person 1: Placeho', { mode: 0o600 });
    const after = make();
    clock.t += 1000;
    after.message(message(clock.t, ONE, 'Placeholder third'));
    await written(after);
    expect(read()).toBe('EARLIER\n10:00:02  Person 1: Placeho\n10:00:02  Person 1: Placeholder third\n');
  });

  it('a link in a log’s place is never followed: the day goes on in the next name', async () => {
    if (process.platform === 'win32') return;
    const { dir, make, written, read, folder, clock } = setup();
    mkdirSync(folder, { recursive: true });
    const elsewhere = join(dir, 'elsewhere.txt');
    writeFileSync(elsewhere, 'NOT A LOG\n');
    symlinkSync(elsewhere, join(folder, '2026-11-25.txt'));
    const logs = make();
    logs.message(message(clock.t, ONE, 'Placeholder words'));
    await written(logs);
    expect(readFileSync(elsewhere, 'utf8')).toBe('NOT A LOG\n');
    expect(read('2026-11-25-2.txt')).toContain('10:00:00  Person 1: Placeholder words\n');
  });

  it('with the chat: every message, deletion and Clear chat reaches the log; Drashti’s own log has no word or name', async () => {
    const { dir, make, written, read, clock, logs: said } = setup();
    const store = new ChatStore({
      file: join(dir, 'chat', 'today.json'),
      now: () => clock.t,
      timeZone: 'UTC',
      later: () => undefined,
      log: (_l, m) => said.push(m),
    });
    store.load();
    const logs = make();
    const chat = new ChatService({
      store,
      now: () => clock.t,
      toPhones: () => undefined,
      changed: () => undefined,
      devicesChanged: () => undefined,
      log: (_l, m) => said.push(m),
      keep: logs,
    });
    const phone = { id: 'device-1', kind: 'chat' as const };
    chat.setName(phone, { name: 'Person Secretname' });
    const mine = chat.send(phone, { text: 'Placeholder secret mine' });
    chat.sendAsOperator('Placeholder secret operator');
    if (!mine.ok) throw new Error(mine.message);
    chat.deleteOwn(phone, { id: mine.message.id });
    chat.clear();
    await written(logs);
    expect(chat.state().messages).toEqual([]);
    expect(read().split('\n').slice(2)).toEqual([
      '10:00:00  Person Secretname: Placeholder secret mine',
      '10:00:00  Operator: Placeholder secret operator',
      '10:00:00  Person Secretname deleted their message of 10:00:00 (“Placeholder secret mine”)',
      '10:00:00  The operator cleared the chat (1 message)',
      '',
    ]);
    expect(said.length).toBeGreaterThan(0);
    for (const line of said) {
      expect(line).not.toMatch(/secret/iu);
      expect(line).not.toContain('Person');
    }
  });
});
