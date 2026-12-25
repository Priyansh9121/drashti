import { describe, expect, it } from 'vitest';
import { BYE_TEXT, type ByeReason } from '../../../../shared/phones/network';
import { byeReason } from './bye-reason';

/* The pairing page's ?why= (security NET-9): only a reason Drashti gives, never a name every object has. */

describe('why a device was sent to pairing', () => {
  it('is one of the reasons Drashti gives', () => {
    for (const reason of Object.keys(BYE_TEXT) as ByeReason[]) expect(byeReason(reason)).toBe(reason);
    expect(byeReason(null)).toBeNull();
    expect(byeReason('')).toBeNull();
    expect(byeReason('placeholder-reason')).toBeNull();
  });

  it('is never a name every object has (which blanked the page)', () => {
    for (const inherited of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf'])
      expect(byeReason(inherited)).toBeNull();
  });
});
