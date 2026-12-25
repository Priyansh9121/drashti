import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckSlide } from '../../../shared/decks/deck';
import { deckFromJson } from '../../../shared/decks/deck-schema';
import { applySlideEdit, editDocOf } from '../../library/slides/slides';
import { openDatabase } from '../base/database';
import { LATEST_VERSION, MIGRATIONS, schemaVersion } from '../base/migrate';
import { PresentationRepo } from './presentations';

/*
 * A deck shown as it was (Session 54, C2; migration 49): a slide made from a deck carries its steps, its own
 * transition and its real media in `slides.deck`. An alpha.12 library (schema 47), and a backup of one, gains the
 * column empty; a deck's slide reads back whole, and keeps it through the slide editor's saving and the content
 * written back by Undo, words and themes.
 */

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-deck-slides-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const DECK: DeckSlide = {
  transition: { name: 'p:push', durationMs: 1000, soundId: 'chime' },
  deckAdvanceMs: 6250,
  steps: [
    { clipId: 'enter', clipMs: 1900, transitionMs: 1000, lastId: 'enter-last' },
    { clipId: 'click-1', clipMs: 2400, lastId: 'click-1-last', holdId: 'click-1-hold', holdMs: 2000 },
  ],
  media: [
    {
      kind: 'video',
      mediaId: 'clip',
      box: { x: 0.2, y: 0.2, w: 0.6, h: 0.5 },
      posterId: 'poster',
      clip: { startMs: 1000, endMs: 4000 },
      loop: true,
      volume: 0.8,
      start: { step: 0, offsetMs: 1060 },
    },
    {
      kind: 'audio',
      mediaId: 'tone',
      box: { x: 0.7, y: 0.3, w: 0.08, h: 0.14 },
      loop: false,
      volume: 1,
      start: { clicked: true },
      acrossSlides: 2,
      hideWhenStopped: true,
    },
  ],
};

const picture = (mediaId: string) => ({
  id: 'picture',
  kind: 'image' as const,
  frame: { x: 0, y: 0, width: 1920, height: 1080 },
  mediaId,
  fit: 'fit' as const,
});

