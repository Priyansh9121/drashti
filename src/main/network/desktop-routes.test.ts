import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STOPPED_REFUSAL } from '../../shared/access';
import type { DeviceAuth, DeviceOp, DeviceRequest } from '../../shared/network-api';
import { phoneOpRefusal, REMOTE_PHONE_OPS } from '../../shared/phone-rule';
import { API_ROUTES, NetworkServer, type ServerHost } from './server';
import { hashToken } from './tokens';

/*
 * The phone as a full Drashti (Session 54, the owner's item 3) as the network server takes it: each request reaches
 * the main process as its op with its arguments, the ids from its path winning over its body's, from a Remote
 * only, by POST where it changes something, and nothing at all while Drashti is not let in. On this computer only,
 * with a stand-in for the main process; made-up tokens. Since alpha.23 (QA23-PHONE-1, the owner's "Only PPT and
 * PDF") only the command among them still reaches it from a Remote; the network's own process refuses the rest.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-desktop-00';
const STAGE_TOKEN = 'test-made-up-stage-token-desktop-000';
const POSTER_TOKEN = 'test-made-up-poster-token-desktop-00';

const devices: DeviceAuth[] = [
  { id: 'd-remote', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(REMOTE_TOKEN) },
  { id: 'd-stage', name: 'Placeholder tablet', kind: 'stage', tokenHash: hashToken(STAGE_TOKEN) },
  { id: 'd-poster', name: 'Placeholder poster', kind: 'announcements', tokenHash: hashToken(POSTER_TOKEN) },
];

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
});

async function start() {
  dir = mkdtempSync(join(tmpdir(), 'drashti-desktop-'));
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  writeFileSync(join(dir, 'web', 'remote.html'), '<!doctype html><title>remote</title>');
  const requests: DeviceRequest[] = [];
  const host: ServerHost = {
    request: (r) => {
      requests.push(r);
      return Promise.resolve({ status: 200, body: { ok: true } });
    },
    pair: () => Promise.resolve({ ok: false, status: 403, message: 'No.' }),
    mediaSource: () => Promise.resolve(null),
    connected: () => undefined,
    seen: () => undefined,
    resync: () => undefined,
    log: () => undefined,
  };
  server = new NetworkServer(host);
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
  return { port: started.port, requests, server };
}

function call(
  port: number,
  path: string,
  token: string,
  method = 'GET',
  body?: unknown,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          Host: `127.0.0.1:${port}`,
          Authorization: `Bearer ${token}`,
          ...(text ? { 'Content-Type': 'application/json' } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') });
        });
      },
    );
    req.on('error', reject);
    if (text) req.write(text);
    req.end();
  });
}

/**
 * Each request, and what the main process is asked: the op and its arguments. Since alpha.23 (QA23-PHONE-1) the network's
 * own process refuses a Remote each 'never' request (the arguments its route still makes stand here: the handlers stay
 * until alpha.24); a command still reaches the main process, which weighs it (phone-rule-service.test.ts).
 */
const ASKED: [method: string, path: string, body: unknown, op: string, args: unknown][] = [
  ['GET', '/api/v1/screens', undefined, 'screens', {}],
  ['POST', '/api/v1/screens/keep', undefined, 'screens.keep', {}],
  ['POST', '/api/v1/screens/go-back', undefined, 'screens.goBack', {}],
  ['POST', '/api/v1/screens/identify', undefined, 'screens.identify', {}],
  [
    'POST',
    '/api/v1/screens/s-1/change',
    { enabled: false, canvasWidth: 1280 },
    'screens.change',
    { screenId: 's-1', patch: { enabled: false, canvasWidth: 1280 } },
  ],
  ['POST', '/api/v1/screens/s-1/remove', { screenId: 's-2' }, 'screens.remove', { screenId: 's-1' }],
  [
    'POST',
    '/api/v1/displays/2/job',
    { job: 'stage', displayId: 3 },
    'screens.displayJob',
    { job: 'stage', displayId: 2 },
  ],
  [
    'POST',
    '/api/v1/screen-groups',
    { name: 'Placeholder Hall' },
    'screens.addGroup',
    { name: 'Placeholder Hall' },
  ],
  [
    'POST',
    '/api/v1/screen-groups/g-1/name',
    { name: 'Placeholder Main Hall', groupId: 'g-2' },
    'screens.renameGroup',
    { name: 'Placeholder Main Hall', groupId: 'g-1' },
  ],
  [
    'POST',
    '/api/v1/screen-groups/g-1/role',
    { role: 'stage' },
    'screens.groupRole',
    { role: 'stage', groupId: 'g-1' },
  ],
  [
    'POST',
    '/api/v1/screen-groups/g-1/display',
    { displayId: 2 },
    'screens.useDisplay',
    { displayId: 2, groupId: 'g-1' },
  ],
  ['POST', '/api/v1/screen-groups/g-1/delete', undefined, 'screens.deleteGroup', { groupId: 'g-1' }],
  [
    'POST',
    '/api/v1/switches/audience',
    { on: false, confirmed: true, which: 'stage' },
    'switch',
    { on: false, confirmed: true, which: 'audience' },
  ],
  ['POST', '/api/v1/switches/stage', { on: true }, 'switch', { on: true, which: 'stage' }],
  // Media's video inputs.
  ['GET', '/api/v1/video-inputs', undefined, 'inputs', {}],
  [
    'POST',
    '/api/v1/video-inputs',
    { name: 'Input 2', device: 'Placeholder camera', fit: 'fit' },
    'input.add',
    { name: 'Input 2', device: 'Placeholder camera', fit: 'fit' },
  ],
  [
    'POST',
    '/api/v1/video-inputs/in-1/change',
    { name: 'Placeholder stage camera', inputId: 'in-2' },
    'input.change',
    { name: 'Placeholder stage camera', inputId: 'in-1' },
  ],
  ['POST', '/api/v1/video-inputs/in-1/remove', undefined, 'input.remove', { inputId: 'in-1' }],
  [
    'POST',
    '/api/v1/video-inputs/in-1/show',
    { type: 'clearAll' },
    'command',
    { type: 'showInput', inputId: 'in-1' },
  ],
  // The stage layout every stage screen shows (Session 55).
  ['GET', '/api/v1/stage-layouts', undefined, 'stage.layouts', {}],
  ['POST', '/api/v1/stage-layouts/choose', { layoutId: 'l-1' }, 'stage.layout', { layoutId: 'l-1' }],
];

