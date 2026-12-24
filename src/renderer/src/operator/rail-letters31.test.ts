import { describe, expect, it } from 'vitest';
import { railLetters31 } from './rail-letters31';

describe('what stands for a playlist in the folded rail', () => {
  it.each([
    ['Bal Sabha', 'BS'],
    ['ravi sabha', 'RS'],
    ['Arti', 'Ar'],
    ['A', 'A'],
    ['  Yuvak   Sabha 2026', 'YS'],
    ['Sabha 12 Dec', 'S12'],
    ['Sunday sabha 3', 'S3'],
    ['12 Dec', '1D'],
    ['Kirtan (evening)', 'KE'],
    ['', ''],
    ['…', ''],
  ])('%j: %j', (name, letters) => {
    expect(railLetters31(name)).toBe(letters);
  });

  it('never cuts a Gujarati or Hindi letter in two', () => {
    expect(railLetters31('ક્ષમા પ્રાર્થના')).toBe('ક્ષપ્રા');
    expect(railLetters31('श्री सभा')).toBe('श्रीस');
  });
});
