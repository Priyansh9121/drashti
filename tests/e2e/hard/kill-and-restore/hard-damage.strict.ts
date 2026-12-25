import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  cpSync,
  existsSync,
  fstatSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../../helpers/helpers';
import {
  killApp,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  savedLive,
  setUpScreen,
  slidesOf,
} from '../../helpers/helpers';
import { instanceLines } from '../../helpers/log-lines';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../../helpers/shows/placeholder-show';

/*
 * alpha.31, sudden death: what a power cut, a failing disk or another program can leave of Drashti's own files, and the
 * start after it. A sabha is live, Drashti is stopped dead, one file is damaged, and it is started again. Every start
 * must end in one of two ways: the window opens with the library whole and the show back (a damaged small file costs at
 * most what was in it), or a box says in plain words what is wrong and Drashti has gone. Never a program that runs with
 * no window and no word (it also holds the place of the next start), never a library quietly short of what was in it.
 *   A31_DEATH_ONLY=half,zeros    those damages alone (a part of their names)      A31_SEED=1   where the bytes go
 */
const ONLY = process.env['A31_DEATH_ONLY']?.split(',');
const SEED = Number(process.env['A31_SEED'] ?? '1');
const wanted = (name: string) => ONLY === undefined || ONLY.some((o) => name.includes(o));

/** A small generator of its own (mulberry32), so a run can be done again exactly. */
function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bytes by chance, the same for the same seed. */
const bytes = (seed: number) => {
  const random = chance(seed);
  return () => Math.floor(random() * 256);
};

const LIBRARY = 'drashti.sqlite';

/** Bytes `from`..`to` of a file (parts of its length) written over. */
function overwrite(file: string, from: number, to: number, byte: (i: number) => number): void {
  const fd = openSync(file, 'r+');
  try {
    const size = fstatSync(fd).size;
    const start = Math.floor(size * from);
    const part = Buffer.alloc(Math.max(1, Math.floor(size * to) - start));
    for (let i = 0; i < part.length; i++) part[i] = byte(i);
    writeSync(fd, part, 0, part.length, start);
  } finally {
    closeSync(fd);
  }
}
function cut(file: string, to: number): void {
  const fd = openSync(file, 'r+');
  try {
    ftruncateSync(fd, Math.floor(fstatSync(fd).size * to));
  } finally {
    closeSync(fd);
  }
}
/** One whole page of the library (4096 bytes) turned into zeros or noise. */
function page(file: string, n: number, byte: (i: number) => number): void {
  const fd = openSync(file, 'r+');
  try {
    const part = Buffer.alloc(4096);
    for (let i = 0; i < part.length; i++) part[i] = byte(i);
    writeSync(fd, part, 0, part.length, n * 4096);
  } finally {
    closeSync(fd);
  }
}

interface Damage {
  name: string;
  /** Done to the data folder while Drashti is down; what it returns is undone once the start was judged. */
  do: (dir: string, byte: () => number) => unknown;
  /** Only this end is right: the library cannot be read at all, so it must say so. */
  mustSay?: boolean;
  /** The last changes went with the journal: they may be missing, and nothing can tell. */
  mayLose?: boolean;
}

const zero = () => 0;
const db = (dir: string) => join(dir, LIBRARY);
/** The library with what is in its journal put into it first, so the damage alone is what the start meets. */
const alone = (dir: string) => {
  const done = spawnSync('/usr/bin/sqlite3', [db(dir), 'PRAGMA wal_checkpoint(TRUNCATE);'], {
    encoding: 'utf8',
  });
  if (!done.stdout.startsWith('0|')) throw new Error(`No checkpoint: ${done.stdout}${done.stderr}`);
  for (const s of ['-wal', '-shm']) rmSync(`${db(dir)}${s}`, { force: true });
};

