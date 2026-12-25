import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../db/base/database';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { DeviceRepo } from '../../db/show/devices';
import { NodeRepo } from '../../db/show/nodes';
import { SettingsRepo } from '../../db/base/settings';
import { applyPendingRestore, backupLibrary, LIBRARY_FILE, requestRestore } from './backup';
import { keepAccessAfterRestore } from './restore-access';

/*
 * A restore keeps who may connect (Sessions 31–36, SEC-6): the Remote and Stage phones paired today and the
 * nodes' tokens are copied from the library kept aside before the swap. A phone or a node removed since the
 * backup stays refused, and nobody pairs again. A node's row is never deleted: its screens go with it. An
 * Announcements phone or the poster link (announcements were taken out after alpha.25, migration 95) never comes
 * back, should the library kept aside still have one. Made-up token hashes and placeholder names only.
 */

const hash = (c: string) => c.repeat(64);

/** A paired phone; 'announcements' and 'poster' as alpha.25 kept them (migration 18's kinds). */
function phone(
  db: Db,
  id: string,
  token: string,
  kind: 'remote' | 'stage' | 'announcements' | 'poster' = 'remote',
): void {
  db.prepare('INSERT INTO network_devices (id, name, kind, token_hash, poster) VALUES (?, ?, ?, ?, ?)').run(
    id,
    `Placeholder ${id}`,
    kind === 'poster' ? 'announcements' : kind,
    hash(token),
    kind === 'poster' ? 1 : 0,
  );
}

function node(db: Db, id: string, token: string): void {
  db.prepare(
    "INSERT INTO nodes (id, name, token_hash, paired_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
  ).run(id, `Placeholder ${id}`, hash(token));
}

function screenOn(db: Db, nodeId: string): void {
  db.prepare("INSERT OR IGNORE INTO screen_groups (id, name) VALUES ('group', 'Placeholder group')").run();
  db.prepare(
    "INSERT INTO screens (id, group_id, node_id, name) VALUES (?, 'group', ?, 'Placeholder screen')",
  ).run(`screen-${nodeId}`, nodeId);
}

/** The ports a library keeps: Drashti's own, the phones' secure one and the nodes'. */
const PORTS = ['network.port', 'network.securePort', 'nodes.port'] as const;
type Ports = Partial<Record<(typeof PORTS)[number], number>>;
const portsOf = (db: Db) =>
  Object.fromEntries(PORTS.map((key) => [key, new SettingsRepo(db).get(key)] as const));
const setPorts = (db: Db, ports: Ports) => {
  for (const [key, port] of Object.entries(ports)) new SettingsRepo(db).set(key, port);
};

const tokens = (rows: { id: string; tokenHash: string }[]) =>
  Object.fromEntries(rows.map((r) => [r.id, r.tokenHash[0]]));

/**
 * A backup with phones A and B and nodes X and Y (a screen on Y); then B and Y removed, C (a Stage tablet) and Z
 * paired, and, as an alpha.25 library kept aside before the swap could still have them, an Announcements phone and
 * the poster. Each library with the ports given; `onNew`: over a new computer's library, with nobody paired.
 */
async function restoredOverToday(backupPorts: Ports = {}, todayPorts: Ports = {}, onNew = false) {
  const before = mkdtempSync(join(tmpdir(), 'drashti-access-backup-'));
  const atBackup = openDatabase(join(before, LIBRARY_FILE));
  phone(atBackup, 'phone-a', 'a');
  phone(atBackup, 'phone-b', 'b');
  node(atBackup, 'node-x', '1');
  node(atBackup, 'node-y', '2');
  screenOn(atBackup, 'node-y');
  setPorts(atBackup, backupPorts);
  const saved = await backupLibrary(atBackup, mkdtempSync(join(tmpdir(), 'drashti-access-backups-')), {
    mediaDir: null,
    app: '1.0.0',
    schema: LATEST_VERSION,
    now: new Date(),
  });
  atBackup.close();

  const dir = mkdtempSync(join(tmpdir(), 'drashti-access-today-'));
  const today = openDatabase(join(dir, LIBRARY_FILE));
  setPorts(today, todayPorts);
  if (!onNew) {
    phone(today, 'phone-a', 'a');
    phone(today, 'phone-c', 'c', 'stage');
    phone(today, 'sender', 's', 'announcements');
    phone(today, 'poster', 'p', 'poster');
    node(today, 'node-x', '1');
    node(today, 'node-z', '3');
  }
  today.close();

  requestRestore(dir, saved.folder);
  const outcome = applyPendingRestore(dir, {
    schema: LATEST_VERSION,
    app: '1.0.0',
    now: new Date(2026, 9, 17, 9),
  });
  if (!outcome.restored) throw new Error('not restored');
  return { dir, kept: join(dir, 'Backups', outcome.keptIn, LIBRARY_FILE) };
}

