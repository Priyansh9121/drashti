import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ImportItemReport, NO_COUNTS } from '../../shared/import';
import { ADD_FILES_WORDS, type ArrivedFile, type FileKind } from '../../shared/phone-files';
import { type Db, openDatabase } from '../db/database';
import { MediaRepo } from '../db/media';
import { PlaylistRepo } from '../db/playlists';
import { PresentationRepo } from '../db/presentations';
import { SettingsRepo } from '../db/settings';
import { UPLOADS_DIR } from '../import/media-store';
import { compoundFile } from '../import/testing/compound-file';
import { makeZip } from '../import/testing/zip-writer';
import { ADD_FILES_SETTING, DECK_WAITS, PhoneFiles } from './phone-files';

/*
 * Files a phone added, as the main process takes them once all of one has arrived (Session 54, D4): checked
 * again, imported as a dropped file is (a stand-in import here, writing what the real one writes), named as the
 * phone named it, marked with the device's name, added to "Added from Phones", and the file sent removed; and
 * the playlists shared with phones (D3). Placeholder names and bytes only.
 */

let root = '';
let mediaDir = '';
let dir = '';
let db: Db;
let settings: SettingsRepo;
let playlists: PlaylistRepo;
let presentations: PresentationRepo;
let files: PhoneFiles;
let imported: string[] = [];
let notices: string[] = [];
let changed: string[][] = [];
let onAir = false;
let simple = false;
/** What the whole import fails with, or null. */
let failsWith: string | null;
let letIn = true;
/** The playlist open in Pro Mode's window (Session 55, Part 8: Add photos). */
let open: { id: string; name: string } | null = null;
/** Simple Mode's one playlist (Session 55, Part 18), told only while Drashti is in Simple Mode (question 5). */
let simpleOne: string | null = null;
const reports = new Map<string, ImportItemReport[]>();

const DEVICES: Record<string, { name: string; kind: 'remote' | 'stage' }> = {
  'd-remote': { name: 'Placeholder phone', kind: 'remote' },
  'd-stage': { name: 'Placeholder stage tablet', kind: 'stage' },
};

/**
 * The import, as the real one leaves the library: a media item per picture, sound or video (the same bytes again: the
 * one already there, skipped) or a presentation per deck, named after the file, and its report.
 */
function standInImport(
  paths: string[],
): Promise<{ ok: true; runId: string } | { ok: false; message: string }> {
  if (failsWith !== null) return Promise.resolve({ ok: false, message: failsWith });
  imported.push(...paths);
  const runId = randomUUID();
  const items: ImportItemReport[] = paths.map((path) => {
    const name = basename(path);
    const deck = name.endsWith('.pptx');
    const sha = createHash('sha256').update(readFileSync(path)).digest('hex');
    const same = db.prepare('SELECT id FROM media WHERE sha256 = ?').get(sha) as { id: string } | undefined;
    let target: ImportItemReport['target'];
    if (deck) {
      const id = presentations.insert({
        libraryId: presentations.ensureLibrary('Default'),
        name: name.replace(/\.pptx$/u, ''),
        groups: [{ name: 'Pages', slides: [{ elements: [] }] }],
        source: { kind: 'pictures', path, ref: null, importedAt: null },
      });
      target = { kind: 'presentation', id };
    } else if (same) target = { kind: 'media', id: same.id };
    else {
      const id = randomUUID();
      const kind = /\.(wav|mp3|m4a)$/u.test(name) ? 'audio' : /\.(mp4|mov)$/u.test(name) ? 'video' : 'image';
      db.prepare(
        "INSERT INTO media (id, kind, name, path, sha256, source_kind, source_path, listed) VALUES (?, ?, ?, ?, ?, 'media', ?, 1)",
      ).run(id, kind, name, `ab/${id}.jpg`, sha, path);
      target = { kind: 'media', id };
    }
    return {
      id: randomUUID(),
      sourcePath: path,
      format: deck ? 'pictures' : 'media',
      outcome: same ? 'skipped' : 'imported',
      name,
      target,
      counts: NO_COUNTS,
      message: null,
      issues: [],
    };
  });
  reports.set(runId, items);
  return Promise.resolve({ ok: true, runId });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-phone-files-'));
  mediaDir = join(root, 'Media');
  dir = join(mediaDir, UPLOADS_DIR);
  mkdirSync(mediaDir, { recursive: true });
  db = openDatabase(':memory:');
  settings = new SettingsRepo(db);
  playlists = new PlaylistRepo(db);
  presentations = new PresentationRepo(db);
  imported = [];
  notices = [];
  changed = [];
  onAir = false;
  simple = false;
  letIn = true;
  failsWith = null;
  open = null;
  simpleOne = null;
  files = new PhoneFiles({
    db,
    settings,
    playlists,
    presentations,
    search: { update: () => undefined },
    device: (id) => DEVICES[id] ?? null,
    mediaDir,
    dir,
    importFiles: standInImport,
    report: (runId) => ({ items: reports.get(runId) ?? [] }),
    onAir: () => onAir,
    simpleMode: () => simple,
    notice: (text) => {
      notices.push(text);
    },
    changed: (ids) => {
      changed.push(ids);
    },
    log: () => undefined,
    waitMs: 10,
    letIn: () => letIn,
    openPlaylist: () => open?.id ?? null,
    simplePlaylist: () => (simple ? simpleOne : null),
  });
  // The switch as an earlier Drashti had it on: only a test can, since it went from the window in alpha.31.
  settings.set(ADD_FILES_SETTING, true);
});
afterEach(() => {
  files.close();
  db.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 0x5a)]);
