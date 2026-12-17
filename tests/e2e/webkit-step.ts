import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test } from '@playwright/test';
import type { Engine } from './devices';

/*
 * A phone page's call in Safari's engine, bounded and named (O61/O62, the lead's ruling of 17 Dec 2026). GA29i's Mac 3/5
 * (job 153882085859): from about 01:07 Playwright's WebKit stopped answering on CI's virtual Mac, four tries in a row in
 * fresh workers (phone-swipes :406 twice, phone-targets :101 twice), each only "Test timeout of 180000ms exceeded" with
 * nothing named, though every WebKit test before them and the swipes' Chrome variant passed, and nothing in the phone
 * pages changed since alpha.28. An evaluate has no limit of its own in Playwright (a device's actions and navigations
 * have 30 s: devices.ts), so a page that stops answering held each test its whole 180 s. Through this each such call is
 * a step of its own, WEBKIT_STEP_MS at most: a hang fails there by its name, and one WEBKIT-HANG line says what WebKit
 * was doing then. Chrome's engine runs the call as before. Nothing passes that failed before: it fails sooner, named.
 */

/** How long one WebKit call may go unanswered (ms): a device's own limit for an action (devices.ts). */
export const WEBKIT_STEP_MS = 30_000;
/** How long the hang's line waits for the page's readyState (ms): a page that answers nothing still gets its line. */
const READY_STATE_MS = 2_000;

/** A hang's own failure, told apart from the call's own. */
class WebKitHang extends Error {}

const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';

/** Drashti's computer's WebKit processes, counted from its process list (or why they could not be). */
function webkitProcesses(): Record<string, number> | string {
  try {
    const list =
      process.platform === 'win32'
        ? execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 5_000 })
        : execFileSync('ps', ['-A', '-o', 'command='], { encoding: 'utf8', timeout: 5_000 });
    const lines = list.split('\n');
    const count = (pattern: RegExp) => lines.filter((line) => pattern.test(line)).length;
    return {
      webkit: count(/webkit/iu),
      playwright: count(/ms-playwright[\\/]webkit/iu),
      webContent: count(/WebKit\.WebContent|WebKitWebProcess/iu),
    };
  } catch (error) {
    return `unread: ${firstLine(error)}`;
  }
}

/** One line for a WebKit call that went unanswered: what, where the page is, its readyState, WebKit's processes. */
async function sayHang(page: Page, what: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const readyState = page.isClosed()
    ? '(page closed)'
    : await Promise.race([
        page.evaluate(() => document.readyState).catch((error: unknown) => `failed: ${firstLine(error)}`),
        new Promise<string>((resolve) => {
          timer = setTimeout(() => {
            resolve(`no answer in ${String(READY_STATE_MS / 1000)} s`);
          }, READY_STATE_MS);
        }),
      ]);
  clearTimeout(timer);
  console.info(
    `WEBKIT-HANG ${JSON.stringify({ what, ms: WEBKIT_STEP_MS, url: page.isClosed() ? '(page closed)' : page.url(), readyState, processes: webkitProcesses() })}`,
  );
}

/**
 * `call` on `page` (a phone's, in `engine`): in Safari's engine a step named `what`, failing by that name once
 * WEBKIT_STEP_MS pass with no answer, its WEBKIT-HANG line said first. In Chrome's engine, `call` as it is.
 */
export async function webkitStep<T>(
  page: Page,
  engine: Engine,
  what: string,
  call: () => Promise<T>,
): Promise<T> {
  if (engine !== 'webkit') return call();
  return test.step(`WebKit: ${what}`, async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new WebKitHang(`WebKit: ${what}: no answer in ${String(WEBKIT_STEP_MS / 1000)} s`));
      }, WEBKIT_STEP_MS);
    });
    try {
      return await Promise.race([call(), late]);
    } catch (error) {
      if (error instanceof WebKitHang) await sayHang(page, what);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  });
}
