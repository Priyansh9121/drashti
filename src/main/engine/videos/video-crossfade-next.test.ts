import { describe, expect, it } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { CROSSFADE_GO_LEAD_MS } from '../../../shared/video-and-sound/video-cue';
import { ShowEngine } from '../show/show-engine';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { makeSource, RecordingTransport } from '../show/testing';

const PARTICIPANTS = ['hall', 'audio'];

/**
 * Three videos in a playlist: a (goes on to the next), b and c (each holds its end). a plays from 10,000 on the engine's
 * clock, its trimmed 7.5 s ending at 17,500. With a 2 s crossfade, the playlist's own crossfade into b is at 15,500, and
 * the engine sends its Go a second ahead, at 14,500 (QA23-FADE-9). After them, a sound row s and a presentation row p
 * (p1, 3 slides). `primed` false: b's first frame is on no page yet.
 */
function setup(crossfadeMs = 2000, primed = true) {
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
  ]);
  const engine = new ShowEngine(
    makeSource(),
    new RecordingTransport(),
    () => now,
    {
      items: (id) => lists.items(id),
      repeatAll: (id) => lists.repeatAll(id),
      crossfadeMs: () => crossfadeMs,
    },
    {
      mediaKind: (id) => (id === 'sound' ? 'audio' : 'video'),
      mediaLength: () => 10_000,
      mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
      videoCueParticipants: () => PARTICIPANTS,
      videoInput: (id) => ({ id, name: 'Placeholder camera', device: 'Placeholder', fit: 'fit' }),
      schedule: (ms, run) => {
        const job = { at: now + ms, run, canceled: false };
        waits.push(job);
        return () => {
          job.canceled = true;
        };
      },
    },
  );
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
    if (primed) ready();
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
  return { engine, advance, ready, background, fades, shown, live, now: () => now };
}

const AT = 15_500;

