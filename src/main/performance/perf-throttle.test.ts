import { describe, expect, it } from 'vitest';
import { cpuThrottle, type ScenarioRun, throttled } from './perf-scenarios';

/*
 * The Performance check's CPU throttle (DRASHTI_PERF_CPU_THROTTLE, main/performance/perf-scenarios.ts; the alpha.29 scope audit's
 * row 13, 15 Dec 2026): Chromium's own throttling, through each page's debugger, standing in for a slower computer's
 * processor in local runs. Never set by the Performance workflow.
 */

describe('the CPU throttle (DRASHTI_PERF_CPU_THROTTLE)', () => {
  it('takes a whole rate from 2 to 20, else none', () => {
    expect(cpuThrottle('4')).toBe(4);
    expect(cpuThrottle('20')).toBe(20);
    for (const v of [undefined, '', '1', '0', '-4', '2.5', '21', 'four'])
      expect(cpuThrottle(v), String(v)).toBe(1);
  });

  /** A page with a debugger of its own, as Electron gives each webContents. */
  const page = (name: string, taken = false) => {
    const said: unknown[][] = [];
    let attached = false;
    return {
      said,
      webContents: {
        isDestroyed: () => false,
        getURL: () => `file:///app/out/renderer/${name}`,
        debugger: {
          isAttached: () => attached,
          attach: () => {
            if (taken) throw new Error('Another debugger is already attached');
            attached = true;
          },
          sendCommand: (method: string, params: unknown) => {
            said.push([method, params]);
            return Promise.resolve({});
          },
        },
      },
    };
  };

  it('slows every page that draws the show and the operator window from when the measured part begins, and back after, saying so', async () => {
    const hall = page('output.html');
    const operator = page('index.html');
    const program = page('program.html');
    let programOpen = false;
    const order: string[] = [];
    const inner: ScenarioRun = {
      slides: { presentationId: null, everyMs: 2000 },
      begin: () => {
        order.push('begin');
        return Promise.resolve();
      },
      end: () => {
        order.push('end');
        return Promise.resolve({
          checks: [{ name: 'a check', ok: true, detail: '' }],
          summary: 'scenario x',
        });
      },
    };
    const run = throttled(
      inner,
      {
        db: null as never,
        mediaDir: '',
        ffmpeg: null,
        engine: { dispatch: () => ({ ok: true as const, changed: true, rev: 1 }) },
        outputs: () => [{ ...hall, isDestroyed: () => false } as never],
        operator: () => ({ ...operator, isDestroyed: () => false }) as never,
        program: () => (programOpen ? (program as never) : null),
      },
      4,
    );
    await run.begin();
    expect(order).toEqual(['begin']);
    expect(hall.said).toEqual([['Emulation.setCPUThrottlingRate', { rate: 4 }]]);
    expect(operator.said).toEqual([['Emulation.setCPUThrottlingRate', { rate: 4 }]]);
    // The stream's page opened meanwhile: slowed as the end begins.
    programOpen = true;
    const result = await run.end();
    expect(program.said[0]).toEqual(['Emulation.setCPUThrottlingRate', { rate: 4 }]);
    for (const p of [hall, operator, program])
      expect(p.said.at(-1)).toEqual(['Emulation.setCPUThrottlingRate', { rate: 1 }]);
    expect(result.checks).toEqual([{ name: 'a check', ok: true, detail: '' }]);
    expect(result.summary).toBe('scenario x; CPU throttled 4× on 3 pages');
  });

  it('names a page it could not slow, and leaves a scenario unthrottled without a rate', async () => {
    const hall = page('output.html', true);
    const inner: ScenarioRun = {
      slides: { presentationId: null, everyMs: 2000 },
      begin: () => Promise.resolve(),
      end: () => Promise.resolve({ checks: [], summary: 'scenario x' }),
    };
    const deps = {
      db: null as never,
      mediaDir: '',
      ffmpeg: null,
      engine: { dispatch: () => ({ ok: true as const, changed: true, rev: 1 }) },
      outputs: () => [{ ...hall, isDestroyed: () => false } as never],
    };
    expect(throttled(inner, deps, 1)).toBe(inner);
    const run = throttled(inner, deps, 4);
    await run.begin();
    const { summary } = await run.end();
    expect(summary).toMatch(
      /^scenario x; CPU throttled 4× on 0 pages \(not on output\.html: Error: Another debugger/u,
    );
  });
});
