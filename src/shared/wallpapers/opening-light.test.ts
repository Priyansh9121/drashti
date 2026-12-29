import { describe, expect, it } from 'vitest';
import {
  OPENING_FIELD,
  OPENING_START_ARG,
  openingFieldFor,
  openingStartArg,
  openingStartFrom,
  OPENING_PHOTO_ARG,
  openingPhotoArg,
  openingPhotoFrom,
} from './opening-light';

/*
 * The opening's field and its word to the operator window's page (alpha.28, the owner's look of 11 Dec 2026: "i dont want
 * black at all"; opening-light.ts).
 */

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

describe('the opening’s field', () => {
  it('is warm, never black, light and dark: its brightest channel well clear of black, red over blue', () => {
    for (const base of ['light', 'dark'] as const) {
      const colour = OPENING_FIELD[base];
      expect(colour).toMatch(/^#[0-9a-f]{6}$/u);
      const [r = 0, g = 0, b = 0] = channels(colour);
      // Warm: red, then green, then blue.
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b);
      // The window's first colour: as the no-black test reads a frame, far from its 40.
      expect(Math.max(...channels(colour))).toBeGreaterThanOrEqual(70);
    }
    // The light field is light, the dark one dark, as the window that follows.
    expect(Math.max(...channels(OPENING_FIELD.light))).toBeGreaterThan(220);
    expect(Math.max(...channels(OPENING_FIELD.dark))).toBeLessThan(120);
  });

  it('takes the appearance’s base: dark for dark, light for anything else', () => {
    expect(openingFieldFor('dark')).toBe(OPENING_FIELD.dark);
    expect(openingFieldFor('light')).toBe(OPENING_FIELD.light);
    expect(openingFieldFor(undefined)).toBe(OPENING_FIELD.light);
  });
});

describe('Main’s word that it plays', () => {
  it('carries the field’s colour, read back only as #rrggbb', () => {
    expect(openingStartArg('#4b2e17')).toBe(`${OPENING_START_ARG}=#4b2e17`);
    expect(openingStartFrom(['electron', '--type=renderer', openingStartArg('#4B2E17')])).toBe('#4b2e17');
    expect(openingStartFrom(['electron', '--type=renderer'])).toBeNull();
    for (const bad of ['red', '#4b2e1', '#4b2e17ff', 'url(x)', '#4b2e17;background:url(x)', ''])
      expect(openingStartFrom([`${OPENING_START_ARG}=${bad}`])).toBeNull();
  });

  it('carries the photo it plays to the page as one of Drashti’s own addresses only, plain enough for a CSS url()', () => {
    for (const good of [
      'drashti-media://opening-default/photo',
      'drashti-media://opening/3f2a9c1e-0b7d-4c55-9a1e-6d2f0c8b7a11',
      'drashti-media://media/3f2a9c1e-0b7d-4c55-9a1e-6d2f0c8b7a11?try=1',
    ])
      expect(openingPhotoFrom(['electron', openingPhotoArg(good)])).toBe(good);
    expect(openingPhotoFrom(['electron', '--type=renderer'])).toBeNull();
    for (const bad of [
      'https://example.com/x.jpg',
      'file:///x.jpg',
      'drashti-media://opening/x")',
      "drashti-media://opening/x'",
      'drashti-media://opening/x y',
      'drashti-media://opening/(x)',
      'drashti-media://opening/x\\y',
      'drashti-media://',
      '',
    ])
      expect(openingPhotoFrom([`${OPENING_PHOTO_ARG}=${bad}`]), bad).toBeNull();
  });
});
