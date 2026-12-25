import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  device,
  type Engine,
  networkOn,
  NETWORK_ENV,
  pairByQr,
  pairingCode,
  TABLET,
} from '../helpers/shows/devices';
import { expectFits } from '../helpers/seeing/fit';
import { holdTo, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Pairing phones through the operator window's Network panel: by the QR
 * code's address (Chrome on Android) and by typing the code (Safari on an
 * iPhone); a code works once; a wrong one is refused; Remove cuts a device
 * off. Codes and tokens are made at run time and never printed.
 */

test('the Network panel turns it on, pairs a phone by QR code and another by typing the code, and removes one', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);

  // On from the panel, which then shows the address and offers pairing.
  await win.getByTestId('open-network').click();
  const panel = win.getByTestId('network-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('network-state')).toContainText('Off');
  const { base } = await networkOn(win);
  await expect(win.getByTestId('network-badge')).toHaveText(/Network on · 0 devices/u);
  // A Remote or a Stage display to pair, and no Announcements: its pairing, its poster, its top-bar button and its
  // phone page were taken out after alpha.25.
  await expect(panel.getByTestId('pair-stage')).toBeVisible();
  await expect(panel.getByTestId('pair-announcements')).toHaveCount(0);
  await expect(panel.getByTestId('make-poster')).toHaveCount(0);
  await expect(win.getByTestId('open-announcements')).toHaveCount(0);
  // An old poster's link: one line saying announcements are gone, as 410 Gone (owner item 5, N13).
  const gone = await fetch(`${base}/announce`);
  expect(gone.status).toBe(410);
  expect(await gone.text()).toContain('<p>Announcements from phones are no longer part of Drashti.</p>');
  await panel.getByTestId('pair-name').fill('Placeholder phone');
  await panel.getByTestId('pair-remote').click();
  await expect(panel.getByTestId('pairing-offer')).toBeVisible();
  await expect(panel.getByTestId('qr-code')).toBeVisible();
  await expectFits(panel, 'the Network panel with a pairing code at 1280 x 720');
  await expectNoSeriousA11yIssues(win, 'the Network panel with a pairing code');
  const code = (await panel.getByTestId('pairing-code').innerText()).replace(/\s/gu, '');

  // A phone pairs by the QR code's address: the code leaves the address at once.
  const android = await device('chromium');
  try {
    await pairByQr(android.page, base, code, '/remote');
    expect(android.page.url()).not.toContain(code);
    const kept = await android.page.evaluate(() => localStorage.getItem('drashti.device') ?? '');
    expect(JSON.parse(kept)).toMatchObject({ name: 'Placeholder phone', kind: 'remote' });
    await expect(panel.getByTestId('device-row')).toHaveCount(1);
    await expect(panel.getByTestId('device-row')).toContainText('Placeholder phone');
    // The same code does not pair a second device.
    const again = await device('webkit');
    await again.page.goto(`${base}/pair`);
    await again.page.getByTestId('pair-code').fill(code);

    await expect(again.page.getByRole('alert')).toContainText('wrong or has expired');
    await again.close();
  } finally {
    await android.close();
  }

  // An iPhone pairs on the last digit of a newly typed code (alpha.30).
  await panel.getByTestId('pair-stage').click();
  const typed = (await panel.getByTestId('pairing-code').innerText()).replace(/\s/gu, '');
  const iphone = await device('webkit');
  try {
    await iphone.page.goto(`${base}/pair`);
    await expectNoSeriousA11yIssues(iphone.page, 'the pairing page on an iPhone');
    await iphone.page.setViewportSize({ width: 375, height: 812 });
    await expectNoSeriousA11yIssues(iphone.page, 'the pairing page at 375 x 812');
    const ipad = await device('webkit', TABLET);
    try {
      await ipad.page.goto(`${base}/pair`);
      await expect(ipad.page.getByTestId('pair-page')).toBeVisible();
      await expectNoSeriousA11yIssues(ipad.page, 'the pairing page on a tablet');
    } finally {
      await ipad.close();
    }
    await iphone.page.getByTestId('pair-code').fill(`${typed.slice(0, 3)} ${typed.slice(3)}`);

    await iphone.page.waitForURL(`${base}/stage`);
    await expect(panel.getByTestId('device-row')).toHaveCount(2);
  } finally {
    await iphone.close();
  }

  // Remove asks first, then the device is gone (and cut off: network.spec checks its feed and token).
  const row = panel.getByTestId('device-row').filter({ hasText: 'Placeholder phone' });
  await row.getByTestId('remove-device').click();
  await holdTo(win.getByTestId('remove-device-confirm'), 'remove');
  await expect(panel.getByTestId('device-row')).toHaveCount(1);
  await app.close();
});

