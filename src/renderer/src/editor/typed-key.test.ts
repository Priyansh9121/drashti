import { expect, it } from 'vitest';
import { writes } from './typed-key';

const key = (
  name: string,
  held: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'altGr', boolean>> = {},
) => ({
  key: name,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  getModifierState: (which: string) => which === 'AltGraph' && held.altGr === true,
  ...held,
});

it('takes every key that writes, in any script and layout, for the words chosen', () => {
  for (const name of ['a', ' ', '1', 'ક', 'ક્ષ', 'ત્ર', 'કે', 'Dead', 'Process'])
    for (const mac of [true, false]) expect(writes(key(name), mac), name).toBe(true);
  expect(writes(key('–', { altKey: true }), true)).toBe(true);
  expect(writes(key('₹', { altKey: true, ctrlKey: true, altGr: true }), false)).toBe(true);
});

it('leaves the window its own keys', () => {
  for (const name of ['Enter', 'Tab', 'Shift', 'ArrowUp', 'F12', 'Delete', 'Unidentified'])
    for (const mac of [true, false]) expect(writes(key(name), mac), name).toBe(false);
  expect(writes(key('c', { metaKey: true }), true)).toBe(false);
  expect(writes(key('c', { ctrlKey: true }), false)).toBe(false);
  expect(writes(key('f', { altKey: true }), false)).toBe(false);
});
