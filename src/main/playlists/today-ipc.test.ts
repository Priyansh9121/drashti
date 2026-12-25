import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import type { ContinueAt, TodayFacts } from '../../shared/calendar/today';
import { type Db, openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { startupReads } from '../ipc/startup-reads';
import { registerPlaylistIpc } from './playlist-ipc';

/*
 * Today's one read-only call (alpha.28 UI pass, P8; the owner's yes): where the operator left off (the saved
 * Continue) and the playlists last made, changed or opened. The operator window's alone; it changes nothing.
 * Placeholder names.
 */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));

let db: Db;
let repo: PlaylistRepo;
let operator = true;
let changes = 0;
let opens = 0;
const SAVED: ContinueAt = {
  playlistId: 'sabha',
  itemId: null,
  slideIndex: null,
  at: '2026-12-12T08:00:00.000Z',
};

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new PlaylistRepo(db);
  handlers.clear();
  operator = true;
  changes = 0;
  opens = 0;
  registerPlaylistIpc({
    repo,
    changed: () => {
      changes += 1;
    },
    fromOperator: () => operator,
    opened: () => {
      opens += 1;
    },
    firstSlide: () => null,
    continueAt: () => SAVED,
    reads: startupReads(undefined, () => undefined),
  });
});
afterEach(() => db.close());

describe('Today’s read (playlists:today)', () => {
  it('is a channel of its own', () => {
    expect(IPC.playlists.today).toBe('playlists:today');
  });

  it('gives the saved Continue and the recent playlists, and changes nothing', () => {
    const a = repo.create('Placeholder Saturday sabha', null, false) ?? '';
    const answer = handlers.get(IPC.playlists.today)?.({}) as TodayFacts;
    expect(answer.continueAt).toEqual(SAVED);
    expect(answer.recent.map((r) => r.id)).toEqual([a]);
    expect(changes).toBe(0);
    expect(opens).toBe(0);
  });

  it('gives nothing to any page but the operator window', () => {
    repo.create('Placeholder Saturday sabha', null, false);
    operator = false;
    expect(handlers.get(IPC.playlists.today)?.({})).toEqual({ continueAt: null, recent: [] });
  });
});
