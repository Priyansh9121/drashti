import { expect, test, type Locator } from '@playwright/test';
import { openLibrary, closeLibrary, letTimePass, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';
async function controlPaint30(control: Locator) {
  return control.evaluate((n) =>
    [
      ...n.querySelectorAll<HTMLElement>(
        '[data-console-label30],[data-console-icon30],[data-console-motion-paint30]',
      ),
    ].map((p) => {
      const style = getComputedStyle(p);
      return { text: p.textContent, transform: style.transform, translate: style.translate };
    }),
  );
}
for (const [mode, colour] of [
  ['pro', '15'],
  ['simple', '63'],
] as const)
  test(`${mode}/${colour}: protected controls never move; settled private text stays sharp and fixed`, async () => {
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
        await win.mouse.down();
        await letTimePass(win, 130, 'a protected control remains held past the private90ms press transition');
        const held = await controlPaint30(control);
        expect
          .soft(held, (await control.getAttribute('data-testid')) ?? (await control.innerText()))
          .toEqual(baseline);
        expect.soft(await control.boundingBox()).toEqual(box);
        await win.mouse.move(1, 1);
        await win.mouse.up();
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
