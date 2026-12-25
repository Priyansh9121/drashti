import { existsSync } from 'node:fs';
import type { Db } from '../../db/base/database';

/*
 * After a restore, who may connect is today's, not the backup's (Sessions 31–36, SEC-6). A backup brings
 * back the phones and the nodes paired when it was made: a phone removed since would be let in again, and
 * one paired since refused. So the restored library takes them from the library kept aside before the swap
 * (Backups/Before restore …): today's Remote and Stage phones exactly (an Announcements phone or the poster
 * link of a library from before announcements were taken out, migration 95, never comes back), and each node's
 * token as today. A node unpaired since keeps its row without a token (refused), as its screens go with
 * its row, and a node paired since is put back. If the library from before cannot be read, every phone and
 * node is refused instead, and they pair again.
 */

/** The phones kept across a restore: Remote and Stage devices (announcements were taken out, migration 95). */
const PHONES = "kind IN ('remote', 'stage') AND poster = 0";

/** The ports phones and nodes were paired at (network-service.ts, node-service.ts). */
const PORTS = "'setting.network.port', 'setting.network.securePort', 'setting.nodes.port'";

export type KeptAccess =
  { ok: true; phones: number; nodes: number; refused: number } | { ok: false; refused: number };

/** Every phone and node refused: who was paired could not be read. */
function refuseAll(db: Db): KeptAccess {
  return db.transaction((): KeptAccess => {
    const phones = db.prepare('DELETE FROM network_devices').run().changes;
    const nodes = db.prepare('UPDATE nodes SET token_hash = NULL WHERE token_hash IS NOT NULL').run().changes;
    return { ok: false, refused: phones + nodes };
  })();
}

/** Copy who may connect from `keptLibrary` (today's library, kept aside) into the restored library. */
export function keepAccessAfterRestore(db: Db, keptLibrary: string): KeptAccess {
  if (!existsSync(keptLibrary)) return refuseAll(db);
  try {
    db.prepare('ATTACH DATABASE ? AS kept').run(keptLibrary);
  } catch {
    return refuseAll(db);
  }
  try {
    return db.transaction((): KeptAccess => {
      // The phones: today's Remote and Stage devices exactly, each with its id.
      const gone = db
        .prepare(
          `DELETE FROM main.network_devices WHERE id NOT IN (SELECT id FROM kept.network_devices WHERE ${PHONES})
           OR NOT (${PHONES})`,
        )
        .run().changes;
      db.prepare(
        `INSERT INTO main.network_devices (id, name, kind, token_hash, poster, paired_at, last_seen_at)
         SELECT id, name, kind, token_hash, poster, paired_at, last_seen_at FROM kept.network_devices WHERE ${PHONES}
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, token_hash = excluded.token_hash,
           poster = excluded.poster, paired_at = excluded.paired_at, last_seen_at = excluded.last_seen_at`,
      ).run();
      const phones = (db.prepare('SELECT count(*) AS n FROM main.network_devices').get() as { n: number }).n;
      // The nodes: every token as today. Unpaired since the backup: refused, its row kept. Cleared first, so
      // no two rows ever hold one token.
      const unpaired = (
        db
          .prepare(
            `SELECT count(*) AS n FROM main.nodes WHERE token_hash IS NOT NULL
             AND id NOT IN (SELECT id FROM kept.nodes WHERE token_hash IS NOT NULL)`,
          )
          .get() as { n: number }
      ).n;
      db.prepare('UPDATE main.nodes SET token_hash = NULL').run();
      db.prepare(
        `UPDATE main.nodes SET token_hash = k.token_hash, paired_at = k.paired_at
         FROM kept.nodes AS k WHERE k.id = main.nodes.id AND k.token_hash IS NOT NULL`,
      ).run();
      // Paired since the backup: put back (without screens, which the backup's library does not have).
      db.prepare(
        `INSERT INTO main.nodes (id, name, host, port, last_seen_at, token_hash, paired_at, version, everything, displays)
         SELECT id, name, host, port, last_seen_at, token_hash, paired_at, version, everything, displays
         FROM kept.nodes WHERE token_hash IS NOT NULL AND id NOT IN (SELECT id FROM main.nodes)`,
      ).run();
      const nodes = (
        db.prepare('SELECT count(*) AS n FROM main.nodes WHERE token_hash IS NOT NULL').get() as { n: number }
      ).n;
      // And where they find this computer: today's ports too. With nobody paired (a new computer) the backup's stay.
      if (phones + nodes > 0) {
        db.prepare(`DELETE FROM main.app_meta WHERE key IN (${PORTS})`).run();
        db.prepare(
          `INSERT INTO main.app_meta (key, value) SELECT key, value FROM kept.app_meta WHERE key IN (${PORTS})`,
        ).run();
      }
      // Refused: the backup's phones and nodes that today's library had removed.
      return { ok: true, phones, nodes, refused: gone + unpaired };
    })();
  } catch {
    return refuseAll(db);
  } finally {
    db.prepare('DETACH DATABASE kept').run();
  }
}
