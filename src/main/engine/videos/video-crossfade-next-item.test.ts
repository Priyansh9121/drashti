import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import type { EngineState } from '../../../shared/engine/state';
import { actionFor } from '../../../shared/controls/keymap';
import type { DeviceRequest } from '../../../shared/phones/network-api';
import { CROSSFADE_GO_LEAD_MS } from '../../../shared/video-and-sound/video-cue';
import { NetworkServer, type ServerHost } from '../../network/server/server';
import { hashToken } from '../../network/server/tokens';
import { controllerTest } from '../../nodes/controller-testing';
import { mapOsc } from '../../osc/mapping';
import { ShowEngine, type EngineOptions } from '../show/show-engine';
import { MemoryPlaylistSource, type PlaylistSource } from '../show/playlist-source';
import { makeSource, RecordingTransport } from '../show/testing';

const PARTICIPANTS = ['hall', 'audio'];
const NEXT_ITEM: EngineCommand = { type: 'nextItem' };

/**
 * Three videos in a playlist: a (goes on to the next), b and c (each holds its end). a plays from 10,000 on the engine's
 * clock, its trimmed 7.5 s ending at 17,500. With a 2 s crossfade, the playlist's own crossfade into b is at 15,500, and
 * the engine sends its Go a second ahead, at 14,500 (QA23-FADE-9). After them, a sound row s, a presentation row p
 * (p1, 3 slides) and a fourth video d. Through a controller, the engine is the controller's Main's own (controllerTest),
 * the playlist and the clock the same.
 */
function setup(crossfadeMs = 2000, through: 'engine' | 'controller' = 'engine') {
  let now = 10_000;
  const waits: { at: number; run: () => void; canceled: boolean }[] = [];
  const lists = new MemoryPlaylistSource();
  const row = (id: string, mediaId: string, whenEnds: 'next' | 'freeze') =>
    ({ id, kind: 'media', mediaId, media: 'video', label: `Placeholder ${mediaId}`, whenEnds }) as const;
  lists.set('pl', [
    row('a', 'first', 'next'),
    row('b', 'second', 'freeze'),
    row('c', 'third', 'freeze'),
    { id: 's', kind: 'media', mediaId: 'sound', media: 'audio', label: 'Placeholder sound' },
    { id: 'p', kind: 'presentation', presentationId: 'p1', arrangementId: null },
    row('d', 'fourth', 'freeze'),
  ]);
  const playlists: PlaylistSource = {
    items: (id) => lists.items(id),
    repeatAll: (id) => lists.repeatAll(id),
    crossfadeMs: () => crossfadeMs,
  };
  const options: EngineOptions = {
    mediaKind: (id) => (id === 'sound' ? 'audio' : 'video'),
    mediaLength: () => 10_000,
    mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
    videoCueParticipants: () => PARTICIPANTS,
    schedule: (ms, run) => {
      const job = { at: now + ms, run, canceled: false };
      waits.push(job);
      return () => {
        job.canceled = true;
      };
    },
  };
  const main = through === 'controller' ? controllerTest(options, { playlists, clock: () => now }) : null;
  const engine = main
    ? main.engine
    : new ShowEngine(makeSource(), new RecordingTransport(), () => now, playlists, options);
  const seen: EngineState[] = [];
  engine.onChange((state) => seen.push(state));
  const advance = (to: number) => {
    for (let n = 0; n < 100; n++) {
      const job = waits.filter((j) => !j.canceled && j.at <= to).sort((a, b) => a.at - b.at)[0];
      if (!job) {
        now = to;
        return;
      }
      job.canceled = true;
      now = Math.max(now, job.at);
      job.run();
    }
    throw new Error('The engine repeatedly scheduled an already due transition');
  };
  const ready = () => {
    const cue = engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    for (const p of PARTICIPANTS) engine.reportVideoCue(cue.id, p, true);
  };
  engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  if (crossfadeMs > 0) {
    if (!engine.current.videoCue?.automatic) throw new Error('No automatic crossfade cue for b');
    ready();
  }
  const background = () => {
    const bg = engine.current.layers.background;
    return bg?.kind === 'media' ? bg.mediaId : null;
  };
  /** Every crossfade the engine made, by its id, in order. */
  const fades = () => [...new Set(seen.flatMap((s) => (s.videoCrossfade ? [s.videoCrossfade.id] : [])))];
  /** Every video put on the background, in order. */
  const shown = () =>
    seen
      .map((s) => (s.layers.background?.kind === 'media' ? s.layers.background.mediaId : null))
      .filter((id, i, all) => id !== null && id !== all[i - 1]);
  const live = () => engine.current.live.playlist?.itemId;
  return { engine, main, advance, ready, background, fades, shown, live, now: () => now };
}

const AT = 15_500;

