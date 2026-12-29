import { describe, expect, it } from 'vitest';
import { Scrub } from '../../../renderer/src/markers/scrub';
import type { EngineCommand } from '../../../shared/engine/commands';
import { type PlayingRef, playingOf } from '../../../shared/engine/playing';
import { playbackAtMs } from '../../../shared/video-and-sound/media';
import type { SlideCue } from '../../../shared/library/library';
import type { MusicRun } from '../../../shared/engine/state';
import { MemoryPlaylistSource } from './playlist-source';
import { OOPS_STEPS, ShowEngine } from './show-engine';
import { makeSource, RecordingTransport, textSlide } from './testing';

/*
 * alpha.31 (the lead's decision of 24 Dec 2026): what plays, for Oops. Music started, its Next and Previous, a Pause and
 * a Play are changes of the operator's own. Until then Oops passed over them and took back the change before: with music
 * started by mistake over a slide, the slide in the hall went back and the music played on. Such a step puts back that one
 * thing: the slides, what is live, Back and Clear all's Put it back stay as they are. A jump, the time bar, A-B repeat, a
 * frame and the loop switch are no steps; nor is a track that ends by itself and the next that begins. Placeholder names
 * and media ids only.
 */

const LENGTHS: Record<string, number> = {
  long: 600_000,
  clip: 10_000,
  tone: 60_000,
  a: 60_000,
  b: 30_000,
  c: 45_000,
};

const ownSound: SlideCue = {
  kind: 'audio',
  label: 'Placeholder cue',
  name: 'cue.mp3',
  missing: false,
  unplayable: null,
  mediaId: 'cue',
  volume: 0.8,
  loop: true,
};

const list = (id: string, ...tracks: string[]): Omit<MusicRun, 'index'> => ({
  playlistId: id,
  name: `Placeholder ${id}`,
  loop: false,
  shuffle: false,
  tracks: tracks.map((mediaId) => ({ id: `${id}-${mediaId}`, mediaId, title: `Placeholder ${mediaId}` })),
});
const play = (index = 0, music = list('music', 'a', 'b', 'c')): EngineCommand => ({
  type: 'playMusic',
  music,
  index,
});
const playItem = (itemId: string): EngineCommand => ({ type: 'playItem', playlistId: 'pl', itemId });
const slide = (slideIndex: number, presentationId = 'words'): EngineCommand => ({
  type: 'goLive',
  presentationId,
  slideIndex,
});
const pause = (playing: PlayingRef): EngineCommand => ({ type: 'pausePlaying', playing });
const resume = (playing: PlayingRef): EngineCommand => ({ type: 'resumePlaying', playing });
const VIDEO: PlayingRef = { layer: 'background' };
const SOUND: PlayingRef = { layer: 'audio' };
const BOX: PlayingRef = { layer: 'pip' };
const ON_SLIDE: PlayingRef = { layer: 'slide', mediaId: 'long' };

