import { expect, test, type Page } from '@playwright/test';
import { device, networkOn, NETWORK_ENV, pairByQr, PHONE } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { inTime } from '../helpers/in-time';
import { fromPage } from '../helpers/shows/phone-refuses';
import { phoneAsks } from '../helpers/shows/pro-phone';

/*
 * The phone tests' waits each have an end of their own (pairsafe27 858-A). phone-desktop.spec.ts:858 once ran into
 * its 240 s timeout on Windows with nothing named: the phone's page, the requests it makes and the window's calls
 * had no limit, so whichever step never ended held the test silently. Each row here makes one such step that cannot
 * end and asserts it fails by itself, in its own words, well inside the row's timeout: a pairing the pair page
 * refuses, a request nobody answers (from both helpers the phone tests ask through), a window call that never
 * settles, and an action on the phone's page that can never happen. Each is watched by an expect.poll of its own,
 * bounded well under the row's timeout, so a step that never ends fails there, by that assertion, and never at the
 * test's own timeout (which plain slowness could reach too). Each step's own end is short here (the helpers take it;
 * their 15 s and 30 s stay for every other test), at most a third of its poll's, so the poll is never what a slow run
 * meets first; each row prints how long its step took (PHONE_BOUNDS). Placeholder names and an address that is never
 * reached only.
 */

/** A request's own end in these rows, an action's on the phone's page, and the poll that watches each. */
const ASK_MS = 2_000;
const ACTION_MS = 3_000;
const POLL_MS = 30_000;

/** Row 5's words: the click's own end and its target (Playwright's call log), so no other step's end can stand in. */
const CLICK_ENDED = new RegExp(
  `^locator\\.click: Timeout ${ACTION_MS}ms exceeded\\.[\\s\\S]*waiting for locator\\('#placeholder-never-there'\\)`,
);

/** The step a row watches: when it started and ended, and what its poll last saw and when (printed after the row). */
let watched:
  { row: string; poll: number; started: number; ended?: number; looked?: number; saw?: string } | undefined;

/** How `row`'s call has ended so far, for a poll of `poll` ms: 'still waiting', 'answered', or its error's words. */
function ending(row: string, call: Promise<unknown>, poll: number): () => string {
  const watch: NonNullable<typeof watched> = { row, poll, started: Date.now() };
  watched = watch;
  let now = 'still waiting';
  void call.then(
    () => {
      watch.ended = Date.now();
      now = 'answered';
    },
    (error: unknown) => {
      watch.ended = Date.now();
      now = error instanceof Error ? error.message : String(error);
    },
  );
  return () => {
    watch.looked = Date.now();
    watch.saw = now;
    return now;
  };
}

// Each row's time from its call to its end, against its poll's timeout (a test-only line in the job's log), as its poll
// last saw it: a step the row's own clean-up ends after its poll has given up still reads as waiting.
test.afterEach(() => {
  if (!watched) return;
  const { row, poll, started, ended, looked, saw } = watched;
  const took =
    saw === 'still waiting' || ended === undefined
      ? `still waiting after ${(looked ?? Date.now()) - started}`
      : `ended after ${ended - started}`;
  console.log(`PHONE_BOUNDS ${row}: ${took} ms (poll ${poll} ms)`);
  watched = undefined;
});

/** A page at an address that answers its page and never anything else, so each request from it waits for ever. */
async function neverAnswers(page: Page): Promise<void> {
  await page.route('http://placeholder.test/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/')
      await route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Placeholder</title><p>Placeholder</p>',
      });
    // Anything else: never fulfilled, continued or aborted.
  });
  await page.goto('http://placeholder.test/');
}

test('a pairing the pair page refuses fails at once in the page’s own words, not at the test’s timeout', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { base } = await networkOn(win);
    const phone = await device('chromium');
    try {
      // No pairing is offered, so any code is wrong.
      const refused = ending('pairByQr', pairByQr(phone.page, base, '000000', '/remote'), POLL_MS);
      await expect
        .poll(refused, { message: 'a pairing the pair page refuses ends in its words', timeout: POLL_MS })
        .toContain('Pairing was refused: That code is wrong or has expired. Ask the operator for a new one.');
    } finally {
      await phone.close();
    }
  } finally {
    await app.close();
  }
});

test('a request from the phone’s page that is never answered fails by its method and path (phoneAsks)', async () => {
  test.setTimeout(60_000);
  const phone = await device('chromium');
  try {
    await neverAnswers(phone.page);
    const call = phoneAsks(phone.page, 'GET', '/api/v1/state', undefined, ASK_MS);
    const asked = ending('phoneAsks', call, POLL_MS);
    await expect
      .poll(asked, { message: 'a request nobody answers ends by its method and path', timeout: POLL_MS })
      .toContain(`GET /api/v1/state: no answer from Drashti in ${ASK_MS / 1000} s`);
  } finally {
    await phone.close();
  }
});

test('a refused request asked from the phone’s page that is never answered fails by its method and path (fromPage)', async () => {
  test.setTimeout(60_000);
  const phone = await device('chromium');
  try {
    await neverAnswers(phone.page);
    const call = fromPage(phone.page, 'POST', '/api/v1/playlists/new', { name: 'Placeholder list' }, ASK_MS);
    const asked = ending('fromPage', call, POLL_MS);
    await expect
      .poll(asked, { message: 'an unanswered refused request ends by its method and path', timeout: POLL_MS })
      .toContain(`POST /api/v1/playlists/new: no answer from Drashti in ${ASK_MS / 1000} s`);
  } finally {
    await phone.close();
  }
});

test('a window call that never settles fails by its name (inTime)', async () => {
  test.setTimeout(30_000);
  const never = new Promise<never>(() => undefined);
  const called = ending('inTime', inTime('a placeholder call', never, 1000), 10_000);
  await expect
    .poll(called, { message: 'a window call that never settles ends by its name', timeout: 10_000 })
    .toContain('a placeholder call: no answer in 1 s');
});

test('an action on the phone’s page that can never happen fails by Playwright’s own limit (device)', async () => {
  test.setTimeout(90_000);
  // Only the click has the short end (navigations keep their 30 s), and the words name the click and its target.
  const phone = await device('chromium', PHONE.chromium, ACTION_MS);
  try {
    await neverAnswers(phone.page);
    const clicked = ending('device', phone.page.locator('#placeholder-never-there').click(), POLL_MS);
    await expect
      .poll(clicked, { message: 'an impossible action ends by Playwright’s own limit', timeout: POLL_MS })
      .toMatch(CLICK_ENDED);
  } finally {
    await phone.close();
  }
});
