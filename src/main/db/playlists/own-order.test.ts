import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlaylistItemInfo } from '../../../shared/playlists/playlists';
import { type Db, openDatabase } from '../base/database';
import { LATEST_VERSION, MIGRATIONS, schemaVersion } from '../base/migrate';
import { PlaylistRepo } from './playlists';
import { DbSlideSource, PresentationRepo } from '../library/presentations';
import { textSlide } from '../../engine/show/testing';
import { ownOrderId } from '../../../shared/playlists/order';

/*
 * Session 55, Part 4b (migration 55): a playlist item's own order of its presentation's slides, kept with the item
 * (`playlist_items.own_order`), never in the library's presentation. A slide's row dragged out of its deck becomes an
 * item of its own, the deck's item keeping the rest, in one write. Duplicate and the templates copy the order; the
 * engine plays it as the order "item:<id>". An older library (schema 49) opens with every item as it was.
 * Placeholder names only.
 */

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-own-order-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A library with a deck of four slides in a playlist (the deck, then a header). */
function library(db: Db = openDatabase(':memory:')) {
  const presentations = new PresentationRepo(db);
  const playlists = new PlaylistRepo(db);
  const deck = presentations.insert({
    libraryId: presentations.ensureLibrary('Placeholder library'),
    name: 'Placeholder deck',
    groups: [{ name: '', slides: [{ elements: [] }, { elements: [] }, { elements: [] }, { elements: [] }] }],
  });
  const slideIds = (presentations.get(deck)?.groups[0]?.slides ?? []).map((s) => s.id);
  const list = playlists.create('Placeholder Sunday', null, false) ?? '';
  const [item = '', header = ''] = playlists.addItems(list, null, [
    { kind: 'presentation', presentationId: deck },
    { kind: 'header', label: 'Placeholder part' },
  ]);
  return { db, presentations, playlists, deck, slideIds, list, item, header };
}

const orderOf = (playlists: PlaylistRepo, list: string, id: string) =>
  (playlists.itemsOf(list).find((i) => i.id === id) as Extract<PlaylistItemInfo, { kind: 'presentation' }>)
    .order;

