import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { StageBackgroundMedia } from '../../../../shared/stage/stage-layouts';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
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
    useCallback: (callback: unknown, deps: readonly unknown[]) => {
      const slot = current.slot();
      if (slot.deps?.length !== deps.length || deps.some((dep, i) => !Object.is(dep, slot.deps?.[i]))) {
        slot.deps = deps;
        slot.value = callback;
      }
      return slot.value;
    },
    useDebugValue: () => undefined,
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  };
  return { ...actual, ...hooks, default: { ...actual, ...hooks } };
});
vi.mock('../wallpaper/media-urls', () => ({ useMediaUrl: () => mediaUrl }));
vi.mock('../slide/previews', () => ({ usePreviewsOnly: () => false, PreviewPicture: 'preview-picture' }));
const stills = vi.hoisted(() => ({
  state: { version: 0, failed: false },
  request: vi.fn(),
  retries: vi.fn(),
}));
vi.mock('../video/stills', () => {
  const retry = (mediaId: string) => {
    if (!stills.state.failed) return;
    stills.retries(mediaId);
    stills.state = { version: 0, failed: false };
  };
  return {
    useStill: () => stills.state,
    requestStill: stills.request,
    retryFailedStill: retry,
    retryStillAfterRepair: retry,
  };
});
// Zustand's external React binding bypasses this hook host. Keep its real store and read snapshots at draw().
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla');
  return {
    create: <State>(initialize: StateCreator<State>) => {
      const api = createStore(initialize);
      return Object.assign(<Result>(select: (state: State) => Result) => select(api.getState()), api);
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
vi.mock('../video/playback', () => ({ startPlayback: playback.start }));

let Background: (props: { background: StageBackgroundMedia; still?: boolean }) => ReactNode;
let watchReady: () => void;
let watchGpu: () => void;
let arrivalAttempt: (mediaId: string) => number;
let gpuEvents: Set<() => void>;
let ready: Set<(mediaId: string, kind?: 'repair') => void>;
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
  stills.state = { version: 0, failed: false };
  stills.request.mockClear();
  stills.retries.mockClear();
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
      onMediaReady: (listener: (mediaId: string, kind?: 'repair') => void) => {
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
  ({
    watchMediaReady: watchReady,
    watchGpuRestarts: watchGpu,
    useMediaAttempt: arrivalAttempt,
  } = await import('../video/media-attempts'));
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

  it('retains matching readiness during a pending player and consumes it once only if the old attempt then fails', () => {
    draw();
    const pending = playback.starts[0];
    if (!pending) throw new Error('Stage playback did not start.');
    repair(background.mediaId);
    expect(playback.starts).toHaveLength(1);
    pending.options.onError?.();
    draw();
    expect(tree?.type).toBe('video');
    expect(playback.starts).toHaveLength(2);
    expect(pending.dispose).toHaveBeenCalledOnce();
    const retry = playback.starts[1];
    expect(retry?.options.attempt).toBeGreaterThan(pending.options.attempt ?? 0);
    retry?.options.onError?.();
    draw();
    expect(tree).toBeNull();
    expect(playback.starts).toHaveLength(2);
  });

  it('retains matching readiness until an old pending image error, without changing a healthy address on the event', () => {
    background = { mediaId: 'placeholder-stage-picture', kind: 'image', fit: 'fill' };
    draw();
    const pending = tree;
    const oldError = tree?.props['onError'] as () => void;
    repair(background.mediaId);
    expect(tree?.props['src']).toBe(pending?.props['src']);
    oldError();
    draw();
    expect(tree?.type).toBe('img');
    expect(tree?.props['src']).not.toBe(pending?.props['src']);
    const nextError = tree?.props['onError'] as () => void;
    nextError();
    draw();
    expect(tree).toBeNull();
  });

  it('retains readiness while an existing stage thumbnail draw is pending, then retries only its later failure', () => {
    const file = new Hooks();
    const thumbnail = new Hooks();
    const render = () => {
      current = outer;
      const parent = outer.render(() => Background({ background, still: true })) as View;
      current = file;
      const child = file.render(() =>
        (parent.type as (props: Record<string, unknown>) => ReactNode)(parent.props),
      ) as View;
      current = thumbnail;
      const body = thumbnail.render(() =>
        (child.type as (props: Record<string, unknown>) => ReactNode)(child.props),
      );
      outer.flush();
      file.flush();
      thumbnail.flush();
      return body as View | null;
    };
    try {
      const image = render();
      (image?.props['onError'] as () => void)();
      expect(stills.request).toHaveBeenCalledExactlyOnceWith(background.mediaId);
      for (const listener of [...ready]) listener(background.mediaId);
      render();
      expect(stills.retries).not.toHaveBeenCalled();
      stills.state = { version: 0, failed: true };
      render();
      expect(stills.retries).toHaveBeenCalledExactlyOnceWith(background.mediaId);
      stills.state = { version: 0, failed: true };
      render();
      expect(stills.retries).toHaveBeenCalledTimes(1);
      expect(playback.starts).toHaveLength(0);
    } finally {
      file.stop();
      thumbnail.stop();
    }
  });

  it('ignores retired player errors and frames after matching readiness started its replacement', () => {
    draw();
    const retired = playback.starts[0];
    if (!retired) throw new Error('Stage playback did not start.');
    retired.options.onError?.();
    draw();
    repair(background.mediaId);
    expect(playback.starts).toHaveLength(2);
    expect(tree?.props['data-ready']).toBe('false');
    retired.options.onError?.();
    retired.options.onFrame?.();
    draw();
    expect(tree?.type).toBe('video');
    expect(tree?.props['data-ready']).toBe('false');
    expect(playback.starts).toHaveLength(2);
    expect(retired.dispose).toHaveBeenCalledOnce();
  });

  it('ignores an old image error after a verified retry replaced that attempt', () => {
    background = { mediaId: 'placeholder-stage-picture', kind: 'image', fit: 'fill' };
    draw();
    const retiredError = tree?.props['onError'] as () => void;
    retiredError();
    draw();
    repair(background.mediaId);
    const repairedSrc = tree?.props['src'];
    retiredError();
    draw();
    expect(tree?.type).toBe('img');
    expect(tree?.props['src']).toBe(repairedSrc);
  });

  it('rejects an old frame immediately after a retry was issued, before its replacement commit', () => {
    draw();
    const old = playback.starts[0];
    if (!old) throw new Error('Stage playback did not start.');
    repair(background.mediaId);
    old.options.onError?.();
    old.options.onFrame?.();
    draw();
    expect(tree?.type).toBe('video');
    expect(tree?.props['data-ready']).toBe('false');
    expect(playback.starts).toHaveLength(2);
    expect(old.dispose).toHaveBeenCalledOnce();
  });

  it('keeps legacy healthy audience arrival keys unchanged for Main repair, while default Node arrival stays compatible', () => {
    watchReady();
    draw();
    const healthy = playback.starts[0];
    if (!healthy) throw new Error('Stage playback did not start.');
    healthy.options.onFrame?.();
    draw();
    for (const listener of [...ready]) listener(background.mediaId, 'repair');
    draw();
    expect(arrivalAttempt(background.mediaId)).toBe(0);
    expect(playback.starts).toHaveLength(1);
    expect(healthy.dispose).not.toHaveBeenCalled();
    repair(background.mediaId);
    expect(arrivalAttempt(background.mediaId)).toBe(1);
    expect(playback.starts).toHaveLength(1);
  });

  it('delivers Main repair to a failed Stage without changing the legacy audience retry key', () => {
    watchReady();
    draw();
    const failed = playback.starts[0];
    if (!failed) throw new Error('Stage playback did not start.');
    failed.options.onError?.();
    draw();
    for (const listener of [...ready]) listener(background.mediaId, 'repair');
    draw();
    expect(tree?.type).toBe('video');
    expect(playback.starts).toHaveLength(2);
    expect(playback.starts[1]?.options.attempt).toBeGreaterThan(failed.options.attempt ?? 0);
    expect(arrivalAttempt(background.mediaId)).toBe(0);
    expect(failed.dispose).toHaveBeenCalledOnce();
  });
});
