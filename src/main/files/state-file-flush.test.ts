import type * as Fs from 'node:fs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../shared/engine/state';
import { NodeStore } from '../node-mode/node-state';
import { writePrivateBeside, writePrivateState } from './state-file';

/*
 * A secret's file is written beside it, then moved into place (X08, SEC-3). The move can reach the disk before the
 * words do, so a power cut between the two could leave the file in place short or empty. A short identity.json means
 * pairing every node again, and a short key-store file loses every other profile's key. So the write is flushed to
 * the disk (`flush`: synced before it is closed) before the move: a power cut then leaves the old file or the whole
 * new one. Node's own writes are used, and the options each was given are seen.
 *
 * Not a node's last picture (node-show.json): it holds no secret, and a node keeps it up to once a second during a
 * show, on Main's thread, where a sync waits for the whole disk (on a Mac it empties the drive's own cache). A short
 * one after a power cut is read as none, and the node waits for Main's picture, as it does on a first start.
 */
const seen = vi.hoisted(() => ({ writes: [] as { file: unknown; options: unknown }[] }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    writeFileSync: (...args: Parameters<typeof Fs.writeFileSync>) => {
      seen.writes.push({ file: args[0], options: args[2] });
      real.writeFileSync(...args);
    },
  };
});
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    writeFile: async (...args: Parameters<typeof FsPromises.writeFile>) => {
      seen.writes.push({ file: args[0], options: args[2] });
      await real.writeFile(...args);
    },
  };
});

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-flush-'));
  seen.writes.length = 0;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Words, made when the test runs: nothing here is a real secret, or looks like one. */
const words = (...parts: string[]) => parts.join('-');

describe('a private state file is on the disk before it is moved into place (X08: a power cut between the two)', () => {
  it('writePrivateState flushes what it writes beside, owner-only and new, then moves it', () => {
    const file = join(dir, 'identity.json');
    const text = words('placeholder', 'state', 'words');
    writePrivateState(file, text);
    expect(seen.writes).toEqual([
      { file: `${file}.writing`, options: { mode: 0o600, flag: 'wx', flush: true } },
    ]);
    expect(readFileSync(file, 'utf8')).toBe(text);
  });

  it('so does writePrivateBeside, off Main’s thread (the day’s chat, as it goes)', async () => {
    const beside = join(dir, 'today.json.writing');
    const text = words('placeholder', 'chat', 'words');
    await writePrivateBeside(beside, text);
    expect(seen.writes).toEqual([{ file: beside, options: { mode: 0o600, flag: 'wx', flush: true } }]);
    expect(readFileSync(beside, 'utf8')).toBe(text);
  });

  it('but not a node’s last picture: no secret, kept up to once a second during a show, on Main’s thread', () => {
    const store = new NodeStore(dir);
    const state = initialEngineState();
    store.writeShow({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 4, sentAt: 1, state }, 0);
    expect(seen.writes).toEqual([
      { file: `${store.showFile}.writing`, options: { mode: 0o600, flag: 'wx', flush: false } },
    ]);
    expect(new NodeStore(dir).readShow()?.snapshot.rev).toBe(4);
  });

  it('a save names only what differs from the usual, each alone: no flush, or its own name beside it (F11)', () => {
    // Before (privfiles27 F11, D1 modes-deltas NIT-4), leaving the flush out meant naming the usual `.writing` too.
    const saved = (save: () => void) => {
      try {
        save();
        return 'saved';
      } catch (error) {
        return (error as NodeJS.ErrnoException).code ?? String(error);
      }
    };
    const picture = join(dir, 'node-show.json');
    const keys = join(dir, 'stream-keys.json');
    expect(saved(() => writePrivateState(picture, words('placeholder', 'picture'), { flush: false }))).toBe(
      'saved',
    );
    expect(
      saved(() => writePrivateState(keys, words('placeholder', 'keys'), { beside: `${keys}.tmp` })),
    ).toBe('saved');
    expect(seen.writes).toEqual([
      { file: `${picture}.writing`, options: { mode: 0o600, flag: 'wx', flush: false } },
      { file: `${keys}.tmp`, options: { mode: 0o600, flag: 'wx', flush: true } },
    ]);
    expect(readFileSync(picture, 'utf8')).toBe(words('placeholder', 'picture'));
    expect(readFileSync(keys, 'utf8')).toBe(words('placeholder', 'keys'));
  });
});