function setup() {
  const source = makeSource();
  source.set('words', [textSlide('w1', 'Placeholder one'), textSlide('w2', 'Placeholder two')]);
  const frame = { x: 0, y: 0, width: 1920, height: 1080 };
  source.set('film', [
    {
      ...textSlide('f1', 'Placeholder film'),
      elements: [{ id: 'v', kind: 'video', frame, mediaId: 'long' } as never],
    },
  ]);
  source.set(
    'cued',
    [textSlide('c1', 'Placeholder silent'), textSlide('c2', 'Placeholder sounding')],
    [[], [ownSound]],
  );
  source.set('timed', [textSlide('t1', 'Timed one'), textSlide('t2', 'Timed two')], [], {
    autoAdvance: [4000, null],
    loop: false,
  });
  const playlists = new MemoryPlaylistSource();
  playlists.set('pl', [
    { id: 'i-words', kind: 'presentation', presentationId: 'words', arrangementId: undefined },
    { id: 'i-long', kind: 'media', mediaId: 'long', media: 'video', label: 'Placeholder long' },
    { id: 'i-clip', kind: 'media', mediaId: 'clip', media: 'video', label: 'Placeholder clip' },
    { id: 'i-tone', kind: 'media', mediaId: 'tone', media: 'audio', label: 'Placeholder tone' },
  ]);
  let clock = 1_000_000;
  const jobs: { at: number; run: () => void; cancelled: boolean }[] = [];
  const engine = new ShowEngine(source, new RecordingTransport(), () => clock, playlists, {
    mediaLength: (id) => LENGTHS[id] ?? null,
    mediaKind: (id) => (['long', 'clip'].includes(id) ? 'video' : 'audio'),
    schedule: (delay, run) => {
      const job = { at: clock + delay, run, cancelled: false };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
  });
  const elapse = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      const next = jobs.filter((j) => !j.cancelled && j.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!next) break;
      jobs.splice(jobs.indexOf(next), 1);
      clock = Math.max(clock, next.at);
      next.run();
    }
    clock = end;
  };
  /** The computer was busy: time has gone by, and what waited for it has not come yet. */
  const busy = (ms: number) => {
    clock += ms;
  };
  /** Pressed, and done: what a press that did nothing would hide is no test. */
  const press = (...commands: EngineCommand[]) => {
    for (const command of commands)
      expect(engine.dispatch(command), command.type).toMatchObject({ ok: true, changed: true });
  };
  const oops = () => {
    press({ type: 'oops' });
  };
  const lit = () => engine.current.canOops ?? false;
  const words = () => {
    const el = engine.current.layers.slide?.slide.elements[0];
    return el?.kind === 'text' ? el.text : null;
  };
  /** What plays there: its file, how far into it (ms), and whether it waits. */
  const at = (ref: PlayingRef) => {
    const p = playingOf(engine.current, ref);
    return (
      p &&
      `${p.mediaId} ${String(playbackAtMs(p.clock, p.durationMs ?? 0, clock))}${p.paused ? ' paused' : ''}`
    );
  };
  return { engine, elapse, busy, press, oops, lit, words, at };
}

describe('Oops of music started by mistake', () => {
  it('takes the music off and leaves the slide; the one after it takes back the slide', () => {
    const { engine, elapse, press, oops, words, at, lit } = setup();
    press(slide(0), slide(1), play());
    elapse(5_000);
    const { live } = engine.current;
    oops();
    expect(at(SOUND)).toBeNull();
    expect(words()).toBe('Placeholder two');
    expect(engine.current.live).toBe(live);
    oops();
    expect(words()).toBe('Placeholder one');
    oops();
    expect(lit()).toBe(false);
  });

  it('is offered with nothing but the music playing, and no more once that is off', () => {
    const { engine, press, oops, at, lit } = setup();
    expect(lit()).toBe(false);
    press(play());
    expect(lit()).toBe(true);
    oops();
    expect(at(SOUND)).toBeNull();
    expect(lit()).toBe(false);
    expect(engine.dispatch({ type: 'oops' })).toMatchObject({ ok: false, error: 'nothing-to-put-back' });
  });

  it('brings back the sound or the music it took off, where it would be by now', () => {
    for (const first of [playItem('i-tone'), play(0, list('other', 'tone'))]) {
      const { elapse, press, oops, at } = setup();
      press(first);
      elapse(10_000);
      press(play());
      elapse(20_000);
      oops();
      expect(at(SOUND)).toBe('tone 30000');
      elapse(1_000);
      expect(at(SOUND)).toBe('tone 31000');
    }
  });

  it('and from where it was taken off when it would be over by now, as a video taken off by mistake', () => {
    // A row's sound stands at its end, as it does; the music is over.
    for (const [first, ended] of [
      [playItem('i-tone'), 'tone 60000'],
      [play(0, list('other', 'tone')), null],
    ] as const) {
      const { elapse, press, oops, at } = setup();
      press(first);
      elapse(50_000);
      press(play(2));
      elapse(20_000);
      oops();
      expect(at(SOUND)).toBe('tone 50000');
      elapse(9_000);
      expect(at(SOUND)).toBe('tone 59000');
      elapse(1_000);
      expect(at(SOUND), 'it ends as it would have').toBe(ended);
    }
  });

  it('leaves a paused one paused where it was', () => {
    const { elapse, press, oops, at } = setup();
    press(playItem('i-tone'));
    elapse(10_000);
    press(pause(SOUND), play());
    elapse(30_000);
    press(play(1));
    oops();
    oops();
    expect(at(SOUND)).toBe('tone 10000 paused');
  });

  it('never uncovers the hall: Black-out put on since stays on', () => {
    const { engine, press, oops, at } = setup();
    press(slide(0), play(), { type: 'setBlackout', on: true });
    oops();
    expect(at(SOUND)).toBeNull();
    expect(engine.current.blackout).toBe(true);
  });

  it('leaves a slide’s own sound that came on over it playing', () => {
    const { engine, press, oops, elapse } = setup();
    press(slide(0, 'cued'), play(), { type: 'next' });
    expect(engine.current.layers.audio?.over?.mediaId).toBe('cue');
    press({ type: 'musicNext' });
    elapse(1_000);
    oops();
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'a', over: { mediaId: 'cue' } });
  });
});

