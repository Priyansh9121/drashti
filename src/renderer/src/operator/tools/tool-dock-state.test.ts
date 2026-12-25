import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ToolDisclosureIntent } from '../../ui/panels/tool-disclosure';
import {
  createToolNavigationRegistry,
  createToolRootRegistration,
  useToolDisclosure,
} from '../../ui/panels/tool-disclosure';
import { beforeChosenChange, commitChosen, useSimpleFeatures } from '../../simple/simple-features-store';
import { EMPTY_LINE, ToolDock } from './ToolDock';
import { toolForMenu, TOOL_BY_ID } from '../live/live-tools';
import type { SimpleFeature } from '../../../../shared/controls/simple-features';
import {
  eligibleToolIds,
  initialToolDockState,
  nextRovingTool,
  reduceToolDock,
  TOOL_IDS,
  type ToolId,
  toolNeedingFocusRecovery,
} from './tool-dock-state';
import { createToolDockStore } from './tool-dock-store';

const FEATURES: readonly SimpleFeature[] = [
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'picture-in-picture',
  'sabha-flow',
];

function combinations(items: readonly SimpleFeature[], maximum: number): SimpleFeature[][] {
  const result: SimpleFeature[][] = [[]];
  const visit = (from: number, chosen: SimpleFeature[]) => {
    if (chosen.length === maximum) return;
    for (let i = from; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;
      const next = [...chosen, item];
      result.push(next);
      visit(i + 1, next);
    }
  };
  visit(0, []);
  return result;
}

describe('one selected tool with independent run-only Pro and Simple choices', () => {
  // Picture in Picture is the top bar's alone in Pro Mode (the owner, 11 Dec 2026 ~18:27: "remove picture in picture
  // from right side. only keep on top."; this replaces his earlier "Keep both for 28"), and since alpha.31 in Simple
  // Mode too, chosen for it or not (his 10 Dec 2026 "only on top, i click and a new window opens"): no tool of the dock.
  it('starts with ten Pro identities, Picture in Picture only on top, Pro closed and Simple Audio', () => {
    const state = initialToolDockState();
    expect(eligibleToolIds(state)).toEqual([
      'audio',
      'stage',
      'messages',
      'chat',
      'timers',
      'lower-thirds',
      'video-inputs',
      'qr-code',
      'midi',
      'osc',
    ]);
    expect(eligibleToolIds(state)).not.toContain('picture-in-picture');
    expect(TOOL_IDS).not.toContain('picture-in-picture');
    expect(eligibleToolIds(initialToolDockState('simple', ['picture-in-picture']))).toEqual(['audio']);
    expect(state.selected).toEqual({ pro: null, simple: 'audio' });
  });

  it('never opens Picture in Picture here in either mode, whoever asks', () => {
    // No tool id any more: asked for all the same (a saved or stale name).
    const id = 'picture-in-picture' as ToolId;
    for (const state of [initialToolDockState(), initialToolDockState('simple', ['picture-in-picture'])]) {
      expect(reduceToolDock(state, { type: 'select', id })).toBe(state);
      expect(reduceToolDock(state, { type: 'focus', id })).toBe(state);
    }
  });

  it('replaces every directed pair atomically, closes on reactivation and never mutates old state', () => {
    // Every pair of Pro Mode's tools: Picture in Picture is the top bar's alone (the test above).
    for (const first of TOOL_IDS)
      for (const second of TOOL_IDS) {
        const initial = initialToolDockState();
        const opened = reduceToolDock(initial, { type: 'select', id: first });
        const next = reduceToolDock(opened, { type: 'select', id: second, toggle: true });
        expect(next.selected.pro).toBe(first === second ? null : second);
        expect(opened.selected.pro).toBe(first);
        expect(initial.selected.pro).toBeNull();
      }
  });

  it('retains separate mode choices, explicit close and fresh-run defaults', () => {
    let state = reduceToolDock(initialToolDockState(), { type: 'select', id: 'osc' });
    state = reduceToolDock(state, { type: 'features', chosen: ['chat'] });
    state = reduceToolDock(state, { type: 'mode', mode: 'simple' });
    state = reduceToolDock(state, { type: 'select', id: 'chat' });
    state = reduceToolDock(state, { type: 'mode', mode: 'pro' });
    expect(state.selected.pro).toBe('osc');
    state = reduceToolDock(state, { type: 'mode', mode: 'simple' });
    expect(state.selected.simple).toBe('chat');
    state = reduceToolDock(state, { type: 'select', id: null });
    state = reduceToolDock(state, { type: 'features', chosen: [] });
    expect(state.selected.simple).toBeNull();
    expect(initialToolDockState().selected).toEqual({ pro: null, simple: 'audio' });
  });

  it('covers all 93 permitted feature combinations, keeping Sabha flow and Picture in Picture out of the rail', () => {
    // Eight Simple features, up to three chosen: 1 + 8 + 28 + 56.
    const choices = combinations(FEATURES, 3);
    expect(choices).toHaveLength(93);
    for (const chosen of choices) {
      const state = initialToolDockState('simple', chosen);
      const expected = TOOL_IDS.filter((id) => id === 'audio' || chosen.some((feature) => feature === id));
      expect(eligibleToolIds(state)).toEqual(expected);
      expect(eligibleToolIds(state).length).toBeLessThanOrEqual(4);
      for (const id of ['qr-code', 'midi', 'osc'] as const)
        expect(reduceToolDock(state, { type: 'select', id })).toBe(state);
    }
    expect(eligibleToolIds(initialToolDockState('simple', ['sabha-flow']))).toEqual(['audio']);
    // Each still takes one of the three places, so with one other chosen the rail has two tools.
    expect(
      eligibleToolIds(initialToolDockState('simple', ['sabha-flow', 'picture-in-picture', 'chat'])),
    ).toEqual(['audio', 'chat']);
  });

  it('repairs a removed selected feature and retains the existing saved-choice normalization', () => {
    let state = initialToolDockState('simple', ['chat', 'timers']);
    state = reduceToolDock(state, { type: 'select', id: 'chat' });
    state = reduceToolDock(state, { type: 'focus', id: 'chat' });
    state = reduceToolDock(state, { type: 'features', chosen: ['timers'] });
    expect(state.selected.simple).toBe('audio');
    expect(state.roving.simple).toBe('audio');
    expect(initialToolDockState('simple', FEATURES.slice(0, 4)).chosen).toEqual([
      'stage',
      'messages',
      'chat',
    ]);
    expect(initialToolDockState('simple', ['chat', 'chat']).chosen).toEqual(['chat']);
  });

  it('roves without selecting, wraps arrows and handles both rail extremes', () => {
    const state = initialToolDockState();
    const focused = reduceToolDock(state, { type: 'focus', id: 'osc' });
    expect(focused.selected.pro).toBeNull();
    expect(nextRovingTool(TOOL_IDS, 'osc', 'ArrowDown')).toBe('audio');
    expect(nextRovingTool(TOOL_IDS, 'audio', 'ArrowUp')).toBe('osc');
    expect(nextRovingTool(TOOL_IDS, 'timers', 'Home')).toBe('audio');
    expect(nextRovingTool(TOOL_IDS, 'timers', 'End')).toBe('osc');
    expect(nextRovingTool([], 'audio', 'Home')).toBeNull();
  });
});