describe('Next while a playlist’s crossfade is sent but not begun (nextskip27; the owner: "Yes, fix in alpha.27")', () => {
  it('the fixture: the crossfade into b is at 15,500, and the engine sends its Go a second ahead', () => {
    const x = setup();
    expect(x.engine.current.videoCue?.automatic?.at).toBe(AT);
    x.advance(AT - CROSSFADE_GO_LEAD_MS - 1);
    expect(x.engine.current.videoCrossfade, 'not sent yet').toBeFalsy();
    x.advance(AT - CROSSFADE_GO_LEAD_MS);
    expect(x.engine.current.videoCrossfade, 'sent').toMatchObject({ at: AT, durationMs: 2000 });
    expect(x.engine.current.videoCue, 'its cue is gone once sent').toBeNull();
    expect(x.live(), 'b is already the live row').toBe('b');
  });

  for (const before of [999, 500, 1])
    it(`a Next ${before} ms before the crossfade, after the engine's own Go, lands on b, never c, and b fades in once`, () => {
      const x = setup();
      x.advance(AT - before);
      const sent = x.engine.current.videoCrossfade;
      expect(sent, 'the engine has sent its own Go').toMatchObject({ at: AT, durationMs: 2000 });
      expect(x.engine.dispatch({ type: 'next' }).ok, 'Next is answered').toBe(true);
      expect(x.live(), 'Next lands on b, the item fading in').toBe('b');
      expect(x.background(), 'b is what comes in, never c').toBe('second');
      expect(x.engine.current.videoCrossfade, 'the crossfade sent stays as it was').toEqual(sent);
      x.advance(17_500);
      expect(x.engine.current.videoCrossfade, 'the crossfade ended').toBeNull();
      expect(x.live()).toBe('b');
      expect(x.background()).toBe('second');
      expect(x.fades(), 'one crossfade').toEqual([sent?.id]);
      expect(x.shown(), 'a, then b; c never').toEqual(['first', 'second']);
    });

  it('a second Next inside a press’s own second (QFP-5) is that press’s Next too: b, faded in once', () => {
    const x = setup();
    x.advance(11_000);
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    const pressed = x.engine.current.videoCrossfade;
    expect(pressed, 'the press blends a second after it').toMatchObject({ at: 12_000, durationMs: 2000 });
    x.advance(11_500);
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    expect(x.live()).toBe('b');
    expect(x.background()).toBe('second');
    expect(x.engine.current.videoCrossfade).toEqual(pressed);
    x.advance(14_000);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.live()).toBe('b');
    expect(x.fades()).toEqual([pressed?.id]);
    expect(x.shown()).toEqual(['first', 'second']);
  });

  it('paused before its moment, the crossfade has still not begun: Next lands on b, and it fades in once on Play', () => {
    const x = setup();
    x.advance(15_000);
    expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
    const held = x.engine.current.videoCrossfade;
    expect(held, 'held half a second before its moment').toMatchObject({ at: AT, pausedAt: 15_000 });
    x.advance(16_500);
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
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

  // Only a Next that would step the playlist on from the item fading in is held (reviewer27's MUST-1 and MUST-2): a
  // presentation put live over the video, the playlist's own presentation or sound row played, or a presentation cued,
  // in the lead, is Next's to step on from or to play, paused or not.
  for (const paused of [false, true]) {
    const how = paused ? ', the video paused' : '';
    it(`control: the playlist’s sound row played in the lead${how}: Next steps on from it, to p`, () => {
      const x = setup();
      x.advance(15_000);
      if (paused)
        expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
      expect(x.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 's' }).ok).toBe(true);
      expect(x.live(), 'the sound row is live').toBe('s');
      expect(x.background(), 'b still fading in under it').toBe('second');
      expect(x.engine.current.videoCrossfade, 'the crossfade not begun stays').toMatchObject({ at: AT });
      expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
      expect(x.live(), 'Next steps on from the sound row').toBe('p');
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 0 });
    });

    it(`control: a presentation put live in the lead${how}: Next steps its slides, the crossfade under it`, () => {
      const x = setup();
      x.advance(15_000);
      if (paused)
        expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
      expect(x.engine.dispatch({ type: 'goLive', presentationId: 'p1', slideIndex: 0 }).ok).toBe(true);
      expect(x.engine.current.videoCrossfade, 'the crossfade not begun stays under it').toMatchObject({
        at: AT,
      });
      expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 1 });
    });

    it(`control: the playlist’s own presentation row played in the lead${how}: Next steps its slides`, () => {
      const x = setup();
      x.advance(15_000);
      if (paused)
        expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
      expect(x.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'p' }).ok).toBe(true);
      expect(x.engine.current.live).toMatchObject({
        presentationId: 'p1',
        slideIndex: 0,
        playlist: { itemId: 'p' },
      });
      expect(x.engine.current.videoCrossfade, 'the crossfade not begun stays under it').toMatchObject({
        at: AT,
      });
      expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 1 });
    });

    it(`control: a presentation cued in the lead${how}: Next plays the cue`, () => {
      const x = setup();
      x.advance(15_000);
      if (paused)
        expect(x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } }).ok).toBe(true);
      expect(x.engine.dispatch({ type: 'cueNext', presentationId: 'p1', label: 'Placeholder cue' }).ok).toBe(
        true,
      );
      expect(x.engine.current.cue?.presentationId).toBe('p1');
      expect(x.engine.current.videoCrossfade, 'the crossfade has not begun').toMatchObject({ at: AT });
      expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
      expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 0 });
      expect(x.engine.current.cue, 'the cue is played').toBeNull();
    });
  }

  it('control: a Next before the engine’s own Go is the press, as today: b, a second after the press', () => {
    const x = setup();
    x.advance(AT - CROSSFADE_GO_LEAD_MS - 1);
    expect(x.engine.current.videoCrossfade).toBeFalsy();
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    expect(x.live()).toBe('b');
    expect(x.engine.current.videoCrossfade).toMatchObject({ at: AT - 1, durationMs: 2000 });
    x.advance(17_500);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.live()).toBe('b');
    expect(x.fades()).toHaveLength(1);
    expect(x.shown()).toEqual(['first', 'second']);
  });

  for (const t of [AT, 16_000])
    it(`control: from the crossfade’s moment on (${t}), b is fading in on the screens, and Next steps on to c as today`, () => {
      const x = setup();
      x.advance(t);
      expect(x.engine.current.videoCrossfade).toMatchObject({ at: AT, durationMs: 2000 });
      expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
      expect(x.live()).toBe('c');
      expect(x.background()).toBe('third');
      expect(x.engine.current.videoCrossfade).toBeNull();
      expect(x.fades()).toHaveLength(1);
    });

  it('control: a cut’s Go lead is no crossfade: a Next inside it steps on to c as today', () => {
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
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    expect(x.live()).toBe('c');
    expect(x.background()).toBe('third');
  });

  it('control: a Next once the crossfade has ended steps on as ever, to c', () => {
    const x = setup();
    x.advance(17_600);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.live()).toBe('b');
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    expect(x.live()).toBe('c');
    expect(x.background()).toBe('third');
    expect(x.fades()).toHaveLength(1);
    expect(x.shown()).toEqual(['first', 'second', 'third']);
  });
});

