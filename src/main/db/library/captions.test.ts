import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CAPTION_SETTINGS } from '../../../shared/captions/captions';
import { CaptionSettingsRepo } from './captions';
import { openDatabase } from '../base/database';
import { LATEST_VERSION, MIGRATIONS, schemaVersion } from '../base/migrate';

/*
 * Live captions' settings in the library (Session 55, Part 10, migration 066): the language listened for, the
 * audience screens too or not, and the captions' size and place. Never a word heard: the library keeps none.
 */

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-captions-db-'));
});
afterEach(() => {
  // SQLite is closed by each test before the folder goes (Windows keeps open files).
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('captions settings in the library', () => {
  it('upgrade an alpha.14 library (57; 062–065 are Part 17b’s): the defaults, everything else as it was', () => {
    const file = join(dir, 'library.sqlite');
    const v57 = openDatabase(
      file,
      MIGRATIONS.filter((m) => m.version <= 57),
    );
    expect(schemaVersion(v57)).toBe(57);
    v57.close();
    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(MIGRATIONS.some((m) => m.version === 66 && m.name === 'live captions')).toBe(true);
    expect(new CaptionSettingsRepo(db).get()).toEqual(DEFAULT_CAPTION_SETTINGS);
    db.close();
  });

  it('upgrades an alpha.15 library so it can save Sanskrit and keep the other caption settings', () => {
    const file = join(dir, 'library.sqlite');
    const previous = openDatabase(
      file,
      MIGRATIONS.filter((migration) => migration.version <= 68),
    );
    const settings = { language: 'gu', audience: true, size: 'large', place: 'top' } as const;
    try {
      expect(schemaVersion(previous)).toBe(68);
      // Written as that version's Drashti wrote it (today's repo also writes alpha.24's "Captions in").
      previous
        .prepare(
          "UPDATE caption_settings SET language = 'gu', audience = 1, size = 'large', place = 'top' WHERE id = 1",
        )
        .run();
    } finally {
      previous.close();
    }

    const current = openDatabase(file);
    try {
      const repo = new CaptionSettingsRepo(current);
      // "Captions in" (alpha.24) reads as the speaker's own words until it is stored.
      expect(repo.get()).toEqual({ ...settings, captionLanguage: 'same' });
      const sanskrit = { ...settings, language: 'sa' } as const;
      repo.set(sanskrit);
      expect(repo.get()).toEqual({ ...sanskrit, captionLanguage: 'same' });
    } finally {
      current.close();
    }
  });

  it('keep what the admin chose, and refuse what is not a setting', () => {
    const db = openDatabase(join(dir, 'library.sqlite'));
    const repo = new CaptionSettingsRepo(db);
    repo.set({ language: 'gu', audience: true, size: 'large', place: 'top' });
    expect(repo.get()).toEqual({
      language: 'gu',
      audience: true,
      size: 'large',
      place: 'top',
      captionLanguage: 'same',
    });
    expect(() => db.prepare("UPDATE caption_settings SET language = 'fr'").run()).toThrow(/CHECK/);
    expect(() => db.prepare("UPDATE caption_settings SET size = 'huge'").run()).toThrow(/CHECK/);
    expect(() => db.prepare('INSERT INTO caption_settings (id) VALUES (2)').run()).toThrow(/CHECK/);
    expect(repo.get().language).toBe('gu');
    db.close();
  });

  it('keep "Captions in" (alpha.24, migration 093): an alpha.23 library reads the speaker’s own words, a choice is kept', () => {
    const file = join(dir, 'library.sqlite');
    const v92 = openDatabase(
      file,
      MIGRATIONS.filter((m) => m.version <= 92),
    );
    v92
      .prepare(
        "UPDATE caption_settings SET language = 'gu', audience = 1, size = 'medium', place = 'bottom' WHERE id = 1",
      )
      .run();
    v92.close();
    const db = openDatabase(file);
    try {
      expect(MIGRATIONS.some((m) => m.version === 93 && m.name === 'captions in another language')).toBe(
        true,
      );
      const repo = new CaptionSettingsRepo(db);
      expect(repo.get()).toMatchObject({ language: 'gu', audience: true, captionLanguage: 'same' });
      repo.set({ ...repo.get(), captionLanguage: 'hi' });
      expect(repo.get().captionLanguage).toBe('hi');
      expect(db.prepare('SELECT caption_language FROM caption_settings WHERE id = 1').pluck().get()).toBe(
        'hi',
      );
      expect(() => db.prepare("UPDATE caption_settings SET caption_language = 'sa'").run()).toThrow(/CHECK/);
      // A value from before alpha.24 (none given) is kept as the speaker's own words.
      repo.set({ language: 'hi', audience: false, size: 'small', place: 'top' });
      expect(repo.get().captionLanguage).toBe('same');
    } finally {
      db.close();
    }
  });
});
