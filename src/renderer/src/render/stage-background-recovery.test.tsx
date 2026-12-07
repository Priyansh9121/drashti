import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { StageBackgroundMedia } from '../../../shared/stage-layouts';
import { mediaUrl } from '../../../shared/media';
import type { StateCreator } from 'zustand/vanilla';

type View = ReactElement<Record<string, unknown>>;
interface Slot {
  value?: unknown;
  deps?: readonly unknown[];
  cleanup?: unknown;
}
let current: Hooks;

/** As the existing editor hook controls: render, commit refs, then clean/run passive effects. */
class Hooks {
  cursor = 0;
  slots: Slot[] = [];
  effects: (() => void)[] = [];
  dirty = false;
  slot(): Slot {
    const slot = (this.slots[this.cursor] ??= {});
    this.cursor++;
    return slot;
  }
  render(draw: () => ReactNode): ReactNode {
    this.cursor = 0;
    this.dirty = false;
    return draw();
  }
  flush(): void {
    for (const run of this.effects.splice(0)) run();
  }
  stop(): void {
    for (const slot of this.slots) {
      if (typeof slot.cleanup === 'function') (slot.cleanup as () => void)();
      slot.cleanup = undefined;
    }
    this.effects.length = 0;
  }
}

vi.mock('react', async (original) => {
  const actual = await original<object>();
  const hooks = {
    useState: (initial: unknown) => {
      const hooks = current;
      const slot = hooks.slot();
      if (!('value' in slot))
        slot.value = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      return [
        slot.value,
        (update: unknown) => {
          const value =
            typeof update === 'function' ? (update as (was: unknown) => unknown)(slot.value) : update;
          if (!Object.is(value, slot.value)) {
            slot.value = value;
            hooks.dirty = true;
          }
        },
      ];
    },
    useRef: (initial: unknown) => {
      const slot = current.slot();
      if (!('value' in slot)) slot.value = { current: initial };
      return slot.value;
    },
    useEffect: (run: () => unknown, deps?: readonly unknown[]) => {
      const hooks = current;
      const slot = hooks.slot();
      if (deps && deps.length === slot.deps?.length && deps.every((dep, i) => Object.is(dep, slot.deps?.[i])))
        return;
      slot.deps = deps;
      hooks.effects.push(() => {
        if (typeof slot.cleanup === 'function') (slot.cleanup as () => void)();
        slot.cleanup = run();
      });
    },
    useCallback: (callback: unknown) => callback,
    useDebugValue: () => undefined,
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  };
  return { ...actual, ...hooks, default: { ...actual, ...hooks } };
});
vi.mock('./media-urls', () => ({ useMediaUrl: () => mediaUrl }));
vi.mock('./previews', () => ({ usePreviewsOnly: () => false, PreviewPicture: 'preview-picture' }));
// Zustand's external React binding bypasses this hook host. Keep its real store and read snapshots at draw().
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla');
  return {
    create: <State,>(initialize: StateCreator<State>) => {
      const api = createStore(initialize);
      return Object.assign(<Result,>(select: (state: State) => Result) => select(api.getState()), api);
    },
  };
});
const playback = vi.hoisted(() => {
  const starts: {
    video: HTMLVideoElement;
    options: { mediaId: string; attempt?: number; onFrame?: () => void; onError?: () => void };
    dispose: ReturnType<typeof vi.fn>;
  }[] = [];
  return {
    starts,
    start: vi.fn((video: HTMLVideoElement, options: (typeof starts)[number]['options']) => {
      const dispose = vi.fn();
      starts.push({ video, options, dispose });
      return dispose;
    }),
  };
});
vi.mock('./playback', () => ({ startPlayback: playback.start }));

let Background: (props: { background: StageBackgroundMedia }) => ReactNode;
let watchReady: () => void;
let watchGpu: () => void;
let gpuEvents: Set<() => void>;
let ready: Set<(mediaId: string) => void>;
let outer: Hooks;
let inner: Hooks | null;
let innerKey: string | null;
let tree: View | null;
let background: StageBackgroundMedia;
let committedRef: { current: unknown } | undefined;

function draw(): void {
  for (let pass = 0; pass < 5; pass++) {
    current = outer;
    const node = outer.render(() => Background({ background }));
    if (!isValidElement<Record<string, unknown>>(node)) throw new Error('No stage background component.');
    if (inner === null || node.key !== innerKey) {
      if (committedRef) committedRef.current = null;
      committedRef = undefined;
      inner?.stop();
      inner = new Hooks();
      innerKey = node.key;
    }
    const hooks = inner;
    current = hooks;
    const rendered = hooks.render(() =>
      (node.type as (props: Record<string, unknown>) => ReactNode)(node.props),
    );
    tree = isValidElement<Record<string, unknown>>(rendered) ? rendered : null;
    const ref = tree?.props['ref'] as { current: unknown } | undefined;
    if (committedRef && committedRef !== ref) committedRef.current = null;
    if (ref?.current === null) ref.current = { videoWidth: 320, videoHeight: 180 };
    committedRef = ref;
    outer.flush();
    hooks.flush();
    if (!outer.dirty && !hooks.dirty) return;
  }
  throw new Error('Stage background did not settle.');
}

function repair(mediaId: string): void {
  for (const listener of [...ready]) listener(mediaId);
  draw();
}

