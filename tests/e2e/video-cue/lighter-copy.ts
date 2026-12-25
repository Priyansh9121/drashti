import { expect, type Page } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';

/*
 * A video's lighter playing copy, settled before a test shows it (alpha.27, A wave: review11 §51, a28-windows-timing
 * §3). On a slow computer (src/main/convert/lighter-copies/proxy-plan.ts slowComputer: Chromium draws or decodes video in software,
 * or two cores or fewer; CI's Windows is one) a video beyond 1080p goes up only as that copy, once it is ready, and a
 * showing before then is refused ("preparing"). Until Drashti has checked the file, though, it goes up as it is: so a
 * test that shows one soon after start met either, by whether the idle scan (10 s after start, then each minute) or a
 * check as the video lands came first. Asking proxyStatus checks the file at once: the test waits for Drashti's word,
 * never for a clock, and holds whichever comes first. A copy is made only while nothing is up: ask before showing.
 */

type ProxyStatus = Awaited<ReturnType<PageGlobals['drashti']['media']['proxyStatus']>>;
/** Drashti's word on a video's lighter playing copy (proxyStatus). */
export type LighterCopy = Extract<ProxyStatus, { ok: true }>['proxy'];

/**
 * Drashti's word on `mediaId`'s lighter playing copy once settled: ready, or not needed on this computer. A copy
 * that failed or was stopped fails the test at once, with its message: matched as a state that ends the wait, not
 * thrown from the poll (review11 §51 asked; Playwright 1.63's expect.poll stops at a throw too, toPass is the one
 * that polls on, so plays-anything's wait already failed within a poll: 368 ms after a stop, measured 9 Dec 2026).
 */
export async function lighterCopySettled(
  win: Page,
  mediaId: string,
  timeout = 180_000,
): Promise<LighterCopy> {
  const status = async (): Promise<LighterCopy> => {
    const result = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.media.proxyStatus(id),
      mediaId,
    );
    if (!result.ok) throw new Error(result.message);
    return result.proxy;
  };
  let proxy = await status();
  await expect
    .poll(
      async () => {
        proxy = await status();
        return proxy.state;
      },
      { timeout, message: 'its lighter playing copy checked, then ready, not needed, failed or stopped' },
    )
    .toMatch(/^(?:ready|not-needed|failed|stopped)$/u);
  expect(proxy.state, `its lighter playing copy: ${proxy.state}, ${proxy.message ?? 'no message'}`).toMatch(
    /^(?:ready|not-needed)$/u,
  );
  return proxy;
}