/**
 * Where a pairing offer and its code are as each new code first shows, in px from the top of the Phones panel's
 * scroll box (the nearest box around the offer that scrolls up and down), with that box's height and scroll, and
 * the panel's own top.
 */
interface Sight {
  code: [number, number];
  offer: [number, number];
  box: number;
  safeBox: number;
  scrollTop: number;
  panelTop: number;
}
type Sights = typeof globalThis & { pairingSights?: Sight[] };

/**
 * Notes each new pairing code where it is as it first shows: in a MutationObserver's callback, so in the same task as
 * React puts it in the page, before a frame is drawn. A smooth scroll, or one a frame later, has not moved it there.
 * The codes are only compared, never kept.
 */
async function watchSights(panel: Locator): Promise<void> {
  await panel.evaluate((root) => {
    const sights: Sight[] = [];
    (globalThis as Sights).pairingSights = sights;
    let last: string | null = null;
    new MutationObserver(() => {
      const code = root.querySelector('[data-testid="pairing-code"]');
      const offer = root.querySelector('[data-testid="pairing-offer"]');
      if (!code || !offer || code.textContent === last) return;
      last = code.textContent;
      let box = offer.parentElement;
      while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box) return;
      const top = box.getBoundingClientRect().top + box.clientTop;
      const at = (e: Element): [number, number] => {
        const r = e.getBoundingClientRect();
        return [r.top - top, r.bottom - top];
      };
      sights.push({
        code: at(code),
        offer: at(offer),
        box: box.clientHeight,
        safeBox: box.clientHeight - (parseFloat(getComputedStyle(box).scrollPaddingBottom) || 0),
        scrollTop: box.scrollTop,
        panelTop: root.getBoundingClientRect().top,
      });
    }).observe(root, { childList: true, subtree: true, characterData: true });
  });
}

/** The `n`th code's sight (from 1), once it has shown. */
async function sight(win: Page, n: number): Promise<Sight> {
  await expect
    .poll(() => win.evaluate(() => (globalThis as Sights).pairingSights?.length ?? 0), {
      message: `pairing code ${n} shows`,
    })
    .toBeGreaterThanOrEqual(n);
  const seen = await win.evaluate((i) => (globalThis as Sights).pairingSights?.[i], n - 1);
  if (!seen) throw new Error(`no sight of pairing code ${n}`);
  return seen;
}

/** A part whole in the box: [top, bottom] within [0, box], to a half pixel. */
const whole = ([top, bottom]: [number, number], box: number) => top >= -0.5 && bottom <= box + 0.5;

