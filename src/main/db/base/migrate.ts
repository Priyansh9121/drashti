import type Database from 'better-sqlite3';
import { up as core } from '../migrations/001-core';
import { up as imports } from '../migrations/002-imports';
import { up as removal } from '../migrations/003-removal';
import { up as slideCues } from '../migrations/004-slide-cues';
import { up as list } from '../migrations/005-list';
import { up as playable } from '../migrations/006-playable';
import { up as arrangements } from '../migrations/007-arrangements';
import { up as playlistEdits } from '../migrations/008-playlists';
import { up as search } from '../migrations/009-search';
import { up as slideEditor } from '../migrations/010-slide-editor';
import { before as kirtanLibraryData, up as kirtanLibrary } from '../migrations/011-kirtan-library';
import { up as screenLanguages } from '../migrations/012-screen-languages';
import { up as searchDetails } from '../migrations/013-search-details';
import { up as templates } from '../migrations/014-templates';
import { up as listedKirtans } from '../migrations/015-listed-kirtans';
import { up as streaming } from '../migrations/016-streaming';
import { up as conversions } from '../migrations/017-conversions';
import { up as network } from '../migrations/018-network';
import { up as announcements } from '../migrations/019-announcements';
import { before as looksData, up as looks } from '../migrations/020-looks';
import { up as stageLayouts } from '../migrations/021-stage-layouts';
import { up as masks } from '../migrations/022-masks';
import { up as keyFill } from '../migrations/023-key-fill';
import { up as macros } from '../migrations/024-macros';
import { up as shastra } from '../migrations/025-shastra';
import { up as timerCues } from '../migrations/026-timer-cues';
import { up as arti } from '../migrations/027-arti';
import { up as calendar } from '../migrations/028-calendar';
import { up as idle } from '../migrations/029-idle';
import { up as nodes } from '../migrations/030-nodes';
import { up as openedPlaylists } from '../migrations/031-opened-playlists';
import { up as macroSchedules } from '../migrations/032-macro-schedules';
import { up as audioPlaylists } from '../migrations/033-audio-playlists';
import { up as playbackMarkers } from '../migrations/034-playback-markers';
import { up as pictures } from '../migrations/035-pictures';
import { up as deletingMedia } from '../migrations/036-deleting-media';
import { up as deckPages } from '../migrations/037-deck-pages';
import { up as playlistKinds } from '../migrations/038-playlist-kinds';
import { up as pictureLooks } from '../migrations/039-picture-looks';
import { up as builtinThemes } from '../migrations/040-builtin-themes';
import { up as streamPlaces } from '../migrations/041-stream-places';
import { up as dropFolder } from '../migrations/042-drop-folder';
import { up as darken } from '../migrations/043-darken';
import { up as contentRev } from '../migrations/044-content-rev';
import { up as lowerThirds } from '../migrations/045-lower-thirds';
import { up as timerElements } from '../migrations/046-timer-elements';
import { up as inputItems } from '../migrations/047-input-items';
import { up as phoneFiles } from '../migrations/048-phone-files';
import { up as deckSlides } from '../migrations/049-deck-slides';
import { up as wallpapers } from '../migrations/050-wallpapers';
import { up as evenLoudness } from '../migrations/051-even-loudness';
import { up as ownOrder } from '../migrations/055-own-order';
import { up as editorGuides } from '../migrations/056-editor-guides';
import { up as editorDesign } from '../migrations/057-editor-design';
import { up as documentOriginals } from '../migrations/062-document-originals';
import { up as documentPages } from '../migrations/063-document-pages';
import { up as pageSize } from '../migrations/064-page-size';
import { up as originalLocations } from '../migrations/065-original-locations';
import { up as captions } from '../migrations/066-captions';
import { up as aiSabhas } from '../migrations/068-ai-sabhas';
import { up as sanskritCaptions } from '../migrations/069-sanskrit-captions';
import { up as trimmedVideos } from '../migrations/072-trimmed-videos';
import { up as soundTrimUndo } from '../migrations/082-sound-trim-undo';
import { up as kirtanBundleReports } from '../migrations/083-kirtan-bundle-reports';
import { up as videoCaptions } from '../migrations/084-video-captions';
import { up as screenGeometry } from '../migrations/085-screen-geometry';
import { up as mediaReadBy } from '../migrations/086-media-read-by';
import { up as playlistPlayOrder } from '../migrations/087-playlist-play-order';
import { up as mediaHistory } from '../migrations/088-media-history';
import { up as mediaPlaybackSettings } from '../migrations/089-media-playback-settings';
import { up as videoEdits } from '../migrations/090-video-edits';
import { up as captionWords } from '../migrations/091-caption-words';
import { up as pdfPageCrops } from '../migrations/092-pdf-page-crops';
import { up as captionLanguage } from '../migrations/093-caption-language';
import { up as captionCleanWords } from '../migrations/094-caption-clean-words';
import { up as announcementsOut } from '../migrations/095-announcements-out';
import { up as rowTrimPoints } from '../migrations/096-row-trim-points';
import { plural } from '../../../shared/words/text';

