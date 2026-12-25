import { expect, test, type Page, type Locator, type ElectronApplication } from '@playwright/test';
import { decodeQR } from 'qr/decode.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';
import { readPng } from '../../../src/main/library/qr/qr-raster';
import { REPORT_PRIVATE_ATTR } from '../../../src/shared/help/report-private';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  chooseMenuItem,
  holdStill,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { freePort } from '../helpers/shows/stream-helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import {
  exitCrop,
  exitGhostFacts,
  exitInk,
  observeExitGhosts,
  observeWifiExit,
  qrIn,
  reportExitPixels,
  reportPicture,
  restoreExitGhosts,
  restoreWifiExit,
  wholePicture,
  wifiExitFacts,
} from '../access/wifi-exit-private';

const NETWORK = { DRASHTI_TEST_NETWORK_LOCAL: '1' };
/**
 * The operator motion owner plays Lively's exits only where Chromium draws with a graphics chip (operator-bindings.ts
 * `mode`: Lively without one moves as Calm, which has no close channel), so the exit specs choose one, as
 * rail-drawer.spec.ts and motion.spec.ts do; data-chip proves it took.
 */
const WITH_CHIP = { ...NETWORK, DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
/**
 * Since alpha.31 (325d0ca11) a dialog closed by the pointer goes back into its button, as a copy of it; a computer that
 * draws slowly keeps the owner's ghost (motion/showpieces/showpiece.ts). Each keeps the panel private in its own way.
 */
const COMPUTERS = [
  { perf: 'capable', leaves: 'copy' },
  { perf: 'light', leaves: 'ghost' },
] as const;
const SSID = 'Placeholder;,:"\\network';
const PASSWORD = 'placeholder;,:"\\password';
const PAYLOAD =
  'WIFI:T:WPA;S:Placeholder\\;\\,\\:\\"\\\\network;P:placeholder\\;\\,\\:\\"\\\\password;H:true;;';

const EXIT_CASES = [
  ...[
    { width: 1024, height: 645 },
    { width: 1280, height: 720 },
    { width: 1410, height: 900 },
  ].flatMap((size) => [false, true].map((form) => ({ ...size, form, route: 'close' as const }))),
  { width: 1024, height: 645, form: false, route: 'simple' as const },
  { width: 1024, height: 645, form: false, route: 'mode' as const },
];

for (const { perf, leaves, ...context } of COMPUTERS.flatMap((computer) =>
  EXIT_CASES.map((exit) => ({ ...computer, ...exit })),
)) {
  /*
   * alpha.29 (wifi-exit-private.ts, "the lead's approved replacement"; 847a5be00): the Phones panel's exit is the
   * operator motion owner's ghost, played in Lively alone (Calm has no close channel), so it is watched in Lively. Its
   * pointer close makes one ghost, inert, hidden from assistive tech and empty (paint, no word or control); its
   * mode-switch close makes none; and no QR code can be read from the window's picture, the ghost held in it, nor from
   * the report's (its thumbnail and the picture prepared to go with it), where the open panel's QR was read before.
   *
   * alpha.31 (325d0ca11): that is a slow computer's now. On any other the panel goes back into its button as alpha.28's
   * copy: its name and its QR (or its password, shown) are painted once more, so what is judged is the mask again, as
   * 29a06731d had it: one copy, in a closed root, inert, hidden from assistive tech, its host marked private over the whole
   * window, and both of the report's pictures plain grey where it stood. The mode switch still makes neither.
   */
  test(`leaving Phones report pixels, a ${leaves}: ${context.route} ${context.form ? 'revealed form' : 'saved QR/name'} ${context.width}x${context.height}`, async () => {
    const testInfo = test.info();
    const { app } = await launchApp({ ...WITH_CHIP, DRASHTI_TEST_PERFORMANCE: perf });
    const win = await operatorPage(app);
    try {
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
      await sizeOperatorWindow(app, win, context);
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
      await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
      await expect(win.locator('html')).toHaveAttribute('data-perf', perf);
      expect(
        (
          await win.evaluate((details) => (globalThis as PageGlobals).drashti.wifiJoin.save(details), {
            ssid: SSID,
            password: PASSWORD,
            authentication: 'WPA' as const,
            hidden: true,
          })
        ).ok,
      ).toBe(true);
      if (context.route === 'simple') {
        const port = await freePort();
        await win.evaluate(async (port) => {
          const network = (globalThis as PageGlobals).drashti.network;
          await network.setPort(port);
          await network.setOn(true);
        }, port);
        await expect
          .poll(() =>
            win.evaluate(() =>
              (globalThis as PageGlobals).drashti.network.status().then((status) => status.state),
            ),
          )
          .toBe('listening');
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
        await win.getByRole('button', { name: 'Show Wi-Fi join QR' }).click();
      } else await openPhones(win);
      const panel = win.getByTestId('network-panel');
      const card = panel.getByTestId('wifi-join-card');
      await expect(card.getByTestId('wifi-network-name')).toHaveText(SSID);
      // Open: on its way out of its button the panel's QR is no picture that a phone reads yet.
      await settled(win);
      const baseline = readPng(await card.getByTestId('qr-code').screenshot());
      expect(Boolean(baseline && decodeQR(baseline, { format: 'RGBA' }) === PAYLOAD)).toBe(true);
      // Where the QR stands, and the window's picture reads it there (so a QR in sight is read) before any form hides it.
      const viewport = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      const qrBox = await card.getByTestId('qr-code').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      });
      expect(
        qrIn(exitCrop(await win.screenshot(), qrBox, viewport)),
        'the open panel’s QR read from the window’s picture',
      ).toBe(PAYLOAD);
      if (context.form) {
        await card.getByRole('button', { name: 'Edit Wi-Fi details' }).click();
        await card.getByRole('checkbox', { name: 'Show Wi-Fi password' }).check();
        await expect(card.getByLabel('Wi-Fi password', { exact: true })).toHaveAttribute('type', 'text');
        await expect(card.getByLabel('Wi-Fi password', { exact: true })).toHaveValue(PASSWORD);
      }
      // Nothing is leaving yet.
      await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
      await observeExitGhosts(win);
      const pointer = context.route !== 'mode';
      await observeWifiExit(win);
      const copyFacts = () => wifiExitFacts(win, SSID, PASSWORD, context.form);
      if (context.route === 'mode') {
        // The switch comes from the app's menu, not the panel.
        await letTimePass(
          win,
          600,
          'the pointer’s last press (opening Phones) past the half second the motion owner counts as the pointer’s (operator-bindings.ts recentInput)',
        );
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      } else await panel.getByRole('button', { name: 'Close phones and tablets', exact: true }).click();
      await expect(panel).toHaveCount(0);
      const copies = pointer && leaves === 'copy' ? 1 : 0;
      const painted = pointer && leaves === 'ghost' ? 1 : 0;
      if (copies === 1) await expect.poll(() => copyFacts().then(Boolean)).toBe(true);
      else if (painted === 1)
        await expect.poll(() => exitGhostFacts(win).then((ghosts) => ghosts.length)).toBe(1);
      else
        await holdStill(
          async () => (await exitGhostFacts(win)).length === 0 && (await copyFacts()) === null,
          600,
          'the mode switch’s close makes no ghost and no copy, for longer than any approved exit (--dur-exit)',
        );
      const ghosts = await exitGhostFacts(win);
      expect(
        ghosts,
        painted === 1 ? 'the pointer’s close: one ghost' : 'no ghost beside a copy, nor for the mode switch',
      ).toHaveLength(painted);
      for (const ghost of ghosts) {
        expect(ghost).toMatchObject({
          connected: true,
          inert: true,
          hidden: true,
          words: '',
          onlyPaint: true,
        });
        // At the panel's last box: over where its QR stood.
        const centre = { x: qrBox.left + qrBox.width / 2, y: qrBox.top + qrBox.height / 2 };
        expect(
          centre.x >= ghost.box.left &&
            centre.x <= ghost.box.left + ghost.box.width &&
            centre.y >= ghost.box.top &&
            centre.y <= ghost.box.top + ghost.box.height,
          `the ghost ${JSON.stringify(ghost.box)} over the QR's place ${JSON.stringify(qrBox)}`,
        ).toBe(true);
      }
      // The one copy, held; or none.
      await expect(win.locator('[data-leaving-host]')).toHaveCount(copies);
      const facts = await copyFacts();
      expect(Boolean(facts)).toBe(copies === 1);
      const raw = await win.screenshot({ animations: 'allow' });
      const read = { window: qrIn(wholePicture(raw)), place: qrIn(exitCrop(raw, qrBox, viewport)) };
      let ink: number[] = [];
      if (facts) {
        expect(facts).toMatchObject({
          connected: true,
          closed: true,
          inert: true,
          hidden: true,
          marked: true,
          nameMatches: true,
          host: { left: 0, top: 0, ...viewport },
        });
        expect(facts.animations).toBeGreaterThan(0);
        expect(facts.opacity).toBeGreaterThan(0);
        expect(facts.regions).toHaveLength(2);
        // It is really painted there, so a mask that failed would be seen.
        ink = facts.regions.map((box) => exitInk(exitCrop(raw, box, viewport)));
        for (const contrast of ink) expect(contrast).toBeGreaterThan(24);
        if (!context.form) expect(read.place, 'the copy’s QR in the window').toBe(PAYLOAD);
      } else expect(read, 'no QR code read from the window’s picture').toEqual({ window: null, place: null });
      await testInfo.attach('real-private-exit-raw.png', { body: raw, contentType: 'image/png' });
      await chooseMenuItem(app, 'report-problem');
      const report = win.getByRole('dialog', { name: 'Report a Problem' });
      const thumbImage = report.locator('img[src^="data:image/jpeg"]');
      const thumb = qrIn(wholePicture(await reportPicture(thumbImage)));
      const boxes = facts ? [...facts.regions, facts.host] : [];
      const masked = await reportExitPixels(thumbImage, boxes, viewport);
      await report.getByLabel('Find a feature').fill('time bar');
      await report.getByRole('checkbox', { name: 'The time bar', exact: true }).check();
      await report
        .getByLabel('What went wrong with The time bar?')
        .fill('Placeholder: verify the private exit picture.');
      await report.getByRole('checkbox', { name: /^A picture of this window/u }).check();
      await report.getByRole('button', { name: 'Review…' }).click();
      const preparedImage = report.getByRole('img', {
        name: 'The picture of the window that goes with the report',
      });
      const prepared = qrIn(wholePicture(await reportPicture(preparedImage)));
      masked.push(...(await reportExitPixels(preparedImage, boxes, viewport)));
      await testInfo.attach('exit-report-pixel-verdicts.json', {
        body: Buffer.from(
          JSON.stringify({ perf, context, facts, ink, masked, ghosts, read, thumb, prepared }),
        ),
        contentType: 'application/json',
      });
      expect({ thumb, prepared }, 'no QR code read from the report’s pictures').toEqual({
        thumb: null,
        prepared: null,
      });
      // The copy's name, its secret and its host, in both pictures: plain grey.
      expect(masked).toHaveLength(facts ? 6 : 0);
      for (const sample of masked) {
        expect(sample.count).toBeGreaterThan(200);
        expect(sample.off).toBeLessThanOrEqual(12);
      }
      await win.keyboard.press('Escape');
      await expect(report).toHaveCount(0);
    } finally {
      await restoreWifiExit(win).catch(() => undefined);
      await restoreExitGhosts(win).catch(() => undefined);
      await app.close();
    }
  });
}

