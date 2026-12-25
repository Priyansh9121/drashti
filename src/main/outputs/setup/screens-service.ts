import { z } from 'zod';
import { alike, matchDisplays } from '../../../shared/screens/display-match';
import type { GroupLook } from '../../../shared/controls/looks';
import { DEFAULT_GROUP_LOOK } from '../../../shared/controls/looks';
import type { Lang } from '../../../shared/slides/model';
import { type ScreenSwitch, type ScreenSwitches, switchFor } from '../../../shared/screens/screen-switches';
import { DISPLAY_JOBS, GROUP_ROLES, jobOf } from '../../../shared/screens/screens';
import type { SetupOutput } from '../../../shared/help/setup';
import type {
  CoverOptions,
  DisplayInfo,
  DisplayKey,
  DisplayUse,
  NodeDisplays,
  ScreenConfig,
  ScreenPatch,
  ScreenStatus,
  ScreensResult,
  ScreensSnapshot,
} from '../../../shared/screens/screens';
import {
  coverOptionsSchema,
  displayIdSchema,
  GEOMETRY_REFUSED,
  groupLanguagesSchema,
  idSchema,
  nameSchema,
  screenPatchSchema,
} from '../../../shared/screens/screens-schema';
import { GEOMETRY_LIMITS, NO_GEOMETRY, widePicture } from '../../../shared/screens/screen-geometry';
import type { ScreenRepo } from '../../db/show/screens';
import type { JobFor, NotUsedDisplays } from './auto-screens';
import { memoryNotUsed } from './auto-screens';
import type { OutputManager } from '../output-manager';
import type { LooksSettings, ScreensChange, ScreensSetup } from './screens-setup';
import { undoChanges } from './screens-setup';

