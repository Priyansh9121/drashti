import { useSyncExternalStore } from 'react';
import {
  CONSOLE_MOTION30,
  CONSOLE_OUT30,
  CONSOLE_SPRING30,
  consoleMotionAllowed30,
} from '../motion/console-motion30';

const listeners = new Set<() => void>();
let reduced: MediaQueryList | undefined;
let forced: MediaQueryList | undefined;
let stop: (() => void) | undefined;
let active = false;

function compute(): boolean {
  if (typeof document === 'undefined' || typeof window.matchMedia !== 'function') return false;
  reduced ??= window.matchMedia('(prefers-reduced-motion: reduce)');
  forced ??= window.matchMedia('(forced-colors: active)');
  const root = document.documentElement;
  const body = document.body;
  return consoleMotionAllowed30({
    privateUi:
      body.classList.contains('operator') ||
      body.classList.contains('editor') ||
      body.hasAttribute('data-console-private30'),
    output:
      body.classList.contains('output') ||
      body.classList.contains('web') ||
      body.classList.contains('program'),
    console: root.dataset['arrangement'] === 'console',
    opened: root.hasAttribute('data-opened'),
    chip: root.dataset['chip'] === 'yes',
    off: root.dataset['interfaceMotion'] === 'off',
    reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    forced: window.matchMedia('(forced-colors: active)').matches,
    hidden: document.hidden,
  });
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof document !== 'undefined') {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    forced = window.matchMedia('(forced-colors: active)');
    const root = document.documentElement;
    for (const name of [
      'press',
      'hover',
      'move',
      'swap',
      'ring',
      'progress',
      'handoff',
      'sheen',
      'shine',
    ] as const)
      root.style.setProperty('--a30-' + name, String(CONSOLE_MOTION30[name]) + 'ms');
    for (const [name, value] of Object.entries({
      'press-scale': CONSOLE_MOTION30.pressScale,
      'icon-scale': CONSOLE_MOTION30.iconScale,
      'ring-x': CONSOLE_MOTION30.ringX,
      'ring-y': CONSOLE_MOTION30.ringY,
    }))
      root.style.setProperty('--a30-' + name, String(value));
    root.style.setProperty('--a30-out', CONSOLE_OUT30);
    root.style.setProperty('--a30-spring', CONSOLE_SPRING30);
    const changed = () => {
      active = compute();
      root.dataset['consoleMotion30'] = active ? 'on' : 'off';
      for (const notify of listeners) notify();
    };
    changed();
    const observer = new MutationObserver(changed);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-arrangement', 'data-interface-motion', 'data-opened', 'data-chip'],
    });
    reduced?.addEventListener('change', changed);
    forced?.addEventListener('change', changed);
    document.addEventListener('visibilitychange', changed);
    stop = () => {
      observer.disconnect();
      reduced?.removeEventListener('change', changed);
      forced?.removeEventListener('change', changed);
      document.removeEventListener('visibilitychange', changed);
      delete root.dataset['consoleMotion30'];
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stop?.();
      stop = undefined;
      active = false;
    }
  };
}

/** One document-local preference observer, irrespective of the number of buttons/icons. */
export function useConsoleMotion30(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => active,
    () => false,
  );
}