/*
 * alpha.29 (wifi-exit-private.ts, the lead's approved replacement; 847a5be00): an ordinary dialog's exit is the same
 * ghost: none for the keyboard's close (Esc), one, inert, hidden from assistive tech and empty, for the pointer's
 * (its ×) in Lively; with motion Off, and with reduced motion (Calm, which has no close channel), the Phones panel's
 * pointer close makes none, and alpha.28's copy is not made either.
 *
 * alpha.31 (325d0ca11): but on a slow computer, its × in Lively leaves one copy in the ghost's place, not marked private
 * (it holds nothing private: the whole window is then not blanked in a report's picture for it).
 */
for (const { perf, leaves } of COMPUTERS)
  test(`private exit containment keeps an ordinary report exit, a ${leaves}, and Off/reduced behavior intact`, async () => {
    const { app } = await launchApp({ ...WITH_CHIP, DRASHTI_TEST_PERFORMANCE: perf });
    const win = await operatorPage(app);
    try {
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively'));
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
      await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
      await expect(win.locator('html')).toHaveAttribute('data-perf', perf);
      await chooseMenuItem(app, 'report-problem');
      const report = win.getByRole('dialog', { name: 'Report a Problem' });
      await expect(report).toBeVisible();
      await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
      await observeExitGhosts(win);
      await observeWifiExit(win, true);
      await win.keyboard.press('Escape');
      await expect(report).toHaveCount(0);
      const copyFacts = () => wifiExitFacts(win, SSID, PASSWORD, false);
      // None, for longer than any approved exit (--dur-exit).
      const noExit = (why: string) =>
        holdStill(
          async () => (await exitGhostFacts(win)).length === 0 && (await copyFacts()) === null,
          600,
          why,
        );
      await noExit('the keyboard’s close makes no ghost and no copy');
      await chooseMenuItem(app, 'report-problem');
      await expect(report).toBeVisible();
      await report.getByRole('button', { name: 'Close Report a Problem', exact: true }).click();
      await expect(report).toHaveCount(0);
      if (leaves === 'copy') {
        await expect.poll(() => copyFacts().then(Boolean)).toBe(true);
        const ordinary = await copyFacts();
        expect(ordinary, 'the pointer’s close: one copy').toMatchObject({
          connected: true,
          closed: true,
          inert: true,
          hidden: true,
          marked: false,
        });
        expect(ordinary?.animations ?? 0).toBeGreaterThan(0);
        expect(await exitGhostFacts(win), 'and no ghost beside it').toEqual([]);
        await expect(win.locator('[data-leaving-host]')).toHaveCount(1);
      } else {
        await expect.poll(() => exitGhostFacts(win).then((ghosts) => ghosts.length)).toBe(1);
        const [ordinary] = await exitGhostFacts(win);
        expect(ordinary, 'the pointer’s close: one ghost').toMatchObject({
          connected: true,
          inert: true,
          hidden: true,
          words: '',
          onlyPaint: true,
        });
        expect(await copyFacts(), 'and no copy beside it').toBeNull();
      }
      await restoreWifiExit(win);
      await restoreExitGhosts(win);
      await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
      await win.evaluate((details) => (globalThis as PageGlobals).drashti.wifiJoin.save(details), {
        ssid: SSID,
        password: PASSWORD,
        authentication: 'WPA' as const,
        hidden: true,
      });
      for (const reduced of [false, true]) {
        await win.evaluate(
          (reduceMotion: boolean) =>
            // Reduced over Lively, whose close leaves something (above): Calm would have less to hold.
            (globalThis as PageGlobals).drashti.appearance.setMotion(reduceMotion ? 'lively' : 'off'),
          reduced,
        );
        await expect(win.locator('html')).toHaveAttribute(
          'data-interface-motion',
          reduced ? 'lively' : 'off',
        );
        await win.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
        const panel = await openPhones(win);
        await expect(panel.getByTestId('wifi-join-card').getByTestId('qr-code')).toBeVisible();
        await observeExitGhosts(win);
        await observeWifiExit(win);
        await panel.getByRole('button', { name: 'Close phones and tablets', exact: true }).click();
        await expect(panel).toHaveCount(0);
        await noExit(
          reduced
            ? 'reduced motion: the pointer’s close makes no ghost and no copy'
            : 'motion Off: the pointer’s close makes no ghost and no copy',
        );
        await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
        await restoreWifiExit(win);
        await restoreExitGhosts(win);
      }
    } finally {
      await restoreWifiExit(win).catch(() => undefined);
      await restoreExitGhosts(win).catch(() => undefined);
      await app.close();
    }
  });

