import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { validateCameraTls, type CameraTlsResult } from './tls-config';

type Pick = (kind: 'certificate' | 'key') => Promise<string | null>;
const INVALID = 'Choose a current certificate and matching private key for the secure camera address.';

/** Read only a bounded regular file selected by the operator, never a link, pipe, device or growing stream. */
async function selectedText(file: string, limit: number, allowed: () => boolean): Promise<string | null> {
  if (!allowed()) return null;
  const before = await lstat(file);
  if (!allowed() || !before.isFile() || before.isSymbolicLink() || before.size < 1 || before.size > limit)
    return null;
  const handle = await open(
    file,
    constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0),
  );
  try {
    if (!allowed()) return null;
    const stat = await handle.stat();
    if (!stat.isFile() || stat.dev !== before.dev || stat.ino !== before.ino || stat.size !== before.size)
      return null;
    const bytes = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      if (!allowed()) return null;
      const read = await handle.read(bytes, length, bytes.length - length, length);
      if (read.bytesRead === 0) break;
      length += read.bytesRead;
    }
    const after = await handle.stat();
    if (
      !allowed() ||
      length < 1 ||
      length > limit ||
      after.size !== stat.size ||
      after.mtimeMs !== stat.mtimeMs ||
      after.ctimeMs !== stat.ctimeMs
    )
      return null;
    return bytes.subarray(0, length).toString('utf8');
  } finally {
    await handle.close();
  }
}

/** Dialog selection is native/Main-only. A renderer supplies no private file path and receives no PEM. */
export async function pickCameraTls(
  origin: string,
  pick: Pick,
  allowed: () => boolean,
): Promise<CameraTlsResult | null> {
  const invalid: CameraTlsResult = { ok: false, message: INVALID };
  try {
    if (!allowed() || typeof origin !== 'string' || origin.length > 300) return invalid;
    const address = new URL(origin);
    if (address.protocol !== 'https:' || address.origin !== origin || address.username || address.password)
      return invalid;
    const certificateFile = await pick('certificate');
    if (!allowed()) return invalid;
    if (!certificateFile) return null;
    const keyFile = await pick('key');
    if (!allowed()) return invalid;
    if (!keyFile) return null;
    const cert = await selectedText(certificateFile, 128 * 1024, allowed);
    if (!cert || !allowed()) return invalid;
    const key = await selectedText(keyFile, 64 * 1024, allowed);
    if (!key || !allowed()) return invalid;
    return validateCameraTls({ origin, cert, key });
  } catch {
    return invalid;
  }
}
