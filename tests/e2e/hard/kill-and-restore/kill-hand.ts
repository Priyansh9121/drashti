import { mkdirSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { pooledBackup } from '../../../../src/main/backup/pooled';
import { LATEST_VERSION, openDatabase } from '../../../../src/main/db/base/database';
import { PlaylistRepo } from '../../../../src/main/db/playlists/playlists';
import { PresentationRepo } from '../../../../src/main/db/library/presentations';
import { SettingsRepo } from '../../../../src/main/db/base/settings';
import { MediaStore } from '../../../../src/main/import/media/media-store';
import { removeStoppedImports } from '../../../../src/main/import/work/stopped-imports';
import { backupLibrary } from '../../../../src/main/library/backup/backup';
import { LiveStateWriter, startupRecovery } from '../../../../src/main/recovery/live-state';
import { initialEngineState } from '../../../../src/shared/engine/state';
import { chance } from '../../helpers/shows/seeded';

/*
 * alpha.31, sudden death, the small one (hard-kill-small.strict.ts bundles and runs this, and kills it): Drashti's own
 * library, media folder, backups and live state, with no window, worked by hand after hand as fast as they go. A line on
 * its output says a thing is done only once the code that saves it has returned, as Drashti itself would say it.
 * Its end comes from a thread of its own, so it comes in the middle of a write as well as between two.
 *   argv: the data folder, the folder for backups, a seed, the round, the ms to its end, from its start or once it is open
 */
const [dir = '', backups = '', seed = '1', round = '0', end = '1000', from = 'open'] = process.argv.slice(2);
const killer = new Worker(
  `const { parentPort } = require('node:worker_threads');
   parentPort.once('message', (ms) => setTimeout(() => process.kill(process.pid, 'SIGKILL'), ms));`,
  { eval: true },
);
if (from === 'start') killer.postMessage(Number(end));
const say = (what: Record<string, unknown>) => {
  const line = Buffer.from(`${JSON.stringify({ ...what, at: Date.now() })}\n`);
  // A pipe takes 64 KB at most at once, and the order of a long list is more: the rest once there is room again.
  for (let from = 0; from < line.length;)
    try {
      from += writeSync(1, line, from);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error;
    }
};
const random = chance(Number(seed) * 100_003 + Number(round));
const until = (n: number) => Math.floor(random() * n);
const soon = () => new Promise<void>((resolve) => setImmediate(resolve));

const recoveryFiles = {
  state: join(dir, 'live-state.json'),
  kept: join(dir, 'live-state.kept.json'),
  cleanMark: join(dir, 'live-state.clean'),
};
const found = startupRecovery(recoveryFiles);
const db = openDatabase(join(dir, 'drashti.sqlite'));
const mediaDir = join(dir, 'Media');
mkdirSync(mediaDir, { recursive: true });
removeStoppedImports(mediaDir, () => undefined);
const presentations = new PresentationRepo(db);
const playlists = new PlaylistRepo(db);
const settings = new SettingsRepo(db);
const store = new MediaStore(db, { dir: mediaDir, reserveBytes: 0 });
const libraryId = presentations.ensureLibrary('Default');
const list =
  playlists.tree().find((node) => node.name === 'Placeholder list')?.id ??
  playlists.createAtTop('Placeholder list');
if (from === 'open') killer.postMessage(Number(end));
say({ open: true, back: found.putBack?.slide?.slideIndex ?? null, clean: found.cleanQuit });

const writer = new LiveStateWriter(recoveryFiles);
let slide = found.putBack?.slide?.slideIndex ?? 0;
const show = () => {
  const state = initialEngineState();
  return {
    ...state,
    live: { presentationId: 'p1', slideIndex: slide, slideCount: 1e6, arrangementId: null, playlist: null },
    layers: {
      ...state.layers,
      slide: {
        presentationId: 'p1',
        slideIndex: slide,
        slide: { id: 's', elements: [] } as never,
        shownAt: Date.now(),
        notes: '',
      },
    },
  };
};
writer.start(show());

const verses = (n: number) => [
  {
    name: 'Verse',
    slides: Array.from({ length: 1 + (n % 40) }, () => ({ elements: [] })),
  },
];
const EDITS: ((n: string) => void)[] = [
  (n) => {
    const id = presentations.insert({
      libraryId,
      name: `song ${n}`,
      notes: `song ${n}`,
      groups: verses(until(40)),
    });
    say({ did: 'song', id, name: `song ${n}` });
  },
  (n) => {
    const all = presentations.list();
    const one = all[until(all.length)];
    if (!one) return;
    // Its name stays, by design: its notes tell which change it has.
    presentations.replace(one.id, {
      libraryId,
      name: one.name,
      notes: `changed ${n}`,
      groups: verses(until(40)),
    });
    say({ did: 'song', id: one.id, name: `changed ${n}` });
  },
  (n) => {
    settings.set('placeholder', n);
    say({ did: 'setting', value: n });
  },
  (n) => {
    const ids = playlists.addItems(list, null, [{ kind: 'header', label: `header ${n}` }]);
    say({ did: 'items', order: playlists.itemsOf(list).map((item) => item.id), added: ids[0] });
  },
  () => {
    const order = playlists.itemsOf(list).map((item) => item.id);
    const one = order[until(order.length)];
    if (one === undefined) return;
    playlists.moveItems(list, [one], until(order.length));
    say({ did: 'items', order: playlists.itemsOf(list).map((item) => item.id) });
  },
];

/** The hand at the keys: an edit or the next slide, one after another. */
async function hand(): Promise<void> {
  for (let n = 0; ; n++) {
    if (n % 3 === 0) {
      slide += 1;
      writer.update(show());
      say({ slide });
    } else EDITS[until(EDITS.length)]?.(`${round}-${String(n)}`);
    for (let turn = until(20); turn > 0; turn--) await soon();
  }
}
/** Files coming in, each of its own bytes. */
async function files(): Promise<void> {
  const folder = join(dir, '..', 'files');
  mkdirSync(folder, { recursive: true });
  for (let n = 0; ; n++) {
    const file = join(folder, `placeholder ${String(n % 4)}.png`);
    const bytes = Buffer.alloc(1000 + until(3_000_000), `${seed} ${round} ${String(n)} `);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
    writeFileSync(file, bytes);
    const got = await store.importFile(file, { kind: 'media', path: file });
    if (got.outcome !== 'failed') say({ did: 'media', id: got.mediaId, sha256: got.sha256 });
    else say({ failed: got.issue.message });
  }
}
/** A backup by hand, then a scheduled one, and so on. */
async function backUp(): Promise<void> {
  for (let n = 0; ; n++) {
    const now = new Date();
    try {
      if (n % 2 === 0) {
        const made = await backupLibrary(db, join(backups, 'by hand'), {
          mediaDir,
          app: '1.0',
          schema: LATEST_VERSION,
          now,
        });
        say({ did: 'backup', folder: made.folder });
      } else {
        const made = await pooledBackup(
          {
            dbFile: db.name,
            mediaDir,
            root: backups,
            keep: 3,
            app: '1.0',
            schema: LATEST_VERSION,
            now,
            reserveBytes: 0,
          },
          {
            gate: () => Promise.resolve(),
            throttle: () => Promise.resolve(),
            progress: () => undefined,
            cancelled: () => false,
            freeBytes: () => Number.MAX_SAFE_INTEGER,
          },
        );
        say({ did: 'scheduled', folder: made.folder });
      }
    } catch (error) {
      say({ failed: `backup: ${String(error)}` });
    }
  }
}
void Promise.all([hand(), files(), backUp()]);
