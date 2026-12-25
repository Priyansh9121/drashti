import './editor-toggle-motion.css';
import { animate } from 'motion/mini';
import { onShowChanged, sinceShowChanged } from '../../engine/show-changed';
import { createEditorToggleRuntime } from './editor-toggle-runtime';
import { operatorTargetSafe, operatorTargetVisible } from './operator-paint';
import { OPERATOR_SPRING_DURATION_MS, operatorSpringProgress } from './operator-spring';

/** Editor-only lifecycle evidence; not a count of any other renderer engine or preview. */
export const EDITOR_TOGGLE_OBSERVATION = Symbol.for('drashti.editor-toggle-motion.observation');

/** Explicit editor entry only. No whole-operator owner, M1 binding or D-02 is installed. */
export function installEditorToggleMotion(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win || doc.body.matches('.operator, .output, .web')) return () => undefined;
  const root = doc.documentElement;
  if (Reflect.has(root, EDITOR_TOGGLE_OBSERVATION)) throw new Error('Editor toggle motion already installed');
  const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  const fine = win.matchMedia('(hover: hover) and (pointer: fine)');
  const forced = win.matchMedia('(forced-colors: active)');
  let gesture: { kind: 'pointer' | 'keyboard'; at: number } = { kind: 'keyboard', at: -Infinity };
  let disposed = false;
  const recentInput = (): 'pointer' | 'keyboard' | 'none' =>
    win.performance.now() - gesture.at < 500 ? gesture.kind : 'none';
  const controller = createEditorToggleRuntime<HTMLElement>({
    facts: () => ({
      mode:
        root.dataset['consoleMotion30'] === 'on' ||
        root.dataset['interfaceMotion'] === 'off' ||
        reduce.matches
          ? 'off'
          : root.dataset['interfaceMotion'] === 'lively' && root.dataset['chip'] === 'yes'
            ? 'lively'
            : 'calm',
      reduced: reduce.matches,
      opened: root.hasAttribute('data-opened'),
      chip: root.dataset['chip'] === 'yes',
      visible: !doc.hidden && root.dataset['windowVisible'] !== 'no' && !forced.matches,
      sinceShow: sinceShowChanged(),
      finePointer: fine.matches,
      recentInput: recentInput(),
    }),
    now: () => win.performance.now(),
    timer: (callback, ms) => win.setTimeout(callback, ms),
    clearTimer: (id) => win.clearTimeout(id),
    frame: (callback) => win.requestAnimationFrame(callback),
    cancelFrame: (id) => win.cancelAnimationFrame(id),
    read: (button) => {
      if (
        disposed ||
        button.getAttribute('role') !== 'switch' ||
        !button.closest('[data-testid="inspector"]') ||
        !operatorTargetSafe(button) ||
        !operatorTargetVisible(button)
      )
        return null;
      const knob = button.querySelector<HTMLSpanElement>('[data-toggle-track] > span');
      if (!knob || !operatorTargetVisible(knob)) return null;
      const transform = win.getComputedStyle(knob).transform;
      const animatedX = transform === 'none' ? 0 : new win.DOMMatrixReadOnly(transform).m41;
      const left = knob.getBoundingClientRect().left;
      return {
        knob,
        checked: button.getAttribute('aria-checked') === 'true',
        left,
        finalLeft: left - animatedX,
      };
    },
    duration: (token, knob) => {
      const raw = win.getComputedStyle(knob).getPropertyValue(token).trim();
      const value = Number.parseFloat(raw);
      return Number.isFinite(value) ? value * (raw.endsWith('ms') ? 1 : 1000) : 0;
    },
    animate: (knob, frames, mode, durationMs) => {
      const raw = win.getComputedStyle(knob).getPropertyValue('--ease-out').trim();
      const numbers = /^cubic-bezier\(([^)]+)\)$/u.exec(raw)?.[1]?.split(',').map(Number);
      const ease =
        mode === 'lively'
          ? operatorSpringProgress
          : numbers?.length === 4
            ? (numbers as [number, number, number, number])
            : ([0.23, 1, 0.32, 1] as [number, number, number, number]);
      knob.style.transformOrigin = '50% 50%';
      return animate(
        knob,
        { transform: [...frames] },
        {
          duration: (mode === 'lively' ? OPERATOR_SPRING_DURATION_MS : durationMs) / 1000,
          ease,
          repeat: 0,
        },
      );
    },
  });
  const target = (event: Event) =>
    event.target instanceof win.Element ? event.target.closest<HTMLElement>('button[role="switch"]') : null;
  const sync = () => controller.sync();
  const pointer = (event: Event) => {
    gesture = { kind: 'pointer', at: win.performance.now() };
    controller.capture(target(event));
  };
  const keyboard = () => {
    gesture = { kind: 'keyboard', at: win.performance.now() };
    controller.cancel();
  };
  const cancel = () => controller.cancel();
  const focus = () => controller.settle();
  const observer = new win.MutationObserver((records) => {
    sync();
    for (const record of records)
      if (
        record.type === 'attributes' &&
        record.attributeName === 'aria-checked' &&
        record.target instanceof win.HTMLElement
      )
        controller.changed(record.target);
  });
  const observation = () => ({
    ...controller.observation(),
    scope: 'editor Inspector D-01 only',
    // The editor's own show clock, as the knob's gate reads it (the operator's observation has its own): a test reads
    // it here, never from a built chunk by a function's name (C099).
    sinceShow: sinceShowChanged(),
    recentInput: recentInput(),
    systemReduced: reduce.matches,
    paintNodes: doc.querySelectorAll('[data-testid="inspector"] [data-operator-motion-paint="knob"]').length,
  });
  root.dataset['editorToggleMotion'] = '';
  Reflect.set(root, EDITOR_TOGGLE_OBSERVATION, observation);
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      'aria-checked',
      'data-interface-motion',
      'data-arrangement',
      'data-console-motion30',
      'data-chip',
      'data-opened',
      'data-window-visible',
      'hidden',
      'inert',
      'class',
      'style',
    ],
  });
  const unshow = onShowChanged(sync);
  const listeners: [string, EventListener][] = [
    ['pointerdown', pointer],
    ['pointercancel', cancel],
    ['keydown', keyboard],
    ['focusin', focus],
    ['scroll', cancel],
    ['dragstart', cancel],
    ['visibilitychange', sync],
  ];
  for (const [name, listener] of listeners) doc.addEventListener(name, listener, true);
  win.addEventListener('resize', sync);
  for (const query of [reduce, fine, forced]) query.addEventListener('change', sync);
  return () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    controller.destroy();
    unshow();
    for (const [name, listener] of listeners) doc.removeEventListener(name, listener, true);
    win.removeEventListener('resize', sync);
    for (const query of [reduce, fine, forced]) query.removeEventListener('change', sync);
    if (Reflect.get(root, EDITOR_TOGGLE_OBSERVATION) === observation) {
      Reflect.deleteProperty(root, EDITOR_TOGGLE_OBSERVATION);
      delete root.dataset['editorToggleMotion'];
    }
  };
}