// Until alpha.31 Next was refused then: Simple Mode has no Cancel to press, and a damaged file kept it so to a's end.
describe('Next while the playlist’s next video is not ready, or cannot load (alpha.31)', () => {
  const report = (x: ReturnType<typeof setup>, page: string, ready: boolean) => {
    const cue = x.engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    x.engine.reportVideoCue(cue.id, page, ready);
    return cue.id;
  };
  for (const [name, at, before] of [
    ['on no page yet', 11_000, () => undefined],
    ['on one page of the two', 11_000, (x) => report(x, 'hall', true)],
    ['nowhere, its file damaged', 11_000, (x) => report(x, 'hall', false)],
    ['not there though the playlist’s own time has come, a’s last picture held', 18_000, () => undefined],
  ] as [string, number, (x: ReturnType<typeof setup>) => unknown][])
    it(`its first frame ${name}: Next puts b up at once, as a click on its row does, and once`, () => {
      const x = setup(2000, false);
      before(x);
      x.advance(at);
      const cued = x.engine.current.videoCue?.id;
      expect(x.background(), 'a up').toBe('first');
      expect(x.engine.dispatch({ type: 'next' })).toMatchObject({ ok: true, changed: true });
      expect(x.live()).toBe('b');
      expect(x.engine.current.layers.background).toMatchObject({ mediaId: 'second', startedAt: at });
      expect(x.engine.current.videoCue, 'its cue is gone').toBeNull();
      // Its first frame come on the pages after all, a's end, and the hold's: b plays on, started once.
      if (cued) for (const page of PARTICIPANTS) x.engine.reportVideoCue(cued, page, true);
      x.advance(25_000);
      expect(x.live()).toBe('b');
      expect(x.engine.current.layers.background).toMatchObject({ mediaId: 'second', startedAt: at });
      expect(x.shown()).toEqual(['first', 'second']);
      expect(x.fades(), 'a cut').toEqual([]);
      // And Back undoes it: a again.
      expect(x.engine.dispatch({ type: 'back' })).toMatchObject({ ok: true, changed: true });
      expect(x.live()).toBe('a');
    });

  it('a presentation cued beside it goes up, as ever with Next', () => {
    const x = setup(2000, false);
    x.engine.dispatch({ type: 'cueNext', presentationId: 'p1', label: 'Placeholder cue' });
    expect(x.engine.dispatch({ type: 'next' }).ok).toBe(true);
    expect(x.engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 0 });
  });
});

it('LIVE’s camera on for longer than the video had left, and off again: it goes on, and crossfades at its own end', () => {
  const x = setup();
  const camera = { type: 'toggleInput', inputId: 'cam' } as const;
  x.advance(12_500);
  x.engine.dispatch(camera);
  x.advance(60_000);
  x.engine.dispatch(camera);
  x.advance(60_500);
  expect(x.live()).toBe('a');
  // 2.5 s in as the camera went up, 5 s of it were left.
  expect(x.engine.current.layers.background).toMatchObject({
    mediaId: 'first',
    seek: { at: 60_000, toMs: 3_000 },
  });
  x.ready();
  x.advance(63_100);
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 63_000, durationMs: 2000 });
  expect(x.shown(), 'a, a again after the camera, b').toEqual(['first', 'first', 'second']);
});

