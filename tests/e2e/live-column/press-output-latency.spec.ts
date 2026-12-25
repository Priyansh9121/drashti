import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import type { EngineState } from '../../../src/shared/engine/state';
import type { OutputGlobals, PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { streamWatched } from '../helpers/seeing/hall-looks';

interface Projection {
  slide: number | null;
  blackout: boolean;
}
interface Press {
  at: number;
  heardAt: number;
  trusted: boolean;
  target: string;
}
interface Ack {
  rev: number;
  sentAt: number;
  receivedAt: number;
  state: Projection;
}
interface Probe {
  state: EngineState;
  rev: number;
  baseRev: number;
  selector: string;
  presses: Press[];
  acks: Ack[];
  restore: () => void;
}
interface InputGlobals {
  a30PressProbe?: Probe;
}
interface StreamFrame {
  rev: number;
  at: number;
  signature: string;
}
interface StreamGlobals {
  a30PressFrames?: StreamFrame[];
  a30PressFrameStop?: () => void;
}
const LABELS = ['Latency ZERO', 'Latency ONE', 'Latency TWO'];

// Passive native messages only. No dispatch wrapper, artificial command or production measurement API.
async function observeInput(win: Page) {
  await win.evaluate(async () => {
    const global = globalThis as unknown as PageGlobals & InputGlobals;
    const initial = await global.drashti.engine.snapshot();
    const probe: Probe = {
      state: structuredClone(initial.state),
      rev: initial.rev,
      baseRev: initial.rev,
      selector: '',
      presses: [],
      acks: [],
      restore: () => undefined,
    };
    global.a30PressProbe = probe;
    const press = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest('button') : null;
      if (!target || !probe.selector || !target.matches(probe.selector)) return;
      probe.presses.push({
        at: event.timeStamp > 1e12 ? event.timeStamp : performance.timeOrigin + event.timeStamp,
        heardAt: Date.now(),
        trusted: event.isTrusted,
        target: target.getAttribute('data-testid') ?? target.textContent.trim(),
      });
    };
    document.addEventListener('pointerdown', press, true);
    const unsubscribe = global.drashti.engine.onMessage((message) => {
      if (message.rev <= probe.rev) return;
      if (message.kind === 'snapshot') probe.state = structuredClone(message.state);
      else
        for (const op of message.ops) {
          let parent = probe.state as unknown as Record<string, unknown>;
          for (const key of op.path.slice(0, -1)) parent = parent[key] as Record<string, unknown>;
          const key = op.path.at(-1);
          if (key === undefined) throw new Error('Unexpected empty native engine patch path');
          parent[key] = structuredClone(op.value);
        }
      probe.rev = message.rev;
      if (message.rev > probe.baseRev && probe.selector)
        probe.acks.push({
          rev: message.rev,
          sentAt: message.sentAt,
          receivedAt: Date.now(),
          state: { slide: probe.state.layers.slide?.slideIndex ?? null, blackout: probe.state.blackout },
        });
    });
    probe.restore = () => {
      unsubscribe();
      document.removeEventListener('pointerdown', press, true);
    };
  });
}

// The stream has no native painted-revision log. This explicitly records the first rAF where its actual scene
// matches the passively received native state. It is not an encoder acknowledgement or a physical-display timestamp.
async function observeStream(stream: Page) {
  await stream.evaluate(async (labels) => {
    const global = globalThis as unknown as PageGlobals & StreamGlobals;
    const initial = await global.drashti.engine.snapshot();
    let state = structuredClone(initial.state);
    let rev = initial.rev;
    let live = true;
    global.a30PressFrames = [];
    const unsubscribe = global.drashti.engine.onMessage((message) => {
      if (message.rev <= rev) return;
      if (message.kind === 'snapshot') state = structuredClone(message.state);
      else
        for (const op of message.ops) {
          let parent = state as unknown as Record<string, unknown>;
          for (const key of op.path.slice(0, -1)) parent = parent[key] as Record<string, unknown>;
          const key = op.path.at(-1);
          if (key === undefined) throw new Error('Unexpected empty native engine patch path');
          parent[key] = structuredClone(op.value);
        }
      rev = message.rev;
    });
    const frame = () => {
      if (!live) return;
      const root = document.querySelector('[data-testid="program-root"]');
      const blackout = Boolean(root?.querySelector('[data-testid="blackout"]'));
      const slide = root?.querySelector('[data-layer="slide"]:not([data-fading="true"])');
      const expected = state.blackout
        ? 'BLACKOUT'
        : state.layers.slide
          ? labels[state.layers.slide.slideIndex]
          : 'EMPTY';
      const actual = blackout ? 'BLACKOUT' : (slide?.textContent ?? 'EMPTY');
      if (expected && actual.includes(expected) && global.a30PressFrames?.at(-1)?.rev !== rev)
        global.a30PressFrames?.push({
          rev,
          at: performance.timeOrigin + performance.now(),
          signature: actual,
        });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    global.a30PressFrameStop = () => {
      live = false;
      unsubscribe();
    };
  }, LABELS);
}

const quantile = (values: number[], fraction: number) =>
  [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * fraction) - 1)] ?? NaN;