describe('Oops of the music’s Next and Previous', () => {
  it('brings the track back where it would be by now, one press at a time', () => {
    const { elapse, press, oops, at } = setup();
    press(play());
    elapse(10_000);
    press({ type: 'musicNext' });
    elapse(5_000);
    press({ type: 'musicNext' });
    elapse(5_000);
    expect(at(SOUND)).toBe('c 5000');
    oops();
    expect(at(SOUND)).toBe('b 10000');
    oops();
    expect(at(SOUND)).toBe('a 20000');
    press({ type: 'musicNext' }, { type: 'musicPrevious' });
    oops();
    expect(at(SOUND)).toBe('b 0');
  });

  it('brings back the last track, which Next had ended the music with', () => {
    const { elapse, press, oops, at, lit } = setup();
    press(play(2));
    elapse(10_000);
    press({ type: 'musicNext' });
    expect(at(SOUND)).toBeNull();
    expect(lit()).toBe(true);
    elapse(5_000);
    oops();
    expect(at(SOUND)).toBe('c 15000');
  });

  it('Next on the last track: taken back while its mistake is heard, never hours later in a silent hall', () => {
    for (const [ms, back] of [
      [50_000, 'c 5000'],
      [2 * 3_600_000, null],
    ] as const) {
      const { press, elapse, at, lit, words, oops } = setup();
      press(play(2));
      elapse(5_000);
      press({ type: 'musicNext' });
      expect(lit()).toBe(true);
      elapse(ms);
      expect(lit(), 'the light goes out by itself').toBe(back !== null);
      press(slide(0));
      oops();
      expect(words()).toBeNull();
      expect(at(SOUND)).toBeNull();
      expect(lit()).toBe(back !== null);
      if (back) oops();
      expect(at(SOUND)).toBe(back);
    }
  });

  it('Next on a paused last track: it waits again where it waited, however late', () => {
    const { press, elapse, at, oops } = setup();
    press(play(2), pause(SOUND), { type: 'musicNext' });
    elapse(2 * 3_600_000);
    oops();
    expect(at(SOUND)).toBe('c 0 paused');
  });

  it('brings back the track that was left, never the one that has ended by itself since', () => {
    const { elapse, press, oops, at } = setup();
    press(slide(0), slide(1), play());
    elapse(10_000);
    press({ type: 'musicNext' });
    // The second plays to its end, and the third begins.
    elapse(35_000);
    expect(at(SOUND)).toBe('c 5000');
    oops();
    expect(at(SOUND)).toBe('a 45000');
  });
});