describe('an item’s own order of slides', () => {
  it('is kept with the item, read back as it was, and played by the engine as "item:<id>"', () => {
    const { playlists, list, item, slideIds, deck } = library();
    const [s1 = '', s2 = '', s3 = '', s4 = ''] = slideIds;
    const own = { mode: 'slides' as const, slideIds: [s3, s1, s2, s4], known: slideIds };
    expect(playlists.setItemOrder(item, own)).toBe(true);
    expect(orderOf(playlists, list, item)).toEqual(own);
    expect(playlists.playItems(list)?.[0]).toMatchObject({
      kind: 'presentation',
      arrangementId: `item:${item}`,
    });
    // The item's own order, read for the engine by its id.
    expect(playlists.ownOrder(item)).toEqual({ presentationId: deck, order: own });
    // Back to the presentation's own order: the own order goes.
    expect(playlists.setItemOrder(item, { mode: 'presentation' })).toBe(true);
    expect(orderOf(playlists, list, item)).toEqual({ mode: 'presentation' });
    expect(playlists.ownOrder(item)).toBeNull();
  });

  it('never changes the library’s presentation', () => {
    const { presentations, playlists, item, deck, slideIds } = library();
    const before = JSON.stringify(presentations.get(deck));
    playlists.setItemOrder(item, { mode: 'slides', slideIds: [...slideIds].reverse(), known: slideIds });
    expect(JSON.stringify(presentations.get(deck))).toBe(before);
  });

  it('takes a slide out of its deck into an item of its own, where it was dropped, the deck keeping the rest', () => {
    const { playlists, list, item, header, slideIds, deck } = library();
    const [s1 = '', s2 = '', s3 = '', s4 = ''] = slideIds;
    const rest = { mode: 'slides' as const, slideIds: [s1, s3, s4], known: slideIds };
    const alone = { mode: 'slides' as const, slideIds: [s2] };
    // Dropped after the header (the end).
    const made = playlists.splitItem(item, rest, alone, 2);
    expect(made).not.toBeNull();
    const items = playlists.itemsOf(list);
    expect(items.map((i) => i.id)).toEqual([item, header, made]);
    expect(items[2]).toMatchObject({ kind: 'presentation', presentationId: deck, label: 'Placeholder deck' });
    expect(orderOf(playlists, list, made ?? '')).toEqual(alone);
    expect(orderOf(playlists, list, item)).toEqual(rest);
    // Only an own order of slides can be given; a gone item takes nothing.
    expect(playlists.splitItem(item, { mode: 'all' }, alone, 0)).toBeNull();
    expect(playlists.splitItem('missing', rest, alone, 0)).toBeNull();
  });

  it('takes the slide back into its deck in one write (Undo): the deck plays what it did before, the new item gone', () => {
    const { playlists, deck, list, item, header, slideIds } = library();
    const [s1 = '', s2 = '', s3 = '', s4 = ''] = slideIds;
    const made =
      playlists.splitItem(
        item,
        { mode: 'slides', slideIds: [s1, s3, s4], known: slideIds },
        { mode: 'slides', slideIds: [s2] },
        1,
      ) ?? '';
    expect(playlists.itemsOf(list).map((i) => i.id)).toEqual([item, made, header]);
    expect(playlists.undoSplit(item, { mode: 'presentation' }, made)).toBe(true);
    expect(playlists.itemsOf(list).map((i) => i.id)).toEqual([item, header]);
    expect(orderOf(playlists, list, item)).toEqual({ mode: 'presentation' });
    // Its order can be read still: a show may have it up, and never plays what it left out (alpha.31).
    expect(playlists.ownOrder(made)).toEqual({
      presentationId: deck,
      order: { mode: 'slides', slideIds: [s2] },
    });
    // Once only; never an item with itself, nor a header.
    expect(playlists.undoSplit(item, { mode: 'presentation' }, made)).toBe(false);
    expect(playlists.undoSplit(item, { mode: 'presentation' }, item)).toBe(false);
    expect(playlists.undoSplit(item, { mode: 'presentation' }, header)).toBe(false);
  });

  it('the deck’s file changed and put in its place: a row goes on with its own slides, told by what is on them, then by where they are (alpha.31)', () => {
    const { presentations, playlists, item, deck } = library();
    const put = (...names: string[]) =>
      presentations.replace(deck, {
        libraryId: '',
        name: '',
        groups: [
          { name: '', slides: names.map((n) => ({ elements: textSlide('any', n).elements, notes: n })) },
        ],
      });
    /** What a row plays, by the notes of its slides. */
    const plays = (id: string) =>
      new DbSlideSource(presentations, (itemId) => playlists.ownOrder(itemId))
        .order(deck, ownOrderId(id))
        ?.slides.map((s) => s.notes);
    put('One', 'Two', 'Three', 'Four');
    const known = (presentations.get(deck)?.groups[0]?.slides ?? []).map((s) => s.id);
    const [s1 = '', s2 = '', s3 = '', s4 = ''] = known;
    const rest = { mode: 'slides' as const, slideIds: [s4, s1, s3], known };
    const alone = playlists.splitItem(item, rest, { mode: 'slides', slideIds: [s2] }, 1) ?? '';
    expect([plays(alone), plays(item)]).toEqual([['Two'], ['Four', 'One', 'Three']]);
    // Every slide drawn otherwise: by its place.
    put('1', '2', '3', '4');
    expect([plays(alone), plays(item)]).toEqual([['2'], ['4', '1', '3']]);
    // One put in front, and the third changed: a slide the deck has gained plays at the end, as one added in Drashti.
    put('Title', '1', '2', 'three', '4');
    expect([plays(alone), plays(item)]).toEqual([['2'], ['4', '1', 'three', 'Title']]);
    // Shorter: what is gone from the file drops out.
    put('1', 'three');
    expect([plays(alone), plays(item)]).toEqual([[], ['1', 'three']]);
  });

  it('is copied by Duplicate and kept by a template and the playlists made from it', () => {
    const { playlists, list, item, slideIds } = library();
    const own = { mode: 'slides' as const, slideIds: [...slideIds].reverse(), known: slideIds };
    playlists.setItemOrder(item, own);
    const copy = playlists.duplicate(list) ?? '';
    expect(playlists.itemsOf(copy)[0]).toMatchObject({ kind: 'presentation', order: own });
    const template = playlists.saveAsTemplate(list, 'Placeholder template', []) ?? '';
    expect(playlists.itemsOf(template)[0]).toMatchObject({ order: own });
    const fromTemplate = playlists.newFromTemplate(template, 'Placeholder from template', null) ?? '';
    expect(playlists.itemsOf(fromTemplate)[0]).toMatchObject({ order: own });
  });

  it('upgrades an older library (schema 49): the column is there, empty, every item playing as it did', () => {
    const file = join(dir, 'library.sqlite');
    const v49 = openDatabase(
      file,
      MIGRATIONS.filter((m) => m.version <= 49),
    );
    expect(schemaVersion(v49)).toBe(49);
    // Seed the old schema as that version wrote it; today’s repo also maintains migration 087’s order.
    const presentations = new PresentationRepo(v49);
    const deck = presentations.insert({
      libraryId: presentations.ensureLibrary('Placeholder library'),
      name: 'Placeholder deck',
      groups: [
        { name: '', slides: [{ elements: [] }, { elements: [] }, { elements: [] }, { elements: [] }] },
      ],
    });
    const old = { list: 'old-list', item: 'old-item' };
    v49
      .prepare("INSERT INTO playlists (id, name, is_folder, position) VALUES (?, 'Placeholder Sunday', 0, 0)")
      .run(old.list);
    v49
      .prepare(
        "INSERT INTO playlist_items (id, playlist_id, position, kind, presentation_id, label) VALUES (?, ?, 0, 'presentation', ?, 'Placeholder deck')",
      )
      .run(old.item, old.list, deck);
    v49
      .prepare(
        "INSERT INTO playlist_items (id, playlist_id, position, kind, label) VALUES ('old-header', ?, 1, 'header', 'Placeholder part')",
      )
      .run(old.list);
    // Every slide in order, as an older Drashti writes it.
    v49.prepare("UPDATE playlist_items SET order_mode = 'all' WHERE id = ?").run(old.item);
    const columns = (db: Db) =>
      (db.prepare('PRAGMA table_info(playlist_items)').all() as { name: string }[]).map((c) => c.name);
    expect(columns(v49)).not.toContain('own_order');
    v49.close();
    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(columns(db)).toContain('own_order');
    const playlists = new PlaylistRepo(db);
    expect(orderOf(playlists, old.list, old.item)).toEqual({ mode: 'all' });
    expect(playlists.playItems(old.list)?.[0]).toMatchObject({ arrangementId: null });
    db.close();
  });
});