describe('pre-hide transactions and counted external requests', () => {
  it('recovers before publishing; observers see only the completed selection', () => {
    const store = createToolDockStore();
    const order: string[] = [];
    const detach = store.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: ({ previous, next }) => {
        expect(store.getSnapshot().state).toBe(previous);
        expect(next.selected.pro).toBe('chat');
        order.push('recover');
      },
    });
    const unsubscribe = store.subscribe(() => {
      expect(store.getSnapshot().state.selected.pro).toBe('chat');
      order.push('publish');
    });
    expect(store.request('chat', 'rail')).toBe('applied');
    expect(order).toEqual(['recover', 'publish']);
    unsubscribe();
    detach();
  });

  it('does not publish when pre-hide recovery fails or a request is ineligible', () => {
    const store = createToolDockStore(initialToolDockState('simple'));
    const snapshot = store.getSnapshot();
    const detach = store.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => {
        throw new Error('recovery');
      },
    });
    expect(store.request('osc', 'rail')).toBe('ignored');
    expect(() => store.request(null, 'rail')).toThrow('recovery');
    expect(store.getSnapshot()).toBe(snapshot);
    detach();
  });

  it('calls the same pre-hide boundary before selected Simple eligibility disappears', () => {
    const store = createToolDockStore(
      reduceToolDock(initialToolDockState('simple', ['chat']), { type: 'select', id: 'chat' }),
    );
    let recovered = false;
    store.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: ({ previous, next }) => {
        expect(previous.selected.simple).toBe('chat');
        expect(eligibleToolIds(previous)).toContain('chat');
        expect(next.selected.simple).toBe('audio');
        recovered = true;
      },
    });
    store.setChosen([]);
    expect(recovered).toBe(true);
    expect(eligibleToolIds(store.getSnapshot().state)).toEqual(['audio']);
  });

  it('ignores old/repeated/invalid asks, coalesces behind a modal and applies once after close', () => {
    const store = createToolDockStore();
    let modal = true;
    const boundary: { complete: (() => void) | null } = { complete: null };
    const detach = store.attach({
      hasModal: () => modal,
      afterModalFocusReturn: (listener) => {
        boundary.complete = listener;
        return () => {
          boundary.complete = null;
        };
      },
      beforeChange: () => undefined,
    });
    const source = store.createAskSource('chat', 8);
    expect(source.take(8)).toBe('ignored');
    expect(source.take(Number.NaN)).toBe('ignored');
    expect(source.take(9)).toBe('queued');
    expect(source.take(10)).toBe('queued');
    expect(source.take(9)).toBe('ignored');
    expect(store.getSnapshot().state.selected.pro).toBeNull();
    expect(store.flushPending()).toBe('queued');
    modal = false;
    expect(store.flushPending()).toBe('queued');
    boundary.complete?.();
    const applied = store.getSnapshot();
    expect(applied.state.selected.pro).toBe('chat');
    expect(store.flushPending()).toBe('ignored');
    expect(store.getSnapshot()).toBe(applied);
    source.dispose();
    detach();
  });

  it('does not replay pending requests after a mode epoch, detach or source disposal', () => {
    for (const boundary of ['mode', 'detach', 'dispose'] as const) {
      const store = createToolDockStore();
      let modal = true;
      const detach = store.attach({
        hasModal: () => modal,
        afterModalFocusReturn: () => () => undefined,
        beforeChange: () => undefined,
      });
      const source = store.createAskSource('chat', 3);
      expect(source.take(4)).toBe('queued');
      if (boundary === 'mode') store.setMode('simple');
      if (boundary === 'detach') detach();
      if (boundary === 'dispose') source.dispose();
      modal = false;
      expect(store.flushPending()).toBe('ignored');
      if (boundary !== 'dispose') expect(source.take(5)).toBe('ignored');
    }
  });
});

