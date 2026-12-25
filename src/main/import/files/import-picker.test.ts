import { describe, expect, it } from 'vitest';
import { VIDEO_EXTENSIONS } from '../../../shared/video-and-sound/media';
import { importPickerOptions } from './import-picker';
import { importableExtensions, simpleImportExtensions, SOUND_EXTENSIONS } from './scan';

/*
 * The system dialog the window's Import buttons open (library:pick-import-paths). Since the owner's review (8 Dec 2026,
 * item 6) Add a video…'s "Import a new video file…" asks for videos only, in either mode; files, a folder and sounds
 * are as they were.
 */

const ALL_FILES = { name: 'All files', extensions: ['*'] };

describe('the import dialog', () => {
  it('Import a new video file… offers videos only (with All files), many at once, in either mode', () => {
    for (const mode of ['pro', 'simple'] as const)
      expect(importPickerOptions('videos', mode)).toEqual({
        title: 'Import a video',
        buttonLabel: 'Import',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Videos (MP4, MOV, M4V, WebM and more)', extensions: VIDEO_EXTENSIONS }, ALL_FILES],
      });
  });

  it('keeps Add files…, the folder and the Audio panel’s sounds as they were', () => {
    expect(importPickerOptions('files', 'pro')).toEqual({
      title: 'Import files',
      buttonLabel: 'Import',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Presentations, PDFs, PowerPoint, Keynote, pictures, videos, sounds and lyrics (text or Word)',
          extensions: importableExtensions(),
        },
        ALL_FILES,
      ],
    });
    expect(importPickerOptions('files', 'simple').filters).toEqual([
      {
        name: 'Sounds, videos, pictures, PDFs and PowerPoint or Keynote decks',
        extensions: simpleImportExtensions(),
      },
      ALL_FILES,
    ]);
    expect(importPickerOptions('folder', 'pro')).toEqual({
      title: 'Import a folder',
      buttonLabel: 'Import',
      properties: ['openDirectory'],
    });
    expect(importPickerOptions('sounds', 'simple')).toEqual({
      title: 'Import sounds',
      buttonLabel: 'Import',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Sounds (MP3, M4A, WAV and more)', extensions: SOUND_EXTENSIONS }, ALL_FILES],
    });
  });

  it('takes anything else as Add files… (a window cannot ask for more)', () => {
    expect(importPickerOptions('anything', 'pro')).toEqual(importPickerOptions('files', 'pro'));
  });
});
