import Database from 'better-sqlite3';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { midiSettingsNow } from '../../shared/controls/midi';
import { readQuickBar } from '../../shared/controls/quick-bar';
import { readSimpleFeatures } from '../../shared/controls/simple-features';
import { LATEST_VERSION, openDatabase } from '../db/base/database';
import { DeviceRepo } from '../db/show/devices';
import { LookRepo } from '../db/show/looks';
import { MIGRATIONS, schemaVersion } from '../db/base/migrate';
import { NodeRepo } from '../db/show/nodes';
import { PlaylistRepo } from '../db/playlists/playlists';
import { PresentationRepo } from '../db/library/presentations';
import { seedLibrary } from '../db/base/seed';
import { SettingsRepo } from '../db/base/settings';
import { UPGRADE_RECORD_KEY } from '../db/base/upgrade-record';
import { hashToken } from '../network/server/tokens';
import { ALPHA25, ALPHA25_SCHEMA, ALPHA25_TOKENS, writeAlpha25Library } from './testing/alpha25';
import { changedSince, librarySnapshot, rowsOf } from './testing/snapshot';

/*
 * The update from 1.0.0-alpha.25 (published 2 Dec 2026, which real users update from by themselves): the library it
 * left (schema 94) opens in this build and is upgraded, and nothing in it is lost or changed but what was taken out
 * after alpha.25 (announcements from phones: their queue, their phones and the poster link, migration 95). Its saved
 * shows, screens, Looks, settings, paired phones and node stay as they were and read as before.
 */

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-a25-upgrade-'));
});
afterEach(() => {
  // Every connection is closed by its test first (Windows keeps open files).
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The library as alpha.25 left it, with a snapshot of every table taken before this build opens it. */
function alpha25Library() {
  const file = join(dir, 'drashti.sqlite');
  const lib = writeAlpha25Library(file);
  const raw = new Database(file, { readonly: true });
  const before = librarySnapshot(raw);
  const version = schemaVersion(raw);
  raw.close();
  return { file, lib, before, version };
}

describe('a library alpha.25 left, opened by this build', () => {
  it('is upgraded with nothing lost but announcements from phones, and stays sound', () => {
    const { file, lib, before, version } = alpha25Library();
    expect(version).toBe(ALPHA25_SCHEMA);
    // Not an empty fixture: the parts a sabha relies on are all there before the upgrade.
    for (const table of [
      'presentations',
      'slides',
      'playlists',
      'playlist_items',
      'media',
      'screen_groups',
      'screens',
      'looks',
      'nodes',
      'network_devices',
      'announcements',
      'app_meta',
      'themes',
    ])
      expect(before.get(table)?.rows.length ?? 0, table).toBeGreaterThan(0);

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(db.pragma('foreign_key_check')).toEqual([]);

    // Only announcements' table went, and only the Announcements phone and the poster link left the devices.
    const devices = before.get('network_devices');
    if (!devices) throw new Error('no devices table');
    const { gone, changed } = changedSince(db, before);
    expect(gone).toEqual(['announcements']);
    // And the upgrade's own note: one row added to app_meta, none lost (OLDBAK, db/base/upgrade-record.ts).
    expect(Object.keys(changed).sort()).toEqual(['app_meta', 'network_devices']);
    expect(changed['app_meta']?.lost).toEqual([]);
    const noted = changed['app_meta']?.added.map((row) => (JSON.parse(row) as unknown[])[0]);
    expect(noted).toEqual([UPGRADE_RECORD_KEY]);
    expect(changed['network_devices']?.added).toEqual([]);
    expect(changed['network_devices']?.lost.map((row) => (JSON.parse(row) as unknown[])[0]).sort()).toEqual(
      [lib.devices.announcements, lib.devices.poster].sort(),
    );
    expect(rowsOf(db, 'network_devices', devices.columns)).toEqual(
      devices.rows.filter((row) => {
        const id = (JSON.parse(row) as unknown[])[0];
        return id === lib.devices.remote || id === lib.devices.stage;
      }),
    );

    // A start of this build seeds nothing again into a library alpha.25 seeded (as a packaged Drashti starts).
    expect(seedLibrary(db, { placeholders: false })).toEqual({
      placeholders: false,
      templates: false,
      themes: false,
    });
    expect(changedSince(db, before).changed).toEqual(changed);
    db.close();
  });

  it('keeps the library as alpha.25 left it beside the upgraded one, and alpha.25 refuses the upgraded one', () => {
    const { file, before } = alpha25Library();
    openDatabase(file).close();
    // Going back (docs/admin-guide.md, section 2): alpha.25 says the library was saved by a newer version...
    expect(() =>
      openDatabase(
        file,
        MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA),
      ),
    ).toThrow(/written by a newer Drashti/u);
    // ...and the copy made just before the upgrade is alpha.25's library whole, announcements and all.
    const kept = `${file}.v${String(ALPHA25_SCHEMA)}.bak`;
    expect(existsSync(kept)).toBe(true);
    const copy = new Database(kept, { readonly: true });
    expect(schemaVersion(copy)).toBe(ALPHA25_SCHEMA);
    expect(changedSince(copy, before)).toEqual({ gone: [], changed: {} });
    copy.close();
  });

  it('lets in the Remote and Stage phones and the node alpha.25 paired, by the same tokens, and no Announcements phone or poster link', () => {
    const { file, lib } = alpha25Library();
    const db = openDatabase(file);
    const phones = new DeviceRepo(db).list();
    // As the phone server looks a request's token up (network/server/server.ts): by its hash.
    const byToken = new Map(phones.map((d) => [d.tokenHash, d]));
    expect(byToken.get(hashToken(ALPHA25_TOKENS.remote))).toMatchObject({
      id: lib.devices.remote,
      kind: 'remote',
      name: 'Placeholder phone',
    });
    expect(byToken.get(hashToken(ALPHA25_TOKENS.stage))).toMatchObject({
      id: lib.devices.stage,
      kind: 'stage',
    });
    expect(byToken.get(hashToken(ALPHA25_TOKENS.announcements))).toBeUndefined();
    expect(byToken.get(hashToken(ALPHA25_TOKENS.poster))).toBeUndefined();
    expect(phones).toHaveLength(2);
    expect(new NodeRepo(db).get(lib.node)).toMatchObject({
      name: 'Placeholder node',
      tokenHash: hashToken(ALPHA25_TOKENS.node),
      version: ALPHA25,
    });
    db.close();
  });

  it('reads its saved shows, screens, Looks and settings as alpha.25 kept them', () => {
    const { file, lib } = alpha25Library();
    const db = openDatabase(file);
    const presentations = new PresentationRepo(db);
    for (const id of lib.presentations) expect(presentations.get(id)?.groups.length ?? 0).toBeGreaterThan(0);
    expect(new PlaylistRepo(db).itemsOf(lib.playlist).map((item) => item.kind)).toEqual([
      'header',
      'presentation',
      'media',
      'input',
    ]);
    // The Look keeps the ticker among the hall's layers, as it was kept (shared/controls/looks.ts): read and kept, never drawn.
    expect(new LookRepo(db).get(lib.look)?.groups[lib.hall]).toEqual(lib.hallLook);

    const settings = new SettingsRepo(db);
    // Each setting is still stored exactly as alpha.25 stored it...
    for (const [name, value] of Object.entries(lib.settings)) expect(settings.get(name), name).toEqual(value);
    // ...and read as this build reads it: Simple Mode's tools without the two taken out (their places freed), the
    // quick bar's pin, the MIDI pads (the Logo's pad working the Wallpaper, as since Session 55).
    expect(readSimpleFeatures(settings.get('simpleFeatures'))).toEqual(['timers']);
    expect(readQuickBar(settings.get('quickBar'))).toEqual(lib.settings['quickBar']);
    expect(midiSettingsNow(settings.get('midi')).mappings.map((m) => m.action.kind)).toEqual([
      'next',
      'wallpaper',
    ]);
    db.close();
  });
});