const LIBRARY_DAMAGES: Damage[] = [
  { name: 'library cut in half', do: (d) => cut(db(d), 0.5) },
  { name: 'library cut to a tenth', do: (d) => cut(db(d), 0.1) },
  {
    name: 'library cut in half, no journal',
    do: (d) => {
      alone(d);
      cut(db(d), 0.5);
    },
  },
  {
    name: 'library empty (0 bytes), no journal',
    do: (d) => {
      alone(d);
      cut(db(d), 0);
    },
    mustSay: true,
  },
  {
    name: 'library all zeros, no journal',
    do: (d) => {
      alone(d);
      overwrite(db(d), 0, 1, zero);
    },
    mustSay: true,
  },
  {
    name: 'library noise, no journal',
    do: (d, noise) => {
      alone(d);
      overwrite(db(d), 0, 1, noise);
    },
    mustSay: true,
  },
  {
    name: 'library first page zeros',
    do: (d) => {
      alone(d);
      page(db(d), 0, zero);
    },
  },
  {
    name: 'library last half zeros',
    do: (d) => {
      alone(d);
      overwrite(db(d), 0.5, 1, zero);
    },
  },
  ...Array.from({ length: 6 }, (_, i) => ({
    name: `library one page noise ${String(i + 1)}`,
    do: (d: string, noise: () => number) => {
      alone(d);
      page(db(d), 1 + Math.floor((noise() / 256) * (statSync(db(d)).size / 4096 - 1)), noise);
    },
  })),
  { name: 'journal cut in half', do: (d) => cut(`${db(d)}-wal`, 0.5), mayLose: true },
  { name: 'journal zeros', do: (d) => overwrite(`${db(d)}-wal`, 0, 1, zero), mayLose: true },
  { name: 'journal noise', do: (d, noise) => overwrite(`${db(d)}-wal`, 0, 1, noise), mayLose: true },
  { name: 'journal index noise', do: (d, noise) => overwrite(`${db(d)}-shm`, 0, 1, noise) },
  { name: 'library gone, journal left', do: (d) => rmSync(db(d)), mustSay: true },
  {
    name: 'library is a folder',
    do: (d) => {
      alone(d);
      rmSync(db(d));
      mkdirSync(db(d));
    },
    mustSay: true,
  },
  {
    name: 'library read-only',
    do: (d) => {
      for (const s of ['', '-wal', '-shm']) if (existsSync(`${db(d)}${s}`)) chmodSync(`${db(d)}${s}`, 0o444);
    },
    mustSay: true,
  },
  {
    name: 'data folder read-only',
    do: (d) => {
      chmodSync(d, 0o555);
      return () => chmodSync(d, 0o755);
    },
    mustSay: true,
  },
  {
    name: 'library held by another program',
    do: async (d) => {
      // Another program in the middle of a write that never ends (the Mac's own sqlite3).
      const other: ChildProcess = spawn('/usr/bin/sqlite3', [db(d)], { stdio: ['pipe', 'pipe', 'pipe'] });
      other.stdin?.write("BEGIN EXCLUSIVE;\nSELECT 'held';\n");
      await new Promise<void>((resolve, reject) => {
        other.stdout?.once('data', () => resolve());
        other.stderr?.once('data', (e: Buffer) => reject(new Error(e.toString())));
      });
      return () => {
        other.kill('SIGKILL');
      };
    },
    mustSay: true,
  },
];

const RUBBISH: [string, string | Buffer][] = [
  ['empty', ''],
  ['zeros', Buffer.alloc(700)],
  ['half', 'HALF'],
  ['noise', Buffer.from(Array.from({ length: 700 }, bytes(SEED)))],
  ['null', 'null'],
  ['list', '[]'],
  ['words', '"rubbish"'],
  ['wrong kinds', 'WRONG'],
];

/** The same JSON with every value of another kind: what a schema that trusts its file falls over. */
function wrongKinds(v: unknown): unknown {
  if (Array.isArray(v)) return { 0: v.map(wrongKinds) };
  if (v !== null && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'version' ? x : wrongKinds(x)]));
  if (typeof v === 'string') return 7;
  if (typeof v === 'number') return 'seven';
  if (typeof v === 'boolean') return null;
  return ['rubbish'];
}

