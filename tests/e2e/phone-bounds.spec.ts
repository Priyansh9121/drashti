import { expect, test, type Page } from '@playwright/test';
import { device, networkOn, NETWORK_ENV, pairByQr } from './devices';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { inTime } from './in-time';
import { fromPage } from './phone-refuses';
import { phoneAsks } from './pro-phone';

/*
 * The phone tests' waits each have an end of their own (pairsafe27 858-A). phone-desktop.spec.ts:858 once ran into
 * its 240 s timeout on Windows with nothing named: the phone's page, the requests it makes and the window's calls
 * had no limit, so whichever step never ended held the test silently. Each row here makes one such step that cannot
 * end and asserts it fails by itself, in its own words, well inside the row's timeout: a pairing the pair page
 * refuses, a request nobody answers (from both helpers the phone tests ask through), a window call that never
 * settles, and an action on the phone's page that can never happen. Each is watched by an expect.poll of its own,
 * bounded well under the row's timeout, so a step that never ends fails there, by that assertion, and never at the
 * test's own timeout (which plain slowness could reach too). Placeholder names and an address that is never reached
 * only.
 */

/** How a call has ended so far, for an expect.poll: 'still waiting', 'answered', or its error's words. */
function ending(call: Promise<unknown>): () => string {
  let now = 'still waiting';
  void call.then(
    () => {
      now = 'answered';
    },
    (error: unknown) => {
      now = error instanceof Error ? error.message : String(error);
    },
  );
  return () => now;
}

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
      const refused = ending(pairByQr(phone.page, base, '000000', '/remote'));
      await expect
        .poll(refused, { message: 'a pairing the pair page refuses ends in its words', timeout: 30_000 })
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
    const asked = ending(phoneAsks(phone.page, 'GET', '/api/v1/state'));
    await expect
      .poll(asked, { message: 'a request nobody answers ends by its method and path', timeout: 30_000 })
      .toContain('GET /api/v1/state: no answer from Drashti in 15 s');
  } finally {
    await phone.close();
  }
});

test('a refused request asked from the phone’s page that is never answered fails by its method and path (fromPage)', async () => {
  test.setTimeout(60_000);
  const phone = await device('chromium');
  try {
    await neverAnswers(phone.page);
    const asked = ending(fromPage(phone.page, 'POST', '/api/v1/playlists/new', { name: 'Placeholder list' }));
    await expect
      .poll(asked, { message: 'an unanswered refused request ends by its method and path', timeout: 30_000 })
      .toContain('POST /api/v1/playlists/new: no answer from Drashti in 15 s');
  } finally {
    await phone.close();
  }
});

test('a window call that never settles fails by its name (inTime)', async () => {
  test.setTimeout(30_000);
  const called = ending(inTime('a placeholder call', new Promise<never>(() => undefined), 1000));
  await expect
    .poll(called, { message: 'a window call that never settles ends by its name', timeout: 10_000 })
    .toContain('a placeholder call: no answer in 1 s');
});

test('an action on the phone’s page that can never happen fails by Playwright’s own limit (device)', async () => {
  test.setTimeout(90_000);
  const phone = await device('chromium');
  try {
    await neverAnswers(phone.page);
    const clicked = ending(phone.page.locator('#placeholder-never-there').click());
    await expect
      .poll(clicked, { message: 'an impossible action ends by Playwright’s own limit', timeout: 45_000 })
      .toContain('Timeout 30000ms exceeded');
  } finally {
    await phone.close();
  }
});
