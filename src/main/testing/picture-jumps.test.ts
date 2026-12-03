import { afterEach, expect, it, vi } from 'vitest';
import { watchPictureJumps, type PictureJumpEnvironment } from './picture-jumps';

afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  type Listener = (event: { target: unknown; type: string }) => void;
  const documentListeners = new Map<string, Listener>();
  const videos: Video[] = [];
  let changed = (): void => undefined;
  class Video {
    dataset: Record<string, string | undefined> = { bgSlot: 'background:generated@1' };
    isConnected = true;
    seeking = false;
    listeners = new Map<string, Listener[]>();
    addEventListener(type: string, listener: Listener): void {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }
    emit(type: string): void {
      const event = { target: this, type };
      if (this.isConnected) documentListeners.get(type)?.(event);
      for (const listener of this.listeners.get(type) ?? []) listener(event);
    }
  }
  const scope: PictureJumpEnvironment = {
    HTMLVideoElement: Video,
    document: {
      body: {},
      querySelectorAll: () => videos.filter((v) => v.isConnected),
      addEventListener: (type, listener) => documentListeners.set(type, listener),
    },
    MutationObserver: class {
      constructor(receive: () => void) {
        changed = receive;
      }
      observe(): void {
        return undefined;
      }
    },
  };
  watchPictureJumps(scope);
  const add = () => {
    const el = new Video();
    videos.push(el);
    return el;
  };
  return { scope, add, changed: () => changed(), at: (t: number) => vi.setSystemTime(t) };
}

it('closes a detached element on its own terminal event instead of carrying a stale seek into later fades', () => {
  const { scope, add, at } = setup();
  const el = add();
  el.seeking = true;
  el.emit('seeking');
  at(1010);
  el.isConnected = false;
  el.emit('emptied');
  expect(scope.s5PictureJumps).toEqual([
    {
      key: 'background:generated@1',
      element: 1,
      from: 1000,
      to: 1010,
      connectedAtStart: true,
      connectedAtEnd: false,
      closedBy: 'emptied',
    },
  ]);
});

it('closes removal without a terminal event at observation time and preserves every earlier freeze', () => {
  const { scope, add, at, changed } = setup();
  const el = add();
  el.emit('seeking');
  at(1100);
  el.isConnected = false;
  changed();
  expect(scope.s5PictureJumps?.[0]).toMatchObject({ from: 1000, to: 1100, closedBy: 'removed' });
  // A fade from 1050 to 1150 still has all 50 ms of observed overlap; removal never erases it.
  const jump = scope.s5PictureJumps?.[0];
  expect(Math.min(jump?.to ?? Infinity, 1150) - Math.max(jump?.from ?? 0, 1050)).toBe(50);
});

it('retains a connected seek across a seeked event that immediately seeks again', () => {
  const { scope, add, at } = setup();
  const el = add();
  el.seeking = true;
  el.emit('seeking');
  at(1020);
  el.emit('seeked');
  el.emit('seeking');
  expect(scope.s5PictureJumps).toHaveLength(1);
  expect(scope.s5PictureJumps?.[0]?.to).toBeNull();
  at(1090);
  el.seeking = false;
  el.emit('seeked');
  expect(scope.s5PictureJumps?.[0]).toMatchObject({ from: 1000, to: 1090, closedBy: 'seeked' });
});

it('distinguishes attempts sharing a slot key and never closes a new attempt with an old event', () => {
  const { scope, add, at, changed } = setup();
  const old = add();
  old.emit('seeking');
  old.isConnected = false;
  at(1010);
  changed();
  const current = add();
  at(1020);
  current.emit('seeking');
  at(1030);
  old.emit('seeked');
  expect(scope.s5PictureJumps?.map((j) => ({ element: j.element, from: j.from, to: j.to }))).toEqual([
    { element: 1, from: 1000, to: 1010 },
    { element: 2, from: 1020, to: null },
  ]);
});

it('keeps a connected unresolved seek open across child-list mutations', () => {
  const { scope, add, at, changed } = setup();
  add().emit('seeking');
  at(5000);
  changed();
  expect(scope.s5PictureJumps?.[0]?.to).toBeNull();
});
