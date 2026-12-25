import type { OpenDialogOptions } from 'electron';
import { VIDEO_EXTENSIONS } from '../../../shared/video-and-sound/media';
import type { OperatorMode } from '../../../shared/controls/mode';
import { importableExtensions, simpleImportExtensions, SOUND_EXTENSIONS } from './scan';

const ALL_FILES = { name: 'All files', extensions: ['*'] };

/**
 * The system dialog the window's Import buttons open (library:pick-import-paths): Add files… (`files`: what this mode
 * imports), a folder, the Audio panel's sounds (Session 44), and since the owner's review (8 Dec 2026, item 6) Add a
 * video…'s "Import a new video file…" (`videos`: videos only, in either mode); the kinds are shared/library/import.ts's
 * ImportPickKind. `kind` is the window's word, unchecked: anything else is taken as `files`.
 */
export function importPickerOptions(kind: unknown, mode: OperatorMode): OpenDialogOptions {
  if (kind === 'folder')
    return { title: 'Import a folder', buttonLabel: 'Import', properties: ['openDirectory'] };
  const many = {
    buttonLabel: 'Import',
    properties: ['openFile', 'multiSelections'],
  } satisfies OpenDialogOptions;
  if (kind === 'sounds')
    return {
      title: 'Import sounds',
      ...many,
      filters: [{ name: 'Sounds (MP3, M4A, WAV and more)', extensions: SOUND_EXTENSIONS }, ALL_FILES],
    };
  if (kind === 'videos')
    return {
      title: 'Import a video',
      ...many,
      filters: [{ name: 'Videos (MP4, MOV, M4V, WebM and more)', extensions: VIDEO_EXTENSIONS }, ALL_FILES],
    };
  return {
    title: 'Import files',
    ...many,
    filters: [
      mode === 'simple'
        ? {
            name: 'Sounds, videos, pictures, PDFs and PowerPoint or Keynote decks',
            extensions: simpleImportExtensions(),
          }
        : {
            name: 'Presentations, PDFs, PowerPoint, Keynote, pictures, videos, sounds and lyrics (text or Word)',
            extensions: importableExtensions(),
          },
      ALL_FILES,
    ],
  };
}