/** What Drashti said in a box, where a start has no window: kept by a stand-in for Electron's own. */
const saidFile = (dir: string) => `${dir}.said`;
function boxesHook(dir: string): string {
  const hook = join(mkdtempSync(join(tmpdir(), 'drashti-hook-')), 'boxes.cjs');
  writeFileSync(
    hook,
    `const { dialog } = require('electron'); const fs = require('node:fs');
     const box = (title, text) => { fs.appendFileSync(${JSON.stringify(saidFile(dir))}, JSON.stringify({ title, text }) + '\\n'); };
     Object.defineProperty(dialog, 'showErrorBox', { configurable: true, get: () => box, set: () => undefined });`,
  );
  return hook;
}

interface Found {
  how: 'open' | 'quit' | 'nothing';
  said: string[];
  ms: number;
}

interface Started {
  /** Null: gone before Playwright had it. */
  app: ElectronApplication | null;
  /** Killed, unless it has gone by itself (Playwright knows no process of one that has). */
  end: () => Promise<void>;
  found: Found;
}
async function startOn(dir: string, hook: string): Promise<Started> {
  rmSync(saidFile(dir), { force: true });
  const began = Date.now();
  const app = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }, dir, {}, ['-r', hook]).then(
    (started) => started.app,
    (error: unknown) => {
      if (!String(error).includes('has been closed')) throw error;
      return null;
    },
  );
  const child = app?.process();
  const gone = () => child?.exitCode !== null || child.signalCode !== null;
  let how: Found['how'] = 'nothing';
  await expect
    .poll(
      async () => {
        if (gone()) how = 'quit';
        else {
          const up = await app
            ?.windows()
            .find((p) => p.url().includes('index.html'))
            ?.locator('span[hidden][data-testid="app-info"]')
            .textContent({ timeout: 1000 })
            .catch(() => null);
          if (/Electron \d/u.test(up ?? '')) how = 'open';
        }
        return how;
      },
      { timeout: 45_000 },
    )
    .not.toBe('nothing')
    .catch(() => undefined);
  const file = saidFile(dir);
  const said = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [];
  const end = async () => {
    if (app && !gone()) await killApp(app);
  };
  return { app, end, found: { how, said, ms: Date.now() - began } };
}

/** The library as the operator has it, and what is up. */
const contents = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const tried = async <T>(what: () => Promise<T>) => {
      try {
        return await what();
      } catch (e) {
        return `FAILED: ${String(e).slice(0, 200)}`;
      }
    };
    const state = (await d.engine.snapshot()).state;
    return {
      presentations: await tried(async () => (await d.library.listPresentations()).map((p) => p.name).sort()),
      media: await tried(async () => (await d.library.listMedia()).map((m) => m.name).sort()),
      playlists: await tried(async () => JSON.stringify(await d.playlists.tree()).length > 20),
      slide: state.layers.slide?.slideIndex ?? null,
      screens: await tried(async () => (await d.screens.get()).groups.length),
      recovery: await tried(async () => (await d.app.recovery()) !== null),
      alerts: [
        ...document.querySelectorAll('[role="alert"],[role="status"],[role="alertdialog"],[role="dialog"]'),
      ]
        .map((e) => e.textContent.trim().slice(0, 300))
        .filter(Boolean),
    };
  });

let dir = '';
let kept = '';
let hook = '';
let before: Awaited<ReturnType<typeof contents>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  console.log(`seed ${String(SEED)}`);
  const { app, userData } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  dir = userData;
  hook = boxesHook(dir);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  await outputPage(app);
  await setUpPlaceholderShow(win, { video: true });
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
  await savedLive(dir, (s) => s.slide?.slideIndex === 1);
  // A few settings, so their files are there to be damaged.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.appearance.setMotion('lively');
  });
  before = await contents(win);
  await killApp(app);
  kept = join(mkdtempSync(join(tmpdir(), 'drashti-kept-')), 'data');
  // Chromium's own locks (links to nowhere once it has gone) stay behind.
  cpSync(dir, kept, { recursive: true, filter: (from) => !from.includes('/Singleton') });
  console.log(
    `The data folder: ${readdirSync(kept)
      .map((n) => `${n} ${String(statSync(join(kept, n)).size)}`)
      .join(', ')}`,
  );
});

const putBack = () => {
  rmSync(dir, { recursive: true, force: true });
  cpSync(kept, dir, { recursive: true, preserveTimestamps: true });
};

