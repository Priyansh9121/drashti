import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  DisplayInfo,
  ScreenGroupConfig,
  ScreensSnapshot,
  ScreenStatus,
} from '../../../shared/screens/screens';

/*
 * Set Up Screens… and Keep these screens? (Session 50): what each display shows, whether what Done or Finish set
 * was kept as the question goes, and the wizard at its displays again, the choices as made, when it went back.
 */

const display = (id: number): DisplayInfo => ({
  id,
  label: `Placeholder display ${String(id)}`,
  bounds: { x: 0, y: 0, width: 1024, height: 768 },
  workArea: { x: 0, y: 0, width: 1024, height: 768 },
  scaleFactor: 1,
  pixelWidth: 1024,
  pixelHeight: 768,
  refreshHz: 60,
  rotation: 0,
  internal: false,
  primary: id === 1,
  key: {
    id,
    label: `Placeholder display ${String(id)}`,
    pixelWidth: 1024,
    pixelHeight: 768,
    x: 0,
    y: 0,
    internal: false,
  },
});

const group = (id: string, role: ScreenGroupConfig['role'], screens: string[]): ScreenGroupConfig => ({
  id,
  name: id,
  role,
  screens: screens.map((s) => ({
    id: s,
    groupId: id,
    name: s,
    displayKey: null,
    canvasWidth: 1920,
    canvasHeight: 1080,
    scaling: 'fit',
    enabled: true,
    feed: null,
    nodeId: null,
  })),
});

const showing = (screenId: string, displayId: number): ScreenStatus => ({
  screenId,
  state: 'showing',
  displayId,
});

/** Display 1 the controls', 2 the hall's, 3 the stage's. */
const after: ScreensSnapshot = {
  displays: [display(1), display(2), display(3)],
  groups: [group('hall', 'audience', ['s2']), group('stage', 'stage', ['s3']), group('stream', 'stream', [])],
  status: [showing('s2', 2), showing('s3', 3)],
  nodes: [],
  uses: [],
};
/** As it was before: nothing shown anywhere. */
const before: ScreensSnapshot = { ...after, groups: [group('stream', 'stream', [])], status: [] };

