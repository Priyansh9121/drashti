import { afterEach, describe, expect, it, vi } from 'vitest';
import { handsOff } from './hands-off';
import {
  drawWarmGroups,
  drawWarmLots,
  inWarmGroup,
  WARM_HELD_BYTES,
  warmGroups,
  warmGroupSize,
  type WarmGroup,
  type WarmMoment,
} from './warm-groups';

/** A page's own pixels. */
const PAGES = {
  'a Mac’s own screen': 2940 * 1912,
  '4K': 3840 * 2160,
  'Full HD': 1920 * 1080,
  'a small window': 960 * 540,
};
const scenes = Array.from({ length: 240 }, (_, i) => ({
  i,
  ...(i % 60 === 7 ? { large: true as const } : {}),
}));

describe('how many of a warm-up’s scenes are in at once (alpha.31)', () => {
  it.each(Object.entries(PAGES))(
    '%s: a group and the one before it, still on the screen, fit half of the tile memory',
    (_, pixels) => {
      const size = warmGroupSize(pixels);
      expect(size).toBeGreaterThanOrEqual(1);
      expect(2 * size * pixels * 4).toBeLessThanOrEqual(WARM_HELD_BYTES);
    },
  );

  it('is fewer the larger the page, never none, and all of them on a page as small as the LIVE picture', () => {
    expect(Object.values(PAGES).map(warmGroupSize)).toEqual([3, 2, 9, 36]);
    expect(warmGroupSize(7680 * 4320 * 4)).toBe(1);
    expect(warmGroupSize(320 * 180)).toBeGreaterThan(scenes.length);
    expect(warmGroupSize(0)).toBeGreaterThan(scenes.length);
  });

  it.each(Object.values(PAGES))(
    'has every scene in one group, none larger than fits (%i pixels)',
    (pixels) => {
      const size = warmGroupSize(pixels);
      const groups = warmGroups(scenes, size);
      const all = groups.flat().map((scene) => scene.i);
      expect(all.sort((a, b) => a - b)).toEqual(scenes.map((scene) => scene.i));
      expect(Math.min(...groups.map((g) => g.length))).toBeGreaterThan(0);
      expect(Math.max(...groups.map((g) => g.length))).toBeLessThanOrEqual(size);
      // One that draws several times the page comes by itself; those beside one another in the list are of a kind, and
      // never come together.
      for (const group of groups) {
        if (group.some((scene) => scene.large)) expect(group).toHaveLength(1);
        const has = group.map((scene) => scene.i);
        for (const i of has) expect(has).not.toContain(i + 1);
      }
    },
  );
});

describe('its groups, one after another', () => {
  const GROUPS = [['a', 'b'], ['c', 'd'], ['e']];

  /** What each frame painted: the scenes in, part-way or at which moment, and those as before. */
  async function drawn(options: { hasty?: (n: number) => boolean; endAfter?: number } = {}) {
    let group: WarmGroup = { n: 0, turned: true };
    let at: WarmMoment = 'part-way';
    const frames: string[] = [];
    const how = await drawWarmGroups({
      groups: GROUPS.length,
      put: (next) => {
        group = next;
      },
      moment: (next) => {
        at = next;
      },
      frame: () => {
        const { list, turned } = inWarmGroup(GROUPS, group);
        const before = list.slice(turned).join('');
        frames.push(`${list.slice(0, turned).join('')} ${at}${before ? `, ${before} before` : ''}`);
        return Promise.resolve();
      },
      warming: () => frames.length < (options.endAfter ?? 100),
      hasty: options.hasty ?? (() => false),
    });
    return { how, frames };
  }

  it('paints every group as before, part-way, a moment on and at rest, in three frames each', async () => {
    const { how, frames } = await drawn();
    expect(how).toBe('all');
    // Its first group was drawn as before by the step before this one.
    expect(frames).toEqual([
      ...['ab part-way', 'ab on', 'ab rest, cd before'],
      ...['cd part-way', 'cd on', 'cd rest, e before'],
      ...['e part-way', 'e on', 'e rest'],
    ]);
  });

  it('paints each group part-way once when its cap would come first, and says so', async () => {
    const { how, frames } = await drawn({ hasty: () => true });
    expect(how).toBe('once');
    expect(frames).toEqual(['ab part-way', 'cd part-way', 'e part-way']);
  });

  it('draws them at every moment again once it is no longer late', async () => {
    const { how, frames } = await drawn({ hasty: (n) => n === 1 });
    expect(how).toBe('once');
    expect(frames).toEqual([
      ...['ab part-way', 'cd part-way', 'cd on', 'cd rest, e before'],
      ...['e part-way', 'e on', 'e rest'],
    ]);
  });

  it('puts no more in once it has ended', async () => {
    const { how, frames } = await drawn({ endAfter: 4 });
    expect(how).toBe('ended');
    expect(frames).toEqual(['ab part-way', 'ab on', 'ab rest, cd before', 'cd part-way']);
  });

  it.each([true, false])(
    'leaves the clock alone once a scene coming in has failed and ended it (hurried: %s)',
    async (hurried) => {
      let failed = false;
      const after: string[] = [];
      const how = await Promise.race([
        drawWarmGroups({
          groups: 3,
          put: ({ n, turned }) => {
            if (failed) after.push(`put ${String(n)}`);
            if (n === 1 && !turned) failed = true;
          },
          moment: (next) => {
            if (failed) after.push(next);
          },
          // Ended, no frame of it comes (WarmUp.tsx).
          frame: () => (failed ? new Promise<void>(() => undefined) : Promise.resolve()),
          warming: () => !failed,
          hasty: () => hurried,
        }),
        new Promise((over) => setTimeout(over, 20, 'no answer')),
      ]);
      expect(failed).toBe(true);
      expect(after, 'the clock is the show’s by then').toEqual([]);
      expect(how).toBe('ended');
    },
  );
});