beforeEach(async () => {
  vi.resetModules();
  playback.starts.length = 0;
  playback.start.mockClear();
  ready = new Set();
  gpuEvents = new Set();
  const bridge = {
    output: {
      onGpuRestarted: (listener: () => void) => {
        gpuEvents.add(listener);
        return () => {
          gpuEvents.delete(listener);
        };
      },
      onMediaReady: (listener: (mediaId: string) => void) => {
        ready.add(listener);
        return () => {
          ready.delete(listener);
        };
      },
    },
  };
  vi.stubGlobal('window', { drashti: bridge });
  vi.stubGlobal('drashti', bridge);
  ({ StageBackground: Background } = await import('./StageBackground'));
  ({ watchMediaReady: watchReady, watchGpuRestarts: watchGpu } = await import('./media-attempts'));
  outer = new Hooks();
  inner = null;
  innerKey = null;
  tree = null;
  committedRef = undefined;
  background = { mediaId: 'placeholder-stage-video', kind: 'video', fit: 'fit' };
});

afterEach(() => {
  inner?.stop();
  outer.stop();
  vi.unstubAllGlobals();
});

describe('the real stage background retries only on an explicit matching ready event', () => {
  it('recovers a failed Main-stage video after its same id is repaired, disposing the old playback once', () => {
    draw();
    const first = playback.starts[0];
    if (!first) throw new Error('Stage playback did not start.');
    first.options.onError?.();
    draw();
    expect(tree).toBeNull();
    expect(first.dispose).toHaveBeenCalledOnce();
    repair(background.mediaId);
    expect(tree?.type).toBe('video');
    expect(playback.starts).toHaveLength(2);
    expect(playback.starts[1]?.options.attempt).toBeGreaterThan(first.options.attempt ?? 0);
    expect(first.dispose).toHaveBeenCalledOnce();
  });

  it('recovers a failed image after a matching verified repair without changing its fit', () => {
    background = { mediaId: 'placeholder-stage-picture', kind: 'image', fit: 'fill' };
    draw();
    const error = tree?.props['onError'] as () => void;
    error();
    draw();
    expect(tree).toBeNull();
    repair(background.mediaId);
    expect(tree?.type).toBe('img');
    expect(tree?.props['src']).not.toBe(mediaUrl(background.mediaId, 0));
    expect(tree?.props['style']).toMatchObject({ objectFit: 'cover' });
  });

  it('keeps a healthy player through readiness, fit and ordinary snapshot changes', () => {
    // Outputs already watch verified arrivals. A matching event must not restart a player that is still healthy.
    watchReady();
    draw();
    const first = playback.starts[0];
    if (!first) throw new Error('Stage playback did not start.');
    first.options.onFrame?.();
    draw();
    repair(background.mediaId);
    background = { ...background, fit: 'fill' };
    draw();
    background = { ...background };
    draw();
    expect(playback.starts).toHaveLength(1);
    expect(first.dispose).not.toHaveBeenCalled();
    expect(tree?.props['style']).toMatchObject({ objectFit: 'cover' });
  });

  it('keeps the safe colour fallback through unrelated readiness and snapshot changes', () => {
    draw();
    const first = playback.starts[0];
    if (!first) throw new Error('Stage playback did not start.');
    first.options.onError?.();
    draw();
    repair('placeholder-unrelated');
    background = { ...background };
    draw();
    expect(tree).toBeNull();
    expect(playback.starts).toHaveLength(1);
    expect(first.dispose).toHaveBeenCalledOnce();
  });

  it('coalesces repeated readiness after recovery and removes its subscription and playback when replaced', () => {
    draw();
    expect(ready.size).toBe(1);
    const failed = playback.starts[0];
    if (!failed) throw new Error('Stage playback did not start.');
    failed.options.onError?.();
    draw();
    repair(background.mediaId);
    repair(background.mediaId);
    expect(playback.starts).toHaveLength(2);
    const recovered = playback.starts[1];
    background = { ...background, mediaId: 'placeholder-replacement' };
    draw();
    expect(ready.size).toBe(1);
    expect(recovered?.dispose).toHaveBeenCalledOnce();
    repair('placeholder-stage-video');
    expect(playback.starts).toHaveLength(3);
    inner?.stop();
    outer.stop();
    expect(ready.size).toBe(0);
    expect(playback.starts[2]?.dispose).toHaveBeenCalledOnce();
  });

  it('starts with a verified node arrival nonce when the background mounts after the copy landed', () => {
    watchReady();
    repair(background.mediaId);
    expect(playback.starts[0]?.options.attempt).toBeGreaterThan(0);
    repair(background.mediaId);
    expect(playback.starts).toHaveLength(1);
  });

  it('keeps a fresh explicit GPU retry after a repaired-media retry', () => {
    watchGpu();
    draw();
    const first = playback.starts[0];
    if (!first) throw new Error('Stage playback did not start.');
    first.options.onError?.();
    draw();
    repair(background.mediaId);
    const recovered = playback.starts[1];
    for (const listener of gpuEvents) listener();
    draw();
    expect(playback.starts).toHaveLength(3);
    expect(recovered?.dispose).toHaveBeenCalledOnce();
    expect(playback.starts[2]?.options.attempt).toBeGreaterThan(recovered?.options.attempt ?? 0);
    expect(first.dispose).toHaveBeenCalledOnce();
  });
});