/** A sound: a WAV's header, as its first bytes say (file-kind.ts reads no further). */
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVEfmt '),
  Buffer.from([16, 0, 0, 0, 1, 0]),
  Buffer.alloc(14),
]);

/** A file the network's worker handed over: all of it in the uploads folder, named by Drashti. */
function sent(
  bytes: Buffer | string,
  name: string,
  what: { ext: string; kind: FileKind } = { ext: 'jpg', kind: 'image' },
  deviceId = 'd-remote',
): ArrivedFile {
  const id = randomUUID();
  const file = join(dir, `${id}.${what.ext}`);
  writeFileSync(file, bytes);
  return { id, deviceId, name, file, ext: what.ext, kind: what.kind };
}

/** A playlist shared with phones, or not, as an earlier Drashti left it (its menu for it went in alpha.31). */
const setShared = (id: string, on: boolean) =>
  db
    .prepare('UPDATE playlists SET shared_at = ? WHERE id = ?')
    .run(on ? '2026-10-20T10:00:00.000Z' : null, id);

const added = () => playlists.tree().filter((n) => n.name.startsWith('Added from Phones'));

describe('a file a phone added', () => {
  it('is imported as a dropped file is, named as the phone named it, marked with the device, and in Added from Phones', async () => {
    const file = sent(JPEG, 'IMG_0001.HEIC');
    const outcome = await files.arrived(file);
    expect(outcome).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Added from Phones”.',
    });
    expect(imported).toEqual([file.file]);
    const media = new MediaRepo(db).list();
    expect(media.map((m) => [m.name, m.fromDevice])).toEqual([['IMG_0001.HEIC', 'Placeholder phone']]);
    const [playlist] = added();
    expect(playlist).toMatchObject({ name: 'Added from Phones', isFolder: false, itemCount: 1 });
    expect(playlists.itemsOf(playlist?.id ?? '')).toMatchObject([
      { kind: 'media', label: 'IMG_0001.HEIC', fromDevice: 'Placeholder phone' },
    ]);
    // The file sent is gone: the media folder keeps the library's own copy.
    expect(existsSync(file.file)).toBe(false);
    expect(notices).toEqual(['A picture from “Placeholder phone” is in the playlist “Added from Phones”.']);
    expect(changed).toEqual([[]]);
  });

  it('the next file joins the same playlist, the same one again once; made again when deleted; quiet in Simple Mode', async () => {
    await files.arrived(sent(JPEG, 'First.jpg'));
    await files.arrived(sent(Buffer.concat([JPEG, Buffer.from('2')]), 'Second.jpg'));
    expect(await files.arrived(sent(JPEG, 'First again.jpg'))).toEqual({
      ok: true,
      message: 'Drashti has this file already: it is in the playlist “Added from Phones”.',
    });
    expect(added().map((p) => p.itemCount)).toEqual([2]);
    expect(new MediaRepo(db).list().map((m) => m.name)).toEqual(['First.jpg', 'Second.jpg']);
    playlists.remove([added()[0]?.id ?? '']);
    simple = true;
    await files.arrived(sent(Buffer.concat([JPEG, Buffer.from('3')]), 'Third.jpg'));
    expect(added().map((p) => [p.name, p.itemCount])).toEqual([['Added from Phones', 1]]);
    expect(notices).toHaveLength(3);
  });

  it('a deck becomes a presentation named as the phone named it, without its extension, marked with the device', async () => {
    presentations.insert({
      libraryId: presentations.ensureLibrary('Default'),
      name: 'Placeholder sabha slides',
      groups: [{ name: 'A', slides: [{ elements: [] }] }],
    });
    const pptx = makeZip([{ name: 'ppt/presentation.xml', data: '<p:presentation/>' }]);
    const outcome = await files.arrived(
      sent(pptx, 'Placeholder sabha slides.pptx', { ext: 'pptx', kind: 'powerpoint' }),
    );
    expect(outcome).toMatchObject({ ok: true });
    expect(outcome.message).toContain('in the library');
    const listed = presentations.list().map((p) => p.name);
    expect(listed).toContain('Placeholder sabha slides (2)');
    const [item] = playlists.itemsOf(added()[0]?.id ?? '');
    expect(item).toMatchObject({
      kind: 'presentation',
      label: 'Placeholder sabha slides (2)',
      fromDevice: 'Placeholder phone',
    });
    expect(changed).toHaveLength(1);
    expect(changed[0]).toHaveLength(1);
  });

  it('a deck sent while the stream is on air waits until it ends, the phone told why; a picture comes in at once', async () => {
    onAir = true;
    await files.arrived(sent(JPEG, 'Placeholder on air.jpg'));
    expect(imported).toHaveLength(1);
    const pptx = makeZip([{ name: 'ppt/presentation.xml', data: '<p:presentation/>' }]);
    const notes: string[] = [];
    let signalWaiting = (): void => undefined;
    const waiting = new Promise<'waiting'>((resolve) => {
      signalWaiting = () => resolve('waiting');
    });
    const deck = files.arrived(
      sent(pptx, 'Placeholder deck.pptx', { ext: 'pptx', kind: 'powerpoint' }),
      (m) => {
        notes.push(m);
        signalWaiting();
      },
    );
    try {
      // File inspection is asynchronous: observe the waiting note rather than guessing its duration.
      expect(await Promise.race([waiting, deck.then(() => 'finished' as const)])).toBe('waiting');
      expect(notes).toEqual([DECK_WAITS]);
      expect(imported).toHaveLength(1);
      onAir = false;
      expect(await deck).toMatchObject({ ok: true });
      expect(imported).toHaveLength(2);
    } finally {
      // A failed assertion must finish this upload before the fixture closes its database and folder.
      onAir = false;
      await Promise.allSettled([deck]);
    }
  });

  it('nothing while the switch is off: refused, never imported, and the file sent removed', async () => {
    settings.set(ADD_FILES_SETTING, false);
    const file = sent(JPEG, 'Placeholder.jpg');
    expect(await files.arrived(file)).toEqual({ ok: false, message: ADD_FILES_WORDS.off });
    expect(imported).toEqual([]);
    expect(existsSync(file.file)).toBe(false);
    expect(added()).toEqual([]);
  });

  it('nothing while Drashti is locked on its computer (the access lock): the worker is told, and a file refused', async () => {
    letIn = false;
    expect(files.policy().on).toBe(false);
    const file = sent(JPEG, 'Placeholder.jpg');
    expect(await files.arrived(file)).toEqual({
      ok: false,
      message: 'Drashti is locked on its computer: add the file again once it is open.',
    });
    expect(imported).toEqual([]);
    expect(existsSync(file.file)).toBe(false);
    letIn = true;
    expect(files.policy().on).toBe(true);
  });

  it('only from a Remote still paired', async () => {
    const fromStage = sent(JPEG, 'Placeholder.jpg', undefined, 'd-stage');
    expect(await files.arrived(fromStage)).toMatchObject({ ok: false });
    const removed = sent(JPEG, 'Placeholder.jpg', undefined, 'd-removed');
    expect(await files.arrived(removed)).toEqual({
      ok: false,
      message: 'This phone is no longer paired with Drashti.',
    });
    expect(imported).toEqual([]);
  });

  it('a renamed file is refused by what is inside it', async () => {
    const file = sent('Placeholder words, named as a picture.', 'Placeholder.jpg');
    expect(await files.arrived(file)).toEqual({ ok: false, message: ADD_FILES_WORDS.notTaken });
    expect(imported).toEqual([]);
    expect(existsSync(file.file)).toBe(false);
  });

  it('a PowerPoint 97–2003 file is never imported from a phone: its links could reach any file here', async () => {
    const file = sent(compoundFile('PowerPoint Document'), 'Placeholder old deck.ppt', {
      ext: 'ppt',
      kind: 'powerpoint',
    });
    expect(await files.arrived(file)).toEqual({ ok: false, message: ADD_FILES_WORDS.oldPowerPoint });
    expect(imported).toEqual([]);
    expect(existsSync(file.file)).toBe(false);
  });

  it('an import that failed says one plain sentence on the phone, never the system’s own words (alpha.31)', async () => {
    failsWith = "ENOSPC: no space left on device, open '/Users/placeholder/Media/x.jpg'";
    expect(await files.arrived(sent(JPEG, 'IMG_0001.jpg'))).toEqual({
      ok: false,
      message: ADD_FILES_WORDS.stopped,
    });
  });

  it('never a file outside the uploads folder, or not named by Drashti: never imported, never removed', async () => {
    const elsewhere = join(root, 'Elsewhere');
    mkdirSync(elsewhere);
    const outside = { ...sent(JPEG, 'Placeholder.jpg'), file: join(elsewhere, 'Placeholder.jpg') };
    writeFileSync(outside.file, JPEG);
    const named = sent(JPEG, 'Placeholder.jpg');
    const renamedInside = { ...named, file: join(dir, 'Placeholder.jpg') };
    writeFileSync(renamedInside.file, JPEG);
    const escaping = { ...named, file: join(dir, '..', '..', `${named.id}.jpg`) };
    for (const forged of [outside, renamedInside, escaping, { ...named, id: '../x' }])
      expect(await files.arrived(forged)).toMatchObject({ ok: false });
    expect(imported).toEqual([]);
    expect(existsSync(outside.file)).toBe(true);
    expect(existsSync(renamedInside.file)).toBe(true);
  });
});

