import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DeviceAuth, DeviceRequest } from '../../../shared/phones/network-api';
import { PHONE_REFUSAL } from '../../../shared/phones/phone-rule';
import { NetworkServer, type ServerHost } from '../server/server';
import { hashToken } from '../server/tokens';
import { UPLOAD_ROUTES } from './upload-routes';

/*
 * The API's requests for files between Drashti and a phone (Session 54, D3 and D4), through the real server on this
 * computer: a phone is refused every one in the phone rule's words (alpha.23, QA23-PHONE-1), a Stage device as it
 * always was, nothing is written, and the main process is never asked. What took a phone's files went in alpha.31.
 * Made-up tokens and placeholder bytes only.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-0000000000';
const STAGE_TOKEN = 'test-made-up-stage-token-00000000000';

const devices: DeviceAuth[] = [
  { id: 'd-remote', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(REMOTE_TOKEN) },
  { id: 'd-stage', name: 'Placeholder tablet', kind: 'stage', tokenHash: hashToken(STAGE_TOKEN) },
];

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** An upload's id in the form the routes take (made up). */
const SOME_UPLOAD = '01234567-89ab-cdef-0123-456789abcdef';

/** Every request of them, with what a phone's page of before sent. */
const ASKED = [
  { method: 'GET', path: '/api/v1/shared' },
  { method: 'GET', path: '/api/v1/shared/p1/items' },
  { method: 'GET', path: '/api/v1/uploads' },
  { method: 'POST', path: '/api/v1/uploads', json: { name: 'Placeholder photo.jpg', size: 1000 } },
  { method: 'GET', path: `/api/v1/uploads/${SOME_UPLOAD}` },
  {
    method: 'POST',
    path: `/api/v1/uploads/${SOME_UPLOAD}/piece?offset=0`,
    bytes: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1000, 0x5a)]),
  },
  { method: 'POST', path: `/api/v1/uploads/${SOME_UPLOAD}/cancel` },
];

async function start() {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upload-routes-'));
  mkdirSync(join(dir, 'web'), { recursive: true });
  writeFileSync(join(dir, 'web', 'remote.html'), '<!doctype html><title>remote</title>');
  const requests: DeviceRequest[] = [];
  const host: ServerHost = {
    request: (r) => {
      requests.push(r);
      return Promise.resolve({ status: 200, body: { ok: true, op: r.op } });
    },
    pair: () => Promise.resolve({ ok: false as const, status: 403, message: 'No.' }),
    mediaSource: () => Promise.resolve(null),
    connected: () => undefined,
    seen: () => undefined,
    resync: () => undefined,
    log: () => undefined,
  };
  server = new NetworkServer(host);
  // Let in (Session 54): the main process says so as it starts the server.
  server.setLetIn(true);
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
  });
  if (!started.ok) throw new Error(started.message);
  server.setDevices(devices);
  return { port: started.port, requests };
}

function call(
  port: number,
  token: string,
  { method, path, json, bytes }: { method: string; path: string; json?: unknown; bytes?: Buffer },
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const body = json !== undefined ? Buffer.from(JSON.stringify(json)) : bytes;
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          Host: `127.0.0.1:${String(port)}`,
          Authorization: `Bearer ${token}`,
          ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(bytes ? { 'Content-Type': 'application/octet-stream' } : {}),
          ...(body ? { 'Content-Length': String(body.length) } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        });
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

describe('files between Drashti and a phone, over the API', () => {
  it('are seven requests, each asked below', () => {
    const asked = ASKED.map(({ method, path }) => `${method} ${path.replace(/\?.*$/u, '')}`);
    expect(
      UPLOAD_ROUTES.map(
        (r) => `${r.method} ${r.path.replace(':id', r.path.includes('/shared/') ? 'p1' : SOME_UPLOAD)}`,
      ),
    ).toEqual(asked);
  });

  it('refuses a phone every one in the phone rule’s words, writes nothing and never asks the main process (QA23-PHONE-1)', async () => {
    const { port, requests } = await start();
    const before = readdirSync(dir, { recursive: true });
    for (const one of ASKED)
      expect(await call(port, REMOTE_TOKEN, one), `${one.method} ${one.path}`).toEqual({
        status: 403,
        body: { ok: false, message: PHONE_REFUSAL.files },
      });
    expect(requests).toEqual([]);
    expect(readdirSync(dir, { recursive: true })).toEqual(before);
  });

  it('a Stage device can neither see what is shared nor add a file', async () => {
    const { port, requests } = await start();
    for (const one of ASKED)
      expect(await call(port, STAGE_TOKEN, one), `${one.method} ${one.path}`).toMatchObject({
        status: 403,
        body: { ok: false },
      });
    expect(requests).toEqual([]);
  });
});
