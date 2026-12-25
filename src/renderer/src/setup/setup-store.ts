import { create } from 'zustand';
import type { AudioDevice } from '../../../shared/video-and-sound/audio';
import type { Lang } from '../../../shared/slides/model';
import type { DisplayInfo, ScreenGroupConfig, ScreensSnapshot } from '../../../shared/screens/screens';
import type { OutputUse, SetupPlan } from '../../../shared/help/setup';
import type { DeviceChoice, StreamLayout } from '../../../shared/stream/stream';
import { useKeepScreens } from '../operator/top-bar/keep-screens-store';
import { useScreens } from '../screens/screens-store';

/*
 * The setup wizard (PLAN.md 3): what each output shows and in which
 * languages, the sound output and the stream, chosen step by step (Session
 * 55: the default theme's step went with Themes).
 * Nothing is applied until Finish; closing it, or skipping a step, keeps
 * things as they are.
 */

export const STEPS = ['Welcome', 'Screens', 'Sound', 'Stream', 'Finish'] as const;

export interface StreamChoice {
  layout: StreamLayout;
  camera: DeviceChoice | null;
  sound: DeviceChoice | null;
  languages: Lang[] | null;
}

export interface OutputChoice {
  use: OutputUse;
  languages: Lang[] | null;
}

interface SetupView {
  open: boolean;
  step: number;
  displays: DisplayInfo[];
  /** The display the Drashti controls are on (outputs there cover them). */
  operatorDisplayId: number | null;
  /** The display the controls are on, windowed outputs or not (Session 50: marked wherever a display is offered). */
  controlsDisplayId: number | null;
  outputs: Record<number, OutputChoice>;
  /** `outputs` as the screens were read: the same choice still in it was not made here, and follows the screens. */
  asRead: Record<number, OutputChoice>;
  /** The step was skipped: the screens stay as they are. */
  outputsSkipped: boolean;
  devices: AudioDevice[];
  /** The sound output chosen (null: the system default), or 'skip'. */
  sound: AudioDevice | null | 'skip';
  /**
   * The stream's settings, as YouTube's card in Screens has them (Session 26): its layout, the camera and
   * sound input of the profile in use and a kirtan's languages; or 'skip' to keep them.
   */
  stream: StreamChoice | 'skip';
  busy: boolean;
  problem: string | null;
  /** Finish asked first: an output would cover the controls. */
  askCover: boolean;
  /** Finished: how many screens show now (Session 55: no test slide). */
  finished: { showing: number } | null;
  /** What Done or Finish set on each display, while Keep these screens? waits (Session 50). */
  applied: Record<number, OutputUse> | null;
  /** Keep these screens? went back: the displays again, the choices as made, to change and press Done again. */
  wentBack: boolean;
}

const closed: SetupView = {
  open: false,
  step: 0,
  displays: [],
  operatorDisplayId: null,
  controlsDisplayId: null,
  outputs: {},
  asRead: {},
  outputsSkipped: false,
  devices: [],
  sound: 'skip',
  stream: 'skip',
  busy: false,
  problem: null,
  askCover: false,
  finished: null,
  applied: null,
  wentBack: false,
};

export const useSetup = create<SetupView>(() => closed);

/** Whether the display's job was chosen here, by hand. */
const byHand = (s: SetupView, displayId: number): boolean => s.outputs[displayId] !== s.asRead[displayId];

/**
 * The displays, each as it is used now: by a screen showing on it, in a group with its role, and its languages. One
 * chosen here by hand stays as chosen.
 */
function asScreensAre(s: SetupView, snapshot: ScreensSnapshot): Partial<SetupView> {
  const asRead: Record<number, OutputChoice> = {};
  const outputs: Record<number, OutputChoice> = {};
  for (const { id } of snapshot.displays) {
    const group = groupOn(snapshot, id);
    const read: OutputChoice = group
      ? {
          use: group.role === 'stage' ? 'stage' : 'audience',
          languages: group.languages ? [...group.languages] : null,
        }
      : { use: 'none', languages: null };
    asRead[id] = read;
    outputs[id] = (byHand(s, id) ? s.outputs[id] : undefined) ?? read;
  }
  return { displays: snapshot.displays, asRead, outputs };
}

