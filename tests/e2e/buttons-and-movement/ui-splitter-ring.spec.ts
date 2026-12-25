import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * The live column's divider after a mouse drag (alpha.28 UI, ui29 R4; the owner's blue box): the drag keeps the focus
 * on the divider (its arrows stay the show's, Next and Previous slide, until the keyboard reaches it: K25), but draws
 * no focus ring, which only a keyboard focus shows (:focus-visible over :focus). Tab onto it and the ring is there.
 */

test('a mouse drag of the live column divider leaves no focus ring; Tab onto it shows one', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 720 });
    // The grid laid out for 1280 before the divider is measured (O104): it takes the window's width from its resize
    // event, a frame or more late on a busy page (bar-centre.spec.ts's sizedAndLaidOut). CI's Mac starts at its
    // 1024 work area, where the live column is 300 px, not 1280's 340: GA29u measured the divider there, at x 956, and
    // pressed LIVE's picture once the column had grown, the drag selecting the middle's words (both tries, trace read).
    await expect
      .poll(
        () =>
          win.evaluate(() => ({
            window: window.innerWidth,
            grid: Number(
              document.querySelector<HTMLElement>('[data-testid="arrangement-grid"]')?.dataset['windowWidth'],
            ),
          })),
        'the grid laid out for the window',
      )
      .toEqual({ window: 1280, grid: 1280 });
    await win.evaluate(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    const sep = win.getByRole('separator', { name: /live column/i });
    const box = await sep.boundingBox();
    if (!box) throw new Error('No live column divider');
    const x = box.x + box.width / 2;
    const y = box.y + 200;
    // What the press met, and the divider it was meant for (GA29u's Mac part 3, O103: focused false on both tries, never
    // here): kept so a failure says whether the press missed the divider, the divider was made again, or the focus moved.
    const pressedOn = await sep.evaluate(
      (el, [px, py]) => {
        (globalThis as { splitterAtPress?: Element }).splitterAtPress = el;
        return describe(document.elementFromPoint(px ?? 0, py ?? 0));
        function describe(node: Element | null): string {
          if (!node) return 'nothing';
          const role = node.getAttribute('role');
          const id = node.getAttribute('data-testid');
          const label = node.getAttribute('aria-label');
          return `${node.tagName.toLowerCase()}${role ? `[${role}]` : ''}${id ? `#${id}` : ''}${label ? ` "${label}"` : ''}`;
        }
      },
      [x, y],
    );
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x - 60, y, { steps: 6 });
    await win.mouse.up();
    await win.mouse.move(640, 300);

    const state = () =>
      sep.evaluate((el) => ({ focused: document.activeElement === el, ring: el.matches(':focus-visible') }));
    const afterDrag = await state();
    const why = afterDrag.focused
      ? ''
      : await sep.evaluate((el, pressed) => {
          const active = document.activeElement;
          const role = active?.getAttribute('role');
          const id = active?.getAttribute('data-testid');
          const label = active?.getAttribute('aria-label');
          return JSON.stringify({
            pressedOn: pressed,
            sameDivider: (globalThis as { splitterAtPress?: Element }).splitterAtPress === el,
            active: active
              ? `${active.tagName.toLowerCase()}${role ? `[${role}]` : ''}${id ? `#${id}` : ''}${label ? ` "${label}"` : ''}`
              : 'none',
            value: el.getAttribute('aria-valuenow'),
            window: [innerWidth, innerHeight],
          });
        }, pressedOn);
    expect(afterDrag, `the drag leaves the focus on the divider, without a ring ${why}`).toEqual({
      focused: true,
      ring: false,
    });

    // Tab onto it from the Tab stop before it: the keyboard's focus shows the ring.
    await sep.evaluate((el) => {
      const stops = [...document.querySelectorAll<HTMLElement>('*')].filter(
        (e) => e.tabIndex >= 0 && !e.hasAttribute('disabled') && e.getClientRects().length > 0,
      );
      stops[stops.indexOf(el as HTMLElement) - 1]?.focus();
    });
    await win.keyboard.press('Tab');
    expect(await state()).toEqual({ focused: true, ring: true });
  } finally {
    await app.close();
  }
});
