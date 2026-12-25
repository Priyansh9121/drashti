import { describe, expect, it, vi } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import { EngineMirror } from '../../../shared/engine/mirror';
import { momentsMovedBy, PageTime } from '../../../shared/engine/moments';
import { isClockWord } from '../../../shared/engine/protocol';
import type { EngineState } from '../../../shared/engine/state';
import { NEW_LOWER_THIRD } from '../../../shared/lower-thirds/lower-thirds';
import { playbackAtMs, type PlaybackClock } from '../../../shared/video-and-sound/media';
import { slideShowing } from '../../../shared/slides/picture-look';
import { formatTimer, type TimerDefinition } from '../../../shared/messages-and-timers/timers';
import { engineEvents } from '../../events/sources';
import { PlayHistory } from '../../media/playing/play-history';
import { CLOCK_LOOK_MS, CLOCK_WORD_MS, ClockSteps } from './clock-step';
import { ShowEngine } from '../show/show-engine';
import { MemorySlideSource } from '../show/slide-source';
import { RecordingTransport, textSlide } from '../show/testing';

/*
 * The computer's clock set to another time while the show runs (clock-step.ts). Two shows get the same commands at the
 * same moments of a clock nobody can set; the clock of one is set back and on under it. What the two show, and what each
 * thing up is into, must stay the same to the millisecond.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const YEARS = 3653 * DAY;
const START = Date.UTC(2026, 11, 31, 12, 50);

const timer = (id: string, more: Partial<TimerDefinition> = {}): TimerDefinition => ({
  id,
  name: `Placeholder ${id}`,
  kind: 'countdown',
  durationMs: 90_000,
  targetTime: null,
  allowsOverrun: false,
  ...more,
});
const LENGTHS: Record<string, number> = { clip: 61_000, loop: 9000, a: 20_000, b: 15_000, c: 33_000 };

function show() {
  /** The clock nobody can set, and how far the computer's own is from it. */
  let steady = 0;
  let set = START;
  const jobs: { at: number; run: () => void; cancelled: boolean }[] = [];
  let run = 0;
  const wall = () => steady + set;
  const steps = new ClockSteps(wall, () => steady);
  const source = new MemorySlideSource();
  source.set('deck', [textSlide('d1', 'One'), textSlide('d2', 'Two'), textSlide('d3', 'Three')], [], {
    autoAdvance: [7000, 4000, 9000],
    loop: true,
    transition: { kind: 'dissolve', durationMs: 700 },
  });
  const drawn = textSlide('s2', 'Still two');
  source.set('still', [
    textSlide('s1', 'Still one'),
    {
      ...drawn,
      elements: [
        ...drawn.elements,
        {
          id: 's2-p',
          kind: 'image',
          frame: { x: 0, y: 0, width: 1920, height: 1080 },
          mediaId: 'picture',
          fit: 'cover',
        } as unknown as (typeof drawn.elements)[number],
      ],
    },
  ]);
  source.set('film', [
    {
      ...drawn,
      id: 'f1',
      elements: [
        {
          id: 'f1-v',
          kind: 'video',
          frame: { x: 0, y: 0, width: 1920, height: 1080 },
          mediaId: 'clip',
          fit: 'cover',
        } as unknown as (typeof drawn.elements)[number],
      ],
    },
  ]);
  const transport = new RecordingTransport();
  const engine = new ShowEngine(source, transport, wall, undefined, {
    clockStep: () => steps.take(),
    mediaLength: (id) => LENGTHS[id] ?? null,
    // As setTimeout waits: by the clock nobody can set, one longer than it can count running at once.
    schedule: (delay, then) => {
      const job = { at: steady + (delay > 2 ** 31 - 1 ? 1 : delay), run: then, cancelled: false };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
  });
  engine.setTimers([
    timer('t1'),
    timer('t2', { kind: 'countup' }),
    timer('t3', { durationMs: 25_000, allowsOverrun: true }),
  ]);
  const elapse = (ms: number) => {
    const end = steady + ms;
    let look = steady + CLOCK_LOOK_MS;
    for (;;) {
      const next = jobs
        .filter((j) => !j.cancelled && j.at <= Math.min(end, look))
        .sort((x, y) => x.at - y.at)[0];
      if (next) {
        if (++run > 100_000) throw new Error('the engine waits over and over');
        jobs.splice(jobs.indexOf(next), 1);
        steady = Math.max(steady, next.at);
        next.run();
      } else if (look <= end) {
        steady = look;
        look += CLOCK_LOOK_MS;
        engine.lookAtClock();
      } else break;
    }
    steady = end;
  };
  // A page that has followed it from the start, every message a copy, as it comes over IPC or the network.
  const mirror = new EngineMirror();
  const time = new PageTime();
  mirror.apply(structuredClone(engine.snapshot()));
  let read = 0;
  const page = () => {
    for (; read < transport.messages.length; read++) {
      const message = transport.messages[read];
      if (message) mirror.apply(structuredClone(message));
      if (mirror.state) time.of(mirror.state, mirror.clockSet);
    }
    if (!mirror.state) throw new Error('No show on the page');
    return time.of(mirror.state, mirror.clockSet);
  };
  return {
    engine,
    transport,
    elapse,
    page,
    steady: () => steady + START,
    now: wall,
    setClock: (by: number) => (set += by),
    runs: () => run,
  };
}

