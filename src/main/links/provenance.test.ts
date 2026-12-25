import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { savedKind, TAKEN_KINDS, WAITING_KINDS } from '../../shared/library/links';
import { IMAGE_EXTENSIONS, SOUND_EXTENSIONS, VIDEO_EXTENSIONS } from '../../shared/video-and-sound/media';
import { importableExtensions, simpleImportExtensions } from '../import/files/scan';
import { markFromInternet, zoneIdentifier } from './zone';

/*
 * X07 (security PATH-6), alpha.27: what a link saves at all (C), and Windows' mark on what it saves (B). Temporary
 * folders, placeholder names and bytes only.
 */

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-zone-'));
  made.push(dir);
  return dir;
};

/** A file under folders nested in temp() until its full path is over 300 characters (t33long), each name short of 255. */
function longFile(): string {
  let dir = temp();
  while (dir.length <= 300) {
    dir = join(dir, 'Placeholder folder with a long name');
    mkdirSync(dir);
  }
  const file = join(dir, 'Placeholder clip.mp4');
  writeFileSync(file, 'placeholder bytes');
  return file;
}

/**
 * What a link saves, written out (hardening N1): the 33 kinds the lead ruled for alpha.27. Not built from Drashti's
 * own lists (IMAGE_EXTENSIONS and the rest belong to Import…), so a kind added there never widens what a link writes
 * until this list changes too, in review.
 */
const LINK_SAVES = [
  // Taken: PowerPoint, MP4, and the nine sounds.
  'pptx',
  'mp4',
  'mp3',
  'm4a',
  'aac',
  'wav',
  'aif',
  'aiff',
  'flac',
  'ogg',
  'opus',
  // Kept waiting: PDFs and pictures.
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'gif',
  'bmp',
  'tif',
  'tiff',
  'heic',
  'heif',
  'webp',
  'avif',
  'jfif',
  'jpe',
  'pjpeg',
  'pjp',
  'apng',
  'ico',
  'tga',
  'psd',
  'jp2',
  'j2k',
];

describe('what a link saves (C)', () => {
  it('saves the 33 kinds a link imports or keeps waiting, in any case', () => {
    expect(LINK_SAVES).toHaveLength(33);
    expect(new Set(LINK_SAVES).size).toBe(33);
    for (const ext of LINK_SAVES) {
      expect(savedKind(`Placeholder.${ext}`), ext).toBe(true);
      expect(savedKind(`Week 1/Placeholder.${ext.toUpperCase()}`), ext).toBe(true);
    }
  });

  it('saves nothing more: no kind Drashti knows elsewhere, or a likely next one, unless the list above has it', () => {
    const known = new Set([
      ...IMAGE_EXTENSIONS,
      ...VIDEO_EXTENSIONS,
      ...SOUND_EXTENSIONS,
      ...importableExtensions(),
      ...simpleImportExtensions(),
      // Pictures and documents Import… might take one day (hardening N1: some carry code or have had parser bugs).
      ...[
        'ani',
        'cur',
        'eps',
        'ps',
        'ai',
        'svg',
        'svgz',
        'jxl',
        'dng',
        'raw',
        'cr2',
        'nef',
        'arw',
        'exr',
        'hdr',
      ],
      ...[
        'emf',
        'wmf',
        'xps',
        'oxps',
        'rtf',
        'odp',
        'pps',
        'ppsx',
        'potx',
        'pptm',
        'ppsm',
        'm3u',
        'm3u8',
        'srt',
      ],
    ]);
    const saved = [...known].filter((ext) => savedKind(`Placeholder.${ext}`)).sort();
    expect(saved).toEqual([...LINK_SAVES].sort());
  });

  it('saves no program, script, shortcut, macro document or other kind', () => {
    const refused = [
      'exe',
      'msi',
      'bat',
      'cmd',
      'com',
      'scr',
      'ps1',
      'js',
      'vbs',
      'hta',
      'lnk',
      'url',
      'command',
      'app',
      'pkg',
      'dmg',
      'terminal',
      'pptm',
      'ppt',
      'key',
      'docx',
      'txt',
      'mov',
      'm4v',
      'zip',
      'html',
      'svg',
    ];
    for (const ext of refused) expect(savedKind(`Placeholder.${ext}`), ext).toBe(false);
    expect(savedKind('Placeholder')).toBe(false);
    expect(savedKind('Placeholder.pdf.exe')).toBe(false);
    expect(savedKind('Placeholder.mp4.lnk')).toBe(false);
  });

  it('reads the lists takenKind and waitingKind keep, so a kind added to either and named nowhere else is seen (U20)', () => {
    // ui3's provenance record: a kind added to takenKind that no Drashti list names passed the case above.
    expect(TAKEN_KINDS, 'takenKind keeps its kinds in TAKEN_KINDS').toBeInstanceOf(Map);
    expect(WAITING_KINDS, 'waitingKind keeps its kinds in WAITING_KINDS').toBeInstanceOf(Array);
    const listed = [...TAKEN_KINDS.keys(), ...WAITING_KINDS];
    expect([...listed].sort()).toEqual([...LINK_SAVES].sort());
    for (const ext of listed) expect(savedKind(`Placeholder.${ext}`), ext).toBe(true);
    // However a kind were added (a branch beside the lists), none of letters and digits up to four long is saved
    // unless LINK_SAVES has it.
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const allowed = new Set(LINK_SAVES);
    const stray: string[] = [];
    const sweep = (ext: string) => {
      if (ext !== '' && savedKind(`Placeholder.${ext}`) && !allowed.has(ext)) stray.push(ext);
      if (ext.length < 4) for (const c of chars) sweep(`${ext}${c}`);
    };
    sweep('');
    expect(stray).toEqual([]);
  });
});

