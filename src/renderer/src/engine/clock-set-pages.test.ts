import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { momentsMovedBy } from '../../../shared/engine/moments';
import { diffState } from '../../../shared/engine/patch';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { ENGINE_STATE_VERSION, type EngineState, initialEngineState } from '../../../shared/engine/state';
import { NEW_LOWER_THIRD } from '../../../shared/lower-thirds/lower-thirds';
import type { RenderSlide } from '../../../shared/slides/model';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import { wordsOnABusyComputer } from '../../../shared/testing/busy-computer';
import type { TimerState } from '../../../shared/messages-and-timers/timers';
import type { Playback } from '../render/video/playback';

/*
 * The clock of Drashti's computer put right in the middle of a sabha, as every page of the show reads it (alpha.31, the
 * lead's question): a hall screen, LIVE, a stage screen, the stream's picture, a node's screen and a phone, with a slide
 * coming in by Whirlwind, its video with sound, a video in the box, one behind, music, a lower third, a message and
 * timers up. The same show is filmed twice, every 20 ms, once with the clock left alone: nothing may differ, whenever the
 * clock is set and whatever by, but what shows the time of day. Each video and sound is the real player's
 * (render/video/playback.ts) on a stand-in for its element.
 */

const START = Date.UTC(2026, 11, 23, 10, 0);
const HOUR = 3_600_000;
/** How often Main says the time by itself (ms): main/engine/timers/clock-step.ts, CLOCK_WORD_MS. */
const CLOCK_WORD_MS = 8000;
/** How long Main takes to see its clock was set (ms; at most CLOCK_LOOK_MS, 200, and the message's way). */
const SEEN_AFTER = 180;
const LENGTHS: Record<string, number> = { behind: 47, own: 61, box: 31, music: 180 };

/** A media element on the test's own clock, which nobody sets: plays, and counts what is done to it. */
class Media extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  videoWidth = 1920;
  videoHeight = 1080;
  paused = true;
  jumps = 0;
  readonly ended = false;
  private base = 0;
  private since = 0;
  private rate = 1;
  private source: string | null = null;
  constructor(private readonly length: number) {
    super();
  }
  get currentTime(): number {
    const on = this.paused || this.seeking ? 0 : ((performance.now() - this.since) / 1000) * this.rate;
    return (this.base + on) % this.length;
  }
  set currentTime(value: number) {
    this.jumps += 1;
    this.base = value;
    this.seeking = true;
    setTimeout(() => {
      this.seeking = false;
      this.since = performance.now();
      this.dispatchEvent(new Event('seeked'));
    }, 30);
  }
  get playbackRate(): number {
    return this.rate;
  }
  set playbackRate(value: number) {
    this.base = this.currentTime;
    this.since = performance.now();
    this.rate = value;
  }
  set src(url: string) {
    this.source = url;
    setTimeout(() => {
      this.duration = this.length;
      this.readyState = 4;
      this.dispatchEvent(new Event('loadedmetadata'));
      this.dispatchEvent(new Event('loadeddata'));
    }, 10);
  }
  play(): Promise<void> {
    if (this.paused) this.since = performance.now();
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.base = this.currentTime;
    this.paused = true;
  }
  load(): void {
    this.readyState = 0;
  }
  getAttribute(name: string): string | null {
    return name === 'src' ? this.source : null;
  }
  removeAttribute(): void {
    this.source = null;
  }
}

/** `away`: how far the page's computer is from Main's (null: Main's own). `picturesFirst`: SlideLayerView's. */
interface Reader {
  name: string;
  own: boolean;
  away: number | null;
  picturesFirst: boolean;
}
const READERS: Reader[] = [
  { name: 'a hall screen, and the stream’s picture', own: true, away: null, picturesFirst: true },
  { name: 'LIVE, and a stage screen', own: true, away: null, picturesFirst: false },
  { name: 'a node’s screen', own: true, away: -7 * HOUR, picturesFirst: true },
  { name: 'a phone', own: false, away: 95_000, picturesFirst: false },
];

const slideOf = (id: string): RenderSlide =>
  ({
    id,
    sectionId: null,
    background: null,
    elements: [
      {
        id: `${id}-v`,
        kind: 'video',
        frame: { x: 0, y: 0, width: 1920, height: 1080 },
        mediaId: 'own',
        fit: 'cover',
        loop: true,
        volume: 1,
      },
    ],
    notes: '',
  }) as unknown as RenderSlide;

