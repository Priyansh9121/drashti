import { describe, expect, it } from 'vitest';
import { onPlainAddress } from './MoveToSecure';

/*
 * alpha.28's move period: a Remote or Stage page opened at the plain address from another device says "Move this phone
 * to the secure address"; never at the secure address, and never on this computer's own address.
 */

describe('the move period’s note', () => {
  it.each([
    ['http:', '192.168.1.20', true],
    ['http:', 'placeholder-mac.local', true],
    ['https:', '192.168.1.20', false],
    ['http:', '127.0.0.1', false],
    ['http:', 'localhost', false],
    ['http:', '[::1]', false],
  ])('%s//%s: %s', (protocol, hostname, shown) => {
    expect(onPlainAddress({ protocol, hostname })).toBe(shown);
  });
});
