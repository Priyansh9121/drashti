import { describe, expect, it } from 'vitest';
import {
  AMBIENT_CHECK_MS,
  createOperatorRuntime,
  type OperatorFacts,
  type OperatorPort,
  type OperatorRequest,
} from './operator-runtime';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected an owned effect or deadline');
  return value;
}

function harness() {
  const facts: OperatorFacts = {
    mode: 'lively',
    reduced: false,
    opened: true,
    chip: true,
    visible: true,
    sinceShow: 900,
    finePointer: true,
    recentInput: 'none',
  };
  const effects: { mode: string; cancelled: number; finished: number; visible: boolean; done: () => void }[] =
    [];
  const timers = new Map<number, { callback: () => void; ms: number }>();
  const frames = new Map<number, () => void>();
  let id = 0;
  const port: OperatorPort = {
    facts: () => facts,
    create: (_request, mode, done) => {
      const effect = { mode, cancelled: 0, finished: 0, visible: true, done };
      effects.push(effect);
      return {
        cancel: () => {
          effect.cancelled++;
        },
        finish: () => {
          effect.finished++;
        },
        visible: () => effect.visible,
      };
    },
    timer: (callback, ms) => {
      timers.set(++id, { callback, ms });
      return id;
    },
    clearTimer: (key) => {
      timers.delete(key);
    },
    frame: (callback) => {
      frames.set(++id, callback);
      return id;
    },
    cancelFrame: (key) => {
      frames.delete(key);
    },
  };
  const runtime = createOperatorRuntime(port);
  const request = (extra: Partial<OperatorRequest> = {}): OperatorRequest => ({
    key: {},
    item: 'M1-01',
    durationMs: 180,
    cause: 'pointer',
    safe: () => true,
    ...extra,
  });
  return { facts, effects, timers, frames, runtime, request, port };
}

