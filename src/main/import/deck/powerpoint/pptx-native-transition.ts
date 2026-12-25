import type { DeckNativeTransition } from '../../../../shared/decks/deck-transition';
import type { XmlNode } from '../../files/xml';

const DIRECTIONS: Readonly<Record<string, DeckNativeTransition['direction']>> = {
  l: 'left',
  r: 'right',
  u: 'up',
  d: 'down',
};

/** A Split's line (ECMA-376 §19.7.57's orient). */
const ORIENTS: Readonly<Record<string, DeckNativeTransition['orient']>> = {
  vert: 'vertical',
  horz: 'horizontal',
};

/** What a Morph pairs (its option, PowerPoint 2016's p159). */
const MORPH_OPTIONS: Readonly<Record<string, DeckNativeTransition['morph']>> = {
  byObject: 'object',
  byWord: 'word',
  byChar: 'char',
};

export interface NativePptxTransition {
  transition: DeckNativeTransition;
  approximate: boolean;
}

/**
 * Map the incoming PowerPoint slide's own motion, with a dissolve available after an unsupported effect is edited.
 * Exact: Drashti draws it as PowerPoint's own movie does (Push, Cover and Uncover measured against it frame by frame,
 * 13 Nov 2026; Wipe, PowerPoint's soft band, again on 14 Nov 2026, drawn the way each screen holds its frames:
 * render/transition/transition-frame.ts; Split, the same band from the middle out, and Morph where nothing pairs, against deck13's own movie, 11 Dec 2026). Approximate: only the closest Drashti can, so a slide using it keeps PowerPoint's video
 * wherever one can be made.
 */
export function nativePptxTransition(
  effect: XmlNode | undefined,
  durationMs: number,
): NativePptxTransition | undefined {
  if (!effect || !Number.isSafeInteger(durationMs) || durationMs <= 0 || effect.name === 'p:cut')
    return undefined;
  const direction = DIRECTIONS[effect.attrs['dir'] ?? 'l'];
  switch (effect.name) {
    case 'p:fade': {
      const kind = ['1', 'true'].includes(effect.attrs['thruBlk'] ?? '') ? 'fade-black' : 'dissolve';
      return { transition: { kind, deckEffect: kind, durationMs }, approximate: false };
    }
    case 'p:push':
    case 'p:cover':
    case 'p:pull': {
      const deckEffect = effect.name === 'p:push' ? 'push' : effect.name === 'p:cover' ? 'cover' : 'uncover';
      if (direction)
        return { transition: { kind: 'slide', deckEffect, durationMs, direction }, approximate: false };
      break;
    }
    case 'p:wipe':
      if (direction)
        return {
          transition: { kind: 'wipe', deckEffect: 'wipe', durationMs, direction },
          approximate: false,
        };
      break;
    case 'p:split': {
      // ECMA-376 §19.7.57: a horizontal line, opening out, when not written.
      const orient = ORIENTS[effect.attrs['orient'] ?? 'horz'];
      const dir = effect.attrs['dir'] ?? 'out';
      if (orient && (dir === 'out' || dir === 'in'))
        return {
          transition: {
            kind: 'wipe',
            deckEffect: 'split',
            durationMs,
            orient,
            ...(dir === 'in' ? { inward: true as const } : {}),
          },
          approximate: false,
        };
      break;
    }
    case 'p159:morph': {
      // PowerPoint's Morph (inside mc:AlternateContent, a Fade its fallback), "byObject" when not written: drawn as its
      // own movie of deck13 draws it where nothing pairs (shared/decks/deck-morph.ts; a slide where a shape pairs is marked
      // approximate on import, native-deck-import.ts); by word or by letter, only the closest so far.
      const morph = MORPH_OPTIONS[effect.attrs['option'] ?? 'byObject'];
      if (morph)
        return {
          transition: { kind: 'dissolve', deckEffect: 'morph', durationMs, morph },
          approximate: morph !== 'object',
        };
      break;
    }
    case 'p:zoom':
    case 'p14:zoom':
      if (effect.attrs['dir'] === undefined || effect.attrs['dir'] === 'in')
        return { transition: { kind: 'zoom-dissolve', deckEffect: 'zoom', durationMs }, approximate: false };
      break;
  }
  return {
    transition: { kind: 'dissolve', deckEffect: 'dissolve', durationMs },
    approximate: true,
  };
}