describe('Oops of a Pause and of a Play', () => {
  const things: [string, EngineCommand[], PlayingRef, string][] = [
    ['the video', [slide(0), playItem('i-long')], VIDEO, 'long'],
    ['a sound', [slide(0), playItem('i-tone')], SOUND, 'tone'],
    ['the music', [slide(0), play()], SOUND, 'a'],
    ['a slide’s video', [slide(0), slide(0, 'film')], ON_SLIDE, 'long'],
    [
      'the box’s video',
      [slide(0), { type: 'showPip', source: { kind: 'media', mediaId: 'long' } }],
      BOX,
      'long',
    ],
  ];

  it.each(things)('%s paused by mistake runs on from where it was paused, still up', (_, up, ref, file) => {
    const { engine, elapse, press, oops, at } = setup();
    press(...up);
    elapse(10_000);
    press(pause(ref));
    elapse(100_000);
    const { live } = engine.current;
    oops();
    expect(at(ref)).toBe(`${file} 10000`);
    elapse(3_000);
    expect(at(ref)).toBe(`${file} 13000`);
    expect(engine.current.live).toBe(live);
    // The one before it: what put it up.
    oops();
    expect(at(ref)).toBeNull();
  });

  it.each(things)('%s played by mistake waits again where it waited', (_, up, ref, file) => {
    const { elapse, press, oops, at } = setup();
    press(...up);
    elapse(10_000);
    press(pause(ref));
    elapse(5_000);
    press(resume(ref));
    elapse(7_000);
    expect(at(ref)).toBe(`${file} 17000`);
    oops();
    expect(at(ref)).toBe(`${file} 10000 paused`);
    oops();
    expect(at(ref)).toBe(`${file} 10000`);
  });

  it('a video that had ended and was played again by mistake stands at its end again', () => {
    const { elapse, press, oops, at } = setup();
    press({
      type: 'setBackground',
      background: { kind: 'media', mediaId: 'clip', media: 'video', fit: 'fit', loop: false },
    });
    elapse(20_000);
    expect(at(VIDEO)).toBe('clip 10000');
    press(resume(VIDEO));
    elapse(3_000);
    expect(at(VIDEO)).toBe('clip 3000');
    oops();
    expect(at(VIDEO)).toBe('clip 10000');
    elapse(1_000);
    expect(at(VIDEO)).toBe('clip 10000');
  });

  it('paused where it had ended: Oops never starts it again, and takes back the change before', () => {
    const { elapse, press, oops, words, at } = setup();
    press(slide(0), {
      type: 'setBackground',
      background: { kind: 'media', mediaId: 'clip', media: 'video', fit: 'fit', loop: false },
    });
    press(slide(1));
    elapse(20_000);
    press(pause(VIDEO));
    oops();
    expect(words()).toBe('Placeholder one');
    expect(at(VIDEO)).toBe('clip 10000 paused');
  });

  it('a Play that had taken Black-out off: the hall is black again', () => {
    const { engine, press, oops, at } = setup();
    press(slide(0), { type: 'showPip', source: { kind: 'media', mediaId: 'long' } }, pause(BOX));
    press({ type: 'setBlackout', on: true }, resume(BOX));
    expect(engine.current.blackout).toBe(false);
    oops();
    expect(engine.current.blackout).toBe(true);
    expect(at(BOX)).toBe('long 0 paused');
  });

  it('a slide that moved on by itself since stays where it is', () => {
    const { elapse, press, oops, words, at } = setup();
    press(playItem('i-tone'), slide(0, 'timed'), pause(SOUND));
    elapse(5_000);
    expect(words()).toBe('Timed two');
    oops();
    expect(words()).toBe('Timed two');
    expect(at(SOUND)).toBe('tone 0');
  });
});

describe('what is no step for Oops', () => {
  it('a track that ends by itself: what was pressed on it is passed over, and it never starts again', () => {
    const { elapse, press, oops, words, at } = setup();
    press(slide(0), play(), slide(1));
    elapse(10_000);
    press(pause(SOUND));
    elapse(1_000);
    press(resume(SOUND));
    elapse(55_000);
    expect(at(SOUND)).toBe('b 5000');
    oops();
    expect(words(), 'the last change that still stands').toBe('Placeholder one');
    expect(at(SOUND), 'the music goes on').toBe('b 5000');
    oops();
    expect(at(SOUND), 'the music was started before').toBeNull();
    expect(words()).toBe('Placeholder one');
  });

  it('music that has played to its end: Oops is not offered for it, and never starts it again', () => {
    const { engine, elapse, press, lit, at } = setup();
    press(play());
    elapse(10_000);
    press(pause(SOUND), resume(SOUND), { type: 'musicNext' });
    elapse(500_000);
    expect(at(SOUND)).toBeNull();
    expect(lit()).toBe(false);
    expect(engine.dispatch({ type: 'oops' })).toMatchObject({ ok: false, error: 'nothing-to-put-back' });
    expect(at(SOUND)).toBeNull();
  });

  it('music over for a long time: a step that left no music never starts it in a silent hall', () => {
    const { engine, press, elapse, at, lit } = setup();
    press(play(2), { type: 'musicNext' });
    expect(at(SOUND)).toBeNull();
    press(play(0, list('other', 'b')));
    elapse(2 * 3_600_000);
    expect(at(SOUND), 'it ended by itself').toBeNull();
    expect(lit()).toBe(false);
    // F9 pressed for Black-out put on by mistake, as the reader did.
    press({ type: 'setBlackout', on: true });
    expect(engine.dispatch({ type: 'oops' })).toMatchObject({ ok: false, error: 'nothing-to-put-back' });
    expect(at(SOUND)).toBeNull();
  });

  it('the loop switched on since stays on as a track comes back', () => {
    const { engine, press, oops, at } = setup();
    press(play(), { type: 'musicNext' }, { type: 'setMusicLoop', loop: true });
    oops();
    expect(at(SOUND)).toBe('a 0');
    expect(engine.current.layers.audio?.music?.loop).toBe(true);
  });

  it('a jump, the time bar, A-B repeat, a frame and the loop switch', () => {
    const { elapse, press, oops, words, at } = setup();
    press(slide(0), playItem('i-long'), play(), slide(1));
    elapse(20_000);
    press(
      { type: 'skip', layer: 'background', jump: 'forward' },
      { type: 'moveTo', playing: VIDEO, toMs: 100_000 },
      { type: 'repeatAb', playing: VIDEO, fromMs: 90_000, toMs: 95_000 },
      { type: 'stopAb', playing: VIDEO },
      { type: 'setMusicLoop', loop: true },
      { type: 'moveTo', playing: SOUND, toMs: 30_000 },
    );
    oops();
    expect(words(), 'the slide put up last').toBeNull();
    expect(at(VIDEO)).toBe('long 90000');
    expect(at(SOUND)).toBe('a 30000');
  });
});