async function openPhones(win: Page) {
  await win.getByTestId('open-network').click();
  const panel = win.getByTestId('network-panel');
  await expect(panel).toBeVisible();
  return panel;
}

async function expectPrivatePicture(app: ElectronApplication, win: Page, card: Locator) {
  const share = await card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left / innerWidth,
      right: r.right / innerWidth,
      top: Math.max(0, r.top) / innerHeight,
      bottom: Math.min(innerHeight, r.bottom) / innerHeight,
    };
  });
  await chooseMenuItem(app, 'report-problem');
  const report = win.getByRole('dialog', { name: 'Report a Problem' });
  const thumb = report.locator('img[src^="data:image/jpeg"]');
  await expect(thumb).toHaveCount(1);
  const pixels = await thumb.evaluate(async (el: HTMLImageElement, at) => {
    await el.decode();
    const canvas = document.createElement('canvas');
    canvas.width = el.naturalWidth;
    canvas.height = el.naturalHeight;
    const g = canvas.getContext('2d');
    if (!g) return { off: 255, count: 0 };
    g.drawImage(el, 0, 0);
    const x = Math.ceil(at.left * canvas.width) + 4,
      y = Math.ceil(at.top * canvas.height) + 4;
    const data = g.getImageData(
      x,
      y,
      Math.floor(at.right * canvas.width) - x - 4,
      Math.floor(at.bottom * canvas.height) - y - 4,
    ).data;
    let off = 0;
    for (let i = 0; i < data.length; i += 4)
      for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs((data[i + c] ?? 0) - 128));
    return { off, count: data.length / 4 };
  }, share);
  expect(pixels.count).toBeGreaterThan(200);
  expect(pixels.off).toBeLessThanOrEqual(12);
  await win.keyboard.press('Escape');
  await expect(report).toHaveCount(0);
}