const sameLanguages = (a: Lang[] | null, b: Lang[] | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What screen changes do to each group's languages (look-service.ts: since Session 55 set in Screens, and kept where
 * Drashti kept them since Session 11, in the library's first Look).
 */
export interface ScreenLooks {
  /** A group's languages, as its screens show them. */
  liveLanguages(groupId: string): Lang[] | null;
  setLiveLanguages(groupId: string, languages: Lang[] | null): boolean;
  /** A new group, with these languages in every Look (null: every language). */
  groupMade(groupId: string, languages?: Lang[] | null): void;
  groupsChanged(): void;
  groupGone(groupId: string): void;
  /** Every Look's settings for every group (Keep these screens?: what Go back may put back). */
  everyLook(): LooksSettings;
  /** Groups' settings put back in Looks as they were (Go back): only those that differ from now change. */
  putGroupsBack(settings: LooksSettings): void;
}

/** Without Looks (tests of screens alone): languages kept here, as one Look's. */
export function memoryScreenLooks(): ScreenLooks {
  const langs = new Map<string, Lang[] | null>();
  return {
    liveLanguages: (id) => langs.get(id) ?? null,
    setLiveLanguages: (id, l) => {
      langs.set(id, l);
      return true;
    },
    groupMade: (id, l = null) => {
      langs.set(id, l);
    },
    groupsChanged: () => undefined,
    groupGone: (id) => {
      langs.delete(id);
    },
    everyLook: () => ({
      live: Object.fromEntries(
        [...langs].map(([id, l]): [string, GroupLook] => [id, { ...DEFAULT_GROUP_LOOK, languages: l }]),
      ),
    }),
    putGroupsBack: (settings) => {
      for (const [id, g] of Object.entries(settings['live'] ?? {})) langs.set(id, g.languages);
    },
  };
}

/** Screens on output nodes (Session 13): their displays and how their screens stand. */
export interface NodeScreens {
  displays(): NodeDisplays[];
  screenStatus(): ScreenStatus[];
}

const NO_NODES: NodeScreens = { displays: () => [], screenStatus: () => [] };

/** One output on a connected display: placed()'s key for the display, and what it shows there. */
interface Placement {
  screen: ScreenConfig;
  /** This computer's, not a node's. */
  here: boolean;
  /** "here 2", or a node's id and its display. */
  display: string;
  /** Its screen, group and role, and in a key and fill pair what it sends. */
  shows: string;
}

/** A placement as remembered: its display and what it showed there. */
const shownAs = (p: Placement) => `${p.display} | ${p.shows}`;

/**
 * The operator's screen-setup actions. Every input is validated here (it
 * arrives over IPC), then saved, then the output windows are reconciled.
 */
export class ScreensService {
  /**
   * What each screen showed as Audience or Stage switched it off (Session 51, S2-1), by switch: its display and
   * what it showed there. While its switch is off, a screen that would show just that again is left out of
   * placed(), as it comes back so, asking nothing; one turned on, added, moved or changed meanwhile counts, so Keep
   * these screens? asks at that change, as for any other.
   */
  private readonly switchedOffAs = new Map<ScreenSwitch, Map<string, string>>();

  /** The screens whose picture is being adjusted now (x27): a grid over each. Never kept: none at a start. */
  private readonly adjustingNow = new Set<string>();

  constructor(
    private readonly repo: ScreenRepo,
    private readonly outputs: OutputManager,
    private readonly listDisplays: () => DisplayInfo[],
    /** The display the operator window is on (null when outputs cannot cover it, e.g. windowed outputs). */
    private readonly operatorDisplayId: () => number | null = () => null,
    /** Each group's languages live in the Looks. */
    private readonly looks: ScreenLooks = memoryScreenLooks(),
    /** Output nodes' displays and screens. */
    private readonly nodes: NodeScreens = NO_NODES,
    /** The displays set Not used by hand (Session 55, auto-screens.ts): never taken by themselves again. */
    private readonly notUsed: NotUsedDisplays = memoryNotUsed(),
  ) {}

  /** An output on this display would cover the operator window, and the operator has not agreed. */
  private needsCoverConsent(displayId: number | null | undefined, rawOptions: unknown): ScreensResult | null {
    if (displayId === null || displayId === undefined || displayId !== this.operatorDisplayId()) return null;
    const options = coverOptionsSchema.safeParse(rawOptions ?? {});
    const agreed: CoverOptions = options.success ? options.data : {};
    if (agreed.coverOperator) return null;
    return {
      ok: false,
      confirm: 'covers-operator',
      message: 'The Drashti controls are on this display. An output here would cover them.',
    };
  }

  snapshot(): ScreensSnapshot {
    return {
      displays: this.listDisplays(),
      // Each group with its languages (Session 55: Screens has them, now that Looks are gone from the window).
      groups: this.repo.groups().map((g) => ({ ...g, languages: this.looks.liveLanguages(g.id) })),
      status: [...this.outputs.status(), ...this.nodes.screenStatus()],
      nodes: this.nodes.displays(),
      uses: this.uses(),
    };
  }

  /**
   * What each of this computer's connected displays does (Session 55): the screen given it, on or off, matched as
   * the outputs match theirs (the screens that are on first, then those off, to the displays left).
   */
  uses(): DisplayUse[] {
    const displays = this.listDisplays();
    const keyed = this.repo
      .screens()
      .filter((sc): sc is ScreenConfig & { displayKey: DisplayKey } => sc.displayKey !== null);
    const on = keyed.filter((sc) => sc.enabled);
    const off = keyed.filter((sc) => !sc.enabled);
    const onDisplay = new Map<number, ScreenConfig>();
    const place = (screens: (ScreenConfig & { displayKey: DisplayKey })[], among: readonly DisplayInfo[]) => {
      const matched = matchDisplays(
        screens.map((sc) => this.outputs.candidate(sc)),
        among,
      );
      for (const sc of screens) {
        const id = matched.get(sc.id);
        if (id !== undefined && id !== null) onDisplay.set(id, sc);
      }
    };
    place(on, displays);
    place(
      off,
      displays.filter((d) => !onDisplay.has(d.id)),
    );
    const roles = new Map(this.repo.groupIds().map((g) => [g.id, g.role]));
    return displays.map((d) => {
      const sc = onDisplay.get(d.id);
      return {
        displayId: d.id,
        screenId: sc?.id ?? null,
        groupId: sc?.groupId ?? null,
        role: sc ? (roles.get(sc.groupId) ?? null) : null,
      };
    });
  }

  /**
   * The displays known to be others than the one with this key (output-manager.ts): those set Not used, those of the
   * screens turned off, and the controls', unless it has that one's name (an output can be given it).
   */
  others({ label }: DisplayKey): { id: number; label: string }[] {
    const controls = this.listDisplays().find((d) => d.id === this.operatorDisplayId());
    return [
      ...this.notUsed.keys(),
      ...this.repo.screens().flatMap((sc) => (sc.displayKey && !sc.enabled ? [sc.displayKey] : [])),
      ...(controls && controls.label !== label ? [controls] : []),
    ];
  }

  /** The first group with this role, made ("Audience", "Stage", every language in every Look) when there is none. */
  private groupForJob(job: 'audience' | 'stage'): string {
    const found = this.repo.groups().find((g) => g.role === job);
    if (found) return found.id;
    const base = job === 'stage' ? 'Stage' : 'Audience';
    const names = new Set(this.repo.groups().map((g) => g.name));
    let name = base;
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
    const id = this.repo.createGroup(name, job);
    this.looks.groupMade(id, null);
    return id;
  }

  /** A new screen's name: its display's, or its number among the screens. */
  private nameFor(display: DisplayInfo): string {
    return display.label || `Screen ${String(this.repo.screens().length + 1)}`;
  }

  /**
   * Displays plugged in, given their jobs by themselves (Session 55, auto-screens.ts): each a screen in the first
   * group with that role, made when there is none, named after its display. Never the controls' display (left out
   * there), so nothing asks; a display used meanwhile, or gone, is passed over.
   */
  giveJobs(jobs: readonly JobFor[]): ScreensResult {
    const displays = this.listDisplays();
    const busy = new Set(this.uses().flatMap((u) => (u.screenId === null ? [] : [u.displayId])));
    let gave = 0;
    for (const { display, job } of jobs) {
      const d = displays.find((x) => x.id === display.id);
      if (!d || busy.has(d.id)) continue;
      this.repo.addScreen(this.groupForJob(job), this.nameFor(d), d.key);
      busy.add(d.id);
      gave++;
    }
    if (gave > 0) this.looks.groupsChanged();
    return this.done();
  }

  /**
   * A display's job changed by hand, one click (Session 55: Screens, a phone): the audience picture or the stage
   * (its screen moved to the first group with that role, made when there is none, or a screen made for it), or Not
   * used (its screen removed). Remembered by the display: a job given by hand is its, and Not used is never taken by
   * itself again. A display that does the job already is left as it is (a key and fill pair's sends the audience
   * picture). An output on the controls' display needs the operator's consent first, as ever.
   */
  setDisplayJob(rawDisplayId: unknown, rawJob: unknown, rawOptions?: unknown): ScreensResult {
    const displayId = displayIdSchema.safeParse(rawDisplayId);
    const job = z.enum(DISPLAY_JOBS).safeParse(rawJob);
    if (!displayId.success || !job.success)
      return this.fail('A display shows the audience picture, the stage, or nothing.');
    const display = this.listDisplays().find((d) => d.id === displayId.data);
    if (!display) return this.fail('That display is not connected any more.');
    const use = this.uses().find((u) => u.displayId === display.id);
    const screen = use?.screenId ? this.repo.screen(use.screenId) : null;
    if (job.data === 'none') {
      if (screen) this.repo.removeScreen(screen.id);
      this.notUsed.remember(display.key);
      if (screen) this.looks.groupsChanged();
      return this.done();
    }
    if (screen && jobOf(use) === job.data) {
      this.notUsed.forget(display);
      return this.done();
    }
    const consent = this.needsCoverConsent(display.id, rawOptions);
    if (consent) return consent;
    const groupId = this.groupForJob(job.data);
    // Like the display of a screen with this job that is not connected now: set up as that one is, which keeps its own,
    // as it may be the second of the same model, and the hall's cable back a minute later.
    const away = this.outputs.status().filter((st) => st.state === 'missing-display');
    const own = this.repo
      .screens()
      .find(
        (sc) =>
          this.repo.groupRole(sc.groupId) === job.data &&
          away.some((st) => st.screenId === sc.id) &&
          sc.displayKey !== null &&
          alike(sc.displayKey, display),
      );
    if (screen) this.repo.moveScreen(screen.id, groupId);
    else {
      const id = this.repo.addScreen(own?.groupId ?? groupId, this.nameFor(display), display.key);
      if (own) {
        const { canvasWidth, canvasHeight, scaling, geometry = null } = own;
        this.repo.updateScreen(id, { canvasWidth, canvasHeight, scaling, geometry });
      }
    }
    this.notUsed.forget(display);
    this.looks.groupsChanged();
    return this.done();
  }

  /**
   * One wide picture (x27, edge blend): an audience group's two to four screens, left to right in the group's order,
   * each overlapping the next by `overlap` canvas pixels. Each screen's canvas is the wide one, with its part and the
   * ramps over its inner edges; its own zoom, move and corners, and its ramps' gamma and curve, stay. Made again over
   * one already wide, at a new overlap, from the screens' own size. All or nothing.
   */
  makeWidePicture(rawGroupId: unknown, rawOverlap: unknown): ScreensResult {
    const groupId = idSchema.safeParse(rawGroupId);
    const group = groupId.success ? this.repo.groups().find((g) => g.id === groupId.data) : undefined;
    if (!group) return this.fail('That group no longer exists.');
    if (group.role !== 'audience')
      return this.fail('One wide picture is made from an audience group’s screens.');
    const { screens } = group;
    const first = screens[0];
    if (!first || screens.length < 2 || screens.length > GEOMETRY_LIMITS.wide)
      return this.fail('One wide picture is made from two to four screens side by side.');
    const size = { width: first.geometry?.part?.width ?? first.canvasWidth, height: first.canvasHeight };
    const most = Math.floor(size.width / 2);
    const overlap = z.number().int().min(1).max(most).safeParse(rawOverlap);
    if (!overlap.success)
      return this.fail(`The screens overlap by 1 to ${String(most)} pixels: at most half a screen.`);
    const wide = widePicture(screens.length, size, overlap.data);
    if (wide.canvas.width > 16384) return this.fail('That picture would be wider than 16384 pixels.');
    const changes = screens.map((s, i) => {
      const own = s.geometry ?? NO_GEOMETRY;
      const made = wide.screens[i] ?? { part: null, blend: null };
      const blend = made.blend && {
        ...made.blend,
        gamma: own.blend?.gamma ?? made.blend.gamma,
        curve: own.blend?.curve ?? made.blend.curve,
      };
      return {
        id: s.id,
        patch: {
          canvasWidth: wide.canvas.width,
          canvasHeight: wide.canvas.height,
          geometry: { ...own, part: made.part, blend },
        },
      };
    });
    if (!this.repo.updateScreens(changes)) return this.fail('That group no longer exists.');
    return this.done();
  }

  /** Separate pictures (x27): each screen of a wide picture its own canvas again, its part's size; its corners stay. */
  separatePictures(rawGroupId: unknown): ScreensResult {
    const groupId = idSchema.safeParse(rawGroupId);
    const group = groupId.success ? this.repo.groups().find((g) => g.id === groupId.data) : undefined;
    if (!group) return this.fail('That group no longer exists.');
    const changes = group.screens.flatMap((s) => {
      const g = s.geometry;
      return g?.part
        ? [
            {
              id: s.id,
              patch: {
                canvasWidth: g.part.width,
                canvasHeight: s.canvasHeight,
                geometry: { ...g, part: null, blend: null },
              },
            },
          ]
        : [];
    });
    if (!this.repo.updateScreens(changes)) return this.fail('That group no longer exists.');
    return this.done();
  }

  /**
   * A screen's picture being adjusted, or no longer (x27): while it is, its output draws a grid over the show, warped
   * with it (on a node too). Kept here only: no grid at a start, and none once the operator window loads again.
   */
  setAdjusting(rawScreenId: unknown, rawOn: unknown): ScreensResult {
    const id = idSchema.safeParse(rawScreenId);
    const on = z.boolean().safeParse(rawOn);
    if (!id.success || !on.success || this.repo.screen(id.data) === null)
      return this.fail('That screen no longer exists.');
    if (this.adjustingNow.has(id.data) === on.data) return { ok: true, snapshot: this.snapshot() };
    if (on.data) this.adjustingNow.add(id.data);
    else this.adjustingNow.delete(id.data);
    return this.done();
  }

  /** Whether a screen's picture is being adjusted now (x27): its grid. */
  adjusting(screenId: string): boolean {
    return this.adjustingNow.has(screenId);
  }

  /** No screen adjusted any more (x27): the operator window loaded again, or closed. */
  stopAdjusting(): void {
    if (this.adjustingNow.size === 0) return;
    this.adjustingNow.clear();
    this.outputs.reconcile();
  }

  private done(): ScreensResult {
    this.outputs.reconcile();
    return { ok: true, snapshot: this.snapshot() };
  }

  private fail(message: string): ScreensResult {
    return { ok: false, message };
  }

  createGroup(rawName: unknown): ScreensResult {
    const name = nameSchema.safeParse(rawName);
    if (!name.success) return this.fail('Give the group a name (up to 80 characters).');
    const id = this.repo.createGroup(name.data);
    this.looks.groupMade(id);
    return this.done();
  }

  renameGroup(rawId: unknown, rawName: unknown): ScreensResult {
    const id = idSchema.safeParse(rawId);
    const name = nameSchema.safeParse(rawName);
    if (!id.success || !name.success) return this.fail('Give the group a name (up to 80 characters).');
    if (!this.repo.renameGroup(id.data, name.data)) return this.fail('That group no longer exists.');
    return this.done();
  }

  /** Audience screens show the picture; stage screens show the performers' view. */
  setGroupRole(rawId: unknown, rawRole: unknown): ScreensResult {
    const id = idSchema.safeParse(rawId);
    const role = z.enum(GROUP_ROLES).safeParse(rawRole);
    if (!id.success || !role.success)
      return this.fail('A group shows the audience picture, the stage view, or a key and fill pair.');
    if (this.repo.groupRole(id.data) === 'stream')
      return this.fail('The stream group always shows the stream.');
    if (!this.repo.setGroupRole(id.data, role.data)) return this.fail('That group no longer exists.');
    this.repo.fixFeeds(id.data);
    // A key and fill pair draws what its role gives it (shared/controls/looks.ts roleLook): the screens follow at once.
    this.looks.groupsChanged();
    return this.done();
  }

  /** The languages a group shows of a kirtan's slides, in order; null for all of them. */
  setGroupLanguages(rawId: unknown, rawLanguages: unknown): ScreensResult {
    const id = idSchema.safeParse(rawId);
    const languages = groupLanguagesSchema.safeParse(rawLanguages);
    if (!id.success || !languages.success)
      return this.fail('A group shows every language, or one to four of them, each once.');
    if (this.repo.groupName(id.data) === null || !this.looks.setLiveLanguages(id.data, languages.data))
      return this.fail('That group no longer exists.');
    return this.done();
  }

  deleteGroup(rawId: unknown): ScreensResult {
    const id = idSchema.safeParse(rawId);
    if (!id.success) return this.fail('That group no longer exists.');
    // YouTube's card in Screens is always there (Session 26): its group stays.
    if (this.repo.groupRole(id.data) === 'stream')
      return this.fail('The stream’s group stays: it is YouTube in Screens.');
    const keys = this.repo
      .screens()
      .flatMap((sc) => (sc.groupId === id.data && sc.displayKey ? [sc.displayKey] : []));
    if (!this.repo.deleteGroup(id.data)) return this.fail('That group no longer exists.');
    this.looks.groupGone(id.data);
    // Its displays are Not used now, by hand (Session 55): never taken by themselves again.
    for (const key of keys) this.notUsed.remember(key);
    return this.done();
  }

  assignDisplay(rawGroupId: unknown, rawDisplayId: unknown, rawOptions?: unknown): ScreensResult {
    const groupId = idSchema.safeParse(rawGroupId);
    const displayId = displayIdSchema.safeParse(rawDisplayId);
    if (!groupId.success || !displayId.success) return this.fail('Choose a group and a display.');
    const groupName = this.repo.groupName(groupId.data);
    if (groupName === null) return this.fail('That group no longer exists.');
    if (this.repo.groupRole(groupId.data) === 'stream')
      return this.fail('The stream is drawn off screen: its group has no displays.');
    const display = this.listDisplays().find((d) => d.id === displayId.data);
    if (!display) return this.fail('That display is not connected any more.');
    const user = this.outputs.status().find((s) => s.displayId === display.id);
    if (user) {
      const name = this.repo.screen(user.screenId)?.name ?? 'another screen';
      return this.fail(`That display is already used by "${name}".`);
    }
    const consent = this.needsCoverConsent(display.id, rawOptions);
    if (consent) return consent;
    const count = this.repo.screens().length;
    this.repo.addScreen(groupId.data, display.label || `Screen ${count + 1}`, display.key);
    // Given a job by hand (Session 55): no longer Not used.
    this.notUsed.forget(display);
    return this.done();
  }

  /**
   * One of a node's displays shows a group (Session 13): a screen like any
   * other, on that node. A display already used by a screen is refused.
   */
  assignNodeDisplay(rawGroupId: unknown, rawNodeId: unknown, rawDisplayId: unknown): ScreensResult {
    const groupId = idSchema.safeParse(rawGroupId);
    const nodeId = idSchema.safeParse(rawNodeId);
    const displayId = displayIdSchema.safeParse(rawDisplayId);
    if (!groupId.success || !nodeId.success || !displayId.success)
      return this.fail('Choose a group and one of the node’s displays.');
    if (this.repo.groupName(groupId.data) === null) return this.fail('That group no longer exists.');
    if (this.repo.groupRole(groupId.data) === 'stream')
      return this.fail('The stream is drawn off screen: its group has no displays.');
    const node = this.nodes.displays().find((n) => n.id === nodeId.data);
    if (!node) return this.fail('That node is no longer paired.');
    const display = node.displays.find((d) => d.id === displayId.data);
    if (!display) return this.fail('That display is not connected to the node any more.');
    // Not a screen the node finds no display for: it knows this one to be another, moved up to that one's place.
    const missing = this.nodes.screenStatus().filter((st) => st.state === 'missing-display');
    const user = this.repo
      .nodeScreens(node.id)
      .find(
        ({ id, displayKey: key }) =>
          key &&
          (key.id === display.id || !missing.some((st) => st.screenId === id)) &&
          matchDisplays([{ screenId: id, key }], [display]).get(id) === display.id,
      );
    if (user) return this.fail(`That display is already used by "${user.name}".`);
    const count = this.repo.allScreens().length;
    this.repo.addScreen(
      groupId.data,
      `${node.name}: ${display.label || `Screen ${count + 1}`}`,
      display.key,
      node.id,
    );
    return this.done();
  }

  updateScreen(rawId: unknown, rawPatch: unknown, rawOptions?: unknown): ScreensResult {
    const id = idSchema.safeParse(rawId);
    const patch = screenPatchSchema.safeParse(rawPatch);
    if (!id.success) return this.fail('That screen no longer exists.');
    if (!patch.success)
      return this.fail(
        typeof rawPatch === 'object' && rawPatch !== null && 'geometry' in rawPatch
          ? GEOMETRY_REFUSED
          : 'Canvas sizes are whole numbers from 16 to 16384; names need 1 to 80 characters.',
      );
    const clean: ScreenPatch = patch.data;
    const current = this.repo.screen(id.data);
    if (!current) return this.fail('That screen no longer exists.');
    // A screen's part of one wide picture (x27) lies inside its canvas as the change leaves it, and each overlap is at
    // most half of that part (of the whole canvas without one).
    const geometry = clean.geometry;
    if (geometry) {
      const canvasWidth = clean.canvasWidth ?? current.canvasWidth;
      const { part, blend } = geometry;
      if (part && part.x + part.width > canvasWidth)
        return this.fail('A screen’s part of the picture must lie inside its canvas.');
      const half = (part?.width ?? canvasWidth) / 2;
      if (blend && (blend.left > half || blend.right > half))
        return this.fail('An overlap is at most half the screen’s part.');
    }
    if (clean.enabled === true && !current.enabled && current.displayKey && current.nodeId === null) {
      // Turning a screen back on: where would its output open?
      const displayId = matchDisplays(
        [this.outputs.candidate({ id: current.id, displayKey: current.displayKey })],
        this.listDisplays(),
      ).get(current.id);
      const consent = this.needsCoverConsent(displayId, rawOptions);
      if (consent) return consent;
    }
    if (!this.repo.updateScreen(id.data, clean)) return this.fail('That screen no longer exists.');
    return this.done();
  }

  /**
   * Turn off every output showing on the operator window's display, so the
   * controls can be reached again. They stay off (saved) until switched on.
   */
  uncoverOperator(): ScreensResult & { turnedOff?: string[] } {
    const operatorDisplay = this.operatorDisplayId();
    const covering = this.outputs
      .status()
      // A stopped output (Session 23) is still a window over its display.
      .filter(
        (s) =>
          (s.state === 'showing' || s.state === 'stopped') &&
          s.displayId !== null &&
          s.displayId === operatorDisplay,
      );
    const turnedOff: string[] = [];
    for (const s of covering) {
      if (this.repo.updateScreen(s.screenId, { enabled: false }))
        turnedOff.push(this.repo.screen(s.screenId)?.name ?? s.screenId);
    }
    return { ...this.done(), turnedOff };
  }

  /**
   * The setup wizard's outputs, all at once: each connected display shows
   * the audience picture or the stage view in its languages, or nothing.
   * A display already used by a screen keeps that screen (and its canvas),
   * moved to the right group. A group whose screens all want the same new
   * role and languages simply changes (keeping its name); otherwise each
   * output joins a group with that role and those languages, made if there
   * is none ("Audience", "Stage"). "Not used" removes the display's screen.
   * A key and fill pair's displays, offered as the audience picture (what
   * the pair sends), stay the pair's, with their feeds (Session 51). Displays
   * that are not connected are left alone. Covering the operator's display
   * needs consent first, before anything changes.
   */
  applySetup(outputs: readonly SetupOutput[], rawOptions?: unknown): ScreensResult {
    const displays = this.listDisplays();
    const wanted = outputs.filter((o) => displays.some((d) => d.id === o.displayId));
    for (const o of wanted)
      if (o.use !== 'none') {
        const consent = this.needsCoverConsent(o.displayId, rawOptions);
        if (consent) return consent;
      }
    const screens = this.repo.screens();
    const onDisplay = matchDisplays(
      screens.flatMap(({ id, displayKey }) =>
        displayKey ? [this.outputs.candidate({ id, displayKey })] : [],
      ),
      displays,
    );
    const screensOn = (displayId: number) => screens.filter((sc) => onDisplay.get(sc.id) === displayId);
    const same = sameLanguages;
    const want = new Map(wanted.map((o) => [o.displayId, o]));

    // A group whose connected screens all want the same new role and languages changes in place.
    for (const g of this.repo.groups()) {
      const asked = g.screens.flatMap((sc) => {
        const d = onDisplay.get(sc.id);
        const o = d === undefined || d === null ? undefined : want.get(d);
        return o ? [o] : [];
      });
      const first = asked[0];
      if (!first || first.use === 'none' || asked.length !== g.screens.length) continue;
      if (!asked.every((o) => o.use === first.use && same(o.languages, first.languages))) continue;
      // A key and fill pair offered as the audience picture, which is what it sends, stays a pair (Session 51).
      if (g.role !== first.use && !(g.role === 'keyfill' && first.use === 'audience'))
        this.repo.setGroupRole(g.id, first.use);
      if (!same(this.looks.liveLanguages(g.id), first.languages))
        this.looks.setLiveLanguages(g.id, first.languages);
    }
    // Then every output goes where it belongs.
    const groupFor = (use: 'audience' | 'stage', languages: Lang[] | null): string => {
      const found = this.repo
        .groups()
        .find((g) => g.role === use && same(this.looks.liveLanguages(g.id), languages));
      if (found) return found.id;
      const base = use === 'stage' ? 'Stage' : 'Audience';
      const names = new Set(this.repo.groups().map((g) => g.name));
      let name = base;
      for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
      const id = this.repo.createGroup(name, use);
      // A group the wizard makes shows its languages in every Look.
      this.looks.groupMade(id, languages);
      return id;
    };
    for (const o of wanted) {
      const display = displays.find((d) => d.id === o.displayId);
      if (!display) continue;
      const [keep, ...extra] = screensOn(o.displayId);
      for (const sc of extra) this.repo.removeScreen(sc.id);
      if (o.use === 'none') {
        if (keep) this.repo.removeScreen(keep.id);
        // Not used, by hand (Session 55): never taken by itself again.
        this.notUsed.remember(display.key);
        continue;
      }
      this.notUsed.forget(display);
      // A key and fill pair's screen shown as the audience picture stays in its pair, sending what it sent.
      if (keep && o.use === 'audience' && this.repo.groupRole(keep.groupId) === 'keyfill') {
        if (!keep.enabled) this.repo.updateScreen(keep.id, { enabled: true });
        continue;
      }
      const groupId = groupFor(o.use, o.languages);
      if (keep) {
        if (keep.groupId !== groupId || !keep.enabled) this.repo.moveScreen(keep.id, groupId);
      } else {
        const count = this.repo.screens().length;
        this.repo.addScreen(groupId, display.label || `Screen ${count + 1}`, display.key);
      }
    }
    this.looks.groupsChanged();
    return this.done();
  }

  removeScreen(rawId: unknown): ScreensResult {
    const id = idSchema.safeParse(rawId);
    const screen = id.success ? this.repo.screen(id.data) : null;
    if (!id.success || !this.repo.removeScreen(id.data)) return this.fail('That screen no longer exists.');
    // Its display is Not used now, by hand (Session 55): never taken by itself again.
    if (screen?.displayKey && screen.nodeId === null) this.notUsed.remember(screen.displayKey);
    return this.done();
  }

  // ---- Audience and Stage (Session 50): turned through here, so what their screens showed is remembered ----

  /** Which are on (output-manager.ts). */
  switches(): ScreenSwitches {
    return this.outputs.switches();
  }

  /**
   * Audience or Stage off or on, as the switches ask it (screen-switches.ts); the outputs follow. Going off, what
   * its screens show is remembered first (Session 51, S2-1). True when it changed.
   */
  setSwitch(which: ScreenSwitch, on: boolean): boolean {
    if (this.outputs.switches()[which] === on) return false;
    if (on) this.switchedOffAs.delete(which);
    else {
      const showing = new Map<string, string>();
      for (const p of this.placements())
        if (p.here && this.switchOf(p.screen) === which) showing.set(p.screen.id, shownAs(p));
      this.switchedOffAs.set(which, showing);
    }
    return this.outputs.setSwitch(which, on);
  }

  /** The switch a screen answers to, by its group's role, as the outputs' (index.ts). */
  private switchOf(screen: ScreenConfig): ScreenSwitch | null {
    return switchFor(this.repo.groupRole(screen.groupId) ?? 'audience');
  }

  /** What a screen showed as its switch went off, or undefined. */
  private shownAsSwitchedOff(screenId: string): string | undefined {
    for (const showing of this.switchedOffAs.values()) {
      const was = showing.get(screenId);
      if (was !== undefined) return was;
    }
    return undefined;
  }

  // ---- Keep these screens? (Session 50) ------------------------------------------------------------------

  /** The screen setup as it is now: every group and screen, and each group's settings in every Look. */
  setup(): ScreensSetup {
    return { ...this.repo.saved(), looks: this.looks.everyLook() };
  }

  /**
   * Go back (Session 51, S3-4): the changes undone, the last first, each only where it is still as it left the
   * screens (screens-setup.ts), so whatever else changed meanwhile stays. The outputs follow, unless only saving
   * (`savedOnly`: Drashti quitting, or starting after a stop with a change unanswered): then no window opens or
   * closes (the start opens them as they are).
   */
  undo(changes: readonly ScreensChange[], savedOnly = false): ScreensResult {
    return this.putBack(undoChanges(this.setup(), changes), savedOnly);
  }

  /**
   * Put a setup back exactly: its groups and screens, and each group's settings in each Look where they differ;
   * a group made since leaves every Look. The outputs follow, unless `savedOnly` (see undo).
   */
  putBack(setup: ScreensSetup, savedOnly = false): ScreensResult {
    for (const id of this.repo.putBack(setup)) this.looks.groupGone(id);
    this.looks.putGroupsBack(setup.looks);
    this.looks.groupsChanged();
    return savedOnly ? { ok: true, snapshot: this.snapshot() } : this.done();
  }

  /**
   * Every output on a connected display, this computer's and each node's: each screen on and given a display,
   * matched with the rest as the outputs are, so each has its own (a switched-off screen's too: it keeps its
   * display while off).
   */
  private placements(): Placement[] {
    const roles = new Map(this.repo.groupIds().map((g) => [g.id, g.role]));
    const placements: Placement[] = [];
    const place = (where: string, screens: ScreenConfig[], displays: readonly DisplayInfo[]) => {
      const on = screens.filter(
        (sc): sc is ScreenConfig & { displayKey: DisplayKey } => sc.enabled && sc.displayKey !== null,
      );
      const matched = matchDisplays(
        on.map((sc) =>
          where === 'here' ? this.outputs.candidate(sc) : { screenId: sc.id, key: sc.displayKey },
        ),
        displays,
      );
      for (const sc of on) {
        const displayId = matched.get(sc.id);
        if (displayId !== undefined && displayId !== null)
          placements.push({
            screen: sc,
            here: where === 'here',
            display: `${where} ${String(displayId)}`,
            shows: `${sc.id} ${sc.groupId} ${roles.get(sc.groupId) ?? ''}${sc.feed ? ` ${sc.feed}` : ''}`,
          });
      }
    };
    place('here', this.repo.screens(), this.listDisplays());
    for (const node of this.nodes.displays()) place(node.id, this.repo.nodeScreens(node.id), node.displays);
    return placements;
  }

  /**
   * What each display shows: every output on a connected display, this computer's ("here") and each node's, as
   * its screen, group and role, and in a key and fill pair what it sends (Session 51: the key is another
   * picture). A change that makes a display show something it did not is one Drashti asks about; turning an
   * output off is not. A screen Audience or Stage has switched off (Session 51, S2-1) is left out while it would
   * show just what it showed as its switch went off: turned off and on again meanwhile, nothing new is put on a
   * display, so nothing is asked, and the switch on puts it back where it was, asking nothing as ever. One turned
   * on that was off then, added, given another display, or changed meanwhile counts, as Session 50 had it: Keep
   * these screens? asks at that change, as it will show there once the switch is on.
   */
  placed(): Map<string, string> {
    const switchedOff = new Set(
      this.outputs
        .status()
        .filter((st) => st.state === 'switched-off')
        .map((st) => st.screenId),
    );
    const placed = new Map<string, string>();
    for (const p of this.placements()) {
      if (switchedOff.has(p.screen.id) && this.shownAsSwitchedOff(p.screen.id) === shownAs(p)) continue;
      placed.set(p.display, p.shows);
    }
    return placed;
  }
}
