import { expect, test, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchMotionApp } from '../helpers/operator-motion-native';
import type { PageGlobals } from '../helpers/helpers';
import { compactHit30 } from './compact-hit';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { hitPadding30 } from '../../../src/renderer/src/ui/buttons/hit-areas.fixture';

test('named CSS targets:32px, half gaps, native edge clicks and no scrolling inflation or injected nodes', async () => {
  const { app, win } = await launchMotionApp();
  try {
    expect(await win.evaluate(() => CSS.supports('anchor-scope', '--compact-target30'))).toBe(true);
    expect(await win.locator('[data-hit-area30]').count()).toBe(0);
    const before = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
    const css = readFileSync(join(process.cwd(), 'src/renderer/src/ui/buttons/hit-areas.css'), 'utf8');
    await win.evaluate(async (css) => {
      const f = document.createElement('iframe');
      f.id = 'compact-target-fixture30';
      f.style.cssText =
        'position:fixed;left:40px;top:80px;width:620px;height:350px;z-index:2147483647;border:0;background:white';
      const loaded = new Promise<void>((resolve) =>
        f.addEventListener('load', () => resolve(), { once: true }),
      );
      f.srcdoc = `<style>${css}button{position:absolute;width:28px;height:28px;padding:0;border:0;background:#ddd;color:#111;box-sizing:border-box}#help{left:60px;top:60px;width:20px;height:20px}#out{left:60px;top:140px}#fit{left:90px;top:140px}#in{left:120px;top:140px}#ordinary{left:250px;top:60px;width:20px;height:20px}</style><body class="editor"><button id="help" data-testid="help-toggle">?</button><button id="out" data-testid="zoom-out">−</button><button id="fit" data-testid="zoom-fit">Fit</button><button id="in" data-testid="zoom-in">+</button><button id="ordinary">X</button></body>`;
      document.body.append(f);
      await loaded;
      const d = f.contentDocument;
      if (!d) throw new Error('No target fixture');
      for (const n of d.querySelectorAll('button'))
        n.addEventListener('click', () => {
          n.dataset['clicks'] = String(Number(n.dataset['clicks'] ?? 0) + 1);
        });
    }, css);
    const frame = win.frameLocator('#compact-target-fixture30');
    const help = frame.locator('#help'),
      hb = await help.boundingBox(),
      ht = await compactHit30(help);
    if (!hb) throw new Error('No Help box');
    expect([ht.width, ht.height]).toEqual([32, 32]);
    expect(
      await help.evaluate((n) => [
        n.clientWidth,
        n.scrollWidth,
        n.clientHeight,
        n.scrollHeight,
        n.childElementCount,
      ]),
    ).toEqual([20, 20, 20, 20, 0]);
    await win.mouse.click(ht.x + 1, ht.y + ht.height / 2);
    await expect(help).toHaveAttribute('data-clicks', '1');
    expect(await help.boundingBox()).toEqual(hb);
    const zoom = [frame.locator('#out'), frame.locator('#fit'), frame.locator('#in')];
    const boxes = await Promise.all(zoom.map((n) => n.boundingBox()));
    if (boxes.some((b) => !b)) throw new Error('Missing zoom box');
    const rects = boxes.map((b) => {
      if (!b) throw new Error('No box');
      return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
    });
    const targets = await Promise.all(zoom.map((n) => compactHit30(n)));
    for (const [i, n] of zoom.entries()) {
      const b = boxes[i],
        r = rects[i],
        t = targets[i];
      if (!b || !r || !t) throw new Error('Missing target');
      const pad = hitPadding30(r, rects);
      expect(t).toEqual({
        x: b.x - pad.left,
        y: b.y - pad.top,
        width: b.width + pad.left + pad.right,
        height: b.height + pad.top + pad.bottom,
      });
      expect(
        await n.evaluate((e) => [
          e.scrollWidth <= e.clientWidth,
          e.scrollHeight <= e.clientHeight,
          e.childElementCount,
        ]),
      ).toEqual([true, true, 0]);
      await win.mouse.click(t.x + t.width / 2, t.y + 1);
      await expect(n).toHaveAttribute('data-clicks', '1');
      expect(await n.boundingBox()).toEqual(b);
    }
    for (let i = 0; i < targets.length - 1; i++) {
      const a = targets[i],
        b = targets[i + 1];
      if (!a || !b) throw new Error('No adjacent targets');
      expect(a.x + a.width).toBeLessThanOrEqual(b.x);
    }
    expect(await frame.locator('#ordinary').evaluate((n) => getComputedStyle(n, '::before').content)).toBe(
      'none',
    );
    expect(await win.locator('[data-hit-area30]').count()).toBe(0);
    await win.evaluate(() => document.getElementById('compact-target-fixture30')?.remove());
    const after = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
    expect(after.state).toEqual(before.state);
    expect(after.rev).toBe(before.rev);
    expect(after.session).toBe(before.session);
  } finally {
    await app.close();
  }
});

