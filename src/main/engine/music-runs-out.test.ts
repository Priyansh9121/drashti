import { beforeEach, describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import type { SlideCue } from '../../shared/library';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * What time does by itself never costs a press (alpha.31, the second reader's find; alpha.30 had it too). An audio
 * playlist ran out while a slide's own sound, over by then, was up with it: Drashti asked that sound for its next track,
 * and from then on Next, Black-out and Oops did nothing until Clear all.
 */

const own = (mediaId: string): SlideCue => ({
  kind: 'audio',
  label: mediaId,
  name: `${mediaId}.mp3`,
  missing: false,
  unplayable: null,
  mediaId,
  volume: 1,
  loop: false,
});
const LENGTHS: Record<string, number> = { a: 60_000, b: 30_000, bell: 4000 };

let engine: ShowEngine;
let clock: number;
let jobs: { at: number; run: () => void }[];
/** The library fails while this is so. */
let broken: boolean;
/** What the log was told. */
let logged: string[];

const start = (log = true) => {
  const source = new MemorySlideSource();
  source.set(
    'p',
    ['A', 'B', 'C'].map((n) => textSlide(n, n)),
    [[], [own('bell')], []],
  );
  clock = 1_000_000;
  jobs = [];
  broken = false;
  logged = [];
  engine = new ShowEngine(source, new RecordingTransport(), () => clock, undefined, {
    mediaLength: (id) => {
      if (broken) throw new Error('database disk image is malformed');
      return LENGTHS[id] ?? null;
    },
    schedule: (delay, run) => {
      const job = { at: clock + delay, run };
      jobs.push(job);
      return () => {
        jobs = jobs.filter((j) => j !== job);
      };
    },
    ...(log ? { onFault: (step: string, error: unknown) => logged.push(`${step}: ${String(error)}`) } : {}),
  });
  press(
    { type: 'playMusic', music: { playlistId: 'm', name: 'Music', tracks: [{ mediaId: 'a', title: 'a' }, { mediaId: 'b', title: 'b' }], loop: false, shuffle: false }, index: 0 }, // prettier-ignore
    { type: 'goLive', presentationId: 'p', slideIndex: 0 },
  );
};
const press = (...commands: (EngineCommand | EngineCommand['type'])[]) => {
  for (const c of commands) {
    clock += 100;
    expect(
      engine.dispatch(typeof c === 'string' ? ({ type: c } as EngineCommand) : c),
      JSON.stringify(c),
    ).toMatchObject({ ok: true, changed: true });
  }
};
/** Time goes by, and what is waited for comes; how often in all. */
const elapse = (ms: number) => {
  const end = clock + ms;
  let ran = 0;
  for (
    let due;
    (due = jobs.filter((j) => j.at <= end).sort((x, y) => x.at - y.at)[0]) && ran < 50;
    ran += 1
  ) {
    const job = due;
    jobs = jobs.filter((j) => j !== job);
    clock = Math.max(clock, job.at);
    job.run();
  }
  clock = end;
  return ran;
};
const up = () => engine.current.layers.slide?.slide.id ?? null;
const heard = () => {
  const { audio } = engine.current.layers;
  return audio && [audio.mediaId, audio.music?.index ?? null, audio.over?.mediaId ?? null];
};

beforeEach(() => {
  start();
});

const presses: Record<string, () => void> = {
  Next: () => {
    press('next');
    expect(up()).toBe('C');
  },
  Back: () => {
    press('back');
    expect(up()).toBe('A');
  },
  'Black-out': () => {
    press('toggleBlackout');
    expect(engine.current.blackout).toBe(true);
  },
  Oops: () => {
    press('oops');
    expect(up()).toBe('A');
  },
  'Clear all': () => {
    press('clearAll');
    expect([up(), heard()]).toEqual([null, null]);
  },
};

describe('an audio playlist runs out over a slide’s own sound that has ended', () => {
  for (const [name, does] of Object.entries(presses))
    it(`the slide’s sound is left alone, and ${name} does what it always does`, () => {
      press('next');
      expect(heard()).toEqual(['a', 0, 'bell']);
      elapse(70_000);
      expect(heard()).toEqual(['b', 1, 'bell']);
      elapse(30_000);
      expect(heard()).toEqual(['bell', null, null]);
      does();
      expect(logged).toEqual([]);
    });
});

describe('a fault in what time has done since the last change', () => {
  for (const [name, does] of Object.entries(presses))
    it(`${name} acts all the same, on the show as it stands; the log has it once`, () => {
      press('next');
      broken = true;
      // The first track over, its next one cannot be read: it is asked again with each change, never round and round.
      expect(elapse(61_000)).toBeLessThan(5);
      expect(heard()).toEqual(['a', 0, 'bell']);
      does();
      press({ type: 'setWallpaper', on: true });
      expect(elapse(1000)).toBeLessThan(5);
      expect(logged).toEqual(['the music’s next track: Error: database disk image is malformed']);
      // The library back: the music goes on where it would be by now.
      if (name === 'Clear all') return;
      broken = false;
      press('toggleWallpaper');
      expect(engine.current.layers.audio?.mediaId).toBe('b');
    });

  it('one that hears of a change throws each time: the next one hears, the slide counts and moves on, the log has it once', () => {
    const source = new MemorySlideSource();
    source.set('p', [textSlide('A', 'A'), textSlide('B', 'B')], [], {
      autoAdvance: [null, 5000],
      loop: true,
    });
    engine = new ShowEngine(source, new RecordingTransport(), () => clock, undefined, {
      schedule: (delay, run) => {
        jobs.push({ at: clock + delay, run });
        return () => undefined;
      },
      onFault: (step) => logged.push(step),
    });
    jobs = [];
    const hears: (string | undefined)[] = [];
    engine.onChange(() => {
      throw new Error('no');
    });
    engine.onChange((state) => hears.push(state.layers.slide?.slide.id));
    press({ type: 'goLive', presentationId: 'p', slideIndex: 0 }, 'next');
    expect(hears).toEqual(['A', 'B']);
    elapse(6000);
    expect([up(), logged]).toEqual(['A', ['what follows a change of the show']]);
  });

  it('the library cannot be read as the slide’s own time is asked for: Black-out goes on, and its count goes on', () => {
    const source = new MemorySlideSource();
    source.set('p', [textSlide('A', 'A'), textSlide('B', 'B')], [], { autoAdvance: [5000, null] });
    engine = new ShowEngine(source, new RecordingTransport(), () => clock, undefined, {
      schedule: () => () => undefined,
      onFault: (step) => logged.push(step),
    });
    press({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    const { autoAdvance } = engine.current;
    source.order = () => {
      throw new Error('no');
    };
    press('toggleBlackout');
    expect(engine.current).toMatchObject({ blackout: true, autoAdvance });
    expect(logged).toEqual(['how long the slide stays']);
  });

  it('the computer’s clock set: Next goes up all the same', () => {
    const said: string[] = [];
    let set = 0;
    const source = new MemorySlideSource();
    source.set('p', [textSlide('A', 'A'), textSlide('B', 'B')]);
    const transport = new RecordingTransport();
    engine = new ShowEngine(source, transport, () => clock, undefined, {
      clockStep: () => {
        const by = set;
        set = 0;
        return by;
      },
      onFault: (step) => said.push(step),
    });
    press({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    const { broadcast } = transport;
    transport.broadcast = () => {
      transport.broadcast = broadcast;
      throw new Error('no');
    };
    set = 3_600_000;
    press('next');
    expect([up(), said]).toEqual(['B', ['the computer’s clock set']]);
  });

  it('with no log to tell (every other test) it is thrown, so no fault is hidden from them', () => {
    start(false);
    broken = true;
    clock += 61_000;
    expect(() => engine.dispatch({ type: 'next' })).toThrow('malformed');
  });
});