describe('a deck’s slide in the library (Session 54, C2)', () => {
  it('upgrades an alpha.12 library and a backup of one: the column is there, empty, every slide as it was', () => {
    const file = join(dir, 'library.sqlite');
    const v47 = openDatabase(
      file,
      MIGRATIONS.filter((m) => m.version <= 47),
    );
    expect(schemaVersion(v47)).toBe(47);
    const repo47 = new PresentationRepo(v47);
    const id = repo47.insert({
      libraryId: repo47.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [{ name: '', slides: [{ elements: [picture('page-1')] }, { elements: [picture('page-2')] }] }],
    });
    const columns = (db: typeof v47) =>
      (db.prepare('PRAGMA table_info(slides)').all() as { name: string }[]).map((c) => c.name);
    expect(columns(v47)).not.toContain('deck');
    v47.close();
    // A backup is a copy of the library's file, opened (and upgraded) as the library when it is restored.
    const backup = join(dir, 'backup.sqlite');
    copyFileSync(file, backup);
    for (const path of [file, backup]) {
      const db = openDatabase(path);
      expect(schemaVersion(db)).toBe(LATEST_VERSION);
      expect(columns(db)).toContain('deck');
      expect(db.prepare('SELECT COUNT(*) AS n FROM slides WHERE deck IS NOT NULL').get()).toEqual({ n: 0 });
      const doc = new PresentationRepo(db).get(id);
      const slides = doc?.groups.flatMap((g) => g.slides) ?? [];
      expect(slides.map((s) => s.slide.elements.map((e) => (e.kind === 'image' ? e.mediaId : '')))).toEqual([
        ['page-1'],
        ['page-2'],
      ]);
      // A slide from no deck is the same data as before: no `deck` at all.
      expect(slides.every((s) => !('deck' in s.slide))).toBe(true);
      db.close();
    }
  });

  it('reads a deck’s slide back whole, and a slide from no deck without one', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    const id = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [
        {
          name: '',
          slides: [{ elements: [picture('click-1-last')], deck: DECK }, { elements: [picture('page')] }],
        },
      ],
    });
    const slides = repo.get(id)?.groups.flatMap((g) => g.slides) ?? [];
    expect(slides[0]?.slide.deck).toEqual(DECK);
    expect(slides[1]?.slide).not.toHaveProperty('deck');
  });

  it('reads back Drashti’s own transitions set on a deck’s slide and on a click, over or instead of the deck’s', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    const own: DeckSlide = {
      ...DECK,
      drashti: { transition: { kind: 'dissolve', durationMs: 600 }, mode: 'over' },
      stepTransitions: { 1: { transition: { kind: 'cut', durationMs: 0 }, mode: 'instead' } },
      // Made after the slide before (Session 54, C review); its video shown at step 1 only (in at 1, out at 2).
      after: 'last-before',
      media: DECK.media.map((m, i) => (i === 0 ? { ...m, enterStep: 1, exitStep: 2 } : m)),
    };
    const id = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [{ name: '', slides: [{ elements: [picture('click-1-last')], deck: own }] }],
    });
    expect(repo.get(id)?.groups[0]?.slides[0]?.slide.deck).toEqual(own);
  });

  it('a stored deck that does not read leaves the slide without one, its picture still there', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    const id = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [{ name: '', slides: [{ elements: [picture('last')], deck: DECK }] }],
    });
    db.prepare('UPDATE slides SET deck = ?').run(JSON.stringify({ steps: 'none', media: [] }));
    const slide = repo.get(id)?.groups[0]?.slides[0]?.slide;
    expect(slide).not.toHaveProperty('deck');
    expect(slide?.elements).toHaveLength(1);
    expect(deckFromJson('not json')).toBeNull();
    // A newer Drashti's own fields are kept as they are.
    expect(deckFromJson(JSON.stringify({ ...DECK, later: 1 }))).toEqual({ ...DECK, later: 1 });
  });

  it('keeps a deck’s slide through the slide editor’s saving and the content written back', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    const id = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [
        { name: '', slides: [{ elements: [picture('click-1-last')], deck: DECK, notes: 'Placeholder' }] },
      ],
    });
    const before = repo.content(id);
    if (!before) throw new Error('no content');
    // The words of its notes changed in the editor, and a new slide added after it.
    const { doc } = editDocOf(before, 'Placeholder deck');
    const group = doc.groups[0];
    const first = group?.slides[0];
    if (!group || !first) throw new Error('no slide');
    group.slides = [
      { ...first, notes: 'Placeholder, changed' },
      { ...first, id: 'new-slide', elements: [], notes: '' },
    ];
    repo.setContent(applySlideEdit(before, doc));
    const after = repo.get(id)?.groups.flatMap((g) => g.slides) ?? [];
    expect(after.map((s) => s.notes)).toEqual(['Placeholder, changed', '']);
    expect(after[0]?.slide.deck).toEqual(DECK);
    // A slide made in the editor is no deck's.
    expect(after[1]?.slide).not.toHaveProperty('deck');
    // Content read and written back as it is (Undo, a theme, words) keeps it too.
    const rows = repo.content(id);
    if (!rows) throw new Error('no content');
    repo.setContent(rows);
    expect(repo.get(id)?.groups[0]?.slides[0]?.slide.deck).toEqual(DECK);
  });
});

