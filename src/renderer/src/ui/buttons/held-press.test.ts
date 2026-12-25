import { expect, it } from 'vitest';
import { installHeldPress, STILL_HELD } from './held-press';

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
it('Space let go while the mouse holds a button does not press it too, and does once the mouse has let go', () => {
  const target = new EventTarget();
  const remove = installHeldPress(target as unknown as Window);
  /** Whether the browser may still act on Space let go on a button. */
  const letGo = () => {
    const event = Object.assign(new Event('keyup', { cancelable: true }), { key: ' ' });
    Object.defineProperty(event, 'target', { value: { closest: () => ({}) } });
    target.dispatchEvent(event);
    return !event.defaultPrevented;
  };
  expect(letGo()).toBe(true);
  target.dispatchEvent(new Event('pointerdown'));
  expect(letGo()).toBe(false);
  target.dispatchEvent(new Event('pointerup'));
  expect(letGo()).toBe(true);
  // A press that became a drag ends without its button let go.
  target.dispatchEvent(new Event('pointerdown'));
  target.dispatchEvent(new Event('pointercancel'));
  expect(letGo()).toBe(true);
  // A row gone with the hand (playlists/carry.ts) is held still, until the button is let go of.
  target.dispatchEvent(new Event('pointerdown'));
  target.dispatchEvent(Object.assign(new Event('pointercancel'), { detail: STILL_HELD }));
  expect(letGo()).toBe(false);
  target.dispatchEvent(new Event('pointerup'));
  expect(letGo()).toBe(true);
  // Let go over another app, and never told: Space presses again once the window has been left.
  target.dispatchEvent(new Event('pointerdown'));
  target.dispatchEvent(new Event('blur'));
  expect(letGo()).toBe(true);
  // Nor was the window left: the mouse's own moves say that no button is down, but a single one may be wrong (macOS).
  const move = (buttons: number) =>
    target.dispatchEvent(Object.assign(new Event('pointermove'), { buttons }));
  target.dispatchEvent(new Event('pointerdown'));
  for (const buttons of [1, 0, 1, 0]) move(buttons);
  expect(letGo()).toBe(false);
  move(0);
  expect(letGo()).toBe(true);
  remove();
});
it('leaves an input method the keys of the word it is making, and the page every other key', () => {
  const target = new EventTarget();
  const remove = installHeldPress(target as unknown as Window);
  const heard: string[] = [];
  target.addEventListener('keydown', (event) => heard.push((event as KeyboardEvent).key));
  /** Whether the page hears the key; the field always may. */
  const hears = (key: string, more: Record<string, unknown>) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...more });
    heard.length = 0;
    target.dispatchEvent(event);
    // A search field empties itself at an Escape, whose word is dropped by the input method alone.
    expect(event.defaultPrevented, key).toBe(key === 'Escape' && Object.keys(more).length > 0);
    return heard.includes(key);
  };
  for (const making of [{ isComposing: true }, { keyCode: 229 }]) {
    for (const key of ['Enter', 'Escape', ' ', 'ArrowRight', 'k'])
      expect(hears(key, making), key).toBe(false);
    expect(hears('F1', making)).toBe(true);
    expect(hears('1', { ...making, metaKey: true })).toBe(true);
    expect(hears('2', { ...making, ctrlKey: true })).toBe(true);
  }
  // The next press, with the word made.
  for (const key of ['Enter', 'Escape', ' ', 'ArrowRight', 'k']) expect(hears(key, {}), key).toBe(true);
  remove();
});
it('is there in every window with a button that changes the screens', () => {
  const pages = import.meta.glob<string>(
    [
      '../../operator/main.tsx',
      '../../pip/main.tsx',
      '../../tools/main.tsx',
      '../../lower-thirds/studio/main.tsx',
      '../../editor/window/main.tsx',
      '../../web/remote/main.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  );
  expect(Object.keys(pages)).toHaveLength(6);
  for (const [page, source] of Object.entries(pages))
    expect(source, page).toContain('\ninstallHeldPress(window);');
});
it('is there in the Access List too: the Enter that takes a name’s word added the person with half of it', async () => {
  const { default: source } = await import('../../access-list/main.tsx?raw');
  expect(source).toContain('\ninstallHeldPress(window);');
});