/** A hand on the time bar, with the window's own Scrub: what plays waits while it is dragged. */
async function drag({ engine, elapse }: ReturnType<typeof setup>, ref: PlayingRef, end: number | 'esc') {
  let clock = 0;
  const scrub = new Scrub({
    send: (command) => Promise.resolve(engine.dispatch(command)),
    now: () => clock,
    later: () => () => undefined,
  });
  const answered = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  for (const toMs of [20_000, 50_000, 80_000]) {
    scrub.hold(() => ({ ref, paused: false, endMs: null, at: () => 10_600 }), toMs);
    clock += 200;
    elapse(200);
    await answered();
  }
  if (end === 'esc') scrub.cancel();
  else scrub.letGo(ref, end);
  await answered();
}

describe('a drag along the time bar, by the window’s own hand on it', () => {
  it('is no step, let go or given up by Esc: Oops takes back the change before it, and the video never stops', async () => {
    for (const end of [100_000, 'esc'] as const) {
      const x = setup();
      x.press(playItem('i-long'));
      x.elapse(10_000);
      x.press(slide(0), slide(1));
      await drag(x, VIDEO, end);
      expect(x.at(VIDEO)).toBe(end === 'esc' ? 'long 10600' : 'long 100000');
      x.elapse(3_000);
      x.oops();
      expect(x.words()).toBe('Placeholder one');
      expect(x.at(VIDEO)).toBe(end === 'esc' ? 'long 13600' : 'long 103000');
    }
  });

  it('never pushes one of the steps out, however often: the music started before it still goes', async () => {
    const x = setup();
    x.press(playItem('i-long'), play());
    for (let i = 0; i <= OOPS_STEPS; i++) await drag(x, VIDEO, 100_000);
    x.oops();
    expect(x.at(SOUND)).toBeNull();
    expect(x.at(VIDEO)).toBe('long 100000');
  });

  it('a Pause and a Play by hand with a move between stay two steps', () => {
    const { press, oops, at } = setup();
    press(playItem('i-long'), pause(VIDEO), { type: 'moveTo', playing: VIDEO, toMs: 90_000 }, resume(VIDEO));
    oops();
    expect(at(VIDEO)).toBe('long 90000 paused');
    oops();
    expect(at(VIDEO)).toBe('long 90000');
    oops();
    expect(at(VIDEO)).toBeNull();
  });
});

describe('Back and Put it back, as they were before', () => {
  it('Back still undoes the last Next after music was started and taken back', () => {
    const { press, oops, words, at } = setup();
    press(slide(0), { type: 'next' }, play());
    oops();
    press({ type: 'back' });
    expect(words()).toBe('Placeholder one');
    expect(at(SOUND)).toBeNull();
  });

  it('Back twice still undoes each Next, the music they bring back at a later track by now', () => {
    const { elapse, press, at } = setup();
    press(play(), playItem('i-long'), { type: 'next' }, { type: 'next' });
    expect([at(VIDEO), at(SOUND)]).toEqual(['clip 0', 'tone 0']);
    elapse(70_000);
    press({ type: 'back' });
    expect(at(SOUND)).toBe('b 10000');
    press({ type: 'back' });
    // Not from its start again, as going to its row would.
    expect(at(VIDEO)).toBe('long 70000');
  });

  it('Put it back is still offered after music was started and taken back', () => {
    const { engine, press, oops, words } = setup();
    press(slide(0), { type: 'clearAll' }, play());
    expect(engine.current.canPutBack).toBe(true);
    oops();
    expect(engine.current.canPutBack).toBe(true);
    press({ type: 'putBack' });
    expect(words()).toBe('Placeholder one');
  });
});

