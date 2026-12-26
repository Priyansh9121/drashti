import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { API_ROUTES } from '../../../src/main/network/server/server';
import { chance } from '../network/bad-wifi';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * Every request the main process answers (alpha.31's hard tests), by hand, through the heavy lane: from wrong senders
 * (nothing may answer), then from the operator window with rubbish, seeded (nothing may crash, hang or hold the show
 * up). What reaches outside Drashti is stood in for first: dialogs, the shell, quitting, other programs, and any
 * address but this computer's. A31_SEED=<n> repeats a run's chance, A31_ROUNDS=<n> how often each channel is asked.
 */

const SEED = Number(process.env['A31_SEED'] ?? 31);
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? 6);

test('no channel answers a wrong sender, and none crashes, hangs or holds the show up on rubbish', async () => {
  test.setTimeout(20 * 60_000);
  console.log(`IPC seed ${SEED}, ${ROUNDS} rounds`);
  const elsewhere = mkdtempSync(join(tmpdir(), 'drashti-ipc-'));
  // Signing out for another Gmail is asked too: Drashti would start again as the test closes it, and never be closed.
  const { app } = await launchApp({
    DRASHTI_TEST_DOWNLOADS_DIR: elsewhere,
    DRASHTI_TEST_NO_RELAUNCH: '1',
  });
  const operator = await operatorPage(app);
  await operatorReady(operator);
  await setUpScreen(operator);
  await outputReady(await outputPage(app));
  const show = await setUpPlaceholderShow(operator);

  const found = await app.evaluate(
    async (electron, { SEED, ROUNDS, ids, elsewhere }) => {
      const { app, BrowserWindow, clipboard, dialog, ipcMain, net, session, shell } = electron;
      const { autoUpdater, desktopCapturer, systemPreferences } = electron;
      const outside: Record<string, number> = {};
      const note = (what: string) => void (outside[what] = (outside[what] ?? 0) + 1);
      const undo: (() => void)[] = [];
      const put = (target: object, name: string, value: unknown) => {
        const was = (target as Record<string, unknown>)[name];
        undo.push(() =>
          Object.defineProperty(target, name, { configurable: true, writable: true, value: was }),
        );
        try {
          Object.defineProperty(target, name, { configurable: true, writable: true, value });
          if ((target as Record<string, unknown>)[name] !== value) note(`NOT stood in for: ${name}`);
        } catch {
          note(`NOT stood in for: ${name}`);
        }
      };
      // ---- what reaches outside Drashti, stood in for
      process.chdir(elsewhere);
      for (const name of ['showMessageBox', 'showOpenDialog', 'showSaveDialog'])
        put(dialog, name, () => {
          note(`dialog ${name}`);
          return Promise.resolve({ response: 1, canceled: true, filePaths: [], checkboxChecked: false });
        });
      put(dialog, 'showMessageBoxSync', () => 1);
      put(dialog, 'showOpenDialogSync', () => undefined);
      put(dialog, 'showSaveDialogSync', () => undefined);
      put(dialog, 'showErrorBox', () => note('dialog showErrorBox'));
      for (const name of ['openExternal', 'openPath', 'showItemInFolder', 'trashItem', 'beep'])
        put(shell, name, () => {
          note(`shell ${name}`);
          return Promise.resolve('');
        });
      for (const name of ['quit', 'exit', 'relaunch', 'setLoginItemSettings', 'setAsDefaultProtocolClient'])
        put(app, name, () => note(`app ${name}`));
      // Diagnostics go to the Desktop, unasked: never this Mac's own.
      const getPath = app.getPath.bind(app);
      put(app, 'getPath', (name: Parameters<typeof getPath>[0]) =>
        ['desktop', 'documents', 'downloads', 'home', 'music', 'pictures', 'videos'].includes(name)
          ? elsewhere
          : getPath(name),
      );
      put(systemPreferences, 'askForMediaAccess', () => {
        note('asked for the camera or microphone');
        return Promise.resolve(false);
      });
      put(desktopCapturer, 'getSources', () => {
        note('asked for the screen');
        return Promise.resolve([]);
      });
      for (const name of ['checkForUpdates', 'quitAndInstall'])
        put(autoUpdater, name, () => note(`updater ${name}`));
      put(process, 'exit', () => note('process exit'));
      for (const name of ['writeText', 'write', 'writeImage', 'writeHTML', 'clear'])
        put(clipboard, name, () => note(`clipboard ${name}`));
      // The Mac's own print panel holds an app that quits until somebody answers it.
      const contents = Object.getPrototypeOf(BrowserWindow.getAllWindows()[0]?.webContents) as object;
      put(contents, 'print', (_options: unknown, done?: (ok: boolean, why: string) => void) => {
        note('print');
        done?.(false, 'Print job canceled');
      });
      for (const name of ['close', 'destroy'])
        put(BrowserWindow.prototype, name, () => note(`window ${name}`));
      for (const by of [
        net,
        globalThis,
        session.defaultSession,
        Object.getPrototypeOf(session.defaultSession),
      ])
        put(by as object, 'fetch', () => {
          note('a fetch');
          return Promise.reject(new Error('stood in for'));
        });
      put(net, 'request', () => {
        note('net request');
        throw new Error('stood in for');
      });
      const child = process.getBuiltinModule('node:child_process');
      for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'])
        put(child, name, (program: unknown) => {
          note(`program ${name} ${String(program).split('/').at(-1)}`);
          throw new Error('stood in for');
        });
      process.getBuiltinModule('node:module').syncBuiltinESMExports();
      const socket = process.getBuiltinModule('node:net').Socket.prototype as unknown as {
        connect: (this: object, ...a: unknown[]) => unknown;
      };
      const connect = socket.connect;
      put(socket, 'connect', function (this: { destroy(e: Error): void }, ...args: unknown[]) {
        const first = (Array.isArray(args[0]) ? args[0][0] : args[0]) as { host?: string } | undefined;
        if (first?.host && !['127.0.0.1', '::1', 'localhost'].includes(first.host)) {
          note('an address outside');
          this.destroy(new Error('stood in for'));
          return this;
        }
        return connect.apply(this, args);
      });
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ['http://*/*', 'https://*/*'] },
        (d, done) => {
          const local = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/u.test(d.url);
          if (!local) note('a page asked outside');
          done({ cancel: !local });
        },
      );

      // Before anything is asked: a run that could reach this Mac's own things is no run.
      const bare = Object.keys(outside).filter((what) => what.startsWith('NOT'));
      if (bare.length > 0) {
        for (const back of undo.reverse()) back();
        throw new Error(bare.join(', '));
      }

      // ---- the senders
      type Handler = (event: unknown, ...args: unknown[]) => unknown;
      const handlers = new Map(
        // Drashti's own, each "area:request": Electron keeps one of its own there too.
        [...(ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })._invokeHandlers].filter(([c]) =>
          c.includes(':'),
        ),
      );
      const windows = BrowserWindow.getAllWindows();
      const main = windows.find((w) => w.webContents.getURL().includes('/index.html'));
      const hall = windows.find((w) => w.webContents.getURL().includes('/output.html'));
      if (!main || !hall) throw new Error('The operator and an output window are to be open.');
      const from = (sender: unknown, senderFrame: unknown) => ({
        sender,
        senderFrame,
        type: 'frame',
        processId: 1,
        frameId: 1,
        reply: () => undefined,
        returnValue: undefined,
      });
      const right = from(main.webContents, main.webContents.mainFrame);
      const wrong: Record<string, unknown> = {
        'no sender': from(undefined, undefined),
        'no frame': from(main.webContents, null),
        'an empty event': {},
        'the hall’s frame in the operator’s name': from(main.webContents, hall.webContents.mainFrame),
        'the operator’s frame in the hall’s name': from(hall.webContents, main.webContents.mainFrame),
        'a frame that only says its address': from(main.webContents, { url: main.webContents.getURL() }),
        'a made-up sender': from(
          {
            id: 1,
            getURL: () => main.webContents.getURL(),
            mainFrame: main.webContents.mainFrame,
            isDestroyed: () => false,
          },
          main.webContents.mainFrame,
        ),
      };
      const uncaught: string[] = [];
      const caught = (e: unknown) =>
        uncaught.push(String((e as { stack?: string } | null | undefined)?.stack ?? e).slice(0, 600));
      process.on('uncaughtException', caught);
      process.on('unhandledRejection', caught);

      const answered: string[] = [];
      for (const [channel, handler] of handlers)
        for (const [who, event] of Object.entries(wrong)) {
          try {
            await handler(event);
            answered.push(`${channel} answered ${who}`);
          } catch (error) {
            if (!(error instanceof Error) || !error.message.includes('Refused'))
              answered.push(`${channel}, ${who}: ${String(error).slice(0, 160)}`);
          }
        }
      const hallMay: string[] = [];
      const hallEvent = from(hall.webContents, hall.webContents.mainFrame);

      // ---- rubbish, seeded
      let a = SEED >>> 0;
      const roll = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const pick = <T>(of: readonly T[]): T => of[Math.floor(roll() * of.length)] as T;
      const KEYS = [
        'id',
        'ids',
        'name',
        'type',
        'kind',
        'presentationId',
        'playlistId',
        'mediaId',
        'itemId',
        'slideIndex',
        'value',
        'on',
        'path',
        'rev',
        'session',
        'x',
        'y',
        'color',
        'look',
        '__proto__',
        'constructor',
        'text',
        'timerId',
        'screenId',
        'groupId',
        'at',
        'slides',
        'elements',
      ];
      const rubbish = (depth = 0): unknown => {
        switch (Math.floor(roll() * (depth > 3 ? 11 : 15))) {
          case 0:
            return undefined;
          case 1:
            return null;
          case 2:
            return pick([NaN, Infinity, -1, 0, 1, 1.5, 2 ** 53, -(2 ** 31), 1e308]);
          case 3:
            return pick([true, false]);
          case 4:
            return pick([
              '',
              ' ',
              '\u0000',
              '\ud800',
              '__proto__',
              '/nonexistent-drashti/x',
              '%s%n',
              "'; DROP TABLE presentations; --",
              'નમૂના',
            ]);
          case 5:
            return 'x'.repeat(pick([300, 70_000, 2_000_000]));
          case 6:
          case 7:
            return pick(ids);
          case 8:
            return new Date(NaN);
          case 9:
            return new Uint8Array(pick([0, 3, 100_000]));
          case 10:
            return new Map([[rubbishKey(), 1]]);
          case 11:
            return Array.from({ length: pick([0, 1, 3, 2000]) }, () => pick([null, 0, ...ids]));
          default:
            return Object.fromEntries(
              Array.from({ length: Math.floor(roll() * 7) }, () => [pick(KEYS), rubbish(depth + 1)]),
            );
        }
      };
      const rubbishKey = () => pick(KEYS);
      const said = (args: unknown[]) => {
        try {
          return JSON.stringify(args).slice(0, 200);
        } catch {
          return '(cannot be said)';
        }
      };
      const slow: string[] = [];
      const hung: string[] = [];
      let asked = 0;
      let refused = 0;
      for (let round = 0; round < ROUNDS; round++)
        for (const [channel, handler] of handlers) {
          const args = round === 0 ? [] : Array.from({ length: 1 + Math.floor(roll() * 4) }, () => rubbish());
          for (const event of round % 3 === 2 ? [right, hallEvent] : [right]) {
            asked += 1;
            const began = performance.now();
            let blocked = 0;
            try {
              const answer = Promise.resolve(handler(event, ...args));
              blocked = performance.now() - began;
              const within = await Promise.race([
                answer.then(() => 'done'),
                new Promise((resolve) => setTimeout(() => resolve('hung'), 10_000)),
              ]);
              if (within === 'hung') hung.push(`${channel} ${said(args)}`);
              if (event === hallEvent && within === 'done') hallMay.push(channel);
            } catch {
              refused += 1;
              if (blocked === 0) blocked = performance.now() - began;
            }
            // Asked again before it is called slow: a busy Mac holds up any one of them.
            if (blocked > 250) {
              const again = performance.now();
              try {
                Promise.resolve(handler(event, ...args)).catch(() => undefined);
              } catch {
                // Refused, as before.
              }
              blocked = Math.min(blocked, performance.now() - again);
            }
            if (blocked > 250)
              slow.push(`${channel} held the main process ${Math.round(blocked)} ms ${said(args)}`);
          }
        }
      // The one-way messages.
      let told = 0;
      for (const name of ipcMain.eventNames())
        for (const event of [right, hallEvent, ...Object.values(wrong)])
          for (let i = 0; i < ROUNDS; i++) {
            told += 1;
            try {
              ipcMain.emit(
                String(name),
                event,
                ...Array.from({ length: Math.floor(roll() * 3) }, () => rubbish()),
              );
            } catch (error) {
              uncaught.push(`one-way ${String(name)}: ${String((error as Error).stack).slice(0, 400)}`);
            }
          }
      // eslint-disable-next-line no-restricted-syntax -- in the main process: what was asked may fail after its answer, and is listened for 3 s more
      await new Promise((resolve) => setTimeout(resolve, 3000));
      process.off('uncaughtException', caught);
      process.off('unhandledRejection', caught);
      // As it was, so that Drashti can quit.
      for (const back of undo.reverse()) back();
      return {
        channels: handlers.size,
        asked,
        refused,
        told,
        answered,
        hallMay: [...new Set(hallMay)].sort(),
        slow,
        hung,
        uncaught,
        outside,
        memoryMb: Math.round(process.memoryUsage().rss / 1e6),
      };
    },
    { SEED, ROUNDS, ids: [show.kirtanId, show.playlistId, 'nothing-by-this-id'], elsewhere },
  );
  console.log(`IPC ${JSON.stringify({ ...found, answered: found.answered.length }, null, 1)}`);
  expect.soft(found.answered, 'a channel answered a wrong sender').toEqual([]);
  expect.soft(found.uncaught, 'rubbish threw where nobody catches it').toEqual([]);
  expect.soft(found.hung, 'a request never ended').toEqual([]);
  expect.soft(found.slow, 'a request held the show up').toEqual([]);
  // The show goes on: a slide of the library goes up.
  const up = await operator.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    show.welcomeId,
  );
  expect(up, 'a slide still goes up').toMatchObject({ ok: true });
  await app.close();
});