describe('Windows’ mark on a link’s files (B)', () => {
  it('is zone 3 and nothing more: no address, as a link can carry a token', () => {
    expect(zoneIdentifier()).toBe('[ZoneTransfer]\r\nZoneId=3\r\n');
    expect(zoneIdentifier()).not.toMatch(/HostUrl|ReferrerUrl|http/iu);
  });

  it('is written on Windows only, into the file’s Zone.Identifier stream', async () => {
    const write = vi.fn(() => Promise.resolve());
    expect(await markFromInternet('/placeholder/clip.mp4', { platform: 'darwin', write })).toBe(false);
    expect(await markFromInternet('/placeholder/clip.mp4', { platform: 'linux', write })).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(await markFromInternet('C:\\Placeholder\\clip.mp4', { platform: 'win32', write })).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      'C:\\Placeholder\\clip.mp4:Zone.Identifier',
      '[ZoneTransfer]\r\nZoneId=3\r\n',
    );
  });

  it('never fails the save: a disk without streams refuses the mark, and that is all', async () => {
    const write = () =>
      Promise.reject(Object.assign(new Error('Placeholder: no streams on this disk'), { code: 'EINVAL' }));
    await expect(markFromInternet('E:\\Placeholder\\clip.mp4', { platform: 'win32', write })).resolves.toBe(
      false,
    );
  });

  it('writes nothing beside the file on this computer unless it is Windows', async () => {
    const dir = temp();
    const file = join(dir, 'Placeholder clip.mp4');
    writeFileSync(file, 'placeholder bytes');
    expect(await markFromInternet(file)).toBe(process.platform === 'win32');
    // A Mac takes a colon in a name: a mark written there would be a second file. There is none.
    expect(readdirSync(dir)).toEqual(['Placeholder clip.mp4']);
    expect(readFileSync(file, 'utf8')).toBe('placeholder bytes');
  });

  it.runIf(process.platform === 'win32')('is read back from a real file on Windows (NTFS)', async () => {
    const dir = temp();
    const file = join(dir, 'Placeholder clip.mp4');
    writeFileSync(file, 'placeholder bytes');
    expect(await markFromInternet(file)).toBe(true);
    expect(readFileSync(`${file}:Zone.Identifier`, 'utf8')).toBe(zoneIdentifier());
    expect(readFileSync(file, 'utf8')).toBe('placeholder bytes');
  });

  // G7b (t33long): the mark's failures are swallowed by design ("never fails a save"), so a path Windows' old limit
  // (260 characters) refused would leave a file from the internet unmarked, in silence. Node's fs reaches past it.
  it('makes a file whose full path is over 260 characters, on every computer (the next row’s own guard)', () => {
    const file = longFile();
    expect(file.length).toBeGreaterThan(260);
    expect(readFileSync(file, 'utf8')).toBe('placeholder bytes');
  });

  it.runIf(process.platform === 'win32')(
    'is written and read back on a path over 260 characters on Windows (NTFS)',
    async () => {
      const file = longFile();
      expect(file.length).toBeGreaterThan(260);
      expect(await markFromInternet(file)).toBe(true);
      expect(readFileSync(`${file}:Zone.Identifier`, 'utf8')).toBe(zoneIdentifier());
      expect(readFileSync(file, 'utf8')).toBe('placeholder bytes');
    },
  );
});
