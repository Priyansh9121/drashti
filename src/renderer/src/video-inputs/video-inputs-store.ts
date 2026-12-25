import { create } from 'zustand';
import type {
  CameraAccess,
  VideoInput,
  VideoInputFields,
  VideoInputStatus,
} from '../../../shared/video-and-sound/video-inputs';
import { dispatch } from '../operator/actions';
import { loadOnceDrawnAndIdle } from '../render/warm-up/once-drawn-idle';
import { inputDeviceNames } from '../render/video/video-input-state';
import { inputOfName } from './words';

/*
 * Video inputs in the operator window (Session 50): this computer's named inputs (Media's Video inputs), Add a
 * Video Input… (or changing one), whether Drashti may use the cameras, and how the input on the screens stands
 * (the notice when it stops), in either mode.
 */

interface VideoInputsUi {
  /**
   * This computer's inputs, as Media lists them; null until the main process has said (as the window opens), so no
   * playlist item's or slide's input reads as missing for that moment (Session 51: useInputNamed).
   */
  inputs: VideoInput[] | null;
  /**
   * The chosen video input's id (Session 55): what a stage layout's video input box shows and LIVE's one press puts
   * up on the audience (the one chosen in the Stage screen panel, else the first); null with none, or not said yet.
   */
  chosenId: string | null;
  /** The dialog: adding one (editing null) or changing one; null while shut. */
  dialog: { editing: VideoInput | null } | null;
  /** May Drashti use the cameras: null until the main process has said. */
  access: CameraAccess | null;
  status: VideoInputStatus;
}

/** None: what Media, Add a Video Input… and the picker show while the list has not been read yet. */
export const NO_INPUTS: readonly VideoInput[] = [];

export const useVideoInputs = create<VideoInputsUi>(() => ({
  inputs: null,
  chosenId: null,
  dialog: null,
  access: null,
  status: { stopped: null, access: 'unknown' },
}));

let connected = false;

/**
 * Tell the main process which cameras this window sees, by name (Session 54: a phone naming an input chooses among
 * them), once Drashti may use them: never asking for them (enumerating asks nothing), and none said before.
 */
async function sayCameras(access: CameraAccess | null): Promise<void> {
  if (access !== 'granted') return;
  const devices = await navigator.mediaDevices.enumerateDevices().catch((): MediaDeviceInfo[] => []);
  await window.drashti.videoInputs.cameras(inputDeviceNames(devices)).catch(() => null);
}

/** Follow the list and how the input on the screens stands (once, as the operator window opens). */
export function connectVideoInputs(): void {
  if (connected) return;
  connected = true;
  const inputs = window.drashti.videoInputs;
  inputs.onChanged((view) => {
    useVideoInputs.setState({ inputs: view.inputs, chosenId: view.chosenId ?? null });
  });
  inputs.onStatus((status) => {
    const was = useVideoInputs.getState().access;
    useVideoInputs.setState({ status, access: status.access });
    if (status.access !== was) void sayCameras(status.access);
  });
  // Plugged in or out: said again (a page with no cameras at all, a test's, has none to follow).
  if ('mediaDevices' in navigator)
    navigator.mediaDevices.addEventListener('devicechange', () => {
      void sayCameras(useVideoInputs.getState().access);
    });
  void inputs.list().then(
    (view) => {
      useVideoInputs.setState({ inputs: view.inputs, chosenId: view.chosenId ?? null });
    },
    () => undefined,
  );
  void inputs.status().then(
    (status) => {
      useVideoInputs.setState({ status, access: status.access });
      // Once the window has drawn: asking which cameras there are starts Chromium's camera process, whose own start took
      // 260 to 450 ms of a slow processor just as the window was drawn (a31).
      void loadOnceDrawnAndIdle(() => sayCameras(useVideoInputs.getState().access));
    },
    () => undefined,
  );
}

let listed = false;

/**
 * The inputs alone, kept as they change (the slide editor's window, Session 55, Part 17a: a slide's background input
 * by its name): nothing asked about the cameras, which the operator window keeps to itself.
 */