test('Wi-Fi join is optional and separate from pairing; configured QR fits, decodes, remains private, and Simple only displays', async () => {
  const { app } = await launchApp(NETWORK);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPhones(win);
    const card = panel.getByTestId('wifi-join-card');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('qr-code')).toHaveCount(0);
    await card.getByRole('button', { name: 'Set up Wi-Fi QR' }).click();
    await card.getByLabel('Network name').fill(SSID);
    await card.getByLabel('Wi-Fi password', { exact: true }).fill(PASSWORD);
    await expect(card.getByLabel('Wi-Fi password', { exact: true })).toHaveAttribute('type', 'password');
    await card.getByRole('checkbox', { name: 'Hidden network' }).check();
    await card.getByRole('button', { name: 'Remember on this computer' }).click();
    await expect(card.getByTestId('qr-code')).toBeVisible();
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.network.status())).toMatchObject({
      on: false,
      pairing: null,
      devices: [],
    });
    for (const size of [
      { width: 1024, height: 645 },
      { width: 1280, height: 720 },
      { width: 1410, height: 900 },
    ]) {
      await sizeOperatorWindow(app, win, size);
      await card.getByTestId('qr-code').scrollIntoViewIfNeeded();
      const box = await card.getByTestId('qr-code').boundingBox();
      expect(box).not.toBeNull();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(192);
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= size.width).toBe(true);
      const png = readPng(await card.getByTestId('qr-code').screenshot());
      expect(png).not.toBeNull();
      expect(png && decodeQR(png, { format: 'RGBA' })).toBe(PAYLOAD);
      await expectNoSeriousA11yIssues(win, 'Wi-Fi join in Phones', '[data-testid="network-panel"]');
    }
    await win.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
    await expect(card.getByTestId('qr-code')).toBeVisible();
    const forced = readPng(await card.getByTestId('qr-code').screenshot());
    expect(forced && decodeQR(forced, { format: 'RGBA' })).toBe(PAYLOAD);
    await win.emulateMedia({ forcedColors: 'none' });
    await expect(card).toHaveAttribute(REPORT_PRIVATE_ATTR, '');
    await expect(card.getByTestId('wifi-network-name')).toHaveAttribute(REPORT_PRIVATE_ATTR, '');
    const port = await freePort();
    await win.evaluate(async (p) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.network.setPort(p);
      await d.network.setOn(true);
    }, port);
    await expect
      .poll(() =>
        win.evaluate(() => (globalThis as PageGlobals).drashti.network.status().then((s) => s.state)),
      )
      .toBe('listening');
    await panel.getByTestId('pair-remote').click();
    await expect(panel.getByTestId('pairing-offer')).toBeVisible();
    await expect(panel.getByTestId('pairing-offer').getByTestId('qr-code')).toBeVisible();
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.network.status().then(JSON.stringify)),
    ).not.toContain(SSID);
    // The poster and the print rule that hid everything but it went with announcements (owner removal); the
    // Wi-Fi card now keeps itself off paper, and shows again on screen.
    await win.emulateMedia({ media: 'print' });
    await expect(card.getByTestId('qr-code')).toBeHidden();
    await win.emulateMedia({ media: 'screen' });
    await expect(card.getByTestId('qr-code')).toBeVisible();
    await panel.getByRole('button', { name: 'Close phones and tablets', exact: true }).click();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await win.getByRole('button', { name: 'Show Wi-Fi join QR' }).click();
    await expect(card.getByTestId('qr-code')).toBeVisible();
    await expect(panel.getByTestId('network-switch')).toHaveCount(0);
    await expect(card.locator('input, select, form')).toHaveCount(0);
    await expect(card.getByRole('button', { name: /Edit|Forget|Remember/u })).toHaveCount(0);
    await win.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(win.getByRole('button', { name: 'Show Wi-Fi join QR' })).toBeFocused();
  } finally {
    await app.close();
  }
});

