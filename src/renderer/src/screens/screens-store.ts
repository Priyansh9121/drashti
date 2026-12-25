import { create } from 'zustand';
import type { LiveGroupLook } from '../../../shared/controls/looks';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../shared/controls/looks';
import type { Lang } from '../../../shared/slides/model';
import { useEngine } from '../engine/engine-store';
import { screenShowingHere, setScreenShowingHere } from '../render/video/still-copy';
import { slowVideosHere, slowVideoTeller } from '../render/video/slow-video';
import type {
  CoverOptions,
  ScreenRole,
  ScreensResult,
  ScreensSnapshot,
} from '../../../shared/screens/screens';

interface PendingCover {
  message: string;
  /** Repeat the request with the operator's consent. */
  proceed: () => void;
}

interface ScreensView {
  snapshot: ScreensSnapshot | null;
  error: string | null;
  busy: boolean;
  /** A request waiting for the operator to agree that an output may cover the controls. */
  pendingCover: PendingCover | null;
  /** The display Screens opens at (Session 55: the notice's Change…), once; null for none. */
  focusDisplayId: number | null;
  /** Asked to open Screens from outside its button (alpha.22: Set up Stage screen…): a new number each time. */
  openAsked: number;
}

export const useScreens = create<ScreensView>(() => ({
  snapshot: null,
  error: null,
  busy: false,
  pendingCover: null,
  focusDisplayId: null,
  openAsked: 0,
}));

/** Screens opens at this display, its job in reach (Session 55: the notice's Change…). */
export function focusDisplay(displayId: number): void {
  useScreens.setState({ focusDisplayId: displayId });
}

/**
 * Open Screens (alpha.22: Set up Stage screen…, from the Stage screen panel and the line under the top bar), at a
 * display when one is given: there one click gives it the Stage job.
 */
export function askForScreens(displayId?: number): void {
  useScreens.setState((s) => ({
    openAsked: s.openAsked + 1,
    ...(displayId === undefined ? {} : { focusDisplayId: displayId }),
  }));
}

/**
 * How the operator's previews draw: as the first group in this role does in
 * the live Look (the live and next previews follow the first audience group,
 * the stage preview the first stage group), with the group's name; null when
 * there is no such group.
 */
export function useFirstGroupLook(role: ScreenRole): { name: string; look: LiveGroupLook } | null {
  // The group object itself: the same one until the setup changes.
  const group = useScreens((s) => s.snapshot?.groups.find((x) => x.role === role));
  const look = useEngine((s) => (group ? s.state?.look.groups[group.id] : undefined));
  return group ? { name: group.name, look: look ?? DEFAULT_LIVE_GROUP_LOOK } : null;
}

/** The languages the first group in this role shows, with its name; null when there is none, or it shows them all. */
export function useFirstGroupLanguages(
  role: ScreenRole,
): { name: string; languages: readonly Lang[] } | null {
  const first = useFirstGroupLook(role);
  return first?.look.languages ? { name: first.name, languages: first.look.languages } : null;
}

let started = false;

/** Load the screen setup and keep it current. */
export function connectScreens(): void {
  if (started) return;
  started = true;
  window.drashti.screens.onChanged((snapshot) => {
    useScreens.setState({ snapshot });
  });
  void window.drashti.screens.get().then((snapshot) => {
    useScreens.setState({ snapshot });
  });
  // The operator window's previews of a large picture stand still while one of this computer's screens shows the show
  // (s60-video4k2, render/video/still-copy.ts): told here as the setup changes, whichever way it does.
  useScreens.subscribe((s) => {
    setScreenShowingHere(screenShowingHere(s.snapshot));
  });
  // A large background losing frames on one of this computer's screens (s60-video4k3): its page's measure, told to the
  // operator window's notice as its own copies' are (operator/notices/slow-video-notice.ts: once a video, software only).
  useScreens.subscribe((s) => {
    for (const slow of slowVideosHere(s.snapshot)) slowVideoTeller()?.(slow);
  });
}

/**
 * Run a screen action and show its result (or its error message). If the
 * main process answers that the output would cover the controls, nothing has
 * changed yet: the operator is asked, and on "yes" the action runs again
 * with their consent.
 */
export async function screensAction(
  run: (options?: CoverOptions) => Promise<ScreensResult>,
): Promise<boolean> {
  useScreens.setState({ busy: true, error: null });
  try {
    const result = await run();
    if (result.ok) {
      useScreens.setState({ snapshot: result.snapshot, busy: false });
      return true;
    }
    if (result.confirm === 'covers-operator') {
      useScreens.setState({
        busy: false,
        pendingCover: {
          message: result.message,
          proceed: () => {
            useScreens.setState({ pendingCover: null });
            void screensAction(() => run({ coverOperator: true }));
          },
        },
      });
      return false;
    }
    useScreens.setState({ error: result.message, busy: false });
    return false;
  } catch (error) {
    useScreens.setState({ error: error instanceof Error ? error.message : String(error), busy: false });
    return false;
  }
}

export function cancelCover(): void {
  useScreens.setState({ pendingCover: null });
}
