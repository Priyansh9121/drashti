import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { releaseServer } from '../helpers/shows/release-server';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { ACTIVE_PAINTS } from '../helpers/seeing/approved-appearance-axis';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { COLOUR_COUNT } from '../../../src/shared/appearance/colours/colour-count.fixture';

// The existing update fixture downloads generated local bytes, never an actual installer.
// The button is pressed natively; only the existing on-air gate holds its real operation at zero.
for (const colour of ['s58', 's37']) {
  test(`${colour}: real Download keeps its target through zero, cancellation and checked success`, async () => {
    const info = test.info();
    test.setTimeout(90_000);
    const release = await releaseServer({ '9.9.9': randomBytes(2 * 1024 * 1024) }, '9.9.9');
    const { app } = await launchApp({
      DRASHTI_UPDATE_URL: release.base,
      DRASHTI_TEST_UPDATE_INSTALL: join(mkdtempSync(join(tmpdir(), 'drashti-work30-')), 'install.json'),
      DRASHTI_TEST_ON_AIR_HOOK: '1',
      DRASHTI_TEST_UPDATE_RATE: String(512 * 1024),
      DRASHTI_TEST_MOTION_AT_START: 'on',
      // GitHub's Windows has no graphics chip, and without one Download does not become a bar.
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    });
    try {
      const win = await operatorPage(app);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1024, height: 700 });
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour);
      await chooseMenuItem(app, 'check-for-updates');
      const dialog = win.getByTestId('updates-dialog');
      await dialog.getByTestId('updates-check').click();
      const download = dialog.getByTestId('updates-download');
      await expect(download).toBeEnabled();
      const idle = await download.boundingBox();
      if (!idle) throw new Error('The native Download target is absent');
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-idle.png`) });
      const onAir = (on: boolean) =>
        app.evaluate((_, value) => {
          (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir?.(value);
        }, on);
      await onAir(true);
      await download.click();
      await expect(dialog).toContainText('Waiting: the stream is on air or recording');
      await expect(download).toHaveAttribute('aria-busy', 'true');
      await expect(download.locator('[data-console-work]')).toHaveAttribute('data-console-work', 'known');
      await expect(download.locator('[data-console-work] > span')).toHaveCSS(
        'transform',
        'matrix(0, 0, 0, 1, 0, 0)',
      );
      expect(release.served()).toBe(0);
      const assertTarget = async () => {
        const box = await download.boundingBox();
        if (!box) throw new Error('The original Download target disappeared');
        expect(Math.abs(box.width - idle.width)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(box.height - idle.height)).toBeLessThanOrEqual(0.5);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(1024);
      };
      await assertTarget();
      await expect(dialog.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();
      if (colour === 's58') {
        // The native download remains genuinely held at zero. Only its real appearance changes; evaluating
        // the actual fill's full-coverage colour does not advance or fabricate any operation progress.
        expect(ACTIVE_PAINTS).toHaveLength(COLOUR_COUNT);
        for (const paint of ACTIVE_PAINTS) {
          expect(
            await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), paint.id),
          ).toEqual({ ok: true });
          await expect(win.locator('html')).toHaveAttribute('data-appearance', paint.id);
          const colours = await download.evaluate(async (button) => {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            await Promise.all(
              button
                .getAnimations({ subtree: true })
                .filter((animation) => animation instanceof CSSTransition)
                .map((animation) => animation.finished.catch(() => undefined)),
            );
            const label = button.querySelector('[data-console-work-label]');
            const words = label?.querySelector('[data-console-work-current]');
            const face = button.querySelector('[data-console-work-face]');
            const overlay = button.querySelector('[data-console-work]');
            const fill = overlay?.firstElementChild;
            if (!label || !words || !face || !overlay || !fill)
              throw new Error('Missing native Download work paint');
            const style = getComputedStyle(button);
            const labelStyle = getComputedStyle(label);
            const wordStyle = getComputedStyle(words);
            const overlayStyle = getComputedStyle(overlay);
            const fillStyle = getComputedStyle(fill);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Cannot resolve native work paints to sRGB');
            const pixel = () => [...context.getImageData(0, 0, 1, 1).data];
            const solid = (value: string) => {
              context.clearRect(0, 0, 1, 1);
              context.globalAlpha = 1;
              context.fillStyle = value;
              context.fillRect(0, 0, 1, 1);
              return pixel();
            };
            const foreground = solid(wordStyle.color);
            const background = solid(getComputedStyle(face).backgroundColor);
            let ancestor = button.parentElement;
            let actualGround = style.backgroundColor;
            while (ancestor) {
              actualGround = getComputedStyle(ancestor).backgroundColor;
              if (solid(actualGround)[3] === 255) break;
              ancestor = ancestor.parentElement;
            }
            if (!ancestor) throw new Error('No opaque ground beneath the actual work label');
            const bar = face.getBoundingClientRect();
            const labelBottom = label.getBoundingClientRect().bottom;

            const fillColour = solid(fillStyle.backgroundColor);
            const fillOpacity = Number(fillStyle.opacity) * Number(overlayStyle.opacity);
            const textOpacity = Number(labelStyle.opacity) * Number(wordStyle.opacity);
            const ground = (filled: boolean, text: boolean) => {
              solid(actualGround);
              if (filled && labelBottom > bar.top + bar.height * 0.75) {
                context.globalAlpha = fillOpacity;
                context.fillStyle = fillStyle.backgroundColor;
                context.fillRect(0, 0, 1, 1);
              }
              if (text) {
                context.globalAlpha = textOpacity;
                context.fillStyle = wordStyle.color;
                context.fillRect(0, 0, 1, 1);
              }
              return pixel();
            };
            return {
              foreground,
              background,
              clip: getComputedStyle(face).clipPath,
              labelBottom,
              barTop: bar.top + bar.height * 0.75,
              fillColour,
              fillOpacity,
              textOpacity,
              buttonOpacity: Number(style.opacity),
              labelZ: labelStyle.zIndex,
              fillZ: overlayStyle.zIndex,
              baseGround: ground(false, false),
              filledGround: ground(true, false),
              baseText: ground(false, true),
              filledText: ground(true, true),
            };
          });
          const hex = (rgba: readonly number[]) =>
            `#${rgba
              .slice(0, 3)
              .map((channel) => channel.toString(16).padStart(2, '0'))
              .join('')}`;
          expect(colours.background[3], `${paint.id}: native bar face stays opaque`).toBe(255);
          expect(
            colours.buttonOpacity,
            `${paint.id}: disabled status does not fade the original primary paint`,
          ).toBe(1);
          expect(colours.clip).toContain('75%');
          expect(colours.labelBottom).toBeLessThanOrEqual(colours.barTop);
          expect(colours.foreground[3]).toBeGreaterThan(0);
          expect(colours.fillColour[3]).toBeGreaterThan(0);
          expect(colours.fillOpacity).toBeGreaterThan(0);
          expect(colours.fillOpacity).toBeLessThanOrEqual(1);
          expect(colours.textOpacity).toBe(1);
          expect(Number(colours.labelZ), `${paint.id}: native label is above private fill`).toBeGreaterThan(
            Number(colours.fillZ),
          );
          expect(
            contrastRatio(hex(colours.baseText), hex(colours.baseGround)),
            `${paint.id}: actual busy words over base paint`,
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrastRatio(hex(colours.filledText), hex(colours.filledGround)),
            `${paint.id}: actual words remain above the full clipped fill`,
          ).toBeGreaterThanOrEqual(4.5);
          await expect(download).toHaveAttribute('aria-busy', 'true');
          await expect(download.locator('[data-console-work] > span')).toHaveCSS(
            'transform',
            'matrix(0, 0, 0, 1, 0, 0)',
          );
          expect(release.served()).toBe(0);
        }
        expect(
          await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour),
        ).toEqual({ ok: true });
        await expect(win.locator('html')).toHaveAttribute('data-appearance', colour);
        await download.evaluate(async (button) => {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          await Promise.all(
            button
              .getAnimations({ subtree: true })
              .filter((animation) => animation instanceof CSSTransition)
              .map((animation) => animation.finished.catch(() => undefined)),
          );
        });
      }
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-busy-zero.png`) });
      const firstOperation = await download.getAttribute('data-work-id');
      expect(firstOperation).toBeTruthy();
      await dialog.getByRole('button', { name: 'Stop', exact: true }).click();
      await expect(download).toBeEnabled();
      await expect(download).not.toHaveAttribute('aria-busy', 'true');
      await expect(download.locator('[data-console-work]')).toHaveCount(0);
      await expect(download.locator('[data-console-work-label]')).not.toHaveAttribute('data-done', '');
      await expect(download.locator('[data-console-ring]')).toHaveCount(0);
      await assertTarget();
      await download.click();
      await expect(dialog).toContainText('Waiting: the stream is on air or recording');
      expect(await download.getAttribute('data-work-id')).not.toBe(firstOperation);
      await onAir(false);
      await expect
        .poll(async () => {
          const view = await win.evaluate(() => (globalThis as PageGlobals).drashti.updates.view());
          return (
            view.phase === 'downloading' &&
            view.progress !== null &&
            view.progress.done > 0 &&
            view.progress.done < view.progress.total
          );
        })
        .toBe(true);
      await expect(download).toHaveAttribute('aria-busy', 'true');
      await expect(download.locator('[data-console-work-label]')).not.toHaveAttribute('data-done', '');
      await assertTarget();
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-busy-progress.png`) });
      // Bytes remain actual: no fabricated duration-driven fraction or early success while downloading.
      await expect(dialog.getByTestId('updates-ready')).toContainText('Downloaded and checked', {
        timeout: 30_000,
      });
      // Done is said aloud since alpha.31 (4a639b768).
      await expect(download).toHaveAccessibleName('Download — Done');
      await expect(download.locator('[data-console-work-label]')).toHaveAttribute('data-done', '');
      await expect(download).not.toHaveAttribute('data-console-work-morph', 'bar');
      await assertTarget();
      await expect(dialog.getByTestId('updates-install-on-quit')).toBeEnabled();
      await dialog.screenshot({ path: info.outputPath(`${colour}-work-done.png`) });
      // Only the disabled status origin retires. The actual install choice is already available above.
      await expect(download).toHaveCount(0, { timeout: 3000 });
      await expect(dialog.getByTestId('updates-install-on-quit')).toBeEnabled();
    } finally {
      await app.close();
      release.close();
    }
  });
}
