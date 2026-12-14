import { contrastRatio } from '../contrast';
import type { BuiltInGroupColourSlug, CombinationToolId } from './combination-contract';
import { OPAQUE_HEX_PATTERN } from './layout-token-generator';

export type PaletteShade = 'light' | 'deep';
export interface SharedShadePair {
  readonly light: string;
  readonly deep: string;
}
const pair = (light: string, deep: string): SharedShadePair => Object.freeze({ light, deep });
export const SHARED_COLOUR_PALETTE_VERSION = 1;
export const SHARED_TOOL_PALETTE = Object.freeze({
  audio: pair('#d095f6', '#715693'),
  stage: pair('#34f7d0', '#05433c'),
  messages: pair('#17b6f4', '#005485'),
  chat: pair('#f9a7c4', '#8e3f5f'),
  timers: pair('#c6ea71', '#434523'),
  'lower-thirds': pair('#89ecfa', '#187686'),
  'video-inputs': pair('#87b88d', '#1a682a'),
  'picture-in-picture': pair('#a9c0ff', '#2e3352'),
  'qr-code': pair('#a8abae', '#66696c'),
  midi: pair('#a8abae', '#66696c'),
  osc: pair('#a8abae', '#66696c'),
} satisfies Record<CombinationToolId, SharedShadePair>);
export const SHARED_GROUP_PALETTE = Object.freeze({
  verse: SHARED_TOOL_PALETTE.messages,
  chorus: SHARED_TOOL_PALETTE.chat,
  'pre-chorus': SHARED_TOOL_PALETTE.audio,
  bridge: SHARED_TOOL_PALETTE.stage,
  tag: SHARED_TOOL_PALETTE.timers,
  'intro-ending': SHARED_TOOL_PALETTE['qr-code'],
  background: SHARED_TOOL_PALETTE['video-inputs'],
  blank: pair('#b9bdc4', '#4f555e'),
} satisfies Record<BuiltInGroupColourSlug, SharedShadePair>);
export const SHARED_COLOUR_PALETTE_SOURCE = Object.freeze({
  spec: 'BUILD-SPEC v2',
  section: '4',
  sha256: '6d60f618b61acbf44642568c78746a82dd9a0b87a37cf10141be3e6e7bd25f4e',
});
const opaqueHex = new RegExp(OPAQUE_HEX_PATTERN, 'u');

export function toolPaletteShade(tool: CombinationToolId, hex: string): PaletteShade | null {
  const value = hex.toLowerCase();
  const shades = SHARED_TOOL_PALETTE[tool];
  if (value === shades.light) return 'light';
  if (value === shades.deep) return 'deep';
  return null;
}

/** The caller must still validate the actual selected value against every actual ground. */
export function selectSharedShade(shades: SharedShadePair, surface: string): PaletteShade {
  if (![shades.light, shades.deep, surface].every((hex) => opaqueHex.test(hex)))
    throw new Error('Shared shade selection needs opaque six-digit hex values.');
  return contrastRatio(shades.deep, surface) > contrastRatio(shades.light, surface) ? 'deep' : 'light';
}
