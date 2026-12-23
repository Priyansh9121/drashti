import type { ElectronApplication, Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * The oldest computer in the mandir, as near as this Mac can play it (alpha.31's hard tests). A31_PC says how, with
 * commas between:
 *   cdp4      every page's processor four times slower (Chromium's own Emulation.setCPUThrottlingRate, on the pages'
 *             main threads alone), and three of every four milliseconds of Main's turn taken
 *   whole4    the whole of Drashti four times slower: every process of it (Main, the drawing, the pages, the workers)
 *             is stopped by the system three quarters of the time, a few milliseconds at a time (a Mac or Linux alone)
 *   nochip    no graphics chip: Chromium started with --disable-gpu
 *   auto      Drashti reads this computer itself and draws lighter where it is weak, as an installed one does (tests
 *             draw as a capable one unless they ask)
 *   disk10    a spinning disk: ten milliseconds to reach each file of Main's the first time, 80 MB a second after
 * An older Intel Mac's cores are about four (2015) to six times (2012) slower than this one's. What no switch gives: its
 * weak graphics chip.
 */

export interface OldComputer {
  name: string;
  /** Times slower, 1 as this Mac is. */
  times: number;
  /** For launchApp. */
  env: Record<string, string>;
  args: string[];
  /** Everything of Drashti slowed from now on, the start too when asked before it; `whole4` alone. */
  begin: () => void;
  /** Slowed no more. Always asked at the end: what is stopped would stay so. */
  end: () => Promise<void>;
  /** The pages of a Drashti that is up, and those to come, slowed, and Main's turn taken; `cdp4` alone. */
  slow: (app: ElectronApplication) => Promise<void>;
}

/** Runs with Node on its own: stops and lets go every Electron process under `parent`, `run` ms in each `run + rest`. */
const BEAT = `
const { execFile } = require('node:child_process');
const { Worker, isMainThread, workerData } = require('node:worker_threads');
if (isMainThread) {
  const [parent, run, rest] = process.argv.slice(-3).map(Number);
  const pids = new Int32Array(new SharedArrayBuffer(4 * 65));
  const worker = new Worker(process._eval, { eval: true, workerData: { pids, run, rest } });
  const look = () => {
    execFile('/bin/ps', ['-axo', 'pid=,ppid=,comm='], { maxBuffer: 1 << 24 }, (error, text) => {
      if (!error) {
        const rows = text.split('\\n').map((l) => /^\\s*(\\d+)\\s+(\\d+)\\s+(.*)$/.exec(l)).filter(Boolean);
        const under = new Set([parent]);
        for (let grew = true; grew; ) {
          grew = false;
          for (const [, pid, ppid] of rows)
            if (under.has(+ppid) && !under.has(+pid) && +pid !== process.pid) { under.add(+pid); grew = true; }
        }
        // Drashti's own processes and what they start; never the test's other children.
        const app = rows.filter((r) => under.has(+r[1]) && +r[1] !== parent && /Electron|Drashti/.test(r[3])).map((r) => +r[1]).slice(0, 63);
        app.forEach((pid, i) => Atomics.store(pids, i + 1, pid));
        Atomics.store(pids, 0, app.length);
      }
      if (!over) setTimeout(look, 100);
    });
  };
  let over = false;
  const stop = () => {
    over = true;
    Atomics.store(pids, 64, -1);
    worker.once('exit', () => process.exit(0));
  };
  // The test gone, however it went, ends it too.
  process.stdin.on('end', stop).on('error', stop).resume();
  process.on('SIGTERM', stop);
  look();
} else {
  const { pids, run, rest } = workerData;
  const cell = new Int32Array(new SharedArrayBuffer(4));
  const all = (signal, held) => {
    for (const pid of held) try { process.kill(pid, signal); } catch {}
  };
  while (Atomics.load(pids, 64) !== -1) {
    // Those stopped are those let go: one may leave the app meanwhile (its crash handler does), and would stay stopped.
    const held = Array.from({ length: Atomics.load(pids, 0) }, (_, i) => Atomics.load(pids, i + 1));
    all('SIGSTOP', held);
    Atomics.wait(cell, 0, 0, rest);
    all('SIGCONT', held);
    Atomics.wait(cell, 0, 0, run);
  }
}
`;

/** Run in Main before Drashti's own code (Electron's -r): each file reached late the first time, and read slowly. */
const DISK = `
const fs = require('node:fs');
const files = require('node:fs/promises');
const SEEK = Number(process.env.A31_DISK_MS);
const PER_MS = 80_000;
const cell = new Int32Array(new SharedArrayBuffer(4));
const seen = new Set();
let free = 0;
// One head: what is asked waits for what was asked before. How long this one takes from now (ms).
const cost = (path, bytes) => {
  const key = typeof path === 'string' ? path : path instanceof URL ? path.pathname : '';
  const seek = key === '' || seen.has(key) ? 0 : SEEK;
  if (key !== '') seen.add(key);
  const took = seek + bytes / PER_MS;
  if (took === 0) return 0;
  const now = performance.now();
  free = Math.max(free, now) + took;
  return free - now;
};
const sizeOf = (r) => (typeof r === 'string' || ArrayBuffer.isView(r) ? r.length : (r && r.bytesRead) || 0);
const late = (ms) => (ms > 0 ? new Promise((done) => setTimeout(done, ms)) : null);
const hold = (ms) => { if (ms > 0) Atomics.wait(cell, 0, 0, ms); };
// What is read through a file held open.
let handles = false;
const handle = (h) => {
  if (handles || !h || typeof h.read !== 'function') return;
  handles = true;
  const proto = Object.getPrototypeOf(h);
  const read = proto.read;
  proto.read = async function (...rest) {
    const r = await read.apply(this, rest);
    await late(cost('', r.bytesRead));
    return r;
  };
};
const names = ['access', 'appendFile', 'copyFile', 'lstat', 'mkdir', 'open', 'opendir', 'readFile', 'readdir', 'realpath', 'rename', 'rm', 'stat', 'unlink', 'utimes', 'writeFile'];
for (const name of names) {
  const real = files[name];
  files[name] = fs.promises[name] = async (path, ...rest) => {
    const r = await real(path, ...rest);
    if (name === 'open') handle(r);
    await late(cost(path, sizeOf(r) + (name === 'writeFile' || name === 'appendFile' ? sizeOf(rest[0]) : 0)));
    return r;
  };
  const sync = fs[name + 'Sync'];
  if (typeof sync === 'function')
    fs[name + 'Sync'] = Object.assign((path, ...rest) => {
      const r = sync(path, ...rest);
      hold(cost(path, sizeOf(r)));
      return r;
    }, sync);
  const back = fs[name];
  if (typeof back === 'function')
    fs[name] = Object.assign((path, ...rest) => {
      const then = rest.pop();
      if (typeof then !== 'function') return back(path, ...rest, then);
      return back(path, ...rest, (error, r, ...more) => {
        const ms = cost(path, sizeOf(r));
        if (ms > 0) setTimeout(() => then(error, r, ...more), ms);
        else then(error, r, ...more);
      });
    }, back);
}
const exists = fs.existsSync;
fs.existsSync = (path) => { const r = exists(path); hold(cost(path, 0)); return r; };
const read = fs.read;
fs.read = (fd, ...rest) => {
  const then = rest.pop();
  return read(fd, ...rest, (error, n, buffer) => {
    const ms = cost('', n || 0);
    if (ms > 0) setTimeout(() => then(error, n, buffer), ms);
    else then(error, n, buffer);
  });
};
require('node:module').syncBuiltinESMExports();
`;

/** Main's turn taken: `busy` ms of every `busy` + 1. */
async function holdMain(app: ElectronApplication, busy: number): Promise<void> {
  await app.evaluate(
    (_e, busy) =>
      new Promise<void>((resolve) => {
        setImmediate(() => {
          const g = globalThis as { a31Busy?: ReturnType<typeof setTimeout> };
          clearTimeout(g.a31Busy);
          const hold = () => {
            const end = performance.now() + busy;
            while (performance.now() < end) {
              /* a slower processor still at it */
            }
            g.a31Busy = setTimeout(() => {
              hold();
            }, busy + 1);
          };
          if (busy > 0) hold();
          resolve();
        });
      }),
    busy,
  );
}

export function oldComputer(said = process.env['A31_PC'] ?? ''): OldComputer {
  const ways = said.split(',').filter((w) => w !== '');
  const number = (way: string) =>
    Number(ways.find((w) => new RegExp(`^${way}\\d+$`, 'u').test(w))?.slice(way.length) ?? 0);
  const [cdp, whole, disk] = [number('cdp') || 1, number('whole') || 1, number('disk')];
  for (const w of ways)
    if (!/^(?:cdp\d+|whole\d+|disk\d+|nochip|auto)$/u.test(w)) throw new Error(`A31_PC: no “${w}”`);
  const args = ways.includes('nochip') ? ['--disable-gpu'] : [];
  const env: Record<string, string> = ways.includes('auto') ? { DRASHTI_TEST_PERFORMANCE: 'auto' } : {};
  if (disk > 0) {
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-a31-disk-')), 'disk.cjs');
    writeFileSync(file, DISK);
    args.unshift('-r', file);
    env['A31_DISK_MS'] = String(disk);
  }
  let beat: ChildProcess | null = null;
  return {
    name: said === '' ? 'this Mac' : said,
    times: cdp * whole,
    env,
    args,
    begin: () => {
      if (whole === 1 || beat) return;
      // Short turns, so no frame waits for one: 4 ms of 16, 3 of 18.
      const run = whole <= 4 ? 4 : 3;
      beat = spawn(
        process.execPath,
        ['-e', BEAT, String(process.pid), String(run), String(run * (whole - 1))],
        {
          stdio: ['pipe', 'inherit', 'inherit'],
        },
      );
    },
    end: async () => {
      const going = beat;
      beat = null;
      if (going?.exitCode !== null) return;
      const gone = new Promise((resolve) => going.once('exit', resolve));
      going.stdin?.end();
      await gone;
    },
    slow: async (app) => {
      if (cdp === 1) return;
      const done = new WeakSet<Page>();
      const one = async (page: Page) => {
        if (done.has(page)) return;
        done.add(page);
        const session = await page.context().newCDPSession(page);
        await session.send('Emulation.setCPUThrottlingRate', { rate: cdp });
      };
      app.on('window', (page) => {
        // A window that closes at once is none to slow.
        void one(page).catch(() => undefined);
      });
      await Promise.all(app.windows().map((page) => one(page).catch(() => undefined)));
      await holdMain(app, cdp - 1);
    },
  };
}
