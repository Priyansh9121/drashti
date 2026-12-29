import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { connect, type Socket } from 'node:net';
import { join } from 'node:path';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { addPhoneDeck } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * The network at its worst beside a running show (alpha.33's hard tests), by hand, through the heavy lane: a keychain
 * that takes seconds, a crowd of broken and greedy clients. Next answers all the same. All on this computer.
 */

/** The slowest Next that still feels at once, with a computer busy beside it (ms). */
const AT_ONCE_MS = 500;

async function show() {
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const placed = await setUpPlaceholderShow(win);
  const deck = await addPhoneDeck(win, placed.playlistId);
  return { app, win, deck, playlistId: placed.playlistId };
}

/** Pages put up one after another for `ms`, as an operator pressing fast; how long each took to be done. */
function pressing(win: Page, deckId: string, ms: number): Promise<number[]> {
  return win.evaluate(
    async ({ deckId, ms }) => {
      const { engine } = (globalThis as PageGlobals).drashti;
      const took: number[] = [];
      const until = performance.now() + ms;
      for (let i = 0; performance.now() < until; i++) {
        const before = performance.now();
        const done = await engine.dispatch({
          type: 'goLive',
          presentationId: deckId,
          slideIndex: i % 3,
        } as never);
        if (!done.ok) throw new Error('a press was refused');
        took.push(performance.now() - before);
        for (let frame = 0; frame < 4; frame++) await new Promise((next) => requestAnimationFrame(next));
      }
      return took;
    },
    { deckId, ms },
  );
}

const said = (name: string, took: number[]) => {
  const sorted = [...took].sort((a, b) => a - b);
  const at = (part: number) => Math.round(sorted[Math.floor((sorted.length - 1) * part)] ?? 0);
  console.log(`A33 ${name}: ${took.length} presses, middle ${at(0.5)} ms, slowest ${at(1)} ms`);
  return at(1);
};

/** The system's secure storage stood in for (the Mac's own keychain is never asked), each answer `ms` late. */
const slowKeychain = (app: ElectronApplication, ms: number) =>
  app.evaluate(({ safeStorage }, late) => {
    const seal = (text: string) => Buffer.from(`sealed:${Buffer.from(text).toString('base64')}`);
    const open = (sealed: Buffer) => Buffer.from(sealed.toString().slice(7), 'base64').toString();
    const held = <T>(answer: T): T => {
      const until = Date.now() + late;
      while (Date.now() < until);
      return answer;
    };
    const later = <T>(answer: T) => new Promise<T>((resolve) => setTimeout(() => resolve(answer), late));
    Object.assign(safeStorage, {
      isEncryptionAvailable: () => held(true),
      encryptString: (text: string) => held(seal(text)),
      decryptString: (sealed: Buffer) => held(open(sealed)),
      isAsyncEncryptionAvailable: () => later(true),
      encryptStringAsync: (text: string) => later(seal(text)),
      decryptStringAsync: (sealed: Buffer) => later({ result: open(sealed), shouldReEncrypt: false }),
    });
  }, ms);

test('the first phone paired while the Mac’s keychain takes seconds: Next answers at once, and the code comes', async () => {
  test.setTimeout(120_000);
  const { app, win, deck } = await show();
  try {
    await slowKeychain(app, 1500);
    await networkOn(win);
    // Pressing first: asked of the page after the pairing, the presses would begin only once a held Main went on.
    const presses = pressing(win, deck.deckId, 9000);
    await letTimePass(win, 500, 'the operator is pressing Next');
    const code = pairingCode(win, 'remote', 'Placeholder phone');
    const slowest = said('slow keychain', await presses);
    expect(slowest, 'the slowest Next while the keychain is asked').toBeLessThan(AT_ONCE_MS);
    expect(await code).toMatch(/^\d{6}$/u);
    const status = await win.evaluate(() => (globalThis as PageGlobals).drashti.network.status());
    expect(status.pairing?.url).toMatch(/^https:/u);
  } finally {
    await app.close();
  }
});

test('the Mac’s own keychain: what an older Drashti sealed opens, and the authority’s key is on the disk only sealed', async () => {
  test.setTimeout(120_000);
  const { app, win } = await show();
  try {
    const ways = await app.evaluate(async ({ safeStorage }) => {
      const text = 'Placeholder secret';
      const older = safeStorage.encryptString(text);
      const newer = await safeStorage.encryptStringAsync(text);
      let back = 'does not open';
      try {
        back = safeStorage.decryptString(newer) === text ? 'opens' : 'opens wrong';
      } catch {
        // Said below: going back to an older Drashti is not promised by Electron.
      }
      return {
        older: (await safeStorage.decryptStringAsync(older)).result === text,
        newer: (await safeStorage.decryptStringAsync(newer)).result === text,
        clear: older.includes(text) || newer.includes(text),
        back,
      };
    });
    console.log(`A33 sealed the new way, asked the old way: ${ways.back}`);
    expect(ways).toMatchObject({ older: true, newer: true, clear: false });
    await networkOn(win);
    await pairingCode(win, 'remote', 'Placeholder phone');
    const kept = join(await app.evaluate(({ app }) => app.getPath('userData')), 'phone-tls');
    const { keys } = JSON.parse(readFileSync(join(kept, 'authority-key.json'), 'utf8')) as {
      keys: Record<string, string>;
    };
    const sealed = Object.values(keys);
    expect(sealed).toHaveLength(1);
    for (const key of sealed) expect(Buffer.from(key, 'base64').toString('latin1')).not.toContain('PRIVATE');
  } finally {
    await app.close();
  }
});

test('a keychain that is refused at its password box: the code comes on the plain address, Phones says why, nothing is kept', async () => {
  test.setTimeout(120_000);
  const { app, win } = await show();
  try {
    await app.evaluate(({ safeStorage }) => {
      const denied = () => Promise.reject(new Error('denied'));
      const deniedAtOnce = () => {
        throw new Error('denied');
      };
      Object.assign(safeStorage, {
        isEncryptionAvailable: () => true,
        encryptString: deniedAtOnce,
        decryptString: deniedAtOnce,
        isAsyncEncryptionAvailable: () => Promise.resolve(true),
        encryptStringAsync: denied,
        decryptStringAsync: denied,
      });
    });
    await networkOn(win);
    expect(await pairingCode(win, 'remote', 'Placeholder phone')).toMatch(/^\d{6}$/u);
    const status = await win.evaluate(() => (globalThis as PageGlobals).drashti.network.status());
    expect(status.pairing?.url).toMatch(/^http:/u);
    expect(status.secure).toMatchObject({ state: 'unavailable' });
    expect(status.secure?.message).toContain('secure storage for passwords is not available');
    const kept = join(await app.evaluate(({ app }) => app.getPath('userData')), 'phone-tls');
    for (const name of ['authority-key.json', 'certificate.json'])
      expect(existsSync(join(kept, name)), name).toBe(false);
  } finally {
    await app.close();
  }
});

/** One greedy or broken client after another, until told to stop. */
function crowd(port: number): { stop(): void; connections(): number } {
  const host = `Host: 127.0.0.1:${port}\r\n`;
  const pair = (code: number) => {
    const body = JSON.stringify({ code: String(code) });
    return `POST /api/v1/pair HTTP/1.1\r\n${host}Content-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body}`;
  };
  const upgrade = (more = '') =>
    `GET /api/v1/feed HTTP/1.1\r\n${host}Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${Buffer.alloc(16, 7).toString('base64')}\r\n${more}\r\n`;
  const sends: (() => string | Buffer)[] = [
    () => Array.from({ length: 200 }, (_, i) => pair(100_000 + i)).join(''),
    () => `GET /assets/../../x HTTP/1.1\r\n${host}\r\n`.repeat(100),
    () =>
      `POST /api/v1/pair HTTP/1.1\r\n${host}Content-Type: application/json\r\nContent-Length: 90000000\r\n\r\n${'x'.repeat(200_000)}`,
    () => upgrade('Origin: http://placeholder.invalid\r\n'),
    () => Buffer.concat([Buffer.from(upgrade()), Buffer.alloc(4096, 0xff)]),
    () => `GET /api/v1/state HTTP/1.1\r\n${host}Authorization: Bearer ${'a'.repeat(40)}\r\n\r\n`.repeat(200),
    () => Buffer.alloc(20_000, 0),
    () => `GET / HTTP/1.1\r\n${host}X-Placeholder: `,
  ];
  let going = true;
  let made = 0;
  const open = new Set<Socket>();
  const one = (which: number) => {
    if (!going) return;
    made++;
    const socket = connect(port, '127.0.0.1');
    open.add(socket);
    const end = setTimeout(() => socket.destroy(), 400);
    socket.on('error', () => undefined);
    socket.on('close', () => {
      clearTimeout(end);
      open.delete(socket);
      setTimeout(() => one(which + 1), 5);
    });
    // The pages' own Next must win against clients that read nothing, too.
    if (which % 2 === 0) socket.resume();
    socket.write(sends[which % sends.length]?.() ?? '');
  };
  for (let i = 0; i < 12; i++) one(i);
  return {
    stop: () => {
      going = false;
      for (const socket of open) socket.destroy();
    },
    connections: () => made,
  };
}

test('a crowd of broken and greedy clients beside a show: Next answers at once, and the paired phone follows LIVE', async () => {
  test.setTimeout(180_000);
  const { app, win, deck } = await show();
  const phone = await device('chromium');
  try {
    const { port, base } = await networkOn(win);
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    said('quiet', await pressing(win, deck.deckId, 3000));
    const clients = crowd(port);
    const took = await pressing(win, deck.deckId, 10_000);
    clients.stop();
    console.log(`A33 the crowd made ${clients.connections()} connections`);
    expect(said('crowd', took), 'the slowest Next beside the crowd').toBeLessThan(AT_ONCE_MS);
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    const live = (took.length - 1) % 3;
    await expect(phone.page.getByTestId('remote-slide').nth(live)).toHaveAttribute('data-live', 'true');
    // The network never stopped, and takes a new phone once the minute of wrong codes is over.
    const status = await win.evaluate(() => (globalThis as PageGlobals).drashti.network.status());
    expect(status).toMatchObject({ state: 'listening', connected: 1 });
  } finally {
    await phone.close();
    await app.close();
  }
});

test('a phone that asks for many files at once and goes away: the next one’s page still opens', async () => {
  test.setTimeout(120_000);
  const { app, win } = await show();
  try {
    console.log(`A33 Node in Electron: ${await app.evaluate(() => process.versions.node)}`);
    const { port, base } = await networkOn(win);
    const page = await (await fetch(`${base}/remote`)).text();
    const files = [...page.matchAll(/(?:src|href)="\.?(\/assets\/[^"]+)"/gu)].map((m) => m[1] ?? '');
    // One after another: all at once is more connections than Drashti gives one address (32; a browser makes 6).
    const sizes: number[] = [];
    for (const file of files) sizes.push((await (await fetch(base + file)).arrayBuffer()).byteLength);
    const big = files[sizes.indexOf(Math.max(...sizes))] ?? '';
    for (let phone = 0; phone < 2; phone++) {
      const socket = connect(port, '127.0.0.1').pause();
      socket.on('error', () => undefined);
      socket.write(`GET ${big} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`.repeat(40));
      await letTimePass(win, 1000, 'its asks are read, and their files opened');
      socket.destroy();
      await letTimePass(win, 1000, 'Drashti sees that it went');
    }
    const status = (await fetch(base + big, { headers: { 'Accept-Encoding': 'identity' } })).status;
    console.log(`A33 after them, ${big.replace(/-[^-]*$/u, '')}: ${status}`);
    expect(status).toBe(200);
  } finally {
    await app.close();
  }
});