/** Start on the damaged folder, say what came of it, and judge it. */
async function judge({ name, mustSay = false, mayLose = false }: Damage): Promise<void> {
  const { app, end, found } = await startOn(dir, hook);
  const mainLog = instanceLines(dir)
    .filter((l) => /WARN|ERROR/iu.test(l))
    .map((l) => l.slice(0, 260));
  try {
    if (app && found.how === 'open') {
      const win = await operatorPage(app);
      const now = await contents(win);
      console.log(
        `${name}: OPEN in ${String(found.ms)} ms, slide ${String(now.slide)}, recovery ${String(now.recovery)}, said ${JSON.stringify(found.said)}, alerts ${JSON.stringify(now.alerts)}\n    ${mainLog.join('\n    ')}`,
      );
      expect
        .soft(mustSay, `${name}: a library that cannot be read must be said, not opened over`)
        .toBe(false);
      if (mayLose) return;
      expect.soft(now.presentations, `${name}: every presentation is there`).toEqual(before.presentations);
      expect.soft(now.media, `${name}: every media file is there`).toEqual(before.media);
      expect.soft(now.playlists, `${name}: the playlists are there`).toBe(before.playlists);
      expect.soft(now.screens, `${name}: the screens are there`).toBe(before.screens);
      expect.soft(now.slide, `${name}: the slide is back`).toBe(before.slide);
      return;
    }
    console.log(
      `${name}: ${found.how.toUpperCase()} after ${String(found.ms)} ms, said ${JSON.stringify(found.said)}\n    ${mainLog.join('\n    ')}`,
    );
    expect(
      found.how,
      `${name}: Drashti runs with no window: nobody can tell, and it holds the next start`,
    ).toBe('quit');
    expect(found.said.length, `${name}: Drashti went without a word`).toBeGreaterThan(0);
    for (const s of found.said)
      expect(s, `${name}: said in plain words`).not.toMatch(/SQLITE|errno|undefined/u);
  } finally {
    await end();
  }
}

for (const [i, damage] of LIBRARY_DAMAGES.entries())
  test(`${damage.name}: opens whole, or says so and goes`, async () => {
    test.skip(!wanted(damage.name), 'not asked for');
    test.setTimeout(120_000);
    putBack();
    const undo = (await damage.do(dir, bytes(SEED * 1000 + i))) as (() => void) | undefined;
    try {
      await judge(damage);
    } finally {
      undo?.();
    }
  });

for (const [kind, rubbish] of RUBBISH.filter(([k]) => wanted(`rubbish ${k}`)))
  test(`rubbish ${kind}: with every small file of Drashti's own so at once, it opens with the library whole`, async () => {
    test.setTimeout(120_000);
    putBack();
    const spoilt: string[] = [];
    for (const name of readdirSync(dir)) {
      // The access list's answer is a lock, not a setting: without it the computer is not let in, as it should be.
      if (!name.endsWith('.json') || name === 'access.json') continue;
      const file = join(dir, name);
      const was = readFileSync(file);
      writeFileSync(
        file,
        rubbish === 'HALF'
          ? was.subarray(0, Math.floor(was.length / 2))
          : rubbish === 'WRONG'
            ? JSON.stringify(wrongKinds(JSON.parse(was.toString('utf8'))))
            : rubbish,
      );
      spoilt.push(name);
    }
    console.log(`spoilt: ${spoilt.join(', ')}`);
    const { app, end, found } = await startOn(dir, hook);
    try {
      expect(found.how, `rubbish ${kind}: it opens (said: ${found.said.join(' ')})`).toBe('open');
      if (!app) return;
      const win = await operatorPage(app);
      const now = await contents(win);
      console.log(
        `rubbish ${kind}: OPEN, slide ${String(now.slide)}, alerts ${JSON.stringify(now.alerts)}\n    ${instanceLines(
          dir,
        )
          .filter((l) => /WARN|ERROR/iu.test(l))
          .map((l) => l.slice(0, 260))
          .join('\n    ')}`,
      );
      expect(now.presentations).toEqual(before.presentations);
      expect(now.media).toEqual(before.media);
      expect(now.screens).toBe(before.screens);
    } finally {
      await end();
    }
  });