export interface Migration {
  version: number;
  name: string;
  up: string;
  /** Data that must be moved in code before `up` runs (same transaction). */
  before?: (db: Database.Database) => void;
  /**
   * `up` rebuilds a table other tables refer to (SQLite's way to change a
   * column's CHECK or drop a referenced column): foreign keys are off while
   * it runs, so dropping the old table cannot cascade, and every reference
   * is checked before it commits.
   */
  rebuildsTable?: boolean;
}

/** All migrations, oldest first. Never edit a released one; add a new one. */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'core model', up: core },
  { version: 2, name: 'imports', up: imports },
  { version: 3, name: 'removal', up: removal },
  { version: 4, name: 'slide cues', up: slideCues },
  { version: 5, name: 'cheap library list', up: list },
  { version: 6, name: 'playable media', up: playable },
  { version: 7, name: 'arrangements set the order', up: arrangements },
  { version: 8, name: 'playlists the operator edits', up: playlistEdits },
  { version: 9, name: 'search', up: search },
  { version: 10, name: 'the slide editor', up: slideEditor },
  { version: 11, name: 'the kirtan library', up: kirtanLibrary, before: kirtanLibraryData },
  { version: 12, name: 'languages per screen group', up: screenLanguages },
  { version: 13, name: 'search by kirtan details', up: searchDetails },
  { version: 14, name: 'sabha templates', up: templates },
  { version: 15, name: 'kirtan details on the library list', up: listedKirtans },
  { version: 16, name: 'streaming', up: streaming },
  { version: 17, name: 'converting media', up: conversions },
  { version: 18, name: 'the local network', up: network },
  { version: 19, name: 'announcements from phones', up: announcements },
  { version: 20, name: 'looks', up: looks, before: looksData, rebuildsTable: true },
  { version: 21, name: 'stage layouts', up: stageLayouts },
  { version: 22, name: 'masks', up: masks },
  { version: 23, name: 'key and fill outputs', up: keyFill },
  { version: 24, name: 'macros', up: macros },
  { version: 25, name: 'the Shastra module', up: shastra, rebuildsTable: true },
  { version: 26, name: 'timers in sabha templates', up: timerCues },
  { version: 27, name: 'the arti at its time', up: arti },
  { version: 28, name: 'Samvat and tithi', up: calendar },
  { version: 29, name: 'the idle rotation', up: idle },
  { version: 30, name: 'output nodes', up: nodes },
  { version: 31, name: 'opened playlists count for nodes', up: openedPlaylists },
  { version: 32, name: 'scheduled macros', up: macroSchedules },
  { version: 33, name: 'audio playlists', up: audioPlaylists },
  { version: 34, name: 'playback markers', up: playbackMarkers },
  { version: 35, name: 'PDF, PowerPoint and Keynote as pictures', up: pictures, rebuildsTable: true },
  { version: 36, name: 'deleting media and music with Undo', up: deletingMedia },
  { version: 37, name: 'a deck’s pages out of the Media list', up: deckPages },
  { version: 38, name: 'smart and repeat playlists', up: playlistKinds },
  { version: 39, name: 'picture looks', up: pictureLooks },
  { version: 40, name: 'built-in themes', up: builtinThemes },
  { version: 41, name: 'several platforms at once', up: streamPlaces, rebuildsTable: true },
  { version: 42, name: 'the drop folder', up: dropFolder },
  { version: 43, name: 'darkening behind the words', up: darken },
  { version: 44, name: 'content revision', up: contentRev },
  { version: 45, name: 'lower thirds', up: lowerThirds },
  { version: 46, name: 'timers on slides', up: timerElements },
  { version: 47, name: 'video inputs in playlists', up: inputItems },
  { version: 48, name: 'files between Drashti and its phones', up: phoneFiles },
  { version: 49, name: 'a deck shown as it was', up: deckSlides },
  { version: 50, name: 'wallpapers, and what a video row does when it ends', up: wallpapers },
  { version: 51, name: 'even loudness', up: evenLoudness },
  { version: 55, name: 'a playlist’s own order of a presentation’s slides', up: ownOrder },
  { version: 56, name: 'the slide editor’s guides', up: editorGuides },
  { version: 57, name: 'the slide editor’s master and design', up: editorDesign },
  { version: 62, name: 'immutable document originals', up: documentOriginals },
  { version: 63, name: 'document page identity and geometry', up: documentPages },
  { version: 64, name: 'independent native page size', up: pageSize },
  { version: 65, name: 'original document source locations', up: originalLocations },
  { version: 66, name: 'live captions', up: captions },
  // 067 is unused; preserve each part’s allocated migration numbers.
  { version: 68, name: 'approved AI sabha suggestions', up: aiSabhas },
  { version: 69, name: 'Sanskrit captions', up: sanskritCaptions },
  { version: 72, name: 'trimmed videos and their originals', up: trimmedVideos },
  // 070, 071 and 073–081 are void (Session 57's parts never used theirs). A library at 82 never runs a lower number,
  // so none of them can be added now: the next migration is 083.
  { version: 82, name: 'keep playlist resets through sound trim Undo', up: soundTrimUndo },
  { version: 83, name: 'kirtan bundle import reports', up: kirtanBundleReports, rebuildsTable: true },
  { version: 84, name: 'video captions', up: videoCaptions },
  { version: 85, name: 'screen geometry: output scaling, corner-pin and edge blend', up: screenGeometry },
  { version: 86, name: 'media read by FFmpeg (the idle sweep)', up: mediaReadBy },
  { version: 87, name: 'playlist playback order', up: playlistPlayOrder },
  { version: 88, name: 'media plays: counts, last played, where to resume', up: mediaHistory },
  { version: 89, name: 'media playback settings: tone and delays', up: mediaPlaybackSettings },
  { version: 90, name: 'video edit recipes and immutable prepared copies', up: videoEdits },
  { version: 91, name: 'caption words', up: captionWords },
  { version: 92, name: 'PDF page crops', up: pdfPageCrops },
  { version: 93, name: 'captions in another language', up: captionLanguage },
  { version: 94, name: 'words left out of captions', up: captionCleanWords },
  { version: 95, name: 'announcements from phones taken out', up: announcementsOut },
  { version: 96, name: 'a playlist video’s own start and end on its row', up: rowTrimPoints },
];