/** Everything the screens draw of a state, by how long it has been so. */
function seen(s: EngineState, now: number) {
  const { slide, background, audio, messages, lowerThird, timer: up } = s.layers;
  const file = (mediaId: string | null, clock: PlaybackClock) => [
    mediaId,
    playbackAtMs(clock, LENGTHS[mediaId ?? ''] ?? 0, now),
  ];
  return {
    slide: slide && [slide.slide.id, now - slide.shownAt],
    background:
      background?.kind === 'media'
        ? [...file(background.mediaId, background), background.seek?.paused === true]
        : background?.kind,
    fade: background?.kind === 'media' && background.fade ? now - background.fade.at : null,
    audio: audio && [...file(audio.mediaId, audio), audio.pausedAtMs],
    messages: messages.map((m) => [m.id, now - (m.shownAt ?? 0), (m.until ?? now) - now]),
    messagesOff: s.messagesOff?.map((m) => [m.message.id, now - m.at]),
    lowerThird: lowerThird && [lowerThird.id, now - lowerThird.shownAt],
    lowerThirdOff: s.lowerThirdOff && now - s.lowerThirdOff.at,
    timer: up && [up.timerId, now - up.shownAt],
    timerOff: s.timerOff && now - s.timerOff.at,
    timers: s.timers.map((t) => [
      t.id,
      formatTimer(t, now),
      t.startedAt === null ? null : now - t.startedAt,
      t.elapsedMs,
    ]),
    next: s.autoAdvance && [now - s.autoAdvance.startedAt, s.autoAdvance.durationMs],
    covers: [s.blackout, s.wallpaper],
    back: [s.canOops, s.canPutBack, s.live.presentationId, s.live.slideIndex],
    all: everyMoment(s, now),
  };
}

/**
 * The whole state with every moment in it, under whatever name or in a word, as how long ago it was: a new one the
 * step should move and does not is found here. A file's or an input's start, by which it is known, is left out, and
 * where a file is said instead (`seen` has it to the millisecond).
 */
function everyMoment(value: unknown, now: number, key = ''): unknown {
  if (typeof value === 'number') return value > 1e11 ? `${String(now - value)} ms ago` : value;
  if (typeof value === 'string')
    return key === 'from'
      ? 'a file'
      : value.replace(/\d{12,14}/gu, (n) =>
          value.startsWith('background:') ? 'a file' : String(now - Number(n)),
        );
  if (Array.isArray(value)) return value.map((v) => everyMoment(v, now, key));
  if (typeof value !== 'object' || value === null) return value;
  const plays = 'mediaId' in value || 'inputId' in value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !plays || (k !== 'startedAt' && k !== 'seek'))
      .map(([k, v]) => [k, everyMoment(v, now, k)]),
  );
}

