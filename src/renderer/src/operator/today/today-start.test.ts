import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import type { TodayFacts } from '../../../../shared/calendar/today';

/*
 * Today as the window opens (alpha.28 UI pass, P8; a28-review-ui's REVIEW-ui.md #3). Today is decided once, while the
 * window is still opening (ui/movement/motion.ts: no data-opened yet), so it is simply there as the window settles, or not at
 * all. The window's first data (App.tsx's hold) is only the library and the playlists; Today also needs its own read
 * and the show's first state, so the window waits for those too. On a slow start (CI's 2-CPU Windows, its slow Mac)
 * either could land after the window had opened: Today then never showed, or arrived over a settled window. The real
 * ui/movement/motion.ts opens the window here; the page, its read and the two stores are stand-ins. Placeholder names.
 */

vi.mock('../../engine/show-changed', () => ({ sinceShowChanged: () => 5000 }));
vi.mock('../../engine/engine-store', async () => {
  const { create } = await import('zustand');
  return { useEngine: create(() => ({ state: null })) };
});
vi.mock('../../playlists/panel/playlist-store', async () => {
  const { create } = await import('zustand');
  return { usePlaylists: create(() => ({ tree: [], openId: null })), clickPlaylist: vi.fn() };
});

const node = (id: string): PlaylistNode => ({
  id,
  name: `Placeholder ${id}`,
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: 3,
  placeholders: 0,
  imported: false,
  template: false,
});

const CONTINUE: TodayFacts = {
  continueAt: { playlistId: 'p1', itemId: null, slideIndex: null, at: '2026-12-12T09:30:00' },
  recent: [],
};

/** The show's first state, with nothing on the screens. */
const NOTHING_LIVE = { live: { presentationId: null, playlist: null }, layers: { slide: null } };

let dataset: Record<string, string> = {};
let answer: { resolve: (facts: TodayFacts) => void; reject: (error: Error) => void };

const opened = () => 'opened' in dataset;

/** Microtasks: Today's read coming back, and what follows it. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

/** The operator window as it starts: App.tsx's hold, then Pro Mode's middle starting Today. */
async function start() {
  vi.resetModules();
  const motion = await import('../../ui/movement/motion');
  const firstData = motion.holdOpening();
  const { useEngine } = await import('../../engine/engine-store');
  const { usePlaylists } = await import('../../playlists/panel/playlist-store');
  const today = await import('./today-store');
  useEngine.setState({ state: null });
  usePlaylists.setState({ tree: [], openId: null });
  /** Whether the window had opened each time Today came up. */
  const cameUp: boolean[] = [];
  today.useToday.subscribe((s, was) => {
    if (s.shown && !was.shown) cameUp.push(opened());
  });
  let decided = false;
  void today.startToday().then(() => {
    decided = true;
  });
  return {
    decided: () => decided,
    firstData,
    cameUp,
    shown: () => today.useToday.getState().shown,
    playlists: (ids: string[]) => {
      usePlaylists.setState({ tree: ids.map(node) });
    },
    showState: () => {
      useEngine.setState({ state: NOTHING_LIVE } as never);
    },
  };
}

/** A new page (not yet opened) whose read of Today waits for `answer`. */
function newPage(): void {
  dataset = {};
  const page = Object.assign(new EventTarget(), {
    readyState: 'complete',
    documentElement: { dataset, hasAttribute: (name: string) => name === 'data-opened' && opened() },
  });
  vi.stubGlobal('document', page);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      drashti: {
        playlists: {
          today: () =>
            new Promise<TodayFacts>((resolve, reject) => {
              answer = { resolve, reject };
            }),
        },
      },
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  newPage();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Today as the window opens: decided while it opens, never after (REVIEW-ui #3)', () => {
  it('waits for its read: the window opens only once Today is there', async () => {
    const w = await start();
    w.playlists(['p1']);
    w.showState();
    w.firstData();
    vi.advanceTimersByTime(2000);
    expect(opened(), 'the window opened with Today’s read still out').toBe(false);
    expect(w.decided(), 'the first drawing waits for it (App.tsx)').toBe(false);
    answer.resolve(CONTINUE);
    await flush();
    vi.advanceTimersByTime(2000);
    expect(w.shown()).toBe(true);
    expect(w.decided()).toBe(true);
    expect(opened()).toBe(true);
    expect(w.cameUp, 'Today came up after the window had opened').toEqual([false]);
  });

  it('waits for the show’s first state too', async () => {
    const w = await start();
    w.playlists(['p1']);
    answer.resolve(CONTINUE);
    await flush();
    w.firstData();
    vi.advanceTimersByTime(2000);
    expect(opened(), 'the window opened before the show’s first state').toBe(false);
    w.showState();
    vi.advanceTimersByTime(2000);
    expect(w.shown()).toBe(true);
    expect(opened()).toBe(true);
    expect(w.cameUp).toEqual([false]);
  });

  it('never arrives after the window has opened (the operator’s first key opens it at once)', async () => {
    const w = await start();
    w.playlists(['p1']);
    w.showState();
    w.firstData();
    window.dispatchEvent(new Event('keydown'));
    expect(opened()).toBe(true);
    answer.resolve(CONTINUE);
    await flush();
    vi.advanceTimersByTime(2000);
    expect(w.shown(), 'Today arrived over a settled window').toBe(false);
    expect(w.cameUp).toEqual([]);
  });

  it('never keeps the window from opening: nothing to continue, a read that fails, or its playlist gone', async () => {
    for (const [what, answerIt] of [
      [
        'nothing to continue',
        () => {
          answer.resolve({ continueAt: null, recent: [] });
        },
      ],
      [
        'a read that fails',
        () => {
          answer.reject(new Error('Placeholder read failed'));
        },
      ],
      [
        'its playlist gone',
        () => {
          answer.resolve(CONTINUE);
        },
      ],
    ] as const) {
      newPage();
      const w = await start();
      if (what !== 'its playlist gone') w.playlists(['p1']);
      w.showState();
      answerIt();
      await flush();
      expect(w.decided(), what).toBe(true);
      w.firstData();
      vi.advanceTimersByTime(2000);
      expect(opened(), what).toBe(true);
      expect(w.shown(), what).toBe(false);
    }
  });
});