describe('Add photos (Session 55, Part 8): pictures from a phone into the playlist open on Drashti', () => {
  it('a picture goes to the end of the open playlist, imported as a dropped one; Add from this Phone… still goes to Added from Phones', async () => {
    const sabha = playlists.create('Placeholder sabha', null, false) ?? '';
    open = { id: sabha, name: 'Placeholder sabha' };
    // The network is told which, for the phone's words.
    expect(files.policy()).toMatchObject({ on: true, openPlaylist: 'Placeholder sabha' });
    const photo = { ...sent(JPEG, 'IMG_0002.HEIC'), into: 'open' as const };
    expect(await files.arrived(photo)).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Placeholder sabha”.',
    });
    expect(imported).toEqual([photo.file]);
    expect(playlists.itemsOf(sabha)).toMatchObject([
      { kind: 'media', label: 'IMG_0002.HEIC', fromDevice: 'Placeholder phone' },
    ]);
    expect(notices).toEqual(['A picture from “Placeholder phone” is in the playlist “Placeholder sabha”.']);
    // The next after it, at the end.
    await files.arrived({ ...sent(Buffer.concat([JPEG, Buffer.from('b')]), 'IMG_0003.HEIC'), into: 'open' });
    expect(playlists.itemsOf(sabha).map((i) => i.label)).toEqual(['IMG_0002.HEIC', 'IMG_0003.HEIC']);
    expect(added()).toEqual([]);
    // Add from this Phone… (no playlist asked for): Added from Phones, as before.
    await files.arrived(sent(Buffer.concat([JPEG, Buffer.from('c')]), 'Other.jpg'));
    expect(added().map((p) => [p.name, p.itemCount])).toEqual([['Added from Phones', 1]]);
  });

  it('with no playlist open (or Simple Mode, which tells none), a picture goes to Added from Phones and says so', async () => {
    expect(files.policy()).toMatchObject({ openPlaylist: null });
    expect(await files.arrived({ ...sent(JPEG, 'IMG_0004.HEIC'), into: 'open' })).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Added from Phones”.',
    });
    expect(added().map((p) => p.itemCount)).toEqual([1]);
  });
});

