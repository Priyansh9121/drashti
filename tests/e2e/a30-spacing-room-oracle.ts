import type { Page } from '@playwright/test';
/** The unchanged DOM oracle and 6/4 gap, 8/4 edge floors from s65-a31-tests:a31-spacing.strict.ts.
 * Semantic AST SHA256: 2afd725e835f9acfcfe43865cb1bc4025882bce6384d32d0a50ba6048160e0b5.
 * Only the caller/fixture changes; no CSS trial, exclusion, predicate or threshold is added. */
const ROOM = { APART: 6, EDGE: 8 };
const SMALL_ROOM = { APART: 4, EDGE: 4 };
export async function nativeSpacingRoom30(win: Page, width: number) {
  return win.evaluate(
    ({ APART, EDGE }) => {
      const named = (e: Element) =>
        (e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? e.textContent.trim()).slice(0, 32);
      const controls = [
        ...document.querySelectorAll('button, a[href], input, select, [role="tab"], [role="switch"]'),
      ]
        .filter(
          (e) =>
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[inert]'),
        )
        .map((e) => ({
          e,
          r: e.getBoundingClientRect(),
          group: e.closest(
            '[role="tablist"], [role="group"], [role="radiogroup"], ul, ol, .arrangement-list-head',
          ),
          // A button drawn without a box of its own may sit closer: its words keep their own room.
          boxed: ((s) =>
            (s.borderTopWidth !== '0px' && !/[,/] 0\)$/.test(s.borderTopColor)) ||
            s.boxShadow !== 'none' ||
            !/[,/] 0\)$/.test(s.backgroundColor))(getComputedStyle(e)),
        }))
        .filter(({ r }) => r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight);
      const tight: string[] = [];
      const edge: string[] = [];
      const over: string[] = [];
      for (const [i, a] of controls.entries()) {
        const near = Math.min(a.r.left, innerWidth - a.r.right, innerHeight - a.r.bottom);
        if (near < EDGE) edge.push(`${named(a.e)} ${near.toFixed(0)}`);
        for (const b of controls.slice(i + 1)) {
          if (!a.boxed || !b.boxed) continue;
          if (a.e.contains(b.e) || b.e.contains(a.e) || (a.group && a.group === b.group)) continue;
          const x = Math.max(a.r.left, b.r.left) - Math.min(a.r.right, b.r.right);
          const y = Math.max(a.r.top, b.r.top) - Math.min(a.r.bottom, b.r.bottom);
          const gap = x < 0 ? y : y < 0 ? x : Infinity;
          if (gap < APART) tight.push(`${named(a.e)} | ${named(b.e)} ${gap.toFixed(0)}`);
        }
      }
      for (const e of document.querySelectorAll('body *')) {
        if (
          !(e instanceof HTMLElement) ||
          !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        )
          continue;
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        if (r.width < 4 || r.height < 4 || e.closest('[aria-hidden="true"], .sr-only, [aria-live]')) continue;
        const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
        if (words && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && s.textOverflow !== 'ellipsis')
          over.push(`${named(e)}: ${String(e.scrollWidth)} in ${String(e.clientWidth)}`);
        if (words && (r.right > innerWidth + 1 || (r.left < -1 && r.right > 0)))
          over.push(`${named(e)}: off the window`);
      }
      if (document.documentElement.scrollWidth > innerWidth) over.push('the window scrolls sideways');
      return { tight, edge, over };
    },
    width < 1200 ? SMALL_ROOM : ROOM,
  );
}