/** How many whole pixels a press lands on the button over, across and down through its middle, and its drawn box. */
const reach = (button: Locator) =>
  button.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const x = Math.floor(box.left + box.width / 2);
    const y = Math.floor(box.top + box.height / 2);
    const pixels = (dx: number, dy: number) => {
      let n = 0;
      while (document.elementFromPoint(x + dx * (n + 1), y + dy * (n + 1))?.closest('button') === node) n++;
      return n;
    };
    const [up, down, left, right] = [pixels(0, -1), pixels(0, 1), pixels(-1, 0), pixels(1, 0)];
    return {
      drawn: { width: box.width, height: box.height },
      width: left + 1 + right,
      height: up + 1 + down,
      top: y - up,
      bottom: y + down,
      x,
    };
  });

test('the main window: its small standing keys are pressed over 32px, each on its own box, none moved', async () => {
  const { app, win } = await launchMotionApp();
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.getByTestId('tool-rail-audio').click();
    const keys: [string, number][] = [
      ['library-button', 28],
      ['sabha-flow-button', 28],
      ['wallpaper-button', 28],
      ['wallpaper-choose', 28],
      ['group-audio-toggle', 24],
      ['audio-add', 28],
    ];
    for (const [id, drawn] of keys) {
      const key = win.getByTestId(id);
      await expect(key).toBeVisible();
      await expect.poll(async () => (await reach(key)).height, { message: id }).toBe(32);
      const area = await reach(key);
      expect(area.drawn.height, id).toBeCloseTo(drawn, 1);
      // Its whole drawn box is its own: no neighbour's area lies over it.
      expect(area.width, id).toBeGreaterThanOrEqual(Math.max(32, Math.floor(area.drawn.width)));
    }
    const drawer = win.getByTestId('tool-drawer-scroll');
    expect(await drawer.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
    // A press outside what is drawn, inside the area.
    const choose = win.getByTestId('wallpaper-choose');
    const chooseAt = await reach(choose);
    await win.mouse.click(chooseAt.x, chooseAt.bottom);
    await expect(choose).toHaveAttribute('aria-expanded', 'true');
    await win.keyboard.press('Escape');
    await expect(choose).toHaveAttribute('aria-expanded', 'false');
    const toggle = win.getByTestId('group-audio-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const toggleAt = await reach(toggle);
    await win.mouse.click(toggleAt.x, toggleAt.top);
    // Folded: its heading stays shut, or goes with its tool.
    await expect(win.locator('[data-testid="group-audio-toggle"][aria-expanded="true"]')).toHaveCount(0);
    const library = win.getByTestId('library-button');
    const libraryAt = await reach(library);
    await win.mouse.click(libraryAt.x, libraryAt.bottom);
    await expect(win.getByTestId('library-sheet')).toBeVisible();
  } finally {
    await app.close();
  }
});