export function connectInputsList(): void {
  if (listed || connected) return;
  listed = true;
  const inputs = window.drashti.videoInputs;
  inputs.onChanged((view) => {
    useVideoInputs.setState({ inputs: view.inputs, chosenId: view.chosenId ?? null });
  });
  void inputs.list().then(
    (view) => {
      useVideoInputs.setState({ inputs: view.inputs, chosenId: view.chosenId ?? null });
    },
    () => undefined,
  );
}

/** Ask the main process again whether Drashti may use the cameras (as the dialog opens, and Look again). */
export async function readAccess(): Promise<void> {
  const access = await window.drashti.videoInputs.access().catch((): CameraAccess => 'unknown');
  useVideoInputs.setState({ access });
  void sayCameras(access);
}

/** A Mac: macOS asks for the camera, now that Drashti has said why. */
export async function askAccess(): Promise<void> {
  const access = await window.drashti.videoInputs.askAccess().catch((): CameraAccess => 'unknown');
  useVideoInputs.setState({ access });
}

export function openAddInput(): void {
  useVideoInputs.setState({ dialog: { editing: null } });
}

export function openChangeInput(input: VideoInput): void {
  useVideoInputs.setState({ dialog: { editing: input } });
}

export function closeInputDialog(): void {
  useVideoInputs.setState({ dialog: null });
}

/**
 * This computer's video input of a name (Session 51: the one a playlist item or a slide's background cue names), as
 * words.ts inputOfName finds it: the input, null when Media has none of that name (none named: null too), or
 * 'unread' while the list has not been read yet, which counts as there. It follows Media's list as inputs are added,
 * renamed or removed.
 */
export function useInputNamed(name: string | null): VideoInput | 'unread' | null {
  return useVideoInputs((s) => (name === null ? null : inputOfName(s.inputs, name)));
}

/** One click: the input on the screens, as the live background with the slide staying over it. */
export function showInput(inputId: string): Promise<void> {
  return dispatch({ type: 'showInput', inputId });
}

/** Add one, or change it: null once done, or what went wrong. */
export async function saveInput(
  editing: VideoInput | null,
  fields: VideoInputFields,
): Promise<string | null> {
  const inputs = window.drashti.videoInputs;
  const result = await (editing ? inputs.update(editing.id, fields) : inputs.add(fields)).catch(() => null);
  if (!result) return 'Drashti could not keep it. Try again in a moment.';
  if (!result.ok) return result.message;
  useVideoInputs.setState({ inputs: result.view.inputs, chosenId: result.view.chosenId ?? null });
  return null;
}

/** Take one out of Media: null once done, or what went wrong. */
export async function removeInput(id: string): Promise<string | null> {
  const result = await window.drashti.videoInputs.remove(id).catch(() => null);
  if (!result) return 'Drashti could not remove it. Try again in a moment.';
  if (!result.ok) return result.message;
  useVideoInputs.setState({ inputs: result.view.inputs, chosenId: result.view.chosenId ?? null });
  return null;
}

/** The chosen video input (Session 55): this computer's input chosen in the Stage screen panel, or the first. */
export function useChosenInput(): VideoInput | null {
  return useVideoInputs((s) => s.inputs?.find((i) => i.id === s.chosenId) ?? s.inputs?.[0] ?? null);
}

/** Choose the video input for the stage's video input box and LIVE's one press: null once done, or why not. */
export async function chooseInput(id: string): Promise<string | null> {
  const result = await window.drashti.videoInputs.choose(id).catch(() => null);
  if (!result) return 'Drashti could not choose it. Try again in a moment.';
  if (!result.ok) return result.message;
  useVideoInputs.setState({ inputs: result.view.inputs, chosenId: result.view.chosenId ?? null });
  return null;
}

/**
 * LIVE's one press (Session 55): the chosen video input up on the audience as the background, the slide staying over
 * it; pressed while it is up, off again, the background from before coming back. The stage never follows it.
 */
export function toggleInputOnAudience(inputId: string): Promise<void> {
  return dispatch({ type: 'toggleInput', inputId });
}