describe('the phone as a full Drashti’s requests (Session 54)', () => {
  it('from a Remote: a command reaches the main process with its arguments, the path’s ids first; every other is refused in its group’s words before it is asked (QA23-PHONE-1)', async () => {
    const { port, requests } = await start();
    for (const [method, path, body, op, args] of ASKED) {
      const asked = requests.length;
      const said = await call(port, path, REMOTE_TOKEN, method, body);
      if (REMOTE_PHONE_OPS[op as DeviceOp] === 'never') {
        expect(said.status, path).toBe(403);
        expect(JSON.parse(said.body), path).toEqual({
          ok: false,
          message: phoneOpRefusal(op as DeviceOp, false),
        });
        expect(requests.length, path).toBe(asked);
      } else {
        expect(op, path).toBe('command');
        expect(said.status, path).toBe(200);
        expect(requests.at(-1), path).toEqual({ deviceId: 'd-remote', op, args, address: '127.0.0.1' });
      }
    }
    // A video input put up is the one command here: only it reached the main process (which refuses it a phone).
    expect(requests.map((r) => r.args)).toEqual([{ type: 'showInput', inputId: 'in-1' }]);
  });

  it('are refused to a Stage or Announcements device, and changes taken only by POST', async () => {
    const { port, requests } = await start();
    for (const [method, path] of ASKED) {
      expect((await call(port, path, STAGE_TOKEN, method)).status, path).toBe(403);
      expect((await call(port, path, POSTER_TOKEN, method)).status, path).toBe(403);
      // By GET, a change's path is refused (one that is also a read's path, Media's video inputs, reads).
      if (method === 'POST' && !ASKED.some(([m, p]) => m === 'GET' && p === path))
        expect((await call(port, path, REMOTE_TOKEN, 'GET')).status, path).toBe(405);
    }
    // Only Audience and Stage are switches.
    expect(
      (await call(port, '/api/v1/switches/everything', REMOTE_TOKEN, 'POST', { on: false })).status,
    ).toBe(404);
    expect(requests).toEqual([]);
  });

  it('has no route left for another app’s window (Show a Window…, removed after alpha.25): an old page is told none', async () => {
    const { port, requests } = await start();
    for (const route of ['GET /api/v1/windows', 'POST /api/v1/windows/show']) {
      expect(API_ROUTES).not.toContain(route);
      const [method, path] = route.split(' ') as ['GET' | 'POST', string];
      const body = method === 'POST' ? { id: 'window:7:0' } : undefined;
      expect((await call(port, path, REMOTE_TOKEN, method, body)).status, route).toBe(404);
    }
    expect(requests).toEqual([]);
  });

  it('are refused, every one, while Drashti is not let in, and nothing reaches the main process', async () => {
    const { port, requests, server: s } = await start();
    s.setLetIn(false);
    for (const [method, path, body] of ASKED) {
      const answer = await call(port, path, REMOTE_TOKEN, method, body);
      expect(answer.status, path).toBe(503);
      expect(JSON.parse(answer.body), path).toEqual({ ok: false, message: STOPPED_REFUSAL });
    }
    expect(requests).toEqual([]);
  });

  it('are each in the API’s list, which the documentation is checked against', () => {
    for (const [method, path] of ASKED) {
      const route = `${method} ${path}`
        .replace(/\/(s-1|g-1|in-1|2)\//u, '/:id/')
        .replace(/\/(audience|stage)$/u, '/:id');
      expect(API_ROUTES, route).toContain(route);
    }
  });
});
