import { expect, test, type Page, type CDPSession } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flowTablePage, makeFlowPdf } from '../../../src/main/documents/testing/sabha-flow-pdfs';
import { device, networkOn, NETWORK_ENV, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, letTimePass, type PageGlobals } from '../helpers/helpers';
import { recordMomentHall } from '../transitions/big-moment-recording';
async function finger30(p: Page, cdp: CDPSession | null, type: 'down' | 'move' | 'up', x: number, y: number) {
  if (cdp)
    await cdp.send('Input.dispatchTouchEvent', {
      type: type === 'down' ? 'touchStart' : type === 'move' ? 'touchMove' : 'touchEnd',
      touchPoints: type === 'up' ? [] : [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }],
    });
  else if (type === 'down') {
    await p.mouse.move(x, y);
    await p.mouse.down();
  } else if (type === 'move') await p.mouse.move(x, y);
  else await p.mouse.up();
}
for (const engine of ['chromium', 'webkit'] as const)
  test(`${engine}: phone-size sheet follows pointer, settles, flicks and leaves body scrolling native`, async () => {
    test.setTimeout(120000);
    const { app } = await launchApp(NETWORK_ENV),
      phone = await device(engine, engine === 'webkit' ? 'Desktop Safari' : undefined);
    let cdp: CDPSession | null = null;
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const dir = test.info().outputPath('fixture');
      mkdirSync(dir, { recursive: true });
      const file = join(dir, 'Placeholder drag flow.pdf');
      writeFileSync(
        file,
        await makeFlowPdf([
          flowTablePage({
            title: 'Placeholder drag flow',
            headers: ['No.', 'Program', 'Details', 'Duration', 'Presenter'],
            rows: Array.from({ length: 24 }, (_, i) => [
              String(i + 1),
              `Placeholder item ${i + 1}`,
              'Supplied words',
              '1 min',
              'Placeholder',
            ]),
            widths: [32, 130, 180, 80, 95],
          }),
        ]),
      );
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
      }, file);
      expect(
        await win.evaluate(async () => {
          const r = await (globalThis as PageGlobals).drashti.flow.choose();
          return r?.ok;
        }),
      ).toBe(true);
      const { base } = await networkOn(win),
        p = phone.page;
      await p.setViewportSize({ width: 400, height: 800 });
      await pairByQr(p, base, await pairingCode(win, 'remote', 'Sheet drag proof'), '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      await p.getByTestId('remote-tab-show').click();
      const before = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
      const open = async () => {
        await p.getByTestId('remote-open-flow').click();
        await expect(p.getByTestId('remote-flow-sheet')).toBeVisible();
      };
      await open();
      const sheet = p.getByTestId('remote-flow-sheet'),
        handle = sheet.locator('[data-phone-sheet-handle]'),
        pane = sheet.locator(':scope > div');
      // Chromium supplies real touch packets; WebKit uses native mouse/wheel at the same narrow layout.
      if (engine === 'chromium') cdp = await p.context().newCDPSession(p);
      const position = async () => {
        const b = await handle.boundingBox();
        if (!b) throw new Error('No sheet top');
        return { x: b.x + 80, y: b.y + b.height / 2 };
      };
      const stop =
        engine === 'chromium' ? await recordMomentHall(p, test.info().outputPath('sheet-recording')) : null;
      for (let cycle = 0; cycle < 3; cycle++) {
        const { x, y } = await position();
        await finger30(p, cdp, 'down', x, y);
        for (let step = 1; step <= 4; step++) {
          await finger30(p, cdp, 'move', x, y + step * 25);
          await letTimePass(p, 35, 'the finger moves down slowly, not as a flick');
        }
        // The finger rests there: the sheet is with it at the next frame drawn, which GitHub's Mac takes over 35 ms for.
        await expect
          .poll(() =>
            sheet.evaluate((n) => Number.parseFloat(getComputedStyle(n).translate.split(' ')[1] ?? '0')),
          )
          .toBe(100);
        await letTimePass(p, 150, 'the finger rests so this is below-threshold release, not a flick');
        await finger30(p, cdp, 'up', x, y + 100);
        await expect(sheet).toBeVisible();
        await expect.poll(() => sheet.evaluate((n) => getComputedStyle(n).translate)).toBe('none');
        expect(await sheet.evaluate((n) => (n as HTMLElement).style.willChange)).toBe('');
      }
      if (cdp) {
        const box = await pane.boundingBox();
        if (!box) throw new Error('No scrolling body');
        const x = box.x + box.width / 2,
          y = Math.min(650, box.y + box.height - 30);
        await finger30(p, cdp, 'down', x, y);
        for (let i = 1; i <= 6; i++) {
          await finger30(p, cdp, 'move', x, y - i * 50);
          await letTimePass(p, 20, 'the finger scrolls inside the sheet body');
        }
        await finger30(p, cdp, 'up', x, y - 300);
      } else {
        await pane.hover();
        await p.mouse.wheel(0, 400);
      }
      await expect.poll(() => pane.evaluate((n) => n.scrollTop)).toBeGreaterThan(0);
      expect(await sheet.evaluate((n) => getComputedStyle(n).translate)).toBe('none');
      await letTimePass(p, 250, 'the native body scroll settles before the top is pulled');
      let pos = await position();
      await finger30(p, cdp, 'down', pos.x, pos.y);
      for (let i = 1; i <= 6; i++) {
        await finger30(p, cdp, 'move', pos.x, pos.y + i * 50);
        await letTimePass(p, 30, 'pull the top past one third slowly');
      }
      await letTimePass(p, 150, 'remove any flick velocity');
      await finger30(p, cdp, 'up', pos.x, pos.y + 300);
      await expect(sheet).toHaveCount(0);
      if (stop) {
        const video = await stop();
        await test.info().attach('phone sheet recording', { path: video.file, contentType: 'video/mp4' });
      }
      await open();
      pos = await position();
      await finger30(p, cdp, 'down', pos.x, pos.y);
      await finger30(p, cdp, 'move', pos.x, pos.y + 80);
      await finger30(p, cdp, 'up', pos.x, pos.y + 80);
      await expect(sheet).toHaveCount(0);
      await open();
      await p.emulateMedia({ reducedMotion: 'reduce' });
      pos = await position();
      await finger30(p, cdp, 'down', pos.x, pos.y);
      await finger30(p, cdp, 'move', pos.x, pos.y + 100);
      expect(await sheet.evaluate((n) => getComputedStyle(n).translate)).toBe('none');
      await letTimePass(p, 150, 'a Reduced-motion release is not a flick');
      await finger30(p, cdp, 'up', pos.x, pos.y + 100);
      await expect(sheet).toBeVisible();
      expect(await sheet.evaluate((n) => n.getAnimations().length)).toBe(0);
      await sheet.getByTestId('remote-flow-sheet-close').click();
      await expect(sheet).toHaveCount(0);
      const after = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
      expect(after.state).toEqual(before.state);
      expect(after.rev).toBe(before.rev);
      expect(after.session).toBe(before.session);
      expect(await p.evaluate(() => scrollY)).toBe(0);
    } finally {
      await cdp?.detach();
      await phone.close();
      await app.close();
    }
  });