/** The main process, as far as the wizard asks it after going back: where the controls are now. */
function controlsNowOn(displayId: number): void {
  (globalThis as { window?: unknown }).window = {
    drashti: {
      setup: {
        state: () => Promise.resolve({ operatorDisplayId: displayId, controlsDisplayId: displayId }),
      },
    },
  };
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

/** Fresh stores (each connects once per page). */
async function fresh() {
  vi.resetModules();
  return {
    setup: await import('./setup-store'),
    screens: await import('../screens/screens-store'),
    keep: await import('../operator/top-bar/keep-screens-store'),
  };
}

describe('Set Up Screens… and Keep these screens?', () => {
  it('reads what each display shows from the screens as they are', async () => {
    const { setup } = await fresh();
    expect(setup.usesOf(after)).toEqual({ 1: 'none', 2: 'audience', 3: 'stage' });
    expect(setup.usesOf(before)).toEqual({ 1: 'none', 2: 'none', 3: 'none' });
    // A key and fill pair, or a screen turned off.
    const keyfill = { ...after, groups: [group('hall', 'keyfill', ['s2'])], status: [showing('s2', 2)] };
    expect(setup.usesOf(keyfill)).toEqual({ 1: 'none', 2: 'audience', 3: 'none' });
    const off = { ...after, status: [{ screenId: 's2', state: 'disabled' as const, displayId: null }] };
    expect(setup.usesOf(off)).toEqual({ 1: 'none', 2: 'none', 3: 'none' });
  });

  it('counts a switched-off screen’s display as in use, as the wizard does as it opens (Session 51, S2-1)', async () => {
    const { setup } = await fresh();
    const switchedOff = (screenId: string, displayId: number): ScreenStatus => ({
      screenId,
      state: 'switched-off',
      displayId,
    });
    const off = { ...after, status: [switchedOff('s2', 2), switchedOff('s3', 3)] };
    expect(setup.usesOf(off)).toEqual({ 1: 'none', 2: 'audience', 3: 'stage' });
    // What Done set is kept, though Audience and Stage are off as the question goes.
    expect(setup.screensKept({ 1: 'none', 2: 'audience', 3: 'stage' }, setup.usesOf(off), null)).toBe(true);
  });

  it('counts a stopped screen’s display as in use, so Done never removes it (Session 51)', async () => {
    const { setup } = await fresh();
    const stopped = {
      ...after,
      status: [{ screenId: 's2', state: 'stopped' as const, displayId: 2 }, showing('s3', 3)],
    };
    expect(setup.usesOf(stopped)).toEqual({ 1: 'none', 2: 'audience', 3: 'stage' });
  });

  it('kept: as this window answered, or else whether every display shows what was chosen', async () => {
    const { setup } = await fresh();
    const applied = { 1: 'none', 2: 'audience', 3: 'stage' } as const;
    expect(setup.screensKept(applied, setup.usesOf(after), null)).toBe(true);
    expect(setup.screensKept(applied, setup.usesOf(before), null)).toBe(false);
    // Answered here: Keep, even with an output turned off since (Uncover); Go back, whatever the screens show.
    expect(setup.screensKept(applied, setup.usesOf(before), 'kept')).toBe(true);
    expect(setup.screensKept(applied, setup.usesOf(after), 'went-back')).toBe(false);
  });

  it('gone back: the wizard is at its displays again, with the choices as made, and says why', async () => {
    const { setup, screens, keep } = await fresh();
    setup.watchKeepScreens();
    const chosen = {
      1: { use: 'audience' as const, languages: null },
      2: { use: 'audience' as const, languages: null },
      3: { use: 'stage' as const, languages: ['gu' as const] },
    };
    setup.useSetup.setState({
      open: true,
      step: setup.STEPS.indexOf('Finish'),
      operatorDisplayId: 1,
      controlsDisplayId: 1,
      outputs: chosen,
      applied: { 1: 'audience', 2: 'audience', 3: 'stage' },
      finished: { showing: 3 },
    });
    // The controls moved off the output put on their display (to display 3, free then), and stay there.
    controlsNowOn(3);
    keep.useKeepScreens.setState({ pending: { deadline: 1, coversControls: true } });
    // Nothing pressed: the main process put the screens back, then said the question went.
    screens.useScreens.setState({ snapshot: before });
    keep.useKeepScreens.setState({ pending: null });
    expect(setup.useSetup.getState()).toMatchObject({
      step: setup.STEPS.indexOf('Screens'),
      finished: null,
      wentBack: true,
      applied: null,
      outputs: chosen,
    });
    // Marked where the controls are now.
    await vi.waitFor(() => {
      expect(setup.useSetup.getState()).toMatchObject({ operatorDisplayId: 3, controlsDisplayId: 3 });
    });
    // Choosing again puts the note away.
    setup.chooseOutput(1, { use: 'none' });
    expect(setup.useSetup.getState().wentBack).toBe(false);
  });

  // Done's answer can reach the window before the main process's word that the question is waiting (two
  // messages): the wizard then asks it, and still goes back to its displays when the change goes back.
  it('Done answered before the question is heard here: asked, watched, and gone back to the displays', async () => {
    const { setup, screens, keep } = await fresh();
    (globalThis as { window?: unknown }).window = {
      drashti: {
        setup: {
          finish: () => Promise.resolve({ ok: true, snapshot: after, showing: 2 }),
          state: () => Promise.resolve({ operatorDisplayId: 1, controlsDisplayId: 1 }),
        },
        screens: { pending: () => Promise.resolve({ deadline: 5, coversControls: false }) },
      },
    };
    setup.useSetup.setState({
      open: true,
      step: setup.STEPS.indexOf('Screens'),
      displays: [display(1), display(2), display(3)],
      outputs: {
        1: { use: 'none', languages: null },
        2: { use: 'audience', languages: null },
        3: { use: 'stage', languages: null },
      },
    });
    await setup.finishScreens();
    expect(setup.useSetup.getState().applied).toEqual({ 1: 'none', 2: 'audience', 3: 'stage' });
    // The question is heard now, and goes back.
    keep.useKeepScreens.setState({ pending: { deadline: 5, coversControls: false } });
    screens.useScreens.setState({ snapshot: before });
    keep.useKeepScreens.setState({ pending: null, answered: 'went-back' });
    expect(setup.useSetup.getState()).toMatchObject({
      step: setup.STEPS.indexOf('Screens'),
      finished: null,
      wentBack: true,
    });
  });

  it('kept: Done stays done; with no question waiting, nothing is watched', async () => {
    const { setup, screens, keep } = await fresh();
    setup.watchKeepScreens();
    setup.useSetup.setState({
      open: true,
      step: setup.STEPS.indexOf('Screens'),
      applied: { 1: 'none', 2: 'audience', 3: 'stage' },
      finished: { showing: 2 },
    });
    keep.useKeepScreens.setState({ pending: { deadline: 1, coversControls: false } });
    screens.useScreens.setState({ snapshot: after });
    keep.useKeepScreens.setState({ pending: null, answered: 'kept' });
    expect(setup.useSetup.getState()).toMatchObject({
      finished: { showing: 2 },
      wentBack: false,
      applied: null,
    });
    // Another question that ends, the wizard not waiting on it: nothing changes.
    keep.useKeepScreens.setState({ pending: { deadline: 2, coversControls: false }, answered: null });
    screens.useScreens.setState({ snapshot: before });
    keep.useKeepScreens.setState({ pending: null });
    expect(setup.useSetup.getState()).toMatchObject({ finished: { showing: 2 }, wentBack: false });
  });
});

// Session 54 (E5): roles and PINs are gone, and the wizard's PINs step with them.
describe('the setup wizard’s steps (Session 54, E5)', () => {
  it('has no PINs step, nor a theme’s (Session 55: Themes went): the stream, then Finish', async () => {
    const { setup } = await fresh();
    expect(setup.STEPS).toEqual(['Welcome', 'Screens', 'Sound', 'Stream', 'Finish']);
  });

  it('opens from the setup as it is, asking nothing of roles, with no PINs to set at Finish', async () => {
    (globalThis as { window?: unknown }).window = {
      drashti: {
        setup: {
          state: () =>
            Promise.resolve({
              firstRun: false,
              welcome: false,
              operatorDisplayId: null,
              controlsDisplayId: 1,
            }),
        },
        screens: { get: () => Promise.resolve(after) },
        audio: {
          getOutput: () => Promise.resolve({ chosen: null, devices: [], state: 'default', checked: true }),
        },
      },
    };
    const { setup } = await fresh();
    await setup.openSetup(1);
    const opened = setup.useSetup.getState();
    expect(opened).toMatchObject({ open: true, busy: false, step: 1, problem: null });
    expect(Object.keys(opened)).not.toContain('pins');
    expect(Object.keys(opened)).not.toContain('rolesOn');
  });
});

// Session 55: a display plugged in sets itself; the wizard opens on each display's job as it is, choosing nothing
// for a free one (Show on's "the first free display starts as the hall's" is gone with Show on).
describe('Set Up Screens… opens on the screens as they are (Session 55)', () => {
  it('a free display starts as Not used, as it is; one used keeps its job', async () => {
    (globalThis as { window?: unknown }).window = {
      drashti: {
        setup: {
          state: () =>
            Promise.resolve({
              firstRun: false,
              welcome: false,
              operatorDisplayId: null,
              controlsDisplayId: 1,
            }),
        },
        screens: {
          get: () =>
            Promise.resolve({
              ...after,
              groups: [group('stage', 'stage', ['s3'])],
              status: [showing('s3', 3)],
            }),
        },
        audio: {
          getOutput: () => Promise.resolve({ chosen: null, devices: [], state: 'default', checked: true }),
        },
      },
    };
    const { setup } = await fresh();
    await setup.openSetup(1);
    const uses = Object.fromEntries(
      Object.entries(setup.useSetup.getState().outputs).map(([id, o]) => [id, o.use]),
    );
    expect(uses).toEqual({ 1: 'none', 2: 'none', 3: 'stage' });
  });
});

// A display plugged in sets itself (Session 55), the wizard open or not: it was not in the wizard's list, or was there
// as Not used, and Done took the screen away again.
describe('Set Up Screens… follows the screens while it is open (alpha.31)', () => {
  /** Displays 1 and 2 as it opens, 2 the hall's; then 3 is plugged in, and is the stage's at once. */
  const opened: ScreensSnapshot = {
    ...after,
    displays: [display(1), display(2)],
    status: [showing('s2', 2)],
  };
  const none = { use: 'none', languages: null };
  const hall = { use: 'audience', languages: null };
  const stage = { use: 'stage', languages: null };

  /** The wizard, open on those two; every plan Done or Finish sent; and what `finish` answers. */
  async function atDisplays(finish: object = { ok: true, snapshot: after, showing: 2 }) {
    const plans: unknown[] = [];
    let sounds = (): void => undefined;
    const sound = new Promise((done) => {
      sounds = () => done({ chosen: null, devices: [], state: 'default', checked: true });
    });
    (globalThis as { window?: unknown }).window = {
      drashti: {
        setup: {
          state: () => Promise.resolve({ operatorDisplayId: null, controlsDisplayId: 1 }),
          finish: (plan: { outputs: unknown }) => {
            plans.push(plan.outputs);
            return Promise.resolve(finish);
          },
        },
        screens: { get: () => Promise.resolve(opened), pending: () => Promise.resolve(null) },
        audio: { getOutput: () => sound },
      },
    };
    const { setup, screens, keep } = await fresh();
    const opening = setup.openSetup(1);
    const plugged = (snapshot: ScreensSnapshot) => screens.useScreens.setState({ snapshot });
    const shown = () => {
      const { displays, outputs } = setup.useSetup.getState();
      return displays.map((d) => [d.id, outputs[d.id]]);
    };
    return { setup, keep, plugged, shown, plans, opening, sounds };
  }

  it('a display plugged in is there with the job it was given, and Done, with nothing changed, leaves every one', async () => {
    const { setup, plugged, shown, plans, opening, sounds } = await atDisplays();
    sounds();
    await opening;
    expect(shown()).toEqual([
      [1, none],
      [2, hall],
    ]);
    plugged(after);
    expect(shown()).toEqual([
      [1, none],
      [2, hall],
      [3, stage],
    ]);
    // Pulled out again.
    plugged(opened);
    expect(shown()).toHaveLength(2);
    plugged(after);
    await setup.finishScreens();
    expect(plans).toEqual([[]]);
  });

  it('a job given to a display already there is said; one chosen here by hand stays, and alone is sent', async () => {
    const { setup, plugged, shown, plans, opening, sounds } = await atDisplays();
    sounds();
    await opening;
    setup.chooseOutput(2, { use: 'stage' });
    plugged({ ...after, status: [showing('s2', 2), showing('s3', 1)] });
    expect(shown()).toEqual([
      [1, stage],
      [2, stage],
      [3, none],
    ]);
    await setup.finishScreens();
    expect(plans).toEqual([[{ displayId: 2, use: 'stage', languages: null }]]);
  });

  it('plugged in while the sound outputs are still being read, or while Done was refused', async () => {
    const { setup, plugged, shown, opening, sounds } = await atDisplays({
      ok: false,
      message: 'Placeholder',
    });
    await vi.waitFor(() => expect(setup.useSetup.getState().busy).toBe(true));
    for (let i = 0; i < 10; i++) await Promise.resolve();
    plugged(after);
    sounds();
    await opening;
    expect(shown()).toHaveLength(3);
    const refused = setup.finishScreens();
    plugged(opened);
    await refused;
    expect(shown()).toHaveLength(2);
  });

  it('what Done set stands while Keep these screens? waits; gone back, the list is as the screens are', async () => {
    const { setup, keep, plugged, shown, opening, sounds } = await atDisplays();
    sounds();
    await opening;
    setup.watchKeepScreens();
    setup.chooseOutput(1, { use: 'audience' });
    setup.useSetup.setState({ applied: { 1: 'audience' }, finished: { showing: 2 } });
    keep.useKeepScreens.setState({ pending: { deadline: 1, coversControls: true } });
    plugged(after);
    expect(shown()).toHaveLength(2);
    keep.useKeepScreens.setState({ pending: null, answered: 'went-back' });
    expect(shown()).toEqual([
      [1, hall],
      [2, hall],
      [3, stage],
    ]);
  });
});
