import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import { dispatch, makeClip } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';

/*
 * What holds Main's thread while a show runs (alpha.33). Everything a hall sees goes through that one thread, so what
 * holds it 2 ms here holds a slide back 10 ms or more on the computers mandirs have. With a library of some size, a
 * playlist of 200 rows, a deck of 300 slides and a hall screen, for each action:
 *   held     Main's longest unbroken turn (ms, its profiler's), and whose code it was in
 *   waited   what it stood still for: files, the disk's own "it is on me" (fsync), programs waited for
 *   sent     the messages to the windows, how many and how big, the biggest first
 * Judged, whatever the computer: while a show runs Main waits for no disk flush and no program, and no message of a
 * press is bigger than MOST_BYTES. A33_ONLY=next,idle takes those actions alone; A33_JUDGE=0 says figures only.
 */
const ONLY = process.env['A33_ONLY']?.split(',');
const JUDGED = process.env['A33_JUDGE'] !== '0';
const MOST_BYTES = 150_000;
const PHOTOS = 60;

interface Waited {
  what: string;
  ms: number;
}
interface Watch {
  on: boolean;
  sent: Record<string, { times: number; bytes: number }>;
  waited: Waited[];
}
interface Profile {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number };
    children?: number[];
  }[];
  samples: number[];
  timeDeltas: number[];
}
interface Inspector {
  post: (what: string, then?: unknown, done?: unknown) => void;
}
type MainGlobals = typeof globalThis & { a33?: Watch; a33Profiler?: Inspector };

/** Main's own synchronous calls and its messages, noted from now on; its profiler ready. */
const watchMain = (app: ElectronApplication) =>
  app.evaluate(({ webContents }) => {
    const g = globalThis as MainGlobals;
    const watch: Watch = { on: false, sent: {}, waited: [] };
    g.a33 = watch;
    const from = () =>
      (new Error().stack ?? '')
        .split('\n')
        .slice(3)
        .filter((line) => line.includes('/out/main/'))
        .slice(0, 3)
        .map((line) => /at (?:async )?(\S+)/u.exec(line)?.[1] ?? '?')
        .join(' < ');
    const { syncBuiltinESMExports } = process.getBuiltinModule('node:module');
    for (const [name, module] of [
      ['fs', process.getBuiltinModule('node:fs')],
      ['child_process', process.getBuiltinModule('node:child_process')],
    ] as const) {
      const all = module as unknown as Record<string, unknown>;
      for (const [key, real] of Object.entries(all)) {
        if (!key.endsWith('Sync') || typeof real !== 'function') continue;
        const call = real as (this: unknown, ...args: unknown[]) => unknown;
        all[key] = Object.assign(function (this: unknown, ...args: unknown[]) {
          if (!watch.on) return call.apply(this, args);
          const began = performance.now();
          try {
            return call.apply(this, args);
          } finally {
            const flushed = args.some(
              (a) => typeof a === 'object' && a !== null && (a as { flush?: unknown }).flush === true,
            );
            watch.waited.push({
              what: `${name}.${key}${flushed ? ' flushed' : ''} by ${from()}`,
              ms: performance.now() - began,
            });
          }
        }, real);
      }
    }
    syncBuiltinESMExports();
    const { serialize } = process.getBuiltinModule('node:v8');
    const page = webContents.getAllWebContents().find((w) => !w.isDestroyed());
    if (!page) throw new Error('no window');
    const frames = Object.getPrototypeOf(page.mainFrame) as Record<string, unknown>;
    const send = frames['send'] as (this: unknown, channel: string, ...args: unknown[]) => void;
    frames['send'] = function (this: Electron.WebFrameMain, channel: string, ...args: unknown[]) {
      if (watch.on) {
        const line = `${/([\w-]+)\.html/u.exec(this.url)?.[1] ?? 'page'} ${channel}`;
        const seen = (watch.sent[line] ??= { times: 0, bytes: 0 });
        seen.times += 1;
        seen.bytes = Math.max(seen.bytes, serialize(args).byteLength);
      }
      send.call(this, channel, ...args);
    };
    const { Session } = process.getBuiltinModule('node:inspector');
    const session = new Session();
    session.connect();
    session.post('Profiler.enable');
    session.post('Profiler.setSamplingInterval', { interval: 200 });
    g.a33Profiler = session as unknown as Inspector;
  });