describe('root-owned navigation and foundation rendering', () => {
  it('addresses only the outgoing root, preserving unrelated root/pop/dialog negative controls', () => {
    const registry = createToolNavigationRegistry();
    const owned = { connected: true };
    const otherRoot = { connected: true };
    const unrelatedPop = { connected: true };
    const unrelatedDialog = { connected: true };
    const cleanup = registry.register('audio', () => {
      owned.connected = false;
    });
    registry.register('stage', () => {
      otherRoot.connected = false;
    });
    registry.beforeNavigation('audio', 'rail');
    expect(owned.connected).toBe(false);
    expect(otherRoot.connected).toBe(true);
    expect(unrelatedPop.connected).toBe(true);
    expect(unrelatedDialog.connected).toBe(true);
    cleanup();
    registry.dispose();
    expect(otherRoot.connected).toBe(false);
  });

  it('can prune a header-closed root before a later rail open and cleans registration once on unmount', () => {
    const registry = createToolNavigationRegistry();
    const causes: string[] = [];
    const cleanup = registry.register('video-inputs', (reason) => causes.push(reason));
    // The view retains this identity even when its selected state became null after header close.
    registry.beforeNavigation('video-inputs', 'rail');
    cleanup();
    cleanup();
    registry.dispose();
    expect(causes).toEqual(['rail', 'unmount']);
  });

  it('does not publish the trigger focus event generated inside pre-hide recovery', () => {
    const store = createToolDockStore(
      reduceToolDock(initialToolDockState('simple', ['chat']), { type: 'select', id: 'chat' }),
    );
    const seen: string[] = [];
    store.subscribe(() => seen.push(store.getSnapshot().state.selected.simple ?? 'closed'));
    store.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => store.focus('audio'),
    });
    store.setChosen([]);
    expect(seen).toEqual(['audio']);
  });

  it('maps menu identities without invoking a tool or creating a duplicate identity', () => {
    expect(toolForMenu('add-video-input')).toBe('video-inputs');
    expect(toolForMenu('lower-thirds-studio')).toBe('lower-thirds');
    expect(toolForMenu('osc')).toBe('osc');
    expect(Object.keys(TOOL_BY_ID)).toEqual([...TOOL_IDS]);
  });

  it('supplies matched disclosure to stable roots, zero or one body, and a single toolbar Tab stop', () => {
    function Root({ id }: { id: (typeof TOOL_IDS)[number] }) {
      const own = TOOL_BY_ID[id];
      const disclosure = useToolDisclosure(own.remember, own.rootKind);
      const nested = useToolDisclosure('nested-independent', 'panel');
      expect(nested).toBeNull();
      return createElement(
        'section',
        {},
        createElement('h2', {}, own.name),
        disclosure?.open ? createElement('p', { 'data-fixture-body': id }, 'Foundation body') : null,
      );
    }
    const controller = createToolDockStore();
    const draw = () =>
      renderToStaticMarkup(
        createElement(ToolDock, {
          controller,
          modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
          renderTool: (id) => createElement(Root, { id }),
        }),
      );
    const closed = draw();
    // Ten in Pro Mode: Picture in Picture only on top (the owner, 11 Dec 2026 ~18:27).
    expect(closed.match(/data-tool-slot=/gu)).toHaveLength(10);
    expect(closed).not.toContain('data-tool-slot="picture-in-picture"');
    expect(closed).not.toContain('data-testid="tool-rail-picture-in-picture"');
    // One Tab stop in the toolbar (its roving tools). Standing (the default verdict) the drawer is one of its own too,
    // named, outside the toolbar (alpha.27's a-drawerfocus; tool-drawer-focus.test).
    expect(closed.match(/<button[^>]*tabindex="0"/gu)).toHaveLength(1);
    expect(closed.match(/tabindex="0"/gu)).toHaveLength(2);
    expect(closed).toMatch(
      /data-testid="tool-drawer-scroll"[^>]*role="group" aria-label="No tool open" tabindex="0"/u,
    );
    expect(closed).not.toContain('data-fixture-body=');
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('chat', 'rail');
    const open = draw();
    expect(open.match(/data-fixture-body=/gu)).toHaveLength(1);
    expect(open).toContain('data-fixture-body="chat"');
    expect(open).toContain('data-space-next=""');
    detach();
  });

  it("says where the tools are while none is open, not an empty drawer (alpha.27, the owner's review of 8 Dec, item 1)", () => {
    const controller = createToolDockStore();
    const draw = () =>
      renderToStaticMarkup(
        createElement(ToolDock, {
          controller,
          modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
          renderTool: (id) => createElement('p', {}, TOOL_BY_ID[id].name),
        }),
      );
    const line = /<p[^>]*data-testid="tool-drawer-empty"[^>]*>Choose a tool above\.<\/p>/u;
    // Pro Mode starts with no tool open: the line, in the drawer.
    const closed = draw();
    expect(closed).toMatch(line);
    // Just under the tools (alpha.28, ui29 P4); drawer-line.spec.ts measures it.
    expect(closed).toContain(`class="${EMPTY_LINE}" data-testid="tool-drawer-empty"`);
    expect(closed).toMatch(/data-testid="tool-dock" class="group\/dock /u);
    expect(EMPTY_LINE.split(' ')).toEqual(expect.arrayContaining(['mt-1', 'min-h-8', 'items-center']));
    expect(closed.indexOf('tool-drawer-empty')).toBeGreaterThan(
      closed.indexOf('data-testid="tool-drawer-scroll"'),
    );
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    // A tool open: no line. Pressed again it closes, and the line is back; no tool opens by itself.
    controller.request('timers', 'rail', true);
    expect(draw()).not.toContain('tool-drawer-empty');
    controller.request('timers', 'rail', true);
    expect(controller.getSnapshot().state.selected.pro).toBeNull();
    expect(draw()).toMatch(line);
    detach();
  });
});