describe('a deck’s slides still being prepared (Session 56)', () => {
  it('are made plain pictures, the presentation’s content moving on: one presentation’s, or every one at a start', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    const still = (id: string): DeckSlide => ({ steps: [{ clipId: id, clipMs: 0, lastId: id }], media: [] });
    const make = (name: string) =>
      repo.insert({
        libraryId: repo.ensureLibrary('Default'),
        name,
        groups: [
          {
            name: '',
            slides: [
              { elements: [picture('p1')], deck: { ...still('p1'), preparing: true } },
              { elements: [picture('p2')], deck: still('p2') },
              { elements: [picture('p3')] },
              { elements: [picture('p4')], deck: DECK },
            ],
          },
        ],
      });
    const first = make('Placeholder one');
    const second = make('Placeholder two');
    const rev = (id: string) =>
      db.prepare('SELECT content_rev FROM presentations WHERE id = ?').pluck().get(id) as number;
    const decks = (id: string) =>
      repo.get(id)?.groups.flatMap((g) => g.slides.map((s) => s.slide.deck ?? null));
    const before = { first: rev(first), second: rev(second) };
    expect(repo.clearPreparing(first)).toBe(1);
    // Its preparing slide a plain picture; its still step, its picture alone and its deck's steps as they were.
    expect(decks(first)).toEqual([null, still('p2'), null, DECK]);
    expect(rev(first)).toBe(before.first + 1);
    expect(decks(second)?.[0]).toMatchObject({ preparing: true });
    expect(rev(second)).toBe(before.second);
    // At a start: every one; and none left, nothing changes.
    expect(repo.clearPreparing()).toBe(1);
    expect(decks(second)?.[0]).toBeNull();
    expect(repo.clearPreparing()).toBe(0);
    expect(rev(second)).toBe(before.second + 1);
  });

  it('are found at a start without a look at any other slide', () => {
    const file = join(dir, 'library.sqlite');
    const start = () => {
      const db = openDatabase(file);
      const asked = vi.spyOn(db, 'prepare');
      const cleared = new PresentationRepo(db).clearPreparing();
      const reads = asked.mock.calls
        .map(([sql]) => sql)
        .filter((sql) => /^\s*SELECT/u.test(sql) && !sql.includes('?'));
      asked.mockRestore();
      const plans = reads.flatMap((sql) =>
        (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((step) => step.detail),
      );
      return { db, cleared, plans };
    };
    const first = start();
    expect(first.cleared).toBe(0);
    expect(first.plans.length).toBeGreaterThan(0);
    expect(
      first.plans.filter((step) => step.startsWith('SCAN') && !step.includes('slides_preparing')),
    ).toEqual([]);
    // Cut short in the middle of an import: still found.
    const repo = new PresentationRepo(first.db);
    const id = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [
        {
          name: '',
          slides: [
            { elements: [picture('p1')], deck: { ...DECK, preparing: true } },
            { elements: [picture('p2')], deck: DECK },
          ],
        },
      ],
    });
    first.db.close();
    const next = start();
    expect(next.cleared).toBe(1);
    expect(new PresentationRepo(next.db).get(id)?.groups[0]?.slides.map((s) => s.slide.deck ?? null)).toEqual(
      [null, DECK],
    );
    // An alpha.30 opens it as before: no newer library than its own.
    expect(schemaVersion(next.db)).toBe(LATEST_VERSION);
    next.db.close();
  });

  it('are found all the same where there is no room for that', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder deck',
      groups: [{ name: '', slides: [{ elements: [picture('p1')], deck: { ...DECK, preparing: true } }] }],
    });
    vi.spyOn(db, 'exec').mockImplementation(() => {
      throw Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' });
    });
    expect(repo.clearPreparing()).toBe(1);
  });

  it('are waited for no longer than before while another program holds the library', () => {
    const file = join(dir, 'library.sqlite');
    const [db, other] = [openDatabase(file), openDatabase(file)];
    db.pragma('busy_timeout = 1000');
    other.exec('BEGIN IMMEDIATE');
    const exec = db.exec.bind(db);
    let stood = 0;
    vi.spyOn(db, 'exec').mockImplementation((sql) => {
      const from = performance.now();
      try {
        return exec(sql);
      } finally {
        stood += performance.now() - from;
      }
    });
    // Its own wait, as in alpha.30, and then it says so; none before it for the index.
    expect(() => new PresentationRepo(db).clearPreparing()).toThrow(/locked/u);
    expect(stood).toBeLessThan(500);
    expect(db.pragma('busy_timeout', { simple: true })).toBe(1000);
    other.exec('ROLLBACK');
    expect(new PresentationRepo(db).clearPreparing()).toBe(0);
    other.close();
    db.close();
  });
});
