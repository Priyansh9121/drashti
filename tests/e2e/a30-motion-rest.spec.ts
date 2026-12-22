import { expect, test, type Locator } from '@playwright/test';
import { openLibrary, closeLibrary, letTimePass, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';
/** What lies on a key (its words, its icon), each with where it really stands from the key's own top left. */
async function controlPaint30(control: Locator) {
  return control.evaluate((n) => {
    const key = n.getBoundingClientRect();
    return [
      ...n.querySelectorAll<HTMLElement>(
        '[data-console-label30],[data-console-icon30],[data-console-motion-paint30]',
      ),
    ].map((p) => {
      const r = p.getBoundingClientRect();
      const tenth = (v: number) => Math.round(v * 10) / 10;
      return {
        text: p.textContent,
        // The band of light that crosses a gold key waits beside it: it is no part of the face, and stays.
        light: p.matches('[data-console-shine30], [data-console-shine30] *'),
        left: tenth(r.left - key.left),
        top: tenth(r.top - key.top),
        width: tenth(r.width),
        height: tenth(r.height),
      };
    });
  });
}
for (const [mode, colour] of [
  ['pro', 's58'],
  ['simple', 's37'],
] as const)
  test(`${mode}/${colour}: protected controls never move, their words go down 3 px with the key and no further; settled private text stays sharp and fixed`, async () => {
    const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
    try {
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
      await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
      await win.evaluate(
        async ({ colour }) => {
          const d = (globalThis as PageGlobals).drashti;
          await d.app.setMode('pro');
          await d.appearance.choose(colour);
        },
        { mode, colour },
      );
      await openLibrary(win);
      await win
        .getByTestId('presentation-list')
        .getByTestId('presentation-row')
        .filter({ hasText: 'Language test slides' })
        .click();
      await closeLibrary(win);
      await win.getByTestId('show-next').click();
      await win.getByTestId('show-next').click();
      if (mode === 'simple')
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      await expect(win.locator('.console-mode-group')).toHaveAttribute('data-console-mode', mode);
      await win.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        );
      });
      const before = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
      const controls = [
        win.getByTestId('show-next'),
        win.getByTestId('show-back'),
        ...(mode === 'pro' ? [win.getByTestId('show-oops')] : []),
        win.getByRole('button', { name: /^Black-out/u }),
        win.getByRole('button', { name: /^Clear all/u }),
      ];
      if (mode === 'simple') await expect(win.getByTestId('show-oops')).toHaveCount(0);
      for (const control of controls) {
        await expect(control).toBeEnabled();
        const box = await control.boundingBox();
        if (!box) throw new Error('No protected target');
        const baseline = await controlPaint30(control);
        await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        const name = (await control.getAttribute('data-testid')) ?? (await control.innerText());
        expect(
          baseline.filter((p) => !p.light && p.text).length,
          `${name}: its words were read`,
        ).toBeGreaterThan(0);
        // alpha.31's 3D keys (the owner, 22 Dec 2026): the face goes down 3 px into its tray, the words with it, in the
        // same frame on what changes the screens, never shrunk or moved aside. The key itself does not move at all.
        const down = baseline.map((p) => (p.light ? p : { ...p, top: Math.round((p.top + 3) * 10) / 10 }));
        await win.mouse.down();
        expect.soft(await controlPaint30(control), `${name}: down at once`).toEqual(down);
        await letTimePass(win, 130, 'a protected control remains held past every press transition');
        expect.soft(await controlPaint30(control), `${name}: still 3 px down, no further`).toEqual(down);
        expect.soft(await control.boundingBox(), `${name}: the key itself`).toEqual(box);
        await win.mouse.move(1, 1);
        await win.mouse.up();
        await expect.poll(() => controlPaint30(control), `${name}: back up`).toEqual(baseline);
      }
      const after = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
      expect(after.state).toEqual(before.state);
      expect(after.rev).toBe(before.rev);
      expect(after.session).toBe(before.session);
      await win.evaluate(async () => {
        await Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        );
      });
      const rest = () =>
        win.evaluate(() => {
          const visible = (n: HTMLElement) =>
            n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !n.closest('[inert]');
          const nodes = [
            ...document.querySelectorAll<HTMLElement>(
              '[data-console-label30],[data-console-icon30],[data-roll-number30]>span',
            ),
          ].filter(visible);
          const unsharp = nodes.flatMap((n) => {
            const s = getComputedStyle(n),
              m = new DOMMatrix(s.transform);
            return !m.isIdentity || !['none', 'blur(0px)'].includes(s.filter)
              ? [{ text: n.textContent, transform: s.transform, filter: s.filter }]
              : [];
          });
          const hints = [
            ...document.querySelectorAll<HTMLElement>('[style*="will-change"],[class*="will-change-"]'),
          ]
            .filter(visible)
            .map((n) => getComputedStyle(n).willChange)
            .filter((v) => v !== 'auto');
          return {
            unsharp,
            hints,
            boxes: nodes.map((n) => {
              const b = n.getBoundingClientRect();
              return { text: n.textContent, x: b.x, y: b.y, w: b.width, h: b.height };
            }),
            oldNumbers: document.querySelectorAll('[data-roll-old30]').length,
          };
        });
      const settled = await rest();
      expect(settled.unsharp).toEqual([]);
      expect(settled.hints).toEqual([]);
      expect(settled.oldNumbers).toBe(0);
      await letTimePass(win, 180, 'settled readable paint keeps the same coordinates across later frames');
      expect((await rest()).boxes).toEqual(settled.boxes);
      await win.screenshot({ path: test.info().outputPath(`${mode}-${colour}-settled.png`) });
    } finally {
      await app.close();
    }
  });