test('a new pairing code comes into view whole, at once and the least way, with a Wi-Fi QR above it at 1440 x 900', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // The operator window's own first size (operator-window.ts), and step 1 with a Wi-Fi QR in it (an open network,
    // so no password): about 210 px more than without one, which puts step 2's code under the panel's fold
    // (alpha.27).
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await win.evaluate((details) => (globalThis as PageGlobals).drashti.wifiJoin.save(details), {
      ssid: 'Placeholder hall network',
      password: '',
      authentication: 'nopass' as const,
      hidden: false,
    });
    await win.getByTestId('open-network').click();
    const panel = win.getByTestId('network-panel');
    // Phones slides in as it opens (180 ms, ui/movement/transient-motion.css), here ten times as slowly: Remote below is then
    // pressed while it still moves unless this test waits for the arrival. Playwright's click retries a control that
    // moves, scrolling it a new way each time (its third try: to the box's middle), so the panel had moved before the
    // code came, and the offer came in whole 126 px over the foot (12 Dec, preci1 at 2febdac98; 10 Dec, a28-rc1).
    await panel.evaluate((p) => {
      for (const a of p.getAnimations()) a.playbackRate = 0.1;
    });
    await expect(panel.getByTestId('wifi-join-card').getByTestId('qr-code')).toBeVisible();
    await networkOn(win);
    await panel.getByTestId('pair-name').fill('Placeholder phone');
    // Phones' arrival over: Remote stands still, so Playwright's click presses it at once, where it is, and never
    // scrolls the panel on a later try.
    await panel.evaluate((p) =>
      Promise.all(p.getAnimations().map((a) => a.finished.catch(() => undefined))).then(() => undefined),
    );
    // Remote just whole at the panel's foot, as an operator scrolls to it to press it (Playwright's own scrolling
    // would put it in the middle, and the code with it). Then nothing scrolls the panel but the panel.
    const remote = panel.getByTestId('pair-remote');
    const before = await remote.evaluate((button) => {
      let box = button.parentElement;
      while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box) throw new Error('no scroll box around Remote');
      box.scrollTop = 0;
      button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return {
        scrollTop: box.scrollTop,
        panelTop: (box.closest('[data-testid="network-panel"]') ?? box).getBoundingClientRect().top,
      };
    });
    await watchSights(panel);
    // Phones has arrived, so nothing moves Remote as it is pressed, and Playwright presses it where it is.
    expect(
      await panel.evaluate((p) => p.getAnimations().filter((a) => a.playState === 'running').length),
      'Phones still sliding in as Remote is pressed',
    ).toBe(0);
    await remote.click();

    // As it first shows, before a frame is drawn: the code whole in the panel's scroll box. Brought in the least
    // way, so the offer, which was under the fold, ends at the box's foot; by the panel's own scroll, so the panel
    // itself stays put.
    const first = await sight(win, 1);
    const facts =
      `Remote at the foot before, at scrollTop ${before.scrollTop}; ` +
      `as the code first shows: ${JSON.stringify(first)}`;
    expect(whole(first.code, first.box), `the pairing code whole in the panel's scroll box. ${facts}`).toBe(
      true,
    );
    expect(
      Math.abs(first.offer[1] - first.safeBox),
      `the offer at the usable foot, clear of the owner-approved16px fade, no further. ${facts}`,
    ).toBeLessThanOrEqual(1);
    expect(first.panelTop, `the panel itself never moves. ${facts}`).toBe(before.panelTop);
    expect(first.box - first.safeBox, 'owner-approved fade clearance').toBe(16);
    const offer = panel.getByTestId('pairing-offer');
    await expect(panel.getByTestId('pairing-code')).toBeInViewport({ ratio: 1 });
    // Shown, never focused: the keyboard is not moved into the offer.
    expect(await offer.evaluate((o) => o.contains(document.activeElement))).toBe(false);

    // A new code for an offer already whole leaves the scroll as it is: the panel scrolled on a little, so the offer
    // is whole at neither edge, and a new code asked for (the same name and kind: the same offer, a new code in it).
    const scrolled = await offer.evaluate((o) => {
      let box = o.parentElement;
      while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box) throw new Error('no scroll box around the offer');
      const room = box.scrollHeight - box.clientHeight - box.scrollTop;
      box.scrollTop += Math.min(48, room);
      return { room, scrollTop: box.scrollTop };
    });
    expect(scrolled.room, 'room under the offer to scroll the panel on').toBeGreaterThan(48);
    await pairingCode(win, 'remote', 'Placeholder phone');
    const second = await sight(win, 2);
    const facts2 = `scrolled on to ${scrolled.scrollTop}; as the new code first shows: ${JSON.stringify(second)}`;
    expect(whole(second.offer, second.box), `the offer whole in the box. ${facts2}`).toBe(true);
    expect(second.scrollTop, `the scroll left alone. ${facts2}`).toBe(scrolled.scrollTop);
    // And a frame on, still alone.
    await win.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    expect(
      await offer.evaluate((o) => {
        let box = o.parentElement;
        while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
        return box?.scrollTop;
      }),
    ).toBe(scrolled.scrollTop);
  } finally {
    await app.close();
  }
});

/** A sight of the offer as Phones, opened again, first shows its code, and whether the Wi-Fi card had read its QR. */
interface Reopened extends Sight {
  cardRead: boolean;
}
type ReopenGlobals = typeof globalThis & { pairingReopened?: Reopened };

/**
 * Notes the offer as Phones, opened again, first shows its code: watched from before the panel is in the page, in a
 * MutationObserver's callback, so in the same task as React puts the panel there (its layout effects done), before a
 * frame is drawn.
 */
