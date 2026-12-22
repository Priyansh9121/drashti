import type { Page } from '@playwright/test';
/** The 6/4 gap and 8/4 edge floors from s65-a31-tests:a31-spacing.strict.ts.
 * Measure painted control rectangles inside their scroll clips. A scrolled-away Today tile's unpainted
 * DOM box must not be compared with the independently painted bottom bar. No gap/edge floor changes. */
const ROOM = { APART: 6, EDGE: 8 };
const SMALL_ROOM = { APART: 4, EDGE: 4 };
export async function nativeSpacingRoom30(win: Page, width: number) {
  return win.evaluate(
    ({ APART, EDGE }) => {
      const named = (e: Element) =>
        (e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? e.textContent.trim()).slice(0, 32);
      const paintedRect = (e: Element) => {
        const r = e.getBoundingClientRect();
        let left = r.left,
          right = r.right,
          top = r.top,
          bottom = r.bottom;
        // Keep viewport-edge failures: only actual ancestor overflow clips trim a painted rectangle.
        for (
          let p = e.parentElement;
          p && p !== document.body && p !== document.documentElement;
          p = p.parentElement
        ) {
          const style = getComputedStyle(p);
          const b = p.getBoundingClientRect();
          if (/^(auto|scroll|hidden|clip)$/u.test(style.overflowX)) {
            left = Math.max(left, b.left + p.clientLeft);
            right = Math.min(right, b.left + p.clientLeft + p.clientWidth);
          }
          if (/^(auto|scroll|hidden|clip)$/u.test(style.overflowY)) {
            top = Math.max(top, b.top + p.clientTop);
            bottom = Math.min(bottom, b.top + p.clientTop + p.clientHeight);
          }
        }
        return { left, right, top, bottom, width: right - left, height: bottom - top };
      };
      const controls = [
        ...document.querySelectorAll('button, a[href], input, select, [role="tab"], [role="switch"]'),
      ]
        .filter(
          (e) =>
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[inert]'),
        )
        .map((e) => ({
          e,
          r: paintedRect(e),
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
