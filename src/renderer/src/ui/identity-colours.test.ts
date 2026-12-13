import { describe, expect, it } from 'vitest';
import { contrastRatio, over } from '../../../shared/contrast';
import type { PlaylistItemInfo } from '../../../shared/playlists';
import {
  clearIdentityProps,
  displayGroupColour,
  groupIdentity,
  groupIdentityStyle,
  playlistIdentity,
  playlistIdentityColour,
  surfaceColour,
  toolIdentityStyle,
} from './identity-colours';

describe('inherited component identity roles', () => {
  it('never chooses a palette or a fallback hue', () => {
    expect(toolIdentityStyle('audio')).toEqual({
      '--identity-chip': 'var(--tool-audio-chrome)',
      '--identity-glyph': 'var(--tool-audio-on-chrome)',
      '--identity-live': 'var(--tool-audio-live)',
    });
    expect(clearIdentityProps('lower-thirds')).toEqual({
      'data-clear-identity': 'lower-thirds',
      style: { '--identity-clear-edge': 'var(--clear-lower-thirds-edge)' },
    });
    expect(playlistIdentityColour('background')).toBe('var(--tool-video-inputs-list)');
    expect(playlistIdentityColour('audio')).toBe('var(--tool-audio-list)');
    expect(groupIdentityStyle('Verse 3', null)).toEqual({
      '--identity-group-stage': 'var(--group-verse-stage)',
      '--identity-group-card': 'var(--group-verse-card)',
    });
  });

  it.each([
    ['Verse 2', 'verse'],
    ['Stanza 4', 'verse'],
    ['ટેક', 'chorus'],
    ['टेक', 'chorus'],
    ['Refrain', 'chorus'],
    ['Pre-chorus 2', 'pre-chorus'],
    ['Pre chorus', 'pre-chorus'],
    ['Bridge', 'bridge'],
    ['Tag 3', 'tag'],
    ['Coda', 'tag'],
    ['Intro', 'intro-ending'],
    ['Ending', 'intro-ending'],
    ['Background', 'background'],
    ['Blank', 'blank'],
    ['Placeholder custom group', 'blank'],
    ['', 'blank'],
  ])('keeps %s in a known role (%s), without turning its words into a token name', (name, role) => {
    expect(groupIdentity(name)).toBe(role);
  });

  it('does not paint headers or empty placeholders as a tool', () => {
    const header: PlaylistItemInfo = { id: 'header', kind: 'header', label: 'Placeholder', color: null };
    const slot: PlaylistItemInfo = {
      id: 'slot',
      kind: 'placeholder',
      label: 'Placeholder',
      hint: null,
      category: null,
    };
    expect(playlistIdentity(header)).toBeNull();
    expect(playlistIdentity(slot)).toBeNull();
    expect(
      playlistIdentity({
        id: 'input',
        kind: 'input',
        label: 'Placeholder',
        name: 'Input 1',
        missing: false,
        timers: [],
      }),
    ).toBe('video-inputs');
  });
});

describe('stored group colours on their actual adjacent surface', () => {
  it('reads opaque and translucent computed CSS surfaces, including color-mix results', () => {
    expect(surfaceColour('rgb(12, 34, 56)')).toEqual({ colour: '#0c2238', alpha: 1 });
    expect(surfaceColour('rgba(12, 34, 56, 0.25)')).toEqual({ colour: '#0c2238', alpha: 0.25 });
    expect(surfaceColour('color(srgb 1 0 0.5 / 0.75)')).toEqual({ colour: '#ff0080', alpha: 0.75 });
    expect(surfaceColour('oklab(0 0 0)')).toEqual({ colour: '#000000', alpha: 1 });
    expect(surfaceColour('oklch(1 0 0 / 50%)')).toEqual({ colour: '#ffffff', alpha: 0.5 });
  });
  it('keeps an imported colour byte for byte when its contrast passes', () => {
    expect(displayGroupColour('#0080ff', '#ffffff')).toBe('#0080ff');
    expect(displayGroupColour('#0080ff', '#000000')).toBe('#0080ff');
    expect(groupIdentityStyle('Chorus', '#0080ff')).toMatchObject({ '--identity-group-saved': '#0080ff' });
  });

  it.each([
    ['#777777', '#777777'],
    ['#ffffff', '#ffffff'],
    ['#000000', '#000000'],
    ['#6aa8ff', '#d0d5dc'],
    ['#2659d4', '#22242a'],
  ])('only changes %s for display on %s and passes the exact 3:1 floor', (saved, surface) => {
    expect(contrastRatio(saved, surface)).toBeLessThan(3);
    const drawn = displayGroupColour(saved, surface);
    expect(drawn).not.toBe(saved);
    expect(contrastRatio(drawn, surface)).toBeGreaterThanOrEqual(3);
    expect(displayGroupColour(saved, surface)).toBe(drawn);
  });

  it('never rounds a 2.99 contrast up to a pass', () => {
    expect(contrastRatio('#959595', '#ffffff')).toBeLessThan(3);
    expect(displayGroupColour('#959595', '#ffffff')).not.toBe('#959595');
    expect(contrastRatio(displayGroupColour('#959595', '#ffffff'), '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(displayGroupColour('#949494', '#ffffff')).toBe('#949494');
  });

  it('measures a translucent saved colour as actually composited without changing its saved value', () => {
    const saved = '#0080ff80';
    const actual = over('#0080ff', 128 / 255, '#ffffff');
    expect(contrastRatio(actual, '#ffffff')).toBeLessThan(3);
    expect(contrastRatio(displayGroupColour(saved, '#ffffff'), '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(groupIdentityStyle('Chorus', saved)).toMatchObject({ '--identity-group-saved': saved });
  });
});
