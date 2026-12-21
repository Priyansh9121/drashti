import { expect, it } from 'vitest';
import { createUnreadSource30, privatePhoneBadge30, unreadArrivalFrames30 } from './unread-motion30';
it('only the first unread arrives, from.6 with160ms owned by the badge; later counts do not repeat it', () => {
  expect(unreadArrivalFrames30(0, 1, true)).toEqual([
    { transform: 'scale(.6)', opacity: 0 },
    { transform: 'none', opacity: 1 },
  ]);
  expect(unreadArrivalFrames30(1, 2, true)).toBeNull();
  expect(unreadArrivalFrames30(1, 0, true)).toBeNull();
  expect(unreadArrivalFrames30(0, 1, false)).toBeNull();
});

it('private phone badge opt-in excludes output pages, keyboard input and Reduced', () => {
  let phone = true,
    keyboard = false,
    reduced = false,
    web = true;
  const doc = {
    defaultView: { matchMedia: (query: string) => ({ matches: query.includes('reduce') && reduced }) },
    body: { matches: () => web },
    documentElement: { hasAttribute: () => phone, getAttribute: () => (keyboard ? 'keyboard' : 'pointer') },
    hidden: false,
    activeElement: null,
  } as unknown as Document;
  expect(privatePhoneBadge30(doc)).toBe(true);
  phone = false;
  expect(privatePhoneBadge30(doc)).toBe(false);
  phone = true;
  keyboard = true;
  expect(privatePhoneBadge30(doc)).toBe(false);
  keyboard = false;
  reduced = true;
  expect(privatePhoneBadge30(doc)).toBe(false);
  reduced = false;
  web = false;
  expect(privatePhoneBadge30(doc)).toBe(false);
});

it('shares one real arrival across indicators, does not replay it on remount, and resets when read', async () => {
  const source = createUnreadSource30();
  expect(source(0)).toBe(false);
  expect(source(3)).toBe(true);
  expect(source(3)).toBe(true);
  await Promise.resolve();
  expect(source(3)).toBe(false);
  expect(source(4)).toBe(false);
  expect(source(0)).toBe(false);
  expect(source(1)).toBe(true);
});