describe('independent review regressions before foundation corrections', () => {
  it('keeps legacy disclosure without a remember key safe outside any dock provider', () => {
    function LegacyRoot() {
      expect(useToolDisclosure(undefined, 'panel')).toBeNull();
      return createElement('p', {}, 'Legacy root');
    }
    expect(() => renderToStaticMarkup(createElement(LegacyRoot))).not.toThrow();
  });

  it('recovers a removed rail trigger whether it belongs to the selected or only the roved tool', () => {
    for (const selected of ['audio', 'chat'] as const) {
      let previous = initialToolDockState('simple', ['chat']);
      previous = reduceToolDock(previous, { type: 'select', id: selected });
      previous = reduceToolDock(previous, { type: 'focus', id: 'chat' });
      const next = reduceToolDock(previous, { type: 'features', chosen: [] });
      expect(toolNeedingFocusRecovery(previous, next, { id: 'chat', kind: 'trigger' })).toBe('chat');
      expect(toolNeedingFocusRecovery(previous, next, { id: 'audio', kind: 'trigger' })).toBeNull();
    }
  });

  it('does not let an old queued Chat overwrite a newer admitted selection', () => {
    const store = createToolDockStore();
    let modal = true;
    const boundary: { complete: (() => void) | null } = { complete: null };
    store.attach({
      hasModal: () => modal,
      afterModalFocusReturn: (listener) => {
        boundary.complete = listener;
        return () => {
          boundary.complete = null;
        };
      },
      beforeChange: () => undefined,
    });
    expect(store.request('chat', 'external')).toBe('queued');
    modal = false;
    expect(store.request('timers', 'rail')).toBe('queued');
    boundary.complete?.();
    expect(store.flushPending()).toBe('ignored');
    expect(store.getSnapshot().state.selected.pro).toBe('timers');
  });

  it('drains only the explicit after-focus-return boundary and unsubscribes it on detach', () => {
    const store = createToolDockStore();
    let modal = true;
    let focusRestored = false;
    const boundary: { complete: (() => void) | null } = { complete: null };
    const view = {
      hasModal: () => modal,
      beforeChange: () => {
        expect(focusRestored).toBe(true);
      },
      afterModalFocusReturn: (listener: () => void) => {
        boundary.complete = listener;
        return () => {
          boundary.complete = null;
        };
      },
    };
    const detach = store.attach(view);
    store.request('chat', 'external');
    modal = false; // DOM removal alone does not establish that a passive focus cleanup has completed.
    expect(store.getSnapshot().state.selected.pro).toBeNull();
    expect(boundary.complete).not.toBeNull();
    focusRestored = true;
    boundary.complete?.();
    expect(store.getSnapshot().state.selected.pro).toBe('chat');
    detach();
    expect(boundary.complete).toBeNull();
  });

  it('exposes the current mode epoch to a matched root so its ask mount baseline can be renewed', () => {
    const controller = createToolDockStore();
    let epoch: number | undefined;
    function Root() {
      const disclosure = useToolDisclosure('audio', 'group');
      epoch = disclosure?.modeEpoch;
      return null;
    }
    const render = () =>
      renderToStaticMarkup(
        createElement(ToolDock, {
          controller,
          renderTool: (id) => (id === 'audio' ? createElement(Root) : null),
          modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
        }),
      );
    render();
    expect(epoch).toBe(0);
    controller.setMode('simple');
    render();
    expect(epoch).toBe(1);
  });
});

