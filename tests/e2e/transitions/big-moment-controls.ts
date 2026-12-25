import { expect, test, type Page } from '@playwright/test';
import type { EngineState } from '../../../src/shared/engine/state';
import type { OutputGlobals, PageGlobals } from '../helpers/helpers';

interface Projection {
  slide: number | null;
  blackout: boolean;
}
interface Press {
  at: number;
  trusted: boolean;
}
interface Ack {
  at: number;
  rev: number;
  state: Projection;
}
interface Probe {
  presses: Press[];
  acks: Ack[];
  stop: () => void;
}
interface HallProbe {
  receipts: unknown[];
  tasks: unknown[];
  stop: () => void;
}
interface Globals extends PageGlobals {
  momentPress?: Probe;
}

/** Observe genuine pointer input and Main's normal message stream; never wrap dispatch. */
export async function pressDuringMoment(win: Page, hall: Page, selector: string, expected: Projection[]) {
  await win.evaluate(async (selector) => {
    const global = globalThis as Globals;
    const initial = await global.drashti.engine.snapshot();
    let state: EngineState = structuredClone(initial.state),
      rev = initial.rev;
    const probe: Probe = { presses: [], acks: [], stop: () => undefined };
    global.momentPress = probe;
    const pointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('button')?.matches(selector)) return;
      probe.presses.push({
        at: event.timeStamp > 1e12 ? event.timeStamp : performance.timeOrigin + event.timeStamp,
        trusted: event.isTrusted,
      });
    };
    document.addEventListener('pointerdown', pointer, true);
    const unsubscribe = global.drashti.engine.onMessage((message) => {
      if (message.rev <= rev) return;
      if (message.kind === 'snapshot') state = structuredClone(message.state);
      else
        for (const op of message.ops) {
          let parent = state as unknown as Record<string, unknown>;
          for (const key of op.path.slice(0, -1)) parent = parent[key] as Record<string, unknown>;
          const key = op.path.at(-1);
          if (key === undefined) throw new Error('Empty patch');
          parent[key] = structuredClone(op.value);
        }
      rev = message.rev;
      probe.acks.push({
        at: Date.now(),
        rev,
        state: { slide: state.layers.slide?.slideIndex ?? null, blackout: state.blackout },
      });
    });
    probe.stop = () => {
      unsubscribe();
      document.removeEventListener('pointerdown', pointer, true);
    };
  }, selector);
  await hall.evaluate(() => {
    const g = globalThis as PageGlobals &
      OutputGlobals & {
        momentHall?: HallProbe;
      };
    const probe: HallProbe = { receipts: [], tasks: [], stop: () => undefined };
    g.momentHall = probe;
    let live = true;
    const unsubscribe = g.drashti.engine.onMessage((message) => {
      probe.receipts.push({ kind: 'message', at: Date.now(), rev: message.rev });
      requestAnimationFrame(() => {
        if (!live) return;
        probe.receipts.push({ kind: 'frame', at: Date.now(), rev: message.rev });
      });
    });
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        probe.tasks.push({
          at: performance.timeOrigin + entry.startTime,
          duration: entry.duration,
          name: entry.name,
        });
    });
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) observer.observe({ type: 'longtask' });
    probe.stop = () => {
      live = false;
      unsubscribe();
      observer.disconnect();
    };
  });
  const cpu =
    process.env['A30_PROFILE_NATIVE_PRESS'] === '1' ? await hall.context().newCDPSession(hall) : null;
  if (cpu) {
    await cpu.send('Profiler.enable');
    await cpu.send('Profiler.start');
  }
  try {
    const control = win.locator(selector).first();
    if (expected.length === 2) await control.dblclick({ delay: 10 });
    else await control.click();
    await expect
      .poll(() =>
        win.evaluate((expected) => {
          const probe = (globalThis as Globals).momentPress;
          return expected.every((state) =>
            probe?.acks.some(
              (ack) => ack.state.slide === state.slide && ack.state.blackout === state.blackout,
            ),
          );
        }, expected),
      )
      .toBe(true);
    const report = await win.evaluate(() => {
      const probe = (globalThis as Globals).momentPress;
      if (!probe) throw new Error('Missing passive probe');
      return { presses: probe.presses, acks: probe.acks };
    });
    expect(report.presses).toHaveLength(expected.length);
    const samples = [];
    for (const [index, wanted] of expected.entries()) {
      const press = report.presses[index];
      const ack = report.acks.find(
        (a) => a.state.slide === wanted.slide && a.state.blackout === wanted.blackout,
      );
      if (!press || !ack) throw new Error('Missing real input/ack');
      expect(press.trusted).toBe(true);
      expect(ack.at - press.at, 'Main acknowledgement under 100 ms').toBeLessThan(100);
      await expect
        .poll(() =>
          hall.evaluate(
            (rev) => Boolean((globalThis as OutputGlobals).drashtiPaintLog?.some((p) => p.rev >= rev)),
            ack.rev,
          ),
        )
        .toBe(true);
      const paint = await hall.evaluate(
        (rev) => (globalThis as OutputGlobals).drashtiPaintLog?.find((p) => p.rev >= rev),
        ack.rev,
      );
      if (!paint) throw new Error('No real native hall paint');
      expect(paint.wallAt - press.at, 'native hall paint under 100 ms').toBeLessThan(100);
      samples.push({ selector, press, ack, paint });
    }
    return samples;
  } catch (error) {
    console.log(
      'MOMENT_INPUT_FAILURE',
      selector,
      JSON.stringify({
        operator: await win.evaluate(() => {
          const probe = (globalThis as Globals).momentPress;
          return probe ? { presses: probe.presses, acks: probe.acks } : null;
        }),
        hall: await hall.evaluate(() => {
          const g = globalThis as OutputGlobals & {
            momentHall?: HallProbe;
          };
          return {
            probe: g.momentHall,
            paint: g.drashtiPaintLog?.slice(-20),
            slide: Object.fromEntries(
              Object.entries(document.querySelector<HTMLElement>('[data-layer="slide"]')?.dataset ?? {}),
            ),
          };
        }),
      }),
    );
    throw error;
  } finally {
    if (cpu) {
      const { profile } = await cpu.send('Profiler.stop');
      await test.info().attach(`native-press-cpu-${selector}`, {
        body: JSON.stringify(profile),
        contentType: 'application/json',
      });
      await cpu.detach();
    }
    await hall.evaluate(() => (globalThis as { momentHall?: { stop: () => void } }).momentHall?.stop());
    await win.evaluate(() => (globalThis as Globals).momentPress?.stop());
  }
}