/** The display the controls are on, as it is now. */
async function readControls(): Promise<void> {
  const { operatorDisplayId, controlsDisplayId } = await window.drashti.setup.state();
  useSetup.setState({ operatorDisplayId, controlsDisplayId });
}

/**
 * The wizard's list as the screens are now, while it is open: a display plugged in, which sets itself, was not in it, or
 * was there as Not used, and Done took its screen away again (alpha.31). Not while Done's answer is on its way, nor while
 * Keep these screens? waits: they are looked at again after it.
 */
function followScreens(): void {
  const s = useSetup.getState();
  const { snapshot } = useScreens.getState();
  if (!snapshot || !s.open || s.busy || s.applied) return;
  useSetup.setState(asScreensAre(s, snapshot));
}
let following = false;

/**
 * Open the wizard, starting from the setup as it is: at its Welcome, or (from the first start's own
 * welcome, which has just said hello) at a later step.
 */
export async function openSetup(from = 0): Promise<void> {
  useSetup.setState({ ...closed, open: true, busy: true, step: from });
  const [sound] = await Promise.all([
    window.drashti.audio.getOutput(),
    readControls(),
    // At once: a change of the screens told while the sound outputs are still being read is newer.
    window.drashti.screens.get().then((snapshot) => useScreens.setState({ snapshot })),
  ]);
  useSetup.setState({ busy: false, devices: sound.devices, sound: sound.chosen });
  followScreens();
  if (following) return;
  following = true;
  useScreens.subscribe((now, before) => {
    if (now.snapshot === before.snapshot || !useSetup.getState().open) return;
    followScreens();
    void readControls();
  });
}

/** Close it: nothing changes (and it does not open by itself again). */
export function closeSetup(): void {
  useSetup.setState(closed);
  void window.drashti.setup.setSeen();
}

export function goTo(step: number): void {
  useSetup.setState({ step: Math.max(0, Math.min(STEPS.length - 1, step)), problem: null });
}

/** Skip this step: what it sets stays as it is. */
export function skipStep(): void {
  const { step } = useSetup.getState();
  if (STEPS[step] === 'Screens') useSetup.setState({ outputsSkipped: true });
  if (STEPS[step] === 'Sound') useSetup.setState({ sound: 'skip' });
  if (STEPS[step] === 'Stream') useSetup.setState({ stream: 'skip' });
  goTo(step + 1);
}

export function chooseOutput(displayId: number, choice: Partial<OutputChoice>): void {
  useSetup.setState((s) => ({
    outputsSkipped: false,
    wentBack: false,
    outputs: {
      ...s.outputs,
      [displayId]: { ...(s.outputs[displayId] ?? { use: 'none', languages: null }), ...choice },
    },
  }));
}

/** The plan as Finish says it, every display in it. */
export function planOf(s: SetupView): SetupPlan {
  return {
    outputs: s.outputsSkipped
      ? null
      : s.displays.map((d) => {
          const o = s.outputs[d.id] ?? { use: 'none' as const, languages: null };
          return { displayId: d.id, use: o.use, languages: o.use === 'none' ? null : o.languages };
        }),
    sound: s.sound,
  };
}

/** Done on the displays (Session 44): the screens as chosen, and nothing else (sound and stream as they are). */
export async function finishScreens(coverOperator = false): Promise<void> {
  useSetup.setState({ sound: 'skip', stream: 'skip' });
  await finishSetup(coverOperator);
}