describe('the approved operator layer owns paint without delaying existing state', () => {
  it('starts one eligible effect and releases its frame, timer and paint at completion', () => {
    const h = harness();
    expect(h.runtime.play(h.request())).toBe(true);
    expect(h.effects).toHaveLength(1);
    expect(h.frames.size).toBe(1);
    expect([...h.timers.values()].map((t) => t.ms)).toEqual([180]);
    required(h.effects[0]).done();
    expect(required(h.effects[0]).cancelled).toBe(1);
    expect(h.frames.size).toBe(0);
    expect(h.timers.size).toBe(0);
  });

  it.each([
    { mode: 'off' as const },
    { reduced: true },
    { opened: false },
    { visible: false },
    { sinceShow: 800 },
  ])('creates no effects, timer or frame while gated by %j', (patch) => {
    const h = harness();
    Object.assign(h.facts, patch);
    expect(h.runtime.play(h.request())).toBe(false);
    expect(h.runtime.observation()).toMatchObject({ factoryStarts: 0, timerStarts: 0, frameStarts: 0 });
    expect(h.effects).toEqual([]);
    expect(h.frames.size + h.timers.size).toBe(0);
  });

  it('asks an effect whether it is visible only straight after its request was found safe (sc-panim)', () => {
    const h = harness();
    const asked: string[] = [];
    const create = h.port.create;
    h.port.create = (request, mode, done) => {
      const effect = create(request, mode, done);
      return {
        ...effect,
        visible: () => {
          asked.push('visible');
          return effect.visible();
        },
      };
    };
    const runtime = createOperatorRuntime(h.port);
    const safe = () => {
      asked.push('safe');
      return true;
    };
    expect(runtime.play(h.request({ safe }))).toBe(true);
    runtime.sync();
    for (const frame of [...h.frames.values()]) frame();
    expect(asked.length).toBeGreaterThan(2);
    asked.forEach((step, i) => {
      if (step === 'visible') expect(asked[i - 1]).toBe('safe');
    });
  });

  it('checks the LIVE aura alone on a slow timer, and every frame again while a transient plays (sc-panim)', () => {
    const h = harness();
    const fire = <T>(map: Map<number, T>, run: (entry: T) => void) => {
      for (const [key, entry] of [...map]) {
        map.delete(key);
        run(entry);
      }
    };
    expect(h.runtime.play(h.request({ item: 'M1-11', ambient: true, durationMs: 2600 }))).toBe(true);
    expect(h.frames.size).toBe(0);
    expect([...h.timers.values()].map((t) => t.ms)).toEqual([AMBIENT_CHECK_MS]);
    expect(h.runtime.observation()).toMatchObject({ activeAmbient: 1, activeFrames: 1, activeTimers: 0 });
    fire(h.timers, (t) => t.callback());
    expect([...h.timers.values()].map((t) => t.ms)).toEqual([AMBIENT_CHECK_MS]);
    expect(required(h.effects[0]).cancelled).toBe(0);
    // A transient brings the frame loop back, and the slow check goes; once it ends, the aura is on the timer again.
    expect(h.runtime.play(h.request())).toBe(true);
    expect(h.frames.size).toBe(1);
    expect([...h.timers.values()].map((t) => t.ms)).toEqual([180]);
    required(h.effects[1]).done();
    fire(h.frames, (frame) => frame());
    expect(h.frames.size).toBe(0);
    expect([...h.timers.values()].map((t) => t.ms)).toEqual([AMBIENT_CHECK_MS]);
    // The check still ends it once it may not play; a gate's own sync ends it at once.
    h.facts.sinceShow = 0;
    fire(h.timers, (t) => t.callback());
    expect(required(h.effects[0]).cancelled).toBe(1);
    expect(h.frames.size + h.timers.size).toBe(0);
    h.facts.sinceShow = 900;
    expect(h.runtime.play(h.request({ item: 'M1-11', ambient: true, durationMs: 2600 }))).toBe(true);
    h.facts.mode = 'off';
    h.runtime.sync();
    expect(required(h.effects[2]).cancelled).toBe(1);
    expect(h.frames.size + h.timers.size).toBe(0);
    expect(h.runtime.observation()).toMatchObject({ activeFrames: 0, activeTimers: 0 });
  });

  it('keeps keyboard, protected show subtrees and coarse-pointer decoration inert', () => {
    const h = harness();
    for (const request of [h.request({ cause: 'keyboard' }), h.request({ safe: () => false })])
      expect(h.runtime.play(request)).toBe(false);
    h.facts.finePointer = false;
    expect(h.runtime.play(h.request({ pointerOnly: true }))).toBe(false);
    expect(h.effects).toEqual([]);
  });

  it('requires fine hover for pointer-opened panels and releases them when that capability disappears', () => {
    const h = harness();
    h.facts.finePointer = false;
    expect(h.runtime.play(h.request({ item: 'M1-07' }))).toBe(false);
    expect(h.runtime.observation()).toMatchObject({ factoryStarts: 0, timerStarts: 0, frameStarts: 0 });
    h.facts.finePointer = true;
    expect(h.runtime.play(h.request({ item: 'M1-07' }))).toBe(true);
    h.facts.finePointer = false;
    h.runtime.sync();
    expect(required(h.effects[0]).cancelled).toBe(1);
    expect(h.frames.size + h.timers.size).toBe(0);
  });

  it.each(['M1-09', 'M1-10'] as const)(
    '%s cannot hide a recent keyboard command behind a state trigger',
    (item) => {
      const h = harness();
      h.facts.recentInput = 'keyboard';
      expect(h.runtime.play(h.request({ item, cause: 'state' }))).toBe(false);
      expect(h.runtime.observation()).toMatchObject({ factoryStarts: 0, timerStarts: 0, frameStarts: 0 });
      h.facts.recentInput = 'none';
      expect(h.runtime.play(h.request({ item, cause: 'state' }))).toBe(true);
    },
  );

  it.each(['M1-09', 'M1-10'] as const)(
    '%s cannot hide a coarse-pointer command behind a state trigger',
    (item) => {
      const h = harness();
      h.facts.recentInput = 'pointer';
      h.facts.finePointer = false;
      expect(h.runtime.play(h.request({ item, cause: 'state' }))).toBe(false);
      expect(h.runtime.observation()).toMatchObject({ factoryStarts: 0, timerStarts: 0, frameStarts: 0 });
      h.facts.finePointer = true;
      expect(h.runtime.play(h.request({ item, cause: 'state' }))).toBe(true);
    },
  );

  it('releases an existing state effect when recent keyboard input takes over', () => {
    const h = harness();
    expect(h.runtime.play(h.request({ item: 'M1-10', cause: 'state' }))).toBe(true);
    h.facts.recentInput = 'keyboard';
    h.runtime.sync();
    expect(required(h.effects[0]).cancelled).toBe(1);
    expect(h.frames.size + h.timers.size).toBe(0);
  });

  it('uses Calm for unknown GPU and permits no ambient effect in Calm', () => {
    const h = harness();
    h.facts.chip = false;
    expect(h.runtime.play(h.request())).toBe(true);
    expect(required(h.effects[0]).mode).toBe('calm');
    expect(h.runtime.play(h.request({ item: 'M1-11', ambient: true, durationMs: 2600 }))).toBe(false);
  });

  it('caps the entire window at three transient targets and one ambient target', () => {
    const h = harness();
    for (let i = 0; i < 3; i++) expect(h.runtime.play(h.request())).toBe(true);
    expect(h.runtime.play(h.request())).toBe(false);
    expect(h.runtime.play(h.request({ item: 'M1-11', ambient: true, durationMs: 2600 }))).toBe(true);
    expect(h.runtime.play(h.request({ item: 'M1-11', ambient: true, durationMs: 2600 }))).toBe(false);
    expect(h.runtime.observation()).toMatchObject({ peakTransient: 3, peakAmbient: 1, factoryStarts: 4 });
    expect(h.frames.size).toBe(1);
  });

  it('retargets one owned target without borrowing a fourth slot or retaining an old lease', () => {
    const h = harness();
    const key = {};
    expect(h.runtime.play(h.request({ key }))).toBe(true);
    expect(h.runtime.play(h.request())).toBe(true);
    expect(h.runtime.play(h.request())).toBe(true);
    expect(h.runtime.play(h.request({ key }))).toBe(true);
    expect(required(h.effects[0]).cancelled).toBe(1);
    required(h.effects[0]).done();
    expect(h.runtime.observation().activeTransient).toBe(3);
  });

  it.each([{ reduced: true }, { mode: 'off' as const }, { visible: false }, { sinceShow: 0 }])(
    'cancels and restores immediately on %j',
    (patch) => {
      const h = harness();
      expect(h.runtime.play(h.request())).toBe(true);
      Object.assign(h.facts, patch);
      h.runtime.sync();
      expect(required(h.effects[0]).cancelled).toBe(1);
      expect(h.frames.size + h.timers.size).toBe(0);
      expect(h.runtime.observation().activeTransient).toBe(0);
    },
  );

  it('plays a roll that has started whole through a show change, and refuses one due in the quiet window (A096)', () => {
    const h = harness();
    const fire = <T>(map: Map<number, T>, run: (entry: T) => void) => {
      for (const [key, entry] of [...map]) {
        map.delete(key);
        run(entry);
      }
    };
    const roll = (extra: Partial<OperatorRequest> = {}) =>
      h.request({ item: 'M1-10', cause: 'state', durationMs: 240, wholeThroughShow: true, ...extra });
    expect(h.runtime.play(roll())).toBe(true);
    // A show change lands as the roll plays: it plays on, to its own end.
    h.facts.sinceShow = 0;
    h.runtime.sync();
    expect(required(h.effects[0]).cancelled).toBe(0);
    expect(h.runtime.observation().activeTransient).toBe(1);
    fire(h.timers, (t) => t.callback());
    // It reached its own end (a roll released early has no timer left to finish it); the release after an end cancels
    // the finished effect as it does every effect's, so only finished is read here.
    expect(required(h.effects[0]).finished).toBe(1);
    expect(h.runtime.observation().activeTransient).toBe(0);
    // The next second turns inside the quiet window: no roll starts (no factory), the digits change at once.
    const starts = h.runtime.observation().factoryStarts;
    expect(h.runtime.play(roll({ key: {} }))).toBe(false);
    expect(h.runtime.observation().factoryStarts).toBe(starts);
    // Off, Reduced and a hidden window still end a roll at once, as they end every motion.
    for (const patch of [{ mode: 'off' as const }, { reduced: true }, { visible: false }]) {
      h.facts.sinceShow = 900;
      expect(h.runtime.play(roll({ key: {} }))).toBe(true);
      const effect = required(h.effects.at(-1));
      Object.assign(h.facts, patch);
      h.runtime.sync();
      expect(effect.cancelled, JSON.stringify(patch)).toBe(1);
      Object.assign(h.facts, { mode: 'lively', reduced: false, visible: true });
    }
    // Any other effect is still ended by a show change.
    expect(h.runtime.play(h.request())).toBe(true);
    h.facts.sinceShow = 0;
    h.runtime.sync();
    expect(required(h.effects.at(-1)).cancelled).toBe(1);
  });

  it('releases offscreen/unmounted paint and cannot restart after disposal', () => {
    const h = harness();
    expect(h.runtime.play(h.request())).toBe(true);
    required(h.effects[0]).visible = false;
    h.runtime.sync();
    expect(required(h.effects[0]).cancelled).toBe(1);
    h.runtime.destroy();
    expect(h.runtime.play(h.request())).toBe(false);
    expect(h.frames.size + h.timers.size).toBe(0);
  });

  it('finishes at the token deadline, including a bounded cascade delay', () => {
    const h = harness();
    expect(h.runtime.play(h.request({ item: 'M1-03', durationMs: 220, delayMs: 60 }))).toBe(true);
    const timer = required([...h.timers.values()][0]);
    expect(timer.ms).toBe(280);
    timer.callback();
    expect(required(h.effects[0]).finished).toBe(1);
    expect(required(h.effects[0]).cancelled).toBe(1);
    expect(h.frames.size + h.timers.size).toBe(0);
  });

  it('refuses over-budget transients and non-LIVE ambient work without a factory', () => {
    const h = harness();
    for (const request of [
      h.request({ durationMs: 241 }),
      h.request({ item: 'D-02', durationMs: 320, delayMs: 40 }),
      h.request({ durationMs: Number.NaN }),
      h.request({ item: 'M1-03', durationMs: 220, delayMs: 126 }),
      h.request({ ambient: true, durationMs: 2600 }),
    ])
      expect(h.runtime.play(request)).toBe(false);
    expect(h.effects).toEqual([]);
    expect(h.runtime.play(h.request({ item: 'D-02', durationMs: 320 }))).toBe(true);
  });

  it('cancels its current work on keyboard/focus/scroll input without disposing the shared owner', () => {
    const h = harness();
    expect(h.runtime.play(h.request())).toBe(true);
    h.runtime.cancelAll();
    expect(h.runtime.observation().activeTransient).toBe(0);
    expect(h.frames.size + h.timers.size).toBe(0);
    expect(h.runtime.play(h.request())).toBe(true);
  });

  it('does not schedule a timer or frame if a platform callback enables Reduced while creating paint', () => {
    const h = harness();
    const original = h.port.create;
    h.port.create = (...args) => {
      const effect = original(...args);
      h.facts.reduced = true;
      return effect;
    };
    h.runtime.play(h.request());
    expect(required(h.effects[0]).cancelled).toBe(1);
    expect(h.timers.size + h.frames.size).toBe(0);
  });
});
