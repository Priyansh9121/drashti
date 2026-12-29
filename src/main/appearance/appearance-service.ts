import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  nearestApprovedColour30,
} from '../../shared/appearance/colours/approved-look';
import type { BrowserWindow } from 'electron';
import type {
  Appearance,
  AppearanceNow,
  AppearanceView,
  InterfaceMotion,
} from '../../shared/appearance/colours/appearances';
import { randomBytes } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { FOLLOW, INTERFACE_MOTIONS } from '../../shared/appearance/colours/appearances';
import {
  checkAccent,
  deriveAppearance,
  OWN_MAX,
  OWN_NAME_MAX,
  OWN_PREFIX,
  type OwnAppearance,
} from '../../shared/appearance/colours/derive';
import { isSlow } from '../../shared/appearance/drawing/moving';
import { AS_THE_COLOUR, isSwitchStyle, switchStyleFor } from '../../shared/appearance/switches/switches';
import type { GpuKind } from '../../shared/screens/capability-profile';
import { appearanceVars } from '../../shared/appearance/colours/vars';
import { IPC } from '../../shared/bridge/ipc';
import { cleanRenameName } from '../../shared/words/rename-name';
import { parseArrangementChoiceCommand } from '../../shared/appearance/combinations/combination-selection';
import { ownCombinationVars } from '../../shared/appearance/colours/own-combination-vars';
import { ownPaints31, ownSigns31 } from '../../shared/appearance/colours/own-paints';
import { EARLIER_COLOURS, type EarlierColours } from './earlier-colours';
import { sendToPage } from '../windows/send';
import {
  FAVOURITES_MAX,
  NEW_INSTALL,
  readAppearance,
  writeAppearance,
  type AppearanceSettings,
} from './appearance-file';

/*
 * The appearance this computer shows (Sessions 39–40): Follow the computer (the approved dark or light one, as
 * macOS or Windows is set, changing when it changes, macOS's Auto too), or one chosen in View › Appearance. It is read before
 * any window is made, so each of Drashti's own windows (the operator window, the component gallery, a node's
 * window) opens on its appearance's colour, and its page draws in it from the start (the preload asks at once,
 * appearance:now). Choosing changes every one at once: the page's colours, the window's own colour, and the
 * native parts (menus, dialogs, title bars, scroll bars) through nativeTheme. The audience screens, the
 * stream's page and the stage display are never told.
 */

/** Electron's nativeTheme, as far as this needs it (easy to fake in tests). */
export interface ComputerTheme {
  themeSource: 'system' | 'light' | 'dark';
  readonly shouldUseDarkColors: boolean;
  on(event: 'updated', listener: () => void): unknown;
}

/** A window this tells: Drashti's own, never a screen's. */
export type AppearanceWindow = Pick<
  BrowserWindow,
  'setBackgroundColor' | 'isDestroyed' | 'isVisible' | 'isMinimized' | 'webContents' | 'on' | 'once'
>;

export interface AppearanceDeps {
  userData: string;
  say: (line: string) => void;
  /** Tests only (DRASHTI_TEST_APPEARANCE, never packaged): start in this appearance, kept or not (the guides' pictures in Black). */
  startIn?: string;
  /** This computer's logical cores (os.availableParallelism; a test may say). */
  cores?: number;
  /** Whether Chromium draws with a graphics chip: unknown until its GPU process has said (Main's warm-up choices). */
  chip?: () => 'unknown' | 'yes' | 'no';
  /** The GPU Chromium draws Drashti's windows with, once it has said (a Mac's: windows/rendering-gpu.ts). */
  gpu?: () => GpuKind | undefined;
  /** An older computer, or one held back now (../system/strain.ts): the window's larger movements are short. */
  brisk?: () => boolean;
  /**
   * This start is a new install's first (appearance-file.ts, isNewInstall): it starts as NEW_INSTALL says and keeps
   * it. Never a self-test's (the Performance check measures what it always has), nor the e2e tests' unless a spec asks
   * (DRASHTI_TEST_MOTION_AT_START).
   */
  newInstall?: boolean;
  /**
   * So long after a colour is chosen the native parts follow, in ms (NATIVE_AFTER_MS); not said, at once. Between a dark
   * and a light colour Chromium lays every window out anew with them: in the press, that held the new colour up by half.
   */
  nativeAfter?: number;
}

