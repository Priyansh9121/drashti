import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { DeviceAuth } from '../../shared/network-api';
import { makeIdentity } from '../nodes/certificate';
import { NetworkServer, type ServerHost } from './server';
import { hashToken } from './tokens';

/*
 * alpha.28: Remote and Stage phones reach Drashti over HTTPS and the feed over WSS, on a second, secure port beside the
 * plain one (which stays for the Chat QR and for phones paired before alpha.28). Made-up tokens; this computer only.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-0000000000';
const STAGE_TOKEN = 'test-made-up-stage-token-00000000000';
const devices: DeviceAuth[] = [
  { id: 'd-remote', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(REMOTE_TOKEN) },
  { id: 'd-stage', name: 'Placeholder tablet', kind: 'stage', tokenHash: hashToken(STAGE_TOKEN) },
];

const host: ServerHost = {
  request: (r) => Promise.resolve({ status: 200, body: { ok: true, op: r.op } }),
  pair: () => Promise.resolve({ ok: false, status: 403, message: 'That code is wrong or has expired.' }),
  mediaSource: () => Promise.resolve(null),
  connected: () => undefined,
  seen: () => undefined,
  resync: () => undefined,
  log: () => undefined,
};

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
});

// A certificate pinned below (no name check here: phone-tls.test.ts checks the names a phone sees).
const identity = makeIdentity('Placeholder secure phones');

async function start() {
  dir = mkdtempSync(join(tmpdir(), 'drashti-net-secure-'));
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  for (const page of ['pair', 'remote', 'stage'])
    writeFileSync(join(dir, 'web', `${page}.html`), `<!doctype html><title>${page}</title>`);
  server = new NetworkServer(host);
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
    secure: {
      port: 0,
      cert: identity.certPem,
      key: identity.keyPem,
      authority: identity.certPem,
      fingerprint: identity.fingerprint,
    },
  });
  if (!started.ok) throw new Error(started.message);
  server.setDevices(devices);
  server.setLetIn(true);
  return { plain: started.port, secure: started.secure };
}

function secureGet(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        ca: identity.certPem,
        checkServerIdentity: () => undefined,
        headers: { Host: `127.0.0.1:${port}`, ...headers },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Remote and Stage over HTTPS (alpha.28)', () => {
  it('serves the Remote and Stage pages over HTTPS, its feed over WSS, and keeps the plain port', async () => {
    const { plain, secure } = await start();
    expect(secure).toEqual({ ok: true, port: expect.any(Number) as number });
    const port = secure?.ok ? secure.port : 0;
    expect(port).not.toBe(plain);
    for (const page of ['/remote', '/stage', '/pair']) {
      const r = await secureGet(port, page, { Accept: 'text/html' });
      expect(r.status, page).toBe(200);
      expect(r.body, page).toContain(`<title>${page.slice(1)}</title>`);
      // The page's feed is wss:// to the same address, never ws://.
      expect(r.headers['content-security-policy'], page).toContain(`connect-src 'self' wss://127.0.0.1:${port};`);
      expect(r.headers['content-security-policy'], page).not.toContain('ws://');
    }
    // The page's own origin is https://: its API calls pass; the plain origin's do not, on the secure port.
    const own = await secureGet(port, '/api/v1/state', {
      Authorization: `Bearer ${REMOTE_TOKEN}`,
      Origin: `https://127.0.0.1:${port}`,
    });
    expect(own.status).not.toBe(403);
    const other = await secureGet(port, '/api/v1/state', {
      Authorization: `Bearer ${REMOTE_TOKEN}`,
      Origin: `http://127.0.0.1:${port}`,
    });
    expect(other.status).toBe(403);
    // The feed over WSS, said hello to with a Stage token.
    const ws = new WebSocket(`wss://127.0.0.1:${port}/api/v1/feed`, {
      ca: identity.certPem,
      checkServerIdentity: () => undefined,
      headers: { Origin: `https://127.0.0.1:${port}` },
    });
    const welcome = await new Promise<unknown>((resolve, reject) => {
      ws.once('error', reject);
      ws.once('open', () => ws.send(JSON.stringify({ type: 'hello', token: STAGE_TOKEN })));
      ws.on('message', (raw: Buffer) => {
        const m = JSON.parse(raw.toString()) as { type: string };
        if (m.type === 'welcome') resolve(m);
      });
    });
    expect(welcome).toEqual({ type: 'welcome', device: { name: 'Placeholder tablet', kind: 'stage' } });
    ws.close();
  });
});
