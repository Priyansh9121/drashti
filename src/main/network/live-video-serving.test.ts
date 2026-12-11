import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EngineMessage } from '../../shared/engine/protocol';
import { type BackgroundLayer, ENGINE_STATE_VERSION, initialEngineState } from '../../shared/engine/state';
import { LIVE_LINK_MS } from '../../shared/live-video';
import type { DeviceAuth } from '../../shared/network-api';
import { PHONE_REFUSAL } from '../../shared/phone-rule';
import { NetworkServer, type ServerHost } from './server';
import { hashToken } from './tokens';

/*
 * The video on the screens, played on a phone or tablet from its own file (alpha.28, a28-phone-4k; the owner: "the
 * video if 4k should show in 4k in phone"): a link made for that device and that video, played in pieces (HTTP Range)
 * with no token (a <video> cannot send one), only while that video is on the screens. Its file's original and the
 * link to it stay refused to a phone (QA23-PHONE-1). The network server on this computer only, a stand-in for the main
 * process, made-up tokens, ids and bytes.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-0000000000';
const STAGE_TOKEN = 'test-made-up-stage-token-00000000000';

const devices: DeviceAuth[] = [
  { id: 'd-remote', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(REMOTE_TOKEN) },
  { id: 'd-stage', name: 'Placeholder tablet', kind: 'stage', tokenHash: hashToken(STAGE_TOKEN) },
];

const NOT_LIVE = 'That video is not on the screens now.';
const CLIP = 'Placeholder 4K clip bytes. '.repeat(40);

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function host(media: Record<string, { path: string; kind: 'image' | 'video' }>): ServerHost {
  return {
    request: (r) => Promise.resolve({ status: 200, body: { ok: true, op: r.op } }),
    pair: () =>
      Promise.resolve({ ok: false as const, status: 403, message: 'That code is wrong or has expired.' }),
    mediaSource: (mediaId) => Promise.resolve(media[mediaId] ?? null),
    connected: () => undefined,
    seen: () => undefined,
    resync: () => undefined,
    log: () => undefined,
  };
}

let rev = 0;
/** The engine's whole state with this background, as Main sends it. */
const showing = (background: BackgroundLayer | null): EngineMessage => {
  const state = initialEngineState();
  rev += 1;
  return {
    kind: 'snapshot',
    version: ENGINE_STATE_VERSION,
    rev,
    state: { ...state, layers: { ...state.layers, background } },
    sentAt: Date.now(),
  };
};

const video = (mediaId: string): BackgroundLayer => ({
  kind: 'media',
  mediaId,
  media: 'video',
  fit: 'fit',
  loop: false,
  startedAt: Date.now(),
});

/** The server, its stand-in main process knowing two videos and a picture. `clip`: the first video's bytes. */
async function start(clip: string | Buffer = CLIP) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-live-video-'));
  mkdirSync(join(dir, 'web'), { recursive: true });
  writeFileSync(join(dir, 'web', 'remote.html'), '<!doctype html><title>remote</title>');
  const first = join(dir, 'placeholder-4k.mp4');
  const second = join(dir, 'placeholder-other.mp4');
  const picture = join(dir, 'placeholder-picture.png');
  writeFileSync(first, clip);
  writeFileSync(second, 'Placeholder other clip.');
  writeFileSync(picture, 'Placeholder picture.');
  server = new NetworkServer(
    host({
      'm-video': { path: first, kind: 'video' },
      'm-other': { path: second, kind: 'video' },
      'm-picture': { path: picture, kind: 'image' },
    }),
  );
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
  server.setLetIn(true);
  return { port: started.port, server };
}

function call(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string; headers: IncomingMessage['headers'] }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, headers: { Host: `127.0.0.1:${port}`, ...headers } },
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

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** A link to the video on the screens for this device: its address (expected made). */
async function liveLink(port: number, token: string, mediaId = 'm-video'): Promise<string> {
  const made = await call(port, `/api/v1/media/${mediaId}/live-link`, bearer(token));
  expect(made.status, `${token}'s link`).toBe(200);
  return (JSON.parse(made.body) as { url: string }).url;
}

const refusedNotLive = (r: { status: number; body: string }, what: string) => {
  expect(r.status, what).toBe(404);
  expect(JSON.parse(r.body), what).toEqual({ ok: false, message: NOT_LIVE });
};

