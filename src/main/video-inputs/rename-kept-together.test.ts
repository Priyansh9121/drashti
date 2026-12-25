import type * as NodeFs from 'node:fs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inputNamed } from '../../shared/video-and-sound/video-inputs';
import { openDatabase } from '../db/base/database';
import { carryInputName } from '../db/show/input-renames';
import { PlaylistRepo } from '../db/playlists/playlists';
import type { CameraSystem } from './camera';
import { whenInputRenamed } from './input-renamed';
import { readVideoInputs } from './video-inputs-file';
import { VideoInputsService } from './video-inputs-service';

/*
 * A video input renamed in Media (pairsafe27 SHOULD-1): this computer's list of inputs (a file in the data folder)
 * and the library's playlist items that name the input (the library's own write) keep the new name together, or both
 * keep the old one. The list was written first and put back when the library refused: with the drive full by then,
 * the list on disk kept the new name while the library kept the old, every item naming the input said Not on this
 * computer after the next start, and the operator was told it kept its name. Here the library and the list are the
 * real ones; the drive filling up is a refusal of every file write from that moment (the library's own refusal, a
 * trigger, fills it). Placeholder names only.
 */

const refuse = vi.hoisted(() => ({ files: false }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>): void => {
      if (refuse.files)
        throw Object.assign(new Error('ENOSPC: placeholder, the drive is full'), { code: 'ENOSPC' });
      fs.writeFileSync(...args);
    },
  };
});

const dirs: string[] = [];
afterEach(() => {
  refuse.files = false;
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const KEEPS =
  'The playlists and slides that name “Placeholder input” could not be changed, so it keeps its name. Try again.';
const NOT_SAVED = 'The video inputs could not be saved on this computer. Try again.';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-rename-together-'));
  dirs.push(dir);
  const db = openDatabase(':memory:');
  const lines: string[] = [];
  const camera: CameraSystem = {
    access: () => 'granted',
    ask: () => Promise.resolve('granted'),
    openSettings: () => Promise.resolve(),
  };
  const renamed = whenInputRenamed({
    carry: (from, to, kept) => carryInputName(db, from, to, kept),
    slides: { invalidate: () => undefined },
    revisions: { carryInput: () => undefined },
    changed: () => undefined,
    log: (line) => lines.push(line),
  });
  const make = () =>
    new VideoInputsService({
      userData: dir,
      camera,
      background: () => null,
      box: () => null,
      clearBackground: () => undefined,
      takeOffBox: () => undefined,
      refresh: () => undefined,
      renamed: (from, to, kept) => renamed(from, to, kept),
      changed: () => undefined,
      statusChanged: () => undefined,
      log: (_level, line) => lines.push(line),
      schedule: () => () => undefined,
      retryMs: 5,
    });
  const service = make();
  const result = service.add({ name: 'Placeholder input', device: 'Placeholder device', fit: 'fit' });
  if (!result.ok) throw new Error(result.message);
  const one = result.view.inputs[0];
  if (!one) throw new Error('no input added');
  // A playlist item naming it in the library.
  const playlists = new PlaylistRepo(db, (name) => inputNamed([one], name));
  const sunday = playlists.create('Placeholder Sunday', null, false) ?? '';
  playlists.addItems(sunday, null, [{ kind: 'input', name: 'Placeholder input' }]);
  const inLibrary = () =>
    (
      db.prepare("SELECT input_name FROM playlist_items WHERE kind = 'input'").all() as {
        input_name: string;
      }[]
    ).map((r) => r.input_name);
  /** The list on disk, as the next start reads it. */
  const onDisk = () => readVideoInputs(dir, () => undefined).map((i) => i.name);
  const here = () => service.get(one.id)?.name;
  return { db, service, one, lines, inLibrary, onDisk, here };
}

describe('a video input renamed, when the drive fills up part way (pairsafe27 SHOULD-1)', () => {
  it('the library refuses the new name with the drive full: the old name everywhere, as the operator is told', () => {
    const t = setup();
    t.db.function('pairshould_drive_full', () => {
      refuse.files = true;
      throw new Error('placeholder: the drive is full');
    });
    t.db.exec(
      'CREATE TRIGGER pairshould_full BEFORE UPDATE ON playlist_items BEGIN SELECT pairshould_drive_full(); END',
    );
    expect(t.service.update(t.one.id, { name: 'Placeholder camera' })).toEqual({ ok: false, message: KEEPS });
    refuse.files = false;
    expect(t.inLibrary(), 'the library').toEqual(['Placeholder input']);
    expect(t.here(), 'Media now').toBe('Placeholder input');
    expect(t.onDisk(), 'the list on disk, as the next start reads it').toEqual(['Placeholder input']);
    // Never written, so nothing to put back.
    expect(t.lines.filter((l) => l.includes('could not be put back'))).toEqual([]);
  });

  it('the list cannot be written: the library takes nothing either, and the operator is told it was not saved', () => {
    const t = setup();
    refuse.files = true;
    expect(t.service.update(t.one.id, { name: 'Placeholder camera' })).toEqual({
      ok: false,
      message: NOT_SAVED,
    });
    refuse.files = false;
    expect(t.inLibrary(), 'the library').toEqual(['Placeholder input']);
    expect(t.here(), 'Media now').toBe('Placeholder input');
    expect(t.onDisk(), 'the list on disk').toEqual(['Placeholder input']);
  });

  it('the library’s write fails as it finishes, the list written by then: the list is put back, the old name everywhere', () => {
    const t = setup();
    // A check the library makes only as its write finishes (a deferred reference), refused then.
    t.db.exec(`
      CREATE TABLE pairshould_nowhere (id TEXT PRIMARY KEY);
      CREATE TABLE pairshould_late (id TEXT REFERENCES pairshould_nowhere(id) DEFERRABLE INITIALLY DEFERRED);
      CREATE TRIGGER pairshould_commit AFTER UPDATE ON playlist_items
        BEGIN INSERT INTO pairshould_late VALUES ('placeholder'); END;
    `);
    expect(t.service.update(t.one.id, { name: 'Placeholder camera' })).toEqual({ ok: false, message: KEEPS });
    expect(t.inLibrary(), 'the library').toEqual(['Placeholder input']);
    expect(t.here(), 'Media now').toBe('Placeholder input');
    expect(t.onDisk(), 'the list on disk').toEqual(['Placeholder input']);
  });

  it('nothing refused: the new name in the library, on disk and here', () => {
    const t = setup();
    expect(t.service.update(t.one.id, { name: 'Placeholder camera' })).toMatchObject({ ok: true });
    expect(t.inLibrary()).toEqual(['Placeholder camera']);
    expect(t.here()).toBe('Placeholder camera');
    expect(t.onDisk()).toEqual(['Placeholder camera']);
  });
});

describe('the list’s write reaches the library’s own write (pairsafe27 SHOULD-1)', () => {
  // index.ts is the one place that joins them: read as text (it starts all of Drashti).
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');

  it('the video inputs’ rename passes the list’s write on, and the library runs it inside its write', () => {
    expect(index).toContain('renamed: (from, to, kept) => inputRenamed(from, to, kept),');
    expect(index).toContain('carry: (from, to, kept) => carryInputName(libraryDb, from, to, kept),');
  });
});
