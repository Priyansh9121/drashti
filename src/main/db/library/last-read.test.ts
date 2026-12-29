import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { type Db, openDatabase } from '../base/database';
import { fillLibrary } from '../testing/big-library';
import { lastRead } from './last-read';
import { PresentationRepo } from './presentations';

/* Thirty phones that read the deck just gone live share one read of it, and none is ever given what it was before. */

let dir: string;
let db: Db;
let reads: string[];
let read: (id: string) => ReturnType<PresentationRepo['get']>;
let one: string;
let two: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-last-read-'));
  db = openDatabase(join(dir, 'drashti.sqlite'));
  fillLibrary(db, 2);
  const repo = new PresentationRepo(db);
  [one = '', two = ''] = repo.list().map((p) => p.id);
  reads = [];
  read = lastRead(db, (id) => {
    reads.push(id);
    return repo.get(id);
  });
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

it('reads a presentation once for all who ask while nothing is written, and the next one asked for afresh', () => {
  const first = read(one);
  expect(first?.id).toBe(one);
  for (let phone = 1; phone < 30; phone++) expect(read(one)).toBe(first);
  expect(reads).toEqual([one]);
  expect(read(two)?.id).toBe(two);
});

it('is read again after any write, by this connection or another’s', () => {
  const rename = 'UPDATE presentations SET name = ? WHERE id = ?';
  read(one);
  db.prepare(rename).run('Placeholder new name', one);
  expect(read(one)?.name).toBe('Placeholder new name');
  const importer = openDatabase(join(dir, 'drashti.sqlite'));
  importer.prepare(rename).run('Placeholder import', one);
  importer.close();
  expect(read(one)?.name).toBe('Placeholder import');
  db.prepare('UPDATE presentations SET deleted_at = ? WHERE id = ?').run('2026-01-01', one);
  expect(read(one)).toBeNull();
});
