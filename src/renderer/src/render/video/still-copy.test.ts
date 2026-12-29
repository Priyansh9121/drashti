import { afterEach, describe, expect, it } from 'vitest';
import type {
  ScreenGroupConfig,
  ScreenRole,
  ScreensSnapshot,
  ScreenState,
} from '../../../../shared/screens/screens';
import { cueGaveUp, cueShown, cueStarted } from './start/cue-started';
import {
  cueStillPending,
  holdsStill,
  isLargePicture,
  LARGE_PICTURE_PIXELS,
  screenShowingHere,
  setScreenShowingHere,
} from './still-copy';

/*
 * s60-video4k2: one full decode of a large picture, not two. The operator window's copies of a background of 3840 × 2160
 * pixels or more stand still while one of this computer's screens shows it; nothing else changes.
 */

describe('a large picture (3840 × 2160 pixels or more)', () => {
  it('is 4K UHD, DCI 4K, upright 4K and 8K', () => {
    expect(LARGE_PICTURE_PIXELS).toBe(3840 * 2160);
    expect(isLargePicture(3840, 2160)).toBe(true);
    expect(isLargePicture(4096, 2160)).toBe(true);
    expect(isLargePicture(2160, 3840)).toBe(true);
    expect(isLargePicture(7680, 4320)).toBe(true);
  });
  it('is not 1440p, 1080p, a wide 4K of fewer pixels, or a size not known yet', () => {
    expect(isLargePicture(2560, 1440)).toBe(false);
    expect(isLargePicture(1920, 1080)).toBe(false);
    expect(isLargePicture(3840, 1600)).toBe(false);
    expect(isLargePicture(3839, 2160)).toBe(false);
    expect(isLargePicture(0, 0)).toBe(false);
    expect(isLargePicture(3840, 0)).toBe(false);
  });
});

/** A setup with one screen per entry: its node (null: this computer) and its state now. */
function setup(screens: { nodeId: string | null; state: ScreenState }[]): ScreensSnapshot {
  const group: ScreenGroupConfig = {
    id: 'g1',
    name: 'Hall',
    role: 'audience',
    screens: screens.map((s, i) => ({
      id: `s${String(i)}`,
      groupId: 'g1',
      name: `Screen ${String(i)}`,
      displayKey: null,
      canvasWidth: 1920,
      canvasHeight: 1080,
      scaling: 'fit',
      enabled: true,
      feed: null,
      nodeId: s.nodeId,
    })),
  };
  return {
    displays: [],
    groups: [group],
    status: screens.map((s, i) => ({ screenId: `s${String(i)}`, state: s.state, displayId: null })),
    nodes: [],
    uses: [],
  };
}

describe("one of this computer's screens showing", () => {
  it('only a screen of this computer whose window is open on its display', () => {
    expect(screenShowingHere(null)).toBe(false);
    expect(screenShowingHere(undefined)).toBe(false);
    expect(screenShowingHere(setup([]))).toBe(false);
    expect(screenShowingHere(setup([{ nodeId: null, state: 'showing' }]))).toBe(true);
    expect(screenShowingHere(setup([{ nodeId: 'node-1', state: 'showing' }])), "a paired computer's").toBe(
      false,
    );
    for (const state of [
      'missing-display',
      'unassigned',
      'disabled',
      'switched-off',
      'node-offline',
      'stopped',
    ] as const)
      expect(screenShowingHere(setup([{ nodeId: null, state }])), state).toBe(false);
    expect(
      screenShowingHere(
        setup([
          { nodeId: 'node-1', state: 'showing' },
          { nodeId: null, state: 'switched-off' },
          { nodeId: null, state: 'showing' },
        ]),
      ),
    ).toBe(true);
  });

  /** A setup of groups of these roles, each with its screens: their node (null: this computer) and state now. */
  function roles(
    groups: { role: ScreenRole; screens: { nodeId: string | null; state: ScreenState }[] }[],
  ): ScreensSnapshot {
    const snapshot: ScreensSnapshot = { ...setup([]), groups: [], status: [] };
    groups.forEach((g, gi) => {
      const own = setup(g.screens);
      const [group] = own.groups;
      if (!group) throw new Error('setup() makes one group');
      const groupId = `g${String(gi)}`;
      snapshot.groups.push({
        ...group,
        id: groupId,
        role: g.role,
        screens: group.screens.map((s) => ({ ...s, id: `${groupId}-${s.id}`, groupId })),
      });
      snapshot.status.push(...own.status.map((st) => ({ ...st, screenId: `${groupId}-${st.screenId}` })));
    });
    return snapshot;
  }
  const here = { nodeId: null, state: 'showing' } as const;
  it('not a stage screen or a key and fill pair (hardening N1): they draw no background', () => {
    expect(screenShowingHere(roles([{ role: 'stage', screens: [here] }])), 'a stage monitor alone').toBe(
      false,
    );
    expect(screenShowingHere(roles([{ role: 'keyfill', screens: [here, here] }])), 'key and fill alone').toBe(
      false,
    );
    expect(
      screenShowingHere(
        roles([
          { role: 'stage', screens: [here] },
          { role: 'keyfill', screens: [here, here] },
          { role: 'audience', screens: [{ nodeId: 'node-1', state: 'showing' }] },
        ]),
      ),
      "stage and key and fill here, the hall on a paired computer's",
    ).toBe(false);
    expect(screenShowingHere(roles([{ role: 'audience', screens: [here] }])), 'a hall screen').toBe(true);
    expect(
      screenShowingHere(
        roles([
          { role: 'stage', screens: [here] },
          { role: 'audience', screens: [here] },
        ]),
      ),
      'a stage monitor and a hall screen',
    ).toBe(true);
    expect(screenShowingHere(roles([{ role: 'other', screens: [here] }])), 'another screen').toBe(true);
  });
});

