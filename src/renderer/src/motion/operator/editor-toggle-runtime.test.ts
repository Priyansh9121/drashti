import inspectorSource from '../../editor/canvas/Inspector.tsx?raw';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapEasingToNativeEasing, supportsFlags } from 'motion';
import { Toggle } from '../../ui/buttons/Toggle';
import { createEditorToggleRuntime } from './editor-toggle-runtime';
import type { OperatorFacts } from './operator-runtime';
import { operatorSpringProgress } from './operator-spring';

// Use the actual Inspector's existing switches and labels, rather than inventing replacement controls.
const tree = ts.createSourceFile(
  'Inspector.tsx',
  inspectorSource,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const switches: { id: string; label: string }[] = [];
const scan = (node: ts.Node) => {
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(tree) === 'Toggle') {
    const literal = (name: string) => {
      const property = node.attributes.properties.find(
        (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(tree) === name,
      );
      return property?.initializer && ts.isStringLiteral(property.initializer)
        ? property.initializer.text
        : '';
    };
    switches.push({ id: literal('data-testid'), label: literal('label') });
  }
  ts.forEachChild(node, scan);
};
scan(tree);

function knob() {
  const data: Record<string, string> = {};
  return {
    style: { transform: '', transformOrigin: '' },
    dataset: data,
    getAttribute: (name: string) =>
      name === 'data-operator-motion-paint' ? (data['operatorMotionPaint'] ?? null) : null,
    setAttribute: (_name: string, value: string) => {
      data['operatorMotionPaint'] = value;
    },
    removeAttribute: () => {
      delete data['operatorMotionPaint'];
    },
  };
}
function harness() {
  const facts: OperatorFacts = {
    mode: 'lively',
    reduced: false,
    opened: true,
    chip: true,
    visible: true,
    sinceShow: 801,
    finePointer: true,
    recentInput: 'pointer',
  };
  const control = (id = 'field-shrink', label = 'Shrink the words to fit the box') => ({
    id,
    label,
    role: 'switch',
    checked: false,
    nativeLeft: 0,
    visualLeft: null as number | null,
    safe: true,
    present: true,
    knob: knob(),
  });
  type Control = ReturnType<typeof control>;
  let now = 0,
    nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const frames = new Map<number, () => void>();
  const calls: {
    frames: readonly string[];
    mode: string;
    duration: number;
    cancelled: number;
    completed: number;
    easing: unknown;
  }[] = [];
  const controller = createEditorToggleRuntime<Control>({
    facts: () => facts,
    now: () => now,
    timer: (callback, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
    frame: (callback) => {
      const id = nextId++;
      frames.set(id, callback);
      return id;
    },
    cancelFrame: (id) => {
      frames.delete(id);
    },
    read: (target) =>
      target.safe && target.present
        ? {
            knob: target.knob as unknown as HTMLSpanElement,
            checked: target.checked,
            left: target.visualLeft ?? target.nativeLeft,
            finalLeft: target.nativeLeft,
          }
        : null,
    duration: (token) => (token === '--dur-move' ? 180 : 120),
    animate: (node, values, mode, duration) => {
      const call = {
        frames: values,
        mode,
        duration,
        cancelled: 0,
        completed: 0,
        easing: mode === 'lively' ? mapEasingToNativeEasing(operatorSpringProgress, 500) : 'ease-out',
      };
      calls.push(call);
      node.style.transform = values[0] ?? '';
      return {
        cancel: () => {
          call.cancelled++;
        },
        complete: () => {
          call.completed++;
        },
        finished: new Promise(() => undefined),
      };
    },
  });
  const flip = (target: Control) => {
    target.checked = !target.checked;
    target.nativeLeft = target.checked ? 16 : 0;
  };
  return {
    facts,
    control,
    controller,
    calls,
    timers,
    frames,
    flip,
    advance: (ms: number) => {
      now += ms;
      for (const [id, timer] of [...timers])
        if (timer.at <= now) {
          timers.delete(id);
          timer.callback();
        }
    },
  };
}

const previousLinear = supportsFlags['linearEasing'];
afterEach(() => {
  if (previousLinear === undefined) delete supportsFlags['linearEasing'];
  else supportsFlags['linearEasing'] = previousLinear;
  vi.unstubAllGlobals();
});

describe('D-01 at the actual Inspector settings switches', () => {
  it('covers all eleven actual native Toggle controls and no invented label', () => {
    expect(switches.map((s) => s.id)).toEqual([
      'field-shrink',
      'field-every-screen',
      'field-filled',
      'field-shape-outline',
      'field-loop',
      'field-play-bar',
      'field-sound',
      'field-timer-outline',
      'field-timer-warn',
      'field-timer-over',
      'field-timer-flash',
    ]);
    expect(switches.every((s) => s.label.length > 0)).toBe(true);
  });

  it.each(switches)(
    '$id keeps its native state/label immediate while only its existing knob moves',
    ({ id, label }) => {
      const h = harness(),
        target = h.control(id, label);
      expect(h.controller.capture(target)).toBe(true);
      h.flip(target);
      expect(target.checked).toBe(true);
      expect(h.controller.changed(target)).toBe(true);
      expect(h.calls[0]?.frames).toEqual(['translateX(-16px)', 'translateX(0px)']);
      expect(target).toMatchObject({ id, label, role: 'switch', checked: true });
      const native = renderToStaticMarkup(
        createElement(Toggle, {
          label,
          checked: target.checked,
          onChange: () => undefined,
          'data-testid': id,
        }),
      );
      expect(native).toContain(`data-testid="${id}"`);
      expect(native).toContain('role="switch"');
      expect(native).toContain('aria-checked="true"');
      expect(native).toContain('data-toggle-track');
      expect(native).not.toContain('<svg');
      h.advance(180);
      expect(h.calls[0]).toMatchObject({ completed: 1, cancelled: 1 });
      expect(target.knob.style).toEqual({ transform: '', transformOrigin: '' });
      expect(target.knob.dataset).toEqual({});
      expect(h.timers.size + h.frames.size).toBe(0);
    },
  );

  it.each(['saved Off', 'system Reduced', 'keyboard', 'coarse pointer', 'opening', 'hidden', 'show quiet'])(
    '%s creates no knob animation, paint marker, timer or frame',
    (gate) => {
      const h = harness(),
        target = h.control();
      if (gate === 'saved Off') h.facts.mode = 'off';
      if (gate === 'system Reduced') h.facts.reduced = true;
      if (gate === 'keyboard') h.facts.recentInput = 'keyboard';
      if (gate === 'coarse pointer') h.facts.finePointer = false;
      if (gate === 'opening') h.facts.opened = false;
      if (gate === 'hidden') h.facts.visible = false;
      if (gate === 'show quiet') h.facts.sinceShow = 800;
      h.controller.capture(target);
      h.flip(target);
      h.controller.changed(target);
      expect(target.checked).toBe(true);
      expect(h.controller.observation()).toMatchObject({
        factoryStarts: 0,
        knobAnimationStarts: 0,
        timerStarts: 0,
        frameStarts: 0,
        activeKnobs: 0,
      });
      expect(h.calls).toEqual([]);
      expect(target.knob.dataset).toEqual({});
      expect(h.timers.size + h.frames.size).toBe(0);
    },
  );

  it('uses Calm at the original120ms deadline when the graphics chip is unknown', () => {
    const h = harness(),
      target = h.control();
    h.facts.chip = false;
    h.controller.capture(target);
    h.flip(target);
    h.controller.changed(target);
    expect(h.calls[0]).toMatchObject({ mode: 'calm', duration: 120 });
    h.advance(120);
    expect(h.calls[0]).toMatchObject({ completed: 1, cancelled: 1 });
  });

  it('retargets from observed paint, preserves pointer focus, and rejects a late or unchanged state', () => {
    const h = harness(),
      target = h.control();
    h.controller.capture(target);
    h.flip(target);
    h.controller.changed(target);
    target.visualLeft = 5.75;
    h.controller.capture(target);
    h.controller.settle();
    h.flip(target);
    h.controller.changed(target);
    expect(h.calls[1]?.frames).toEqual(['translateX(5.75px)', 'translateX(0px)']);
    expect(h.calls[0]?.cancelled).toBe(1);
    h.controller.capture(target);
    expect(h.controller.changed(target)).toBe(false);
    h.controller.capture(target);
    h.advance(500);
    h.flip(target);
    expect(h.controller.changed(target)).toBe(false);
    expect(h.calls).toHaveLength(2);
  });

  it.each(['Reduced', 'hide', 'unmount', 'show press', 'keyboard', 'destroy'])(
    '%s cancels and restores an existing native knob at once',
    (change) => {
      const h = harness(),
        target = h.control();
      h.controller.capture(target);
      h.flip(target);
      h.controller.changed(target);
      expect(h.calls).toHaveLength(1);
      if (change === 'Reduced') h.facts.reduced = true;
      if (change === 'hide') h.facts.visible = false;
      if (change === 'unmount') target.present = false;
      if (change === 'show press') h.facts.sinceShow = 0;
      if (change === 'keyboard') {
        h.facts.recentInput = 'keyboard';
        h.controller.cancel();
      }
      if (change === 'destroy') h.controller.destroy();
      else h.controller.sync();
      expect(h.calls[0]?.cancelled).toBe(1);
      expect(target.checked).toBe(true);
      expect(target.knob.style).toEqual({ transform: '', transformOrigin: '' });
      expect(target.knob.dataset).toEqual({});
      expect(h.timers.size + h.frames.size).toBe(0);
    },
  );

  it('refuses an unsafe/show-mute target and retains immediate native state', () => {
    const h = harness(),
      target = h.control('sound-mute-audio', 'Sound on');
    target.safe = false;
    h.controller.capture(target);
    h.flip(target);
    h.controller.changed(target);
    expect(target.checked).toBe(true);
    expect(h.calls).toEqual([]);
  });

  it('initialises the public linear capability before any real mapper call, with no detached probe', () => {
    delete supportsFlags['linearEasing'];
    const detached: unknown[] = [];
    vi.stubGlobal('document', {
      createElement: (tag: string) => ({
        animate: (values: unknown, options: unknown) => {
          detached.push({ tag, values, options });
          return {};
        },
      }),
    });
    const h = harness(),
      target = h.control();
    h.controller.capture(target);
    h.flip(target);
    h.controller.changed(target);
    expect(supportsFlags['linearEasing']).toBe(true);
    expect(h.calls[0]?.easing).toMatch(/^linear\(/u);
    expect(detached).toEqual([]);
  });
});