type Metric = 'commandMs' | 'acknowledgementMs' | 'hallPaintMs' | 'streamObservedFrameMs';
type Summary = Record<string, Record<Metric, { count: number; p50: number; p95: number; max: number }>>;
interface Sample {
  action: string;
  round: number;
  press: Press;
  ack: Ack;
  hall: NonNullable<OutputGlobals['drashtiPaintLog']>[number];
  stream: StreamFrame;
  commandMs: number;
  acknowledgementMs: number;
  hallPaintMs: number;
  streamObservedFrameMs: number;
}

test('native rapid show controls: trusted press to command acknowledgement and output frame baseline', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const samples: Sample[] = [];
  let reportWritten = false;
  let win: Page | undefined;
  let stream: Page | undefined;
  try {
    win = await operatorPage(app);
    const operator = win;
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    await win.evaluate(async (labels) => {
      const result = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Native latency fixture',
        labels.join('\n\n'),
      );
      if (!result.ok) throw new Error(result.message);
      return result.id;
    }, LABELS);
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Native latency fixture/ })
      .click();
    await expect(win.getByTestId('slide-thumb')).toHaveCount(3);
    await win.getByTestId('slide-thumb').first().click();
    stream = await streamWatched(app, win);
    const program = stream;
    await observeInput(win);
    await observeStream(stream);
    const actions = [
      {
        name: 'Next',
        selector: "[data-testid='show-next']",
        expected: [
          { slide: 1, blackout: false },
          { slide: 2, blackout: false },
        ],
      },
      {
        name: 'Oops',
        selector: "[data-testid='show-oops']",
        expected: [
          { slide: 1, blackout: false },
          { slide: 0, blackout: false },
        ],
      },
      {
        name: 'Blackout',
        selector: "[data-testid='blackout-button']",
        expected: [
          { slide: 0, blackout: true },
          { slide: 0, blackout: false },
        ],
      },
      {
        name: 'Clear all then Put it back',
        selector: "[data-bar-room='clear-all'] button, [data-testid='put-back']",
        expected: [
          { slide: null, blackout: false },
          { slide: 0, blackout: false },
        ],
      },
    ];
    // Two complete warm-up rounds use this test's isolated profile only. The next ten rounds are measured.
    for (let round = -2; round < 10; round++)
      for (const action of actions) {
        const before = await win.evaluate(async (selector) => {
          const global = globalThis as unknown as PageGlobals & InputGlobals;
          const probe = global.a30PressProbe;
          if (!probe) throw new Error('No native input observer');
          const snapshot = await global.drashti.engine.snapshot();
          probe.state = structuredClone(snapshot.state);
          probe.rev = snapshot.rev;
          probe.baseRev = snapshot.rev;
          probe.presses = [];
          probe.acks = [];
          probe.selector = selector;
          return snapshot.rev;
        }, action.selector);
        const button = win.locator(action.selector).first();
        await expect(button).toBeEnabled();
        // Two trusted clicks, without waiting for the first command or any visual animation to finish. A double click on
        // Clear all is one press by design (operator/live/LayerBar.tsx): Put it back is pressed there as a click of its own.
        if (action.name === 'Clear all then Put it back') {
          const box = await button.boundingBox();
          if (!box) throw new Error('Clear all must be on screen');
          await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          for (const _ of [1, 2]) {
            await win.mouse.down();
            await win.mouse.up();
          }
        } else await button.dblclick({ delay: 10 });
        await expect
          .poll(() =>
            operator.evaluate(() => (globalThis as unknown as InputGlobals).a30PressProbe?.acks.length ?? 0),
          )
          .toBe(2);
        const observed = await win.evaluate(() => {
          const probe = (globalThis as unknown as InputGlobals).a30PressProbe;
          if (!probe) throw new Error('No native input observer');
          probe.selector = '';
          return { presses: probe.presses, acks: probe.acks };
        });
        expect(observed.presses).toHaveLength(2);
        expect(observed.presses.every((press) => press.trusted)).toBe(true);
        const [firstPress, secondPress] = observed.presses;
        if (!firstPress || !secondPress) throw new Error('Both native rapid presses must be recorded');
        expect(secondPress.at - firstPress.at, 'the second real press is genuinely rapid').toBeLessThan(100);
        expect(
          observed.acks.map((ack) => ack.state),
          `${action.name}: both native state transitions`,
        ).toEqual(action.expected);
        expect(observed.acks.map((ack) => ack.rev)).toEqual([before + 1, before + 2]);
        await expect(hall.getByTestId('output-root')).toHaveAttribute('data-painted-rev', String(before + 2));
        await expect
          .poll(() =>
            program.evaluate(
              (revision) =>
                (globalThis as unknown as StreamGlobals).a30PressFrames?.some(
                  (frame) => frame.rev >= revision,
                ) ?? false,
              before + 2,
            ),
          )
          .toBe(true);
        const paints = await hall.evaluate(() => (globalThis as OutputGlobals).drashtiPaintLog ?? []);
        const frames = await stream.evaluate(
          () => (globalThis as unknown as StreamGlobals).a30PressFrames ?? [],
        );
        for (const [index, ack] of observed.acks.entries()) {
          const press = observed.presses[index];
          const paint = paints.find((entry) => entry.rev >= ack.rev);
          const frame = frames.find((entry) => entry.rev >= ack.rev);
          if (!press || !paint || !frame)
            throw new Error(`Missing native input/paint/frame evidence for revision ${ack.rev}`);
          // A later revision can legitimately share the first frame when two real commands coalesce.
          const sample: Sample = {
            action: action.name,
            round,
            press,
            ack,
            hall: paint,
            stream: frame,
            commandMs: ack.sentAt - press.at,
            acknowledgementMs: ack.receivedAt - press.at,
            hallPaintMs: paint.wallAt - press.at,
            streamObservedFrameMs: frame.at - press.at,
          };
          for (const value of [
            sample.commandMs,
            sample.acknowledgementMs,
            sample.hallPaintMs,
            sample.streamObservedFrameMs,
          ])
            expect(Number.isFinite(value)).toBe(true);
          if (round >= 0) samples.push(sample);
        }
      }
    expect(samples).toHaveLength(80);
    const summary = Object.fromEntries(
      actions.map(({ name }) => [
        name,
        Object.fromEntries(
          ['commandMs', 'acknowledgementMs', 'hallPaintMs', 'streamObservedFrameMs'].map((key) => {
            const values = samples
              .filter((sample) => sample.action === name)
              .map((sample) => sample[key as Metric]);
            return [
              key,
              {
                count: values.length,
                p50: quantile(values, 0.5),
                p95: quantile(values, 0.95),
                max: Math.max(...values),
              },
            ];
          }),
        ),
      ]),
    );
    const typedSummary = summary as Summary;
    const baselinePath = process.env['A30_PRESS_BASELINE'];
    const baseline = baselinePath
      ? (JSON.parse(readFileSync(baselinePath, 'utf8')) as { summary: Summary })
      : null;
    const comparison = baseline
      ? Object.fromEntries(
          Object.entries(typedSummary).map(([action, metrics]) => [
            action,
            Object.fromEntries(
              Object.entries(metrics).map(([metric, value]) => {
                const previous = baseline.summary[action]?.[metric as Metric];
                if (!previous) throw new Error(`Baseline lacks ${action}/${metric}`);
                return [metric, { p50Delta: value.p50 - previous.p50, p95Delta: value.p95 - previous.p95 }];
              }),
            ),
          ]),
        )
      : null;
    const report = {
      version: 1,
      label: process.env['A30_PRESS_LABEL'] ?? 'unlabelled',
      boundaries: {
        input: 'trusted native pointerdown event epoch',
        acknowledgement: 'passive native engine message received in operator',
        hall: 'native drashtiPaintLog wallAt first revision >= acknowledged revision',
        stream:
          'first rAF observing actual matching scene after passive revision; not encoder or physical-display acknowledgement',
      },
      summary,
      comparison,
      samples,
    };
    const path = test.info().outputPath('press-output-latency.json');
    writeFileSync(path, JSON.stringify(report, null, 2));
    const retained = process.env['A30_PRESS_OUTPUT'];
    if (retained) writeFileSync(retained, JSON.stringify(report, null, 2));
    reportWritten = true;
    await test.info().attach('press-output-latency', { path, contentType: 'application/json' });
    console.log(`PRESS_OUTPUT_BASELINE ${JSON.stringify({ label: report.label, summary, comparison })}`);
  } finally {
    if (!reportWritten) {
      const lastNative = win
        ? await win
            .evaluate(() => {
              const probe = (globalThis as unknown as InputGlobals).a30PressProbe;
              return probe
                ? { presses: probe.presses, acks: probe.acks, rev: probe.rev, selector: probe.selector }
                : null;
            })
            .catch((error: unknown) => ({ error: String(error) }))
        : null;
      const path = test.info().outputPath('press-output-partial.json');
      writeFileSync(path, JSON.stringify({ samples, lastNative }, null, 2));
      await test.info().attach('press-output-partial', { path, contentType: 'application/json' });
    }
    if (win) await win.evaluate(() => (globalThis as unknown as InputGlobals).a30PressProbe?.restore());
    if (stream) await stream.evaluate(() => (globalThis as unknown as StreamGlobals).a30PressFrameStop?.());
    await app.close();
  }
});
