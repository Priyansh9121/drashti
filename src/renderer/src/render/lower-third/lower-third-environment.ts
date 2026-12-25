import { useSyncExternalStore } from 'react';
import type { Movement } from '../../../../shared/controls/looks';
import type { OutputEffectOptions } from '../transition/big-moments/output-effect-session';
import { drawsWithoutChip, subscribeDrawsWithoutChip } from './chipless';

const REDUCED = '(prefers-reduced-motion: reduce)';
const inactive = () => '';
const noSubscription = () => () => undefined;
const subscribers = new Set<() => void>();
let disconnect: (() => void) | null = null;
let media: MediaQueryList | null = null;

function snapshot(): string {
  if (typeof document === 'undefined') return 'output|lively|yes|visible|no';
  const root = document.documentElement.dataset;
  const reduced = media?.matches ?? (typeof matchMedia === 'function' && matchMedia(REDUCED).matches);
  return [
    document.body.classList.contains('operator') ? 'operator' : 'output',
    root['interfaceMotion'] ?? 'calm',
    // A page that draws the show (an output, the stream's page) is told how it draws in its context, as its slide
    // transitions read it (render/lower-third/chipless.ts), and never sets data-chip; every other page keeps its own word.
    root['chip'] ??
      (document.body.classList.contains('output') ? (drawsWithoutChip() ? 'no' : 'yes') : 'unknown'),
    document.visibilityState === 'hidden' || root['windowVisible'] === 'no' ? 'hidden' : 'visible',
    reduced ? 'yes' : 'no',
  ].join('|');
}

function subscribe(changed: () => void): () => void {
  subscribers.add(changed);
  if (!disconnect) {
    const notify = () => {
      for (const subscriber of subscribers) subscriber();
    };
    const query = matchMedia(REDUCED);
    media = query;
    const root = new MutationObserver(notify);
    root.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-interface-motion', 'data-chip', 'data-window-visible'],
    });
    query.addEventListener('change', notify);
    document.addEventListener('visibilitychange', notify);
    // A page that draws the show is told its chip in its context (render/lower-third/chipless.ts), not on its root.
    const chipless = subscribeDrawsWithoutChip(notify);
    disconnect = () => {
      root.disconnect();
      query.removeEventListener('change', notify);
      document.removeEventListener('visibilitychange', notify);
      chipless();
      media = null;
    };
  }
  return () => {
    subscribers.delete(changed);
    if (subscribers.size === 0) {
      disconnect?.();
      disconnect = null;
    }
  };
}

/**
 * Whether a lower third holds its settled frame: never moving while it cannot be seen, nor in an operator's preview
 * under Motion off or Reduce motion, except one the operator asked to play (a template's Play preview, the lead, 10 Dec
 * 2026), which plays under Reduce motion. Audience output reads neither.
 */
export function reviewedFrozen(
  enabled: boolean,
  operatorPreview: boolean,
  played: boolean,
  { visible, motion, reduced }: { visible: boolean; motion: string | undefined; reduced: boolean },
): boolean {
  return enabled && (!visible || (operatorPreview && (motion === 'off' || (reduced && !played))));
}

/** Only a preview reads operator comfort. Real output retains its existing Look/Movement. */
export function useReviewedEnvironment(
  enabled: boolean,
  preview: boolean,
  requested: Movement,
  played = false,
) {
  const state = useSyncExternalStore(
    enabled ? subscribe : noSubscription,
    enabled ? snapshot : inactive,
    enabled ? snapshot : inactive,
  );
  const [surface, motion, chip, visibility, reduced] = state.split('|');
  const operatorPreview = enabled && preview;
  const scope: OutputEffectOptions['scope'] = operatorPreview
    ? 'preview'
    : surface === 'operator'
      ? 'operator'
      : 'output';
  const visible = !enabled || visibility !== 'hidden';
  const frozen = reviewedFrozen(enabled, operatorPreview, played, {
    visible,
    motion,
    reduced: reduced === 'yes',
  });
  const movement: Movement = operatorPreview && (motion !== 'lively' || chip !== 'yes') ? 'calm' : requested;
  return {
    preview: operatorPreview,
    scope,
    visible,
    frozen,
    movement,
    gpu: chip === 'yes' && scope !== 'operator',
  };
}
