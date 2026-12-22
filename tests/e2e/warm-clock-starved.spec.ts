import type { BrowserWindow, Event as ElectronEvent } from 'electron';
import { expect, test, type Page } from '@playwright/test';
import { MOVEMENTS } from '../../src/shared/looks';
import { TRANSITION_KINDS } from '../../src/shared/model';
import { PHASE2_TRANSITIONS } from '../../src/shared/phase2-transition-registry';
import { isAddedTransition } from '../../src/shared/transition-registry';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { streamPage } from './stream-helpers';

interface StreamStarveState {
  pending: { tick: FrameRequestCallback; drew: boolean }[];
  initAt: number;
  readyAt?: number;
  blockedMs?: number;
  firstDuringAt?: number;
}
interface StarveMainHooks {
  receipts: { id: number; rate: number; blankLoadedAt: number; configuredAt: number; loadAt: number }[];
  reset: () => Promise<void>;
}

test('a stream throttled before navigation keeps every transition after a measured 7-second ready-to-commit starvation', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
    DRASHTI_TEST_GPU_SAID: 'late',
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
  });
  let capturedPage: Page | null = null;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await app.context().addInitScript(() => {
      if (!location.pathname.endsWith('/stream.html')) return;
      const state: StreamStarveState = { pending: [], initAt: Date.now() };
      (globalThis as { warmClockStarve?: StreamStarveState }).warmClockStarve = state;
      document.addEventListener('drashti-test-warm-up-before-frame', (event) => {
        const request = event as CustomEvent<{ tick: FrameRequestCallback; drew: boolean }>;
        const host = event.target;
        if (!(host instanceof HTMLElement) || !host.closest('[data-testid="program-root"]')) return;
        event.preventDefault();
        state.pending.push(request.detail);
      });
      new MutationObserver(() => {
        if (state.firstDuringAt !== undefined) return;
        const phase = document
          .querySelector('[data-testid="program-root"] [data-warm-up]')
          ?.getAttribute('data-warm-up');
        if (phase === 'during') state.firstDuringAt = Date.now();
      }).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-warm-up'],
      });
    });
    // Native CDP applies before loadFile/loadURL, not after a renderer has already begun warming.
    await app.evaluate(({ app: electron }) => {
      const hooks: StarveMainHooks = { receipts: [], reset: () => Promise.resolve() };
      const resets: (() => Promise<void>)[] = [];
      const handler = (_event: ElectronEvent, window: BrowserWindow) => {
        const loadFile = window.loadFile.bind(window),
          loadURL = window.loadURL.bind(window);
        let configured: Promise<void> | null = null;
        const prepare = (target: string) => {
          if (!/(?:\/|\\)stream\.html(?:\?|$)/u.test(target)) return Promise.resolve();
          configured ??= (async () => {
            // A new BrowserWindow has no renderer target yet. Initialize an inert document;
            // applying Emulation before any navigation can wait forever for that target.
            await loadURL('about:blank');
            const blankLoadedAt = Date.now();
            window.webContents.debugger.attach('1.3');
            await window.webContents.debugger.sendCommand('Emulation.setCPUThrottlingRate', { rate: 6 });
            hooks.receipts.push({
              id: window.webContents.id,
              rate: 6,
              blankLoadedAt,
              configuredAt: Date.now(),
              loadAt: 0,
            });
          })();
          return configured.then(() => {
            const receipt = hooks.receipts.find((entry) => entry.id === window.webContents.id);
            if (receipt?.loadAt === 0) receipt.loadAt = Date.now();
          });
        };
        window.loadFile = async (file, options) => {
          await prepare(file);
          await loadFile(file, options);
        };
        window.loadURL = async (url, options) => {
          await prepare(url);
          await loadURL(url, options);
        };
        resets.push(async () => {
          window.loadFile = loadFile;
          window.loadURL = loadURL;
          if (!window.isDestroyed() && window.webContents.debugger.isAttached()) {
            let timeout: ReturnType<typeof setTimeout> | undefined;
            try {
              await Promise.race([
                window.webContents.debugger.sendCommand('Emulation.setCPUThrottlingRate', { rate: 1 }),
                new Promise<never>((_resolve, reject) => {
                  timeout = setTimeout(() => reject(new Error('CDP throttle reset timed out')), 5000);
                }),
              ]);
            } finally {
              if (timeout) clearTimeout(timeout);
              if (!window.isDestroyed() && window.webContents.debugger.isAttached())
                window.webContents.debugger.detach();
            }
          }
        });
      };
      electron.on('browser-window-created', handler);
      hooks.reset = async () => {
        electron.removeListener('browser-window-created', handler);
        await Promise.all(resets.map((reset) => reset()));
      };
      (globalThis as { warmClockStarveHooks?: StarveMainHooks }).warmClockStarveHooks = hooks;
    });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
    await win.getByTestId('open-stream').click();
    const program = await streamPage(app);
    capturedPage = program;
    await expect
      .poll(
        () =>
          program.evaluate(
            () =>
              (globalThis as { warmClockStarve?: StreamStarveState }).warmClockStarve?.pending.length ?? 0,
          ),
        { timeout: 30_000, message: 'first before frame gated under CPU throttle' },
      )
      .toBeGreaterThan(0);
    const native = await app.browserWindow(program);
    const targetId = await native.evaluate((window: BrowserWindow) => window.webContents.id);
    const receipt = await app.evaluate(
      (_electron, id) =>
        (globalThis as { warmClockStarveHooks?: StarveMainHooks }).warmClockStarveHooks?.receipts.find(
          (entry) => entry.id === id,
        ),
      targetId,
    );
    expect(receipt?.rate).toBe(6);
    expect(receipt?.configuredAt).toBeGreaterThanOrEqual(receipt?.blankLoadedAt ?? Infinity);
    expect(receipt?.loadAt).toBeGreaterThanOrEqual(receipt?.configuredAt ?? Infinity);
    await program.evaluate(() => {
      const state = (globalThis as { warmClockStarve?: StreamStarveState }).warmClockStarve;
      const first = state?.pending.shift();
      if (!first || first.drew) throw new Error('The first before frame must still be gated');
      first.tick(performance.now());
    });
    await program.evaluate(() => {
      const state = (globalThis as { warmClockStarve?: StreamStarveState }).warmClockStarve;
      const ready = state?.pending.shift();
      if (!state || !ready?.drew)
        throw new Error('The final before frame must call the production ready callback');
      state.readyAt = Date.now();
      ready.tick(performance.now());
      const from = performance.now();
      // Deliberate no-yield after ready/setStep, before React can commit. CPU rate alone is not proof of seven seconds.
      while (performance.now() - from < 7050) {
        /* starve this owned test renderer */
      }
      state.blockedMs = performance.now() - from;
    });
    await expect(program.locator('[data-testid="program-root"] [data-warm-up="during"]')).toHaveCount(1, {
      timeout: 30_000,
    });
    const evidence = await program.evaluate(() => {
      const state = (globalThis as { warmClockStarve?: StreamStarveState }).warmClockStarve;
      const tree = document.querySelector('[data-testid="program-root"] [data-warm-up]')?.shadowRoot;
      return {
        initAt: state?.initAt,
        readyAt: state?.readyAt,
        blockedMs: state?.blockedMs,
        firstDuringAt: state?.firstDuringAt,
        scenes: [...(tree?.querySelectorAll<HTMLElement>('[data-warm-scene]') ?? [])].map((scene) => ({
          key: scene.dataset['warmScene'],
          kind: scene.querySelector<HTMLElement>('[data-layer="slide"]')?.dataset['transition'] ?? '',
          fade: scene.querySelector<HTMLElement>('[data-layer="slide"]')?.dataset['fade'] ?? null,
        })),
      };
    });
    await test.info().attach('warm-clock-starvation', {
      body: Buffer.from(JSON.stringify({ receipt, ...evidence })),
      contentType: 'application/json',
    });
    expect(evidence.blockedMs).toBeGreaterThan(7000);
    expect((evidence.firstDuringAt ?? 0) - (evidence.readyAt ?? Infinity)).toBeGreaterThan(7000);
    expect(evidence.initAt).toBeGreaterThanOrEqual(receipt?.configuredAt ?? Infinity);
    for (const movement of MOVEMENTS)
      for (const kind of TRANSITION_KINDS.filter((entry) => entry !== 'cut')) {
        const scene = evidence.scenes.find((entry) => entry.key === `${kind}/${movement}`);
        expect(scene, `${kind}/${movement} is present`).toBeDefined();
        expect(scene?.fade, `${kind}/${movement} keeps its actual data-fade after starvation`).not.toBeNull();
        const phase2 = PHASE2_TRANSITIONS.find((entry) => entry.kind === kind);
        // The late GPU result has not been delivered yet: Program's context is still GPU-eligible.
        // Match drawnAs(..., true), including active shader/scene kinds, until say() below.
        const calmSafe = phase2 && 'calmSafe' in phase2 && phase2.calmSafe;
        const fallback =
          isAddedTransition(kind) && movement === 'calm' && phase2?.tier !== 'standard' && !calmSafe;
        if (fallback) {
          expect(scene?.kind, `${kind}/${movement} draws the established 500ms fallback to completion`).toBe(
            '',
          );
          expect(Number(scene?.fade)).toBe(1);
        } else {
          expect(scene?.kind).toBe(kind === 'refrain-hold' ? 'focus-pull' : kind);
          expect(Number(scene?.fade), `${kind}/${movement} is still part-way`).toBeGreaterThan(0.3);
          expect(Number(scene?.fade), `${kind}/${movement} has not finished`).toBeLessThan(0.7);
        }
      }
    await program.evaluate(() => {
      const times: string[] = [];
      (globalThis as { starveTimerTimes?: string[] }).starveTimerTimes = times;
      new MutationObserver(() => {
        const shown = document
          .querySelector('[data-testid="program-root"] [data-testid="audience-timer-time"]')
          ?.getAttribute('data-time');
        if (shown && times.at(-1) !== shown) times.push(shown);
      }).observe(document.documentElement, { subtree: true, attributes: true, childList: true });
    });
    const timerStartedAt = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const timer = await d.timers.create({
        name: 'Placeholder starved countdown',
        kind: 'countdown',
        durationMs: 60_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!timer.ok) throw new Error(timer.message);
      await d.engine.dispatch({ type: 'startTimer', timerId: timer.id });
      await d.engine.dispatch({ type: 'showAudienceTimer', timerId: timer.id });
      return Date.now();
    });
    await expect
      .poll(() => win.evaluate(() => Date.now()), { intervals: [250] })
      .toBeGreaterThan(timerStartedAt + 3000);
    expect(
      await app.evaluate(() => {
        const say = (globalThis as { drashtiTestGpuSaid?: () => void }).drashtiTestGpuSaid;
        if (!say) return false;
        say();
        return true;
      }),
    ).toBe(true);
    await expect(program.getByTestId('program-root')).toHaveAttribute('data-warm-up', 'skipped', {
      timeout: 30_000,
    });
    await expect(program.locator('[data-testid="program-root"] [data-warm-up]')).toHaveCount(0);
    const timer = program.getByTestId('audience-timer-time');
    await expect(timer).toHaveCount(1, { timeout: 20_000 });
    const seconds = (time: string) =>
      time
        .split(':')
        .map(Number)
        .reduce((sum, part) => sum * 60 + part, 0);
    const shown = await program.evaluate(
      () => (globalThis as { starveTimerTimes?: string[] }).starveTimerTimes ?? [],
    );
    await test.info().attach('warm-clock-resumed-timer', {
      body: Buffer.from(JSON.stringify({ timerStartedAt, shown })),
      contentType: 'application/json',
    });
    expect(shown.length, 'the first native timer value is retained').toBeGreaterThan(0);
    expect(
      seconds(shown[0] ?? ''),
      'same NG-1 elapsed first value after cutting warm-up',
    ).toBeLessThanOrEqual(57);
    const initial = seconds((await timer.getAttribute('data-time')) ?? 'Infinity');
    await expect
      .poll(async () => seconds((await timer.getAttribute('data-time')) ?? 'Infinity'), { timeout: 10_000 })
      .toBeLessThan(initial);
  } finally {
    try {
      const pageEvidence = capturedPage
        ? await capturedPage
            .evaluate(() => {
              const state = (globalThis as { warmClockStarve?: StreamStarveState }).warmClockStarve;
              return {
                initAt: state?.initAt,
                readyAt: state?.readyAt,
                blockedMs: state?.blockedMs,
                firstDuringAt: state?.firstDuringAt,
                queued: state?.pending.map((entry) => entry.drew),
                phase: document
                  .querySelector('[data-testid="program-root"] [data-warm-up]')
                  ?.getAttribute('data-warm-up'),
                timerTimes: (globalThis as { starveTimerTimes?: string[] }).starveTimerTimes,
              };
            })
            .catch((error: unknown) => ({ unavailable: String(error) }))
        : { unavailable: 'stream page not obtained' };
      const mainEvidence = await app
        .evaluate(
          () =>
            (globalThis as { warmClockStarveHooks?: StarveMainHooks }).warmClockStarveHooks?.receipts ?? [],
        )
        .catch((error: unknown) => ({ unavailable: String(error) }));
      await test.info().attach('warm-clock-starvation-final', {
        body: Buffer.from(JSON.stringify({ pageEvidence, mainEvidence })),
        contentType: 'application/json',
      });
    } catch (error) {
      console.warn('WARM-CLOCK-EVIDENCE unavailable', String(error));
    }
    try {
      await app.evaluate(async () => {
        await (globalThis as { warmClockStarveHooks?: StarveMainHooks }).warmClockStarveHooks?.reset();
      });
    } finally {
      await app.close();
    }
  }
});
