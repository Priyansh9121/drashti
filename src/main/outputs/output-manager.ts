import {
  keyToSave,
  type MatchCandidate,
  matchDisplays,
  sameKey,
  seenAs,
  surely,
} from '../../shared/screens/display-match';
import { CLOSES_WINDOWS, type ScreenSwitch, type ScreenSwitches } from '../../shared/screens/screen-switches';
import type {
  DisplayInfo,
  DisplayKey,
  ScreenConfig,
  ScreenStatus,
  SlowVideoReport,
} from '../../shared/screens/screens';
import { slowVideoIn } from '../../shared/screens/screens';

/** The parts of an output window the manager needs. */
export interface OutputWindow {
  readonly webContentsId: number;
  setBounds(bounds: DisplayInfo['bounds']): void;
  close(): void;
  isDestroyed(): boolean;
  /** Out of sight while its display is away (Sessions 31–36, ROB-4)... */
  hide(): void;
  /** ...and shown again, without taking the focus, once it is back. */
  show(): void;
  /**
   * Told once the window has closed, however it closed (review S1): a close the manager did not make (Electron's quit
   * closing it after a quit that is then refused) opens it again. Left out (the tests' own windows), the next
   * reconcile finds it closed.
   */
  onClosed?(listener: () => void): void;
}

export interface OutputManagerDeps {
  listDisplays(): DisplayInfo[];
  screens(): ScreenConfig[];
  saveDisplayKey(screenId: string, key: DisplayKey): void;
  /** It could not be saved (a full drive): the output opens all the same, and the next look saves it. */
  displayKeyNotSaved?(error: unknown): void;
  openWindow(screen: ScreenConfig, display: DisplayInfo): OutputWindow;
  /**
   * The displays known to be others than this one (screens-service.ts). Main knows every display's job, so one it does
   * not know, there in a screen's place, is new and the screen's from then on. A node knows only its own screens: it
   * has none of this, shows the picture there meanwhile, and goes back to the screen's own display.
   */
  others?(key: DisplayKey): Iterable<{ id: number; label: string }>;
  /** Called after every reconcile, so the operator and outputs can refresh. */
  onChange(): void;
  /** An output's display went away: it is kept hidden a while (ROB-4). */
  onHeld?(screenId: string): void;
  /** An output kept through a display drop is back on its display, its page never loaded again (ROB-4). */
  onPutBack?(screenId: string): void;
  /** Do something after a while; the answer cancels it (tests give their own clock). */
  later?(fn: () => void, ms: number): () => void;
  /**
   * The switch a screen answers to, Audience or Stage (Session 50), from its group's role; null for none. Left
   * out (a node's own outputs), no switch covers any.
   */
  switchOf?(screen: ScreenConfig): ScreenSwitch | null;
  /** The switches off from the start (alpha.22: Stage, as it was left; off on a new library). Left out: both on. */
  startsOff?: readonly ScreenSwitch[];
}

/**
 * How long an output whose display went away is kept, hidden, for the display to come back (Sessions 31–36,
 * ROB-4): projectors and HDMI converters often drop for a second or two as they are switched or warm up.
 */
export const DISPLAY_DROP_MS = 10_000;

const realLater = (fn: () => void, ms: number) => {
  const timer = setTimeout(fn, ms);
  return () => {
    clearTimeout(timer);
  };
};

/**
 * Keeps one output window per enabled, assigned screen whose display is
 * connected. Call reconcile() at startup, after every screen change and
 * whenever displays are added, removed or change resolution.
 */
export class OutputManager {
  private readonly open = new Map<string, { window: OutputWindow; displayId: number }>();
  /** Outputs whose display went away, hidden for DISPLAY_DROP_MS in case it comes back (ROB-4). */
  private readonly held = new Map<string, { window: OutputWindow; cancel: () => void }>();
  private statuses: ScreenStatus[] = [];
  /** The displays there beside each screen's own when that was last there: none of them is it (alpha.31). */
  private readonly beside = new Map<string, readonly string[]>();
  /** Screens whose window the watchdog gave up on (Session 23): not "showing" until it reports again. */
  private readonly stopped = new Set<string>();
  /** Screens the heartbeat restarted again and again (a23-heartbeat), with how many times in a row. */
  private readonly restarting = new Map<string, number>();
  /** Held for the owner (QA23-HEARTBEAT-1, A): stopped screens whose page is kept as it is, not answering. */
  private readonly notAnswering = new Set<string>();
  /** Screens whose page said a large background loses frames there (s60-video4k3), as checked. */
  private readonly slowVideos = new Map<string, SlowVideoReport>();
  /**
   * Audience and Stage turned off (Session 50): Audience's screens' windows closed, their displays the computer's,
   * until on again. Stage starts as it was left (alpha.22, told as the manager is made); Audience on at every start.
   */
  private readonly off: Set<ScreenSwitch>;
  /**
   * Drashti is quitting (QA24-QUITRACE-1): no window opens or is put back any more. Electron's quit closes only the
   * windows open as it began, and app.quit() again does nothing while it quits, so a window opened now would keep
   * Drashti running and the quit would never end.
   */
  private quit = false;
  private closed = false;
  /** A reconcile asked for on the next turn, as a window the manager did not close has closed (review S1). */
  private soon: (() => void) | null = null;