/** Longer than the light of the sun switch takes to cross the window (renderer ui/switches/day-crossing.ts). */
export const NATIVE_AFTER_MS = 1000;

/** As Main starts (alpha.31, mainstart): the Console look, without the twenty catalogues (earlier-colours.ts). */
export function createConsoleAppearanceService(deps: AppearanceDeps): AppearanceService {
  return new AppearanceService(deps, EARLIER_COLOURS);
}

export class AppearanceService {
  private settings: AppearanceSettings;
  private computer: ComputerTheme | null = null;
  /** Each with the colour it keeps to, where it has one. */
  private readonly windows = new Map<AppearanceWindow, string | undefined>();
  private readonly listeners = new Set<(now: AppearanceNow) => void>();
  private native: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly deps: AppearanceDeps,
    /** What the Console look needs of the arrangements before it (earlier-colours.ts). */
    private readonly earlier: EarlierColours,
  ) {
    const settings = readAppearance(deps.userData, deps.say);
    const own = settings.own.find((entry) => entry.id === settings.choice);
    // A colour from before the approved ones: the nearest to the window colour it was drawn on.
    const choice =
      settings.choice === FOLLOW || own
        ? settings.choice
        : nearestApprovedColour30(settings.choice, earlier.background(settings.arrangement, settings.choice))
            .id;
    // Drashti has one arrangement and one layout, whatever an earlier one kept.
    this.settings = {
      ...settings,
      arrangement: 'console',
      layout: 'saral',
      choice,
      colourState: {
        version: 1,
        selections: { console: choice === FOLLOW ? { mode: 'system' } : { mode: 'chosen', id: choice } },
      },
    };
    if (this.settings.choice !== FOLLOW && !this.list().some((entry) => entry.id === this.settings.choice))
      this.settings = { ...this.settings, choice: FOLLOW, colourState: this.withChoice(FOLLOW) };
    if (deps.newInstall === true) {
      this.settings = { ...this.settings, ...NEW_INSTALL };
      this.keep();
      deps.say(
        `Appearance: a new install, so interface motion ${NEW_INSTALL.motion}, switches ${NEW_INSTALL.switches}`,
      );
    }
    if (deps.startIn && (deps.startIn === FOLLOW || this.list().some((a) => a.id === deps.startIn)))
      this.settings = { ...this.settings, choice: deps.startIn, colourState: this.withChoice(deps.startIn) };
  }

  /** Once Electron is ready, before any window: the native parts follow, and so does Follow the computer. */
  start(computer: ComputerTheme): void {
    this.computer = computer;
    this.setNative();
    computer.on('updated', () => {
      // The computer turned light or dark (or Drashti set the source, which changes nothing here).
      if (this.settings.choice === FOLLOW) this.tell();
    });
  }

  /** Every appearance there is to choose, in the menu's order: the approved ones, then this computer's own. */
  list(): readonly Appearance[] {
    return [...APPROVED_APPEARANCES_30, ...this.settings.own.map(deriveAppearance)];
  }

  /** This computer's own appearances (Session 40), as kept. */
  own(): readonly OwnAppearance[] {
    return this.settings.own;
  }

  /**
   * Make one's own from a name, a base and an accent (and a second colour, Session 42), and choose it (Session 40).
   * Every rule is measured here too, whatever the window said: one that fails is refused in its words. The new
   * one's id, or why not.
   */
  make(fields: Omit<OwnAppearance, 'id'>): { ok: true; id: string } | { ok: false; message: string } {
    // Cleaned as Rename… cleans a name (X14): nothing visible is no name; hidden marks and tabs are left out.
    const name = cleanRenameName(fields.name);
    if (name === '' || name.length > OWN_NAME_MAX)
      return { ok: false, message: `Give it a name of up to ${String(OWN_NAME_MAX)} letters.` };
    if (this.list().some((a) => a.name.toLowerCase() === name.toLowerCase()))
      return { ok: false, message: `There is already one called “${name}”: give it another name.` };
    if (this.settings.own.length >= OWN_MAX)
      return {
        ok: false,
        message: `This computer keeps ${String(OWN_MAX)} of your own at most: delete one you no longer use first.`,
      };
    const check = checkAccent(fields.base, fields.accent, fields.second);
    if (!check.ok) return { ok: false, message: check.why };
    const own: OwnAppearance = {
      id: `${OWN_PREFIX}${randomBytes(6).toString('hex')}`,
      name,
      base: fields.base,
      accent: fields.accent,
      ...(fields.second === undefined ? {} : { second: fields.second }),
    };
    this.settings = {
      ...this.settings,
      own: [...this.settings.own, own],
      choice: own.id,
      colourState: this.withChoice(own.id),
    };
    this.keep();
    this.setNative();
    this.tell();
    this.deps.say(
      `Appearance: made “${name}” (${own.base}, ${own.accent}${own.second === undefined ? '' : `, second ${own.second}`}) and chose it`,
    );
    return { ok: true, id: own.id };
  }

  /** Delete one's own; a built-in one can't be. If it was in use, this computer follows its own setting again. */
  remove(id: string): boolean {
    const gone = this.settings.own.find((o) => o.id === id);
    if (!gone) return false;
    const inUse = this.settings.choice === id;
    this.settings = {
      ...this.settings,
      own: this.settings.own.filter((o) => o.id !== id),
      choice: inUse ? FOLLOW : this.settings.choice,
      colourState: inUse ? this.withChoice(FOLLOW) : this.settings.colourState,
    };
    this.keep();
    this.setNative();
    this.tell();
    this.deps.say(`Appearance: deleted “${gone.name}”${inUse ? '; following the computer again' : ''}`);
    return true;
  }

  /** FOLLOW, or the chosen appearance's id. */
  get choice(): string {
    return this.settings.choice;
  }

  /** The appearance shown now; or the approved one named, for the one page that keeps to its own (the access page). */
  shown(keepsTo?: string): Appearance {
    const kept = APPROVED_APPEARANCES_30.find((entry) => entry.id === keepsTo);
    if (kept) return kept;
    const own = this.settings.own.find((entry) => entry.id === this.settings.choice);
    if (own) return deriveAppearance(own);
    const approved =
      APPROVED_APPEARANCES_30.find((entry) => entry.id === this.settings.choice) ??
      APPROVED_APPEARANCES_30.find(
        (entry) => entry.base === (this.computer?.shouldUseDarkColors === false ? 'light' : 'dark'),
      );
    if (!approved) throw new Error('No approved colour for this computer.');
    return approved;
  }

  /** What a page draws in now. */
  now(keepsTo?: string): AppearanceNow {
    const shown = this.shown(keepsTo);
    const approved = APPROVED_COLOURS_30.find((entry) => entry.id === shown.id)?.t;
    // One's own has every paint an approved colour has, worked out from its main colour (alpha.31).
    const paints = approved ?? ownPaints31(shown);
    return {
      id: shown.id,
      base: shown.base,
      vars: {
        ...this.earlier.resetVars,
        ...appearanceVars(shown),
        ...approvedConsoleVars30(paints),
        '--console-primary-image': paints.acbi,
        '--wordmark': paints.hdt,
        '--wordmark-rule': paints.hdd,
        ...(approved ? {} : ownCombinationVars(shown)),
        ...(approved ? {} : ownSigns31(paints)),
      },
      motion: this.settings.motion,
      moving: this.settings.moving,
      // Its bar has a metal's sheen, so a soft light passes over it as over the shiny ones'.
      look: shown.moving?.kinds ?? (approved ? [] : ['sweep']),
      layout: this.settings.layout,
      arrangement: this.settings.arrangement,
      slow: isSlow(this.deps.cores ?? availableParallelism()),
      brisk: this.deps.brisk?.() ?? false,
      chip: this.deps.chip?.() ?? 'unknown',
      gpu: this.deps.gpu?.(),
      // Every appearance is drawn in the Depth look (styles/look-depth.css).
      depth: true,
      switches: this.settings.switches ?? switchStyleFor(approved),
    };
  }

  /** Native visibility is per window; Chromium can keep a hidden page's visibilityState at visible. */
  nowFor(win: AppearanceWindow | null, keepsTo?: string): AppearanceNow {
    return { ...this.now(keepsTo), windowVisible: this.visible(win) };
  }

  private visible(win: AppearanceWindow | null): boolean {
    return win !== null && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  }

  view(): AppearanceView {
    const shown = this.shown().id;
    return {
      choice: this.settings.choice,
      shown,
      list: this.list(),
      own: this.settings.own,
      motion: this.settings.motion,
      layout: this.settings.layout,
      arrangement: this.settings.arrangement,
      moving: this.settings.moving,
      switches: this.settings.switches,
      coloursSwitches: switchStyleFor(APPROVED_COLOURS_30.find((entry) => entry.id === shown)?.t),
      // Only the ones there are: one's own deleted, or a built-in one taken out, is simply not starred.
      favourites: this.settings.favourites.filter((id) => this.list().some((a) => a.id === id)),
    };
  }

  /**
   * Moving: On or Off (Session 60, the owner's safety rule): whether a live appearance's touch moves at all, in every
   * one of Drashti's own windows at once. On until turned Off.
   */
  setMoving(on: boolean): boolean {
    this.settings = { ...this.settings, moving: on };
    this.keep();
    this.tell();
    this.deps.say(`Appearance: moving ${on ? 'on' : 'off'}`);
    return true;
  }

  /** Choose how the on/off switches are drawn (alpha.31), or as the colour has them, in every window at once. */
  setSwitches(choice: string): boolean {
    if (choice !== AS_THE_COLOUR && !isSwitchStyle(choice)) return false;
    const switches = choice === AS_THE_COLOUR ? undefined : choice;
    // As it is already: no file is written, and no window told.
    if (switches === this.settings.switches) return true;
    this.settings = { ...this.settings, switches };
    this.keep();
    this.tell();
    this.deps.say(`Appearance: switches ${switches ?? 'as the colour'}`);
    return true;
  }

  private toldChip = 'unknown  false';

  /**
   * Chromium's GPU process may have said how it draws (Session 60): every window is told once the answer changes, so a
   * live look starts only once a graphics chip is known to be there, and never on a computer without one. So are they
   * when the computer begins to be held back, and when that is over (`brisk`).
   */
  chipMayHaveChanged(): void {
    const chip = `${this.deps.chip?.() ?? 'unknown'} ${this.deps.gpu?.() ?? ''} ${String(this.deps.brisk?.() ?? false)}`;
    if (chip === this.toldChip) return;
    this.toldChip = chip;
    this.tell();
  }

  /** Star or unstar an appearance there is (Session 60): kept on this computer, in the order starred. */
  setFavourite(id: string, on: boolean): boolean {
    if (!this.list().some((a) => a.id === id)) return false;
    const now = this.settings.favourites;
    // Starred again, it keeps its place.
    const favourites = on
      ? now.includes(id)
        ? now
        : [...now, id].slice(-FAVOURITES_MAX)
      : now.filter((f) => f !== id);
    const changed = favourites.join(' ') !== this.settings.favourites.join(' ');
    this.settings = { ...this.settings, favourites };
    if (changed) this.keep();
    return true;
  }

  /** The colour a window of Drashti's own opens on: its appearance's window colour. */
  background(keepsTo?: string): string {
    return this.shown(keepsTo).colours.ink;
  }

  /** Choose FOLLOW or an appearance by its id; false for one there is not. */
  choose(choice: string): boolean {
    const arrangement = parseArrangementChoiceCommand(choice);
    // One arrangement: choosing it again changes nothing, and there is no other.
    if (arrangement !== null) return arrangement === 'console';
    if (choice !== FOLLOW && !this.list().some((a) => a.id === choice)) return false;
    this.settings = { ...this.settings, choice, colourState: this.withChoice(choice) };
    // The windows first: the disk may take its time. It is kept whatever goes wrong as they are told.
    try {
      // Following the computer, its own light or dark is asked first.
      if (choice === FOLLOW || this.deps.nativeAfter === undefined) this.setNative();
      else {
        clearTimeout(this.native);
        this.native = setTimeout(() => {
          this.setNative();
        }, this.deps.nativeAfter);
      }
      this.tell();
    } finally {
      this.keep();
    }
    this.deps.say(
      `Appearance: ${choice === FOLLOW ? `Follow the computer (${this.shown().name})` : this.shown().name}`,
    );
    return true;
  }

  /** Hear of every change, after the windows (the menu's ticks follow it). */
  onChanged(listener: (now: AppearanceNow) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Interface motion (Session 40): Calm, Lively or Off, for every one of Drashti's own windows at once. */
  setMotion(motion: string): boolean {
    if (!(INTERFACE_MOTIONS as readonly string[]).includes(motion)) return false;
    this.settings = { ...this.settings, motion: motion as InterfaceMotion };
    this.keep();
    this.tell();
    this.deps.say(`Appearance: interface motion ${motion}`);
    return true;
  }

  /** One of Drashti's own windows: told of every change until it closes, in the colour it `keepsTo` if it has one. */
  track(win: AppearanceWindow, keepsTo?: string): void {
    if (this.windows.has(win)) return;
    this.windows.set(win, keepsTo);
    // Apart from a change of the look: for that the page drew itself anew, as it came out of the Dock too (alpha.33).
    const seen = () => {
      if (this.windows.has(win) && !win.isDestroyed())
        sendToPage(win as BrowserWindow, IPC.appearance.seen, this.nowFor(win, keepsTo));
    };
    win.on('show', seen);
    win.on('hide', seen);
    win.on('minimize', seen);
    win.on('restore', seen);
    win.once('closed', () => {
      this.windows.delete(win);
    });
  }

  /** The last writing failed (a full disk). */
  private unkept = false;

  /** As Drashti quits: what could not be written is written now, if it can be. */
  stop(): void {
    clearTimeout(this.native);
    if (this.unkept) this.keep();
  }

  private keep(): void {
    try {
      writeAppearance(this.deps.userData, this.settings);
      this.unkept = false;
    } catch (error) {
      this.unkept = true;
      this.deps.say(`Appearance: the choice could not be kept for the next start (${String(error)})`);
    }
  }

  private withChoice(choice: string): AppearanceSettings['colourState'] {
    return {
      version: 1,
      selections: {
        ...this.settings.colourState.selections,
        [this.settings.arrangement]: choice === FOLLOW ? { mode: 'system' } : { mode: 'chosen', id: choice },
      },
    };
  }

  /** Menus, dialogs, title bars and scroll bars: the computer's own setting, or the appearance's base. */
  private setNative(): void {
    clearTimeout(this.native);
    if (!this.computer) return;
    const source = this.settings.choice === FOLLOW ? 'system' : this.shown().base;
    if (this.computer.themeSource !== source) this.computer.themeSource = source;
  }

  private tell(): void {
    const now = this.now();
    for (const [win, keepsTo] of this.windows) {
      if (win.isDestroyed()) continue;
      win.setBackgroundColor(this.background(keepsTo));
      const own = keepsTo === undefined ? now : this.now(keepsTo);
      sendToPage(win as BrowserWindow, IPC.appearance.changed, { ...own, windowVisible: this.visible(win) });
    }
    for (const listener of this.listeners) listener(now);
  }
}
