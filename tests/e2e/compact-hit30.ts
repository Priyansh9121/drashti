import type { Locator } from '@playwright/test';
/** The CSS target is fixed/anchored; unlike an injected child it has no scrolling box inside its button. */
export async function compactHit30(control: Locator) {
  const offset = await control.evaluate((n) => {
    const s = getComputedStyle(n, '::before'),
      r = n.getBoundingClientRect();
    if (s.position !== 'fixed' || s.content === 'none') throw new Error('No CSS-only compact target');
    return {
      x: parseFloat(s.left) - r.left,
      y: parseFloat(s.top) - r.top,
      width: parseFloat(s.width),
      height: parseFloat(s.height),
    };
  });
  const box = await control.boundingBox();
  if (!box || !Object.values(offset).every(Number.isFinite)) throw new Error('Unresolved compact target');
  return { x: box.x + offset.x, y: box.y + offset.y, width: offset.width, height: offset.height };
}
