import { expect, type Page, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { NetworkServer } from '../../../src/main/network/server/server';
import { type PageGlobals, launchApp, letTimePass, operatorPage, operatorReady } from '../helpers/helpers';
import {
  apiCall,
  device,
  NETWORK_ENV,
  networkOn,
  pairByQr,
  pairingCode,
  pairToken,
} from '../helpers/shows/devices';
import { addPhoneDeck } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { BadWifi } from '../network/bad-wifi';
import { portAt } from '../network/hard-network';
import { PDF_PAGES } from '../pdf/pdf-tools-fixtures';

/*
 * Phones at their worst (alpha.33's hard tests), by hand: a hall that opens the page in one moment, a Wi-Fi that breaks
 * as a phone reads its lists, thirty phones reading a long presentation as the operator presses Next, screens from a
 * small old phone's to a television's, and an evening of slides on one page. Placeholder content only.
 */

/** A second PDF: the same one imported again would be the first presentation. */
const OTHER_PAGES: typeof PDF_PAGES = [PDF_PAGES[2], PDF_PAGES[0], PDF_PAGES[1]];

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/**
 * Phones of a program of their own, each with a browser's six connections, asking for a file after the other. On
 * Drashti's own thread, as here until 29 Dec 2026, they were 384 connections before it had taken in 100: it takes one at
 * each turn, and past the 128 that macOS keeps waiting, a server with no limits at all loses them too.
 */
const PHONES = `
const { get } = require('node:http');
const { connect } = require('node:net');
const { port, files, phones } = JSON.parse(process.argv[1]);
const lost = [];
Promise.all(phones.map(async (ports, phone) => {
  const waiting = [...files];
  await Promise.all(ports.map(async (localPort) => {
    const socket = connect({ host: '127.0.0.1', port, localPort });
    socket.on('error', () => undefined);
    for (let name = waiting.shift(); name !== undefined; name = waiting.shift()) {
      await new Promise((done) => {
        const failed = (why) => { lost.push('phone ' + phone + ': ' + name + ' ' + why); done(); };
        const headers = { 'Accept-Encoding': 'gzip', Connection: 'keep-alive' };
        get({ host: '127.0.0.1', port, path: '/assets/' + name, createConnection: () => socket, headers }, (res) => {
          res.resume();
          if (res.statusCode === 200) res.once('end', done);
          else failed(res.statusCode);
          res.once('aborted', () => failed('cut off'));
        }).once('error', (e) => failed(e.code ?? e.message));
      });
      if (socket.destroyed) break;
    }
    socket.destroy();
  }));
  if (waiting.length > 0) lost.push('phone ' + phone + ': ' + waiting.length + ' never asked for');
})).then(() => console.log(JSON.stringify(lost)));
`;

async function openTogether(what: { port: number; files: string[]; phones: number[][] }): Promise<string[]> {
  const run = promisify(execFile);
  const { stdout } = await run(process.execPath, ['-e', PHONES, JSON.stringify(what)], {
    maxBuffer: 32 * 1024 * 1024,
  });
  return JSON.parse(stdout) as string[];
}

test('64 phones that open the remote in the same moment each get every file of it', async () => {
  test.setTimeout(120_000);
  const webDir = resolve(process.cwd(), 'out/renderer');
  const files = readdirSync(join(webDir, 'assets'))
    .filter((name) => /\.(?:js|css|woff2)$/u.test(name))
    .slice(0, 100);
  expect(files.length).toBe(100);
  const nothing = () => undefined;
  const server = new NetworkServer({
    request: () => Promise.resolve({ status: 200, body: { ok: true } }),
    pair: () => Promise.resolve({ ok: false, status: 403, message: 'No.' }),
    mediaSource: () => Promise.resolve(null),
    connected: nothing,
    seen: nothing,
    resync: nothing,
    log: nothing,
  });
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir,
    ffmpeg: null,
    previewDir: mkdtempSync(join(tmpdir(), 'drashti-a33-')),
    localName: null,
  });
  if (!started.ok) throw new Error(started.message);
  server.setLetIn(true);
  let lost: string[];
  try {
    const phones = Array.from({ length: 64 }, (_, phone) =>
      Array.from({ length: 6 }, () => portAt(`192.168.1.${String(10 + phone)}`)),
    );
    lost = await openTogether({ port: started.port, files, phones });
  } finally {
    await server.stop();
  }
  console.log(`OPEN-TOGETHER ${String(lost.length)} files lost, for example ${lost.slice(0, 3).join('; ')}`);
  expect(lost).toEqual([]);
});

