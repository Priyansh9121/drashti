// TEST ONLY. Six byte-exact peer packets plus the four real owned catalogues; no production import.
import consoleData from './fixtures/mount-catalogues/console.json';
import night from './fixtures/mount-catalogues/night.json';
import daylight from './fixtures/mount-catalogues/daylight.json';
import studio from './fixtures/mount-catalogues/studio.json';
import companion from './fixtures/mount-catalogues/companion-desk.json';
import video from './fixtures/mount-catalogues/video-watch.json';
import mirror from '../../shared/appearance/catalogues/mirror.json';
import slides from '../../shared/appearance/catalogues/slides-first.json';
import bigLive from '../../shared/appearance/catalogues/big-live.json';
import cues from '../../shared/appearance/catalogues/cue-list.json';
import {
  CORE_COMBINATIONS,
  DRAFT_ARRANGEMENTS,
  combinationManifest,
} from '../../shared/appearance/combination-manifest';

export const REAL_MOUNT_CATALOGUES = {
  console: consoleData,
  night,
  daylight,
  mirror,
  'slides-first': slides,
  studio,
  'big-live': bigLive,
  'cue-list': cues,
  'companion-desk': companion,
  'video-watch': video,
};
export type RealMountArrangement = keyof typeof REAL_MOUNT_CATALOGUES;
export const REAL_MOUNT_IDS = Object.keys(REAL_MOUNT_CATALOGUES) as RealMountArrangement[];

/** Absent ten are NUMERICALLY INVALID specimens, not real/app data or full20 acceptance. */
export function mountUnitInput() {
  return {
    ...Object.fromEntries(
      DRAFT_ARRANGEMENTS.map((arrangement) => [
        arrangement,
        {
          version: 3,
          status: 'draft',
          arrangement,
          defaultIds: { dark: 'black', light: 'white' },
          combinations: Array.from({ length: 100 }, (_, index) => {
            const core = CORE_COMBINATIONS[index];
            return {
              id: core?.id ?? `invalid-fixture-${index}`,
              name: core?.name ?? `Invalid fixture ${index}`,
              family: `Invalid fixture family ${index % 10}`,
              arrangement,
              base: core?.base ?? (index % 2 === 0 ? 'dark' : 'light'),
              default: index < 2,
              tokens: Object.fromEntries(
                combinationManifest(arrangement).roles.map((role) => [role, '#123456']),
              ),
            };
          }),
        },
      ]),
    ),
    ...REAL_MOUNT_CATALOGUES,
  };
}
