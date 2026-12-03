// One pinned download for the fetch scripts (fetch-ffmpeg.mjs, fetch-youtube-tools.mjs and fetch-whisper.mjs, which
// each had this same function): the body goes into `<to>.partial`, renamed to `to` once it is whole. Each script
// checks the file against its pinned SHA-256 afterwards, as before. A Mac CI run's fetch-ffmpeg.mjs once waited
// 17 min on a mirror that had stopped sending (alpha.27 L25): a try now ends when no bytes have come for a minute,
// and one fresh try follows, from the start.
import { createWriteStream, renameSync, rmSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** No bytes for this long ends a try, in milliseconds: its headers or any part of its body. */
export const IDLE_MS = 60_000;

/** One try: true once the whole body is in `partial`, false when no bytes came for `idleMs`. */
async function tryOnce(url, partial, idleMs) {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), idleMs);
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), idleMs);
  };
  try {
    const response = await fetch(url, { redirect: 'follow', signal: stop.signal });
    if (!response.ok || !response.body) throw new Error(`Download failed: ${response.status} ${url}`);
    heard();
    await pipeline(
      Readable.fromWeb(response.body),
      async function* (parts) {
        for await (const part of parts) {
          heard();
          yield part;
        }
      },
      createWriteStream(partial),
      { signal: stop.signal },
    );
    return true;
  } catch (error) {
    if (stop.signal.aborted) return false;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads `url` into `to`, through `<to>.partial`. A status other than 2xx fails at once. When no bytes come for
 * `idleMs` (60 s; a test passes less), the try ends and one fresh try follows, the first one's part removed; when
 * that one stalls too, it stops with "The download from <url> stalled: …".
 */
export async function downloadFile(url, to, { idleMs = IDLE_MS } = {}) {
  const partial = `${to}.partial`;
  const seconds = idleMs / 1000;
  for (let tried = 1; tried <= 2; tried += 1) {
    rmSync(partial, { force: true });
    if (await tryOnce(url, partial, idleMs)) {
      renameSync(partial, to);
      return;
    }
    if (tried === 1) {
      console.log(`No bytes came from ${url} for ${seconds} s: trying once more, from the start`);
    }
  }
  rmSync(partial, { force: true });
  throw new Error(
    `The download from ${url} stalled: no bytes came for ${seconds} s, on either of two tries.`,
  );
}
