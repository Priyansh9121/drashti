import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { logLines } from './log-lines';

/*
 * A warm-up's cap never ends it unpainted (sc-warm; render/WarmUp.tsx finish). Since E188 a warm-up's scenes go in,
 * and turn part-way, a few at a time at its page's idle moments, unpainted meanwhile; on a loaded computer its cap came
 * first, and the GPU made what it never drew on air instead, at the first Take of each kind (sc-takeover's hall chain:
 * frames of up to 3 s with no script). Now, come while its scenes still go in or turn, the rest goes in and turns at
 * once, and its frames are drawn once each; only their wait to come on time is cut short. On every page that warms up
 * as it slices: a hall screen, the stream page and the LIVE picture.
 * Here its idle moments never come: its page never answers the warm-up's own idle requests (those that wait at most
 * WARM_UP_SLICE_WAIT_MS, 100 ms; no other idle request of the app waits 100 ms). Main is told there is a chip (as CI's
 * Mac says), so every warm-up runs. Main's log says a hall screen's took that path, on a line of its own after its end.
 */

const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const OUTPUT = '[data-testid="output-root"]';
const STREAM = '[data-testid="program-root"]';
const LIVE = '[data-testid="live-preview"]';

interface Seen {
  /** Its warm-up's steps, in order, as its element said them. */
  steps: string[];
  /** Whether it said the rest of it was drawn at once, at its cap. */
  atOnce: boolean;
  /** Frames drawn while it drew part-way ('during'). */
  partWay: number;
}

/** Every page made from now on: its warm-up's idle moments never come, and what its warm-up did is kept. */
async function idleMomentsNeverCome(app: ElectronApplication): Promise<void> {
  await app.context().addInitScript(() => {
    const HOSTS = [
      '[data-testid="output-root"] [data-warm-up]',
      '[data-testid="program-root"] [data-warm-up]',
      '[data-testid="live-preview"] [data-warm-up]',
    ].join(', ');
    const own = window.requestIdleCallback.bind(window);
    // The warm-up's own (WARM_UP_SLICE_WAIT_MS): never answered.
    window.requestIdleCallback = (callback, options) =>
      options?.timeout === 100 ? 0 : own(callback, options);
    const seen = { steps: [] as string[], atOnce: false, partWay: 0 };
    (globalThis as { warmSeen?: typeof seen }).warmSeen = seen;
    const add = (step: string | null) => {
      if (step && seen.steps[seen.steps.length - 1] !== step) seen.steps.push(step);
    };
    let counting = false;
    const count = () => {
      if (document.querySelector(HOSTS)?.getAttribute('data-warm-up') !== 'during') {
        counting = false;
        return;
      }
      seen.partWay += 1;
      requestAnimationFrame(count);
    };
    new MutationObserver((records) => {
      for (const r of records) {
        if (
          r.type === 'attributes' &&
          r.attributeName === 'data-warm-up' &&
          (r.target as Element).matches(HOSTS)
        )
          add(r.oldValue);
        if (r.type === 'childList')
          for (const node of r.addedNodes) {
            if (!(node instanceof Element)) continue;
            const host = node.matches(HOSTS) ? node : node.querySelector(HOSTS);
            if (host) add(host.getAttribute('data-warm-up'));
          }
      }
      const host = document.querySelector(HOSTS);
      if (!host) return;
      add(host.getAttribute('data-warm-up'));
      if (host.getAttribute('data-warm-up-rest') === 'at-once') seen.atOnce = true;
      if (host.getAttribute('data-warm-up') === 'during' && !counting) {
        counting = true;
        requestAnimationFrame(count);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['data-warm-up', 'data-warm-up-rest'],
    });
  });
}

const seenOf = (page: Page) =>
  page.evaluate(
    () => (globalThis as { warmSeen?: Seen }).warmSeen ?? { steps: [], atOnce: false, partWay: 0 },
  );

/** Its scenes put in, drawn whole, then part-way, for frames, before it let go: painted before the show was drawn. */
function paintedEverything(what: string, seen: Seen): void {
  const at = (step: string) => seen.steps.indexOf(step);
  expect(at('mounting'), `${what}: its scenes went in (${seen.steps.join(' → ')})`).toBeGreaterThanOrEqual(0);
  expect(at('before'), `${what}: drawn whole after they went in (${seen.steps.join(' → ')})`).toBeGreaterThan(
    at('mounting'),
  );
  expect(
    at('during'),
    `${what}: drawn part-way, all of it turned (${seen.steps.join(' → ')})`,
  ).toBeGreaterThan(at('before'));
  expect(at('settle'), `${what}: let go after that (${seen.steps.join(' → ')})`).toBeGreaterThan(
    at('during'),
  );
  expect(seen.partWay, `${what}: frames drawn part-way`).toBeGreaterThanOrEqual(2);
  expect(seen.atOnce, `${what}: the rest of it drawn at once, at its cap`).toBe(true);
}

test('a hall screen whose warm-up’s idle moments never come still paints every scene part-way before it draws the show', async () => {
  test.setTimeout(150_000);
  const { app, userData } = await launchApp({ ...WITH_A_CHIP, DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    await idleMomentsNeverCome(app);
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expect(out.locator(OUTPUT)).toHaveAttribute('data-warm-up', 'done', { timeout: 60_000 });
    paintedEverything('a hall screen', await seenOf(out));
    // Main's log: its end as ever (at its longest), then which path it took.
    await expect
      .poll(
        () =>
          logLines(userData).filter((line) =>
            /Warm-up of output ".+": stopped at its longest, \d+\.\d s$/u.test(line),
          ),
        {
          timeout: 15_000,
        },
      )
      .toHaveLength(1);
    expect(
      logLines(userData).filter((line) =>
        /At its longest, output ".+" drew the rest of its warm-up at once, then its frames, before the show$/u.test(
          line,
        ),
      ),
      'Main’s log: the rest of it drawn at once',
    ).toHaveLength(1);
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('the stream page whose warm-up’s idle moments never come still paints every scene part-way before it draws the show', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    await idleMomentsNeverCome(app);
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.getByTestId('open-stream').click();
    const isStream = (p: Page) => p.url().includes('stream.html');
    const program =
      app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream }));
    await expect(program.locator(STREAM)).toHaveAttribute('data-warm-up', 'done', { timeout: 60_000 });
    paintedEverything('the stream page', await seenOf(program));
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('the LIVE picture whose warm-up’s idle moments never come still paints every scene part-way before it draws the show', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp(WITH_A_CHIP);
  try {
    await idleMomentsNeverCome(app);
    const win = await operatorPage(app);
    // Its warm-up begins with the window: the script is in before this document's.
    await win.reload();
    await operatorReady(win);
    // Its warm-up seen, then over (one that never drew anything has no last step: it lets go at once).
    await expect.poll(async () => (await seenOf(win)).steps.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(win.locator(`${LIVE} [data-warm-up]`)).toHaveCount(0, { timeout: 60_000 });
    paintedEverything('the LIVE picture', await seenOf(win));
  } finally {
    await app.close().catch(() => undefined);
  }
});
