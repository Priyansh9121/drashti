import { create } from 'zustand';
import type { CommandResult, EngineCommand } from '../../../shared/engine/commands';
import type { PipPlace } from '../../../shared/engine/state';
import type { MediaSummary } from '../../../shared/playlists/playlists';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import type { PipLayoutsView } from './pip-layouts-seam';
import { CLASSIC_ONLY, layoutsBridge, layoutsView } from './pip-layouts-seam';

/*
 * What Picture in Picture's own window (alpha.28 P8) reads, and its one way of sending. Its bridge is its own
 * (preload/page-groups.ts `pip`, shared/bridge/ipc-policy.ts): the cameras' list and Media's (read only, to choose from), the
 * place the next box goes (read only), the mode (read only), and the box's four commands through tools.command, which
 * the main process checks are the box's (shared/controls/tool-windows.ts). Nothing here reaches the operator window's stores: those reach much more
 * of the bridge than this window is given (tests/rules/releasing/page-groups.test.ts walks what each page's code reaches).
 */

export interface PipWindowView {
  /** Simple Mode now: what sets things up (the layout editor) is Pro Mode's, and its words name Simple Mode's places. */
  simple: boolean;
  /** The cameras named on this computer (null: still looking), and the one the main window chose. */
  inputs: VideoInput[] | null;
  chosenInput: string | null;
  /** Media's list (null: still looking). */
  media: MediaSummary[] | null;
  /** How often the keyboard has brought this window forward since it opened. */
  askedAgain: number;
  /** Where the next box goes, as the main process remembers it (null until read). */
  remembered: PipPlace | null;
  /** The PiP layouts to choose from (P10, through pip-layouts-seam.ts): the classic box alone without them. */
  layouts: PipLayoutsView;
}

export const usePipWindow = create<PipWindowView>(() => ({
  simple: false,
  inputs: null,
  chosenInput: null,
  media: null,
  askedAgain: 0,
  remembered: null,
  layouts: CLASSIC_ONLY,
}));

async function readMedia(): Promise<void> {
  try {
    usePipWindow.setState({ media: await window.drashti.library.listMedia() });
  } catch {
    // Kept as it was: read again when the library changes or the window comes forward.
  }
}

async function readPlace(): Promise<void> {
  try {
    usePipWindow.setState({ remembered: await window.drashti.pip.place() });
  } catch {
    // The window's own default stands (shared/pip/pip.ts DEFAULT_PIP_PLACE).
  }
}

let started = false;

/**
 * Read the lists and the remembered place, and follow them: the cameras as the main process says they changed, Media
 * as the library does and whenever the window comes forward (an import in the main window), the place each time the
 * box comes off (a box moved while up is remembered by the main process). Once per window.
 */
export function connectPipWindow(boxUp: (listener: (up: boolean) => void) => void): void {
  if (started) return;
  started = true;
  // The window stays open through a change of mode (with Picture in Picture chosen for Simple Mode), so it follows it.
  void window.drashti.app.getMode().then(
    (mode) => {
      usePipWindow.setState({ simple: mode === 'simple' });
    },
    () => undefined,
  );
  window.drashti.app.onModeChanged((mode) => {
    usePipWindow.setState({ simple: mode === 'simple' });
  });
  window.drashti.tools.onByKeyboard(() => {
    usePipWindow.setState((s) => ({ askedAgain: s.askedAgain + 1 }));
  });
  void window.drashti.videoInputs.list().then(
    (view) => {
      usePipWindow.setState({ inputs: view.inputs, chosenInput: view.chosenId ?? null });
    },
    () => {
      usePipWindow.setState({ inputs: [] });
    },
  );
  window.drashti.videoInputs.onChanged((view) => {
    usePipWindow.setState({ inputs: view.inputs, chosenInput: view.chosenId ?? null });
  });
  void readMedia();
  window.drashti.library.onChanged(() => void readMedia());
  window.addEventListener('focus', () => void readMedia());
  void readPlace();
  boxUp((up) => {
    if (!up) void readPlace();
  });
  // P10's layouts, when this page has them (pip-layouts-seam.ts): read, and followed as they change.
  const layouts = layoutsBridge(window.drashti.pip);
  if (layouts) {
    void layouts.layouts().then(
      (state) => {
        usePipWindow.setState({ layouts: layoutsView(state) });
      },
      () => undefined,
    );
    layouts.onLayoutsChanged((state) => {
      usePipWindow.setState({ layouts: layoutsView(state) });
    });
  }
}

/** A layout chosen (P10 remembers it, and changes the box up): shown chosen at once, its answer following. */
export function choosePipLayout(id: string): void {
  const layouts = layoutsBridge(window.drashti.pip);
  if (!layouts) return;
  usePipWindow.setState((s) => ({ layouts: { ...s.layouts, chosenId: id } }));
  void layouts.chooseLayout(id).catch(() => undefined);
}

/** Edit layouts…: P10's editor, in Drashti's main window (it comes forward there). */
export function editPipLayouts(id: string | null): void {
  void layoutsBridge(window.drashti.pip)
    ?.openLayoutEditor(id)
    .catch(() => undefined);
}

const NOT_SENT = 'Drashti’s main window did not answer. Try again.';

/** One of the box's commands, sent as this window may (tools.command): what went wrong, in words, or null. */
async function deliverPip(
  command: Extract<EngineCommand, { type: 'showPip' | 'hidePip' | 'swapPip' | 'placePip' }>,
): Promise<string | null> {
  let result: CommandResult;
  try {
    result = await window.drashti.tools.command(command);
  } catch {
    return NOT_SENT;
  }
  return result.ok ? null : result.message;
}

let commandTurn: Promise<unknown> = Promise.resolve();

/** Each accepted control action is delivered in order, even while an earlier one is pending. */
export function sendPip(command: Parameters<typeof deliverPip>[0]): Promise<string | null> {
  const result = commandTurn.then(() => deliverPip(command));
  commandTurn = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
