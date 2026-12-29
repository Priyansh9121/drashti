import { chmod, copyFile, link, mkdir, mkdtemp, readdir, rm, stat, utimes } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { formatBytes } from '../../../shared/words/format';
import { cloneFile } from '../../import/media/copy-and-hash';
import { safeName } from '../../links/names';
import { diskFreeBytes } from '../../logs/disk-free';
import { noRoomTo, SaidError } from '../../plain-errors';

/** Beside Drashti's media folder, on the same disk: never in Media, whose files are the library's (and its backups'). */
export const NAMED_COPIES_DIR = 'Files to take';

/** Up to this a file is copied whole where the disk makes no clones: a moment, and what is done to it stays its own. */
const COPIED_BYTES = 64 * 1024 * 1024;
/** Space left free on that disk by such a copy, as an import leaves it. */
const RESERVE = 2 * 1024 ** 3;

/**
 * What Show in Finder shows of a file only Drashti has (alpha.33): the library keeps it by its hash, and a video taken
 * from there came to another computer as 64 letters and digits, or was moved out of the library. So it is given its real
 * name in a folder of its own as it is asked for, and the library's file is never shown.
 *
 * A clone where the disk makes them (every Mac of today): no byte copied, no room taken, and nothing done to it reaches
 * the library. Elsewhere (Windows) a copy, or for a long video a second name of the same file (a hard link): at once,
 * and moving or deleting it leaves the library's where it is.
 */
export class NamedCopies {
  private readonly made = new Map<string, { file: string; bytes: number; mtimeMs: number }>();

  constructor(
    private readonly dir: string,
    private readonly freeBytes: (dir: string) => number = diskFreeBytes,
  ) {}

  /** The library's `file` under `name`, to take away; the one made before in this run while it is as it was made. */
  async of(file: string, name: string): Promise<string> {
    const ext = extname(file);
    const wanted = extname(name).toLowerCase() === ext.toLowerCase() ? name : `${name}${ext}`;
    const called = safeName(wanted.replace(/[\\/]/gu, '_'), `Drashti file${ext}`);
    const key = `${file}\n${called}`;
    const before = this.made.get(key);
    if (before) {
      const now = await stat(before.file).catch(() => null);
      if (now?.size === before.bytes && now.mtimeMs === before.mtimeMs) return before.file;
    }
    await mkdir(this.dir, { recursive: true });
    const own = await mkdtemp(join(this.dir, 'file-'));
    const copy = join(own, called);
    try {
      await this.make(file, copy);
      const { size, mtimeMs } = await stat(copy);
      this.made.set(key, { file: copy, bytes: size, mtimeMs });
      return copy;
    } catch (error) {
      await rm(own, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async make(file: string, copy: string): Promise<void> {
    const { size, atime, mtime } = await stat(file);
    if (!(await cloneFile(file, copy))) {
      const linked =
        size > COPIED_BYTES &&
        (await link(file, copy).then(
          () => true,
          () => false,
        ));
      // The library's own file by another name: its times and rights are the library's.
      if (linked) return;
      if (size + RESERVE > this.freeBytes(this.dir))
        throw new SaidError(noRoomTo(`make a copy of it to take (${formatBytes(size)})`, RESERVE));
      await copyFile(file, copy);
    }
    await chmod(copy, 0o644);
    // Older than its folder, so that one changed since is known (tidy).
    await utimes(copy, atime, mtime);
  }

  /** At a start: what was made before goes. One changed since, or a folder something was put in, is the person's: it stays. */
  async tidy(): Promise<void> {
    for (const name of await readdir(this.dir).catch(() => [])) {
      if (!name.startsWith('file-')) continue;
      const own = join(this.dir, name);
      try {
        const files = (await readdir(own)).filter((f) => f !== '.DS_Store' && f !== 'desktop.ini');
        const { birthtimeMs } = await stat(own);
        const [file] = files;
        if (files.length > 1 || (file !== undefined && (await stat(join(own, file))).mtimeMs > birthtimeMs))
          continue;
        await rm(own, { recursive: true, force: true });
      } catch {
        // In use (Windows), or gone already: the next start looks again.
      }
    }
  }
}