describe('a restore keeps who may connect (SEC-6)', () => {
  it("keeps today's Remote and Stage phones and nodes; a phone or node removed since the backup stays refused; an Announcements phone or the poster link never comes back", async () => {
    const { dir, kept } = await restoredOverToday();
    const db = openDatabase(join(dir, LIBRARY_FILE));
    // As restored, the backup's phones and nodes are back: B and Y among them, removed since.
    expect(tokens(new DeviceRepo(db).list())).toEqual({ 'phone-a': 'a', 'phone-b': 'b' });
    expect(tokens(new NodeRepo(db).list())).toEqual({ 'node-x': '1', 'node-y': '2' });
    expect(keepAccessAfterRestore(db, kept)).toEqual({ ok: true, phones: 2, nodes: 2, refused: 2 });
    // Phone B, removed after the backup, is not back; C, paired since, needs no pairing again.
    expect(tokens(new DeviceRepo(db).list())).toEqual({ 'phone-a': 'a', 'phone-c': 'c' });
    // Not even as a row Drashti would not read: their tokens are in the restored library nowhere.
    expect(db.prepare('SELECT id FROM network_devices ORDER BY id').all()).toEqual([
      { id: 'phone-a' },
      { id: 'phone-c' },
    ]);
    // Node Y, removed since, cannot connect; Z, paired since, can; X keeps its token.
    expect(tokens(new NodeRepo(db).list())).toEqual({ 'node-x': '1', 'node-z': '3' });
    // Y's row is kept, without a token, and its screen with it.
    expect(db.prepare("SELECT token_hash FROM nodes WHERE id = 'node-y'").get()).toEqual({
      token_hash: null,
    });
    expect(db.prepare("SELECT count(*) AS n FROM screens WHERE node_id = 'node-y'").get()).toEqual({ n: 1 });
    db.close();
  });

  it.each<{ name: string; backup: Ports; today: Ports }>([
    {
      name: 'a backup from before the first node was paired: today’s, or nodes and phones would have each other’s',
      backup: { 'network.securePort': 8741 },
      today: { 'network.securePort': 8741, 'nodes.port': 8742 },
    },
    {
      name: 'a backup with ports today’s library does not keep: they are not brought back',
      backup: { 'network.port': 9000, 'network.securePort': 9001, 'nodes.port': 8742 },
      today: {},
    },
    {
      name: 'today’s own backup: as they are',
      backup: { 'network.port': 9000, 'network.securePort': 9001, 'nodes.port': 8742 },
      today: { 'network.port': 9000, 'network.securePort': 9001, 'nodes.port': 8742 },
    },
  ])('the ports phones and nodes were paired at, after $name', async ({ backup, today }) => {
    const { dir, kept } = await restoredOverToday(backup, today);
    const db = openDatabase(join(dir, LIBRARY_FILE));
    expect(keepAccessAfterRestore(db, kept)).toMatchObject({ ok: true, phones: 2, nodes: 2 });
    expect(portsOf(db)).toEqual(today);
    db.close();
  });

  it('a backup from another computer on a new one, with nobody paired there: the ports come with the library', async () => {
    const ports = { 'network.port': 9000, 'network.securePort': 9001, 'nodes.port': 8742 };
    const { dir, kept } = await restoredOverToday(ports, {}, true);
    const db = openDatabase(join(dir, LIBRARY_FILE));
    expect(keepAccessAfterRestore(db, kept)).toEqual({ ok: true, phones: 0, nodes: 0, refused: 4 });
    expect(portsOf(db)).toEqual(ports);
    db.close();
  });

  it('refuses every phone and node when the library from before cannot be read, and says so', async () => {
    const { dir } = await restoredOverToday();
    const db = openDatabase(join(dir, LIBRARY_FILE));
    // The backup's two phones and two nodes.
    expect(keepAccessAfterRestore(db, join(dir, 'Backups', 'not there', LIBRARY_FILE))).toEqual({
      ok: false,
      refused: 4,
    });
    expect(new DeviceRepo(db).list()).toEqual([]);
    expect(new NodeRepo(db).list()).toEqual([]);
    // The rows stay, their screens with them.
    expect(db.prepare('SELECT count(*) AS n FROM nodes').get()).toEqual({ n: 2 });
    expect(db.prepare("SELECT count(*) AS n FROM screens WHERE node_id = 'node-y'").get()).toEqual({ n: 1 });
    db.close();
  });
});