/** Without what is not there: a patch says null for what the engine's own state leaves undefined. */
const there = (value: unknown): unknown => {
  // JSON writes nothing for what is not there.
  const written = (): string | undefined =>
    JSON.stringify(value, (_, v: unknown) => (v === null ? undefined : v));
  return JSON.parse(written() ?? 'null');
};

/** A small seeded generator (mulberry32): the same numbers on every computer. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const music = {
  playlistId: 'pl',
  name: 'Placeholder music',
  tracks: ['a', 'b', 'c'].map((mediaId) => ({ mediaId, title: `Placeholder ${mediaId}` })),
  loop: true,
  shuffle: false,
};
const video = (mediaId: string, loop: boolean) =>
  ({
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop },
  }) as const;
const bar = { layer: 'background' } as const;
/** The shows made by chance (A31_SEEDS: more of them, by hand). */
const SHOWS = Number(process.env['A31_SEEDS'] ?? 40);
const COMMANDS: readonly ((n: number) => EngineCommand)[] = [
  () => ({ type: 'goLive', presentationId: 'deck', slideIndex: 0 }),
  () => ({ type: 'goLive', presentationId: 'still', slideIndex: 1 }),
  (n) => ({ type: 'zoomLive', zoom: 1 + (n % 3), x: 0.1, y: 0 }),
  () => ({ type: 'next' }),
  () => ({ type: 'previous' }),
  () => ({ type: 'back' }),
  () => ({ type: 'oops' }),
  () => ({ type: 'clearAll' }),
  () => ({ type: 'putBack' }),
  () => ({ type: 'clearLayer', layer: 'background' }),
  () => video('clip', false),
  () => video('loop', true),
  () => ({ type: 'skip', layer: 'background', jump: 'forward' }),
  () => ({ type: 'moveTo', playing: bar, toMs: 5000 }),
  () => ({ type: 'pausePlaying', playing: bar }),
  () => ({ type: 'resumePlaying', playing: bar }),
  () => ({ type: 'playMusic', music }) as EngineCommand,
  () => ({ type: 'pauseMusic' }),
  () => ({ type: 'resumeMusic' }),
  () => ({ type: 'musicNext' }),
  (n) => ({
    type: 'showMessage',
    message: { id: `m${String(n % 3)}`, text: 'Placeholder words', seconds: 5 + (n % 40) },
  }),
  (n) => ({
    type: 'showLowerThird',
    lowerThird: {
      ...NEW_LOWER_THIRD,
      id: `l${String(n)}`,
      lines: ['Placeholder', '', ''],
      ...(n % 2 ? { seconds: 12 } : {}),
    },
  }),
  () => ({ type: 'hideLowerThird' }),
  (n) => ({ type: 'startTimer', timerId: `t${String(1 + (n % 3))}` }),
  (n) => ({ type: 'startTimer', timerId: `t${String(1 + (n % 3))}` }),
  (n) => ({ type: 'pauseTimer', timerId: `t${String(1 + (n % 3))}` }),
  (n) => ({ type: 'showAudienceTimer', timerId: `t${String(1 + (n % 3))}` }),
  () => ({ type: 'hideAudienceTimer' }),
  () => ({ type: 'toggleBlackout' }),
];