test('a paired phone that sends rubbish to every request gets an answer each time, and changes nothing it may not', async () => {
  test.setTimeout(10 * 60_000);
  console.log(`PHONE RUBBISH seed ${SEED}, ${ROUNDS} rounds`);
  const { app } = await launchApp(NETWORK_ENV);
  const operator = await operatorPage(app);
  await operatorReady(operator);
  const show = await setUpPlaceholderShow(operator);
  const { port } = await networkOn(operator);
  const library = () =>
    operator.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      return JSON.stringify([
        await d.library.listPresentations(),
        await d.library.listMedia(),
        await d.playlists.tree(),
        (await d.engine.snapshot()).state.timers,
      ]);
    });
  const before = await library();
  const roll = chance(SEED);
  const pick = <T>(of: readonly T[]): T => of[Math.floor(roll() * of.length)] as T;
  const ids = [
    show.kirtanId,
    show.playlistId,
    show.pictureMediaId,
    'none',
    '../../..',
    '__proto__',
    'x'.repeat(200),
  ];
  const names = [
    'type',
    'presentationId',
    'playlistId',
    'itemId',
    'slideIndex',
    'rev',
    'session',
    'within',
    'on',
    'text',
    'name',
    'layer',
    'id',
    'values',
    'playing',
    '__proto__',
  ];
  const value = (depth = 0): unknown =>
    pick([
      () => null,
      () => pick([-1, 0, 1, 1.5, 2 ** 53, 1e308]),
      () => pick([true, false]),
      () => pick(['', '\u0000', '\ud800', 'x'.repeat(3000), 'next', 'goLive', 'clearAll']),
      () => pick(ids),
      () => (depth > 3 ? [] : Array.from({ length: 3 }, () => value(depth + 1))),
      () => (depth > 3 ? {} : body(depth + 1)),
    ])();
  const body = (depth = 0): Record<string, unknown> =>
    Object.fromEntries(Array.from({ length: Math.floor(roll() * 6) }, () => [pick(names), value(depth)]));
  const odd: string[] = [];
  let asked = 0;
  for (const kind of ['remote', 'stage'] as const) {
    const key = await pairToken(operator, port, kind, `Placeholder ${kind}`);
    for (let round = 0; round < ROUNDS; round++)
      for (const route of API_ROUTES) {
        const [method = '', path = ''] = route.split(' ');
        if (path.endsWith('/pair')) continue;
        asked += 1;
        const at = path.replaceAll(/:\w+/gu, () => encodeURIComponent(pick(ids)));
        const from = Date.now();
        const answer = await apiCall(port, at, {
          method,
          token: key,
          body: method === 'POST' ? body() : undefined,
        }).catch((error: unknown) => ({
          status: 599,
          json: { message: error instanceof Error ? error.message : String(error) },
        }));
        // Too many at once is an answer too (429).
        if (answer.status >= 500 && answer.status !== 503) odd.push(`${kind} ${route}: ${answer.status}`);
        if (Date.now() - from > 5000) odd.push(`${kind} ${route}: ${Date.now() - from} ms`);
      }
  }
  console.log(`PHONE RUBBISH ${asked} requests, ${odd.length} odd`);
  expect.soft(odd, 'requests answered as Drashti’s own fault, or late').toEqual([]);
  expect.soft(await library(), 'the library, the playlists and the timers').toBe(before);
  const up = await operator.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    show.welcomeId,
  );
  expect(up, 'a slide still goes up').toMatchObject({ ok: true });
  await app.close();
});
