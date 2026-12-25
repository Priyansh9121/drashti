import { describe, expect, it } from 'vitest';
import { judgeGpuEnd, longestStill, STALL_MS } from '../../../tests/e2e/flash/flash-gpu-end';

const KINDS = ['barn-doors-v', 'zoom-through'];
/** A recording as flash-29-gpu-end measures it: its slides' light, its lightest frame, its longest time with none. */
const m = (start: number, end: number, high: number, stallMs = 300) => ({ start, end, high, stallMs });
/** Every run of both kinds on both screens, clean (red 0.193 to grey 0.193, as on GA29f's hall), then `over` laid on. */
function runs(over: Record<string, Record<string, ReturnType<typeof m>>> = {}) {
  const all: Record<string, Record<string, ReturnType<typeof m>>> = {};
  for (const kind of KINDS)
    for (const run of [1, 2, 3])
      all[`bold ${kind}, red to grey, run ${String(run)}`] = {
        hall: m(0.193, 0.193, 0.194),
        stream: m(0.213, 0.212, 0.213),
      };
  for (const [label, bySurface] of Object.entries(over)) all[label] = { ...all[label], ...bySurface };
  return all;
}

describe('the longest a flash recording went with no frame', () => {
  it('counts from the recording’s start to its first frame, and between frames, never after its last', () => {
    // GA29f's Windows hall, try 1: the recording started at 10 s; its first frame came 6079 ms in.
    expect(longestStill(10, [16.079, 16.097, 16.345, 16.362])).toBe(6079);
    expect(longestStill(10, [10.2, 10.25, 10.6])).toBe(350);
    // A frame captured before the start (the screen before) is not one of the recording's.
    expect(longestStill(10, [9.5, 10.1, 10.3])).toBe(200);
    expect(longestStill(10, [])).toBe(Infinity);
  });
});

describe('flash-29-gpu-end’s judge (O7, the lead’s ruling of 17 Dec)', () => {
  // GA29f Win 3/3, try 1: the hall started black, showed the bright slide from two Takes back, then grey.
  const frozen = { 'bold barn-doors-v, red to grey, run 1': { hall: m(0, 0.193, 0.405, 6079) } };

  it('with no chip, a recording frozen over STALL_MS is not judged, and the other runs still are', () => {
    const verdict = judgeGpuEnd(runs(frozen), KINDS, 'no');
    expect(verdict.stalled).toEqual([
      { run: 'bold barn-doors-v, red to grey, run 1', surface: 'hall', stallMs: 6079 },
    ]);
    expect(verdict.lighter).toEqual([]);
    expect(verdict.unjudged).toEqual([]);
  });

  it('with a chip, the same recording is judged as ever, and fails', () => {
    const verdict = judgeGpuEnd(runs(frozen), KINDS, 'yes');
    expect(verdict.stalled).toEqual([]);
    expect(verdict.lighter).toEqual([
      'bold barn-doors-v, red to grey, run 1 on the hall: a frame of 0.405, from 0 to 0.193',
    ]);
    expect(judgeGpuEnd(runs(frozen), KINDS, undefined).lighter).toHaveLength(1);
  });

  it('with no chip, a white end on a recording that never froze is judged by the same 0.1, and fails', () => {
    const white = { 'bold zoom-through, red to grey, run 2': { stream: m(0.213, 0.212, 0.94, 250) } };
    expect(judgeGpuEnd(runs(white), KINDS, 'no').lighter).toEqual([
      'bold zoom-through, red to grey, run 2 on the stream: a frame of 0.94, from 0.213 to 0.212',
    ]);
    // Exactly STALL_MS is no freeze: judged.
    const edge = { 'bold zoom-through, red to grey, run 2': { stream: m(0.213, 0.212, 0.94, STALL_MS) } };
    expect(judgeGpuEnd(runs(edge), KINDS, 'no').lighter).toHaveLength(1);
    // 0.1 over both slides, not more: passes, as before.
    const limit = { 'bold zoom-through, red to grey, run 2': { stream: m(0.2, 0.2, 0.3, 250) } };
    expect(judgeGpuEnd(runs(limit), KINDS, 'no').lighter).toEqual([]);
  });

  it('with no chip, a kind whose every recording on a screen froze fails: never a silent pass', () => {
    const all = Object.fromEntries(
      [1, 2, 3].map((run) => [
        `bold zoom-through, red to grey, run ${String(run)}`,
        { hall: m(0, 0.193, 0.405, 4000) },
      ]),
    );
    const verdict = judgeGpuEnd(runs(all), KINDS, 'no');
    expect(verdict.stalled).toHaveLength(3);
    expect(verdict.lighter).toEqual([]);
    expect(verdict.unjudged).toEqual([
      `zoom-through on the hall: no recording judged, every one frozen over ${String(STALL_MS)} ms`,
    ]);
  });
});
