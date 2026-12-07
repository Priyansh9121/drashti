// Fetch the FFmpeg that Drashti bundles (a separate executable, for streaming,
// recording and converting media), for one platform or all of them:
//   node scripts/fetch-ffmpeg.mjs                 this computer's platform
//   node scripts/fetch-ffmpeg.mjs --target darwin-x64
//   node scripts/fetch-ffmpeg.mjs --all
// One pinned version from a known builder per platform, checked against its
// SHA-256 before anything is unpacked. Downloads are kept in
// ~/.cache/drashti/ffmpeg-<version>/ and the executable is put in
// vendor/ffmpeg/<platform>-<arch>/ (never committed: see .gitignore).
// Licences: LICENSES/ffmpeg/ (FFmpeg as built here is GPL version 3).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadFile } from './download-file.mjs';
import { digestLine, stillAsUnpacked } from './tree-digest.mjs';

import { FFMPEG_VERSION, FFMPEG_BUILDS } from './ffmpeg-pins.mjs';

export { FFMPEG_VERSION, FFMPEG_BUILDS };

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(homedir(), '.cache', 'drashti', `ffmpeg-${FFMPEG_VERSION}`);

const sha256Of = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Unpack one file from a zip into a folder (the system's own unzip or tar: nothing to install). */
function unpack(zip, member, into) {
  mkdirSync(into, { recursive: true });
  const run = (command, args) => spawnSync(command, args, { stdio: 'inherit' }).status === 0;
  // Windows' own tar reads zip files (Git's GNU tar, often first on the PATH, does not).
  const windowsTar = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe');
  const ok =
    process.platform === 'win32'
      ? run(windowsTar, ['-xf', zip, '-C', into, member])
      : run('unzip', ['-o', '-q', zip, member, '-d', into]);
  if (!ok) throw new Error(`Could not unpack ${member} from ${zip}`);
  return join(into, member);
}

/** Fetch (or reuse) one target's FFmpeg and put it in vendor/; returns its path. */
export async function fetchFfmpeg(target) {
  const build = FFMPEG_BUILDS[target];
  if (!build) throw new Error(`No FFmpeg build is pinned for ${target}`);
  const outDir = join(root, 'vendor', 'ffmpeg', target);
  const out = join(outDir, build.exe);
  const stamp = join(outDir, 'SOURCE.txt');
  // Reused only while it is still what was unpacked (Session 30): else unpacked again from the checked download.
  if (
    existsSync(out) &&
    existsSync(stamp) &&
    stillAsUnpacked(readFileSync(stamp, 'utf8'), outDir, build.sha256)
  )
    return out;
  mkdirSync(cacheDir, { recursive: true });
  const zip = join(cacheDir, `${target}.zip`);
  if (!existsSync(zip) || sha256Of(zip) !== build.sha256) {
    console.log(`Downloading FFmpeg ${FFMPEG_VERSION} for ${target}…`);
    rmSync(zip, { force: true });
    await downloadFile(build.url, zip);
  }
  const got = sha256Of(zip);
  if (got !== build.sha256) {
    rmSync(zip, { force: true });
    throw new Error(`FFmpeg for ${target} failed its check: sha256 ${got}, expected ${build.sha256}`);
  }
  const tmp = join(cacheDir, `${target}-unpacked`);
  rmSync(tmp, { recursive: true, force: true });
  const unpacked = unpack(zip, build.member, tmp);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  copyFileSync(unpacked, out);
  if (!build.exe.endsWith('.exe')) chmodSync(out, 0o755);
  rmSync(tmp, { recursive: true, force: true });
  writeFileSync(
    stamp,
    `FFmpeg ${FFMPEG_VERSION} for ${target}\nfrom ${build.url}\nsha256 of the download ${build.sha256}\n${digestLine(outDir)}\nGPL version 3: see LICENSES/ffmpeg/ in Drashti's repository.\n`,
  );
  console.log(`FFmpeg ${FFMPEG_VERSION} for ${target}: ${out}`);
  return out;
}

const thisTarget = `${process.platform}-${process.arch}`;

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--target');
  const targets = args.includes('--all') ? Object.keys(FFMPEG_BUILDS) : [at >= 0 ? args[at + 1] : thisTarget];
  for (const target of targets) await fetchFfmpeg(target);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