  constructor(private readonly deps: OutputManagerDeps) {
    this.off = new Set(deps.startsOff ?? []);
  }

  /** Keep a window hidden while its display is away; closed if it is not back within DISPLAY_DROP_MS. */
  private hold(screenId: string, window: OutputWindow): void {
    window.hide();
    const cancel = (this.deps.later ?? realLater)(() => {
      if (this.held.get(screenId)?.window !== window) return;
      this.held.delete(screenId);
      if (!window.isDestroyed()) window.close();
      this.reconcile();
    }, DISPLAY_DROP_MS);
    this.held.set(screenId, { window, cancel });
    this.deps.onHeld?.(screenId);
  }

  private letGo(screenId: string): void {
    const held = this.held.get(screenId);
    if (!held) return;
    held.cancel();
    this.held.delete(screenId);
    if (!held.window.isDestroyed()) held.window.close();
  }

  /**
   * Is this screen's switch off (Session 50), its window closed? Only Audience closes them: with Stage off (Session
   * 55) the stage screens stay, showing the audience picture from the engine's state.
   */
  private switchedOff(screen: ScreenConfig): boolean {
    if (this.off.size === 0 || !this.deps.switchOf) return false;
    const which = this.deps.switchOf(screen);
    return which !== null && this.off.has(which) && CLOSES_WINDOWS[which];
  }

  /** A screen as its display is looked for, here and in screens-service.ts: with the displays known to be others. */
  candidate({ id, displayKey }: { id: string; displayKey: DisplayKey }): MatchCandidate {
    const others = [...(this.deps.others?.(displayKey) ?? [])].map(seenAs);
    const not = new Set([...(this.beside.get(id) ?? []), ...others]);
    not.delete(seenAs(displayKey));
    return { screenId: id, key: displayKey, not };
  }