test('remember/relaunch/forget and report picture masks cover the form, visible password, name and QR', async () => {
  const first = await launchApp(NETWORK);
  let app = first.app;
  try {
    let win = await operatorPage(app);
    await operatorReady(win);
    let panel = await openPhones(win);
    let card = panel.getByTestId('wifi-join-card');
    await card.getByRole('button', { name: 'Set up Wi-Fi QR' }).click();
    await card.getByLabel('Network name').fill(SSID);
    await card.getByLabel('Wi-Fi password', { exact: true }).fill(PASSWORD);
    for (const input of await card.locator('input, select').all())
      await expect(input).toHaveAttribute(REPORT_PRIVATE_ATTR, '');
    await card.getByRole('button', { name: 'Remember on this computer' }).click();
    await expect(card.getByTestId('qr-code')).toBeVisible();
    await app.close();
    app = (await launchApp(NETWORK, first.userData)).app;
    win = await operatorPage(app);
    await operatorReady(win);
    panel = await openPhones(win);
    card = panel.getByTestId('wifi-join-card');
    await expect(card.getByTestId('wifi-network-name')).toHaveText(SSID);
    await expect(card.getByTestId('qr-code')).toBeVisible();
    await expectPrivatePicture(app, win, card);
    await card.getByRole('button', { name: 'Edit Wi-Fi details' }).click();
    await card.getByRole('checkbox', { name: 'Show Wi-Fi password' }).check();
    await expect(card.getByLabel('Wi-Fi password', { exact: true })).toHaveAttribute('type', 'text');
    await expectPrivatePicture(app, win, card);
    await card.getByRole('button', { name: 'Forget Wi-Fi details' }).click();
    await expect(card.getByTestId('qr-code')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Set up Wi-Fi QR' })).toBeVisible();
    const port = await freePort();
    await win.evaluate(async (p) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.network.setPort(p);
      await d.network.setOn(true);
    }, port);
    await expect
      .poll(() =>
        win.evaluate(() => (globalThis as PageGlobals).drashti.network.status().then((s) => s.state)),
      )
      .toBe('listening');
    await panel.getByTestId('pair-remote').click();
    await expect(panel.getByTestId('pairing-offer').getByTestId('qr-code')).toBeVisible();
    await expect(card.getByTestId('qr-code')).toHaveCount(0);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.network.cancelPairing();
      await d.network.setOn(false);
    });
    await app.close();
    app = (await launchApp(NETWORK, first.userData)).app;
    win = await operatorPage(app);
    await operatorReady(win);
    panel = await openPhones(win);
    await expect(panel.getByTestId('wifi-join-card').getByTestId('qr-code')).toHaveCount(0);
    await expect(panel.getByTestId('pair-remote')).toHaveCount(0);
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.network.status())).toMatchObject({
      on: false,
      devices: [],
      pairing: null,
    });
  } finally {
    await app.close();
  }
});

