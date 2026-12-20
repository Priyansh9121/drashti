import { combinationAppearance } from '../../shared/appearance/combination-appearance';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/approved-appearance30';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  nearestApprovedColour30,
} from '../../shared/appearance/approved-look30';
import type { BrowserWindow } from 'electron';
import type {
  Appearance,
  AppearanceNow,
  AppearanceView,
  InterfaceMotion,
  Layout,
} from '../../shared/appearance/appearances';
import { randomBytes } from 'node:crypto';
import { availableParallelism } from 'node:os';
import {
  BUILT_IN,
  FOLLOW,
  followed,
  INTERFACE_MOTIONS,
  LAYOUTS,
  onOwnGround,
} from '../../shared/appearance/appearances';
import {
  checkAccent,
  deriveAppearance,
  OWN_MAX,
  OWN_NAME_MAX,
  OWN_PREFIX,
  type OwnAppearance,
} from '../../shared/appearance/derive';
import { isSlow } from '../../shared/appearance/moving';
import { appearanceVars } from '../../shared/appearance/vars';
import { luminance, over } from '../../shared/contrast';
import { IPC } from '../../shared/ipc';
import { cleanRenameName } from '../../shared/rename-name';
import { parseArrangementChoiceCommand } from '../../shared/appearance/combination-selection';
import {
  createCombinationProvider,
  isCombinationProvider,
  type CombinationProvider,
} from '../../shared/appearance/combination-provider';
import { ownCombinationVars } from '../../shared/appearance/own-combination-vars';
import { combinationProviderFromTexts, type CatalogueTexts } from './catalogue-texts';
import type { ArrangementId } from '../../shared/appearance/arrangements';
import { sendToPage } from '../windows/send';
import {
  FAVOURITES_MAX,
  NEW_INSTALL_MOTION,
  readAppearance,
  writeAppearance,
  type AppearanceSettings,
} from './appearance-file';

/*
 * The appearance this computer shows (Sessions 39–40): Follow the computer (Black or White, as macOS or Windows
 * is set, changing when it changes, macOS's Auto too), or one chosen in View › Appearance. It is read before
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
  /** Prepared mount input; the all-twenty factory supplies a complete provider at the final join. */
  combinations?: CombinationProvider;
  say: (line: string) => void;
  /** Tests only (DRASHTI_TEST_APPEARANCE, never packaged): start in this appearance, kept or not (the guides' pictures in Black). */
  startIn?: string;
  /**
   * Tests only (DRASHTI_E2E_LAYOUT, never packaged): this start draws this Layout (saral, ek or rekha), never kept by
   * itself, so the fit specs run once per Layout (alpha.28 UI pass). A name it does not know changes nothing.
   */
  layoutIn?: string;
  /** This computer's logical cores (os.availableParallelism; a test may say). */
  cores?: number;
  /** Whether Chromium draws with a graphics chip: unknown until its GPU process has said (Main's warm-up choices). */
  chip?: () => 'unknown' | 'yes' | 'no';
  /**
   * This start is a new install's first (appearance-file.ts, isNewInstall): it starts in NEW_INSTALL_MOTION and keeps
   * it. Never a self-test's (the Performance check measures what it always has), nor the e2e tests' unless a spec asks
   * (DRASHTI_TEST_MOTION_AT_START).
   */
  newInstall?: boolean;
}

/** Product mount boundary; incomplete catalogues must not start or change saved settings. */
export function createMountedAppearanceService(deps: AppearanceDeps, catalogues: unknown): AppearanceService {
  const combinations = createCombinationProvider(catalogues);
  return new AppearanceService({ ...deps, combinations });
}

/**
 * The same mount from the bundled catalogues' own texts, as Main starts (sc-pstart, alpha.29): the texts the build
 * checked go in as checked, and any others through createMountedAppearanceService's full check, with its refusals
 * (catalogue-texts.ts).
 */
