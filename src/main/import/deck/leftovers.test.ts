import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  clearDeckLeftovers,
  dropOfficeCopy,
  makeWorkFolder,
  OfficeCopies,
  officeCopiesFile,
} from './leftovers';

/*
 * What a deck's import left behind when Drashti stopped in the middle (Session 54, C review): the copies in
 * PowerPoint's own folder (Office's Drashti/convert-*) and the import's work folders (drashti-pictures-*), cleared
 * at the next start; nothing else of those folders.
 *
 * PowerPoint's folder is another app's, and macOS asks the operator each time Drashti reads it (Session 56): a start
 * touches it only for the copies Drashti's own record names (an import cut short), by name, never listing it. On a
 * Mac a folder keeps when it was last read, which shows a listing.
 *
 * alpha.28 (the owner: "Never open them"): a Mac never hands PowerPoint a copy now, so no import makes one; the start
 * still clears those an earlier version left there, as its record names them.
 */

const dir = mkdtempSync(join(tmpdir(), 'drashti-deck-leftovers-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A folder last read two days ago (and changed since): a listing of it shows as a new time on a Mac. */
function lastReadLongAgo(folder: string): number {
  utimesSync(folder, new Date(Date.now() - 2 * 86_400_000), new Date());
  return statSync(folder).atimeMs;
}
const lastRead = (folder: string) => statSync(folder).atimeMs;

/** The number of a process that no longer runs: an import cut short made these folders. */
const ENDED = 999_999_999;
const DECK = `drashti-pictures-${String(ENDED)}-XyZ789`;

let made = 0;
/**
 * A data folder; PowerPoint's folder, with a copy not in Drashti's record and a folder of someone else's; and a
 * temporary folder with a deck's work folder and one of another kind. Each thing done in PowerPoint's folder is counted.
 */
function places() {
  const at = join(dir, String(++made));
  const userData = join(at, 'Data');
  const office = join(at, 'Office Drashti');
  const temp = join(at, 'Temp');
  for (const d of [
    userData,
    join(office, 'convert-NotOurs'),
    join(office, 'Placeholder kept'),
    join(temp, DECK, 'bake-1'),
    join(temp, 'drashti-snapshot-Kept'),
  ])
    mkdirSync(d, { recursive: true });
  writeFileSync(join(temp, DECK, 'bake-1', 'movie.mov'), 'placeholder');
  const touched: string[] = [];
  return {
    userData,
    office,
    temp,
    copies: new OfficeCopies(officeCopiesFile(userData)),
    touched,
    touch: (path: string) => {
      touched.push(path);
    },
  };
}

describe('a deck’s leftovers at the start', () => {
  it('leave PowerPoint’s folder alone when Drashti’s record names no copy (a start after a quit), and clear its own temporary work folders', async () => {
    const p = places();
    const before = lastReadLongAgo(p.office);
    const cleared = await clearDeckLeftovers({
      copies: p.copies,
      office: p.office,
      temp: p.temp,
      touched: p.touch,
    });
    expect(p.touched).toEqual([]);
    if (process.platform === 'darwin') expect(lastRead(p.office)).toBe(before);
    expect(existsSync(join(p.office, 'convert-NotOurs'))).toBe(true);
    expect(existsSync(join(p.temp, DECK))).toBe(false);
    expect(existsSync(join(p.temp, 'drashti-snapshot-Kept'))).toBe(true);
    expect(cleared).toBe(1);
  });

  it('clear only the copies the record names, by name, and forget them: the next start leaves the folder alone', async () => {
    const p = places();
    const left = join(p.office, 'convert-AbC123');
    mkdirSync(left);
    writeFileSync(join(left, 'Placeholder (Drashti copy 1234).pptx'), 'placeholder');
    // Written down and already gone: no trouble. Written down and not a copy's folder in PowerPoint's (the record
    // is Drashti's own, but never trusted to name anything else): forgotten, never touched.
    const gone = join(p.office, 'convert-Gone99');
    const elsewhere = join(p.temp, 'drashti-snapshot-Kept');
    const notACopy = join(p.office, 'Placeholder kept');
    for (const folder of [left, gone, elsewhere, notACopy]) p.copies.add(folder);
    const before = lastReadLongAgo(p.office);
    const cleared = await clearDeckLeftovers({
      copies: p.copies,
      office: p.office,
      temp: p.temp,
      touched: p.touch,
    });
    expect(p.touched).toEqual([left, gone]);
    expect(existsSync(left)).toBe(false);
    expect(existsSync(join(p.office, 'convert-NotOurs'))).toBe(true);
    expect(existsSync(notACopy)).toBe(true);
    expect(existsSync(elsewhere)).toBe(true);
    expect(existsSync(officeCopiesFile(p.userData))).toBe(false);
    if (process.platform === 'darwin') expect(lastRead(p.office)).toBe(before);
    // The two copies, and the temporary work folder.
    expect(cleared).toBe(3);

    p.touched.length = 0;
    await clearDeckLeftovers({ copies: p.copies, office: p.office, temp: p.temp, touched: p.touch });
    expect(p.touched).toEqual([]);
    expect(existsSync(join(p.office, 'convert-NotOurs'))).toBe(true);
  });

  it('read the record as they begin: a copy written down meanwhile stays as it is', async () => {
    const p = places();
    const left = join(p.office, 'convert-Left01');
    mkdirSync(left);
    p.copies.add(left);
    const clearing = clearDeckLeftovers({
      copies: p.copies,
      office: p.office,
      temp: p.temp,
      touched: p.touch,
    });
    // A copy written down, and its folder made, as the clearing goes on.
    const live = join(p.office, 'convert-Live02');
    p.copies.add(live);
    mkdirSync(live);
    await clearing;
    expect(existsSync(left)).toBe(false);
    expect(existsSync(live)).toBe(true);
    expect(p.copies.list()).toEqual([live]);
  });

  it('are no trouble when there is no record, or it cannot be read', async () => {
    const p = places();
    writeFileSync(officeCopiesFile(p.userData), '{ not a record');
    expect(p.copies.list()).toEqual([]);
    await clearDeckLeftovers({ copies: p.copies, office: p.office, temp: p.temp, touched: p.touch });
    expect(p.touched).toEqual([]);
    expect(existsSync(join(p.office, 'convert-NotOurs'))).toBe(true);
    // Folders that are not there are no trouble.
    expect(await clearDeckLeftovers({ office: join(dir, 'none'), temp: join(dir, 'none either') })).toBe(0);
  });
});

describe('an earlier version’s copies in PowerPoint’s folder', () => {
  it('are removed and then forgotten, the record going with the last of them', async () => {
    const p = places();
    const copies = new OfficeCopies(officeCopiesFile(p.userData));
    const inside = join(p.office, 'convert-Old001');
    const second = join(p.office, 'convert-Old002');
    for (const folder of [inside, second]) {
      copies.add(folder);
      mkdirSync(folder);
    }
    // The record is in Drashti's data folder; PowerPoint's has only the copies' folders.
    expect(JSON.parse(readFileSync(officeCopiesFile(p.userData), 'utf8'))).toEqual({
      version: 1,
      copies: [inside, second],
    });
    writeFileSync(join(inside, 'Placeholder (Drashti copy 1234).pptx'), 'placeholder');
    expect(await dropOfficeCopy(copies, inside)).toBe(true);
    expect(existsSync(inside)).toBe(false);
    expect(copies.list()).toEqual([second]);
    expect(await dropOfficeCopy(copies, second)).toBe(true);
    expect(copies.list()).toEqual([]);
    expect(existsSync(officeCopiesFile(p.userData))).toBe(false);
  });

  it('clears a bundle left unpacked and a PDF page’s part too: gigabytes nobody else would clear (alpha.31)', async () => {
    const p = places();
    const left = ['bundle', 'kirtan-import', 'page-part'].map(
      (kind) => `drashti-${kind}-${String(ENDED)}-AbC123`,
    );
    for (const name of left) mkdirSync(join(p.temp, name));
    expect(await clearDeckLeftovers({ office: p.office, temp: p.temp })).toBe(4);
    for (const name of left) expect(existsSync(join(p.temp, name)), `${name} was left behind`).toBe(false);
    expect(existsSync(join(p.temp, 'drashti-snapshot-Kept'))).toBe(true);
  });

  it('never clears what another Drashti is working in (a trial copy beside the installed one)', async () => {
    const p = places();
    // This test's process stands for the other Drashti; an earlier version's folder names nobody.
    const working = await makeWorkFolder('bundle', p.temp);
    const earlier = join(p.temp, 'drashti-bundle-AbC123');
    // A name nearly like Drashti's own (the unit tests' fixtures have such folders) is never its to clear.
    const other = join(p.temp, 'drashti-bundle-test-AbC123');
    for (const folder of [earlier, other]) mkdirSync(folder);
    expect(await clearDeckLeftovers({ office: p.office, temp: p.temp })).toBe(1);
    expect(existsSync(working)).toBe(true);
    expect(existsSync(earlier)).toBe(true);
    // Two days on, no import is still in them, whoever has the number now.
    const then = new Date(Date.now() - 2 * 86_400_000);
    for (const folder of [working, earlier, other]) utimesSync(folder, then, then);
    expect(await clearDeckLeftovers({ office: p.office, temp: p.temp })).toBe(2);
    expect(existsSync(working) || existsSync(earlier)).toBe(false);
    expect(existsSync(other)).toBe(true);
  });
});