const timer = (id: string, more: Partial<TimerState>): TimerState => ({
  id,
  name: `Placeholder ${id}`,
  kind: 'countdown',
  durationMs: 600_000,
  targetTime: null,
  allowsOverrun: true,
  startedAt: null,
  elapsedMs: 0,
  ...more,
});

interface Frame {
  at: number;
  showing: string;
  fade: number | null;
  into: Record<string, number>;
  /** How long each video and sound is (ms), by its key in `into`: its end is where it begins again. */
  loops: Record<string, number>;
  times: string[];
}

/** How long after the clock was set (ms) Main sees it (a node's own: the node's), and the page's own clock shows it. */
interface Seen {
  main: number;
  page: number;
}
const AT_ONCE: Seen = { main: SEEN_AFTER, page: 0 };
/** A node's own, both at once, and Main's answer 2 s later. */
const NODE_AT_ONCE: Seen = { main: 2000, page: 0 };

/**
 * The show on `reader`'s page, Main's clock set by `by` as the slide has been up `after` ms (null: left alone), or a
 * node's own by `nodeBy`; the slide's picture can be drawn after `ready` ms.
 */
async function film(
  reader: Reader,
  by: number | null,
  after: number,
  ready: number,
  nodeBy: number | null = null,
  seen: Seen = AT_ONCE,
) {
  vi.resetModules();
  vi.setSystemTime(START + (reader.away ?? 0));
  const from = performance.now();
  const { connectEngineSource, useEngine } = await import('./engine-store');
  const { clockJumps, engineNow, setClockOffset, waitForClockWord } = await import('../render/timer/clock');
  const { fadeAt, firstShowing, nextShowing } = await import('../render/slide/SlideLayerView');
  const { pipPlayerKey } = await import('../render/pip-box/pip');
  const { startPlayback } = await import('../render/video/playback');
  const { soundsOf } = await import('../audio/sounds');
  const { formatTimer } = await import('../../../shared/messages-and-timers/timers');
  const time = () => performance.now() - from;
  // ---- Main
  let set = 0;
  let clockSet = 0;
  let rev = 0;
  const mainNow = () => Math.round(START + time() + set);
  let main: EngineState = initialEngineState();
  let hear: (message: EngineMessage) => void = () => undefined;
  const send = (next: EngineState) => {
    const ops = diffState(main, next);
    main = next;
    rev += 1;
    const message: EngineMessage = {
      kind: 'patch',
      version: ENGINE_STATE_VERSION,
      baseRev: rev - 1,
      rev,
      ops,
      sentAt: mainNow(),
      ...(clockSet ? { clockSet } : {}),
    };
    // As it arrives, over IPC or the network: nothing of it is Main's own object.
    hear(structuredClone(message));
  };
  // ---- the page
  if (reader.own) waitForClockWord();
  /** How far the node is from Main, as its own Main measured it by its own clock, which it reads as it says so. */
  const nodeSays = (is: number, nodeSet = 0) => {
    if (reader.away !== null) setClockOffset(-is, Math.round(START + time() + reader.away + nodeSet));
  };
  if (reader.own) nodeSays(reader.away ?? 0);
  else if (reader.away !== null) setClockOffset(-reader.away);
  connectEngineSource({ onMessage: (listener) => (hear = listener), resync: () => undefined });
  const players = new Map<string, { v: Media; p: Playback; at: string }>();
  let begun = 0;
  let showing = firstShowing(null, engineNow());
  let slideWas: EngineState['layers']['slide'] = null;
  /** What plays, by the key its component or player knows it by; where it is told to be may change under that key. */
  const plays = (state: EngineState) => {
    const { background, pip, slide } = state.layers;
    const out = soundsOf(state).map((s) => ({ ...s, key: `sound ${s.key}` }));
    if (slide)
      out.push({
        ...common,
        key: `slide ${slide.slide.id} ${String(slide.shownAt)}`,
        mediaId: 'own',
        startedAt: slide.shownAt,
        ...(slide.seeks?.['own'] ? { seek: slide.seeks['own'] } : {}),
      });
    if (background?.kind === 'media')
      out.push({
        ...common,
        key: `background ${String(background.startedAt)}`,
        mediaId: background.mediaId,
        startedAt: background.startedAt,
        ...(background.seek ? { seek: background.seek } : {}),
      });
    if (pip)
      out.push({
        ...common,
        key: `box ${String(pipPlayerKey(pip))}`,
        mediaId: 'box',
        startedAt: pip.shownAt,
      });
    return out;
  };
  const common = { loop: true, volume: 1, kind: 'video' as const };
  let timings = new Map<string, { loop: boolean; seek?: { at: number; toMs: number } }>();
  const draw = (state: EngineState) => {
    if (state.layers.slide !== slideWas) {
      slideWas = state.layers.slide;
      showing = nextShowing(showing, slideWas, engineNow(), state.slideOff ?? null, reader.picturesFirst);
    }
    const now = plays(state);
    timings = new Map(now.map((s) => [s.key, { loop: s.loop, ...(s.seek ? { seek: s.seek } : {}) }]));
    for (const [key, player] of players)
      if (!timings.has(key)) {
        player.p();
        players.delete(key);
      }
    for (const s of now) {
      const at = JSON.stringify(s.seek ?? null);
      const player = players.get(s.key);
      if (player) {
        if (player.at !== at) player.p.resync();
        player.at = at;
        continue;
      }
      begun += 1;
      const v = new Media(LENGTHS[s.mediaId] ?? 60);
      const p = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: s.mediaId,
        startedAt: s.startedAt,
        audible: s.key.startsWith('sound'),
        timing: () => timings.get(s.key) ?? { loop: true },
      });
      players.set(s.key, { v, p, at });
    }
  };
  useEngine.subscribe(({ state }) => {
    if (state) draw(state);
  });
  hear({
    kind: 'snapshot',
    version: ENGINE_STATE_VERSION,
    rev: 0,
    state: structuredClone(main),
    sentAt: mainNow(),
    session: 'placeholder',
  });
  const frames: Frame[] = [];
  const run = (ms: number) => {
    for (const end = time() + ms; time() < end - 1;) {
      vi.advanceTimersByTime(25);
      const { state } = useEngine.getState();
      if (!state) throw new Error('No show here');
      // Its slide's picture can be drawn: its transition begins, as SlideLayerView's effect begins it.
      const { on, fade } = showing;
      if (on && fade?.start === null && time() >= 2000 + ready) {
        const start = ready === 0 && fade.picturesBy === undefined ? on.shownAt : engineNow();
        showing = { ...showing, fade: { ...fade, start } };
      }
      const { lowerThird, messages, timer: up } = state.layers;
      const now = engineNow();
      frames.push({
        at: Math.round(time()),
        showing: JSON.stringify([showing.on?.slide.id, showing.off?.slide.id, showing.fade?.kind]),
        fade:
          showing.fade && showing.fade.start !== null
            ? fadeAt({ ms: showing.fade.ms, start: showing.fade.start }, now)
            : null,
        into: {
          lowerThird: now - (lowerThird?.shownAt ?? now),
          message: now - (messages[0]?.shownAt ?? now),
          left: (messages[0]?.until ?? now) - now,
          timer: now - (up?.shownAt ?? now),
          ...Object.fromEntries([...players].map(([key, { v }]) => [key, v.currentTime * 1000])),
        },
        loops: Object.fromEntries([...players].map(([key, { v }]) => [key, v.duration * 1000])),
        times: state.timers.filter((t) => t.kind === 'countdown').map((t) => formatTimer(t, now)),
      });
    }
  };
  const up = (slide: string, transition?: { kind: 'whirlwind'; durationMs: number }) =>
    ({
      presentationId: 'placeholder',
      slideIndex: slide === 'one' ? 0 : 1,
      slide: slideOf(slide),
      shownAt: mainNow(),
      notes: '',
      ...(transition ? { transition } : {}),
    }) as EngineState['layers']['slide'];
  send({
    ...main,
    timers: [
      timer('t1', { startedAt: mainNow() }),
      timer('clock', { kind: 'clock' }),
      timer('day', { kind: 'countdown_to_time', targetTime: '23:59' }),
    ],
    layers: {
      ...main.layers,
      slide: up('one'),
      background: {
        kind: 'media',
        media: 'video',
        mediaId: 'behind',
        fit: 'fill',
        loop: true,
        startedAt: mainNow(),
      },
      audio: {
        mediaId: 'music',
        startedAt: mainNow(),
        loop: true,
        volume: 1,
      } as EngineState['layers']['audio'],
      pip: {
        source: { kind: 'media', media: 'video', mediaId: 'box' },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: mainNow(),
      },
      lowerThird: { ...NEW_LOWER_THIRD, id: 'l', lines: ['Placeholder', '', ''], shownAt: mainNow() },
      messages: [{ id: 'm', text: 'Placeholder words', shownAt: mainNow(), until: mainNow() + 60_000 }],
      timer: { timerId: 't1', shownAt: mainNow() },
    },
  });
  run(2000);
  send({
    ...main,
    layers: { ...main.layers, slide: up('two', { kind: 'whirlwind', durationMs: 2000 }) },
  });
  run(after);
  const before = { state: useEngine.getState().state, jumps: clockJumps() };
  const pageSees = () => {
    const step = nodeBy ?? (reader.away === null ? by : null);
    if (step !== null) vi.setSystemTime(Date.now() + step);
  };
  const mainSees = () => {
    if (nodeBy !== null) nodeSays((reader.away ?? 0) + nodeBy, nodeBy);
    if (by === null) return;
    set += by;
    clockSet += by;
    send(momentsMovedBy(by)(main));
  };
  const [first, last] = seen.page <= seen.main ? [pageSees, mainSees] : [mainSees, pageSees];
  run(Math.min(seen.page, seen.main));
  first();
  run(Math.abs(seen.page - seen.main) / 2);
  // On Windows, measured again meanwhile and 2 ms from the last time: no word of the clock that was set.
  const again = nodeBy !== null && seen !== NODE_AT_ONCE;
  if (again && first === pageSees) nodeSays((reader.away ?? 0) - 2);
  if (again && first === mainSees) nodeSays((reader.away ?? 0) + nodeBy - 2, nodeBy);
  run(Math.abs(seen.page - seen.main) / 2);
  last();
  const now = { state: useEngine.getState().state, jumps: clockJumps() };
  run(3000);
  // The show goes on: another change of Main's, its moments by the new clock.
  send({
    ...main,
    layers: {
      ...main.layers,
      lowerThird: { ...NEW_LOWER_THIRD, id: 'l2', lines: ['Placeholder two', '', ''], shownAt: mainNow() },
    },
  });
  run(1000);
  const wall = useEngine.getState().state?.timers.filter((t) => t.kind !== 'countdown');
  const drawn = {
    frames,
    begun,
    jumped: [...players.values()].reduce((n, { v }) => n + v.jumps, 0),
    before,
    now,
    wall: wall?.map((t) => formatTimer(t, engineNow(), { locale: 'en-GB', timeZone: 'UTC' })),
    mainAt: mainNow(),
  };
  for (const { p } of players.values()) p();
  return drawn;
}