export function createBundledAppearanceService(
  deps: AppearanceDeps,
  texts: CatalogueTexts,
  checked: string | null,
): AppearanceService {
  return new AppearanceService({ ...deps, combinations: combinationProviderFromTexts(texts, checked) });
}

const DEPTH_WORDS = [
  'fg',
  'muted',
  'faint',
  'accent',
  'danger',
  'warning-fg',
  'success-fg',
  'danger-fg',
  'rec',
] as const;
type DepthStatePalette = Pick<Appearance['colours'], 'ink' | 'panel' | 'panel-2' | 'panel-3' | 'field'>;
const LEGACY_DEPTH_VARS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    [
      ...['window', 'left', 'middle', 'right', 'bar'].flatMap((scope) =>
        ['fill', 'hover', 'press', 'row', 'live-base'].map((state) => `--depth-${scope}-state-${state}`),
      ),
      '--depth-palette-live-tint',
    ].map((name) => [name, 'initial'] as const),
  ),
);
// list() derives fresh custom objects. Reuse equal measured palettes without retaining unlimited edited versions.
const DEPTH_STATE_CACHE_MAX = BUILT_IN.length + OWN_MAX;
const depthStateCache = new Map<string, Readonly<Record<string, string>>>();
const ratioOfLuminances = (left: number, right: number) =>
  (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);

/**
 * Native palette state paints. Every result is opaque and measured before it can replace a legacy CSS formula.
 * Black and White deliberately retain those formulas byte for byte. Guaranteed-invalid resets also replace any
 * previous palette's inline values, since drawing an appearance writes the variables present in its payload.
 */
