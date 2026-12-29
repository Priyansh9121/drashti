import type { BigIntStats } from 'node:fs';
import { link, lstat, open, realpath, statfs, unlink, type FileHandle } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { LINK_KEEP_FREE_BYTES } from '../../shared/library/links';
import { LET_GO_MS, throughLockLater } from '../files/state-file';

const NO_LINKS = new Set(['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV', 'EINVAL', 'EISDIR', 'ENOSYS']);
const sameInode = (a: BigIntStats, b: BigIntStats) => a.dev === b.dev && a.ino === b.ino;
const sameBytes = (a: BigIntStats, b: BigIntStats) =>
  sameInode(a, b) && a.size === b.size && a.mtimeNs === b.mtimeNs;
const sameFile = (a: BigIntStats, b: BigIntStats) => sameBytes(a, b) && a.ctimeNs === b.ctimeNs;
const changed = () => new Error('The download changed before it could be saved.');

export interface PublicationOptions {
  /** Use independent bytes, including on volumes with hard links (learning captions). */
  copy?: boolean;
  keepSource?: boolean;
  active?(): boolean;
  authority?(): Promise<boolean>;
  onAir?(): boolean;
  waiting?(on: boolean): void;
  freeBytes?(folder: string): Promise<number>;
  /** A fallback copy needs its own Windows mark; a hard link keeps the source's streams. */
  markCopy?(file: string): Promise<unknown>;
}
export interface PublishedDownload {
  path: string;
  canonical: string;
  current(): Promise<boolean>;
}
/** A changed or uncertain public file is preserved; callers must never say that nothing was kept. */
export class PublicationFailure extends Error {
  constructor(
    readonly retained: string,
    cause: unknown,
  ) {
    super(
      cause instanceof PublicationSpaceFailure
        ? `${cause.message} Check the downloads folder before trying again; a file may remain there.`
        : 'The download could not be saved completely. Check the downloads folder before trying again; a file may remain there.',
      { cause },
    );
  }
}
export class PublicationSpaceFailure extends Error {}

/**
 * Atomic exclusive link on supported volumes; otherwise a bounded asynchronous copy into a wx-owned
 * FD. The fallback is only announced/imported after completion, but its final name can be visible while
 * copying. No reservation is ever renamed over, and a later replacement is never ours to clean up.
 */