// Question 5 (the owner's decision of 3 Nov 2026): while Drashti is in Simple Mode, a photo a phone sends goes to the end
// of Simple Mode's playlist, however it was sent, and stays in Media; in Pro Mode nothing changes.
describe('a phone’s photos in Simple Mode (question 5): at the end of Simple Mode’s playlist', () => {
  it('a picture, from Add from this Phone… or Add photos, goes to the end of Simple Mode’s playlist and into Media; the phone is told its name', async () => {
    const sabha = playlists.create('Sabha, 4 Nov 2026', null, false) ?? '';
    playlists.addItems(sabha, null, [{ kind: 'header', label: 'Placeholder start' }]);
    simpleOne = sabha;
    simple = true;
    expect(await files.arrived(sent(JPEG, 'IMG_0005.HEIC'))).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Sabha, 4 Nov 2026”.',
    });
    await files.arrived({ ...sent(Buffer.concat([JPEG, Buffer.from('d')]), 'IMG_0006.HEIC'), into: 'open' });
    expect(playlists.itemsOf(sabha).map((i) => i.label)).toEqual([
      'Placeholder start',
      'IMG_0005.HEIC',
      'IMG_0006.HEIC',
    ]);
    expect(new MediaRepo(db).list().map((m) => [m.name, m.fromDevice])).toEqual([
      ['IMG_0005.HEIC', 'Placeholder phone'],
      ['IMG_0006.HEIC', 'Placeholder phone'],
    ]);
    expect(added()).toEqual([]);
    // Quiet in Simple Mode, as before: its window shows the new rows.
    expect(notices).toEqual([]);
    // The phone's words name it (Add photos and Add from this Phone…).
    expect(files.policy()).toMatchObject({ simplePlaylist: 'Sabha, 4 Nov 2026', openPlaylist: null });
    expect(files.policy()).not.toHaveProperty('simpleRepeats');
  });

  // The owner's answer of 4 Nov 2026: a phone's other files too, a deck once the stream has ended (as Simple Mode's own
  // Add files… brings them in).
  it('a sound, and a deck once the stream has ended, go to the end of Simple Mode’s playlist too, the phone told why a deck waits', async () => {
    const sabha = playlists.create('Sabha, 4 Nov 2026', null, false) ?? '';
    simpleOne = sabha;
    simple = true;
    expect(await files.arrived(sent(WAV, 'Placeholder tone.wav', { ext: 'wav', kind: 'audio' }))).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Sabha, 4 Nov 2026”.',
    });
    onAir = true;
    const pptx = makeZip([{ name: 'ppt/presentation.xml', data: '<p:presentation/>' }]);
    const notes: string[] = [];
    let signalWaiting = (): void => undefined;
    const waiting = new Promise<'waiting'>((resolve) => {
      signalWaiting = () => resolve('waiting');
    });
    const deck = files.arrived(
      sent(pptx, 'Placeholder deck.pptx', { ext: 'pptx', kind: 'powerpoint' }),
      (m) => {
        notes.push(m);
        signalWaiting();
      },
    );
    try {
      expect(await Promise.race([waiting, deck.then(() => 'finished' as const)])).toBe('waiting');
      expect(notes).toEqual([DECK_WAITS]);
      onAir = false;
      expect(await deck).toEqual({
        ok: true,
        message: 'Added to Drashti, in the library and the playlist “Sabha, 4 Nov 2026”.',
      });
    } finally {
      onAir = false;
      await Promise.allSettled([deck]);
    }
    expect(playlists.itemsOf(sabha).map((i) => [i.kind, i.label])).toEqual([
      ['media', 'Placeholder tone.wav'],
      ['presentation', 'Placeholder deck'],
    ]);
    expect(added()).toEqual([]);
    expect(notices).toEqual([]);
  });

  it('in Pro Mode a phone’s file goes to Added from Phones as before; a Simple Mode playlist that cannot hold one (Repeat Slides, a sound) passes it there', async () => {
    const sabha = playlists.create('Sabha, 4 Nov 2026', null, false) ?? '';
    simpleOne = sabha;
    // Pro Mode: Simple Mode's playlist is told to no one, and a picture goes to Added from Phones, as before.
    expect(files.policy()).toMatchObject({ simplePlaylist: null });
    expect(await files.arrived(sent(JPEG, 'Placeholder Pro.jpg'))).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Added from Phones”.',
    });
    expect(playlists.itemsOf(sabha)).toEqual([]);
    // Simple Mode's playlist a Repeat Slides one: a picture goes round in it; a sound cannot, so Added from Phones.
    const going = playlists.createRepeat('Placeholder going round', null) ?? '';
    simpleOne = going;
    simple = true;
    // The phone is told so, to say where a video or sound goes (alpha.15 words review).
    expect(files.policy()).toMatchObject({ simplePlaylist: 'Placeholder going round', simpleRepeats: true });
    await files.arrived(sent(Buffer.concat([JPEG, Buffer.from('r')]), 'Placeholder round.jpg'));
    expect(await files.arrived(sent(WAV, 'Placeholder tone.wav', { ext: 'wav', kind: 'audio' }))).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Added from Phones”.',
    });
    expect(playlists.itemsOf(going).map((i) => i.label)).toEqual(['Placeholder round.jpg']);
    expect(added().map((p) => p.itemCount)).toEqual([2]);
  });

  it('a Simple Mode playlist that is gone, or a folder, is never used: Added from Phones instead', async () => {
    const folder = playlists.create('Placeholder folder', null, true) ?? '';
    simpleOne = folder;
    simple = true;
    expect(files.policy()).toMatchObject({ simplePlaylist: null });
    expect(await files.arrived(sent(JPEG, 'Placeholder lost.jpg'))).toEqual({
      ok: true,
      message: 'Added to Drashti, in Media and the playlist “Added from Phones”.',
    });
  });
});