async function watchReopen(win: Page): Promise<void> {
  await win.evaluate(() => {
    const observer = new MutationObserver(() => {
      const root = document.querySelector('[data-testid="network-panel"]');
      const code = root?.querySelector('[data-testid="pairing-code"]');
      const offer = root?.querySelector('[data-testid="pairing-offer"]');
      if (!root || !code || !offer) return;
      let box = offer.parentElement;
      while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box) return;
      observer.disconnect();
      const top = box.getBoundingClientRect().top + box.clientTop;
      const at = (e: Element): [number, number] => {
        const r = e.getBoundingClientRect();
        return [r.top - top, r.bottom - top];
      };
      (globalThis as ReopenGlobals).pairingReopened = {
        code: at(code),
        offer: at(offer),
        box: box.clientHeight,
        safeBox: box.clientHeight - (parseFloat(getComputedStyle(box).scrollPaddingBottom) || 0),
        scrollTop: box.scrollTop,
        panelTop: root.getBoundingClientRect().top,
        cardRead: root.querySelector('[data-testid="wifi-join-card"] [data-testid="qr-code"]') !== null,
      };
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

test('Phones opened again on a standing offer stays at its top, step 1 first, as the Wi-Fi QR loads, at 1440 x 720', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // A body about 652 px tall (the window less the panel's header). As Phones opens again, the Wi-Fi card still
    // reads its details (one line), and the offer under it still reaches under the fold: a scroll to it then would be
    // undone as the card's QR comes in above it (netrelay3's S1). A code standing as Phones opens is left where it
    // is, step 1 first (the owner's ruling B, alpha.27).
    await sizeOperatorWindow(app, win, { width: 1440, height: 720 });
    await win.evaluate((details) => (globalThis as PageGlobals).drashti.wifiJoin.save(details), {
      ssid: 'Placeholder hall network',
      password: '',
      authentication: 'nopass' as const,
      hidden: false,
    });
    const open = win.getByTestId('open-network');
    await open.click();
    const panel = win.getByTestId('network-panel');
    const card = panel.getByTestId('wifi-join-card');
    await expect(card.getByTestId('qr-code')).toBeVisible();
    await networkOn(win);
    await pairingCode(win, 'remote', 'Placeholder phone');
    await expect(panel.getByTestId('pairing-code')).toBeVisible();
    await panel.getByRole('button', { name: 'Close phones and tablets', exact: true }).click();
    await expect(panel).toHaveCount(0);
    await expect(win.locator('[data-leaving-host]')).toHaveCount(0);

    await watchReopen(win);
    await open.click();
    await expect
      .poll(() => win.evaluate(() => (globalThis as ReopenGlobals).pairingReopened !== undefined), {
        message: 'the standing code shows as Phones opens again',
      })
      .toBe(true);
    const first = await win.evaluate(() => (globalThis as ReopenGlobals).pairingReopened);
    if (!first) throw new Error('no sight of the standing code');
    const facts = `as the standing code first shows: ${JSON.stringify(first)}`;
    // The case: the card still reading, and the offer reaching under the fold of a box at its top.
    expect(first.cardRead, `the Wi-Fi card still reading its details. ${facts}`).toBe(false);
    expect(first.offer[1] + first.scrollTop, `the offer reaching under the fold. ${facts}`).toBeGreaterThan(
      first.box + 0.5,
    );
    expect(first.scrollTop, `the panel left at its top, step 1 first. ${facts}`).toBe(0);

    // The card's QR in, and a frame on: still at its top, with step 1's heading in view.
    await expect(card.getByTestId('qr-code')).toBeVisible();
    await win.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    expect(
      await panel.getByTestId('pairing-offer').evaluate((o) => {
        let box = o.parentElement;
        while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
        return box?.scrollTop;
      }),
      'the panel still at its top once the Wi-Fi QR is in',
    ).toBe(0);
    await expect(card.getByRole('heading', { name: '1. Join the Wi-Fi' })).toBeInViewport({ ratio: 1 });
  } finally {
    await app.close();
  }
});

for (const engine of ['chromium', 'webkit'] as Engine[]) {
  test(`wrong codes are refused, then rate-limited (${engine})`, async () => {
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    const { base } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Placeholder phone');
    const wrong = code === '000000' ? '111111' : '000000';
    const phone = await device(engine);
    try {
      await phone.page.goto(`${base}/pair`);
      await expect(phone.page.getByTestId('pair-page')).toBeVisible();
      await expectNoSeriousA11yIssues(phone.page, `the pairing page (${engine})`);
      for (let i = 0; i < 5; i++) {
        await phone.page.getByTestId('pair-code').fill(wrong);

        await expect(phone.page.getByRole('alert')).toContainText('wrong or has expired');
      }
      // The sixth try in a minute is refused, the right code too.
      await phone.page.getByTestId('pair-code').fill(code);

      await expect(phone.page.getByRole('alert')).toContainText('Too many wrong codes');
    } finally {
      await phone.close();
    }
    await app.close();
  });
}

// GA28 (rehearsal 2's phone-files :275 and remote :419 on Windows Black): CI's Windows refused one of the pairing
// page's scripts at once (net::ERR_NO_BUFFER_SPACE), so the page never ran: blank for good, never paired. A phone on
// poor Wi-Fi loses a script the same way. The page now opens itself once more; a second time it says so, with Try again.
for (const engine of ['chromium', 'webkit'] as Engine[]) {
  test(`a phone page that could not load one of its scripts opens itself once more and pairs; a second time it says so, with Try again (${engine})`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    const { base } = await networkOn(win);
    // The first script of each of the page's next `openings` openings not loaded (never the small script that
    // watches the others load); how often the pairing page itself was opened.
    const losing = async (page: Page, openings: number) => {
      let left = openings;
      let lostThisOpening = false;
      const opened = { times: 0 };
      page.on('request', (r) => {
        if (r.resourceType() === 'document' && new URL(r.url()).pathname === '/pair') lostThisOpening = false;
      });
      // Opened: the page itself answered (WebKit may start a navigation it then drops, never answered).
      page.on('response', (r) => {
        if (r.request().resourceType() === 'document' && new URL(r.url()).pathname === '/pair')
          opened.times += 1;
      });
      await page.route(
        (url) =>
          url.pathname.startsWith('/assets/') &&
          url.pathname.endsWith('.js') &&
          !url.pathname.startsWith('/assets/recover-'),
        async (route) => {
          if (left > 0 && !lostThisOpening) {
            left -= 1;
            lostThisOpening = true;
            await route.abort('failed');
          } else await route.continue();
        },
      );
      return opened;
    };

    const once = await device(engine);
    try {
      const opened = await losing(once.page, 1);
      await pairByQr(once.page, base, await pairingCode(win, 'remote', 'Placeholder phone one'), '/remote');
      await expect(once.page.getByTestId('connection')).toHaveText('Connected');
      expect(opened.times, 'the pairing page, opened once more by itself').toBe(2);
    } finally {
      await once.close();
    }

    const twice = await device(engine);
    try {
      const p = twice.page;
      const opened = await losing(p, 2);
      await p.goto(`${base}/pair#c=${await pairingCode(win, 'remote', 'Placeholder phone two')}`);
      const said = p.getByRole('alert');
      await expect(said).toHaveText(
        'This page didn’t load. Check this device is on the same Wi-Fi as the computer running Drashti, then try again.',
      );
      expect(opened.times, 'the pairing page, opened once more by itself and no more').toBe(2);
      await expectNoSeriousA11yIssues(p, `a page that didn’t load (${engine})`);
      // Try again: opened by the person, it loads and pairs with the code still in its address.
      await p.getByRole('button', { name: 'Try again' }).click();
      await p.waitForURL(`${base}/remote`, { timeout: 20_000 });
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      expect(opened.times).toBe(3);
    } finally {
      await twice.close();
    }
    await app.close();
  });
}

test('each phone page asks for its recover script before anything else it loads, after its policy; the windows on the computer do not', () => {
  const built = (page: string) => readFileSync(resolve('out/renderer', page), 'utf8');
  for (const page of ['pair.html', 'remote.html', 'stage-display.html', 'chat.html']) {
    const html = built(page);
    const recover = html.search(/<script src="\.\/assets\/recover-[0-9a-f]{10}\.js"><\/script>/u);
    expect(recover, `${page}: its recover script`).toBeGreaterThan(
      html.indexOf('http-equiv="Content-Security-Policy"'),
    );
    expect(html.indexOf('http-equiv="Content-Security-Policy"'), `${page}: its policy`).toBeGreaterThan(0);
    expect(
      html.indexOf('<script type="module"'),
      `${page}: its own script after the recover script`,
    ).toBeGreaterThan(recover);
    for (const part of ['rel="modulepreload"', 'rel="stylesheet"']) {
      const at = html.indexOf(part);
      if (at >= 0) expect(at, `${page}: ${part} after the recover script`).toBeGreaterThan(recover);
    }
    // A classic script of its own: the policy still allows no inline script.
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/u);
  }
  for (const page of ['index.html', 'output.html', 'tools.html'])
    expect(built(page)).not.toContain('assets/recover-');
});
