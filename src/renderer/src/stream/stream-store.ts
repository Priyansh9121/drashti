import { beginWork30, settleWork30, streamPhaseWork30 } from '../operator/operator-work30';
import { create } from 'zustand';
import type { StreamProfiles, StreamStatus, StreamResult } from '../../../shared/stream';

/*
 * The stream as the operator window sees it: its status (on air, recording,
 * health, inputs), the profiles, and the Program's preview.
 */

interface StreamStore {
  status: StreamStatus | null;
  profiles: StreamProfiles | null;
  /** The Stream panel and the settings. */
  panelOpen: boolean;
  settingsOpen: boolean;
  /** A message after something the operator asked for did not happen. */
  error: string | null;
}

export const useStream = create<StreamStore>(() => ({
  status: null,
  profiles: null,
  panelOpen: false,
  settingsOpen: false,
  error: null,
}));

/** On air (until every place has its last seconds) or recording: the badges ON AIR and REC say so (OnAirBadges.tsx). */
export function streamLive31(status: StreamStatus | null = useStream.getState().status): boolean {
  return (
    status !== null &&
    (['live', 'reconnecting', 'ending'].includes(status.live.state) || status.recording.state === 'recording')
  );
}

let goLiveWork: string | null = null;
function observeGoLiveWork(status: StreamStatus): void {
  if (!goLiveWork) return;
  const outcome = streamPhaseWork30(status.live.state);
  if (outcome === null) return;
  settleWork30('stream-go-live', goLiveWork, outcome);
  goLiveWork = null;
}
export function beginGoLiveWork30(): string {
  const id = beginWork30('stream-go-live');
  goLiveWork = id;
  return id;
}
export function settleGoLiveRequest30(id: string, result: StreamResult): void {
  if (goLiveWork !== id) return;
  if (!result.ok) {
    settleWork30('stream-go-live', id, false);
    goLiveWork = null;
  } else observeGoLiveWork(result.status);
}
let connected = false;

/** Follow the stream's status (once per window). */
export function connectStream(): void {
  if (connected) return;
  connected = true;
  window.drashti.stream.onChanged((status) => {
    observeGoLiveWork(status);
    const before = useStream.getState().status?.profilesVersion;
    useStream.setState({ status });
    // A profile or a key changed (here or elsewhere): read the profiles again.
    if (before !== undefined && before !== status.profilesVersion) void loadProfiles();
  });
  void window.drashti.stream.status().then((status) => {
    useStream.setState({ status });
  });
}

export async function loadProfiles(): Promise<void> {
  useStream.setState({ profiles: await window.drashti.stream.profiles() });
}

/**
 * Run a stream request; a refusal is shown as the panel's error. A request that fails outright in Main (its invoke
 * rejects) is shown as `failed`, the pressed button's own words (O29, stream-failed-words.ts), never the error's text,
 * and the caller gets it as a refusal.
 */
export async function streamAction<T extends { ok: true } | { ok: false; message: string }>(
  run: () => Promise<T>,
  failed: string,
): Promise<T | { ok: false; message: string }> {
  let result: T | { ok: false; message: string };
  try {
    result = await run();
  } catch {
    result = { ok: false, message: failed };
  }
  useStream.setState({ error: result.ok ? null : result.message });
  if (result.ok && 'profiles' in result) useStream.setState({ profiles: result.profiles as StreamProfiles });
  if (result.ok && 'status' in result) useStream.setState({ status: result.status as StreamStatus });
  return result;
}

export function openStreamPanel(): void {
  useStream.setState({ panelOpen: true, error: null });
}

export function closeStreamPanel(): void {
  useStream.setState({ panelOpen: false, error: null });
}

let watching = 0;

/**
 * Keep the Program running while something here needs it (the preview, the
 * device lists in the settings). Returns a function that lets go. Each call
 * also asks for a fresh preview port (the main process hands one over each
 * time), for the preview that has just started listening.
 */
export function watchProgram(): () => void {
  watching++;
  void window.drashti.stream.watchPreview(true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    watching--;
    if (watching === 0) void window.drashti.stream.watchPreview(false);
  };
}