describe('what the network is told', () => {
  it('the switch, the size limit, 2 GB kept free, and slower on air; told when the stream goes on or off air', async () => {
    expect(files.policy()).toEqual({
      on: true,
      maxBytes: 2 * 1024 ** 3,
      reserveBytes: 2 * 1024 ** 3,
      slowed: false,
      // Add photos (Session 55, Part 8): no playlist open.
      openPlaylist: null,
      // Question 5: Pro Mode, so no Simple Mode's playlist.
      simplePlaylist: null,
    });
    settings.set(ADD_FILES_SETTING, false);
    expect(files.policy()).toMatchObject({ on: false, maxBytes: 2 * 1024 ** 3 });
    let told = 0;
    files.watch(() => {
      told++;
    }, 10);
    onAir = true;
    await vi.waitFor(() => {
      expect(told).toBe(1);
    });
    expect(files.policy().slowed).toBe(true);
  });

  it('a new start clears what an earlier one left in the uploads folder, and turns its old switch off', () => {
    writeFileSync(join(dir, 'left-behind.part'), 'half');
    files.close();
    files = new PhoneFiles({
      db,
      settings,
      playlists,
      presentations,
      search: { update: () => undefined },
      device: () => null,
      mediaDir,
      dir,
      importFiles: standInImport,
      report: () => null,
      onAir: () => false,
      simpleMode: () => false,
      notice: () => undefined,
      changed: () => undefined,
      log: () => undefined,
    });
    expect(readdirSync(dir)).toEqual([]);
    expect(settings.get(ADD_FILES_SETTING)).toBe(false);
  });
});

