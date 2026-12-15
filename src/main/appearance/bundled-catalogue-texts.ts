/**
 * The twenty bundled colour catalogues as Main starts with them (sc-pstart, alpha.29): each arrangement's JSON text, as
 * the build checked it, compacted (electron.vite.config.ts, checkedCatalogues). Main hands them with the build's digest
 * to createBundledAppearanceService (catalogue-texts.ts says how it reads them). They are the same files
 * bundled-catalogues.ts imports as data; these are app data shipped inside Drashti, never read from the user's folders.
 */
import consoleText from '../../shared/appearance/catalogues/console.json?raw';
import nightText from '../../shared/appearance/catalogues/night.json?raw';
import daylightText from '../../shared/appearance/catalogues/daylight.json?raw';
import mirrorText from '../../shared/appearance/catalogues/mirror.json?raw';
import slidesFirstText from '../../shared/appearance/catalogues/slides-first.json?raw';
import studioText from '../../shared/appearance/catalogues/studio.json?raw';
import bigLiveText from '../../shared/appearance/catalogues/big-live.json?raw';
import cueListText from '../../shared/appearance/catalogues/cue-list.json?raw';
import companionDeskText from '../../shared/appearance/catalogues/companion-desk.json?raw';
import readingDeskText from '../../shared/appearance/catalogues/reading-desk.json?raw';
import mediaWorkbenchText from '../../shared/appearance/catalogues/media-workbench.json?raw';
import laptopDeckText from '../../shared/appearance/catalogues/laptop-deck.json?raw';
import lyricsDeskText from '../../shared/appearance/catalogues/lyrics-desk.json?raw';
import videoWatchText from '../../shared/appearance/catalogues/video-watch.json?raw';
import stageCuesText from '../../shared/appearance/catalogues/stage-cues.json?raw';
import roomToReadText from '../../shared/appearance/catalogues/room-to-read.json?raw';
import crossDeskText from '../../shared/appearance/catalogues/cross-desk.json?raw';
import innerSpineText from '../../shared/appearance/catalogues/inner-spine.json?raw';
import broadcastBridgeText from '../../shared/appearance/catalogues/broadcast-bridge.json?raw';
import pairedBaysText from '../../shared/appearance/catalogues/paired-bays.json?raw';
import type { DraftArrangement } from '../../shared/appearance/combination-manifest';

export const BUNDLED_CATALOGUE_TEXTS: Readonly<Record<DraftArrangement, string>> = Object.freeze({
  console: consoleText,
  night: nightText,
  daylight: daylightText,
  mirror: mirrorText,
  'slides-first': slidesFirstText,
  studio: studioText,
  'big-live': bigLiveText,
  'cue-list': cueListText,
  'companion-desk': companionDeskText,
  'reading-desk': readingDeskText,
  'media-workbench': mediaWorkbenchText,
  'laptop-deck': laptopDeckText,
  'lyrics-desk': lyricsDeskText,
  'video-watch': videoWatchText,
  'stage-cues': stageCuesText,
  'room-to-read': roomToReadText,
  'cross-desk': crossDeskText,
  'inner-spine': innerSpineText,
  'broadcast-bridge': broadcastBridgeText,
  'paired-bays': pairedBaysText,
});

/** The build's digest of these texts, put in by electron.vite.config.ts once its check accepted them; else null. */
declare const __DRASHTI_CHECKED_CATALOGUES__: string | null | undefined;
export const BUILD_CHECKED_CATALOGUES: string | null =
  typeof __DRASHTI_CHECKED_CATALOGUES__ === 'string' ? __DRASHTI_CHECKED_CATALOGUES__ : null;