describe('an operator preview held still', () => {
  afterEach(() => {
    setScreenShowingHere(false);
  });
  /** A preview's copy of a 4K picture that is the show's own background, with a screen here up. */
  const held = { preview: true, cued: false, onScreens: true, width: 3840, height: 2160, showingHere: true };
  it("only a preview's copy of a large picture the screens show, not a cued one, while a screen here is up", () => {
    expect(holdsStill(held)).toBe(true);
    expect(holdsStill({ ...held, preview: false }), 'a screen, the stage, the stream').toBe(false);
    expect(holdsStill({ ...held, cued: true }), 'a cued video').toBe(false);
    expect(holdsStill({ ...held, onScreens: false }), "a practice show's, which only LIVE draws").toBe(false);
    expect(holdsStill({ ...held, showingHere: false }), 'no screen here up').toBe(false);
    expect(holdsStill({ ...held, width: 2560, height: 1440 }), '1440p').toBe(false);
    expect(holdsStill({ ...held, width: 0, height: 0 }), 'its size not known yet').toBe(false);
  });
  it('holds a Screens card’s copy on a slow computer whatever its size, once that is known, and no screen’s', () => {
    const card = { ...held, width: 1920, height: 1080, slowCard: true };
    expect(holdsStill(card)).toBe(true);
    expect(holdsStill({ ...card, slowCard: false })).toBe(false);
    expect(holdsStill({ ...card, width: 0, height: 0 })).toBe(false);
    expect(holdsStill({ ...card, preview: false })).toBe(false);
    expect(holdsStill({ ...card, showingHere: false })).toBe(false);
  });
  it("follows what the screens store says, false until it says so (every page but the operator window's)", () => {
    const { showingHere: _, ...asked } = held;
    expect(holdsStill(asked)).toBe(false);
    setScreenShowingHere(true);
    expect(holdsStill(asked)).toBe(true);
    setScreenShowingHere(false);
    expect(holdsStill(asked)).toBe(false);
  });
});

describe('an operator preview held still while its picture leaves (mount S1)', () => {
  /** A held copy whose slot now leaves: the engine's background is the next file, the screens still dissolve this out. */
  const leaving = {
    preview: true,
    cued: false,
    onScreens: false,
    width: 3840,
    height: 2160,
    showingHere: true,
    leaving: true,
  };
  it('stays held for the whole dissolve or crossfade, so it neither jumps nor plays on from a stale frame', () => {
    expect(holdsStill({ ...leaving, held: true }), 'held as it began to leave').toBe(true);
    expect(
      holdsStill({ ...leaving, held: true, showingHere: false }),
      'even as the screens close meanwhile',
    ).toBe(true);
  });
  it('never begins to be held as it leaves, and is let go as before when it is not leaving', () => {
    expect(holdsStill({ ...leaving, held: false }), 'not held when it began to leave (a practice show)').toBe(
      false,
    );
    expect(holdsStill({ ...leaving, leaving: false, held: true }), 'the next file up: let go').toBe(false);
    expect(
      holdsStill({ ...leaving, held: true, preview: false }),
      'never a screen, the stage, the stream',
    ).toBe(false);
  });
});

describe('a 4K put up with Cue then Go: held once its start was shown, not before (B1)', () => {
  /** A preview's copy of a 4K the screens here show; only whether it is still a cued picture differs. */
  const shown = { preview: true, onScreens: true, width: 3840, height: 2160, showingHere: true };
  it('is a cued picture until its first moving frame after Go is shown on this page, then held as one put up directly', () => {
    const cueId = 'b1-cue-shown';
    expect(cueStillPending(cueId), 'cued, before Go').toBe(true);
    expect(holdsStill({ ...shown, cued: cueStillPending(cueId) })).toBe(false);
    cueStarted(cueId);
    expect(cueStillPending(cueId), 'its rate set at Go: still the cued picture').toBe(true);
    expect(holdsStill({ ...shown, cued: cueStillPending(cueId) })).toBe(false);
    cueShown(cueId);
    expect(cueStillPending(cueId), 'its start shown').toBe(false);
    expect(holdsStill({ ...shown, cued: cueStillPending(cueId) })).toBe(true);
    expect(cueStillPending('b1-cue-other'), "another cue's start is not this one's").toBe(true);
  });
  it('one whose start is never shown (its wait gave up) stays a cued picture and plays; no cue is no cued picture', () => {
    const cueId = 'b1-cue-gave-up';
    cueStarted(cueId);
    cueGaveUp(cueId);
    expect(cueStillPending(cueId)).toBe(true);
    expect(holdsStill({ ...shown, cued: cueStillPending(cueId) })).toBe(false);
    expect(cueStillPending(undefined)).toBe(false);
    expect(holdsStill({ ...shown, cued: cueStillPending(undefined) })).toBe(true);
  });
});
