import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { streamPage } from './stream-helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/*
 * The Stream panel, alpha.27's A pass (ui-top11, 9 Dec 2026, for the owner's "please fix all UI issues"): what a sweep
 * of it found at 1024 × 645 to 1920 × 1080 in White, Black and a contrast theme (forced colours), each fix pinned here.
 */

/** The Stream panel open at CI's window, its On air controls in. */
async function openStream(app: ElectronApplication, win: Page): Promise<Locator> {
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.getByTestId('open-stream').click();
  await streamPage(app);
  const panel = win.getByTestId('stream-panel');
  await expect(panel.getByTestId('go-live')).toBeVisible();
  return panel;
}

const NO_KEY = 'Paste the stream key in Stream settings to go live.';

test('the Stream panel opens at CI’s 1024 × 645 with On air in view: Go live…, what it says beside it and the line under it, the Program picture no taller than leaves them room and still the panel’s width (ui-top11’s A pass: all three under the picture before)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const panel = await openStream(app, win);
  // A new profile has no key: Go live… is off, and the line under it says why.
  await expect(panel.getByTestId('go-live')).toBeDisabled();
  await expect(panel.getByText(NO_KEY, { exact: true })).toBeAttached();
  const seen = () =>
    panel.evaluate((p, noKey) => {
      const goLive = p.querySelector('[data-testid="go-live"]');
      let body = goLive?.parentElement ?? null;
      while (body && !/(auto|scroll)/u.test(getComputedStyle(body).overflowY)) body = body.parentElement;
      if (!goLive || !body) return null;
      const b = body.getBoundingClientRect();
      const top = b.top + body.clientTop;
      const bottom = top + body.clientHeight;
      // How far each is out of the body's view (px), none of it when 0 or less.
      const out = (el: Element | null | undefined) => {
        if (!el) return Infinity;
        const r = el.getBoundingClientRect();
        return Math.max(top - r.top, r.bottom - bottom);
      };
      const picture = p.querySelector('[data-a11y-picture]')?.getBoundingClientRect();
      return {
        scrolled: body.scrollTop,
        out: {
          goLive: out(goLive),
          state: out(p.querySelector('[data-testid="stream-live-state"]')),
          line: out([...p.querySelectorAll('p')].find((x) => x.textContent === noKey)),
        },
        picture: picture?.height ?? 0,
        pictureWidth: picture?.width ?? 0,
        bodyWidth: body.clientWidth - parseFloat(getComputedStyle(body).paddingLeft) * 2,
      };
    }, NO_KEY);
  // As the sheet has slid in.
  await expect
    .poll(async () => {
      const s = await seen();
      return s ? Math.max(s.out.goLive, s.out.state, s.out.line) : Infinity;
    })
    .toBeLessThanOrEqual(0.5);
  const s = await seen();
  expect(s?.scrolled, 'the body as it opened').toBe(0);
  // Still a picture to judge the stream by: the panel's whole width, at least 300 px tall.
  expect(s?.pictureWidth ?? 0).toBeCloseTo(s?.bodyWidth ?? -1, 0);
  expect(s?.picture ?? 0).toBeGreaterThanOrEqual(300);
  await app.close();
});
