import type { Locator } from '@playwright/test';
/**
 * The CSS target is fixed/anchored; unlike an injected child it has no scrolling box inside its button. Its place is told
 * from the inner edge of what holds it (`contain: layout`, ui/buttons/hit-areas.css), or from the window's where nothing does.
 */
export async function compactHit30(control: Locator) {
  const offset = await control.evaluate((n) => {
    const s = getComputedStyle(n, '::before'),
      r = n.getBoundingClientRect();
    if (s.position !== 'fixed' || s.content === 'none') throw new Error('No CSS-only compact target');
    let holder = n.parentElement;
    while (holder && !/layout|content|strict|paint/u.test(getComputedStyle(holder).contain))
      holder = holder.parentElement;
    const from = holder?.getBoundingClientRect();
    return {
      x: (from?.left ?? 0) + (holder?.clientLeft ?? 0) + parseFloat(s.left) - r.left,
      y: (from?.top ?? 0) + (holder?.clientTop ?? 0) + parseFloat(s.top) - r.top,
      width: parseFloat(s.width),
      height: parseFloat(s.height),
    };
  });
  const box = await control.boundingBox();
  if (!box || !Object.values(offset).every(Number.isFinite)) throw new Error('Unresolved compact target');
  return { x: box.x + offset.x, y: box.y + offset.y, width: offset.width, height: offset.height };
}
