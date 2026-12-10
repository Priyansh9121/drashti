import type { DeckNativeTransition } from '../../../shared/deck-transition';
import { cutText } from '../../../shared/text';
import type { NativePptxTransition } from './pptx-native-transition';

/*
 * A Keynote transition (alpha.28, #8: a .key read by Drashti itself) as the closest whole-slide motion Drashti draws
 * (shared/deck-transition.ts). Keynote names its effects `apple:dissolve`, `apple:push`, `apple:move in` … (its
 * KNAnimation framework's own identifiers) or `com.apple.iWork.Keynote.BLTFadeThruColor` and the like, and keeps a
 * direction as a number: 11 left to right, 12 right to left, 13 top to bottom, 14 bottom to top (its rotations are
 * 31 and 32, as KNArchives.proto's BuildAttributesRotationDirection says). None is measured against Keynote's own
 * frames yet, so every one is marked approximate: the report says the slides' transitions are the closest Drashti
 * draws.
 */

const DIRECTION: Readonly<Record<number, DeckNativeTransition['direction']>> = {
  11: 'right',
  12: 'left',
  13: 'down',
  14: 'up',
};

/** The effect's short name (`dissolve`, `move in`, `BLTFadeThruColor`), or '' for none. */
export function keynoteEffectName(effect: string): string {
  const name = effect
    .trim()
    .replace(/^apple:/u, '')
    .replace(/^com\.apple\.iWork\.Keynote\./u, '');
  return cutText(name, 64);
}

/** A Keynote transition's name and Drashti's closest motion for it; null for none. */
export function keynoteTransition(
  effect: string,
  direction: number | undefined,
  durationMs: number,
): { name: string; native?: NativePptxTransition } | null {
  const name = keynoteEffectName(effect);
  if (name === '' || name === 'none') return null;
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0) return { name };
  // Keynote's own default for a moving transition is right to left.
  const dir = DIRECTION[direction ?? 12] ?? 'left';
  const native = (transition: DeckNativeTransition): { name: string; native: NativePptxTransition } => ({
    name,
    native: { transition, approximate: true },
  });
  switch (name) {
    case 'dissolve':
      return native({ kind: 'dissolve', deckEffect: 'dissolve', durationMs });
    case 'fade':
    case 'BLTFadeThruColor':
      return native({ kind: 'fade-black', deckEffect: 'fade-black', durationMs });
    case 'push':
    case 'slide':
      return native({ kind: 'slide', deckEffect: 'push', durationMs, direction: dir });
    case 'move in':
      return native({ kind: 'slide', deckEffect: 'cover', durationMs, direction: dir });
    case 'reveal':
      return native({ kind: 'slide', deckEffect: 'uncover', durationMs, direction: dir });
    case 'wipe':
      return native({ kind: 'wipe', deckEffect: 'wipe', durationMs, direction: dir });
    case 'scale':
    case 'zoom':
      return native({ kind: 'zoom-dissolve', deckEffect: 'zoom', durationMs });
    default:
      return native({ kind: 'dissolve', deckEffect: 'dissolve', durationMs });
  }
}
