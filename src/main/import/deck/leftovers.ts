import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { lstat, mkdtemp, readdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { renameThroughLock } from '../../files/state-file';
import { alive } from '../../system/leftovers';

/*
 * What a deck's import leaves behind when Drashti stops in the middle of it (Session 54, C review): the copies it
 * opened in PowerPoint's own folder (Office's Drashti/convert-*), and its work folders (drashti-pictures-*, the
 * timed copy, the movie and its cut steps; alpha.31: a bundle's too, unpacked, which may be gigabytes and which
 * Windows never clears by itself), cleared at Drashti's next start, before any import runs.
 *
 * PowerPoint's folder is another app's (Session 56): each time Drashti reads it, macOS asks the operator whether it
 * may ("Keeping app data separate makes it easier to manage your privacy and security"), and the start read it every
 * time. So Drashti keeps its own record of the copies it puts there, in its own data folder: each written down
 * before its folder is made, and forgotten once the import has removed it. A start touches PowerPoint's folder only
 * when that record names copies (Drashti stopped in the middle of a PowerPoint import), and then only those, by
 * name, never listing the folder; they go, and the record with them. The temporary folder's work folders are
 * Drashti's own, cleared at every start once the process that made them has ended (alpha.31). Windows has no such
 * folder: PowerPoint there works in Drashti's.
 *
 * alpha.28 (the owner: "Never open them"): a Mac never hands PowerPoint a copy now; a start still clears the copies an
 * earlier version left there, as its record names them.
 */

/** PowerPoint for Mac's own folder, where Drashti puts the copies it opens there. */
export const OFFICE_DRASHTI = join(homedir(), 'Library', 'Group Containers', 'UBF8T346G9.Office', 'Drashti');

/** An import's work folders in the temporary folder: a deck's, a PDF page's part, a bundle's, a kirtan bundle's. */
type WorkKind = 'pictures' | 'page-part' | 'bundle' | 'kirtan-import';
/** ...named with the process that made them, since alpha.31 (one an earlier version made says none). */
const WORK_FOLDER = /^drashti-(?:pictures|page-part|bundle|kirtan-import)-(?:(\d+)-)?[A-Za-z0-9]{6}$/u;
/** No import works this long: older than this, a folder is left behind whoever has its process's number now. */
const A_DAY = 86_400_000;

/** A new work folder of this process's, in the computer's temporary folder unless another is given. */
export const makeWorkFolder = (kind: WorkKind, temp = tmpdir()): Promise<string> =>
  mkdtemp(join(temp, `drashti-${kind}-${String(process.pid)}-`));

/**
 * A work folder no longer needed, gone. What Windows still holds of it (a scanner) is waited for, 1.5 s at most, and then
 * left for a later start (clearDeckLeftovers): it never fails what was made in it, which is done by now (alpha.33).
 */
export const dropWorkFolder = (folder: string): Promise<void> =>
  rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);

/**
 * Whether nobody works in this folder any more. Two Drashtis of different data folders share the temporary folder (a
 * trial copy beside the installed one): one starting never clears what the other is unpacking.
 */
async function leftBehind(folder: string, owner: string | undefined): Promise<boolean> {
  if (owner !== undefined && !alive(Number(owner))) return true;
  const made = await lstat(folder).catch(() => null);
  return made !== null && Date.now() - made.mtimeMs > A_DAY;
}

/** Drashti's record of the copies it put in PowerPoint's folder, in a data folder. */
export const officeCopiesFile = (userData: string) => join(userData, 'office-copies.json');

const recordSchema = z.object({
  version: z.literal(1),
  copies: z.array(z.string().min(1).max(4096)).max(1000),
});

/** Drashti's own record of the copies it put in PowerPoint's folder, kept in its own data folder. */
export class OfficeCopies {
  constructor(private readonly file: string) {}

  /** The copies written down: none when there is no record, or it cannot be read. */
  list(): string[] {
    let text: string;
    try {
      text = readFileSync(this.file, 'utf8');
    } catch {
      return [];
    }
    try {
      const parsed = recordSchema.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data.copies : [];
    } catch {
      return [];
    }
  }

  /** A copy's folder, written down before anything goes there. Throws when the record cannot be written. */
  add(folder: string): void {
    this.write([...this.list().filter((f) => f !== folder), folder]);
  }

  /** A copy's folder that has gone: forgotten, and the record with the last of them. */
  forget(folder: string): void {
    const copies = this.list();
    if (copies.includes(folder)) this.write(copies.filter((f) => f !== folder));
  }

  private write(copies: string[]): void {
    if (copies.length === 0) {
      rmSync(this.file, { force: true });
      return;
    }
    // Written whole, then put in its place, by whichever process writes it (an import's, or Drashti's at start).
    const tmp = `${this.file}.${String(process.pid)}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify({ version: 1, copies }), { mode: 0o600 });
      renameThroughLock(tmp, this.file);
    } catch (error) {
      rmSync(tmp, { force: true });
      throw error;
    }
  }
}

/** Forget a copy's folder; a record that cannot be written now only means a start finds the folder gone. */
function forgetQuietly(copies: OfficeCopies | null, folder: string): void {
  try {
    copies?.forget(folder);
  } catch {
    // Still written down: the next start finds it gone, which is no trouble.
  }
}

/** Remove a copy's folder and, once it has gone, forget it; whether it went (one still held stays written down). */
export async function dropOfficeCopy(copies: OfficeCopies | null, inside: string): Promise<boolean> {
  try {
    await rm(inside, { recursive: true, force: true });
  } catch {
    return false;
  }
  forgetQuietly(copies, inside);
  return true;
}

export interface LeftoverPlaces {
  /** Drashti's record of the copies it put in PowerPoint's folder. */
  copies?: OfficeCopies | null;
  /** PowerPoint's folder (tests give one of their own). */
  office?: string;
  /** The temporary folder (tests give one of their own). */
  temp?: string;
  /** Told of each thing done in PowerPoint's folder, before it is done (tests count them). */
  touched?: (path: string) => void;
}

/**
 * Clear them; returns how many folders went. PowerPoint's folder only for the copies the record names, read as this
 * begins (before its first wait, so before any import could write down a copy of its own). Folders that are not
 * there are no trouble.
 */
export async function clearDeckLeftovers(where: LeftoverPlaces = {}): Promise<number> {
  const copies = where.copies ?? null;
  const named = copies?.list() ?? [];
  const office = resolve(where.office ?? OFFICE_DRASHTI);
  let cleared = 0;
  for (const folder of named) {
    const place = resolve(folder);
    // Only a copy's folder right inside PowerPoint's: anything else in the record is forgotten, never touched.
    if (dirname(place) !== office || !basename(place).startsWith('convert-')) {
      forgetQuietly(copies, folder);
      continue;
    }
    where.touched?.(place);
    if (await dropOfficeCopy(copies, folder)) cleared++;
  }
  const temp = where.temp ?? tmpdir();
  let names: string[];
  try {
    names = await readdir(temp);
  } catch {
    return cleared;
  }
  for (const name of names) {
    const work = WORK_FOLDER.exec(name);
    if (!work || !(await leftBehind(join(temp, name), work[1]))) continue;
    await rm(join(temp, name), { recursive: true, force: true }).catch(() => undefined);
    cleared++;
  }
  return cleared;
}