describe('LIVE’s, drawn while a person may be at work in the window (alpha.31)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Draws lots while the clock runs on by a second at each turn; says what was done, in order. */
  const lots = async (groups: number, ends?: (said: string[]) => boolean) => {
    const said: string[] = [];
    const clock = { is: 0, paused: null as number | null };
    const all = await drawWarmLots({
      groups,
      turn: () => {
        said.push(`waits, the clock ${clock.paused === null ? 'running' : 'stopped'}`);
        clock.is += 1000;
        return Promise.resolve();
      },
      now: () => clock.paused ?? clock.is,
      pause: (at) => {
        clock.paused = at;
      },
      put: (lot) => {
        said.push(lot ? `${String(lot.n)} ${lot.turned ? 'turned' : 'before'} at ${String(lot.at)}` : 'out');
      },
      frame: () => {
        said.push(`drawn at ${String(clock.paused)}`);
        return Promise.resolve();
      },
      warming: () => !ends?.(said),
      rest: 10_000,
    });
    return { all, said, clock };
  };

  it('draws each lot in a turn of its own and takes it out, the clock never set to another time', async () => {
    const { all, said, clock } = await lots(2);
    const one = (n: number, at: number) => [
      'waits, the clock running',
      `${String(n)} before at ${String(at)}`,
      `drawn at ${String(at)}`,
      `${String(n)} turned at ${String(at)}`,
      `drawn at ${String(at)}`,
      `drawn at ${String(at + 50)}`,
      `${String(n)} turned at ${String(at - 10_000)}`,
      `drawn at ${String(at + 50)}`,
      'out',
    ];
    expect(said).toEqual([...one(0, 1000), ...one(1, 2000)]);
    expect(all).toBe(true);
    expect(clock.paused).toBeNull();
  });

  it('puts nothing more in when something went live as it waited, nor touches the clock then', async () => {
    const { all, said, clock } = await lots(
      3,
      (s) => s.filter((what) => what.startsWith('waits')).length > 1,
    );
    expect(all).toBe(false);
    expect(said.at(-1)).toBe('waits, the clock running');
    expect(clock.paused).toBeNull();
  });

  it('waits while somebody presses or types, then for an idle moment', async () => {
    vi.useFakeTimers();
    const window = new EventTarget();
    vi.stubGlobal('window', window);
    const idle = vi.fn((run: () => void) => {
      run();
    });
    vi.stubGlobal('requestIdleCallback', idle);
    const turn = vi.fn();
    void handsOff().then(turn);
    for (const used of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'dragover', 'keydown']) {
      await vi.advanceTimersByTimeAsync(900);
      window.dispatchEvent(Object.assign(new Event(used), { buttons: 0 }));
    }
    await vi.advanceTimersByTimeAsync(900);
    expect(turn).not.toHaveBeenCalled();
    expect(idle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(turn).toHaveBeenCalledTimes(1);
    // Nobody since: the next lot's turn is at once.
    await handsOff();
    expect(idle).toHaveBeenCalledTimes(2);
    // A pointer that is never still holds it back for so long only; one that drags something, for as long as it does.
    const move = (buttons: number) =>
      window.dispatchEvent(Object.assign(new Event('pointermove'), { buttons }));
    move(0);
    const past = vi.fn();
    void handsOff().then(past);
    for (let ms = 0; ms < 4900; ms += 100) {
      await vi.advanceTimersByTimeAsync(100);
      move(0);
    }
    expect(past).not.toHaveBeenCalled();
    for (let ms = 0; ms < 1500; ms += 100) {
      await vi.advanceTimersByTimeAsync(100);
      move(0);
    }
    expect(past).toHaveBeenCalledTimes(1);
    move(1);
    const dragged = vi.fn();
    void handsOff().then(dragged);
    for (let ms = 0; ms < 9000; ms += 500) {
      await vi.advanceTimersByTimeAsync(500);
      move(1);
    }
    expect(dragged).not.toHaveBeenCalled();
  });

  it('in the first minute waits as long as it is asked to, and after that as ever', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const window = new EventTarget();
    vi.stubGlobal('window', window);
    vi.stubGlobal('requestIdleCallback', (run: () => void) => {
      run();
    });
    const { handsOff } = await import('./hands-off');
    const turns = vi.fn();
    void handsOff(10_000).then(turns);
    await vi.advanceTimersByTimeAsync(9900);
    expect(turns).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(9900);
    expect(turns).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(turns).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(40_000);
    window.dispatchEvent(new Event('keydown'));
    void handsOff(10_000).then(turns);
    await vi.advanceTimersByTimeAsync(1100);
    expect(turns).toHaveBeenCalledTimes(2);
  });
});
