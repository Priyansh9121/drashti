import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import type { FolderPlaylistResult, PlaylistResult } from '../../shared/playlists/playlists';
import { type Db, openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { startupReads } from '../ipc/startup-reads';
import { type PlaylistChanges, registerPlaylistIpc } from './playlist-ipc';
import { namedForItsDay, simplePlaylistName } from './simple-playlist';

/*
 * alpha.33 (the owner, 30 Dec 2026: "why is there a playlist which i deleted last time before closing"): what the library
 * holds as it opens again is what was left there, whoever made, deleted or put back playlists; and what an older Drashti
 * made at a look at Simple Mode, and nobody used, goes. A library in a file, placeholder names only.
 */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));

let dir: string;
let db: Db;
let repo: PlaylistRepo;
let phone: PlaylistChanges;
let lines: string[];

function open(): void {
  db = openDatabase(join(dir, 'library.db'));
  repo = new PlaylistRepo(db);
  repo.removeUnused(namedForItsDay);
  handlers.clear();
  phone = registerPlaylistIpc({
    repo,
    changed: () => undefined,
    log: (line) => lines.push(line),
    fromOperator: () => true,
    opened: () => undefined,
    firstSlide: () => null,
    reads: startupReads(undefined, () => undefined),
  });
}
const ask = <R = PlaylistResult>(channel: string, ...args: unknown[]): R =>
  handlers.get(channel)?.({}, ...args) as R;
const idsOf = (r: PlaylistResult): string[] => (r.ok ? r.ids : []);
const header = (n: number) => [{ kind: 'header', label: `Placeholder ${String(n)}` }];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-deleted-stays-'));
  lines = [];
  open();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('playlists as they were left', () => {
  it('2,000 makes, deletes and Undos at random, the window’s and a phone’s, the library opened again after every ten: always exactly what was left', () => {
    // A small generator of its own, so a failure is the same each time.
    let seed = 33;
    const pick = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * n);
    };
    interface Kept {
      parent: string | null;
      folder: boolean;
      rows: number;
    }
    const there = new Map<string, Kept>();
    /** Each deletion not undone, with what went and as it was. */
    const undo: Map<string, Kept>[] = [];
    const any = () => [...there.keys()][pick(there.size)];
    for (let n = 0; n < 2000; n++) {
      const what = pick(10);
      const one = any();
      const kept = one === undefined ? undefined : there.get(one);
      if (what < 3) {
        const folder = pick(3) === 0;
        const parent = kept?.folder === true && one !== undefined ? one : null;
        const args = [`Placeholder ${String(n)}`, parent, folder] as const;
        const [id = ''] = idsOf(pick(2) ? ask(IPC.playlists.create, ...args) : phone.create(...args));
        there.set(id, { parent, folder, rows: 0 });
      } else if (what === 3) {
        const made = ask<FolderPlaylistResult>(IPC.playlists.startWith, header(n));
        if (made.ok) there.set(made.playlistId, { parent: null, folder: false, rows: 1 });
      } else if (what === 4 && one !== undefined && kept && !kept.folder) {
        const [id = ''] = idsOf(ask(IPC.playlists.duplicate, one));
        there.set(id, { ...kept });
      } else if (what === 5 && one !== undefined && kept && !kept.folder) {
        ask(IPC.playlists.addItems, one, null, header(n));
        kept.rows++;
      } else if (what < 9 && one !== undefined) {
        const gone = new Map<string, Kept>();
        const take = (id: string) => {
          const k = there.get(id);
          if (!k) return;
          gone.set(id, k);
          there.delete(id);
          for (const [child, c] of [...there]) if (c.parent === id) take(child);
        };
        take(one);
        const removed = idsOf(pick(2) ? ask(IPC.playlists.remove, [one]) : phone.remove([one]));
        expect(new Set(removed)).toEqual(new Set(gone.keys()));
        undo.push(gone);
      } else if (what === 9) {
        // The last deletion undone, as Undo does it; those before it stay deleted.
        const back = undo.pop();
        if (!back) continue;
        const ids = [...back.keys()];
        expect(idsOf(pick(2) ? ask(IPC.playlists.restore, ids) : phone.restore(ids))).toHaveLength(
          ids.length,
        );
        for (const [id, k] of back) there.set(id, k);
      }
      if (n % 10 === 9) {
        db.close();
        open();
      }
      const now = repo.tree().map((t) => [t.id, t.parentId, t.itemCount] as const);
      expect(new Set(now.map((t) => t.join()))).toEqual(
        new Set([...there].map(([id, k]) => [id, k.parent, k.rows].join())),
      );
    }
  });

  it('the first thing added in Simple Mode makes one playlist with it in, never named as one deleted', () => {
    const day = simplePlaylistName(new Date());
    const made = ask<FolderPlaylistResult>(IPC.playlists.startWith, header(1));
    expect(made).toMatchObject({ ok: true });
    expect(repo.tree()).toMatchObject([{ name: day, itemCount: 1 }]);
    if (made.ok) ask(IPC.playlists.remove, [made.playlistId]);
    ask(IPC.playlists.startWith, header(2));
    expect(repo.tree()).toMatchObject([{ name: `${day} (2)`, itemCount: 1 }]);
  });

  it('nothing is made for what is no longer there, for nothing, or for another window', () => {
    for (const items of [[], 'bad', [{ kind: 'media', mediaId: 'gone' }]])
      expect(ask(IPC.playlists.startWith, items)).toMatchObject({ ok: false });
    expect(repo.tree()).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM playlists').get()).toEqual({ n: 0 });
  });

  it('the log says which was made, deleted and put back, and by whom, never a name', () => {
    const [id = ''] = idsOf(ask(IPC.playlists.create, 'Placeholder secret', null, false));
    ask(IPC.playlists.remove, [id]);
    ask(IPC.playlists.restore, [id]);
    phone.remove([id]);
    const short = id.slice(0, 8);
    expect(lines).toEqual([
      `Playlists: made by the operator (a new playlist): ${short}`,
      `Playlists: deleted by the operator: ${short}`,
      `Playlists: put back by the operator (Undo): ${short}`,
      `Playlists: deleted from a phone: ${short}`,
    ]);
  });
});

describe('the empty playlists an older Drashti made at each look at Simple Mode', () => {
  const day = simplePlaylistName(new Date());

  it('go as Drashti starts, when nobody used them', () => {
    repo.createAtTop(day);
    repo.createAtTop(`${day} (2)`);
    db.close();
    open();
    expect(repo.tree()).toEqual([]);
  });

  it('stay when somebody did: a row in it now or once, renamed, or made by a person under that very name; and so does any other', () => {
    const used = repo.createAtTop(day);
    repo.addItems(used, null, [{ kind: 'header', label: 'Placeholder' }]);
    const once = repo.createAtTop(`${day} (2)`);
    repo.removeItems(repo.addItems(once, null, [{ kind: 'header', label: 'Placeholder' }]));
    const renamed = repo.createAtTop('Placeholder');
    db.prepare("UPDATE playlists SET created_at = '2026-10-30T09:00:00.000Z' WHERE id = ?").run(renamed);
    repo.rename(renamed, 'Sabha, 30 Oct 2026');
    const own = repo.create(`${day} (3)`, null, false);
    const other = repo.createAtTop('Placeholder evening');
    const smart = repo.createSmart(`${day} (4)`, '/placeholder');
    db.close();
    open();
    expect(new Set(repo.tree().map((n) => n.id))).toEqual(new Set([used, once, renamed, own, other, smart]));
  });
});
