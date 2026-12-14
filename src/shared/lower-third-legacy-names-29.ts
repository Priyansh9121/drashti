/** Owner-directed abstract display labels. Stored template/animation/background keys are never renamed. */
export const LEGACY_ABSTRACT_NAMES_29: Readonly<Partial<Record<string, string>>> = Object.freeze({
  'diya-flame': 'Slit light',
  'golden-lotus': 'Stepped light',
  'lotus-bloom': 'Opening segments',
  'lotus-nameplate': 'Layered light',
  'marigold-garland': 'Light chain',
  'floating-lanterns': 'Rising segments',
  'rose-petals': 'Falling slivers',
  'lotus-sparkles': 'Light flecks',
  'diya-calm': 'Gentle glow',
  'aarti-sweep': 'Edge sweep',
  'peacock-nameplate': 'Drifting circles',
  'peacock-shapes': 'Circular field',
});

export const abstractLegacyName29 = (id: string): string | undefined =>
  Object.hasOwn(LEGACY_ABSTRACT_NAMES_29, id) ? LEGACY_ABSTRACT_NAMES_29[id] : undefined;
