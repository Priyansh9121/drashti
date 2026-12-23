import { expect, it } from 'vitest';
import { installHeldPress } from './held-press';

/** A key press in a window whose focus is on `on`; whether the browser may still act on it. */
function pressed(more: Record<string, unknown>, on: string | null = 'button') {
  const target = new EventTarget();
  const remove = installHeldPress(target as unknown as Window);
  const event = Object.assign(new Event('keydown', { cancelable: true }), { repeat: true, ...more });
  const closest = (selector: string) => (on !== null && selector.split(', ').includes(on) ? {} : null);
  Object.defineProperty(event, 'target', { value: { closest } });
  target.dispatchEvent(event);
  remove();
  return !event.defaultPrevented;
}

it('a held Enter or Space presses a button once: its repeats are taken', () => {
  for (const key of ['Enter', ' '])
    for (const on of ['button', 'summary', 'a[href]'])
      expect(pressed({ key }, on), `${key} ${on}`).toBe(false);
});
it('leaves the press itself, other keys, and what is no button', () => {
  expect(pressed({ key: 'Enter', repeat: false })).toBe(true);
  expect(pressed({ key: ' ', repeat: false })).toBe(true);
  expect(pressed({ key: 'ArrowDown' })).toBe(true);
  // Words typed in a field, and a page scrolled.
  expect(pressed({ key: 'Enter' }, null)).toBe(true);
  expect(pressed({ key: ' ' }, null)).toBe(true);
});
it('is there in every window with a button that changes the screens', () => {
  const pages = import.meta.glob<string>(
    [
      '../operator/main.tsx',
      '../pip/main.tsx',
      '../tools/main.tsx',
      '../lower-thirds/studio/main.tsx',
      '../web/remote/main.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  );
  expect(Object.keys(pages)).toHaveLength(5);
  for (const [page, source] of Object.entries(pages))
    expect(source, page).toContain('\ninstallHeldPress(window);');
});
