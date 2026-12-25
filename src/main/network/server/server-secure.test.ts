import { X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as plainRequest } from 'node:http';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { connect } from 'node:tls';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { DeviceAuth } from '../../../shared/phones/network-api';
import { makeIdentity } from '../../nodes/certificate';
import { makeAuthority, makeServerCertificate, phoneNames } from '../phones/phone-tls';
import { NetworkServer, type ServerHost } from './server';
import { hashToken } from './tokens';
import { WEB_PAGES } from './web-files';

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
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

// A certificate pinned below (no name check here: phone-tls.test.ts checks the names a phone sees).
const identity = makeIdentity('Placeholder secure phones');

async function start(withSecure = true) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-net-secure-'));
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  for (const [path, file] of Object.entries(WEB_PAGES))
    writeFileSync(join(dir, 'web', file), `<!doctype html><title>${path.slice(1)}</title>`);
  server = new NetworkServer(host);
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
    secure: withSecure
      ? {
          port: 0,
          cert: identity.certPem,
          key: identity.keyPem,
          authority: identity.certPem,
          fingerprint: identity.fingerprint,
        }
      : null,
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
  ca: string = identity.certPem,
): Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        ca,
        checkServerIdentity: () => undefined,
        headers: { Host: `127.0.0.1:${port}`, ...headers },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
            headers: res.headers,
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** The certificate the secure port shows a new connection (not checked: only read). */
function presented(port: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port, rejectUnauthorized: false }, () => {
      const raw = socket.getPeerCertificate().raw;
      socket.end();
      resolve(raw);
    });
    socket.once('error', reject);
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
      expect(r.headers['content-security-policy'], page).toContain(
        `connect-src 'self' wss://127.0.0.1:${port};`,
      );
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
      // Node takes any falsy answer as "the name matches" (ws's types want a boolean): the chain is still checked.
      checkServerIdentity: () => false,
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

function plainGet(
  port: number,
  path: string,
): Promise<{ status: number; body: Buffer; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = plainRequest(
      { host: '127.0.0.1', port, path, headers: { Host: `127.0.0.1:${port}` } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), headers: res.headers });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('the trust guide and the secure address’s own checks (alpha.28)', () => {
  it('serves the guide and the authority’s certificate on the plain address, with no pairing code and no script', async () => {
    const { plain, secure } = await start();
    const port = secure?.ok ? secure.port : 0;
    const page = await plainGet(plain, '/secure');
    expect(page.status).toBe(200);
    const html = page.body.toString('utf8');
    expect(html).toContain('Get Drashti’s certificate');
    expect(html).toContain('Certificate Trust Settings');
    expect(html).toContain('CA certificate');
    expect(html).toContain(`https://127.0.0.1:${port}`);
    expect(html).not.toMatch(/<script|#c=/u);
    expect(page.headers['content-security-policy']).toMatch(/^default-src 'none';/u);
    const crt = await plainGet(plain, '/secure/drashti-phones.crt');
    expect(crt.status).toBe(200);
    expect(crt.headers['content-type']).toBe('application/x-x509-ca-cert');
    // Exactly the authority's public certificate (DER), never a key.
    expect(crt.body.equals(new X509Certificate(identity.certPem).raw)).toBe(true);
    expect(crt.body.toString('latin1')).not.toContain('PRIVATE');
    // Android's: the same certificate, as a file kept in Downloads.
    const saved = await plainGet(plain, '/secure/drashti-phones-android.crt');
    expect(saved.headers['content-type']).toBe('application/octet-stream');
    expect(saved.headers['content-disposition']).toBe('attachment; filename="drashti-phones.crt"');
    expect(saved.body.equals(crt.body)).toBe(true);
    expect(html).toContain('href="/secure/drashti-phones.crt" data-for="apple"');
    expect(html).toContain('href="/secure/drashti-phones-android.crt" download="drashti-phones.crt"');
  });

  it('with no secure address, the guide says it is not ready and there is no certificate to get', async () => {
    const { plain, secure } = await start(false);
    expect(secure).toBeUndefined();
    const page = await plainGet(plain, '/secure');
    expect(page.status).toBe(200);
    expect(page.body.toString('utf8')).toContain('not ready');
    expect((await plainGet(plain, '/secure/drashti-phones.crt')).status).toBe(404);
  });

  it('refuses a Host naming the plain port on the secure one, and takes a renewed certificate for the next connection', async () => {
    const { plain, secure } = await start();
    const port = secure?.ok ? secure.port : 0;
    const wrong = await secureGet(port, '/remote', { Host: `127.0.0.1:${plain}` });
    expect(wrong.status).toBe(421);
    // Renewed (a new address, say): Drashti's own authority and a server certificate from it.
    const authority = makeAuthority();
    const renewed = makeServerCertificate(authority, phoneNames([], null));
    const swapped = await server?.setSecure({
      port,
      cert: `${renewed.certPem}${authority.certPem}`,
      key: renewed.keyPem,
      authority: authority.certPem,
      fingerprint: authority.fingerprint,
    });
    expect(swapped).toEqual({ ok: true, port });
    // The next connection is shown the renewed certificate (read as presented: Electron's own TLS cannot check a chain
    // from the name-constrained authority, phone-tls.test.ts).
    expect((await presented(port)).equals(new X509Certificate(renewed.certPem).raw)).toBe(true);
    // The guide's certificate is the new authority's now.
    const crt = await plainGet(plain, '/secure/drashti-phones.crt');
    expect(crt.body.equals(new X509Certificate(authority.certPem).raw)).toBe(true);
  });
});