describe('fail-closed modal ownership regressions', () => {
  it('retains a fresh counted ask while no mounted modal owner can admit it', () => {
    const store = createToolDockStore();
    const source = store.createAskSource('chat', 3);
    const before = store.getSnapshot();
    expect(source.take(4)).toBe('ignored');
    expect(store.getSnapshot()).toBe(before);
    const detach = store.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    expect(source.take(4)).toBe('applied');
    expect(store.getSnapshot().state.selected.pro).toBe('chat');
    detach();
  });

  it('keeps the latest request queued when DOM modal removal precedes normal focus return', () => {
    const store = createToolDockStore();
    let modal = true;
    const boundary: { complete: (() => void) | null } = { complete: null };
    store.attach({
      hasModal: () => modal,
      afterModalFocusReturn: (listener) => {
        boundary.complete = listener;
        return () => {
          boundary.complete = null;
        };
      },
      beforeChange: () => undefined,
    });
    expect(store.request('chat', 'external')).toBe('queued');
    modal = false;
    expect(store.request('timers', 'external')).toBe('queued');
    expect(store.flushPending()).toBe('queued');
    expect(store.getSnapshot().state.selected.pro).toBeNull();
    boundary.complete?.();
    expect(store.getSnapshot().state.selected.pro).toBe('timers');
  });

  it('does not consume a count when the real modal guard throws', () => {
    const store = createToolDockStore();
    let broken = true;
    const detach = store.attach({
      hasModal: () => {
        if (broken) throw new Error('modal guard');
        return false;
      },
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    const source = store.createAskSource('chat', 7);
    expect(() => source.take(8)).toThrow('modal guard');
    expect(store.getSnapshot().state.selected.pro).toBeNull();
    broken = false;
    expect(source.take(8)).toBe('applied');
    detach();
  });

  it('rolls back a failed modal subscription so a healthy owner can attach', () => {
    const store = createToolDockStore();
    const source = store.createAskSource('chat', 0);
    expect(() =>
      store.attach({
        hasModal: () => false,
        afterModalFocusReturn: () => {
          throw new Error('subscription');
        },
        beforeChange: () => undefined,
      }),
    ).toThrow('subscription');
    expect(source.take(1)).toBe('ignored');
    const detach = store.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    expect(source.take(1)).toBe('applied');
    detach();
  });
});

describe('actual modal subscription rebinding', () => {
  it('rejects a stale actual completion after rebind without ending root epochs', () => {
    const store = createToolDockStore();
    const callbacks: (() => void)[] = [];
    let modal = true;
    const view = {
      hasModal: () => modal,
      afterModalFocusReturn: (listener: () => void) => {
        callbacks.push(listener);
        return () => undefined; // A captured callback can still be delivered by its former owner.
      },
      beforeChange: () => undefined,
    };
    store.attach(view);
    const epoch = store.getSnapshot().modeEpoch;
    expect(store.request('chat', 'external')).toBe('queued');
    const stale = callbacks[0];
    store.rebindModalBoundary();
    expect(store.getSnapshot().modeEpoch).toBe(epoch);
    modal = false;
    stale?.();
    expect(store.getSnapshot().state.selected.pro).toBeNull();
    expect(store.flushPending()).toBe('queued');
    expect(callbacks).toHaveLength(2);
    callbacks[1]?.();
    expect(store.getSnapshot().state.selected.pro).toBe('chat');
  });

  it('admits no request or count when the real replacement subscription fails', () => {
    const store = createToolDockStore();
    let broken = false;
    const view = {
      hasModal: () => false,
      afterModalFocusReturn: (_listener: () => void) => {
        if (broken) throw new Error('actual replacement subscription');
        return () => undefined;
      },
      beforeChange: () => undefined,
    };
    store.attach(view);
    const source = store.createAskSource('chat', 0);
    const epoch = store.getSnapshot().modeEpoch;
    broken = true;
    expect(() => store.rebindModalBoundary()).toThrow('actual replacement subscription');
    expect(source.take(1)).toBe('ignored');
    expect(store.getSnapshot().state.selected.pro).toBeNull();
    expect(store.getSnapshot().modeEpoch).toBe(epoch);
    broken = false;
    store.rebindModalBoundary();
    expect(source.take(1)).toBe('applied');
  });
});

describe('prepared root ownership', () => {
  it('admits only a token issued for this root, its live epoch and the exact current structural intent', () => {
    let current: { modeEpoch: number; active: boolean; intent: ToolDisclosureIntent | null } = {
      modeEpoch: 4,
      active: true,
      intent: { modeEpoch: 4, sequence: 9, cause: 'rail' },
    };
    let mounted = true;
    const root = createToolRootRegistration(
      4,
      () => mounted,
      () => current,
    );
    const permit = root.prepare(current.intent);
    expect(permit).toEqual({ modeEpoch: 4, sequence: 9 });
    expect(root.owns(permit)).toBe(true);
    expect(root.owns({ modeEpoch: 4, sequence: 9 })).toBe(false);
    expect(root.prepare({ modeEpoch: 4, sequence: 8, cause: 'rail' })).toBeNull();
    current = { ...current, intent: { modeEpoch: 4, sequence: 10, cause: 'external' } };
    expect(root.owns(permit)).toBe(false);
    expect(root.prepare({ modeEpoch: 4, sequence: 9, cause: 'rail' })).toBeNull();
    const next = root.prepare(current.intent);
    expect(root.owns(next)).toBe(true);
    current = { ...current, modeEpoch: 5 };
    expect(root.current()).toBe(false);
    expect(root.owns(next)).toBe(false);
    expect(root.prepare(current.intent)).toBeNull();
    mounted = false;
    root.dispose();
  });

  it('keeps the permitted own-header exit across selected null and cancels it before later navigation', () => {
    let current: { modeEpoch: number; active: boolean; intent: ToolDisclosureIntent | null } = {
      modeEpoch: 0,
      active: true,
      intent: { modeEpoch: 0, sequence: 1, cause: 'rail' },
    };
    const root = createToolRootRegistration(
      0,
      () => true,
      () => current,
    );
    const permit = root.prepare(current.intent);
    const exit = root.motion.begin();
    let cancelled = 0;
    exit.own(() => {
      expect(exit.current()).toBe(false);
      cancelled += 1;
    });
    current = { ...current, active: false, intent: { modeEpoch: 0, sequence: 2, cause: 'header' } };
    expect(root.current()).toBe(true);
    expect(root.owns(permit)).toBe(false);
    expect(exit.current()).toBe(true);
    expect(cancelled).toBe(0);
    root.invalidate();
    expect(cancelled).toBe(1);
    current = { ...current, active: true, intent: { modeEpoch: 0, sequence: 3, cause: 'rail' } };
    expect(root.owns(permit)).toBe(false);
    expect(root.owns(root.prepare(current.intent))).toBe(true);
    root.dispose();
    root.dispose();
    expect(root.current()).toBe(false);
    expect(cancelled).toBe(1);
  });

  it('retains the existing body if pre-hide cancellation throws before the selection is committed', () => {
    const current = { modeEpoch: 0, active: true, intent: null };
    const root = createToolRootRegistration(
      0,
      () => true,
      () => current,
    );
    const permit = root.prepare(null);
    root.motion.begin().own(() => {
      throw new Error('owned cleanup');
    });
    expect(() => root.invalidate()).toThrow('owned cleanup');
    expect(root.owns(permit)).toBe(true);
    root.dispose();
  });

  it('does not remount the selected body for an unrelated Simple feature publication or a no-op counted ask', () => {
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.request('chat', 'rail');
    const root = createToolRootRegistration(
      0,
      () => true,
      () => {
        const now = controller.getSnapshot();
        return {
          modeEpoch: now.modeEpoch,
          active: now.state.selected[now.state.mode] === 'chat',
          intent: now.intent,
        };
      },
    );
    const intent = controller.getSnapshot().intent;
    const permit = root.prepare(intent);
    controller.setChosen(['timers']);
    expect(controller.getSnapshot().intent).toBe(intent);
    expect(root.owns(permit)).toBe(true);
    const before = controller.getSnapshot();
    expect(controller.createAskSource('chat', 0).take(1)).toBe('applied');
    expect(controller.getSnapshot()).toBe(before);
    expect(root.owns(permit)).toBe(true);
    root.dispose();
    detach();
  });
});

describe('the three-write chosen-feature publication boundary', () => {
  it('recovers the selected Simple tool before chosen subscribers can remove its real root', () => {
    const previous = useSimpleFeatures.getState();
    useSimpleFeatures.setState({ chosen: ['chat'] });
    const controller = createToolDockStore(
      reduceToolDock(initialToolDockState('simple', ['chat']), { type: 'select', id: 'chat' }),
    );
    const order: string[] = [];
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => {
        expect(useSimpleFeatures.getState().chosen).toEqual(['chat']);
        order.push('recover old Chat');
      },
    });
    const stopBefore = beforeChosenChange((chosen) => controller.setChosen(chosen));
    const stopChosen = useSimpleFeatures.subscribe(() => {
      expect(controller.getSnapshot().state.selected.simple).toBe('audio');
      order.push('publish chosen');
    });
    try {
      commitChosen(['timers']);
      expect(order).toEqual(['recover old Chat', 'publish chosen']);
      expect(useSimpleFeatures.getState().chosen).toEqual(['timers']);
      stopBefore();
      commitChosen([]);
      expect(order).toEqual(['recover old Chat', 'publish chosen', 'publish chosen']);
    } finally {
      stopBefore();
      stopChosen();
      detach();
      useSimpleFeatures.setState(previous);
    }
  });

  it('leaves chosen unchanged when synchronous recovery fails, then permits the same change after disposal', () => {
    const previous = useSimpleFeatures.getState();
    useSimpleFeatures.setState({ chosen: ['chat'] });
    const stop = beforeChosenChange(() => {
      throw new Error('pre-publication focus');
    });
    try {
      expect(() => commitChosen(['timers'])).toThrow('pre-publication focus');
      expect(useSimpleFeatures.getState().chosen).toEqual(['chat']);
      stop();
      commitChosen(['timers']);
      expect(useSimpleFeatures.getState().chosen).toEqual(['timers']);
    } finally {
      stop();
      useSimpleFeatures.setState(previous);
    }
  });
});