export async function publishDownload(
  from: string,
  target: string,
  options: PublicationOptions = {},
): Promise<PublishedDownload> {
  const active = () => options.active?.() !== false;
  const folder = await realpath(dirname(target));
  const directory = await lstat(folder, { bigint: true });
  if (!directory.isDirectory()) throw changed();
  const to = join(folder, basename(target));
  const folderCurrent = async () => {
    try {
      return (
        (await realpath(dirname(target))) === folder &&
        sameInode(directory, await lstat(folder, { bigint: true }))
      );
    } catch {
      return false;
    }
  };
  const free = async (path: string) => {
    if (options.freeBytes) return options.freeBytes(path);
    const space = await statfs(path);
    return space.bavail * space.bsize;
  };
  const idle = async () => {
    let held = false;
    try {
      while (options.onAir?.() === true) {
        if (!active()) throw changed();
        if (!held) options.waiting?.(true);
        held = true;
        await pause(100);
      }
    } finally {
      if (held) options.waiting?.(false);
    }
    if (
      !active() ||
      !(await folderCurrent()) ||
      (options.authority && !(await options.authority())) ||
      !active()
    )
      throw changed();
  };
  let input: FileHandle | undefined, output: FileHandle | undefined, reader: FileHandle | undefined;
  let owned: BigIntStats | undefined;
  let created = false;
  let failure: unknown;
  try {
    const source = await realpath(from);
    const before = await lstat(from, { bigint: true });
    if (!before.isFile() || before.size <= 0n || before.size > BigInt(Number.MAX_SAFE_INTEGER))
      throw changed();
    input = await open(source, 'r');
    if (!sameFile(before, await input.stat({ bigint: true }))) throw changed();
    const sourceCurrent = async (accepted: BigIntStats) =>
      (await realpath(from)) === source && sameFile(accepted, await lstat(from, { bigint: true }));
    await idle();
    if (!sameFile(before, await input.stat({ bigint: true })) || !(await sourceCurrent(before)))
      throw changed();
    let copied = options.copy === true;
    if (!copied) {
      try {
        await link(source, to);
        created = true;
      } catch (error) {
        if (!NO_LINKS.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
        copied = true;
      }
    }
    if (!copied) {
      // Our link changes ctime/nlink. It never changes bytes, inode, size or last-write time.
      const linked = await input.stat({ bigint: true });
      if (!sameBytes(before, linked) || !sameFile(linked, await lstat(to, { bigint: true }))) throw changed();
      // Bind the public link before releasing the source FD. Windows can refresh metadata per link,
      // and removal of the private name may finish only after its own handles close.
      reader = await open(to, 'r');
      if (!sameFile(linked, await reader.stat({ bigint: true }))) throw changed();
      await input.close();
      input = undefined;
      if (
        !sameFile(linked, await reader.stat({ bigint: true })) ||
        !sameFile(linked, await lstat(to, { bigint: true }))
      )
        throw changed();
      // Windows: a scanner may still be reading it. Waited for: a whole download was said not to be saved (alpha.33).
      if (await sourceCurrent(linked).catch(() => false))
        await throughLockLater(() => unlink(source), LET_GO_MS);
      else if (active()) throw changed();
      // Source removal is our last metadata write on this inode. Bind the final target afterwards.
      owned = await reader.stat({ bigint: true });
      if (!sameBytes(before, owned) || !sameFile(owned, await lstat(to, { bigint: true }))) throw changed();
    } else {
      // A copy temporarily needs the entire file again; the earlier download estimate cannot reserve it.
      if ((await free(folder)) - Number(before.size) < LINK_KEEP_FREE_BYTES)
        throw new PublicationSpaceFailure(
          'Saving this download would leave less than 2 GB free on that drive, which Drashti keeps free for the show. Free up space or choose another folder.',
        );
      await idle();
      if (!sameFile(before, await input.stat({ bigint: true })) || !(await sourceCurrent(before)))
        throw changed();
      output = await open(to, 'wx');
      created = true;
      const creation = await output.stat({ bigint: true });
      if (options.markCopy) {
        if (!(await folderCurrent()) || !sameFile(creation, await lstat(to, { bigint: true })))
          throw changed();
        // Mark the canonical empty creation, before it holds payload bytes. ADS metadata may change,
        // but the same owned regular inode must still have an empty default stream afterwards.
        await options.markCopy(to);
        const marked = await output.stat({ bigint: true });
        if (
          !marked.isFile() ||
          marked.size !== 0n ||
          !sameInode(creation, marked) ||
          !sameFile(marked, await lstat(to, { bigint: true }))
        )
          throw changed();
        if (!sameFile(before, await input.stat({ bigint: true })) || !(await sourceCurrent(before)))
          throw changed();
      }
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      let remaining = Number(before.size);
      while (remaining > 0) {
        await idle();
        const allowance = Math.min(buffer.length, remaining);
        if ((await free(folder)) - allowance < LINK_KEEP_FREE_BYTES)
          throw new PublicationSpaceFailure(
            'That drive has less than 2 GB free, which Drashti keeps free for the show.',
          );
        await idle();
        const { bytesRead } = await input.read(buffer, 0, allowance, null);
        if (bytesRead === 0) throw changed();
        for (let written = 0; written < bytesRead;) {
          const { bytesWritten } = await output.write(buffer, written, bytesRead - written, null);
          if (bytesWritten === 0) throw changed();
          written += bytesWritten;
        }
        remaining -= bytesRead;
      }
      if (!sameFile(before, await input.stat({ bigint: true })) || !(await sourceCurrent(before)))
        throw changed();
      reader = await open(to, 'r');
      if (!sameInode(creation, await reader.stat({ bigint: true }))) throw changed();
      await output.close();
      output = undefined;
      // Windows can finish last-write time when its writer closes. This read-only FD already owns
      // the creation inode, so the post-close snapshot cannot be inferred from a replaced pathname.
      owned = await reader.stat({ bigint: true });
      if (owned.size !== before.size || !sameFile(owned, await lstat(to, { bigint: true }))) throw changed();
      if (!options.keepSource) {
        const unchanged =
          sameFile(before, await input.stat({ bigint: true })) &&
          (await sourceCurrent(before).catch(() => false));
        if (unchanged) await throughLockLater(() => unlink(source), LET_GO_MS);
        else if (active()) throw changed();
      }
    }
    if (!(await folderCurrent())) throw changed();
  } catch (error) {
    failure = error;
  } finally {
    for (const result of await Promise.allSettled([input?.close(), output?.close(), reader?.close()]))
      if (result.status === 'rejected' && failure === undefined) failure = result.reason as unknown;
  }
  const current = async () => {
    try {
      return (
        owned !== undefined && (await folderCurrent()) && sameFile(owned, await lstat(to, { bigint: true }))
      );
    } catch {
      return false;
    }
  };
  if (failure === undefined && !(await current())) failure = changed();
  if (failure !== undefined) {
    // Metadata can validate admission but never prove that later public bytes are ours to delete.
    // Keep complete or uncertain output on every late refusal, including FD-close failures.
    if (created) throw new PublicationFailure(target, failure);
    throw failure instanceof Error ? failure : changed();
  }
  return { path: target, canonical: to, current };
}
