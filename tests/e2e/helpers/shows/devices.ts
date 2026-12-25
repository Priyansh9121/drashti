import type { Browser, BrowserContext, Page } from '@playwright/test';
import { chromium, devices, expect, webkit } from '@playwright/test';
import { request } from 'node:http';
import WebSocket from 'ws';
import type { DeviceKind } from '../../../../src/shared/phones/network';
import type { PageGlobals } from '../helpers';
import { inTime } from '../in-time';
import { freePort } from './stream-helpers';

/*
 * Phones, tablets and browsers on the local network, for the end-to-end
 * tests: Playwright's own Chromium (Chrome on Android) and WebKit (Safari on
 * an iPhone or iPad), at their sizes, talking to the app's real server on
 * this computer. Codes and tokens are made at run time and never printed.
 */

/** Launch the app with this, so its network listens on this computer only. */
export const NETWORK_ENV = { DRASHTI_TEST_NETWORK_LOCAL: '1' };

/** Turn the app's network on, on a free port (and the next free for its secure address); its base address. */
export async function networkOn(win: Page): Promise<{ port: number; base: string }> {
  const port = await freePort(2);
  await inTime(
    'the network turned on in the window',
    win.evaluate(async (p) => {
      const d = (globalThis as PageGlobals).drashti;
      const set = await d.network.setPort(p);
      if (!set.ok) throw new Error(set.message);
      const on = await d.network.setOn(true);
      if (!on.ok) throw new Error(on.message);
    }, port),
  );
  await expect
    .poll(() => win.evaluate(async () => (await (globalThis as PageGlobals).drashti.network.status()).state))
    .toBe('listening');
  return { port, base: `http://127.0.0.1:${port}` };
}

/** A pairing code from the operator window. */
export function pairingCode(win: Page, kind: DeviceKind, name: string): Promise<string> {
  return inTime(
    'a pairing code from the window',
    win.evaluate(
      async ({ kind, name }) => {
        const r = await (globalThis as PageGlobals).drashti.network.startPairing(kind, name);
        if (!r.ok || !r.status.pairing) throw new Error(r.ok ? 'no code' : r.message);
        return r.status.pairing.code;
      },
      { kind, name },
    ),
  );
}

export type Engine = 'chromium' | 'webkit';

/** The devices the tests stand in for: Chrome on an Android phone, Safari on an iPhone and an iPad. */
export const PHONE: Record<Engine, string> = { chromium: 'Pixel 7', webkit: 'iPhone 13' };
export const TABLET = 'iPad (gen 7)';

export interface Device {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  close(): Promise<void>;
}

/**
 * A browser as a phone (or the named device). axe is injected into pages, so their CSP is bypassed for it. A browser a
 * test launches itself has no limit on its pages' actions and navigations, so a step that can never happen would wait
 * until the test's own timeout with nothing named (pairsafe27 858-A): its pages get Playwright's usual 30 s, for their
 * actions `actionMs` instead when given (navigations keep their 30 s).
 */
export async function device(
  engine: Engine,
  name: string = PHONE[engine],
  actionMs = 30_000,
): Promise<Device> {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch();
  const context = await browser.newContext({ ...devices[name], bypassCSP: true });
  context.setDefaultTimeout(actionMs);
  context.setDefaultNavigationTimeout(30_000);
  const page = await context.newPage();
  return {
    browser,
    context,
    page,
    close: async () => {
      await context.close();
      await browser.close();
    },
  };
}

/**
 * Pair a device's page through the QR code's address; it ends on its own page. A pairing the pair page refuses (its
 * alert: a wrong code, "Drashti is busy") fails at once in the page's own words, not when the test runs out of time
 * (pairsafe27 858-A).
 */
export async function pairByQr(page: Page, base: string, code: string, path: string): Promise<void> {
  const target = `${base}${path}`;
  await page.goto(`${base}/pair#c=${code}`);
  const alert = page.getByRole('alert');
  const arrived = (async () => {
    await page.waitForURL(target, { waitUntil: 'commit', timeout: 20_000 });
    return 'arrived' as const;
  })();
  const refused = (async () => {
    await alert.waitFor({ state: 'visible', timeout: 20_000 });
    return 'refused' as const;
  })();
  // Whichever does not happen ends by its own limit, with nothing waiting on it.
  arrived.catch(() => undefined);
  refused.catch(() => undefined);
  if ((await Promise.race([arrived, refused])) === 'refused')
    throw new Error(`Pairing was refused: ${await alert.innerText()}`);
  await page.waitForURL(target, { timeout: 20_000 });
}

/** A request to the app's API on this computer, as a script would make it; the status and the JSON answer. */
export function apiCall(
  port: number,
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: options.method ?? 'GET',
        // A connection of its own: one kept from the last call can close (the server's 5 s) just as this one uses it.
        agent: false,
        headers: {
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          let json: Record<string, unknown> = {};
          try {
            json = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
          } catch {
            // Not JSON.
          }
          resolve({ status: res.statusCode ?? 0, json });
        });
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

/** Pair a device of this kind for a script, through the API; its token (never printed). */
export async function pairToken(win: Page, port: number, kind: DeviceKind, name: string): Promise<string> {
  const code = await pairingCode(win, kind, name);
  const paired = await apiCall(port, '/api/v1/pair', { method: 'POST', body: { code } });
  expect(paired.status).toBe(200);
  return String(paired.json['token']);
}

/** Stage displays that are paired and connected, one line each to close at the end. */
export async function connectStages(win: Page, port: number, names: readonly string[]): Promise<WebSocket[]> {
  const lines: WebSocket[] = [];
  for (const name of names) {
    const token = await pairToken(win, port, 'stage', name);
    const line = new WebSocket(`ws://127.0.0.1:${String(port)}/api/v1/feed`);
    lines.push(line);
    await new Promise((heard, failed) => {
      line.once('open', () => line.send(JSON.stringify({ type: 'hello', token })));
      line.once('message', heard);
      line.once('error', failed);
    });
  }
  return lines;
}