describe('a track that ends by itself is nobody’s change', () => {
  it('put back by Oops after a Next on the last track, its end leaves Put it back and Back as they are', () => {
    for (const before of [{ type: 'clearAll' }, { type: 'next' }] as const) {
      const { engine, elapse, press, oops, words, at } = setup();
      press(slide(0), before, play(0, list('other', 'a')), { type: 'musicNext' });
      oops();
      elapse(60_000);
      expect(at(SOUND), 'over').toBeNull();
      expect(engine.current.canPutBack).toBe(before.type === 'clearAll');
      press({ type: before.type === 'clearAll' ? 'putBack' : 'back' });
      expect(words()).toBe('Placeholder one');
    }
  });

  it('nor is it part of a press or an edit that comes in the same moment, on a busy computer', () => {
    for (const change of ['press', 'edit'] as const) {
      const { engine, busy, press, lit, at } = setup();
      press(slide(0), { type: 'clearAll' }, play());
      busy(61_000);
      if (change === 'press') press({ type: 'setBlackout', on: true });
      else engine.refreshLive('words');
      expect(at(SOUND)).toBe('b 1000');
      expect(engine.current.canPutBack, change).toBe(true);
      press({ type: 'oops' });
      expect(at(SOUND), 'the music taken off, and nothing older').toBeNull();
      expect(lit()).toBe(true);
    }
  });
});

describe('the last changes Oops keeps', () => {
  it('a Next that ended the music, then Quit: nothing of it is asked of the library once that is closed (a33)', () => {
    let clock = 1_000;
    let closed = false;
    const waits: (() => void)[] = [];
    const slides = makeSource();
    const library = {
      order: (id: string, arrangementId?: string | null) => {
        if (closed) throw new Error('The database connection is not open');
        return slides.order(id, arrangementId);
      },
    };
    const engine = new ShowEngine(library, new RecordingTransport(), () => clock, undefined, {
      mediaLength: (id) => LENGTHS[id] ?? null,
      schedule: (_ms, run) => {
        waits.push(run);
        return () => waits.splice(waits.indexOf(run), 1);
      },
    });
    engine.dispatch(play(2));
    engine.dispatch(slide(0, 'p1'));
    engine.dispatch({ type: 'musicNext' });
    engine.dispose();
    closed = true;
    clock += 120_000;
    for (const run of [...waits]) expect(run).not.toThrow();
  });

  it('the last thing done comes first: a wrong slide after six times Pause and Play goes with one press', () => {
    for (const what of [VIDEO, SOUND]) {
      const { press, oops, words, at, elapse } = setup();
      press(playItem('i-long'), play(0), slide(0));
      for (let i = 0; i < 6; i++) press(pause(what), resume(what));
      press(slide(1));
      elapse(2_000);
      const playing = [at(VIDEO), at(SOUND)];
      oops();
      expect(words()).toBe('Placeholder one');
      expect([at(VIDEO), at(SOUND)]).toEqual(playing);
      expect(playing.join()).not.toContain('paused');
    }
  });

  it('a wrong slide first, then a Pause and a Play: three presses, the slide with the third', () => {
    const { press, oops, words } = setup();
    press(playItem('i-long'), slide(0), slide(1), pause(VIDEO), resume(VIDEO));
    const seen = [1, 2, 3].map(() => {
      oops();
      return words();
    });
    expect(seen).toEqual(['Placeholder two', 'Placeholder two', 'Placeholder one']);
  });

  it('a slide change is never pushed out by Pause and Play, however often: each is its own step', () => {
    const { press, oops, words, at, lit } = setup();
    press(playItem('i-long'), slide(0), slide(1));
    for (let i = 0; i < OOPS_STEPS; i++) press(pause(VIDEO), resume(VIDEO));
    for (let i = 0; i < OOPS_STEPS; i++) oops();
    expect(words()).toBe('Placeholder two');
    expect(at(VIDEO)).toBe('long 0');
    oops();
    expect(words()).toBe('Placeholder one');
    oops();
    oops();
    expect(at(VIDEO)).toBeNull();
    expect(lit()).toBe(false);
  });
});

