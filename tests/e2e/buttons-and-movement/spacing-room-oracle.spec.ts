import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { nativeSpacingRoom30 } from './spacing-room-oracle';

test('room measures scroll-clipped paint and still rejects visible overlaps, narrow gaps and viewport overflow', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;inset:0;z-index:99999;pointer-events:none';
      const button = (name: string, css: string, parent: HTMLElement = host) => {
        const b = document.createElement('button');
        b.setAttribute('aria-label', name);
        b.textContent = name;
        b.style.cssText = `position:absolute;width:80px;height:24px;padding:0;border:1px solid black;background:white;color:black;${css}`;
        parent.append(b);
        return b;
      };
      const clip = document.createElement('div');
      clip.style.cssText = 'position:absolute;left:80px;top:100px;width:100px;height:40px;overflow:hidden';
      host.append(clip);
      button('probe-partial', 'left:10px;top:20px', clip);
      button('probe-hidden', 'left:10px;top:80px', clip);
      button('probe-clear', 'left:90px;top:146px');
      button('probe-overlap', 'left:90px;top:139px');
      button('probe-gap-a', 'left:250px;top:100px');
      button('probe-gap-b', 'left:332px;top:100px');
      button('probe-edge', 'left:-5px;top:200px');
      document.body.append(host);
    });
    const measured = await nativeSpacingRoom30(win, 1024);
    expect(measured.tight.some((s) => s.includes('probe-partial | probe-overlap'))).toBe(true);
    expect(measured.tight.some((s) => s.includes('probe-gap-a | probe-gap-b'))).toBe(true);
    expect(measured.tight.some((s) => s.includes('probe-partial | probe-clear'))).toBe(false);
    expect(measured.tight.some((s) => s.includes('probe-hidden'))).toBe(false);
    expect(measured.edge.some((s) => s.startsWith('probe-edge '))).toBe(true);
  } finally {
    await app.close();
  }
});
