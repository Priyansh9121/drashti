import type { Page } from '@playwright/test';
import type { PageGlobals } from './helpers';
import type { BasicsScrollerObservation } from './ui29-basics-contract';

/** Matches the published native6 adapter, not the review's .strip/.card markup or arbitrary overflow panels. */
export const NATIVE_BASICS_STRIP =
  '.arrangement-grid:is([data-arrangement="big-live"],[data-arrangement="video-watch"]) [data-arrangement-slot="middle"] [data-playlist-layout="grid"][data-playlist-filmstrip] :is([data-testid="slide-list"],[data-testid="slide-rows"])';

/** Actual native key/geometry observations. No tabIndex injection, fake cards, show command or copied UI. */
export async function measureBasicsScrolling(
  page: Page,
  selectors: string[],
  expectedClassicScrollbarHeight?: 11,
) {
  const discovered = await page.evaluate(
    ({ selectors, native }) => {
      const path = (element: Element) => {
        if (element.id && document.querySelectorAll(`#${CSS.escape(element.id)}`).length === 1)
          return `#${CSS.escape(element.id)}`;
        const test = element.getAttribute('data-testid');
        const named = test ? `[data-testid="${CSS.escape(test)}"]` : null;
        if (named && document.querySelectorAll(named).length === 1) return named;
        const parts: string[] = [];
        for (let at: Element | null = element; at && at !== document.documentElement; at = at.parentElement)
          parts.unshift(
            `${at.tagName.toLowerCase()}:nth-child(${at.parentElement ? [...at.parentElement.children].indexOf(at) + 1 : 1})`,
          );
        return `html > ${parts.join(' > ')}`;
      };
      const roots = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]);
      const nodes = [...new Set(roots.flatMap((root) => [root, ...root.querySelectorAll('*')]))];
      return nodes
        .filter((node) => {
          const css = getComputedStyle(node),
            rect = node.getBoundingClientRect();
          if (
            node.closest('[hidden],[inert],[data-a11y-picture]') ||
            css.display === 'none' ||
            css.visibility !== 'visible' ||
            !rect.width ||
            !rect.height ||
            rect.bottom <= 0 ||
            rect.right <= 0 ||
            rect.top >= innerHeight ||
            rect.left >= innerWidth
          )
            return false;
          return (
            node.matches(native) ||
            (['auto', 'scroll'].includes(css.overflowX) && node.scrollWidth > node.clientWidth)
          );
        })
        .map((node) => ({
          element: path(node),
          arrangement:
            node.closest('[data-testid="arrangement-grid"]')?.getAttribute('data-arrangement') ?? null,
          nativeHost: node.matches(native) && getComputedStyle(node).gridAutoFlow.startsWith('column'),
          clientWidth: node.clientWidth,
          scrollWidth: node.scrollWidth,
          clientHeight: node.clientHeight,
          scrollHeight: node.scrollHeight,
          cardCount: node.querySelectorAll('[data-testid="slide-thumb"]').length,
        }));
    },
    { selectors, native: NATIVE_BASICS_STRIP },
  );
  const scrollers: BasicsScrollerObservation[] = [];
  const evidence: unknown[] = [];
  for (const found of discovered) {
    const observation: BasicsScrollerObservation = {
      ...found,
      scrollbarCoverPx: null,
      lastCardCutPx: null,
      windowDriftPx: null,
      engineUnchanged: null,
      keyboard: null,
      cards: null,
      classicScrollbarHeight: null,
      ...(expectedClassicScrollbarHeight === undefined ? {} : { expectedClassicScrollbarHeight }),
    };
    if (!found.nativeHost) {
      scrollers.push(observation);
      continue;
    }
    const host = page.locator(found.element);
    const bookmark = await host.evaluate((node) => {
      const at = document.activeElement;
      const parts: string[] = [];
      for (let element = at; element && element !== document.documentElement; element = element.parentElement)
        parts.unshift(
          `${element.tagName.toLowerCase()}:nth-child(${element.parentElement ? [...element.parentElement.children].indexOf(element) + 1 : 1})`,
        );
      return {
        left: node.scrollLeft,
        x: scrollX,
        y: scrollY,
        focus: at instanceof HTMLElement ? `html > ${parts.join(' > ')}` : null,
      };
    });
    const snapshot = () =>
      page.evaluate(async () => {
        try {
          return JSON.stringify((await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
        } catch {
          return null;
        }
      });
    const readKey = async (key: string) => {
      await page.keyboard.press(key);
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
      return host.evaluate((node) => ({
        left: node.scrollLeft,
        x: scrollX,
        y: scrollY,
        focused: document.activeElement === node,
      }));
    };
    const positions: { left: number; x: number; y: number; focused: boolean }[] = [];
    const before = await snapshot();
    try {
      if (found.scrollWidth > found.clientWidth) {
        const focused = await host.evaluate((node) => {
          if (!(node instanceof HTMLElement) || node.tabIndex < 0) return false;
          node.focus({ preventScroll: true });
          return document.activeElement === node;
        });
        if (focused) {
          const home = await readKey('Home'),
            right = await readKey('ArrowRight'),
            end = await readKey('End');
          positions.push(home, right, end);
          observation.keyboard = {
            initial: bookmark.left,
            home: home.left,
            right: right.left,
            end: end.left,
            left: Number.NaN,
            restored: Number.NaN,
            focused: home.focused && right.focused && end.focused,
          };
        }
      }
      const geometry = await host.evaluate((node) => {
        const rect = node.getBoundingClientRect(),
          css = getComputedStyle(node);
        const cards = [...node.querySelectorAll<HTMLElement>('[data-testid="slide-thumb"]')].filter(
          (card) => {
            const s = getComputedStyle(card),
              r = card.getBoundingClientRect();
            return s.display !== 'none' && s.visibility === 'visible' && r.width > 0 && r.height > 0;
          },
        );
        const borderY = parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth);
        const classic = Number.isInteger(rect.height)
          ? Math.max(
              0,
              (node instanceof HTMLElement ? node.offsetHeight : rect.height) - node.clientHeight - borderY,
            )
          : null;
        const pseudo = getComputedStyle(node, '::-webkit-scrollbar');
        const hidden = css.scrollbarWidth === 'none' || pseudo.display === 'none';
        const declared = /^\d+(?:\.\d+)?px$/u.test(pseudo.height) ? parseFloat(pseudo.height) : null;
        const overflow = node.scrollWidth > node.clientWidth;
        // clientHeight excludes a classic scrollbar. An unknown overlay thickness is never inferred as zero.
        const overlay = !overflow || hidden || (classic !== null && classic > 0) ? 0 : declared;
        const bottom = rect.top + node.clientTop + node.clientHeight;
        const scrollbarCoverPx =
          overlay === null
            ? null
            : Math.max(0, ...cards.map((card) => card.getBoundingClientRect().bottom - (bottom - overlay)));
        const last = cards.at(-1)?.getBoundingClientRect();
        const cardBoxes = cards.map((card) => {
          const parts: string[] = [];
          for (let at: Element | null = card; at && at !== document.documentElement; at = at.parentElement)
            parts.unshift(
              `${at.tagName.toLowerCase()}:nth-child(${at.parentElement ? [...at.parentElement.children].indexOf(at) + 1 : 1})`,
            );
          const box = card.getBoundingClientRect();
          return {
            element: `html > ${parts.join(' > ')}`,
            left: box.left,
            top: box.top,
            width: box.width,
            height: box.height,
          };
        });
        let left = 0,
          top = 0,
          right = innerWidth,
          floor = innerHeight;
        for (let at: Element | null = node; at; at = at.parentElement) {
          const s = getComputedStyle(at),
            b = at.getBoundingClientRect();
          if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX)) {
            left = Math.max(left, b.left + at.clientLeft);
            right = Math.min(right, b.left + at.clientLeft + at.clientWidth);
          }
          if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowY)) {
            top = Math.max(top, b.top + at.clientTop);
            floor = Math.min(floor, b.top + at.clientTop + at.clientHeight);
          }
        }
        return {
          scrollbarCoverPx,
          lastCardCutPx: last
            ? Math.max(0, left - last.left, last.right - right, top - last.top, last.bottom - floor)
            : null,
          cardCount: cards.length,
          cards: cardBoxes,
          classicScrollbarHeight: classic,
          overlayScrollbarHeight: overlay,
          reservedBottomPadding: css.paddingBottom,
          lastCard: last
            ? {
                x: last.x,
                y: last.y,
                width: last.width,
                height: last.height,
                left: last.left,
                right: last.right,
                top: last.top,
                bottom: last.bottom,
              }
            : null,
          client: { left, top, right, bottom: floor },
        };
      });
      observation.cardCount = geometry.cardCount;
      observation.scrollbarCoverPx = geometry.scrollbarCoverPx;
      observation.lastCardCutPx = geometry.lastCardCutPx;
      observation.cards = geometry.cards;
      observation.classicScrollbarHeight = geometry.classicScrollbarHeight;
      evidence.push({ element: found.element, geometry });
      if (observation.keyboard) {
        const left = await readKey('ArrowLeft');
        positions.push(left);
        observation.keyboard.left = left.left;
        observation.keyboard.focused &&= left.focused;
      }
      const after = await snapshot();
      observation.engineUnchanged = before === null || after === null ? null : before === after;
    } finally {
      await host.evaluate((node, bookmark) => {
        node.scrollTo({ left: bookmark.left, behavior: 'instant' });
        const prior = bookmark.focus ? document.querySelector(bookmark.focus) : null;
        if (prior instanceof HTMLElement && prior.isConnected) prior.focus({ preventScroll: true });
      }, bookmark);
      const restored = await host.evaluate((node) => ({
        left: node.scrollLeft,
        x: scrollX,
        y: scrollY,
        focused: document.activeElement === node,
      }));
      positions.push(restored);
      observation.windowDriftPx = Math.max(
        0,
        ...positions.flatMap((at) => [Math.abs(at.x - bookmark.x), Math.abs(at.y - bookmark.y)]),
      );
      if (observation.keyboard) observation.keyboard.restored = restored.left;
    }
    scrollers.push(observation);
  }
  const monitorFrames = await page.evaluate(() => {
    return [...document.querySelectorAll('.arrangement-grid[data-arrangement="video-watch"]')]
      .filter((grid) => {
        const rect = grid.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && !grid.closest('[hidden],[inert]');
      })
      .map((grid) => {
        const frame = (selector: string) => {
          const found = [...grid.querySelectorAll(selector)].filter((node) => {
            const css = getComputedStyle(node),
              box = node.getBoundingClientRect();
            return (
              css.display !== 'none' &&
              css.visibility === 'visible' &&
              Number(css.opacity) > 0 &&
              box.width > 0 &&
              box.height > 0
            );
          });
          if (found.length !== 1) return null;
          const box = found[0]?.getBoundingClientRect();
          return box ? { element: selector, width: box.width, height: box.height } : null;
        };
        return {
          element: 'N LIVE/NEXT',
          arrangement: 'video-watch',
          live: frame('[data-testid="live-preview"]'),
          next: frame('[data-testid="arrangement-next-preview"]') ?? frame('[data-testid="next-up"]'),
        };
      });
  });
  return { scrollers, evidence, monitorFrames };
}