describe('The Next item key inside a playlist’s crossfade sent but not begun (nextskip27’s follow-up, ruling A)', () => {
  it('the fixture: the crossfade into b is at 15,500, and the engine sends its Go a second ahead', () => {
    const x = setup();
    expect(x.engine.current.videoCue?.automatic?.at).toBe(AT);
    x.advance(AT - CROSSFADE_GO_LEAD_MS);
    expect(x.engine.current.videoCrossfade, 'sent').toMatchObject({ at: AT, durationMs: 2000 });
    expect(x.live(), 'b is already the live row').toBe('b');
  });

  for (const before of [999, 500, 1])
    it(`Next item ${before} ms before the crossfade, after the engine's own Go, lands on b, never c, and b fades in once`, () => {
      const x = setup();
      x.advance(AT - before);
      const sent = x.engine.current.videoCrossfade;
      expect(sent, 'the engine has sent its own Go').toMatchObject({ at: AT, durationMs: 2000 });
      expect(x.engine.dispatch(NEXT_ITEM).ok, 'Next item is answered').toBe(true);
      expect(x.live(), 'Next item lands on b, the item fading in').toBe('b');
      expect(x.background(), 'b is what comes in, never c').toBe('second');
      expect(x.engine.current.videoCrossfade, 'the crossfade sent stays as it was').toEqual(sent);
      x.advance(17_500);
      expect(x.engine.current.videoCrossfade, 'the crossfade ended').toBeNull();
      expect(x.live()).toBe('b');
      expect(x.background()).toBe('second');
      expect(x.fades(), 'one crossfade').toEqual([sent?.id]);
      expect(x.shown(), 'a, then b; c never').toEqual(['first', 'second']);
    });

  it('Next item inside a Next press’s own second (QFP-5) is that press’s item too: b, faded in once', () => {
    const x = setup();
    x.advance(11_000);
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    const pressed = x.engine.current.videoCrossfade;
    expect(pressed, 'the press blends a second after it').toMatchObject({ at: 12_000, durationMs: 2000 });
    x.advance(11_500);
    expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
    expect(x.live()).toBe('b');
    expect(x.background()).toBe('second');
    expect(x.engine.current.videoCrossfade).toEqual(pressed);
    x.advance(14_000);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.live()).toBe('b');
    expect(x.fades()).toEqual([pressed?.id]);
    expect(x.shown()).toEqual(['first', 'second']);
  });

  it('paused before its moment, the crossfade has still not begun: Next item lands on b, and it fades in once on Play', () => {
    const x = setup();
    x.advance(15_000);
    expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
    const held = x.engine.current.videoCrossfade;
    expect(held, 'held half a second before its moment').toMatchObject({ at: AT, pausedAt: 15_000 });
    x.advance(16_500);
    expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
    expect(x.live()).toBe('b');
    expect(x.background()).toBe('second');
    expect(x.engine.current.videoCrossfade).toEqual(held);
    expect(x.engine.dispatch({ type: 'resumePlaying', playing: { layer: 'background' } }).ok).toBe(true);
    x.advance(20_000);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.live()).toBe('b');
    expect(x.fades()).toEqual([held?.id]);
    expect(x.shown()).toEqual(['first', 'second']);
  });

  /** What each way in sends, through the real engine half a second before the crossfade: b, never c. */
  const landsOnB = async (x: ReturnType<typeof setup>, run: () => void | Promise<void>) => {
    x.advance(AT - 500);
    const sent = x.engine.current.videoCrossfade;
    expect(sent).toMatchObject({ at: AT, durationMs: 2000 });
    await run();
    expect(x.live(), 'b, the item fading in').toBe('b');
    expect(x.background(), 'never c').toBe('second');
    expect(x.engine.current.videoCrossfade).toEqual(sent);
    x.advance(17_500);
    expect(x.fades()).toEqual([sent?.id]);
    expect(x.shown()).toEqual(['first', 'second']);
  };

  it('the key: ⇧→ on a Mac and Shift+↓ on Windows are Next item (the operator window sends it as is), and land on b', async () => {
    for (const [key, platform] of [
      ['ArrowRight', 'darwin'],
      ['ArrowDown', 'win32'],
    ] as const) {
      const x = setup();
      const input = { key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: true };
      await landsOnB(x, () => {
        const action = actionFor(input, platform);
        expect(action, `${key} with Shift on ${platform}`).toBe('nextItem');
        // The operator window's runAction('nextItem') is dispatch({ type: 'nextItem' }) (operator/actions.ts).
        expect(x.engine.dispatch({ type: 'nextItem' }).ok).toBe(true);
      });
    }
  });

  it('OSC: /drashti/next-item is Next item, and lands on b', async () => {
    const x = setup();
    await landsOnB(x, () => {
      const action = mapOsc({ address: '/drashti/next-item', arguments: [], timetag: 1n });
      expect(action).toEqual({ op: 'command', args: NEXT_ITEM });
      if (action?.op !== 'command') throw new Error('Not a command');
      expect(x.engine.dispatch(action.args).ok).toBe(true);
    });
  });

  it('a paired controller’s Next item, through its Main’s action layer, lands on b', async () => {
    const x = setup(2000, 'controller');
    const main = x.main;
    if (!main) throw new Error('No controller');
    try {
      main.online();
      main.service.setController(main.node.id, true);
      expect(main.service.setControllerAreas(main.node.id, ['show']).ok).toBe(true);
      await landsOnB(x, () => {
        const press = {
          id: 'placeholder-press',
          session: main.engine.session,
          rev: main.engine.rev,
          command: NEXT_ITEM,
        };
        expect(main.service.controllerAction(main.node.id, press)).toMatchObject({ status: 'accepted' });
        expect(main.actions).toEqual([NEXT_ITEM]);
      });
    } finally {
      await main.close();
    }
  });

  // In the app, Main's answer (NetworkService) refuses a phone's Next item under the phone rule before the engine
  // (QA23-PHONE-1: phone-rule.test.ts, phone-rule-service.test.ts), and a stage device is refused by the route itself;
  // this row proves the route's own way to the engine, Main's answer standing in as the engine's dispatch.
  it('the API route: POST /api/v1/trigger/next-item reaches the engine as Next item, and lands on b', async () => {
    const x = setup();
    const dir = mkdtempSync(join(tmpdir(), 'drashti-next-item-'));
    mkdirSync(join(dir, 'web'));
    // A paired phone's made-up word, from words at run time.
    const word = ['placeholder', 'phone', 'for', 'next', 'item'].join('-');
    const requests: DeviceRequest[] = [];
    const host: ServerHost = {
      request: (r) => {
        requests.push(r);
        const result = x.engine.dispatch(r.args as EngineCommand);
        return Promise.resolve({ status: result.ok ? 200 : 409, body: result });
      },
      pair: () => Promise.resolve({ ok: false as const, status: 403, message: 'No pairing here' }),
      mediaSource: () => Promise.resolve(null),
      connected: () => undefined,
      seen: () => undefined,
      resync: () => undefined,
      log: () => undefined,
    };
    const server = new NetworkServer(host);
    try {
      const started = await server.start({
        port: 0,
        bind: '127.0.0.1',
        webDir: join(dir, 'web'),
        ffmpeg: null,
        previewDir: join(dir, 'previews'),
        localName: null,
      });
      if (!started.ok) throw new Error(started.message);
      server.setDevices([
        { id: 'd-phone', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(word) },
      ]);
      server.setLetIn(true);
      await landsOnB(x, async () => {
        const status = await new Promise<number>((resolve, reject) => {
          const req = request(
            {
              host: '127.0.0.1',
              port: started.port,
              path: '/api/v1/trigger/next-item',
              method: 'POST',
              headers: { Host: `127.0.0.1:${started.port}`, Authorization: `Bearer ${word}` },
            },
            (res) => {
              res.resume();
              res.on('end', () => resolve(res.statusCode ?? 0));
            },
          );
          req.on('error', reject);
          req.end();
        });
        expect(status).toBe(200);
        expect(requests).toEqual([
          { deviceId: 'd-phone', op: 'command', args: NEXT_ITEM, address: '127.0.0.1' },
        ]);
      });
    } finally {
      await server.stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  // Only a Next item that would step the playlist on from the item fading in is held, as Next (reviewer27's MUST-1 and
  // MUST-2): the playlist's sound or presentation row played, or a presentation put live, in the lead, is Next item's
  // to step on from (or to refuse, with no playlist live), paused or not. A cue is not: Next item never plays one.
  for (const paused of [false, true]) {
    const how = paused ? ', the video paused' : '';
    const pause = (x: ReturnType<typeof setup>) => {
      if (paused)
        expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
    };

    it(`control: the playlist’s sound row played in the lead${how}: Next item steps on from it, to p`, () => {
      const x = setup();
      x.advance(15_000);
      pause(x);
      expect(x.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 's' }).ok).toBe(true);
      expect(x.live(), 'the sound row is live').toBe('s');
      expect(x.background(), 'b still fading in under it').toBe('second');
      expect(x.engine.current.videoCrossfade, 'the crossfade not begun stays').toMatchObject({ at: AT });
      expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
      expect(x.live(), 'Next item steps on from the sound row').toBe('p');
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 0 });
    });

    it(`control: the playlist’s own presentation row played in the lead${how}: Next item steps on from it, to d`, () => {
      const x = setup();
      x.advance(15_000);
      pause(x);
      expect(x.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'p' }).ok).toBe(true);
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', playlist: { itemId: 'p' } });
      expect(x.engine.current.videoCrossfade, 'the crossfade not begun stays under it').toMatchObject({
        at: AT,
      });
      expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
      expect(x.live(), 'Next item steps on from the presentation row').toBe('d');
      expect(x.background()).toBe('fourth');
    });

    it(`control: a presentation put live in the lead${how}: no playlist is live, and Next item is refused as today`, () => {
      const x = setup();
      x.advance(15_000);
      pause(x);
      expect(x.engine.dispatch({ type: 'goLive', presentationId: 'p1', slideIndex: 0 }).ok).toBe(true);
      expect(x.engine.current.live.playlist).toBeNull();
      expect(x.engine.current.videoCrossfade, 'the crossfade not begun stays under it').toMatchObject({
        at: AT,
      });
      expect(x.engine.dispatch(NEXT_ITEM)).toMatchObject({ ok: false, error: 'nothing-live' });
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 0 });
    });

    // The lead's split (11:3x): Next item never plays a cue (stepItem), so one cued in the lead is no reason to step on
    // past b. Next item is held, and the cue stays cued, for Next to play.
    it(`a presentation cued in the lead${how}: Next item lands on b, and the cue stays cued`, () => {
      const x = setup();
      x.advance(15_000);
      pause(x);
      expect(x.engine.dispatch({ type: 'cueNext', presentationId: 'p1', label: 'Placeholder cue' }).ok).toBe(
        true,
      );
      expect(x.engine.current.cue?.presentationId).toBe('p1');
      const sent = x.engine.current.videoCrossfade;
      expect(sent, 'the crossfade has not begun').toMatchObject({ at: AT });
      expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
      expect(x.live(), 'b, never c').toBe('b');
      expect(x.background()).toBe('second');
      expect(x.engine.current.videoCrossfade).toEqual(sent);
      expect(x.engine.current.cue?.presentationId, 'the cue stays cued, for Next').toBe('p1');
    });
  }

  it('control: Previous item in the lead is as today: back from b to a', () => {
    const x = setup();
    x.advance(AT - 500);
    expect(x.engine.current.videoCrossfade).toMatchObject({ at: AT, durationMs: 2000 });
    expect(x.engine.dispatch({ type: 'previousItem' }).ok).toBe(true);
    expect(x.live()).toBe('a');
    expect(x.background()).toBe('first');
  });

  it('control: Next item before the engine’s own Go starts b as today, and c never', () => {
    const x = setup();
    x.advance(AT - CROSSFADE_GO_LEAD_MS - 1);
    expect(x.engine.current.videoCrossfade).toBeFalsy();
    expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
    expect(x.live()).toBe('b');
    expect(x.background()).toBe('second');
    x.advance(17_600);
    expect(x.live()).toBe('b');
    expect(x.shown()).toEqual(['first', 'second']);
  });

  for (const t of [AT, 16_000])
    it(`control: from the crossfade’s moment on (${t}), b is fading in on the screens, and Next item steps on to c as today`, () => {
      const x = setup();
      x.advance(t);
      expect(x.engine.current.videoCrossfade).toMatchObject({ at: AT, durationMs: 2000 });
      expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
      expect(x.live()).toBe('c');
      expect(x.background()).toBe('third');
      expect(x.engine.current.videoCrossfade).toBeNull();
      expect(x.fades()).toHaveLength(1);
    });

  it('control: a cut’s Go lead is no crossfade: Next item inside it steps on to c as today', () => {
    const x = setup(0);
    expect(x.engine.current.videoCue, 'no crossfade, no automatic cue').toBeFalsy();
    x.advance(11_000);
    const cued = x.engine.dispatch({
      type: 'cueVideo',
      mediaId: 'second',
      playlist: { playlistId: 'pl', itemId: 'b' },
    });
    expect(cued.ok).toBe(true);
    x.ready();
    const cue = x.engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    expect(x.engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(true);
    const cut = x.engine.current.videoCrossfade;
    expect(cut, 'a cut, one Go lead ahead').toMatchObject({ durationMs: 0 });
    expect(cut?.at).toBeGreaterThan(x.now());
    expect(x.live()).toBe('b');
    expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
    expect(x.live()).toBe('c');
    expect(x.background()).toBe('third');
  });

  it('control: Next item once the crossfade has ended steps on as ever, to c', () => {
    const x = setup();
    x.advance(17_600);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.live()).toBe('b');
    expect(x.engine.dispatch(NEXT_ITEM).ok).toBe(true);
    expect(x.live()).toBe('c');
    expect(x.background()).toBe('third');
    expect(x.fades()).toHaveLength(1);
    expect(x.shown()).toEqual(['first', 'second', 'third']);
  });
});
