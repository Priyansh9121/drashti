import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, setUpScreen } from './helpers';

/*
 * sc-warm (alpha.29, E188 and warm-up-backgrounds:81): how long each page's GPU warm-up takes as Drashti starts, on a
 * slower computer: the LIVE picture's, a hall screen's and the stream page's (render/WarmUp.tsx), each page's main thread
 * slowed by CPU throttling from as soon as its window is there. Opt-in only (tests/ui29-sc-warm-speed.playwright.config.ts),
 * never part of the default run; it asserts nothing about timing. It writes each page's warm-up marks (from its own
 * start: when its drawing began, each slice, how it ended) to a JSON file per start.
 * Environment: WSPEED_OUT (folder), WSPEED_LABEL (this build's name), WSPEED_CPU (comma list, default 4), WSPEED_REPS,
 * WSPEED_STARTS (comma list of hall and stream; default both), WSPEED_ARGS (Chromium switches, spaced).
 */

const OUT = process.env['WSPEED_OUT'] ?? join(tmpdir(), 'sc-warm-speed');
const LABEL = process.env['WSPEED_LABEL'] ?? 'build';
const CPUS = (process.env['WSPEED_CPU'] ?? '4').split(',').map(Number);
const REPS = Number(process.env['WSPEED_REPS'] ?? '1');
const STARTS = (process.env['WSPEED_STARTS'] ?? 'hall,stream').split(',') as ('hall' | 'stream')[];
const ARGS = (process.env['WSPEED_ARGS'] ?? '').split(' ').filter(Boolean);
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

type WarmPageName = 'live' | 'output' | 'stream';

const isOutput = (p: Page) =>
  p.url().includes('output.html') &&
  !p.url().includes('identify=') &&
  !p.url().includes('stagePreview=') &&
  !p.url().includes('liveCopy=');

async function slow(app: ElectronApplication, page: Page, cpu: number): Promise<number> {
  const cdp = await app.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  return page.evaluate(() => performance.now());
}

/** The page's warm-up marks, from its own start, once its warm-up has ended (or 90 s: its own limits are 14 s). */
async function warmUpOf(page: Page, name: WarmPageName) {
  const mark = `drashti-warm-up:${name}`;
  await expect
    .poll(() => page.evaluate((m) => performance.getEntriesByName(`${m}-end`).length, mark), {
      timeout: 90_000,
      intervals: [250],
    })
    .toBeGreaterThan(0);
  return page.evaluate((m) => {
    const all = performance.getEntriesByType('mark').filter((e) => e.name.startsWith(m));
    const at = (n: string) => all.find((e) => e.name === n)?.startTime ?? null;
    const ended = all.find((e) => /-(cap|unseen|error|cut)$/u.test(e.name));
    return {
      began: at(m),
      ended: at(`${m}-end`),
      how: ended ? ended.name.slice(m.length + 1) : 'drawn',
      slices: all.filter((e) => e.name === `${m}-slice`).length,
      lastSlice: all.filter((e) => e.name === `${m}-slice`).at(-1)?.startTime ?? null,
      turns: all.filter((e) => e.name === `${m}-turn`).length,
      turned: at(`${m}-turned`),
      seen: document.visibilityState,
    };
  }, mark);
}

/** One start's rows, written as each page's warm-up ends (a page that never ends leaves the others'). */
function rows(cpu: number, rep: number, start: string) {
  const row: Record<string, unknown> = { label: LABEL, cpu, rep, start };
  return (page: WarmPageName, warm: object) => {
    row[page] = warm;
    writeFileSync(
      join(OUT, `${LABEL}--c${String(cpu)}--${String(rep)}--${start}.json`),
      JSON.stringify(row, null, 1),
    );
  };
}

for (const cpu of CPUS)
  test(`warm-ups at ${String(cpu)}x (${LABEL})`, async () => {
    test.setTimeout(REPS * 420_000);
    mkdirSync(OUT, { recursive: true });
    for (let rep = 0; rep < REPS; rep++) {
      // Two starts: the LIVE picture's and a hall screen's; then the LIVE picture's and the stream page's alone (with a
      // hall screen warmed at this start, the stream page has none of its own: main/stream/stream-warm.ts).
      for (const start of STARTS) {
        const { app } = await launchApp(
          {
            ...WITH_A_CHIP,
            DRASHTI_WINDOWED_OUTPUTS: '1',
            DRASHTI_TEST_FAKE_DEVICES: '1',
          },
          undefined,
          {},
          ARGS,
        );
        const put = rows(cpu, rep, start);
        try {
          const win = await operatorPage(app);
          const liveSlowedAt = await slow(app, win, cpu);
          await operatorReady(win);
          put('live', { ...(await warmUpOf(win, 'live')), slowedAt: liveSlowedAt });
          if (start === 'hall') {
            // A hall screen: its window slowed as soon as it is there.
            const outputComing = app.waitForEvent('window', { predicate: isOutput });
            await setUpScreen(win);
            const out = await outputComing;
            const outSlowedAt = await slow(app, out, cpu);
            put('output', { ...(await warmUpOf(out, 'output')), slowedAt: outSlowedAt });
          } else {
            // The stream's page, the same.
            const streamComing = app.waitForEvent('window', {
              predicate: (p) => p.url().includes('stream.html'),
            });
            await win.getByTestId('open-stream').click();
            const program = await streamComing;
            const streamSlowedAt = await slow(app, program, cpu);
            put('stream', { ...(await warmUpOf(program, 'stream')), slowedAt: streamSlowedAt });
          }
        } finally {
          await app.close();
        }
      }
    }
  });