describe('mode unmount preparation and owned focus handoff', () => {
  it('revokes old asks before recovery and keeps the old mode until the authoritative new dock mounts', () => {
    const controller = createToolDockStore(initialToolDockState('pro', ['chat']));
    const events: string[] = [];
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: ({ willUnmount }) => {
        if (!willUnmount) return;
        expect(controller.getSnapshot().modeEpoch).toBe(1);
        expect(controller.getSnapshot().state.mode).toBe('pro');
        controller.stageModeFocus('simple', 'chat');
        controller.focus('audio');
        events.push('prepare old DOM');
      },
    });
    controller.request('chat', 'rail');
    const source = controller.createAskSource('chat', 0);
    const stop = controller.subscribe(() => events.push('publish disclosure'));
    controller.prepareMode('simple');
    expect(events).toEqual(['prepare old DOM']);
    expect(source.take(1)).toBe('ignored');
    expect(controller.getSnapshot().state.mode).toBe('pro');
    const handoff = controller.getModeFocus();
    expect(handoff).toEqual({ mode: 'simple', id: 'chat' });
    detach();
    const nextDetach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.setMode('simple');
    expect(controller.getSnapshot().state.mode).toBe('simple');
    expect(controller.getSnapshot().state.selected.simple).toBe('audio');
    expect(controller.getModeFocus()).toBe(handoff);
    if (!handoff) throw new Error('An owned focus handoff is required');
    controller.finishModeFocus(handoff);
    expect(controller.getModeFocus()).toBeNull();
    stop();
    nextDetach();
  });

  it('retires requests even if best-effort old-DOM preparation throws after Main changed the mode', () => {
    const controller = createToolDockStore();
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: ({ willUnmount }) => {
        if (willUnmount) throw new Error('old DOM recovery');
      },
    });
    const source = controller.createAskSource('chat', 0);
    expect(() => controller.prepareMode('simple')).toThrow('old DOM recovery');
    expect(source.take(1)).toBe('ignored');
    expect(controller.getSnapshot().modeEpoch).toBe(1);
    detach();
    const nextDetach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: () => undefined,
    });
    controller.setMode('simple');
    expect(controller.getSnapshot().state.mode).toBe('simple');
    nextDetach();
  });

  it('does not let an old focus completion consume a newer mode handoff', () => {
    const controller = createToolDockStore();
    controller.stageModeFocus('simple', 'audio');
    const old = controller.getModeFocus();
    controller.stageModeFocus('pro', 'timers');
    const current = controller.getModeFocus();
    if (!old || !current) throw new Error('Both distinct handoff identities are required');
    controller.finishModeFocus(old);
    expect(controller.getModeFocus()).toBe(current);
    controller.finishModeFocus(current);
    expect(controller.getModeFocus()).toBeNull();
  });
});