export const LATEST_VERSION = Math.max(...MIGRATIONS.map((m) => m.version));

export function schemaVersion(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number;
}

/**
 * Bring the database up to the latest version, one transaction per
 * migration. Refuses a database written by a newer Drashti. `last` runs in the
 * last pending migration's transaction, so what it writes commits with that
 * migration or not at all (openDatabase's note of the upgrade).
 */
export function migrate(
  db: Database.Database,
  migrations: readonly Migration[] = MIGRATIONS,
  last?: (db: Database.Database) => void,
): { from: number; to: number } {
  const from = schemaVersion(db);
  const latest = Math.max(0, ...migrations.map((m) => m.version));
  if (from > latest) {
    throw new Error(
      `This database was written by a newer Drashti (schema ${from}; this version knows ${latest}).`,
    );
  }
  const pending = migrations.filter((m) => m.version > from).sort((a, b) => a.version - b.version);
  const final = pending.at(-1);
  for (const m of pending) {
    // The pragma does nothing inside a transaction, so it is set around it.
    const keys = db.pragma('foreign_keys', { simple: true }) as number;
    if (m.rebuildsTable) db.pragma('foreign_keys = OFF');
    try {
      db.transaction(() => {
        m.before?.(db);
        db.exec(m.up);
        if (m.rebuildsTable) {
          const broken = db.pragma('foreign_key_check') as unknown[];
          if (broken.length > 0)
            throw new Error(
              `Migration ${m.version} would leave ${plural(broken.length, 'broken reference')}.`,
            );
        }
        db.pragma(`user_version = ${m.version}`);
        if (m === final) last?.(db);
      })();
    } finally {
      if (m.rebuildsTable) db.pragma(`foreign_keys = ${keys === 1 ? 'ON' : 'OFF'}`);
    }
  }
  return { from, to: schemaVersion(db) };
}
