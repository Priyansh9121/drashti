import Database from 'better-sqlite3';
import { existsSync, mkdirSync, openSync, readdirSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { LATEST_VERSION, openDatabase } from '../../../../src/main/db/base/database';
import { PresentationRepo } from '../../../../src/main/db/library/presentations';
import { MediaStore } from '../../../../src/main/import/media/media-store';
import { removeStoppedImports } from '../../../../src/main/import/work/stopped-imports';
import {
  applyPendingRestore,
  backupLibrary,
  checkBackup,
  LIBRARY_FILE,
  requestRestore,
  restoreNotShown,
  restoreSettled,
  rollBackRestore,
} from '../../../../src/main/library/backup/backup';
import { chance } from '../../helpers/shows/seeded';

/*
 * alpha.31, sudden death in the middle of a restore (hard-kill-restore.strict.ts bundles and runs this, and kills
 * it): a start of Drashti as index.ts has it, with no window. It carries out what was asked for, opens the library, now
 * and then finds that the restored one is of no use and goes back, else works a little, asks for the next restore and
 * ends, as Drashti restarts then. A line says a thing is done only once the code that does it has returned; it goes to a
 * file, as what a pipe still held when its end was killed is lost.
 *   argv: the data folder, a folder for backups by hand, a seed, the round, the file for the lines
 */
const [dir = '', backups = '', seed = '1', round = '0', told = ''] = process.argv.slice(2);
const lines = openSync(told, 'w');
const say = (what: Record<string, unknown>) => {
  writeSync(lines, `${JSON.stringify(what)}\n`);
};
const random = chance(Number(seed) * 100_003 + Number(round));
const until = (n: number) => Math.floor(random() * n);
const file = join(dir, LIBRARY_FILE);

async function start(): Promise<void> {
  const outcome = applyPendingRestore(dir, { schema: LATEST_VERSION, app: '1.0', now: new Date() });
  const restored = outcome.restored ? outcome : outcome.code ? null : restoreNotShown(dir);
  say({
    start: outcome.restored ? 'restored' : (outcome.code ?? (restored ? 'restored before' : 'ordinary')),
    message: outcome.restored ? null : outcome.message,
    library: existsSync(file),
  });
  const db = openDatabase(file);
  const presentations = new PresentationRepo(db);
  const names = () =>
    presentations
      .list()
      .map((p) => p.name)
      .sort();
  say({ open: names() });
  if (restored?.restored && random() < 0.35) {
    db.close();
    say({ goingBack: true });
    const back = rollBackRestore(dir, restored.keptIn, { now: new Date() });
    say(back.ok ? { back: true, but: back.but ?? null } : { refused: back.message });
    return;
  }
  restoreSettled(dir);
  say({ settled: true });
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir, { recursive: true });
  removeStoppedImports(mediaDir, () => undefined);
  const store = new MediaStore(db, { dir: mediaDir, reserveBytes: 0 });
  const libraryId = presentations.ensureLibrary('Default');
  for (let n = 1 + until(3); n > 0; n--) {
    const name = `song ${round}-${String(n)}`;
    say({ adding: name });
    presentations.insert({ libraryId, name, groups: [{ name: 'Verse', slides: [{ elements: [] }] }] });
    say({ added: name });
    const picture = join(dir, '..', 'placeholder.png');
    const bytes = Buffer.alloc(1000 + until(400_000), `${seed} ${round} ${String(n)} `);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
    writeFileSync(picture, bytes);
    const got = await store.importFile(picture, { kind: 'media', path: picture });
    if (got.outcome === 'failed') say({ refused: got.issue.message });
  }
  if (random() < 0.15 || readdirSync(backups).length === 0) {
    const options = { mediaDir, app: '1.0', schema: LATEST_VERSION, now: new Date() };
    await backupLibrary(db, backups, options);
  }
  // Any backup with its media there is: one by hand, or a library kept from before an earlier restore. (A restore killed
  // while it copied leaves a kept library without: its media never left the data folder.)
  const kept = join(dir, 'Backups');
  const whole = [backups, ...(existsSync(kept) ? [kept] : [])]
    .flatMap((at) => readdirSync(at).map((name) => join(at, name)))
    .filter((folder) => {
      const its = checkBackup(folder, LATEST_VERSION);
      return its.ok && its.media;
    })
    .sort();
  const target = whole[until(whole.length)] ?? '';
  // Read alone: a backup is never written to.
  const other = new Database(join(target, LIBRARY_FILE), { readonly: true });
  const its = (other.prepare('SELECT name FROM presentations').pluck().all() as string[]).sort();
  other.close();
  say({ asking: target, its });
  requestRestore(dir, target);
  db.close();
  say({ asked: true });
}
void start().then(
  () => process.exit(0),
  (error: unknown) => {
    say({ failed: String(error) });
    process.exit(1);
  },
);
