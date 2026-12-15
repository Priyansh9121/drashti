/**
 * The twenty bundled colour catalogues, one per approved arrangement (alpha.29). These are app data shipped inside
 * Drashti, never read from the user's folders: createMountedAppearanceService's strict provider refuses to start
 * unless all twenty are present with at least 100 combinations each. Main itself starts from the same files' texts,
 * checked by the build (bundled-catalogue-texts.ts, sc-pstart); these are them as data.
 */
import consoleCatalogue from '../../shared/appearance/catalogues/console.json';
import nightCatalogue from '../../shared/appearance/catalogues/night.json';
import daylightCatalogue from '../../shared/appearance/catalogues/daylight.json';
import mirrorCatalogue from '../../shared/appearance/catalogues/mirror.json';
import slidesFirstCatalogue from '../../shared/appearance/catalogues/slides-first.json';
import studioCatalogue from '../../shared/appearance/catalogues/studio.json';
import bigLiveCatalogue from '../../shared/appearance/catalogues/big-live.json';
import cueListCatalogue from '../../shared/appearance/catalogues/cue-list.json';
import companionDeskCatalogue from '../../shared/appearance/catalogues/companion-desk.json';
import readingDeskCatalogue from '../../shared/appearance/catalogues/reading-desk.json';
import mediaWorkbenchCatalogue from '../../shared/appearance/catalogues/media-workbench.json';
import laptopDeckCatalogue from '../../shared/appearance/catalogues/laptop-deck.json';
import lyricsDeskCatalogue from '../../shared/appearance/catalogues/lyrics-desk.json';
import videoWatchCatalogue from '../../shared/appearance/catalogues/video-watch.json';
import stageCuesCatalogue from '../../shared/appearance/catalogues/stage-cues.json';
import roomToReadCatalogue from '../../shared/appearance/catalogues/room-to-read.json';
import crossDeskCatalogue from '../../shared/appearance/catalogues/cross-desk.json';
import innerSpineCatalogue from '../../shared/appearance/catalogues/inner-spine.json';
import broadcastBridgeCatalogue from '../../shared/appearance/catalogues/broadcast-bridge.json';
import pairedBaysCatalogue from '../../shared/appearance/catalogues/paired-bays.json';
import type { DraftArrangement } from '../../shared/appearance/combination-manifest';

export const BUNDLED_CATALOGUES: Readonly<Record<DraftArrangement, unknown>> = Object.freeze({
  console: consoleCatalogue,
  night: nightCatalogue,
  daylight: daylightCatalogue,
  mirror: mirrorCatalogue,
  'slides-first': slidesFirstCatalogue,
  studio: studioCatalogue,
  'big-live': bigLiveCatalogue,
  'cue-list': cueListCatalogue,
  'companion-desk': companionDeskCatalogue,
  'reading-desk': readingDeskCatalogue,
  'media-workbench': mediaWorkbenchCatalogue,
  'laptop-deck': laptopDeckCatalogue,
  'lyrics-desk': lyricsDeskCatalogue,
  'video-watch': videoWatchCatalogue,
  'stage-cues': stageCuesCatalogue,
  'room-to-read': roomToReadCatalogue,
  'cross-desk': crossDeskCatalogue,
  'inner-spine': innerSpineCatalogue,
  'broadcast-bridge': broadcastBridgeCatalogue,
  'paired-bays': pairedBaysCatalogue,
});
