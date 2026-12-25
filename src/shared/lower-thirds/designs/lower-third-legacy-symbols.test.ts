import { describe, expect, it } from 'vitest';
import original from '../../__fixtures__/lower-third-legacy-inputs-29.json';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../lower-thirds';
import { LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';
import { findTemplates } from '../templates/lower-third-search';
import { motionAt, motionPieces, MOTION_NAMES, MOTION_PERIOD_MS } from '../templates/lower-third-styles';
import { animationById } from './lower-third-animations';

const NAMES = [
  ['diya-flame', 'Slit light', 'Diya flame'],
  ['golden-lotus', 'Stepped light', 'Golden lotus'],
  ['lotus-bloom', 'Opening segments', 'Lotus bloom'],
  ['lotus-nameplate', 'Layered light', 'Lotus nameplate'],
  ['marigold-garland', 'Light chain', 'Marigold garland'],
  ['floating-lanterns', 'Rising segments', 'Floating lanterns'],
  ['rose-petals', 'Falling slivers', 'Rose petals'],
  ['lotus-sparkles', 'Light flecks', 'Lotus sparkles'],
  ['diya-calm', 'Gentle glow', 'Diya calm'],
  ['aarti-sweep', 'Edge sweep', 'Aarti sweep'],
  ['peacock-nameplate', 'Drifting circles', 'Peacock nameplate'],
  ['peacock-shapes', 'Circular field', 'Peacock shapes'],
] as const;

describe('abstract legacy names and light chain without changing saved keys', () => {
  it('draws the stored bloom as two offset open rails of rectangular segments rather than a radial flower', () => {
    const pieces = motionPieces('bloom', DEFAULT_LOWER_THIRD_LOOK);
    expect(pieces).toHaveLength(8);
    expect(MOTION_PERIOD_MS.bloom).toBe(96000);
    expect(new Set(pieces.map((piece) => piece['left'])).size).toBeGreaterThanOrEqual(6);
    expect(new Set(pieces.map((piece) => piece['top'])).size).toBe(2);
    for (const piece of pieces) {
      expect(piece['borderRadius']).toBe('0');
      expect(piece['transformOrigin']).toBe('0 50%');
      expect(Number.parseFloat(String(piece['width']))).toBeGreaterThan(
        Number.parseFloat(String(piece['height'])) * 3,
      );
    }
    for (const ms of [0, 3000, 12000, 47000, 96000]) {
      for (const pose of motionAt('bloom', ms, pieces.length))
        expect(pose.transform).not.toContain('rotate(');
    }
  });

  it('draws the stored petals as unequal square-ended narrow light slivers', () => {
    const pieces = motionPieces('petals', DEFAULT_LOWER_THIRD_LOOK);
    expect(pieces).toHaveLength(6);
    expect(MOTION_PERIOD_MS.petals).toBe(10000);
    expect(new Set(pieces.map((piece) => piece['width'])).size).toBeGreaterThanOrEqual(3);
    for (const piece of pieces) {
      expect(piece['borderRadius']).toBe('0');
      expect(Number.parseFloat(String(piece['height']))).toBeLessThanOrEqual(0.08);
      expect(Number.parseFloat(String(piece['width']))).toBeGreaterThan(
        Number.parseFloat(String(piece['height'])) * 3,
      );
    }
  });

  it('draws the stored lanterns as five square-ended light segments without the old rounded body', () => {
    const pieces = motionPieces('lanterns', DEFAULT_LOWER_THIRD_LOOK);
    expect(pieces).toHaveLength(5);
    expect(MOTION_PERIOD_MS.lanterns).toBe(16000);
    for (const piece of pieces) {
      expect(piece['borderRadius']).toBe('0');
      expect(Number.parseFloat(String(piece['width']))).toBeLessThanOrEqual(0.08);
      expect(Number.parseFloat(String(piece['height']))).toBeGreaterThan(
        Number.parseFloat(String(piece['width'])) * 3,
      );
      expect(piece['clipPath']).toBeUndefined();
      expect(piece['border']).toBeUndefined();
    }
  });

  it.each([
    { name: 'bloom', read: () => MOTION_NAMES.bloom, expected: 'Segments opening' },
    { name: 'lanterns', read: () => MOTION_NAMES.lanterns, expected: 'Light segments rising' },
    { name: 'petals', read: () => MOTION_NAMES.petals, expected: 'Slivers falling' },
    {
      name: 'lt28-diya-flame',
      read: () => animationById('lt28-diya-flame').name,
      expected: 'Kindle a light slit at the band’s start, extend the panel from it, raise the words',
    },
    {
      name: 'lt28-golden-lotus',
      read: () => animationById('lt28-golden-lotus').name,
      expected: 'Open stepped light at the band’s start, extend the panel from it, raise the words',
    },
  ])('uses an abstract associated source label for $name', ({ read, expected }) => {
    expect(read()).toBe(expected);
  });

  it.each(NAMES)('shows the abstract display name for stored %s', (id, name) => {
    expect(LOWER_THIRD_TEMPLATES.find((item) => item.id === id)?.name).toBe(name);
  });

  it.each(NAMES)(
    'retains old-name discovery for %s while displaying the abstract name',
    (id, name, oldName) => {
      const found = findTemplates(LOWER_THIRD_TEMPLATES, oldName).find((item) => item.id === id);
      expect(found?.name).toBe(name);
      expect(findTemplates(LOWER_THIRD_TEMPLATES, name).some((item) => item.id === id)).toBe(true);
    },
  );

  it('keeps the garland stored value and period, drawing small light points rather than flower-sized beads', () => {
    const pieces = motionPieces('garland', DEFAULT_LOWER_THIRD_LOOK);
    expect(pieces).toHaveLength(9);
    expect(MOTION_PERIOD_MS.garland).toBe(7000);
    expect(MOTION_NAMES.garland).toBe('Light points swaying');
    for (const piece of pieces) {
      expect(Number.parseFloat(String(piece['width']))).toBeLessThanOrEqual(0.12);
      expect(Number.parseFloat(String(piece['height']))).toBeLessThanOrEqual(0.12);
      expect(piece['borderRadius']).toBe('50%');
      expect(piece['background']).not.toContain('0.7)');
    }
  });

  it.each(original)(
    'loads saved %s with exact original animation/look/values and untouched user words/logo',
    ({ id, input }) => {
      const actual = LOWER_THIRD_TEMPLATES.find((item) => item.id === id);
      expect(actual?.input).toEqual(input);
      const saved = {
        ...input,
        lines: ['User name', 'વપરાશકર્તાની ભૂમિકા', 'User third line'],
        logo: { media: '8cc06266-6341-449e-910c-000000000002', fit: 'contain' },
      };
      const parsed = lowerThirdInputSchema.safeParse(saved);
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data).toEqual(saved);
    },
  );
});
