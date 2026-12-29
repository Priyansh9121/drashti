import { test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readProcesses } from '../../soak/meters';
import { allocated } from '../../soak/one-kind';
import { launchApp, letTimePass, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * What has the operator window drawn into a second picture as large as itself, at rest (alpha.33)? Parts of it are taken
 * away one after another, and the graphics process's own pictures read after each. By hand: A31_PASS=1.
 */
test('what has the window drawn twice at rest', async () => {
  test.skip(process.env['A31_PASS'] !== '1', 'started by hand: A31_PASS=1');
  test.setTimeout(900_000);
  const out = mkdtempSync(join(tmpdir(), 'drashti-a33-'));
  for (const more of [[], ['--force-color-profile=srgb']]) {
    const { app } = await launchApp(
      { DRASHTI_TEST_MOTION_AT_START: 'lively', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' },
      undefined,
      {},
      ['--force-device-scale-factor=2', ...more],
    );
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 2048, height: 1152 });
    await letTimePass(win, 45_000, 'all that is made ready at the start is made');
    const read = async (what: string) => {
      // One small thing changes for a while, so that the window is put together anew.
      await win.evaluate(
        () =>
          new Promise<void>((done) => {
            const dot = document.createElement('i');
            dot.style.cssText = 'position:fixed;right:9px;bottom:9px;width:2px;height:2px;z-index:99';
            document.body.append(dot);
            let n = 0;
            const step = () => {
              dot.style.background = n % 2 ? '#123' : '#132';
              if (n++ < 200) requestAnimationFrame(step);
              else {
                dot.remove();
                done();
              }
            };
            step();
          }),
      );
      const gpu = (await readProcesses(app)).find((p) => p.name === 'gpu');
      const { gpu: held = {} } = await allocated(app, join(out, 'pass.trace.json'), { gpu: gpu?.pid ?? 0 });
      const of = (k: string) => (held[k] ?? 0).toFixed(1);
      console.log(
        `PASS ${more.join(' ')} ${what}: gpu ${String(Math.round(gpu?.mb ?? 0))} MB; second pictures ${of('cc/resource_memory')}, shared images ${of('gpu/shared_images')}, dawn textures ${of('gpu/dawn/device_#/texture_#')}`,
      );
    };
    await read('as it is');
    const ways = await win.evaluate(() => {
      const large = [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width * r.height > innerWidth * innerHeight * 0.4;
      });
      return large.map((el, n) => {
        el.dataset['a33Large'] = String(n);
        const s = getComputedStyle(el);
        const said = Object.entries({
          opacity: s.opacity === '1' ? '' : s.opacity,
          filter: s.filter === 'none' ? '' : s.filter,
          backdrop: s.backdropFilter === 'none' ? '' : s.backdropFilter,
          blend: s.mixBlendMode === 'normal' ? '' : s.mixBlendMode,
          isolation: s.isolation === 'auto' ? '' : s.isolation,
          clip: s.clipPath === 'none' ? '' : s.clipPath,
          mask: s.maskImage === 'none' ? '' : s.maskImage.slice(0, 40),
          radius: s.borderRadius === '0px' || s.overflow === 'visible' ? '' : s.borderRadius,
          will: s.willChange === 'auto' ? '' : s.willChange,
          transform: s.transform === 'none' ? '' : s.transform,
        }).filter(([, v]) => v);
        return `${String(n)} ${el.tagName.toLowerCase()} ${el.dataset['testid'] ?? ''} .${el.className.toString().slice(0, 60)} ${said.map((x) => x.join(':')).join(' ')}`;
      });
    });
    console.log(`PASS large parts:\n  ${ways.join('\n  ')}`);
    for (const [what, css] of [
      [
        'no mask, filter, blend or see-through anywhere',
        '* { mask: none !important; filter: none !important; backdrop-filter: none !important; mix-blend-mode: normal !important; opacity: 1 !important; clip-path: none !important; }',
      ],
      ['and no rounded clip', '* { border-radius: 0 !important; }'],
      ['nothing in the page', 'body > * { display: none !important; }'],
    ] as const) {
      await win.addStyleTag({ content: css });
      await letTimePass(win, 1500, what);
      await read(what);
    }
    await app.close();
  }
});
