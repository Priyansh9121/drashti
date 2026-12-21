import { expect, it } from 'vitest';
import { fitNextName30 } from './NextCaptionName30';
it('measures an actual ellipsis and trims before punctuation without losing a Gujarati cluster', () => {
  const measure = (text: string) => text.length * 7;
  expect(fitNextName30('Sabha ', 70, measure)).toBe('Sabha');
  const fitted = fitNextName30('Evening programme and guests', 73, measure);
  expect(fitted).toBe('Evening p…');
  expect(measure(fitted)).toBeLessThanOrEqual(73);
  expect(fitted).not.toMatch(/\s…$/u);
  const gu = fitNextName30('સ્વાગત સ્વાગત સ્વાગત', 65, measure);
  expect(measure(gu)).toBeLessThanOrEqual(65);
  expect(gu).not.toMatch(/[\u0acd\u200d]…$/u);
  expect(fitNextName30('Sabha', 0, measure)).toBe('');
});
