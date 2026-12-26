import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHIP_CHANGES,
  type ChipChange,
  PHASE2_TRANSITIONS,
} from '../../../../shared/decks/phase2-transition-registry';
import { isHallMove } from '../../../../shared/slides/hall-moves';
import { HALL_MOVE_SHADERS } from '../transition/hall-move-shaders';
import type { OutputEffectBackend } from '../transition/big-moments/output-effect-session';
import { WHIRLWIND_PROGRAMS31 } from '../transition/big-moments/whirlwind';

/*
 * A graphics chip makes a change's drawing at its first time, 90 to 200 ms for one, and the hall stood for as long. So
 * each is made before, beside the page, while the show stands still: one after another, and drawn only once it is there.
 */

const seen = vi.hoisted(() => ({
  drawn: [] as string[],
  held: 0,
  fails: '',
  /** How often a drawing is asked for before it is there. */
  slow: 3,
  layers: {},
  timers: [] as object[],
  now: 0,
  onAir: false,
}));
const backend = vi.hoisted(() => (): OutputEffectBackend => {
  seen.held++;
  return {
    draw: (shader) => {
      if (shader === seen.fails) throw new Error('not here');
      seen.drawn.push(shader);
      return true;
    },
    dispose: () => seen.held--,
  };
});
vi.mock('../../engine/engine-store', () => ({
  getCurrentEngineState: () => ({ layers: seen.layers, timers: seen.timers }),
}));
vi.mock('../timer/clock', () => ({ engineNow: () => seen.now }));
vi.mock('./pointed', () => ({ pointedNow: () => ({ onAir: seen.onAir }) }));
const { changesAhead } = await import('./changes-ahead');

/** The eight that a program each draws. */
const WATER = CHIP_CHANGES.filter(isHallMove);
/** The drawing of the eight and of Whirlwind, which is there with the last of its three. */
const DRAWS = new Map<string, string>([
  ...WATER.map((kind) => [HALL_MOVE_SHADERS[kind], kind] as const),
  [WHIRLWIND_PROGRAMS31.spark[1], 'whirlwind'],
]);

/** A page whose chip makes each drawing beside it: what is asked of it, and whether one was asked for too soon. */
function page() {
  const calls = { programs: 0, early: 0, let: 0, most: 0 };
  let polls = 0;
  let fragment = '';
  const nothing = () => undefined;
  const gl = {
    getExtension: (name: string) =>
      name === 'WEBGL_lose_context' ? { loseContext: () => calls.let++ } : { COMPLETION_STATUS_KHR: 'there' },
    createProgram: () => ({}),
    createShader: () => ({}),
    createTexture: () => ({}),
    shaderSource: (_shader: object, source: string) => {
      fragment = source;
    },
    linkProgram: () => {
      calls.programs++;
      polls = 0;
    },
    LINK_STATUS: 'how it went',
    getProgramParameter: (_program: object, what: string) => {
      if (what === 'there') return ++polls >= seen.slow;
      if (polls < seen.slow) calls.early++;
      return DRAWS.get(fragment) !== seen.fails;
    },
    drawArrays: () => {
      const its = DRAWS.get(fragment);
      if (its) seen.drawn.push(its);
    },
    compileShader: nothing,
    attachShader: nothing,
    deleteShader: nothing,
    bindTexture: nothing,
    texImage2D: nothing,
    generateMipmap: nothing,
    useProgram: nothing,
    deleteProgram: nothing,
  };
  const doc = {
    createElement: () => {
      const canvas = { width: 0, height: 0, getContext: () => gl };
      return new Proxy(canvas, {
        set(on, name, value) {
          calls.most = Math.max(calls.most, Number(value));
          return Reflect.set(on, name, value);
        },
      });
    },
  } as unknown as Document;
  return { calls, doc };
}