test('a phone whose Wi-Fi broke as it read the next PDF has its pages soon after it is connected again', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win);
  const first = await addPhoneDeck(win, show.playlistId, 'Placeholder deck one');
  const second = await addPhoneDeck(win, show.playlistId, 'Placeholder deck two', OTHER_PAGES);
  const { port } = await networkOn(win);
  const wifi = new BadWifi(port);
  const base = `http://127.0.0.1:${String(await wifi.listen())}`;
  const phone = await device('chromium');
  const { page } = phone;
  const up = (deck: typeof first, slideIndex: number) =>
    dispatch(win, {
      type: 'goLive',
      presentationId: deck.deckId,
      slideIndex,
      playlist: { playlistId: show.playlistId, itemId: deck.itemId },
    });
  try {
    await up(first, 0);
    await pairByQr(page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    const slide = page.getByTestId('remote-slide');
    await expect(slide.nth(0)).toHaveAttribute('data-live', 'true', { timeout: 20_000 });
    const reads = page.waitForRequest((r) => r.url().endsWith(`/presentations/${second.deckId}`));
    // The read goes out, and its answer is lost with the Wi-Fi.
    wifi.faults = { delayMs: 300 };
    await up(second, 1);
    await reads;
    wifi.goAway();
    // The network tries again by itself after 51 s, and then only after 102.
    await letTimePass(win, 60_000, 'the Wi-Fi is broken for a minute');
    wifi.faults = {};
    wifi.comeBack();
    const back = Date.now();
    await expect(page.getByTestId('connection')).toHaveText('Connected', { timeout: 20_000 });
    const connected = Date.now() - back;
    await expect(slide.nth(1)).toHaveAttribute('data-live', 'true', { timeout: 60_000 });
    const shows = Date.now() - back;
    console.log(
      `READ-ACROSS-A-BREAK connected after ${String(connected)} ms, its pages after ${String(shows)} ms`,
    );
    expect(shows - connected, 'Connected, and still without the pages that are on the screens').toBeLessThan(
      5000,
    );
  } finally {
    await phone.close();
    await wifi.close();
    await app.close();
  }
});

test('thirty phones reading a presentation of 400 slides never hold up the operator’s Next', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { port } = await networkOn(win);
    const decks = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const ids: string[] = [];
      for (const name of ['one', 'two']) {
        const words = Array.from(
          { length: 400 },
          (_, i) => `Placeholder ${name} ${String(i)}\nplaceholder words`,
        );
        const made = await d.library.newFromWords(`Placeholder ${name}`, words.join('\n\n'));
        if (!made.ok) throw new Error(made.message);
        ids.push(made.id);
      }
      return ids;
    });
    const tokens: string[] = [];
    for (let i = 0; i < 30; i++)
      tokens.push(await pairToken(win, port, 'remote', `Placeholder phone ${String(i)}`));
    /** How long each of the operator's Nexts takes to be done, as each deck goes up and `phones` read it (ms). */
    const nexts = async (phones: number) => {
      const took: number[] = [];
      let read = 0;
      for (let round = 0; round < 10; round++) {
        const presentationId = decks[round % 2] ?? '';
        await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
        const reading = Promise.all(
          tokens
            .slice(0, phones)
            .map((token) => apiCall(port, `/api/v1/presentations/${presentationId}`, { token })),
        );
        took.push(
          ...(await win.evaluate(async () => {
            const { engine } = (globalThis as PageGlobals).drashti;
            const each: number[] = [];
            for (let i = 0; i < 20; i++) {
              const from = performance.now();
              await engine.dispatch({ type: 'next' });
              each.push(performance.now() - from);
              await new Promise((go) => requestAnimationFrame(go));
            }
            return each;
          })),
        );
        read += (await reading).filter((r) => r.status === 200).length;
      }
      took.sort((a, b) => a - b);
      const at = (p: number) => Math.round((took[Math.floor((took.length - 1) * p)] ?? 0) * 10) / 10;
      console.log(
        `NEXT with ${String(phones)} phones reading (${String(read)} reads): median ${String(at(0.5))} ms, 95 in 100 ${String(at(0.95))}, worst ${String(at(1))}`,
      );
      return at(0.95);
    };
    await nexts(0);
    const alone = await nexts(0);
    const together = await nexts(30);
    expect(together - alone, 'what thirty phones add to the operator’s Next').toBeLessThan(50);
  } finally {
    await app.close();
  }
});

