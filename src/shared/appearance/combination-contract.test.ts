import { describe, expect, it } from 'vitest';
import * as contract from './combination-contract';

describe('UI29 colour-combination token contract', () => {
  it('publishes a versioned role-name contract for independently built components', () => {
    expect(contract).toHaveProperty('COMBINATION_CONTRACT_VERSION', 1);
  });

  it('keeps all eleven tool identities, including the separately named slate utilities', () => {
    expect(contract.COMBINATION_TOOL_IDS).toEqual([
      'audio',
      'stage',
      'messages',
      'chat',
      'timers',
      'lower-thirds',
      'video-inputs',
      'picture-in-picture',
      'qr-code',
      'midi',
      'osc',
    ]);
    expect(contract.TOOL_COLOUR_CONTEXTS).toEqual(['chrome', 'on-chrome', 'list', 'live', 'desk']);
    const roles = contract.COMBINATION_TOOL_IDS.flatMap((id) =>
      contract.TOOL_COLOUR_CONTEXTS.map((context) => contract.toolTokenName(id, context)),
    );
    expect(new Set(roles).size, 'no tool or surface context overwrites another').toBe(55);
    expect(contract.toolTokenName('audio', 'chrome')).toBe('--tool-audio-chrome');
    expect(contract.toolTokenName('audio', 'on-chrome')).toBe('--tool-audio-on-chrome');
    expect(contract.toolTokenName('lower-thirds', 'list')).toBe('--tool-lower-thirds-list');
    expect(contract.toolTokenName('picture-in-picture', 'live')).toBe('--tool-picture-in-picture-live');
    expect(contract.toolTokenName('osc', 'desk')).toBe('--tool-osc-desk');
  });

  it('gives group bars separate stage and card roles without changing imported names or colours', () => {
    expect(contract.GROUP_COLOUR_SLUGS).toEqual({
      Verse: 'verse',
      Chorus: 'chorus',
      'Pre-chorus': 'pre-chorus',
      Bridge: 'bridge',
      Tag: 'tag',
      'Intro / Ending': 'intro-ending',
      Background: 'background',
      Blank: 'blank',
    });
    expect(contract.GROUP_COLOUR_CONTEXTS).toEqual(['stage', 'card']);
    const roles = Object.values(contract.GROUP_COLOUR_SLUGS).flatMap((slug) =>
      contract.GROUP_COLOUR_CONTEXTS.map((context) => contract.groupTokenName(slug, context)),
    );
    expect(new Set(roles).size).toBe(16);
    expect(contract.groupTokenName('verse', 'stage')).toBe('--group-verse-stage');
    expect(contract.groupTokenName('verse', 'card')).toBe('--group-verse-card');
    expect(contract.groupTokenName('intro-ending', 'card')).toBe('--group-intro-ending-card');
    expect(contract.groupTokenName('additional-section', 'stage')).toBe('--group-additional-section-stage');
  });

  it('names every clear in the bottom strip independently from its tool chip', () => {
    expect(contract.CLEAR_COLOUR_IDS).toEqual([
      'all',
      'slide',
      'background',
      'audio',
      'messages',
      'lower-thirds',
    ]);
    expect(contract.clearTokenName('all')).toBe('--clear-all-edge');
    expect(contract.clearTokenName('slide')).toBe('--clear-slide-edge');
    expect(contract.clearTokenName('audio')).toBe('--clear-audio-edge');
    expect(contract.clearTokenName('lower-thirds')).toBe('--clear-lower-thirds-edge');
    expect(contract.clearTokenName('audio')).not.toBe(contract.toolTokenName('audio', 'chrome'));
  });

  it('keeps LIVE and next card outlines separate from marks and text on a column', () => {
    expect(contract.FRAME_ON_CARD_TOKENS).toEqual({
      live: '--frame-live-on-card',
      next: '--frame-next-on-card',
    });
    expect(contract.colourVar(contract.FRAME_ON_CARD_TOKENS.live)).toBe('var(--frame-live-on-card)');
    expect(contract.colourVar(contract.FRAME_ON_CARD_TOKENS.next)).toBe('var(--frame-next-on-card)');
    expect(contract.ZONE_COLOUR_PREFIX).toBe('--zone-');
  });

  it('references inherited roles without an old-appearance selector or a hidden fallback colour', () => {
    expect(contract.colourVar(contract.toolTokenName('messages', 'on-chrome'))).toBe(
      'var(--tool-messages-on-chrome)',
    );
    expect(contract.colourVar(contract.groupTokenName('chorus', 'card'))).toBe('var(--group-chorus-card)');
    expect(contract.colourVar(contract.clearTokenName('background'))).toBe('var(--clear-background-edge)');
    const names = [
      ...contract.COMBINATION_TOOL_IDS.flatMap((id) =>
        contract.TOOL_COLOUR_CONTEXTS.map((context) => contract.toolTokenName(id, context)),
      ),
      ...Object.values(contract.GROUP_COLOUR_SLUGS).flatMap((slug) =>
        contract.GROUP_COLOUR_CONTEXTS.map((context) => contract.groupTokenName(slug, context)),
      ),
      ...contract.CLEAR_COLOUR_IDS.map(contract.clearTokenName),
      ...Object.values(contract.FRAME_ON_CARD_TOKENS),
    ];
    expect(names).toHaveLength(79);
    expect(new Set(names).size).toBe(79);
    for (const name of names) {
      expect(name).toMatch(/^--[a-z-]+$/u);
      expect(contract.colourVar(name)).not.toMatch(/black|white|default|saral|rekha|#[0-9a-f]{3,8}|,/u);
    }
  });
});