export function depthStateVars(a: Appearance): Readonly<Record<string, string>> {
  // Black, White and their colour combos: their base's own ground, painted by the original formulas.
  if (onOwnGround(a)) return LEGACY_DEPTH_VARS;
  const inputs = [
    { scope: 'window', palette: a.colours, column: a.colours.panel },
    { scope: 'left', palette: a.zones.left, column: a.zones.left['panel-2'] },
    { scope: 'middle', palette: a.zones.middle, column: a.zones.middle.panel },
    { scope: 'right', palette: a.zones.right, column: a.zones.right['panel-2'] },
    { scope: 'bar', palette: a.zones.bar, column: a.zones.bar.panel },
  ] as const;
  const live = a.colours.live.toLowerCase();
  // Every consumed input is part of the key, including native foreground and LIVE's hue.
  const signature = [
    a.id,
    a.base,
    live,
    ...DEPTH_WORDS.map((word) => a.colours[word]),
    ...inputs.flatMap(({ palette, column }) => [
      column,
      palette.ink,
      palette.panel,
      palette['panel-2'],
      palette['panel-3'],
      palette.field,
    ]),
  ].join('|');
  const cached = depthStateCache.get(signature);
  if (cached) {
    depthStateCache.delete(signature);
    depthStateCache.set(signature, cached);
    return cached;
  }
  const words = DEPTH_WORDS.map((word) => ({ word, luminance: luminance(a.colours[word]) }));

  const plans = inputs.map(({ scope, palette, column }) => {
    const native: DepthStatePalette = palette;
    const field = luminance(native.field);
    const columnLight = luminance(column);
    const readable = (paint: string) => {
      const background = luminance(paint);
      return (
        words.every((word) => ratioOfLuminances(word.luminance, background) >= 4.5) &&
        ratioOfLuminances(field, background) >= 3
      );
    };
    // Stay within the measured native interval. Quantize once to the exact opaque paint sent to Chromium.
    let row: string | undefined;
    for (let share = 3; share >= 0; share--) {
      const paint = over(native.ink, share / 100, column);
      if (readable(paint)) {
        row = paint;
        break;
      }
    }
    if (!row)
      throw new Error(`Depth ${a.id}/${scope}: no native row mix meets nine-word 4.5 and field 3 contrast`);
    const rowLight = luminance(row);
    const natives = [
      ...new Set(
        [native['panel-3'], native['panel-2'], native.panel, native.ink, a.colours.fg].map((paint) =>
          paint.toLowerCase(),
        ),
      ),
    ];
    const paints: string[] = [];
    const seen = new Set<string>();
    const add = (paint: string) => {
      if (seen.has(paint)) return;
      seen.add(paint);
      if (readable(paint)) paints.push(paint);
    };
    natives.forEach(add);
    let expanded = false;
    const expand = () => {
      if (expanded) return;
      expanded = true;
      // At most ten native pairs and 99 interior points, including the foreground used by the legacy state mixes.
      for (let first = 0; first < natives.length; first++) {
        const top = natives[first];
        if (top === undefined) continue;
        for (let second = first + 1; second < natives.length; second++) {
          const under = natives[second];
          if (under === undefined) continue;
          for (let share = 1; share < 100; share++) add(over(top, share / 100, under));
        }
      }
    };
    const separated = (paint: string) => {
      const background = luminance(paint);
      return (
        ratioOfLuminances(background, columnLight) >= 1.1 && ratioOfLuminances(background, rowLight) >= 1.1
      );
    };
    const states = () => paints.filter(separated);
    if (states().length < 3) expand();
    const allowed = new Set(states());
    const describe = (paint: string) => {
      const background = luminance(paint);
      const worst = words
        .map((word) => ({ word: word.word, ratio: ratioOfLuminances(word.luminance, background) }))
        .sort((left, right) => left.ratio - right.ratio)[0];
      if (!worst) throw new Error(`Depth ${a.id}/${scope}: missing word contrast contract`);
      return `${paint} word=${worst.word}:${worst.ratio.toFixed(4)} field=${ratioOfLuminances(field, background).toFixed(4)} column=${ratioOfLuminances(background, columnLight).toFixed(4)} row=${ratioOfLuminances(background, rowLight).toFixed(4)}`;
    };
    if (allowed.size < 3)
      throw new Error(
        `Depth ${a.id}/${scope}: fewer than three distinct paints meet nine-word 4.5, field 3 and column/row 1.1; ${natives.map(describe).join('; ')}`,
      );
    const fill = paints.find((paint) => allowed.has(paint));
    const press = [native.ink, native.panel, native['panel-2']]
      .map((paint) => paint.toLowerCase())
      .concat(paints)
      .find((paint) => allowed.has(paint) && paint !== fill);
    const hover = [native['panel-2'], native.panel, native.ink]
      .map((paint) => paint.toLowerCase())
      .concat(paints)
      .find((paint) => allowed.has(paint) && paint !== fill && paint !== press);
    if (!fill || !press || !hover) throw new Error(`Depth ${a.id}/${scope}: measured state selection failed`);
    const liveBase = (alpha: number) => {
      const preferred = (a.base === 'dark' ? native['panel-3'] : native['panel-2']).toLowerCase();
      return [preferred, ...paints].find((paint) => readable(paint) && readable(over(live, alpha, paint)));
    };
    const describeTint = () => {
      // If even the smallest byte fails, report the closest actual mixed paint and its failed ratio.
      const candidates = paints
        .map((paint) => {
          const tinted = over(live, 1 / 255, paint);
          const background = luminance(tinted);
          const score = Math.min(
            ratioOfLuminances(field, background) / 3,
            ...words.map((word) => ratioOfLuminances(word.luminance, background) / 4.5),
          );
          return { paint, tinted, score };
        })
        .sort((left, right) => right.score - left.score);
      const closest = candidates[0];
      return closest
        ? `${closest.paint} + LIVE 1/255 -> ${describe(closest.tinted)}`
        : 'no readable native base';
    };
    return { scope, row, fill, hover, press, expand, liveBase, describeTint };
  });

  const nominal = a.base === 'dark' ? 28 : 20;
  let tint: string | undefined;
  let liveBases: string[] = [];
  for (let byte = nominal; byte > 0; byte--) {
    const chosen: string[] = [];
    for (const plan of plans) {
      let paint = plan.liveBase(byte / 255);
      if (!paint) {
        plan.expand();
        paint = plan.liveBase(byte / 255);
      }
      if (!paint) break;
      chosen.push(paint);
    }
    if (chosen.length === plans.length) {
      tint = `${live}${byte.toString(16).padStart(2, '0')}`;
      liveBases = chosen;
      break;
    }
  }
  if (!tint)
    throw new Error(
      `Depth ${a.id}: no positive LIVE tint up to ${nominal}/255 meets nine-word 4.5 and field 3 in every scope; ${plans.map((plan) => `${plan.scope}: ${plan.describeTint()}`).join(' | ')}`,
    );
  const vars: Record<string, string> = { '--depth-palette-live-tint': tint };
  plans.forEach((plan, index) => {
    const base = liveBases[index];
    if (!base) throw new Error(`Depth ${a.id}/${plan.scope}: missing measured LIVE base`);
    for (const [state, paint] of Object.entries({
      fill: plan.fill,
      hover: plan.hover,
      press: plan.press,
      row: plan.row,
      'live-base': base,
    }))
      vars[`--depth-${plan.scope}-state-${state}`] = paint;
  });
  const frozen = Object.freeze(vars);
  depthStateCache.set(signature, frozen);
  while (depthStateCache.size > DEPTH_STATE_CACHE_MAX) {
    const oldest = depthStateCache.keys().next().value;
    if (oldest === undefined) break;
    depthStateCache.delete(oldest);
  }
  return frozen;
}