  reconcile(): void {
    // Quitting: nothing opens or is put back (QA24-QUITRACE-1); the quit closes what is open.
    if (this.quit) return;
    const displays = this.deps.listDisplays();
    const screens = this.deps.screens();
    const assigned = screens.filter(
      (s): s is ScreenConfig & { displayKey: DisplayKey } => s.enabled && s.displayKey !== null,
    );
    // Matched with the rest, so each keeps its display while off and opens on it again (Session 50).
    const matches = matchDisplays(
      assigned.map((s) => this.candidate(s)),
      displays,
    );
    const known = (key: DisplayKey, d: DisplayInfo) => this.deps.others !== undefined || surely(key, d);
    for (const { id, displayKey } of assigned) {
      const own = displays.find((d) => d.id === matches.get(id));
      if (own && known(displayKey, own)) this.beside.set(id, displays.filter((d) => d !== own).map(seenAs));
    }
    const off = new Set(assigned.filter((s) => this.switchedOff(s)).map((s) => s.id));
    const wanted = new Set(assigned.filter((s) => !off.has(s.id)).map((s) => s.id));

    // Close windows whose screen is gone, disabled, switched off (Session 50) or matched elsewhere. One whose
    // display went away, its screen still wanting it, is kept hidden a while instead (ROB-4).
    for (const [screenId, entry] of this.open) {
      const displayId = matches.get(screenId);
      if (!entry.window.isDestroyed() && displayId === entry.displayId && wanted.has(screenId)) continue;
      // Its display went and is there under another id in one turn (another graphics chip, a dock): the same window,
      // put on it below, as one back from a drop is. Loaded again, it had the hall black meanwhile.
      if (
        !entry.window.isDestroyed() &&
        wanted.has(screenId) &&
        typeof displayId === 'number' &&
        !displays.some((d) => d.id === entry.displayId)
      ) {
        entry.displayId = displayId;
        continue;
      }
      this.open.delete(screenId);
      if (entry.window.isDestroyed()) {
        this.restarting.delete(screenId);
        this.notAnswering.delete(screenId);
        this.slowVideos.delete(screenId);
        continue;
      }
      if (wanted.has(screenId) && (displayId === undefined || displayId === null))
        this.hold(screenId, entry.window);
      else {
        // Closed (and perhaps made again on another display in this same turn): nothing of it carries over (review S2).
        this.restarting.delete(screenId);
        this.notAnswering.delete(screenId);
        this.slowVideos.delete(screenId);
        entry.window.close();
      }
    }
    // A held window whose screen no longer wants a display (turned off, switched off, removed) closes now.
    for (const [screenId, held] of this.held)
      if (!wanted.has(screenId) || held.window.isDestroyed()) this.letGo(screenId);

    for (const screen of assigned) {
      if (off.has(screen.id)) continue;
      const displayId = matches.get(screen.id);
      const display = displays.find((d) => d.id === displayId);
      if (!display) continue;
      // Remember the display's current fingerprint so the next start matches exactly: its own identity too
      // (Session 55), kept as saved while the display's is not known now.
      const key = keyToSave(screen.displayKey, display);
      if (known(screen.displayKey, display) && !sameKey(screen.displayKey, key))
        try {
          this.deps.saveDisplayKey(screen.id, key);
        } catch (error) {
          this.deps.displayKeyNotSaved?.(error);
        }
      const entry = this.open.get(screen.id);
      const held = this.held.get(screen.id);
      if (entry) entry.window.setBounds(display.bounds);
      else if (held) {
        // Its display is back within the grace: the same window, put back on it and shown, never reloaded.
        held.cancel();
        this.held.delete(screen.id);
        held.window.setBounds(display.bounds);
        held.window.show();
        this.open.set(screen.id, { window: held.window, displayId: display.id });
        this.deps.onPutBack?.(screen.id);
      } else {
        const window = this.deps.openWindow(screen, display);
        window.onClosed?.(() => {
          this.closedOutside(screen.id, window);
        });
        this.open.set(screen.id, { window, displayId: display.id });
      }
    }

    // A window closed is no longer given up on, nor restarted again and again (a23-heartbeat): a new one starts afresh.
    for (const id of this.stopped) if (!this.open.has(id) && !this.held.has(id)) this.stopped.delete(id);
    for (const id of this.restarting.keys())
      if (!this.open.has(id) && !this.held.has(id)) this.restarting.delete(id);
    for (const id of this.notAnswering)
      if (!this.open.has(id) && !this.held.has(id)) this.notAnswering.delete(id);
    for (const id of this.slowVideos.keys())
      if (!this.open.has(id) && !this.held.has(id)) this.slowVideos.delete(id);
    this.statuses = screens.map((s) => {
      if (!s.enabled) return { screenId: s.id, state: 'disabled', displayId: null };
      if (!s.displayKey) return { screenId: s.id, state: 'unassigned', displayId: null };
      // Off on purpose (Session 50), with the display it opens on again.
      if (off.has(s.id))
        return { screenId: s.id, state: 'switched-off', displayId: matches.get(s.id) ?? null };
      const entry = this.open.get(s.id);
      if (entry && this.stopped.has(s.id))
        return this.said({ screenId: s.id, state: 'stopped', displayId: entry.displayId });
      return entry
        ? this.said({ screenId: s.id, state: 'showing', displayId: entry.displayId })
        : { screenId: s.id, state: 'missing-display', displayId: null };
    });
    this.deps.onChange();
  }

  /** The watchdog gave up on this screen's window, or it is drawing again (Session 23). */
  setStopped(screenId: string, stopped: boolean): void {
    if (this.stopped.has(screenId) === stopped) return;
    if (stopped) this.stopped.add(screenId);
    else {
      this.stopped.delete(screenId);
      // Back: no longer kept as it is either (QA23-HEARTBEAT-1, A).
      this.notAnswering.delete(screenId);
    }
    this.reconcile();
  }

  /** The heartbeat restarted this screen's window again and again (a23-heartbeat), or no longer: null. */
  setRestarting(screenId: string, restarts: number | null): void {
    if ((this.restarting.get(screenId) ?? null) === restarts) return;
    if (restarts === null) this.restarting.delete(screenId);
    else this.restarting.set(screenId, restarts);
    // Only what Screens says changes: its window is left as it is.
    this.statuses = this.statuses.map((st) => (st.screenId === screenId ? this.said(st) : st));
    this.deps.onChange();
  }

  /** Held for the owner (QA23-HEARTBEAT-1, A): this screen's page is kept as it is, not answering, or no longer. */
  setNotAnswering(screenId: string, on: boolean): void {
    if (this.notAnswering.has(screenId) === on) return;
    if (on) this.notAnswering.add(screenId);
    else this.notAnswering.delete(screenId);
    this.statuses = this.statuses.map((st) => (st.screenId === screenId ? this.said(st) : st));
    this.deps.onChange();
  }

