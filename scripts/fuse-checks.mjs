// Electron's fuses in a packaged Drashti (Sessions 31–36, REL-7), and the proof that it no longer runs as
// Node; and (B7a) that it refuses a changed archive. Used by scripts/check-installers.mjs on each installed
// app, and by its unit test (src/main/release-checks/fuse-checks.test.ts) on the Electron the repository
// builds with.
import { spawn } from 'node:child_process';
import { closeSync, openSync, readSync, writeSync } from 'node:fs';
import { FuseV1Options, getCurrentFuseWire } from '@electron/fuses';

/** The fuses a packaged Drashti must have: [fuse, state (48 off, 49 on), what it is]. */
export const FUSES = [
  [FuseV1Options.RunAsNode, 48, 'running as Node (ELECTRON_RUN_AS_NODE)'],
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable, 48, 'NODE_OPTIONS'],
  [FuseV1Options.EnableNodeCliInspectArguments, 48, '--inspect and its kind'],
  [
    FuseV1Options.GrantFileProtocolExtraPrivileges,
    49,
    "file:// pages' privileges (Drashti's pages are file://)",
  ],
  // B7a: app.asar is checked against the hash electron-builder writes into the app, and is the only place the
  // app is loaded from.
  [
    FuseV1Options.EnableEmbeddedAsarIntegrityValidation,
    49,
    'the check of app.asar against the hash the app carries',
  ],
  [FuseV1Options.OnlyLoadAppFromAsar, 49, 'loading the app only from app.asar'],
];

/**
 * Whether `electron`'s fuses are as a packaged Drashti's must be: a Mac's .app, Windows' .exe, or the
 * file that holds them. { ok, why }.
 */
export async function fusesAsWanted(electron) {
  let wire;
  try {
    wire = await getCurrentFuseWire(electron);
  } catch (error) {
    return { ok: false, why: `its fuses could not be read (${String(error?.message ?? error)})` };
  }
  const wrong = FUSES.filter(([fuse, want]) => wire[fuse] !== want).map(
    ([, want, what]) => `${what} is ${want === 48 ? 'still on' : 'off'}`,
  );
  return wrong.length > 0
    ? { ok: false, why: `its fuses: ${wrong.join('; ')}` }
    : {
        ok: true,
        why: "its fuses: running as Node, NODE_OPTIONS and --inspect off; file:// pages' privileges kept; app.asar checked against its hash, and the app loaded only from it",
      };
}

/** Where the first file hash's first hex digit is in app.asar (its header is JSON after a 16-byte Pickle prefix). */
function firstHashDigit(fd) {
  const prefix = Buffer.alloc(16);
  if (readSync(fd, prefix, 0, 16, 0) !== 16) return null;
  const header = Buffer.alloc(prefix.readUInt32LE(12));
  if (readSync(fd, header, 0, header.length, 16) !== header.length) return null;
  const at = header.indexOf('"hash":"');
  return at < 0 ? null : 16 + at + '"hash":"'.length;
}

/**
 * B7a: start the app once (`start`: { started, log }) with one hex digit of its archive's first file hash changed:
 * the header stays JSON and no file in it changes, so only the check of the archive against the hash the app
 * carries can stop it. The digit is put back after, whatever happened. { ok, why }: ok when it did not start.
 */
export async function archiveRefused(asar, start) {
  let at;
  let was;
  let fd;
  try {
    fd = openSync(asar, 'r+');
    at = firstHashDigit(fd);
    if (at === null)
      return { ok: false, why: "app.asar's header names no file hash, so a changed archive was not tried" };
    const digit = Buffer.alloc(1);
    readSync(fd, digit, 0, 1, at);
    was = digit[0];
    writeSync(fd, Buffer.from([was === 0x30 ? 0x31 : 0x30]), 0, 1, at);
  } catch (error) {
    return { ok: false, why: `app.asar could not be changed (${String(error?.message ?? error)})` };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  try {
    const { started, log } = await start();
    return started
      ? {
          ok: false,
          why: `it still starts with app.asar changed (one digit of a file's hash): it does not check its archive\n${log.slice(-1500)}`,
        }
      : {
          ok: true,
          why: "it refuses to start with app.asar changed (one digit of a file's hash), and the archive is put back",
        };
  } finally {
    const back = openSync(asar, 'r+');
    try {
      writeSync(back, Buffer.from([was]), 0, 1, at);
    } finally {
      closeSync(back);
    }
  }
}

/**
 * Start `command` with ELECTRON_RUN_AS_NODE=1 (and the rest of `env`) and a script to run: ok when it
 * started as Drashti and its self-test said so, not when the script ran. { ok, why }.
 */
export function runAsNodeRefused(command, args, env, limitMs) {
  // The marker is put together by the script, so a command line echoed back never looks like it ran.
  const script = "process.stdout.write(['DRASHTI', 'RAN', 'AS', 'NODE'].join('_') + '\\n')";
  return new Promise((done) => {
    const child = spawn(command, [...args, '-e', script], {
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    child.stdout.on('data', (d) => (log += d.toString()));
    child.stderr.on('data', (d) => (log += d.toString()));
    const timer = setTimeout(() => child.kill('SIGKILL'), limitMs);
    child.on('exit', () => {
      clearTimeout(timer);
      if (log.includes('DRASHTI_RAN_AS_NODE'))
        done({ ok: false, why: 'ELECTRON_RUN_AS_NODE=1 still runs it as Node: the script ran' });
      else if (log.includes('DRASHTI_SELFTEST_RESULT '))
        done({
          ok: true,
          why: 'with ELECTRON_RUN_AS_NODE=1 it starts as Drashti, never as Node: no script ran',
        });
      else
        done({
          ok: false,
          why: `with ELECTRON_RUN_AS_NODE=1 it neither ran the script nor started\n${log.slice(-1500)}`,
        });
    });
  });
}