test('operator-only details never reach logs, library state, phone API, pages or feed; Simple IPC cannot mutate', async () => {
  const { app, userData } = await launchApp(NETWORK);
  const details = {
    ssid: 'PlaceholderWifiPrivateName',
    password: 'placeholderWifiPrivatePassword',
    authentication: 'WPA' as const,
    hidden: false,
  };
  let feed: WebSocket | null = null;
  const containsNoDetails = (text: string) => {
    for (const secret of [details.ssid, details.password, 'WIFI:T:']) expect(text).not.toContain(secret);
  };
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    expect(
      await win.evaluate((value) => (globalThis as PageGlobals).drashti.wifiJoin.save(value), details),
    ).toEqual({ ok: true, details });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    const refused = await win.evaluate(async (value) => {
      const d = (globalThis as PageGlobals).drashti;
      return {
        save: await d.wifiJoin.save({ ...value, ssid: 'Placeholder forbidden replacement' }),
        forget: await d.wifiJoin.forget(),
        read: await d.wifiJoin.read(),
      };
    }, details);
    expect(refused).toMatchObject({
      save: { ok: false },
      forget: { ok: false },
      read: { ok: true, details },
    });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    const port = await freePort();
    await win.evaluate(async (p) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.network.setPort(p);
      await d.network.setOn(true);
    }, port);
    await expect
      .poll(() =>
        win.evaluate(() => (globalThis as PageGlobals).drashti.network.status().then((s) => s.state)),
      )
      .toBe('listening');
    const code = await win.evaluate(async () => {
      const offer = await (globalThis as PageGlobals).drashti.network.startPairing(
        'remote',
        'Placeholder phone',
      );
      if (!offer.ok || !offer.status.pairing) throw new Error('No placeholder pairing offer');
      return offer.status.pairing.code;
    });
    const base = `http://127.0.0.1:${port}`;
    const paired = await fetch(`${base}/api/v1/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    expect(paired.status).toBe(200);
    const answer = (await paired.json()) as { token: string };
    for (const route of ['/api/v1/state', '/api/v1/me']) {
      const response = await fetch(`${base}${route}`, {
        headers: { Authorization: `Bearer ${answer.token}` },
      });
      expect(response.status).toBe(200);
      containsNoDetails(await response.text());
    }
    for (const route of ['/pair', '/remote', '/stage', '/chat'])
      containsNoDetails(await (await fetch(`${base}${route}`)).text());
    const forbidden = await fetch(`${base}/api/v1/wifi-join`, {
      headers: { Authorization: `Bearer ${answer.token}` },
    });
    expect(forbidden.status).toBeGreaterThanOrEqual(400);
    containsNoDetails(await forbidden.text());
    const messages: string[] = [];
    feed = new WebSocket(`ws://127.0.0.1:${port}/api/v1/feed`);
    feed.on('message', (data: Buffer) => messages.push(data.toString()));
    await new Promise<void>((resolve, reject) => {
      feed?.once('open', resolve);
      feed?.once('error', reject);
    });
    feed.send(JSON.stringify({ type: 'hello', token: answer.token }));
    await expect.poll(() => messages.some((text) => text.includes('snapshot'))).toBe(true);
    messages.forEach(containsNoDetails);
    containsNoDetails(
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        return JSON.stringify({
          state: await d.engine.snapshot(),
          network: await d.network.status(),
          library: await d.library.listPresentations(),
        });
      }),
    );
    const logs = join(userData, 'logs');
    for (const file of readdirSync(logs))
      if (file.endsWith('.log')) containsNoDetails(readFileSync(join(logs, file), 'utf8'));
    containsNoDetails(readFileSync(join(userData, 'drashti.sqlite')).toString('utf8'));
  } finally {
    feed?.terminate();
    await app.close();
  }
});
