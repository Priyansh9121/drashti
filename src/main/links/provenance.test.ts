import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { savedKind } from '../../shared/links';
import { IMAGE_EXTENSIONS } from '../../shared/media';
import { markFromInternet, zoneIdentifier } from './zone';

/*
 * X07 (security PATH-6), alpha.27: what a link saves at all (C), and Windows' mark on what it saves (B). Temporary
 * folders, placeholder names and bytes only.
 */

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-zone-'));
  made.push(dir);
  return dir;
};

describe('what a link saves (C)', () => {
  it('saves the kinds a link imports or keeps waiting, in any case', () => {
    const saved = [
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
      'pdf',
      ...IMAGE_EXTENSIONS,
    ];
    for (const ext of saved) {
      expect(savedKind(`Placeholder.${ext}`), ext).toBe(true);
      expect(savedKind(`Week 1/Placeholder.${ext.toUpperCase()}`), ext).toBe(true);
    }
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
});
