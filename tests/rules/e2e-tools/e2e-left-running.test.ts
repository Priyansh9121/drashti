import { describe, expect, it } from 'vitest';
import { LeftRunning } from '../../e2e/helpers/left-running';

/*
 * leak8 (rc1's full native #1, run 48043492249): on CI's Mac, a Playwright worker that had run 2500-2900 s had two
 * Drashtis running before its next test started one (host lines: electron 2, helpers 14), costing 1.4-2.0 GB of 7. A
 * test that never closed the Drashtis it started left them running until its worker ended: automatic-error-reports and
 * media-information did so, two each, in Mac parts 1 and 2. tests/e2e/helpers/left-running.ts, which launchApp asks as each
 * start begins, closes any Drashti a test that has ended left running, and names that test in one line. A stand-in app
 * here: nothing is started.
 */

/** A stand-in Drashti: closed when asked (or never, or with an error), or stopped dead. */
function standIn(close: 'closes' | 'never' | 'throws' = 'closes') {
  const state = { closed: false, killed: false, closes: 0 };
  return {
    state,
    app: {
      close: () => {
        state.closes++;
        if (close === 'throws') return Promise.reject(new Error('Drashti crashed as it quit: placeholder'));
        if (close === 'never') return new Promise<void>(() => undefined);
        state.closed = true;
        return Promise.resolve();
      },
    },
  };
}

type App = ReturnType<typeof standIn>['app'];
interface Test {
  title: string;
}

const make = (waitMs = 50) => {
  const said: string[] = [];
  const killed: App[] = [];
  const left = new LeftRunning<App, Test>({
    named: (t) => t.title,
    say: (line) => said.push(line),
    stopDead: (app) => {
      killed.push(app);
      return Promise.resolve();
    },
    waitMs,
  });
  return { left, said, killed };
};

describe('Drashtis a test left running (leak8)', () => {
  const one: Test = { title: 'placeholder.spec.ts:10 the first test' };
  const two: Test = { title: 'placeholder.spec.ts:40 the next test' };

  it('a Drashti the last test never closed is closed as the next test starts one, and that test named', async () => {
    const { left, said } = make();
    const a = standIn();
    left.started(a.app, one);
    expect(await left.closeAll(two)).toBe(1);
    expect(a.state.closed).toBe(true);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^LEFT_RUNNING /u);
    expect(JSON.parse((said[0] ?? '').slice('LEFT_RUNNING '.length))).toEqual({
      test: one.title,
      closed: true,
      stoppedDead: false,
      error: null,
    });
    // Closed: never asked again.
    expect(await left.closeAll(two)).toBe(0);
    expect(a.state.closes).toBe(1);
  });

  it('two left running (CI’s Mac: both tests of a spec), both closed, each named', async () => {
    const { left, said } = make();
    const a = standIn();
    const b = standIn();
    left.started(a.app, one);
    left.started(b.app, one);
    expect(await left.closeAll(two)).toBe(2);
    expect([a.state.closed, b.state.closed]).toEqual([true, true]);
    expect(said).toHaveLength(2);
  });

  it('a Drashti of the test starting one is its own: left running (a test that starts Drashti again)', async () => {
    const { left, said } = make();
    const a = standIn();
    left.started(a.app, two);
    expect(await left.closeAll(two)).toBe(0);
    expect(a.state.closes).toBe(0);
    expect(said).toEqual([]);
  });

  it('one that has closed by itself is forgotten', async () => {
    const { left, said } = make();
    const a = standIn();
    left.started(a.app, one);
    left.closed(a.app);
    expect(await left.closeAll(two)).toBe(0);
    expect(a.state.closes).toBe(0);
    expect(said).toEqual([]);
  });

  it('outside a test (nothing to tell apart), nothing is closed', async () => {
    const { left } = make();
    const a = standIn();
    left.started(a.app, one);
    expect(await left.closeAll(null)).toBe(0);
    expect(a.state.closes).toBe(0);
  });

  it('one that does not close within the wait is stopped dead', async () => {
    const { left, said, killed } = make(20);
    const a = standIn('never');
    left.started(a.app, one);
    expect(await left.closeAll(two)).toBe(1);
    expect(killed).toEqual([a.app]);
    expect(JSON.parse((said[0] ?? '').slice('LEFT_RUNNING '.length))).toMatchObject({
      closed: false,
      stoppedDead: true,
    });
  });

  it('a close that fails (a crash as it quit) is said and the app stopped dead, never thrown into the next test', async () => {
    const { left, said, killed } = make();
    const a = standIn('throws');
    left.started(a.app, one);
    await expect(left.closeAll(two)).resolves.toBe(1);
    expect(killed).toEqual([a.app]);
    expect(JSON.parse((said[0] ?? '').slice('LEFT_RUNNING '.length))).toMatchObject({
      closed: false,
      stoppedDead: true,
      error: 'Drashti crashed as it quit: placeholder',
    });
  });
});