describe('playlists shared with phones', () => {
  it('are those an earlier Drashti shared; a folder of playlists or a template never is', () => {
    const sunday = playlists.create('Placeholder Sunday', null, false) ?? '';
    const folder = playlists.create('Placeholder folder', null, true) ?? '';
    db.prepare(
      "INSERT INTO media (id, kind, name, path) VALUES ('clip', 'video', 'Placeholder clip.mp4', 'ab/clip.mp4')",
    ).run();
    playlists.addItems(sunday, null, [{ kind: 'media', mediaId: 'clip' }]);
    expect(files.shared()).toEqual([]);
    expect(files.sharedItems(sunday)).toBeNull();
    const template = playlists.create('Placeholder template', null, false, true) ?? '';
    for (const id of [sunday, folder, template]) setShared(id, true);
    expect(files.shared()).toEqual([
      { id: sunday, name: 'Placeholder Sunday', itemCount: 1, fromFolder: false },
    ]);
    expect(files.sharedItems(sunday)?.map((i) => i.label)).toEqual(['Placeholder clip.mp4']);
    // Deleted, it is no longer shared; brought back (Undo), it is again.
    playlists.remove([sunday]);
    expect(files.shared()).toEqual([]);
    expect(files.sharedItems(sunday)).toBeNull();
    playlists.restore([sunday]);
    expect(files.shared().map((p) => p.id)).toEqual([sunday]);
    setShared(sunday, false);
    expect(files.shared()).toEqual([]);
  });

  it('let a phone play a sound of theirs, and only while a shared playlist has it (D3)', () => {
    const sunday = playlists.create('Placeholder Sunday', null, false) ?? '';
    const other = playlists.create('Placeholder other', null, false) ?? '';
    for (const id of ['tone', 'chime'])
      db.prepare(
        `INSERT INTO media (id, kind, name, path) VALUES ('${id}', 'audio', 'Placeholder ${id}.wav', 'ab/${id}.wav')`,
      ).run();
    playlists.addItems(sunday, null, [{ kind: 'media', mediaId: 'tone' }]);
    playlists.addItems(other, null, [{ kind: 'media', mediaId: 'chime' }]);
    expect(playlists.isSharedMedia('tone')).toBe(false);
    setShared(sunday, true);
    expect(playlists.isSharedMedia('tone')).toBe(true);
    // In a playlist that is not shared, or in none.
    expect(playlists.isSharedMedia('chime')).toBe(false);
    expect(playlists.isSharedMedia('nothing')).toBe(false);
    // Its item removed (and brought back), the playlist deleted (and brought back), then no longer shared.
    const item = playlists.itemsOf(sunday)[0]?.id ?? '';
    playlists.removeItems([item]);
    expect(playlists.isSharedMedia('tone')).toBe(false);
    playlists.restoreItems([item]);
    expect(playlists.isSharedMedia('tone')).toBe(true);
    playlists.remove([sunday]);
    expect(playlists.isSharedMedia('tone')).toBe(false);
    playlists.restore([sunday]);
    expect(playlists.isSharedMedia('tone')).toBe(true);
    setShared(sunday, false);
    expect(playlists.isSharedMedia('tone')).toBe(false);
  });
});