describe('the computer’s clock set to another time while the show runs', () => {
  it('a picture zoomed on the screens stays zoomed: a zoom knows its slide by when it came on', () => {
    const s = show();
    s.engine.dispatch({ type: 'goLive', presentationId: 'still', slideIndex: 1 });
    expect(s.engine.dispatch({ type: 'zoomLive', zoom: 2, x: 0, y: 0 })).toMatchObject({ ok: true });
    s.setClock(HOUR);
    s.elapse(1000);
    const { layers, liveZoom } = s.engine.current;
    expect(liveZoom).toMatchObject({ zoom: 2, showing: slideShowing(layers.slide?.shownAt ?? 0) });
  });

  it('what goes by the time of day goes by the new one: a clock, and a countdown to 19:30', () => {
    const s = show();
    const until = timer('u', { kind: 'countdown_to_time', targetTime: '19:30' });
    s.engine.setTimers([timer('c', { kind: 'clock' }), until]);
    s.engine.dispatch({ type: 'startTimer', timerId: 'u' });
    const at = (hours: number, minutes: number) => new Date(2027, 0, 20, hours, minutes).getTime();
    for (const [hours, minutes, clock, left] of [
      [18, 30, '18:30', '1:00:00'],
      [19, 20, '19:20', '10:00'],
      [17, 0, '17:00', '2:30:00'],
    ] as const) {
      s.setClock(at(hours, minutes) - s.now());
      s.engine.lookAtClock();
      const style = { locale: 'en-GB', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
      expect(s.engine.current.timers.map((t) => formatTimer(t, s.now(), style))).toEqual([clock, left]);
    }
  });

  const jumps = [-HOUR, HOUR, -DAY, DAY, -YEARS, YEARS, -5 * HOUR - HOUR / 2, 1500];

  it.each(jumps)(
    'by %d ms: a countdown, a video, the music and a message go on as they were, and end on time',
    (by) => {
      const [quiet, jumped] = [show(), show()];
      const both = [quiet, jumped];
      for (const s of both) {
        for (const command of [
          video('clip', false),
          { type: 'goLive', presentationId: 'still', slideIndex: 0 },
          { type: 'playMusic', music } as EngineCommand,
          { type: 'startTimer', timerId: 't1' },
          { type: 'showAudienceTimer', timerId: 't1' },
          { type: 'showMessage', message: { id: 'm', text: 'Placeholder words', seconds: 40 } },
        ] satisfies EngineCommand[])
          expect(s.engine.dispatch(command)).toMatchObject({ ok: true });
        s.elapse(10_000);
      }
      jumped.setClock(by);
      for (let t = 0; t < 120; t++) {
        for (const s of both) s.elapse(1000);
        expect(seen(jumped.engine.current, jumped.now()), `${String(t + 1)} s after`).toEqual(
          seen(quiet.engine.current, quiet.now()),
        );
      }
      expect(quiet.engine.current.layers.messages).toEqual([]);
      const [timer] = jumped.engine.current.timers;
      if (!timer) throw new Error('its timer has gone');
      expect(formatTimer(timer, jumped.now())).toBe('0:00');
    },
  );

  it(
    'through 40 shows of 60 commands each, its clock set again and again in every one',
    { timeout: Math.max(120_000, SHOWS * 2000) },
    () => {
      const shows = SHOWS;
      for (let seed = 1; seed <= shows; seed++) {
        const random = seeded(seed);
        const pick = (n: number) => Math.floor(random() * n);
        const [quiet, jumped] = [show(), show()];
        const said: string[] = [];
        for (let i = 0; i < 60; i++) {
          const command = COMMANDS[pick(COMMANDS.length)]?.(pick(1000)) ?? { type: 'next' as const };
          // Set just before a command too: nothing may have looked at the clock since.
          if (pick(5) === 0) {
            let by = jumps[pick(jumps.length)] ?? 0;
            // Never more than ten years from the right time: a clock before 1973 is not moved (FIRST_MOMENT).
            if (Math.abs(jumped.now() + by - quiet.now()) > YEARS + DAY) by = -by;
            said.push(`clock ${String(by)}`);
            jumped.setClock(by);
            const looked = pick(2) * pick(3000);
            said.push(`${String(looked)} ms`);
            for (const s of [quiet, jumped]) s.elapse(looked);
          }
          said.push(command.type);
          const answers = [quiet, jumped].map((s) => s.engine.dispatch(command).ok);
          expect(answers[1], `seed ${String(seed)}: ${said.join(', ')}`).toBe(answers[0]);
          const ms = pick(4) === 0 ? pick(30_000) : pick(900);
          said.push(`${String(ms)} ms`);
          for (const s of [quiet, jumped]) s.elapse(ms);
          expect(
            seen(jumped.engine.current, jumped.now()),
            `seed ${String(seed)}: ${said.join(', ')}`,
          ).toEqual(seen(quiet.engine.current, quiet.now()));
          // On a page, by its own time, it is the show whose clock nobody set, to every moment and key.
          const [drawn, still] = [jumped.page(), quiet.engine.current];
          const at = `on a page, seed ${String(seed)}: ${said.join(', ')}`;
          expect(jumped.steady(), at).toBe(quiet.now());
          expect(there(seen(drawn, jumped.steady())), at).toEqual(there(seen(still, quiet.now())));
          const parts = ({ layers, timers, liveZoom, autoAdvance }: EngineState) => {
            const { slide, lowerThird, messages, timer: up, pip } = layers;
            return there({ slide, lowerThird, messages, up, pip, timers, liveZoom, autoAdvance });
          };
          expect(parts(drawn), at).toEqual(parts(still));
        }
        expect(jumped.runs(), `seed ${String(seed)}`).toBeLessThan(quiet.runs() * 2 + 100);
      }
    },
  );

  it('loads no video again and starts no input anew: each is known by the moment it started, which stays', () => {
    const s = show();
    s.engine.dispatch(video('loop', true));
    s.engine.dispatch({ type: 'playMusic', music } as EngineCommand);
    s.elapse(3000);
    const { live, layers: before } = s.engine.current;
    s.setClock(HOUR);
    s.elapse(CLOCK_LOOK_MS);
    // What the engine knows of the place in the show it knows by this very object (its `seen`).
    expect(s.engine.current.live).toBe(live);
    const after = s.engine.current.layers;
    expect(after.background).toMatchObject({
      startedAt: before.background?.kind === 'media' && before.background.startedAt,
    });
    expect(after.audio?.startedAt).toBe(before.audio?.startedAt);
    const input = {
      kind: 'input',
      inputId: 'i',
      name: 'n',
      device: 'd',
      fit: 'fill',
      startedAt: START,
    } as const;
    expect(momentsMovedBy(HOUR)(input)).toBe(input);
  });

  it('is no change of the operator’s: a press made just before still counts, and Back and Oops keep what they had', () => {
    const s = show();
    s.engine.dispatch({ type: 'goLive', presentationId: 'still', slideIndex: 0 });
    const rev = s.engine.rev;
    s.engine.dispatch({ type: 'startTimer', timerId: 't1' });
    const { rev: seenRev } = s.engine;
    s.setClock(-HOUR);
    s.engine.lookAtClock();
    expect(s.engine.rev).toBe(seenRev + 1);
    expect(s.engine.acceptsPress(seenRev)).toBe(true);
    expect(rev).toBeLessThan(seenRev);
    s.engine.dispatch({ type: 'next' });
    s.engine.dispatch({ type: 'back' });
    expect(s.engine.current.live.slideIndex).toBe(0);
  });

  it('is told to every page with nothing up but a clock too, once, for it to be drawn again', () => {
    const s = show();
    s.engine.setTimers([timer('c', { kind: 'clock' })]);
    s.elapse(1000);
    const told = s.transport.messages.length;
    s.elapse(60_000);
    expect(s.transport.messages).toHaveLength(told);
    s.setClock(-HOUR);
    s.elapse(60_000);
    expect(s.transport.messages).toHaveLength(told + 1);
    expect(s.transport.last).toMatchObject({ kind: 'patch', rev: s.engine.rev, clockSet: -HOUR });
    // Said from then on with every message, in all; and in a whole copy asked for before anything looked at the clock.
    s.setClock(3 * HOUR);
    expect(s.engine.snapshot()).toMatchObject({ clockSet: 2 * HOUR, sentAt: s.now() });
    const { rev } = s.engine;
    s.engine.sayClock();
    expect(s.transport.last).toMatchObject({ kind: 'patch', ops: [], clockSet: 2 * HOUR });
    // Said alone, it is no change of the show: a press by the revision before it is not late.
    expect(s.transport.last && isClockWord(s.transport.last)).toBe(true);
    expect(s.engine.rev).toBe(rev);
    // Set, and not looked at since: every page has the moved moments first, and only then the time.
    s.setClock(HOUR);
    s.engine.sayClock();
    expect(s.transport.messages.slice(-2)).toMatchObject([
      { rev: rev + 1, clockSet: 3 * HOUR },
      { baseRev: rev + 1, rev: rev + 1, ops: [], clockSet: 3 * HOUR },
    ]);
  });

  it('said by itself all through a quiet sabha of four hours, it asks nothing of Drashti but to be sent', () => {
    const s = show();
    s.engine.dispatch({ type: 'goLive', presentationId: 'still', slideIndex: 0 });
    // Whatever Drashti writes, counts or redraws at a change of the show, the recovery file first, waits on this.
    const changes = vi.fn();
    s.engine.onChange(changes);
    const { current, rev } = s.engine;
    const told = s.transport.messages.length;
    const words = (4 * HOUR) / CLOCK_WORD_MS;
    for (let i = 0; i < words; i += 1) s.engine.sayClock();
    expect(changes).not.toHaveBeenCalled();
    expect(s.engine.current).toBe(current);
    expect(s.engine.rev).toBe(rev);
    const said = s.transport.messages.slice(told);
    expect(said).toHaveLength(1800);
    expect(said.every(isClockWord)).toBe(true);
    expect(JSON.stringify(said[0]).length, 'letters a word').toBeLessThan(120);
  });

  it('sends no event, and counts no play, for what was up already: only for what goes up after', () => {
    const s = show();
    const sent: string[] = [];
    const written: string[] = [];
    const history = new PlayHistory(
      {
        later: (_key, run) => {
          run();
        },
        media: {
          countPlay: (id, at) => written.push(`${id} ${at}`),
          keepResume: () => undefined,
          forgetResume: () => undefined,
        },
        now: () => s.engine.drawnNow(),
        date: () => s.now(),
      },
      s.engine.drawn,
    );
    let was = s.engine.drawn;
    s.engine.onChange(() => {
      const is = s.engine.drawn;
      for (const { kind } of engineEvents(was, is)) sent.push(kind);
      history.changed(is);
      was = is;
    });
    s.engine.dispatch({ type: 'goLive', presentationId: 'film', slideIndex: 0 });
    expect(sent).toEqual(['slide.changed']);
    expect(written).toEqual([`clip ${new Date(s.now()).toISOString()}`]);
    for (const by of [-HOUR, HOUR, YEARS, -YEARS]) {
      s.setClock(by);
      s.elapse(1000);
    }
    expect([sent.length, written.length], 'events and plays').toEqual([1, 1]);
    s.setClock(-DAY);
    s.elapse(1000);
    s.engine.dispatch({ type: 'goLive', presentationId: 'still', slideIndex: 0 });
    s.elapse(1000);
    s.engine.dispatch({ type: 'goLive', presentationId: 'film', slideIndex: 0 });
    expect(sent).toHaveLength(3);
    // The day it was played is the computer's, as it is set then.
    expect(written[1]).toBe(`clip ${new Date(s.now()).toISOString()}`);
  });

  it('small corrections by the network, and the computer asleep, are no such step', () => {
    let [wall, steady] = [START, 0];
    const steps = new ClockSteps(
      () => wall,
      () => steady,
    );
    // A clock corrected by up to half a second a minute, for a day.
    for (let i = 0; i < 1440; i++) {
      steady += 60_000;
      wall += 60_000 + (i % 3) * 250;
      expect(steps.take()).toBe(0);
    }
    // Asleep for an hour that the steady clock did not count, looked at before Drashti hears it woke.
    steps.sleeps();
    wall += HOUR;
    expect(steps.take()).toBe(0);
    expect(steps.wakes()).toBe(0);
    expect(steps.take()).toBe(0);
    // Asleep, and put back by the network meanwhile: said once, as it wakes, and to the show no step at all.
    steps.sleeps();
    wall -= DAY;
    expect(steps.take()).toBe(0);
    expect(steps.wakes()).toBe(-DAY);
    expect(steps.take()).toBe(0);
    // Then set right by the network.
    wall -= DAY;
    expect(steps.take()).toBe(-DAY);
    expect(steps.take()).toBe(0);
  });
});