/** How many evenings: OOPS_EVENINGS=3000 for a long run. */
const EVENINGS = Number(process.env['OOPS_EVENINGS'] ?? '100');

/** A seeded chance, the same evening from the same number. */
const chance = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};

describe('a slip taken back at once', () => {
  it('leaves nothing of itself: the rest of the evening goes as in one without it, Back, Put it back and Oops too', () => {
    const slips: EngineCommand[] = [
      play(),
      play(1, list('other', 'tone', 'b')),
      { type: 'musicNext' },
      { type: 'musicPrevious' },
      { type: 'pauseMusic' },
      { type: 'resumeMusic' },
      ...[VIDEO, SOUND, BOX, ON_SLIDE].flatMap((ref) => [pause(ref), resume(ref)]),
    ];
    const changes: EngineCommand[] = [
      ...slips,
      slide(0),
      slide(1),
      slide(0, 'film'),
      slide(0, 'cued'),
      slide(0, 'timed'),
      playItem('i-long'),
      playItem('i-clip'),
      playItem('i-tone'),
      { type: 'showPip', source: { kind: 'media', mediaId: 'long' } },
      { type: 'hidePip' },
      { type: 'next' },
      { type: 'next' },
      { type: 'back' },
      { type: 'back' },
      { type: 'clearAll' },
      { type: 'putBack' },
      { type: 'oops' },
      { type: 'oops' },
      { type: 'clearLayer', layer: 'audio' },
      { type: 'clearLayer', layer: 'background' },
      { type: 'skip', layer: 'audio', jump: 'forward' },
      { type: 'moveTo', playing: VIDEO, toMs: 30_000 },
      { type: 'setBlackout', on: true },
      { type: 'setBlackout', on: false },
    ];
    const kinds = new Map<string, number>();
    for (let seed = 31_000; seed < 31_000 + EVENINGS; seed++) {
      const next = chance(seed);
      const pick = <T>(all: readonly T[]) => all[Math.floor(next() * all.length)] as T;
      const [plain, slipped] = [setup(), setup()];
      const said = ({ engine, at, words }: ReturnType<typeof setup>) => {
        const { live, layers, canPutBack, canOops, blackout, next: upNext } = engine.current;
        return JSON.stringify([
          live,
          words(),
          layers.slide?.shownAt,
          [VIDEO, SOUND, BOX, ON_SLIDE].map(at),
          layers.audio?.music?.index,
          layers.audio?.over?.mediaId,
          [canPutBack, canOops ?? false, blackout],
          upNext?.kind,
        ]);
      };
      const done: string[] = [];
      for (let n = 0; n < 60; n++) {
        const command = pick(changes);
        const wait = pick([0, 200, 3_000, 20_000, 70_000]);
        for (const { engine, elapse } of [plain, slipped]) {
          engine.dispatch(command);
          elapse(wait);
        }
        done.push(`${JSON.stringify(command)} +${String(wait)}`);
        const slip = pick(slips);
        // Paused at its end it is as it was, and played on from there it has ended: no slip that Oops takes back.
        const on = 'playing' in slip ? slip.playing : /^(pause|resume)/u.test(slip.type) ? SOUND : null;
        const [file, ms = ''] = (on && slipped.at(on))?.split(' ') ?? [];
        if (file && LENGTHS[file] === Number(ms)) continue;
        const result = slipped.engine.dispatch(slip);
        if (result.ok && result.changed) {
          kinds.set(slip.type, (kinds.get(slip.type) ?? 0) + 1);
          done.push(`slip ${JSON.stringify(slip)}`);
          slipped.engine.dispatch({ type: 'oops' });
        }
        expect(said(slipped), `seed ${String(seed)}\n${done.join('\n')}`).toBe(said(plain));
      }
    }
    // Every kind of slip was made, and often.
    for (const { type } of slips) expect(kinds.get(type), type).toBeGreaterThanOrEqual(EVENINGS / 25);
  });
});