beforeEach(() => {
  Object.assign(seen, {
    drawn: [],
    held: 0,
    fails: '',
    slow: 3,
    layers: {},
    timers: [],
    now: 0,
    onAir: false,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('knows every change that programs of the chip draw', () => {
  const gl = PHASE2_TRANSITIONS.filter((item) => item.family === 'WebGL').map((item) => item.kind);
  expect(CHIP_CHANGES.filter((kind) => kind.startsWith('gl-'))).toEqual(gl);
  expect([...CHIP_CHANGES].sort()).toEqual([...gl, ...WATER, 'whirlwind'].sort());
  expect(CHIP_CHANGES).toHaveLength(16);
});

it('draws each once, a program at a time and none before it is there, first those that the slides come on with', () => {
  const { calls, doc } = page();
  const used = (): ChipChange[] => ['dawn', 'gl-page'];
  const ahead = changesAhead(16 / 9, used, backend, doc);
  expect(ahead.chip).toBe(true);
  let left: string;
  do {
    const before = calls.programs + seen.drawn.length;
    left = ahead.turn();
    expect(calls.programs + seen.drawn.length - before).toBeLessThanOrEqual(1);
  } while (left === 'more');
  expect(seen.drawn.slice(0, 2)).toEqual(['dawn', 'page']);
  expect([...seen.drawn].sort()).toEqual(CHIP_CHANGES.map((kind) => kind.replace('gl-', '')).sort());
  // One for each of the eight, three for Whirlwind; the seven "gl-" ones are three.js's own.
  expect(calls).toMatchObject({ programs: WATER.length + 3, early: 0, most: 480 });
  ahead.rest?.();
  expect([seen.held, calls.let]).toEqual([0, 1]);
});

it('lets the lower thirds go first once those that the slides come on with are there, and until one has another', () => {
  const { doc } = page();
  let used: ChipChange[] = ['dawn'];
  const ahead = changesAhead(16 / 9, () => used, backend, doc);
  while (ahead.last?.() === false) ahead.turn();
  expect(seen.drawn).toEqual(['dawn']);
  used = ['dawn', 'gl-page'];
  while (ahead.last?.() === false) ahead.turn();
  expect(seen.drawn).toEqual(['dawn', 'page']);
  while (ahead.turn() === 'more');
  expect(seen.drawn).toHaveLength(16);
});

it('gives nothing back as the show moves, which would hold its frames, but all once it is done', () => {
  const { calls, doc } = page();
  const ahead = changesAhead(16 / 9, () => [], backend, doc);
  while (seen.drawn.length < 4) ahead.turn();
  ahead.rest?.();
  expect([seen.held, calls.let]).toEqual([1, 0]);
  while (ahead.turn() === 'more');
  ahead.rest?.();
  expect([seen.held, calls.let]).toEqual([0, 1]);
  expect(new Set(seen.drawn).size).toBe(16);
  expect(seen.drawn).toHaveLength(16);
});

it('draws on air only those that the slides come on with, and the others once it is over', () => {
  const { doc } = page();
  seen.onAir = true;
  let used: ChipChange[] = ['dawn'];
  const ahead = changesAhead(16 / 9, () => used, backend, doc);
  /** Turns until it has none now: what it said then, and what it has drawn so far. */
  const go = () => {
    let said: string;
    let turns = 0;
    do said = ahead.turn();
    while (said === 'more' && ++turns < 5000);
    ahead.rest?.();
    return [said, seen.drawn.length];
  };
  expect(go()).toEqual(['later', 1]);
  expect(go()).toEqual(['later', 1]);
  used = ['gl-page', 'dawn'];
  expect(go()).toEqual(['later', 2]);
  expect(seen.drawn).toEqual(['dawn', 'page']);
  seen.onAir = false;
  expect(go()).toEqual(['none', 16]);
});

it('gives all back as it is cancelled part-way', () => {
  const { calls, doc } = page();
  const ahead = changesAhead(16 / 9, () => ['dawn', 'gl-page'], backend, doc);
  while (seen.drawn.length < 2) ahead.turn();
  ahead.rest?.();
  expect([seen.held, calls.let]).toEqual([1, 0]);
  ahead.end?.();
  ahead.end?.();
  expect([seen.held, calls.let]).toEqual([0, 1]);
});

describe('with a countdown up', () => {
  const MINUTES = 5 * 60_000;
  const countdown = (more: object = {}) => ({
    id: 't',
    kind: 'countdown',
    durationMs: MINUTES,
    startedAt: 0,
    elapsedMs: 0,
    look: null,
    ...more,
  });
  /** Turns a tenth of a second apart from `from` on: when each step was taken, and what was said. */
  const turns = (from: number, count: number) => {
    const { calls, doc } = page();
    seen.slow = 1;
    const ahead = changesAhead(16 / 9, () => ['dawn'], backend, doc);
    const steps: number[] = [];
    const said = new Set<string>();
    for (let i = 0; i < count; i++) {
      seen.now = from + i * 100;
      const before = JSON.stringify([calls, seen.drawn.length, seen.held]);
      said.add(ahead.turn());
      if (JSON.stringify([calls, seen.drawn.length, seen.held]) !== before) steps.push(seen.now);
    }
    return { steps, said: [...said] };
  };

  it('goes on beside a plain one, one step a second, never near the turn of its figure', () => {
    seen.timers = [countdown()];
    for (const layers of [{ timer: { timerId: 't' } }, { slide: { timer: { timerId: 't' } } }]) {
      seen.layers = layers;
      const { steps, said } = turns(0, 400);
      expect(said).toEqual(['more']);
      expect(steps.length).toBeGreaterThan(20);
      for (const [i, at] of steps.entries()) {
        expect(at % 1000).toBeGreaterThanOrEqual(450);
        expect(at % 1000).toBeLessThanOrEqual(800);
        if (i > 0) expect(at - (steps[i - 1] ?? 0)).toBeGreaterThanOrEqual(1000);
      }
    }
  });

  it('waits in its last minute, and for a drawn one, a stopped one or another timer', () => {
    seen.layers = { timer: { timerId: 't' } };
    const waits = (timer: object, from = 0) => {
      seen.timers = [timer];
      expect(turns(from, 30)).toEqual({ steps: [], said: ['later'] });
    };
    waits(countdown(), MINUTES - 59_000);
    waits(countdown({ look: { digits: 'dots' } }));
    waits(countdown({ look: { digits: 'orbit' } }));
    waits(countdown({ startedAt: null }));
    waits(countdown({ kind: 'elapsed' }));
    seen.timers = [];
    expect(turns(0, 3).said).toEqual(['later']);
  });
});

it('leaves one that cannot be drawn here, and waits for none for ever', () => {
  const { doc } = page();
  seen.fails = 'lens';
  seen.slow = Infinity;
  const ahead = changesAhead(
    16 / 9,
    () => ['lens'],
    () => ({ ...backend(), ready: () => false }),
    doc,
  );
  let turns = 1;
  while (ahead.turn() === 'more' && turns < 5000) turns++;
  expect(turns).toBeLessThan(1500);
  expect(seen.drawn).toHaveLength(15);
  expect(seen.drawn).not.toContain('lens');
});
