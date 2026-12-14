import { describe, expect, it } from 'vitest';
import {
  SHARED_COLOUR_PALETTE_VERSION,
  SHARED_TOOL_PALETTE,
  SHARED_GROUP_PALETTE,
  SHARED_COLOUR_PALETTE_SOURCE,
  selectSharedShade,
  toolPaletteShade,
} from './shared-colour-palette';

describe('one approved section-4 light/deep palette for every combination', () => {
  it('publishes the exact revised eleven-tool table, without independent hue variations', () => {
    expect(SHARED_COLOUR_PALETTE_VERSION).toBe(1);
    expect(SHARED_TOOL_PALETTE).toEqual({
      audio: { light: '#d095f6', deep: '#715693' },
      stage: { light: '#34f7d0', deep: '#05433c' },
      messages: { light: '#17b6f4', deep: '#005485' },
      chat: { light: '#f9a7c4', deep: '#8e3f5f' },
      timers: { light: '#c6ea71', deep: '#434523' },
      'lower-thirds': { light: '#89ecfa', deep: '#187686' },
      'video-inputs': { light: '#87b88d', deep: '#1a682a' },
      'picture-in-picture': { light: '#a9c0ff', deep: '#2e3352' },
      'qr-code': { light: '#a8abae', deep: '#66696c' },
      midi: { light: '#a8abae', deep: '#66696c' },
      osc: { light: '#a8abae', deep: '#66696c' },
    });
  });

  it('publishes the sanctioned group shades, including distinct neutral Blank', () => {
    expect(SHARED_GROUP_PALETTE).toEqual({
      verse: { light: '#17b6f4', deep: '#005485' },
      chorus: { light: '#f9a7c4', deep: '#8e3f5f' },
      'pre-chorus': { light: '#d095f6', deep: '#715693' },
      bridge: { light: '#34f7d0', deep: '#05433c' },
      tag: { light: '#c6ea71', deep: '#434523' },
      'intro-ending': { light: '#a8abae', deep: '#66696c' },
      background: { light: '#87b88d', deep: '#1a682a' },
      blank: { light: '#b9bdc4', deep: '#4f555e' },
    });
  });

  it('identifies the actual consumed shade rather than using the whole combination base', () => {
    expect(toolPaletteShade('stage', '#05433c')).toBe('deep');
    expect(toolPaletteShade('stage', '#34F7D0')).toBe('light');
    expect(toolPaletteShade('stage', '#34f7d1')).toBeNull();
    expect(toolPaletteShade('audio', '#05433c')).toBeNull();
  });

  it('chooses by higher unrounded contrast on the supplied surface, including mixed zones', () => {
    const pair = { light: '#34f7d0', deep: '#05433c' };
    expect(selectSharedShade(pair, '#ffffff')).toBe('deep');
    expect(selectSharedShade(pair, '#000000')).toBe('light');
    expect(selectSharedShade({ light: '#123456', deep: '#123456' }, '#ffffff')).toBe('light');
    expect(() => selectSharedShade(pair, '#fff')).toThrow();
    expect(() => selectSharedShade({ light: '#bad', deep: '#05433c' }, '#ffffff')).toThrow();
  });

  it('records the exact consumed spec provenance rather than an unversioned copied table', () => {
    expect(SHARED_COLOUR_PALETTE_SOURCE).toMatchObject({
      spec: 'BUILD-SPEC v2',
      section: '4',
      sha256: '6d60f618b61acbf44642568c78746a82dd9a0b87a37cf10141be3e6e7bd25f4e',
    });
  });
});