/**
 * Depth for one appearance: its measured state paints, or the flat look when no measured readable set exists. The
 * tests measure all 68 built-ins and sampled derived custom palettes, not every accent a person may choose; a
 * palette outside them still draws (flat, as named and custom appearances did before Depth-all) instead of throwing
 * inside a page's synchronous appearance request. The legacy resets still clear a previous palette's inline paints.
 */
export function depthFor(
  a: Appearance,
  fail: (message: string) => void,
): { depth: boolean; vars: Readonly<Record<string, string>> } {
  try {
    return { depth: true, vars: depthStateVars(a) };
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    return { depth: false, vars: LEGACY_DEPTH_VARS };
  }
}

export class AppearanceService {
  private settings: AppearanceSettings;
  private readonly combinations: CombinationProvider | undefined;
  private computer: ComputerTheme | null = null;
  private readonly windows = new Set<AppearanceWindow>();
  private readonly listeners = new Set<(now: AppearanceNow) => void>();
  /** Each flat-drawing reason is said once, not at every snapshot. */
  private readonly saidFlat = new Set<string>();

  constructor(private readonly deps: AppearanceDeps) {
    if (deps.combinations !== undefined && !isCombinationProvider(deps.combinations))
      throw new Error('The appearance mount needs a complete twenty-catalogue provider.');
    this.combinations = deps.combinations;
    this.settings = readAppearance(deps.userData, deps.say);
    if (this.combinations) {
      const own = this.settings.own.find((entry) => entry.id === this.settings.choice);
      const old = this.combinations.resolve(
        this.settings.arrangement,
        this.settings.choice === FOLLOW ? { mode: 'system' } : { mode: 'chosen', id: this.settings.choice },
        true,
      ).combination;
      // Compare the old displayed appearance, keeping legacy role-to-paint conversion in one place.
      const background = combinationAppearance(old).colours.ink;
      const choice =
        this.settings.choice === FOLLOW || own
          ? this.settings.choice
          : nearestApprovedColour30(this.settings.choice, background).id;
      this.settings = {
        ...this.settings,
        arrangement: 'console',
        layout: 'saral',
        choice,
        colourState: {
          version: 1,
          selections: { console: choice === FOLLOW ? { mode: 'system' } : { mode: 'chosen', id: choice } },
        },
      };
    }
    if (this.settings.choice !== FOLLOW && !this.list().some((entry) => entry.id === this.settings.choice))
      this.settings = { ...this.settings, choice: FOLLOW, colourState: this.withChoice(FOLLOW) };
    if (deps.newInstall === true && this.settings.motion !== NEW_INSTALL_MOTION) {
      this.settings = { ...this.settings, motion: NEW_INSTALL_MOTION };
      this.keep();
      deps.say(`Appearance: a new install, so interface motion ${NEW_INSTALL_MOTION}`);
    }
    if (deps.startIn && (deps.startIn === FOLLOW || this.list().some((a) => a.id === deps.startIn)))
      this.settings = { ...this.settings, choice: deps.startIn, colourState: this.withChoice(deps.startIn) };
    const layoutIn = LAYOUTS.find((layout) => layout === deps.layoutIn);
    if (layoutIn && !this.combinations) this.settings = { ...this.settings, layout: layoutIn };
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

  /** Every appearance there is to choose, in the menu's order: the built-in ones, then this computer's own. */
  list(): readonly Appearance[] {
    return this.listFor(this.settings.arrangement);
  }

  private listFor(_arrangement: ArrangementId): readonly Appearance[] {
    const choices = this.combinations ? APPROVED_APPEARANCES_30 : BUILT_IN;
    return [...choices, ...this.settings.own.map(deriveAppearance)];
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

  /** The appearance shown now. */
  shown(): Appearance {
    if (this.combinations) {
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
    const chosen =
      this.settings.choice === FOLLOW ? undefined : this.list().find((a) => a.id === this.settings.choice);
    return chosen ?? followed(this.computer?.shouldUseDarkColors ?? true);
  }

  /** What a page draws in now. */
  now(): AppearanceNow {
    const shown = this.shown();
    const approvedPaints = APPROVED_COLOURS_30.find((entry) => entry.id === shown.id)?.t;
    const catalogue =
      this.combinations &&
      !APPROVED_APPEARANCES_30.some((entry) => entry.id === shown.id) &&
      !this.settings.own.some((entry) => entry.id === shown.id)
        ? this.combinations.preview(this.settings.arrangement, shown.id)
        : null;
    // Curated paints are supplied verbatim. Existing custom/legacy Depth retains its measured derivation.
    const depth =
      catalogue || APPROVED_APPEARANCES_30.some((entry) => entry.id === shown.id)
        ? { depth: true, vars: LEGACY_DEPTH_VARS }
        : depthFor(shown, (message) => {
            if (this.saidFlat.has(message)) return;
            this.saidFlat.add(message);
            this.deps.say(`Appearance: ${shown.name} draws without Depth; ${message}`);
          });
    return {
      id: shown.id,
      base: shown.base,
      vars: {
        ...this.combinations?.resetVars,
        ...appearanceVars(shown),
        ...depth.vars,
        ...approvedConsoleVars30(approvedPaints),
        '--console-primary-image': approvedPaints?.acbi ?? 'none',
        ...(approvedPaints
          ? { '--wordmark': approvedPaints.hdt, '--wordmark-rule': approvedPaints.hdd }
          : {}),
        ...catalogue?.vars,
        ...(this.combinations && !catalogue && !APPROVED_APPEARANCES_30.some((entry) => entry.id === shown.id)
          ? ownCombinationVars(shown, this.settings.arrangement)
          : {}),
      },
      motion: this.settings.motion,
      moving: this.settings.moving,
      look: shown.moving?.kinds ?? [],
      layout: this.settings.layout,
      arrangement: this.settings.arrangement,
      slow: isSlow(this.deps.cores ?? availableParallelism()),
      chip: this.deps.chip?.() ?? 'unknown',
      // The operator's column structure is shared; every appearance retains its own native palette.
      depth: depth.depth,
    };
  }

  /** Native visibility is per window; Chromium can keep a hidden page's visibilityState at visible. */
  nowFor(win: AppearanceWindow | null): AppearanceNow {
    return { ...this.now(), windowVisible: this.visible(win) };
  }

  private visible(win: AppearanceWindow | null): boolean {
    return win !== null && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  }

  view(): AppearanceView {
    return {
      choice: this.settings.choice,
      shown: this.shown().id,
      list: this.list(),
      own: this.settings.own,
      motion: this.settings.motion,
      layout: this.settings.layout,
      arrangement: this.settings.arrangement,
      moving: this.settings.moving,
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

  private toldChip: 'unknown' | 'yes' | 'no' = 'unknown';

  /**
   * Chromium's GPU process may have said how it draws (Session 60): every window is told once the answer changes, so a
   * live look starts only once a graphics chip is known to be there, and never on a computer without one.
   */
  chipMayHaveChanged(): void {
    const chip = this.deps.chip?.() ?? 'unknown';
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
  background(): string {
    return this.shown().colours.ink;
  }

  /** Choose FOLLOW or an appearance by its id; false for one there is not. */
  choose(choice: string): boolean {
    const arrangement = parseArrangementChoiceCommand(choice);
    if (arrangement !== null && this.combinations) return arrangement === 'console';
    if (arrangement !== null) {
      const saved = this.settings.colourState.selections[arrangement] ?? { mode: 'system' as const };
      const valid =
        saved.mode === 'chosen' && this.listFor(arrangement).some((entry) => entry.id === saved.id);
      const target = valid ? saved : { mode: 'system' as const };
      this.settings = {
        ...this.settings,
        arrangement,
        choice: target.mode === 'chosen' ? target.id : FOLLOW,
        colourState: {
          version: 1,
          selections: { ...this.settings.colourState.selections, [arrangement]: target },
        },
      };
      this.keep();
      this.setNative();
      this.tell();
      this.deps.say(`Appearance: arrangement ${arrangement}`);
      return true;
    }
    if (choice !== FOLLOW && !this.list().some((a) => a.id === choice)) return false;
    this.settings = { ...this.settings, choice, colourState: this.withChoice(choice) };
    this.keep();
    this.setNative();
    this.tell();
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

  /**
   * The Layout (alpha.28 UI pass): Saral, Ek or Rekha, for every one of Drashti's own windows at once. Each is told as
   * with a change of appearance, so it is drawn at once, never moving (styles/layouts.css).
   */
  setLayout(layout: string): boolean {
    if (this.combinations && layout !== 'saral') return false;
    if (!(LAYOUTS as readonly string[]).includes(layout)) return false;
    this.settings = { ...this.settings, layout: layout as Layout };
    this.keep();
    this.tell();
    this.deps.say(`Appearance: layout ${layout}`);
    return true;
  }

  /** One of Drashti's own windows: told of every change until it closes. */
  track(win: AppearanceWindow): void {
    if (this.windows.has(win)) return;
    this.windows.add(win);
    const changed = () => {
      if (this.windows.has(win) && !win.isDestroyed())
        sendToPage(win as BrowserWindow, IPC.appearance.changed, this.nowFor(win));
    };
    win.on('show', changed);
    win.on('hide', changed);
    win.on('minimize', changed);
    win.on('restore', changed);
    win.once('closed', () => {
      this.windows.delete(win);
    });
  }

  private keep(): void {
    try {
      writeAppearance(this.deps.userData, this.settings);
    } catch (error) {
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
    if (!this.computer) return;
    const source = this.settings.choice === FOLLOW ? 'system' : this.shown().base;
    if (this.computer.themeSource !== source) this.computer.themeSource = source;
  }

  private tell(): void {
    const now = this.now();
    const background = this.background();
    for (const win of this.windows) {
      if (win.isDestroyed()) continue;
      win.setBackgroundColor(background);
      sendToPage(win as BrowserWindow, IPC.appearance.changed, { ...now, windowVisible: this.visible(win) });
    }
    for (const listener of this.listeners) listener(now);
  }
}