/** Apply everything chosen; with consent, outputs may cover the controls. */
export async function finishSetup(coverOperator = false): Promise<void> {
  const s = useSetup.getState();
  useSetup.setState({ busy: true, problem: null, askCover: false, wentBack: false });
  const { outputs, sound } = planOf(s);
  // The displays whose job was chosen here: every other stays as it is, whatever has changed it meanwhile.
  const plan: SetupPlan = { outputs: outputs?.filter((o) => byHand(s, o.displayId)) ?? null, sound };
  const result = await window.drashti.setup.finish(plan, { coverOperator });
  if (!result.ok) {
    useSetup.setState({
      busy: false,
      askCover: result.confirm === 'covers-operator',
      problem: result.confirm ? null : result.message,
    });
    followScreens();
    return;
  }
  useScreens.setState({ snapshot: result.snapshot });
  // Keep these screens? (Session 50): the main process asked it before answering. Its word that the question is
  // waiting can reach this window after the answer (two messages), so when it has not yet, it is asked. Watched
  // until it goes.
  const asking =
    plan.outputs !== null &&
    (useKeepScreens.getState().pending !== null || (await window.drashti.screens.pending()) !== null);
  if (plan.outputs && asking) {
    watchKeepScreens();
    useSetup.setState({ applied: Object.fromEntries(plan.outputs.map((o) => [o.displayId, o.use])) });
  }
  // The stream's settings, where YouTube's card in Screens keeps them: the inputs on the profile in use
  // (its key can be added later, in Stream settings), the layout, and the languages in the live Look.
  if (s.stream !== 'skip') {
    const stream = s.stream;
    const group = result.snapshot.groups.find((g) => g.role === 'stream');
    for (const step of [
      () => window.drashti.stream.setInputs(stream.camera, stream.sound),
      () => window.drashti.stream.setLayout(stream.layout),
      ...(group ? [() => window.drashti.screens.setGroupLanguages(group.id, stream.languages)] : []),
    ]) {
      const done = await step();
      if (!done.ok) useSetup.setState({ problem: done.message });
    }
  }
  // Gone back already (answered at once): the displays again, not Done.
  if (useSetup.getState().wentBack) useSetup.setState({ busy: false });
  else useSetup.setState({ busy: false, finished: { showing: result.showing } });
}

// ---- Keep these screens? (Session 50) ------------------------------------------------------------------------

/**
 * The group a display is used by now: its screen's, showing there, stopped (Session 23: black, but still its
 * window on that display, tried again), or switched off by Audience or Stage (Session 50), which keeps its display
 * (Session 51: Set Up Screens… counts it in use as it opens, so Done and Finish never take the display away and
 * remove its screen, and as Keep these screens? goes, so what Done set is seen kept).
 */
function groupOn(
  snapshot: Pick<ScreensSnapshot, 'groups' | 'status'>,
  displayId: number,
): ScreenGroupConfig | undefined {
  const st = snapshot.status.find(
    (x) =>
      x.displayId === displayId &&
      (x.state === 'showing' || x.state === 'stopped' || x.state === 'switched-off'),
  );
  return st ? snapshot.groups.find((g) => g.screens.some((sc) => sc.id === st.screenId)) : undefined;
}

/** What each display shows now, as the wizard offers it: the audience picture, the stage view, or nothing. */
export function usesOf(
  snapshot: Pick<ScreensSnapshot, 'displays' | 'groups' | 'status'>,
): Record<number, OutputUse> {
  const uses: Record<number, OutputUse> = {};
  for (const d of snapshot.displays) {
    const group = groupOn(snapshot, d.id);
    uses[d.id] = group ? (group.role === 'stage' ? 'stage' : 'audience') : 'none';
  }
  return uses;
}

/**
 * Whether what Done or Finish set was kept, as Keep these screens? goes: as this window answered it, or else
 * (nothing pressed, or answered on the output over the controls) whether every display shows what was chosen.
 */
export function screensKept(
  applied: Readonly<Record<number, OutputUse>>,
  now: Readonly<Record<number, OutputUse>>,
  answered: 'kept' | 'went-back' | null,
): boolean {
  if (answered !== null) return answered === 'kept';
  return Object.entries(applied).every(([id, use]) => (now[Number(id)] ?? 'none') === use);
}

let watching = false;

/**
 * Follow Keep these screens? while the wizard waits on it (once per page): gone back, the wizard is at its
 * displays again with the choices as made, saying why, so a mistake is put right and Done pressed again.
 */
export function watchKeepScreens(): void {
  if (watching) return;
  watching = true;
  useKeepScreens.subscribe((now, before) => {
    if (!before.pending || now.pending) return;
    const s = useSetup.getState();
    if (!s.open || !s.applied) return;
    // The screens as the main process put them back: it says so before the question goes.
    const snapshot = useScreens.getState().snapshot;
    const kept = snapshot
      ? screensKept(s.applied, usesOf(snapshot), now.answered)
      : now.answered !== 'went-back';
    if (kept) {
      useSetup.setState({ applied: null });
      return;
    }
    useSetup.setState({
      applied: null,
      finished: null,
      step: STEPS.indexOf('Screens'),
      wentBack: true,
      problem: null,
    });
    followScreens();
    // The change may have moved the controls (off an output, to a display free then): marked where they are now.
    void readControls();
  });
}