test('on every screen from 240 pixels to a television’s, Back and Next are on it whole, and nothing runs off its side', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const phone = await device('chromium');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    const deck = await addPhoneDeck(win, show.playlistId);
    await dispatch(win, {
      type: 'goLive',
      presentationId: deck.deckId,
      slideIndex: 1,
      playlist: { playlistId: show.playlistId, itemId: deck.itemId },
    });
    const { base } = await networkOn(win);
    const { page } = phone;
    await pairByQr(page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(page.getByTestId('connection')).toHaveText('Connected');
    for (const [width, height] of [
      [240, 320],
      [280, 653],
      [320, 480],
      [568, 320],
      // The same with Safari's bars.
      [568, 232],
      [915, 412],
      [1366, 1024],
      [2048, 2732],
      [3840, 2160],
    ] as const) {
      const at = `${String(width)} x ${String(height)}`;
      await page.setViewportSize({ width, height });
      const wrong = () =>
        page.evaluate(() => {
          const said: string[] = [];
          for (const id of ['remote-back', 'remote-next-button']) {
            const button = document.querySelector(`[data-testid="${id}"]`);
            if (!button) {
              said.push(`${id}: not there`);
              continue;
            }
            const r = button.getBoundingClientRect();
            if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
              said.push(
                `${id}: off the screen (${[r.left, r.top, r.right, r.bottom].map(Math.round).join(' ')})`,
              );
            if (r.height < 44) said.push(`${id}: ${String(Math.round(r.height))} high`);
            if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
              said.push(`${id}: covered`);
          }
          const wide = document.documentElement.scrollWidth;
          if (wide > innerWidth) said.push(`the page is ${String(wide)} wide`);
          return said;
        });
      let last: string[] = [];
      await expect(async () => {
        last = await wrong();
        expect(last).toEqual([]);
      })
        .toPass({ timeout: 4000 })
        .catch(() => undefined);
      console.log(`SIZE ${at}: ${last.join('; ') || 'good'}`);
      const out = process.env['A31_OUT'];
      if (out) await page.screenshot({ path: join(out, `size-${at.replaceAll(' ', '')}.png`) });
      expect.soft(last, at).toEqual([]);
    }
  } finally {
    await phone.close();
    await app.close();
  }
});

test('an evening of a thousand slides leaves nothing behind on a phone’s page', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp(NETWORK_ENV);
  const phone = await device('chromium');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    const decks = [
      await addPhoneDeck(win, show.playlistId, 'Placeholder deck one'),
      await addPhoneDeck(win, show.playlistId, 'Placeholder deck two', OTHER_PAGES),
    ];
    const { base } = await networkOn(win);
    const { page } = phone;
    await pairByQr(page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(page.getByTestId('connection')).toHaveText('Connected');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const evening = async (slides: number) => {
      for (let i = 0; i < slides; i++) {
        const deck = decks[Math.floor(i / 6) % 2];
        await dispatch(win, {
          type: 'goLive',
          presentationId: deck?.deckId,
          slideIndex: i % 3,
          playlist: { playlistId: show.playlistId, itemId: deck?.itemId },
        });
        if (i % 25 === 0) {
          await dispatch(win, {
            type: 'showMessage',
            message: { id: 'm', text: `Placeholder ${String(i)}` },
          });
          await dispatch(win, { type: 'hideMessage', messageId: 'm' });
        }
        await letTimePass(win, 60, 'the phone draws each slide');
      }
      await letTimePass(win, 12_000, 'the pictures it no longer draws are let go after 10 s');
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      const of = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
      const now = {
        nodes: of('Nodes'),
        listeners: of('JSEventListeners'),
        heapMb: Math.round(of('JSHeapUsedSize') / 1e5) / 10,
      };
      console.log(`EVENING ${String(slides)} slides more: ${JSON.stringify(now)}`);
      return now;
    };
    await evening(200);
    const before = await evening(400);
    const after = await evening(400);
    expect(after.nodes - before.nodes, 'page parts left behind by 400 slides').toBeLessThan(200);
    expect(after.listeners - before.listeners, 'listeners left behind by 400 slides').toBeLessThan(50);
    expect(after.heapMb - before.heapMb, 'MB left behind by 400 slides').toBeLessThan(3);
  } finally {
    await phone.close();
    await app.close();
  }
});
