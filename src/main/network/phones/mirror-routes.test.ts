import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DeviceAuth, DeviceOp, DeviceRequest } from '../../../shared/phones/network-api';
import { phoneOpRefusal, REMOTE_PHONE_OPS } from '../../../shared/phones/phone-rule';
import { API_ROUTES, NetworkServer, type ServerHost } from '../server/server';
import { hashToken } from '../server/tokens';

/*
 * The mirror's requests (Session 54, D5) as the network server takes them: each reaches the main process as its op
 * with its arguments, from a Remote only. On this computer only, with a stand-in for the main process; made-up
 * tokens. Since alpha.23 (QA23-PHONE-1, the owner's "Only PPT and PDF") only the commands among them still reach it
 * from a Remote; the network's own process refuses the rest.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-mirror-000';
const STAGE_TOKEN = 'test-made-up-stage-token-mirror-0000';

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

async function start() {
  dir = mkdtempSync(join(tmpdir(), 'drashti-mirror-'));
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

function call(port: number, path: string, token: string, method = 'GET', body?: unknown): Promise<number> {
  return answer(port, path, token, method, body).then((a) => a.status);
}

/** A request's answer: its status and its body's words. */
function answer(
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
  ['GET', '/api/v1/keys', undefined, 'keys', {}],
  // (The props' requests were here until Session 55 took props out, and the idle rotation's at the end.)
  [
    'GET',
    '/api/v1/media?offset=100&limit=50&q=placeholder%20words',
    undefined,
    'media',
    { offset: '100', limit: '50', query: 'placeholder words' },
  ],
  ['POST', '/api/v1/media/m-1/show', undefined, 'media.show', { mediaId: 'm-1' }],
  ['GET', '/api/v1/lower-thirds', undefined, 'lowerThirds', {}],
  ['POST', '/api/v1/lower-thirds/lt-1/show', undefined, 'lowerThird.show', { lowerThirdId: 'lt-1' }],
  ['POST', '/api/v1/lower-thirds/hide', undefined, 'command', { type: 'hideLowerThird' }],
  [
    'GET',
    '/api/v1/media?offset=1&q=tone&kind=audio',
    undefined,
    'media',
    { offset: '1', query: 'tone', kind: 'audio' },
  ],
  ['GET', '/api/v1/music', undefined, 'music', {}],
  ['GET', '/api/v1/music/audio', undefined, 'music.audio', {}],
  [
    'POST',
    '/api/v1/music/play',
    { playlistId: 'music-1', index: 2 },
    'music.play',
    { playlistId: 'music-1', index: 2 },
  ],
  ['POST', '/api/v1/music/new', { name: 'Placeholder tunes' }, 'music.new', { name: 'Placeholder tunes' }],
  [
    'POST',
    '/api/v1/music/music-1/rename',
    { name: 'Placeholder sounds' },
    'music.rename',
    { playlistId: 'music-1', name: 'Placeholder sounds' },
  ],
  ['POST', '/api/v1/music/music-1/delete', undefined, 'music.remove', { playlistId: 'music-1' }],
  ['POST', '/api/v1/music/music-1/restore', undefined, 'music.restore', { playlistId: 'music-1' }],
  [
    'POST',
    '/api/v1/music/music-1/options',
    { loop: true, shuffle: false },
    'music.options',
    { playlistId: 'music-1', loop: true, shuffle: false },
  ],
  [
    'POST',
    '/api/v1/music/music-1/tracks/add',
    { mediaIds: ['m-1'], at: 0 },
    'music.addTracks',
    { playlistId: 'music-1', mediaIds: ['m-1'], at: 0 },
  ],
  ['POST', '/api/v1/music/tracks/track-1/move', { to: 1 }, 'music.moveTrack', { trackId: 'track-1', to: 1 }],
  ['POST', '/api/v1/music/tracks/track-1/delete', undefined, 'music.removeTrack', { trackId: 'track-1' }],
  [
    'POST',
    '/api/v1/music/tracks/track-1/restore',
    { at: 1 },
    'music.restoreTrack',
    { trackId: 'track-1', at: 1 },
  ],
  ['POST', '/api/v1/music/steps-aside', { on: false }, 'music.stepsAside', { on: false }],
  ['POST', '/api/v1/music/play', { playlistId: 'music-1' }, 'music.play', { playlistId: 'music-1' }],
  ['POST', '/api/v1/music/play', undefined, 'music.play', {}],
  // A timer for the audience shown and hidden (Session 55, Part 15: before, show put a timer alone in the slide's place).
  ['POST', '/api/v1/timers/t-1/show', undefined, 'command', { type: 'showAudienceTimer', timerId: 't-1' }],
  ['POST', '/api/v1/timers/hide', undefined, 'command', { type: 'hideAudienceTimer' }],
  [
    'POST',
    '/api/v1/stage-message',
    { text: 'Placeholder: five minutes', type: 'clearAll' },
    'command',
    { type: 'setStageMessage', text: 'Placeholder: five minutes' },
  ],
  // Its own size and a flash (Session 55).
  [
    'POST',
    '/api/v1/stage-message',
    { text: 'Placeholder: five minutes', size: 'large', flash: true },
    'command',
    { type: 'setStageMessage', text: 'Placeholder: five minutes', size: 'large', flash: true },
  ],
  // Its box's and words' colours (24 Nov 2026).
  [
    'POST',
    '/api/v1/stage-message',
    { text: 'Placeholder: five minutes', boxColor: '#1d4ed8', textColor: '#ffffff' },
    'command',
    { type: 'setStageMessage', text: 'Placeholder: five minutes', boxColor: '#1d4ed8', textColor: '#ffffff' },
  ],
  ['POST', '/api/v1/stage-message/clear', undefined, 'command', { type: 'clearStageMessage' }],
  [
    'POST',
    '/api/v1/skip',
    { layer: 'audio', jump: 'back', type: 'clearAll' },
    'command',
    { type: 'skip', layer: 'audio', jump: 'back' },
  ],
  // Repeat Slides from a phone (Session 54, D5 review): the item's first step, found in the main process.
  [
    'POST',
    '/api/v1/repeat/r-1/start',
    { itemId: 'item-2', type: 'clearAll' },
    'repeat.start',
    { playlistId: 'r-1', itemId: 'item-2' },
  ],
  [
    'POST',
    '/api/v1/repeat/r-1/start',
    { slideIndex: 2 },
    'repeat.start',
    { playlistId: 'r-1', slideIndex: 2 },
  ],
];