/** Watch either the messages and waits, or (alone, as measuring those costs time) the turns. */
const begin = (app: ElectronApplication, turns: boolean) =>
  app.evaluate(
    (_e, turns) =>
      new Promise<void>((resolve) => {
        const g = globalThis as MainGlobals;
        if (turns) {
          g.a33Profiler?.post('Profiler.start', () => {
            resolve();
          });
          return;
        }
        if (g.a33) Object.assign(g.a33, { on: true, sent: {}, waited: [] });
        resolve();
      }),
    turns,
  );
const endWatch = (app: ElectronApplication) =>
  app.evaluate(() => {
    const watch = (globalThis as MainGlobals).a33;
    if (!watch) throw new Error('Main is not watched');
    watch.on = false;
    return { sent: watch.sent, waited: watch.waited };
  });
const endTurns = (app: ElectronApplication) =>
  app.evaluate(
    () =>
      new Promise<string>((resolve) => {
        (globalThis as MainGlobals).a33Profiler?.post(
          'Profiler.stop',
          (_error: unknown, result: { profile: unknown }) => {
            resolve(JSON.stringify(result.profile));
          },
        );
      }),
  );

/** Main's longest turns: how long, and the ways down into the code that took the most of each. */
function longest(profile: Profile, how: number): { ms: number; in: string[] }[] {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const child of n.children ?? []) parent.set(child, n.id);
  const way = new Map<number, string>();
  const wayOf = (id: number) => {
    const known = way.get(id);
    if (known !== undefined) return known;
    const names: string[] = [];
    let own = 0;
    for (let at: number | undefined = id; at !== undefined && own < 7; at = parent.get(at)) {
      const frame = byId.get(at)?.callFrame;
      if (!frame || frame.functionName === '(root)') break;
      const mine = frame.url.includes('/out/main/');
      if (mine) own += 1;
      if (mine || names.length === 0)
        names.push(`${frame.functionName || 'anonymous'}${mine ? `:${String(frame.lineNumber + 1)}` : ''}`);
    }
    const said = names.join(' < ');
    way.set(id, said);
    return said;
  };
  const turns: { ms: number; by: Map<string, number> }[] = [];
  let turn: { ms: number; by: Map<string, number> } | null = null;
  profile.samples.forEach((id, i) => {
    const name = byId.get(id)?.callFrame.functionName;
    if (name === '(idle)' || name === '(program)') {
      turn = null;
      return;
    }
    // A sample's own time is until the next one.
    const ms = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    if (!turn) turns.push((turn = { ms: 0, by: new Map() }));
    turn.ms += ms;
    turn.by.set(wayOf(id), (turn.by.get(wayOf(id)) ?? 0) + ms);
  });
  return turns
    .sort((a, b) => b.ms - a.ms)
    .slice(0, how)
    .map((t) => ({
      ms: Math.round(t.ms * 10) / 10,
      in: [...t.by]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([w, ms]) => `${ms.toFixed(1)} ${w}`),
    }));
}