describe('the clock put right while a slide comes in, as every page reads it', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2, HAVE_METADATA: 1 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const BY = [HOUR, -HOUR, 1500];
  /** When the clock is set (ms after the slide went up), and how long its picture took to load. */
  const MOMENTS = [
    { when: 'as its picture still loads', after: 300, ready: 900 },
    { when: 'half way through its Whirlwind', after: 1000, ready: 0 },
    { when: 'a while after it came in', after: 5000, ready: 0 },
  ];

  type Film = Awaited<ReturnType<typeof film>>;
  /** Nothing begun again, nothing jumped, and every frame as it is with the clock left alone. */
  const sameShow = (set: Film, still: Film, said: string) => {
    expect(set.begun, `videos and sounds begun, ${said}`).toBe(still.begun);
    expect(set.jumped, `jumps of them, ${said}`).toBe(still.jumped);
    expect(set.now.jumps, `the page's clock jumps, ${said}`).toBe(set.before.jumps);
    expect(set.now.state?.layers, `drawn as before, ${said}`).toEqual(set.before.state?.layers);
    for (const part of ['slide', 'background', 'pip', 'audio', 'lowerThird'] as const)
      expect(set.now.state?.layers[part], `the ${part} not drawn anew, ${said}`).toBe(
        set.before.state?.layers[part],
      );
    expect(set.frames.length).toBe(still.frames.length);
    for (const [i, frame] of set.frames.entries()) {
      const was = still.frames[i];
      const at = `${String(frame.at)} ms, ${said}`;
      expect(frame.showing, at).toBe(was?.showing);
      expect(frame.times, at).toEqual(was?.times);
      expect(Math.abs((frame.fade ?? -1) - (was?.fade ?? -1)), `the transition at ${at}`).toBeLessThan(0.01);
      const wasInto = Object.values(was?.into ?? {});
      expect(Object.values(frame.into).length, at).toBe(wasInto.length);
      for (const [n, [what, into]] of Object.entries(frame.into).entries()) {
        const apart = Math.abs(into - (wasInto[n] ?? NaN));
        const loop = frame.loops[what];
        expect(loop ? Math.min(apart, loop - apart) : apart, `${what} at ${at}`).toBeLessThan(20);
      }
    }
  };

  it.each(READERS)(
    '$name: nothing on it moves, begins again or jumps',
    async (reader) => {
      for (const { when, after, ready } of MOMENTS) {
        const still = await film(reader, null, after, ready);
        for (const by of BY)
          sameShow(await film(reader, by, after, ready), still, `set by ${String(by)} ms ${when}`);
      }
    },
    120_000,
  );

  // Chromium's Date.now() on Windows goes on by the processor's ticks and looks at the computer's clock once a minute;
  // Main's sees one set back at once, and one set on within a minute too.
  it('Windows, where each program sees the clock up to a minute late: nothing moves on Drashti’s own screens', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
    const hall = READERS[0];
    if (!hall) throw new Error('No hall screen');
    for (const seen of [
      { main: SEEN_AFTER, page: 30_000 },
      { main: 30_000, page: 0 },
    ]) {
      const still = await film(hall, null, 1000, 0, null, seen);
      for (const by of BY)
        sameShow(
          await film(hall, by, 1000, 0, null, seen),
          still,
          `set by ${String(by)} ms, seen by Main after ${String(seen.main)} ms and by the page after ${String(seen.page)} ms`,
        );
    }
  }, 120_000);

  /**
   * `steps`: what the clock was set by, and when Main and the page see it; the word sent at `late` comes 3 s late, or
   * all of them 1.2 s.
   */
  it.each([
    ['set once, and the word of it late', [{ by: 5000, main: 20_000, page: 60_000 }], 20_000],
    ['set back once, the word before it late', [{ by: -5000, main: 60_000, page: 25_000 }], 24_000],
    [
      'set twice within 2 s, the second word late',
      [
        { by: 5000, main: 20_000, page: 60_000 },
        { by: -1500, main: 22_000, page: 60_000 },
      ],
      22_000,
    ],
    ['never set, and one word late', [], 40_000],
    ['never set, and every word late, on a busy computer', [], 'all' as const],
  ])(
    'Windows, %s, in a quiet show: a hall screen is never off for more than 20 s, and with none set never',
    async (_, steps, late) => {
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
      vi.resetModules();
      vi.setSystemTime(START);
      const from = performance.now();
      const page = await import('../render/timer/clock');
      page.waitForClockWord();
      let clockSet = 0;
      let there = 0;
      const say = (at: number) => {
        const word = [START + at + clockSet, clockSet] as const;
        // One held up holds up those behind it.
        there = Math.max(there, at + (late === 'all' ? 1200 : at === late ? 3000 : 3));
        setTimeout(() => page.hearClock(...word), there - at);
      };
      say(0);
      let off = 0;
      let longest = 0;
      for (let at = 10; at <= 300_000; at += 10) {
        vi.advanceTimersByTime(10);
        for (const { by, main, page: here } of steps) {
          if (at === here) vi.setSystemTime(Date.now() + by);
          if (at !== main) continue;
          clockSet += by;
          say(at);
        }
        if (at % CLOCK_WORD_MS === 0) say(at);
        if (at % 50 !== 0) continue;
        off = Math.abs(page.engineNow() - (START + performance.now() - from)) > 60 ? off + 50 : 0;
        longest = Math.max(longest, off);
      }
      expect(longest).toBeLessThan(steps.length > 0 ? 20_000 : 1);
      expect(off, 'at the end').toBe(0);
    },
  );

  it.each([2, 8, 30])(
    'Windows, no clock ever set, and %i of 100 words late: a hall screen is never off',
    async (percent) => {
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
      vi.resetModules();
      vi.setSystemTime(START);
      const from = performance.now();
      const page = await import('../render/timer/clock');
      page.waitForClockWord();
      let off = 0;
      for (const { sent, comes } of wordsOnABusyComputer(percent, CLOCK_WORD_MS)) {
        vi.advanceTimersByTime(comes - (performance.now() - from));
        page.hearClock(START + sent, 0);
        if (Math.abs(page.engineNow() - (START + comes)) > 5) off += 1;
      }
      expect(off, 'words after which it was off').toBe(0);
    },
  );

  it('a node’s own clock put right moves nothing on its screens either', async () => {
    const node = READERS[2];
    if (!node) throw new Error('No node');
    const still = await film(node, null, 1000, 0, null, NODE_AT_ONCE);
    for (const by of BY)
      sameShow(
        await film(node, null, 1000, 0, by, NODE_AT_ONCE),
        still,
        `the node's set by ${String(by)} ms`,
      );
  }, 60_000);

  it('nor a node’s on Windows, where its screens see it up to a minute before the node does, or after', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
    const node = READERS[2];
    if (!node) throw new Error('No node');
    for (const seen of [
      { main: 2000, page: 32_000 },
      { main: 60_000, page: 0 },
    ]) {
      const still = await film(node, null, 1000, 0, null, seen);
      for (const by of BY)
        sameShow(
          await film(node, null, 1000, 0, by, seen),
          still,
          `the node's set by ${String(by)} ms, seen by the node after ${String(seen.main)} ms and by the page after ${String(seen.page)} ms`,
        );
    }
  }, 120_000);

  it('a node on Windows, its clock set twice within a minute, in a quiet show: its screens are never off for more than 20 s', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
    for (const steps of [
      [-5000, -5000],
      [90_000, 90_000],
      [HOUR, -5000],
    ]) {
      vi.resetModules();
      vi.setSystemTime(START);
      const from = performance.now();
      const page = await import('../render/timer/clock');
      page.waitForClockWord();
      page.setClockOffset(0, START);
      let node = 0;
      let off = 0;
      let longest = 0;
      for (let at = 10; at <= 240_000; at += 10) {
        vi.advanceTimersByTime(10);
        // The page's own clock shows the two a minute apart; the node sees both at once, and says so as it next asks Main.
        if (at === 20_000 || at === 80_000)
          vi.setSystemTime(Date.now() + (steps[at === 20_000 ? 0 : 1] ?? 0));
        if (at === 25_000) {
          node = steps.reduce((a, b) => a + b);
          page.setClockOffset(-node, START + at + node);
        }
        if (at % CLOCK_WORD_MS === 0) page.hearClock(START + at, 0);
        if (at % 50 !== 0) continue;
        off = Math.abs(page.engineNow() - (START + performance.now() - from)) > 60 ? off + 50 : 0;
        longest = Math.max(longest, off);
      }
      expect(longest, `set by ${steps.join(' and ')} ms`).toBeLessThan(20_000);
      expect(off, 'at the end').toBe(0);
    }
  });

  it('a clock and a countdown to a time of day go by the new time', async () => {
    const { timerDuration } = await import('../../../shared/messages-and-timers/timers');
    for (const reader of READERS) {
      const { wall, mainAt } = await film(reader, 90 * 60_000, 1000, 0);
      expect(wall?.[0], reader.name).toBe(
        new Date(mainAt).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }),
      );
      const day = new Date(mainAt).setHours(23, 59, 0, 0);
      expect(wall?.[1], reader.name).toBe(timerDuration(day - mainAt, true));
    }
  });

  it('a computer that slept: the show goes on to the time it is now, at Main’s first word', async () => {
    vi.resetModules();
    const page = await import('../render/timer/clock');
    page.waitForClockWord();
    const at = page.engineNow();
    vi.setSystemTime(at + 600_000);
    expect(page.engineNow(), 'no word yet').toBe(at);
    expect(page.hearClock(at - 20, 0), 'said before it slept').toBe(false);
    expect(page.engineNow()).toBe(at);
    expect(page.hearClock(at + 600_000, 0)).toBe(true);
    expect(page.engineNow()).toBe(at + 600_000);
    // No word at all (Main busy, or a node with no link): followed by itself after 8 s.
    vi.setSystemTime(at);
    page.engineNow();
    vi.advanceTimersByTime(7900);
    expect(page.engineNow()).toBe(at + 607_900);
    vi.advanceTimersByTime(200);
    expect(page.engineNow()).toBe(at + 8100);
  });
});