describe('a clear beside a crossfade (alpha.31)', () => {
  for (const [name, at] of [
    ['before it', 11_000],
    ['sent, not begun', 15_000],
    ['half way', 16_500],
  ] as const)
    it(`${name}: Clear messages, audio and slide leave it whole; Clear background and Clear all take it away`, () => {
      for (const layer of ['messages', 'audio', 'slide', 'background', 'all'] as const) {
        const x = setup();
        x.engine.dispatch({ type: 'showMessage', message: { id: 'm', text: 'Placeholder words' } });
        x.advance(at);
        const video = () => {
          const { videoCue = null, videoCrossfade = null, videoStart = null } = x.engine.current;
          return { videoCue, videoCrossfade, videoStart };
        };
        const was = video();
        expect(was.videoCue ?? was.videoCrossfade, 'cued, or crossfading').toBeTruthy();
        x.engine.dispatch(layer === 'all' ? { type: 'clearAll' } : { type: 'clearLayer', layer });
        if (layer === 'background' || layer === 'all') {
          expect(x.background(), layer).toBeNull();
          x.advance(25_000);
          expect(video(), layer).toEqual({ videoCue: null, videoCrossfade: null, videoStart: null });
          expect(x.background(), layer).toBeNull();
          continue;
        }
        expect(video(), layer).toEqual(was);
        x.advance(16_600);
        expect(x.engine.current.videoCrossfade, layer).toMatchObject({ at: AT, durationMs: 2000 });
        x.advance(17_500);
        expect(x.live(), layer).toBe('b');
        expect(x.fades(), layer).toHaveLength(1);
        expect(x.shown(), layer).toEqual(['first', 'second']);
      }
    });
});

describe('Oops of a Pause and of a Play in the middle of a crossfade (alpha.31)', () => {
  const VIDEO = { layer: 'background' } as const;
  const middle = () => {
    const x = setup();
    x.advance(16_500);
    const fade = x.engine.current.videoCrossfade;
    expect(fade, 'half way').toMatchObject({ at: AT, durationMs: 2000 });
    const press = (type: 'pausePlaying' | 'resumePlaying' | 'oops') => {
      const command = type === 'oops' ? { type } : { type, playing: VIDEO };
      expect(x.engine.dispatch(command), type).toMatchObject({ ok: true, changed: true });
    };
    return { ...x, press, id: fade?.id };
  };

  it('a Pause taken back: both videos run on from where they waited, and the crossfade ends', () => {
    const x = middle();
    x.press('pausePlaying');
    x.advance(20_000);
    expect(x.engine.current.videoCrossfade).toMatchObject({ pausedAt: 16_500 });
    x.press('oops');
    // Held for 3.5 s: its middle is now.
    expect(x.engine.current.videoCrossfade).toMatchObject({ id: x.id, at: AT + 3_500 });
    expect(x.engine.current.videoCrossfade).not.toHaveProperty('pausedAt');
    x.advance(21_100);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.background()).toBe('second');
    expect(x.fades(), 'one crossfade').toEqual([x.id]);
    expect(x.shown()).toEqual(['first', 'second']);
  });

  it('a Play taken back: both wait again, and the next Play lets the crossfade end', () => {
    const x = middle();
    x.press('pausePlaying');
    x.advance(20_000);
    x.press('resumePlaying');
    x.advance(20_400);
    x.press('oops');
    expect(x.engine.current.videoCrossfade).toMatchObject({ id: x.id, pausedAt: 20_400 });
    x.advance(30_000);
    expect(x.engine.current.videoCrossfade, 'it waits').toMatchObject({ pausedAt: 20_400 });
    x.press('resumePlaying');
    x.advance(31_000);
    expect(x.engine.current.videoCrossfade).toBeNull();
    expect(x.background()).toBe('second');
    expect(x.fades()).toEqual([x.id]);
  });

  it('a Play taken back when the crossfade is over: the video that came in waits, no crossfade comes back', () => {
    const x = middle();
    x.press('pausePlaying');
    x.press('resumePlaying');
    x.advance(18_000);
    expect(x.engine.current.videoCrossfade).toBeNull();
    x.press('oops');
    const bg = x.engine.current.layers.background;
    expect(bg?.kind === 'media' && bg.seek?.paused).toBe(true);
    expect(x.background()).toBe('second');
    expect(x.engine.current.videoCrossfade).toBeNull();
  });

  it('a Pause of the video before the crossfade is passed over once the next one is up', () => {
    const x = setup();
    x.advance(12_000);
    for (const type of ['pausePlaying', 'resumePlaying'] as const)
      expect(x.engine.dispatch({ type, playing: VIDEO })).toMatchObject({ changed: true });
    x.advance(40_000);
    expect(x.background()).toBe('second');
    expect(x.engine.current.videoCrossfade).toBeNull();
    const { layers } = x.engine.current;
    x.engine.dispatch({ type: 'oops' });
    expect(x.engine.current.layers.background, 'never the first one, asked for by nobody').not.toMatchObject({
      mediaId: 'first',
    });
    expect(x.engine.current.layers.audio).toBe(layers.audio);
  });
});
