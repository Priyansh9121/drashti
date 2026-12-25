import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  CHIP_CHANGES,
  type ChipChange,
  PHASE2_TRANSITIONS,
} from '../../../shared/phase2-transition-registry';
import type { OutputEffectBackend } from './output-effect-session';
import type * as Whirlwind from './whirlwind31';

/*
 * A graphics chip makes a change's drawing at its first time, 90 to 200 ms for one, and the hall stood for as long. So
 * each is made before, beside the page, while the show stands still: one after another, and drawn only once it is there.
 */

const seen = vi.hoisted(() => ({
  drawn: [] as string[],
  held: 0,
  most: 0,
  fails: '',
  /** How often a drawing is asked for before it is there. */
  slow: 3,
  layers: {} as object,
}));
const backend = vi.hoisted(() => (): OutputEffectBackend => {
  seen.held++;
  seen.most = Math.max(seen.most, seen.held);
  return {
    draw: (shader) => {
      if (shader === seen.fails) throw new Error('not here');
      seen.drawn.push(shader);
      return true;
    },
    dispose: () => seen.held--,
  };
});
vi.mock('./hall-moves', () => ({ createHallMoveBackend: () => backend() }));
vi.mock('./whirlwind31', async (original) => ({
  ...(await original<typeof Whirlwind>()),
  createWhirlwindBackend31: () => backend(),
}));
vi.mock('../engine/engine-store', () => ({ getCurrentEngineState: () => ({ layers: seen.layers }) }));
const { changesAhead } = await import('./changes-ahead');

/** A page whose chip makes each drawing beside it: what is asked of it, and whether one was asked for too soon. */
function page() {
  const calls = { programs: 0, early: 0, let: 0, most: 0 };
  let polls = 0;
  const gl = {
    getExtension: (name: string) =>
      name === 'WEBGL_lose_context' ? { loseContext: () => calls.let++ } : { COMPLETION_STATUS_KHR: 'there' },
    createProgram: () => ({}),
    createShader: () => ({}),
    shaderSource: () => undefined,
    compileShader: () => undefined,
    attachShader: () => undefined,
    deleteShader: () => undefined,
    linkProgram: () => {
      calls.programs++;
      polls = 0;
    },
    LINK_STATUS: 'how it went',
    getProgramParameter: (_program: object, what: string) => {
      if (what === 'there') return ++polls >= seen.slow;
      if (polls < seen.slow) calls.early++;
      return true;
    },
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
const WATER = CHIP_CHANGES.filter((kind) => !kind.startsWith('gl-') && kind !== 'whirlwind');

beforeEach(() => {
  Object.assign(seen, { drawn: [], held: 0, most: 0, fails: '', slow: 3, layers: {} });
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

it('gives all back as the show moves, and goes on with those that are left', () => {
  const { doc } = page();
  const ahead = changesAhead(16 / 9, () => [], backend, doc);
  while (seen.drawn.length < 4) ahead.turn();
  ahead.rest?.();
  expect(seen.held).toBe(0);
  while (ahead.turn() === 'more');
  expect(new Set(seen.drawn).size).toBe(16);
  expect(seen.drawn).toHaveLength(16);
});

it('waits while a countdown is up, and is asked again later', () => {
  const { doc } = page();
  const ahead = changesAhead(16 / 9, () => [], backend, doc);
  for (const layers of [{ timer: {} }, { slide: { timer: {} } }]) {
    seen.layers = layers;
    expect([ahead.turn(), ahead.turn()]).toEqual(['later', 'later']);
  }
  seen.layers = { slide: {}, timer: null };
  expect(ahead.turn()).toBe('more');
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