describe('the mirror’s requests (Session 54, D5)', () => {
  it('from a Remote: a command reaches the main process with its arguments; every other is refused in its group’s words before it is asked (QA23-PHONE-1)', async () => {
    const { port, requests } = await start();
    for (const [method, path, body, op, args] of ASKED) {
      const asked = requests.length;
      const said = await answer(port, path, REMOTE_TOKEN, method, body);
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
    // The commands alone reached it: the audience timer, the stage message, the skips and the lower third's Hide.
    expect(requests.map((r) => r.op)).toEqual(
      ASKED.filter(([, , , op]) => op === 'command').map(() => 'command'),
    );
  });

  it('are refused to a Stage device, and actions taken only by POST', async () => {
    const { port, requests } = await start();
    for (const [method, path] of ASKED) {
      expect(await call(port, path, STAGE_TOKEN, method), path).toBe(403);
      if (method === 'POST') expect(await call(port, path, REMOTE_TOKEN, 'GET'), path).toBe(405);
    }
    expect(requests).toEqual([]);
  });

  it('are each in the API’s list, which the documentation is checked against', () => {
    for (const [method, path] of ASKED) {
      const route = `${method} ${path.split('?')[0] ?? ''}`.replace(
        /\/(m-1|lt-1|t-1|r-1|music-1|track-1)\//u,
        '/:id/',
      );
      expect(API_ROUTES, route).toContain(route);
    }
  });
});
