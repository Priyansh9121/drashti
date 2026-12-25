import { expect, test, type Page } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { dispatch } from '../helpers/seeing/hall-looks';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The small controls' 32 px targets (ui/buttons/hit-areas.css) are fixed boxes, which no scroller or fold clips. A control
 * scrolled or folded out of sight must leave nothing behind that takes a press meant for what is drawn there.
 */
const COMPACT =
  '[data-testid="help-toggle"],[data-testid="zoom-out"],[data-testid="zoom-fit"],[data-testid="zoom-in"],[data-testid^="live-zoom-"],[data-testid^="flow-zoom-"],[data-testid="sound-status"],[data-testid="sound-warning"],[data-testid="sound-mute-audio"],[data-testid="sound-mute-video"],[data-strip] button,[data-targets31] button,[data-tool-keys31] button,[data-empty-action] button,.arrangement-list-head > button,.arrangement-wallpaper-row > button';

const strays = (win: Page) =>
  win.evaluate(async (compact) => {
    const ROOM = 7; // the widest half gap a target may take past its button
    const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const clip = (n: Element) => {
      const c = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (let p = n.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const r = p.getBoundingClientRect();
        c.left = Math.max(c.left, r.left);
        c.top = Math.max(c.top, r.top);
        c.right = Math.min(c.right, r.right);
        c.bottom = Math.min(c.bottom, r.bottom);
      }
      return c;
    };
    const bad = new Set<string>();
    let looked = 0;
    let hidden = 0;
    const look = (at: string) => {
      for (const n of document.querySelectorAll<HTMLElement>(compact)) {
        const b = n.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        looked++;
        const c = clip(n);
        if (b.bottom <= c.top || b.top >= c.bottom || b.right <= c.left || b.left >= c.right) hidden++;
        for (let x = b.left - 8; x <= b.right + 8; x += 2)
          for (let y = b.top - 8; y <= b.bottom + 8; y += 2) {
            if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
            if (document.elementFromPoint(x, y)?.closest(compact) !== n) continue;
            const inSight =
              x >= c.left - ROOM && x <= c.right + ROOM && y >= c.top - ROOM && y <= c.bottom + ROOM;
            const nearIt = b.bottom > c.top && b.top < c.bottom && b.right > c.left && b.left < c.right;
            if (!inSight || !nearIt)
              bad.add(
                `${at}: ${n.dataset['testid'] ?? n.tagName} takes a press at ${x.toFixed(0)},${y.toFixed(0)}`,
              );
          }
      }
    };
    look('as it opens');
    const scrollers = [...document.querySelectorAll<HTMLElement>('*')].filter(
      (n) => n.scrollHeight > n.clientHeight + 4 && /auto|scroll/u.test(getComputedStyle(n).overflowY),
    );
    for (const [i, s] of scrollers.entries()) {
      const was = s.scrollTop;
      const name = `${s.dataset['testid'] ?? s.className.slice(0, 30)} #${String(i)}`;
      for (const part of [0.25, 0.5, 0.75, 1]) {
        s.scrollTop = (s.scrollHeight - s.clientHeight) * part;
        await settle();
        look(`${name} at ${String(part)}`);
      }
      // And with each control just gone past an edge, a pixel or two: what its target has past its button is there still.
      s.scrollTop = 0;
      const box = s.getBoundingClientRect();
      const past = new Set<number>();
      for (const n of s.querySelectorAll<HTMLElement>(compact)) {
        const b = n.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        for (const px of [1, 2])
          for (const at of [b.bottom - box.top + px, b.top - box.bottom - px])
            if (at > 0 && at < s.scrollHeight - s.clientHeight) past.add(Math.round(at));
      }
      for (const at of [...past].sort((a, b) => a - b).slice(0, 60)) {
        s.scrollTop = at;
        await settle();
        look(`${name} at ${String(at)} px`);
      }
      s.scrollTop = was;
      await settle();
    }
    return { bad: [...bad].slice(0, 12), looked, hidden, scrollers: scrollers.length };
  }, COMPACT);

for (const mode of ['pro', 'simple'] as const)
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1440, height: 860 },
  ])
    test(`${mode} ${String(size.width)} × ${String(size.height)}: no small control out of sight takes a press`, async () => {
      const { app } = await launchApp();
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
        await sizeOperatorWindow(app, win, size);
        const id = await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          for (let i = 1; i <= 12; i++) await d.music.create(`Placeholder list ${String(i)}`);
          const made = await d.library.newFromWords('Hidden hits', 'First\n\nSecond\n\nThird');
          if (!made.ok) throw new Error(made.message);
          return made.id;
        });
        // Simple Mode refuses new playlists, so it comes on once they are made.
        await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
        expect((await dispatch(win, { type: 'goLive', presentationId: id, slideIndex: 0 })).ok).toBe(true);
        for (const tool of ['audio', 'messages', 'timers', 'lower-thirds']) {
          const chip = win.getByTestId(`tool-rail-${tool}`);
          if (mode === 'pro' && (await chip.count()) === 1) await chip.click();
          const seen = await strays(win);
          console.log('HIDDEN_HITS', mode, size.width, tool, JSON.stringify(seen));
          expect(seen.looked, 'small controls were looked at').toBeGreaterThan(0);
          expect(seen.bad).toEqual([]);
          if (mode === 'simple') break;
        }
      } finally {
        await app.close();
      }
    });