  /**
   * What a screen's page last said of a large background losing frames there (s60-video4k3), checked here (a page is
   * never trusted: slowVideoIn); none for anything else. Told on to the operator window only when it changes.
   */
  reportSlowVideo(screenId: string, raw: unknown): void {
    const slow = slowVideoIn(raw);
    const before = this.slowVideos.get(screenId) ?? null;
    if (JSON.stringify(before) === JSON.stringify(slow)) return;
    if (slow) this.slowVideos.set(screenId, slow);
    else this.slowVideos.delete(screenId);
    this.statuses = this.statuses.map((st) => (st.screenId === screenId ? this.said(st) : st));
    this.deps.onChange();
  }

  /** A status with its restarts (a23-heartbeat) and a slow video (s60-video4k3): said only while it is showing. */
  private said(st: ScreenStatus): ScreenStatus {
    const restarts = this.restarting.get(st.screenId);
    const slowVideo = this.slowVideos.get(st.screenId);
    return {
      screenId: st.screenId,
      state: st.state,
      displayId: st.displayId,
      ...(st.state === 'showing' && restarts !== undefined ? { restarts } : {}),
      ...(st.state === 'showing' && slowVideo !== undefined ? { slowVideo } : {}),
      // Held for the owner (QA23-HEARTBEAT-1, A): kept as it is, said only while Stopped.
      ...(st.state === 'stopped' && this.notAnswering.has(st.screenId)
        ? { notAnswering: true as const }
        : {}),
    };
  }

  status(): ScreenStatus[] {
    return this.statuses;
  }

  /**
   * Audience or Stage off or on (Session 50): off closes this computer's windows it covers (a held one too), so
   * their displays go back to the computer; on opens them again, each on its own display. True when it changed.
   */
  setSwitch(which: ScreenSwitch, on: boolean): boolean {
    const isOn = !this.off.has(which);
    if (isOn === on) return false;
    if (on) this.off.delete(which);
    else this.off.add(which);
    this.reconcile();
    return true;
  }

  /** Which are on (Session 50): as they started, until one is turned off or on. */
  switches(): ScreenSwitches {
    return { audience: !this.off.has('audience'), stage: !this.off.has('stage') };
  }

  /** The screen an output window shows (or keeps through a display drop), looked up by its webContents id. */
  screenIdFor(webContentsId: number): string | undefined {
    for (const [screenId, entry] of [...this.open, ...this.held])
      if (entry.window.webContentsId === webContentsId) return screenId;
    return undefined;
  }

  windows(): { screenId: string; window: OutputWindow; displayId: number }[] {
    return [...this.open].map(([screenId, e]) => ({ screenId, window: e.window, displayId: e.displayId }));
  }

  /**
   * The quit has begun (QA24-QUITRACE-1): from now on no window opens and none held through a display drop is put back,
   * whatever reconciles (a display change or the displays' reading ending, a screen or a switch changed, a page drawing
   * again). The windows open now are left for the quit to close (closeAll, or Electron's own).
   */
  quitting(): void {
    this.quit = true;
  }

  /**
   * A window has closed (review S1). One the manager closed itself is no longer its own; one closed while Drashti
   * quits stays closed (QA24-QUITRACE-1). Any other, still its own, opens again on the next turn: a window Electron's
   * quit closes only after the quit was refused (a page still warming up closes later, WarmUp.tsx) would otherwise
   * leave its screen black while Screens says Showing.
   */
  private closedOutside(screenId: string, window: OutputWindow): void {
    if (this.quit || this.closed || this.soon) return;
    if (this.open.get(screenId)?.window !== window && this.held.get(screenId)?.window !== window) return;
    this.soon = (this.deps.later ?? realLater)(() => {
      this.soon = null;
      this.reconcile();
    }, 0);
  }

  /** A refused quit lets screens follow displays again. */
  cancelQuitting(): void {
    if (this.closed || !this.quit) return;
    this.quit = false;
    this.reconcile();
  }

  /** Close gap windows while the quit can still be refused. */
  closeForQuit(): void {
    this.quit = true;
    for (const entry of this.open.values()) if (!entry.window.isDestroyed()) entry.window.close();
    // Keep ownership until destruction is observed: close may be refused or still pending.
    for (const held of this.held.values()) if (!held.window.isDestroyed()) held.window.close();
  }

  /** Every window closes, held ones too, and none opens again (the quit's last stop; QA24-QUITRACE-1). */
  closeAll(): void {
    this.closed = true;
    this.soon?.();
    this.soon = null;
    this.closeForQuit();
    this.open.clear();
    for (const screenId of [...this.held.keys()]) this.letGo(screenId);
  }
}
