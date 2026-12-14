import { useSyncExternalStore } from 'react';
import type { Movement } from '../../../shared/looks';
import type { OutputEffectOptions } from './output-effect-session';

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
    root['chip'] ?? 'unknown',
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
    disconnect = () => {
      root.disconnect();
      query.removeEventListener('change', notify);
      document.removeEventListener('visibilitychange', notify);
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

/** Only a preview reads operator comfort. Real output retains its existing Look/Movement. */
export function useReviewedEnvironment(enabled: boolean, preview: boolean, requested: Movement) {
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
  const frozen = enabled && (!visible || (operatorPreview && (motion === 'off' || reduced === 'yes')));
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
