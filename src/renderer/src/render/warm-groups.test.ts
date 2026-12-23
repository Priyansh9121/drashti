import { afterEach, describe, expect, it, vi } from 'vitest';
import { handsOff } from './hands-off';
import {
  drawWarmGroups,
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

  it('takes each group out before it waits for the next one’s turn', async () => {
    const said: string[] = [];
    await drawWarmGroups({
      groups: 3,
      put: ({ n, turned }) => {
        said.push(`${String(n)}${turned ? '' : ' before'}`);
      },
      moment: () => undefined,
      frame: () => Promise.resolve(),
      warming: () => true,
      hasty: () => true,
      between: () => {
        said.push('waits');
        return Promise.resolve();
      },
    });
    expect(said).toEqual(['1 before', 'waits', '1', '2 before', 'waits', '2']);
  });

  it('puts nothing more in when something went live as it waited', async () => {
    let warming = true;
    const put = vi.fn();
    const how = await drawWarmGroups({
      groups: 3,
      put,
      moment: () => undefined,
      frame: () => Promise.resolve(),
      warming: () => warming,
      hasty: () => true,
      between: () => {
        warming = false;
        return Promise.resolve();
      },
    });
    expect(how).toBe('ended');
    expect(put).toHaveBeenCalledTimes(1);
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
      window.dispatchEvent(new Event(used));
    }
    await vi.advanceTimersByTimeAsync(900);
    expect(turn).not.toHaveBeenCalled();
    expect(idle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(turn).toHaveBeenCalledTimes(1);
    // Nobody since: the next lot's turn is at once.
    await handsOff();
    expect(idle).toHaveBeenCalledTimes(2);
  });
});
