import { expect, type Page } from '@playwright/test';

/**
 * Points at the notices as a person does (alpha.31, motion/notices/notice-stack.ts): two or more at once lie as a stack of cards,
 * the newest whole in front, and fan out under the pointer. Those behind can then be read and pressed as before.
 */
export async function pointAtNotices(win: Page): Promise<void> {
  const front = await win.locator("[data-stand31='front']").boundingBox();
  if (!front) throw new Error('No notice stands in front of others');
  await win.mouse.move(front.x + front.width / 2, front.y + front.height / 2, { steps: 3 });
  // Open: the one behind it has a height of its own again, and can be pressed.
  await expect(win.locator('[data-stack31]')).toHaveCSS('--open31', '1');
}
