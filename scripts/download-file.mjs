// One pinned download for the fetch scripts (fetch-ffmpeg.mjs, fetch-youtube-tools.mjs and fetch-whisper.mjs, which
// each had this same function): the body goes into `<to>.partial`, renamed to `to` once it is whole. Each script
// checks the file against its pinned SHA-256 afterwards, as before.
import { createWriteStream, renameSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Downloads `url` into `to`, through `<to>.partial`. A status other than 2xx fails at once. */
export async function downloadFile(url, to) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`Download failed: ${response.status} ${url}`);
  const partial = `${to}.partial`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  renameSync(partial, to);
}
