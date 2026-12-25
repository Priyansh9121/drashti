import { randomUUID } from 'node:crypto';
import type { GroupLook, LookInfo } from '../../../shared/controls/looks';
import { lookDefinitionSchema, readGroupLook, storedGroupLook } from '../../../shared/controls/looks';
import type { ScreenRole } from '../../../shared/screens/screens';
import type { Db } from '../base/database';

/*
 * Looks, kept in the library (migration 20). Each row's definition holds,
 * per screen group, only what that group changes from the defaults
 * (shared/controls/looks.ts); reading fills in the rest, for every group there is.
 * Session 51: a group's defaults follow its role as it is now (a key and fill
 * pair leaves the picture-in-picture box out until a Look turns it on).
 * Session 55 (Part 12): Looks are gone from the window; the first one keeps
 * each group's languages (Screens sets them), and every Look and setting
 * stays as it was, unread (main/looks/look-service.ts).
 */

interface LookRow {
  id: string;
  name: string;
  definition: string;
}

interface GroupRow {
  id: string;
  role: ScreenRole;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/** The stored groups of a definition (anything unreadable is left out). */
function storedGroups(json: string): Record<string, unknown> {
  try {
    const parsed = lookDefinitionSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data.groups : {};
  } catch {
    return {};
  }
}

/** The stored groups without one. */
const without = (groups: Record<string, unknown>, groupId: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(groups).filter(([id]) => id !== groupId));

export class LookRepo {
  constructor(private readonly db: Db) {}

  private rows(): LookRow[] {
    return this.db
      .prepare('SELECT id, name, definition FROM looks ORDER BY position, rowid')
      .all() as LookRow[];
  }

  private groups(): GroupRow[] {
    return this.db.prepare('SELECT id, role FROM screen_groups ORDER BY position, rowid').all() as GroupRow[];
  }

  /** Every screen group with its role, in Screens' order. */
  groupRoles(): { id: string; role: ScreenRole }[] {
    return this.groups();
  }

  /** A group's role, for its defaults (one gone or not yet made reads as an audience group's). */
  private roleOf(groupId: string): ScreenRole {
    const row = this.db.prepare('SELECT role FROM screen_groups WHERE id = ?').get(groupId) as
      { role: ScreenRole } | undefined;
    return row?.role ?? 'audience';
  }

  private info(row: LookRow, groups: readonly GroupRow[]): LookInfo {
    const stored = storedGroups(row.definition);
    const settings: Record<string, GroupLook> = {};
    for (const g of groups) settings[g.id] = readGroupLook(stored[g.id], g.role);
    return { id: row.id, name: row.name, groups: settings };
  }

  /** Every Look in order, each with every group's settings. */
  list(): LookInfo[] {
    const groups = this.groups();
    return this.rows().map((r) => this.info(r, groups));
  }

  get(id: string): LookInfo | null {
    const row = this.db.prepare('SELECT id, name, definition FROM looks WHERE id = ?').get(id) as
      LookRow | undefined;
    return row ? this.info(row, this.groups()) : null;
  }

  /** The Look Drashti starts with: the first. One is made if there is none (a library always has one). */
  firstId(): string {
    const row = this.db.prepare('SELECT id FROM looks ORDER BY position, rowid LIMIT 1').get() as
      { id: string } | undefined;
    return row?.id ?? this.create('Standard');
  }

  /** A new Look at the end of the list, with the settings of `copyOf` (or the defaults). */
  create(name: string, copyOf: string | null = null): string {
    const id = randomUUID();
    const from = copyOf
      ? (this.db.prepare('SELECT definition FROM looks WHERE id = ?').get(copyOf) as
          { definition: string } | undefined)
      : undefined;
    this.db
      .prepare(
        `INSERT INTO looks (id, name, definition, source_kind, position)
         VALUES (?, ?, ?, 'drashti', (SELECT COALESCE(MAX(position), -1) + 1 FROM looks))`,
      )
      .run(id, name, from?.definition ?? '{"groups":{}}');
    return id;
  }

  rename(id: string, name: string): boolean {
    return (
      this.db.prepare(`UPDATE looks SET name = ?, updated_at = ${NOW} WHERE id = ?`).run(name, id).changes > 0
    );
  }

  remove(id: string): boolean {
    return this.db.prepare('DELETE FROM looks WHERE id = ?').run(id).changes > 0;
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM looks').get() as { n: number }).n;
  }

  /** Put a Look at this place in the list (0 is first: the one Drashti starts with). */
  move(id: string, to: number): boolean {
    const ids = this.rows().map((r) => r.id);
    const from = ids.indexOf(id);
    if (from < 0) return false;
    ids.splice(from, 1);
    ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
    const set = this.db.prepare(`UPDATE looks SET position = ? WHERE id = ?`);
    this.db.transaction(() => {
      ids.forEach((lookId, i) => set.run(i, lookId));
    })();
    return true;
  }

  /** Change one group's settings in a Look (only what `patch` gives). */
  setGroup(lookId: string, groupId: string, patch: Partial<GroupLook>): boolean {
    return this.db.transaction(() => {
      const row = this.db.prepare('SELECT definition FROM looks WHERE id = ?').get(lookId) as
        { definition: string } | undefined;
      if (!row) return false;
      const stored = storedGroups(row.definition);
      const role = this.roleOf(groupId);
      const next = storedGroupLook({ ...readGroupLook(stored[groupId], role), ...patch }, role);
      // A group at the defaults is left out.
      const groups = {
        ...without(stored, groupId),
        ...(Object.keys(next).length > 0 ? { [groupId]: next } : {}),
      };
      this.db
        .prepare(`UPDATE looks SET definition = ?, updated_at = ${NOW} WHERE id = ?`)
        .run(JSON.stringify({ groups }), lookId);
      return true;
    })();
  }

  /** The same change to a group in every Look (a group the setup wizard makes starts the same in each). */
  setGroupEverywhere(groupId: string, patch: Partial<GroupLook>): void {
    for (const r of this.rows()) this.setGroup(r.id, groupId, patch);
  }

  /**
   * The stage layout a Look gives its first stage group, in Screens' order, as Looks chose them before Session 55; null
   * for none (or no such Look). Read once, at the first start after the update (shared/controls/looks.ts, GroupLook).
   */
  stageLayoutIdOf(lookId: string): string | null {
    const look = this.get(lookId);
    const stage = this.groups().find((g) => g.role === 'stage');
    return (stage && look?.groups[stage.id]?.stageLayoutId) ?? null;
  }

  /** A stage layout was removed: no Look names it any more (kept tidy, though no Look chooses one since Session 55). */
  forgetStageLayout(layoutId: string): void {
    for (const look of this.list())
      for (const [groupId, g] of Object.entries(look.groups))
        if (g.stageLayoutId === layoutId) this.setGroup(look.id, groupId, { stageLayoutId: null });
  }

  /** A group was deleted: no Look keeps its settings. */
  forgetGroup(groupId: string): void {
    this.db.transaction(() => {
      for (const r of this.rows()) {
        const stored = storedGroups(r.definition);
        if (!(groupId in stored)) continue;
        this.db
          .prepare(`UPDATE looks SET definition = ?, updated_at = ${NOW} WHERE id = ?`)
          .run(JSON.stringify({ groups: without(stored, groupId) }), r.id);
      }
    })();
  }
}