describe('the video on the screens, played on a phone or tablet from its own file (alpha.28, a28-phone-4k)', () => {
  it('gives a Remote (a phone) and a Stage device a link made for it and that video, which plays it in pieces with no token, for LIVE_LINK_MS', async () => {
    const { port, server: s } = await start();
    s.engine(showing(video('m-video')));
    for (const [token, id] of [
      [REMOTE_TOKEN, 'd-remote'],
      [STAGE_TOKEN, 'd-stage'],
    ] as const) {
      const before = Date.now();
      const made = await call(port, '/api/v1/media/m-video/live-link', bearer(token));
      expect(made.status, id).toBe(200);
      expect(made.headers['cache-control']).toBe('no-store');
      const { url, until } = JSON.parse(made.body) as { url: string; until: string };
      expect(url).toMatch(
        new RegExp(`^/api/v1/media/m-video/live\\?link=${id}\\.[0-9a-z]+\\.[A-Za-z0-9_-]+$`, 'u'),
      );
      expect(Date.parse(until)).toBeGreaterThanOrEqual(before + LIVE_LINK_MS - 1000);
      expect(Date.parse(until)).toBeLessThanOrEqual(Date.now() + LIVE_LINK_MS + 1000);
      const piece = await call(port, url, { Range: 'bytes=0-10' });
      expect(piece.status, id).toBe(206);
      expect(piece.body).toBe(CLIP.slice(0, 11));
      expect(piece.headers['content-range']).toBe(`bytes 0-10/${String(CLIP.length)}`);
      expect(piece.headers['content-type']).toBe('video/mp4');
      expect(piece.headers['accept-ranges']).toBe('bytes');
      expect(piece.headers['x-content-type-options']).toBe('nosniff');
      // The rest, as a <video> asks for it as it plays on, and the whole of it.
      expect((await call(port, url, { Range: `bytes=${String(CLIP.length - 5)}-` })).body).toBe(
        CLIP.slice(-5),
      );
      expect((await call(port, url)).body).toBe(CLIP);
    }
    // Neither a token nor a link: not paired.
    expect((await call(port, '/api/v1/media/m-video/live')).status).toBe(401);
    expect((await call(port, '/api/v1/media/m-video/live-link')).status).toBe(401);
  });

  it('answers a Range as HTTP asks: past its end 416, several at once the whole file, a suffix its last bytes', async () => {
    const { port, server: s } = await start();
    s.engine(showing(video('m-video')));
    const url = await liveLink(port, REMOTE_TOKEN);
    const past = await call(port, url, { Range: `bytes=${String(CLIP.length + 10)}-` });
    expect(past.status).toBe(416);
    expect(past.headers['content-range']).toBe(`bytes */${String(CLIP.length)}`);
    const several = await call(port, url, { Range: 'bytes=0-1,5-6' });
    expect(several.status).toBe(200);
    expect(several.body).toBe(CLIP);
    const suffix = await call(port, url, { Range: 'bytes=-3' });
    expect(suffix.status).toBe(206);
    expect(suffix.body).toBe(CLIP.slice(-3));
  });

  it('refuses a link to any video not on the screens, a picture on the screens, or with nothing up', async () => {
    const { port, server: s } = await start();
    s.engine(showing(video('m-video')));
    refusedNotLive(
      await call(port, '/api/v1/media/m-other/live-link', bearer(REMOTE_TOKEN)),
      'another video',
    );
    refusedNotLive(
      await call(port, '/api/v1/media/m-other/live', bearer(REMOTE_TOKEN)),
      'another video by token',
    );
    refusedNotLive(await call(port, '/api/v1/media/m-nothing/live-link', bearer(REMOTE_TOKEN)), 'none such');
    s.engine(
      showing({ kind: 'media', mediaId: 'm-picture', media: 'image', fit: 'fit', loop: false, startedAt: 1 }),
    );
    refusedNotLive(await call(port, '/api/v1/media/m-picture/live-link', bearer(REMOTE_TOKEN)), 'a picture');
    s.engine(showing(null));
    refusedNotLive(await call(port, '/api/v1/media/m-video/live-link', bearer(STAGE_TOKEN)), 'nothing up');
  });

  it('plays nothing more once the video comes off the screens: a link made before is refused, and a piece being sent is cut off', async () => {
    // Large enough that its sending is still under way when the video comes off (a phone reads it as it plays).
    const big = Buffer.alloc(32 * 1024 * 1024, 7);
    const { port, server: s } = await start(big);
    s.engine(showing(video('m-video')));
    const url = await liveLink(port, REMOTE_TOKEN);
    const cut = await new Promise<{ status: number; received: number; ended: boolean }>((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port, path: url, headers: { Host: `127.0.0.1:${port}` } },
        (res) => {
          let received = 0;
          let ended = false;
          res.on('data', (c: Buffer) => {
            received += c.length;
          });
          res.on('end', () => {
            ended = true;
          });
          // Cut off: Node says the answer was aborted (ECONNRESET), then closes it.
          res.on('error', () => undefined);
          res.on('close', () => {
            resolve({ status: res.statusCode ?? 0, received, ended });
          });
          // Read slowly, a phone's buffer full: the video comes off meanwhile.
          res.pause();
          setTimeout(() => {
            s.engine(showing(null));
            res.resume();
          }, 50);
        },
      );
      req.on('error', (e: NodeJS.ErrnoException) => {
        if (e.code === 'ECONNRESET') resolve({ status: 200, received: -1, ended: false });
        else reject(e);
      });
      req.end();
    });
    expect(cut.status).toBe(200);
    expect(cut.ended).toBe(false);
    expect(cut.received).toBeLessThan(big.length);
    refusedNotLive(await call(port, url, { Range: 'bytes=0-10' }), 'a link made while it was up');
    // On the screens again: the link works again (it is the same video, for this device, still in its time).
    s.engine(showing(video('m-video')));
    expect((await call(port, url, { Range: 'bytes=0-10' })).status).toBe(206);
    // Another video up: this one's pieces are refused.
    s.engine(showing(video('m-other')));
    refusedNotLive(await call(port, url, { Range: 'bytes=0-10' }), 'another video up');
  });

  it('opens nothing else with its link: not the original, another file, a picture or the state; refused made up, for another device, beside a wrong token, or once its device is removed', async () => {
    const { port, server: s } = await start();
    s.engine(showing(video('m-video')));
    const url = await liveLink(port, REMOTE_TOKEN);
    const ticket = url.split('link=')[1] ?? '';
    expect(ticket).not.toBe('');
    // The file's original by this link (QA23-PHONE-1 keeps it from a phone): never.
    expect((await call(port, `/api/v1/media/m-video/original?link=${ticket}`)).status).toBe(401);
    // Another video's address, even once that one is up.
    s.engine(showing(video('m-other')));
    expect((await call(port, `/api/v1/media/m-other/live?link=${ticket}`)).status).toBe(401);
    s.engine(showing(video('m-video')));
    expect((await call(port, `/api/v1/media/m-video/picture?link=${ticket}`)).status).toBe(401);
    expect((await call(port, `/api/v1/state?link=${ticket}`)).status).toBe(401);
    expect((await call(port, `/api/v1/media/m-video/live-link?link=${ticket}`)).status).toBe(401);
    const [deviceId = '', at = '', signature = ''] = ticket.split('.');
    expect((await call(port, `/api/v1/media/m-video/live?link=d-stage.${at}.${signature}`)).status).toBe(401);
    expect((await call(port, `/api/v1/media/m-video/live?link=${deviceId}.${at}.x${signature}`)).status).toBe(
      401,
    );
    expect(
      (await call(port, `/api/v1/media/m-video/live?link=${deviceId}.zzzzzzzz.${signature}`)).status,
    ).toBe(401);
    // Beside a token it does not belong to, the token decides.
    expect((await call(port, url, bearer('test-made-up-wrong-token-000000000'))).status).toBe(401);
    expect((await call(port, url, { Range: 'bytes=0-1' })).status).toBe(206);
    // The device removed in Drashti: its link stops at once.
    s.setDevices(devices.filter((d) => d.id !== 'd-remote'));
    expect((await call(port, url, { Range: 'bytes=0-1' })).status).toBe(401);
  });

  it('keeps a video’s own file and the link to it refused to a phone in the phone rule’s words, while the video is up (QA23-PHONE-1)', async () => {
    const { port, server: s } = await start();
    s.engine(showing(video('m-video')));
    for (const path of ['/api/v1/media/m-video/original', '/api/v1/media/m-video/link']) {
      const r = await call(port, path, { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-10' });
      expect(r.status, path).toBe(403);
      expect(JSON.parse(r.body), path).toEqual({ ok: false, message: PHONE_REFUSAL.media });
    }
  });
});
