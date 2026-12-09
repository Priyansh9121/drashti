import { describe, expect, it } from 'vitest';
import { harnessAffinity } from './harness-affinity';

describe('harnessAffinity: the test process leaves the processors the app it measures is held to', () => {
  it('keeps every other processor it had (CI: 4 processors, the app on 0-1)', () => {
    expect(harnessAffinity('15', '3')).toBe('12');
    expect(harnessAffinity('255', '3')).toBe('252');
  });

  it('stays where it is when only the app’s processors are there (a two-processor runner)', () => {
    expect(harnessAffinity('3', '3')).toBeNull();
    expect(harnessAffinity('1', '3')).toBeNull();
  });

  it('already off them: the same mask', () => {
    expect(harnessAffinity('12', '3')).toBe('12');
  });

  it('reads and writes 64-processor masks as Windows gives them (signed 64-bit)', () => {
    expect(harnessAffinity('-1', '3')).toBe('-4');
    expect(harnessAffinity('-9223372036854775808', '3')).toBe('-9223372036854775808');
  });

  it('refuses what is not a mask, and an app held to no processor', () => {
    for (const bad of ['', 'abc', '1.5', ' 15', '0x0f', '18446744073709551616'])
      expect(() => harnessAffinity(bad, '3')).toThrow(/mask/u);
    expect(() => harnessAffinity('15', '0')).toThrow(/mask/u);
  });
});