describe('coalesced authoritative mode changes', () => {
  it('renews the original dock when Main changes away and back before React unmounts it', () => {
    const controller = createToolDockStore(initialToolDockState('pro', ['chat']));
    const detach = controller.attach({
      hasModal: () => false,
      afterModalFocusReturn: () => () => undefined,
      beforeChange: ({ willUnmount }) => {
        if (willUnmount) controller.stageModeFocus('simple', 'chat');
      },
    });
    controller.request('chat', 'rail');
    const old = controller.createAskSource('chat', 0);
    controller.prepareMode('simple');
    const retired = controller.getSnapshot().modeEpoch;
    controller.prepareMode('pro');
    expect(controller.getSnapshot().modeEpoch).toBeGreaterThan(retired);
    expect(controller.getSnapshot().state.mode).toBe('pro');
    expect(controller.getSnapshot().state.selected.pro).toBe('chat');
    expect(controller.getModeFocus()).toEqual({ mode: 'pro', id: 'chat' });
    expect(old.take(1)).toBe('ignored');
    expect(controller.request('timers', 'rail')).toBe('applied');
    expect(controller.getSnapshot().state.selected.pro).toBe('timers');
    detach();
  });
});

describe('mode focus eligibility at actual delivery', () => {
  it('falls back to Audio once when a staged Chat loses eligibility behind the real modal boundary', () => {
    const controller = createToolDockStore(initialToolDockState('simple', ['chat']));
    let modal = true;
    const completion: { current: (() => void) | null } = { current: null };
    const focused: string[] = [];
    controller.attach({
      hasModal: () => modal,
      afterModalFocusReturn: (listener) => {
        completion.current = listener;
        return () => {
          completion.current = null;
        };
      },
      afterModalSettled: () => {
        const target = controller.resolveModeFocus();
        if (!target) return;
        focused.push(target.id);
        controller.finishModeFocus(target.handoff);
      },
      beforeChange: () => undefined,
    });
    controller.stageModeFocus('simple', 'chat');
    expect(controller.resolveModeFocus()?.id).toBe('chat');
    expect(controller.request('audio', 'external')).toBe('queued');
    controller.setChosen([]);
    expect(controller.resolveModeFocus()?.id).toBe('audio');
    expect(focused).toEqual([]);
    modal = false;
    completion.current?.();
    expect(focused).toEqual(['audio']);
    expect(controller.getModeFocus()).toBeNull();
    completion.current?.();
    expect(focused).toEqual(['audio']);
  });
});
