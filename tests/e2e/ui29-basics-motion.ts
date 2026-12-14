import type { Page } from '@playwright/test';
import type { BasicsCheck } from './ui29-basics-contract';
import { letTimePass } from './helpers';

interface LayoutRecord {
  checks: BasicsCheck[];
  frames: number;
  missing: string[];
}

/** Functional geometry sampling only. This is not a frame-rate/Performance run or a JS scheduler census. */
export async function startBasicsLayoutWatch(page: Page, roots: string[]) {
  await page.evaluate((roots) => {
    const key = Symbol.for('drashti.ui29.basics.layout-watch');
    type WatchedWindow = typeof globalThis & Record<symbol, unknown>;
    const host = globalThis as WatchedWindow;
    if (host[key]) throw new Error('A basics layout watcher is already active');
    const seen = new Map<Element, { box: DOMRect; max: number; selector: string }>();
    const missing: string[] = [];
    let frame = 0,
      frames = 0;
    const observe = () => {
      frames++;
      for (const selector of roots) {
        const scopes = [...document.querySelectorAll(selector)];
        if (scopes.length === 0 && !missing.includes(selector)) missing.push(selector);
        for (const root of scopes) {
          const nodes = [
            root,
            ...root.querySelectorAll(
              'button, input, select, textarea, [role="button"], [role="switch"], [role="slider"], label, span, p, h1, h2, h3',
            ),
          ];
          for (const node of nodes) {
            if (node.closest('[data-a11y-picture], svg, [inert]')) continue;
            const css = getComputedStyle(node),
              box = node.getBoundingClientRect();
            if (css.display === 'none' || css.visibility !== 'visible' || box.width === 0 || box.height === 0)
              continue;
            // Paint-only decoration may move; text and actual interactive boxes are protected by this verdict.
            const interactive = node.matches(
              'button, input, select, textarea, [role="button"], [role="switch"], [role="slider"]',
            );
            const ownsText = [...node.childNodes].some(
              (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
            );
            if (!interactive && !ownsText) continue;
            const was = seen.get(node);
            if (was)
              was.max = Math.max(
                was.max,
                ...(['x', 'y', 'width', 'height'] as const).map((p) => Math.abs(box[p] - was.box[p])),
              );
            else
              seen.set(node, {
                box,
                max: 0,
                selector:
                  node.getAttribute('data-testid') ??
                  (node.id.length > 0 ? node.id : `${selector} ${node.tagName}.${node.className}`),
              });
          }
        }
      }
      frame = requestAnimationFrame(observe);
    };
    observe();
    host[key] = {
      stop: (): LayoutRecord => {
        cancelAnimationFrame(frame);
        Reflect.deleteProperty(host, key);
        return {
          frames,
          missing,
          checks: [...seen.values()].map((node) => ({
            kind: 'layout-drift',
            element: node.selector,
            actual: node.max,
          })),
        };
      },
    };
  }, roots);
  return {
    async stop(): Promise<LayoutRecord> {
      return page.evaluate(() => {
        const key = Symbol.for('drashti.ui29.basics.layout-watch');
        const watcher = (
          globalThis as typeof globalThis & Record<symbol, { stop: () => LayoutRecord } | undefined>
        )[key];
        if (!watcher) throw new Error('Missing actual basics layout watcher');
        return watcher.stop();
      });
    },
  };
}

/** Wait only the named existing app tokens for this reviewed interaction; no invented performance threshold. */
export async function waitBasicsTokens(page: Page, tokens: string[]) {
  const duration = await page.evaluate((tokens) => {
    const style = getComputedStyle(document.documentElement);
    const durations = tokens.map((token) => {
      if (!/^--(?:dur|delay|stagger)-[a-z-]+$/u.test(token))
        throw new Error(`Not an existing duration token: ${token}`);
      const value = style.getPropertyValue(token).trim();
      if (!/^\d+(?:\.\d+)?m?s$/u.test(value))
        throw new Error(`Unavailable actual duration ${token}: ${value}`);
      return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
    });
    if (durations.length === 0) throw new Error('Reviewed interaction must name its actual settle tokens');
    return durations.reduce((sum, value) => sum + value, 0);
  }, tokens);
  await letTimePass(page, duration, 'sample the entire actual token-backed interaction window');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => {
          resolve();
        }),
      ),
  );
}