test('Main never stands still while a show runs', async () => {
  test.setTimeout(900_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-main-'));
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1' });
  const wrong: string[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const texts = Array.from({ length: 300 }, (_, i) => {
      const file = join(dir, `Placeholder kirtan ${String(i + 1)}.txt`);
      writeFileSync(
        file,
        Array.from(
          { length: 3 + (i % 8) },
          (_, k) => `Placeholder ${String(i)} ${String(k)}\nનમૂના પંક્તિ`,
        ).join('\n\n'),
      );
      return file;
    });
    const ids: string[] = [];
    for (let i = 0; i < texts.length; i += 100)
      ids.push(...(await importAndGetIds(win, texts.slice(i, i + 100))));
    const [video = ''] = await importAndGetIds(win, [
      makeClip(join(dir, 'Placeholder clip.mp4'), 'owner', 20),
    ]);
    const made = await win.evaluate(
      async ({ ids, look }) => {
        const d = (globalThis as PageGlobals).drashti;
        const words = Array.from(
          { length: 300 },
          (_, i) => `Placeholder ${String(i)}\nનમૂના પંક્તિ ${String(i)}`,
        );
        const deck = await d.library.newFromWords('Placeholder long deck', words.join('\n\n'));
        if (!deck.ok) throw new Error(deck.message);
        const list = await d.playlists.create('Placeholder long playlist', null, false);
        if (!list.ok) throw new Error(list.message);
        const added = await d.playlists.addItems(
          list.ids[0] ?? '',
          null,
          Array.from({ length: 200 }, (_, i) => ({
            kind: 'presentation' as const,
            presentationId: ids[i % ids.length] ?? '',
          })),
        );
        if (!added.ok) throw new Error(added.message);
        const third = await d.lowerThirds.save(null, {
          lines: ['Placeholder name', 'Placeholder title', ''],
          look,
          where: 'hall',
          animation: 'fade-quick',
        });
        if (!third.ok) throw new Error(third.message);
        const timer = await d.timers.create({
          name: 'Placeholder countdown',
          kind: 'countdown',
          durationMs: 3_600_000,
          targetTime: null,
          allowsOverrun: false,
        });
        if (!timer.ok) throw new Error(timer.message);
        return { deck: deck.id, timer: (timer as unknown as { id: string }).id };
      },
      { ids, look: DEFAULT_LOWER_THIRD_LOOK },
    );
    // A camera's photos, larger than any screen: each has a copy of the screens' size, and a look that names it.
    const photo = Buffer.from(
      await win.evaluate(() => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [4000, 3000];
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        for (let i = 0; i < 300; i++) {
          ctx.fillStyle = `hsl(${String((i * 47) % 360)} 50% 50%)`;
          ctx.fillRect((i * 397) % 4000, (i * 211) % 3000, 500, 400);
        }
        return canvas.toDataURL('image/jpeg', 0.8).split(',')[1] ?? '';
      }),
      'base64',
    );
    await importAndGetIds(
      win,
      Array.from({ length: PHOTOS }, (_, i) => {
        const file = join(dir, `Placeholder photo ${String(i)}.jpg`);
        writeFileSync(file, Buffer.concat([photo, Buffer.from(`photo ${String(i)}`)]));
        return file;
      }),
    );
    await letTimePass(win, 15_000, 'what the start and the imports left to do is done');
    await watchMain(app);
    const must = async (command: Record<string, unknown>) => {
      const done = await dispatch(win, command);
      if (!done.ok) throw new Error(`${String(command['type'])} was refused: ${JSON.stringify(done)}`);
    };
    const next = async (times: number) => {
      for (let i = 0; i < times; i++) {
        await must({ type: 'next' });
        await letTimePass(win, 150, 'between two presses');
      }
    };
    const click = (id: string) => win.getByTestId(id).first().click();
    const shut = () => win.keyboard.press('Escape');
    const add = async (count: number) => {
      const files = Array.from({ length: count }, (_, i) => {
        const file = join(dir, `Placeholder more ${String(Date.now())} ${String(i)}.txt`);
        writeFileSync(file, `Placeholder more ${String(i)}`);
        return file;
      });
      await importAndGetIds(win, files);
    };
    interface Action {
      name: string;
      go: () => Promise<unknown>;
      /** After it, for what it started to end (ms). */
      settle?: number;
      /** Before it, unmeasured. */
      set?: () => Promise<unknown>;
    }
    const actions: Action[] = [
      { name: 'live', go: () => must({ type: 'goLive', presentationId: made.deck, slideIndex: 0 }) },
      { name: 'next', go: () => next(12) },
      { name: 'idle', go: () => letTimePass(win, 15_000, 'a slide stands') },
      { name: 'timer', go: () => must({ type: 'startTimer', timerId: made.timer }), settle: 4000 },
      { name: 'next-timer', go: () => next(8) },
      { name: 'library', go: () => click('library-button'), settle: 1500 },
      { name: 'song', go: () => win.getByTestId('presentation-row').nth(5).click(), settle: 1500 },
      { name: 'library-shut', go: () => click('library-close') },
      ...['lower-thirds', 'messages', 'timers', 'audio', 'stage', 'chat'].map((tool) => ({
        name: `tool-${tool}`,
        go: () => openSection(win, tool as Parameters<typeof openSection>[1]),
      })),
      {
        name: 'third',
        set: () => openSection(win, 'lower-thirds'),
        go: () => click('lower-third-show'),
        settle: 1500,
      },
      { name: 'phones', go: () => click('open-network'), settle: 3000 },
      { name: 'phones-shut', go: shut },
      {
        name: 'screens',
        go: () => win.getByRole('button', { name: 'Screens', exact: true }).click(),
        settle: 7000,
      },
      { name: 'screens-shut', go: shut },
      { name: 'stream', go: () => click('open-stream'), settle: 3000 },
      { name: 'stream-shut', go: shut },
      {
        name: 'playlist',
        go: () => win.getByTestId('playlist-node').filter({ hasText: 'Placeholder long playlist' }).click(),
        settle: 3000,
      },
      { name: 'import', go: () => add(20), settle: 4000 },
      { name: 'rename', go: () => rename(win, made.deck, `Placeholder ${String(Date.now())}`), settle: 1000 },
      {
        name: 'video',
        go: () =>
          must({
            type: 'setBackground',
            background: { kind: 'media', mediaId: video, media: 'video', fit: 'fill', loop: true },
          }),
        settle: 5000,
      },
      { name: 'clear', go: () => must({ type: 'clearAll' }), settle: 2000 },
    ];
    // Everything twice: first the messages and the waits; then, as noting those costs time itself, the turns.
    for (const turns of [false, true])
      for (const { name, go, set, settle = 700 } of actions) {
        await set?.();
        await begin(app, turns);
        await go();
        await letTimePass(win, settle, 'the last of it is done');
        const asked = !ONLY || ONLY.includes(name);
        if (turns) {
          const profile = JSON.parse(await endTurns(app)) as Profile;
          if (asked)
            for (const t of longest(profile, 3)) {
              console.log(`A33 ${name}: held ${String(t.ms)} ms`);
              if (t.ms >= 1.5) for (const line of t.in) console.log(`A33 ${name}:    ${line}`);
            }
          continue;
        }
        const { sent, waited } = await endWatch(app);
        if (!asked) continue;
        const all = Object.entries(sent).sort((a, b) => b[1].bytes * b[1].times - a[1].bytes * a[1].times);
        for (const [line, s] of all.slice(0, 8))
          console.log(`A33 ${name}: sent ${line} ×${String(s.times)}, ${String(s.bytes)} bytes at most`);
        const by = new Map<string, { times: number; ms: number }>();
        for (const w of waited) {
          const was = by.get(w.what) ?? { times: 0, ms: 0 };
          by.set(w.what, { times: was.times + 1, ms: was.ms + w.ms });
        }
        for (const [what, w] of [...by].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8))
          console.log(`A33 ${name}: waited ${w.ms.toFixed(2)} ms, ×${String(w.times)}, ${what}`);
        for (const what of by.keys())
          if (/fsync|fdatasync| flushed|child_process/iu.test(what))
            wrong.push(`${name}: Main waits, ${what}`);
        // Every picture's look, for a name: each thumbnail in the window was drawn again.
        if (name === 'rename' && all.some(([line]) => line.includes('looks-changed')))
          wrong.push('rename: every picture’s look is told again');
        for (const [line, s] of all)
          if (s.bytes > MOST_BYTES) wrong.push(`${name}: ${line} is ${String(s.bytes)} bytes`);
      }
  } finally {
    await app.close();
  }
  if (JUDGED) expect(wrong, 'what held Main while a show ran').toEqual([]);
});

const rename = (win: Page, id: string, name: string) =>
  win.evaluate(
    async ({ id, name }) => {
      const done = await (globalThis as PageGlobals).drashti.library.renamePresentation(id, name);
      if (!done.ok) throw new Error(done.message);
    },
    { id, name },
  );
