import { expect, it } from 'vitest';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdLookSchema } from './lower-thirds';
import { controls30, recolour30 } from './lower-third-controls-30';
it('keeps approved defaults and responds to every placement control', () => {
  expect(controls30(DEFAULT_LOWER_THIRD_LOOK)).toEqual({ scale: 1, x: 0, y: 0, opacity: 1 });
  expect(
    controls30({ ...DEFAULT_LOWER_THIRD_LOOK, size: 10, align: 'right', bottom: 18, bandOpacity: 0.425 }),
  ).toEqual({ scale: 2, x: 50, y: -10, opacity: 0.5 });
});
it('preserves own colours and safely applies explicit word/band/accent overrides', () => {
  const css = 'background:#101010;border:1px solid #d4af37;color:#ffffff;';
  expect(recolour30(css, DEFAULT_LOWER_THIRD_LOOK)).toBe(css);
  const custom = {
    ...DEFAULT_LOWER_THIRD_LOOK,
    designColours: false,
    band: '#112233',
    accent: '#445566',
    text: '#778899',
  };
  expect(recolour30(css, custom)).toBe('background:#112233;border:1px solid #445566;color:#778899;');
});

it('persists explicit custom settings and accepts older looks with no flags', () => {
  expect(lowerThirdLookSchema.parse(DEFAULT_LOWER_THIRD_LOOK)).toEqual(DEFAULT_LOWER_THIRD_LOOK);
  const custom = { ...DEFAULT_LOWER_THIRD_LOOK, designColours: false, designTypography: false };
  expect(lowerThirdLookSchema.parse(custom)).toEqual(custom);
});

it('uses literal slider opacity for registered designs and an opaque approved default', () => {
  const look = { ...DEFAULT_LOWER_THIRD_LOOK, style: 'lt30-ST-01' as const, bandOpacity: 1 };
  expect(controls30(look).opacity).toBe(1);
  expect(recolour30('background:#101010;', look)).toBe('background:#101010;');
  expect(controls30({ ...look, bandOpacity: 0.4 }).opacity).toBe(0.4);
  expect(recolour30('background:#101010;', { ...look, bandOpacity: 0.4 })).toContain('40%');
});
