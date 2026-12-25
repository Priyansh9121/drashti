import { APPROVED_COLOURS_30 } from '../../../src/shared/appearance/colours/approved-look';
import { ownPaints31 } from '../../../src/shared/appearance/colours/own-paints';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { LOWER_THIRD_DESIGNS_30 } from '../../../src/shared/lower-thirds/lifecycle/lower-third-clock';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
  COLOUR_TOKENS,
  DARK_STATES,
  DECORATION_TOKENS,
  DEFAULT_LAYOUT,
  EDITOR,
  FOLLOW,
  INTERFACE_MOTIONS,
  LAYOUTS,
  LIGHT_STATES,
  MOTION_KINDS,
} from '../../../src/shared/appearance/colours/appearances';
import { arrangementChoiceCommand } from '../../../src/shared/appearance/combinations/combination-selection';
import {
  ARRANGEMENT_IDS,
  DEFAULT_ARRANGEMENT,
} from '../../../src/shared/appearance/arrangements/arrangements';
import { SHARED_COLOUR_PALETTE_SOURCE } from '../../../src/shared/appearance/colours/shared-colour-palette';
import { PAGES } from '../../../src/shared/bridge/bridge-page';
import { BUILTIN_THEMES } from '../../../src/shared/slides/builtin-themes';
import { engineCommandSchema } from '../../../src/shared/engine/commands';
import { GROUP_COLORS, GROUP_COLOURS } from '../../../src/shared/slides/group-colors';
import { KEY_GROUPS, KEYMAP, QUICK_KEYS } from '../../../src/shared/controls/keymap';
import {
  LOOK_LAYERS,
  GROUP_LAYERS,
  SLIDE_STYLES,
  MOVEMENTS,
  DEFAULT_GROUP_LOOK,
  DEFAULT_LIVE_GROUP_LOOK,
} from '../../../src/shared/controls/looks';
import {
  ANIMATION_SPEEDS,
  DEFAULT_ANIMATION,
  LOWER_THIRD_ANIMATIONS,
} from '../../../src/shared/lower-thirds/designs/lower-third-animations';
import { REVIEWED_PICKS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-picker';
import {
  LOWER_THIRD_MOTIONS,
  LOWER_THIRD_STYLES,
  MOTION_NAMES,
  STYLE_NAMES,
} from '../../../src/shared/lower-thirds/templates/lower-third-styles';
import { TEMPLATE_REGISTRATIONS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-registration';
import {
  BEHIND_NAMES,
  COLUMN_NAMES,
  DEFAULT_MESSAGE_LOOK,
  MESSAGE_FIRST_ANIMATIONS,
  ROW_NAMES,
  WEIGHT_NAMES,
} from '../../../src/shared/messages-and-timers/message-look';
import {
  OPERATOR_MODES,
  SIMPLE_FEATURE_COMMANDS,
  SIMPLE_MODE_REFUSED_COMMANDS,
} from '../../../src/shared/controls/mode';
import { OPENING_DEFAULT, OPENING_SOUND_KINDS } from '../../../src/shared/wallpapers/opening';
import { PHASE2_PACES, PHASE2_TRANSITIONS } from '../../../src/shared/decks/phase2-transition-registry';
import { CROP_SHAPES, PLAIN, TURNS } from '../../../src/shared/slides/picture-look';
import { BUILT_IN_PIP_LAYOUTS, DEFAULT_PIP_LAYOUT_ID } from '../../../src/shared/pip/pip-layouts';
import { NO_PLAYBACK_SETTINGS } from '../../../src/shared/playlists/playback-settings';
import { QUICK_BAR_MAX, QUICK_ROW_KINDS } from '../../../src/shared/controls/quick-bar';
import {
  CANVAS_PRESETS,
  DISPLAY_JOB_WORDS,
  DISPLAY_JOBS,
  GROUP_ROLE_WORDS,
  GROUP_ROLES,
  SCALING_MODES,
  SCALING_WORDS,
  SCREEN_STATE_WORDS,
  type ScreenFeed,
  type ScreenRole,
} from '../../../src/shared/screens/screens';
import { SETUP_TOOLS, TOOLS_MENU } from '../../../src/shared/help/setup-tools';
import { SIMPLE_FEATURES } from '../../../src/shared/controls/simple-features';
import {
  STAGE_BOX_KINDS,
  STAGE_BOX_LABELS,
  STAGE_BOX_NAMES,
  STAGE_TIMER_FORMATS,
} from '../../../src/shared/stage/stage-layouts';
import {
  STAGE_TEMPLATE_NAMES,
  STAGE_TEMPLATE_NOTES,
  TEMPLATE_TIMER_NAMES,
} from '../../../src/shared/stage/stage-templates';
import {
  STREAM_LAYOUTS,
  STREAM_PRESETS,
  type LiveState,
  type RecordingState,
  type StreamHealth,
} from '../../../src/shared/stream/stream';
import { DEFAULT_REFERENCE, DEFAULT_THEME, LANG_NAMES, LANG_SHORT } from '../../../src/shared/slides/themes';
import {
  AT_ZERO_NAMES,
  DEFAULT_TIMER_LOOK,
  OVER_NAMES,
  PLACE_NAMES,
  SHAPE_NAMES,
  START_COUNTDOWN_LOOK,
} from '../../../src/shared/messages-and-timers/timer-look';
import type { ToolWindowKind } from '../../../src/shared/controls/tool-windows';
import {
  CATALOGUE_TRANSITIONS,
  TRANSITION_KINDS,
  TRANSITION_NAMES,
} from '../../../src/shared/slides/transition-registry';
import {
  DEFAULT_WHEN_ENDS,
  WALLPAPER_FADE_DEFAULT_MS,
  WALLPAPER_SECONDS_DEFAULT,
  WHEN_ENDS_NAMES,
} from '../../../src/shared/wallpapers/wallpapers';
import {
  createConsoleAppearanceService,
  type ComputerTheme,
} from '../../../src/main/appearance/appearance-service';
import {
  appearanceChoices,
  installLockedMenu,
  installMenu,
  installNodeMenu,
  type MenuActions,
} from '../../../src/main/menu/menu';
import { packaged } from '../../../src/main/app/switches';

/*
 * Pin the complete operator inventory, retaining alpha.29 features except the owner's explicit alpha.30 cuts:
 * Console is the active layout, the final 51 paints replace the old colour choices, and AI is extracted.
 * Legacy layout registries stay pinned for save compatibility. The new 94 designs and their times are pinned too.
 * Menus, pages, outputs, settings, shortcuts and every other retained feature remain guarded line by line.
 */

const built: MenuItemConstructorOptions[][] = [];
vi.mock('electron', () => ({
  Menu: {
    buildFromTemplate: (template: MenuItemConstructorOptions[]) => {
      built.push(template);
      return {};
    },
    setApplicationMenu: () => undefined,
  },
}));

/** Canonical text: keys sorted, functions and undefined left out, Sets and Maps as sorted lists. */
function canon(value: unknown): string {
  const seen = (v: unknown): unknown => {
    if (typeof v === 'function' || v === undefined) return undefined;
    if (v instanceof Set) return [...v].map(seen).sort();
    if (v instanceof Map)
      return [...(v as Map<unknown, unknown>).entries()].map(([k, x]): unknown[] => [k, seen(x)]).sort();
    if (Array.isArray(v)) return v.map((x) => seen(x) ?? null);
    if (v !== null && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(v).sort()) {
        const x = seen((v as Record<string, unknown>)[key]);
        if (x !== undefined) out[key] = x;
      }
      return out;
    }
    if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
    return v;
  };
  return JSON.stringify(seen(value));
}
const digest = (value: unknown): string =>
  createHash('sha256').update(canon(value)).digest('hex').slice(0, 16);

/** One pinned line: the value itself while short, else its size, its ids (when it has them) and a digest. */
function line(key: string, value: unknown): string {
  const text = canon(value);
  if (text.length <= 400) return `${key} = ${text}`;
  const ids = Array.isArray(value)
    ? value.map((x: unknown) =>
        x !== null && typeof x === 'object'
          ? ((x as { id?: unknown; kind?: unknown; name?: unknown }).id ??
            (x as { kind?: unknown }).kind ??
            (x as { name?: unknown }).name ??
            '?')
          : x,
      )
    : null;
  return `${key} = ${ids ? `ids=${canon(ids)} ` : `keys=${canon(Object.keys(value as object).sort())} `}size=${text.length} sha=${digest(value)}`;
}

/** Active axes approved by the owner on 20 December; legacy values remain compatibility data. */
const ACTIVE_ARRANGEMENTS = ['console'] as const;

/** AI removed by the owner is excluded; caption files remain. */
const AI =
  /caption(?!s?[- ]?file)|translat(e|ion)[- ]?engine|liveTranslation|speech|whisper|indic|model[- ]?pack|ocr|read ?words/iu;

class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

function appearanceService() {
  const service = createConsoleAppearanceService({
    userData: mkdtempSync(join(tmpdir(), 'drashti-inventory-')),
    say: () => undefined,
    cores: 8,
    chip: () => 'yes',
  });
  const computer = new Computer(true);
  service.start(computer);
  return { service, computer };
}

/** What a page draws in, for the appearance shown now: its base, look and every CSS value. */
function drawn(service: ReturnType<typeof appearanceService>['service'], id: string | null): string {
  const now = service.now();
  if (id !== null) expect(now.id).toBe(id);
  // Keep the old inventory golden intact. The four approved contrast roles are
  // extensions, checked independently rather than silently updating the snapshot.
  const extension = ['live-words', 'onair-words', 'divider-active', 'rail-ring'];
  const approved = APPROVED_COLOURS_30.find((entry) => entry.id === now.id)?.t;
  // One's own has the same paints, worked out from its main colour, and is held to the same (alpha.31).
  const paints = approved ?? ownPaints31(service.shown());
  for (const role of extension) expect(Object.hasOwn(now.vars, `--console-${role}`), role).toBe(true);
  for (const [role, ground] of [
    ['live-words', paints.live],
    ['onair-words', paints.ac],
  ] as const)
    expect(contrastRatio(now.vars[`--console-${role}`] ?? '', ground)).toBeGreaterThanOrEqual(4.5);
  for (const ground of [paints.bg, paints.s1, paints.s2, paints.s3])
    expect(contrastRatio(now.vars['--console-divider-active'] ?? '', ground)).toBeGreaterThanOrEqual(3);
  for (const ground of [paints.s1, paints.s2, paints.s3])
    expect(contrastRatio(now.vars['--console-rail-ring'] ?? '', ground)).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(now.vars['--color-header-ring'] ?? '', paints.hd)).toBeGreaterThanOrEqual(3);
  const omitted = new Set(extension.map((role) => `--console-${role}`));
  const pinned = Object.fromEntries(Object.entries(now.vars).filter(([role]) => !omitted.has(role)));
  if (approved) pinned['--color-header-ring'] = approved.fr;
  return `${now.base} look=${canon(now.look)} vars=${Object.keys(pinned).length}:${digest(pinned)}`;
}

function colourLines(): string[] {
  const { service, computer } = appearanceService();
  const lines: string[] = [];
  for (const arrangement of ACTIVE_ARRANGEMENTS) {
    expect(service.choose(arrangementChoiceCommand(arrangement))).toBe(true);
    const list = service.list();
    lines.push(`colours.${arrangement}.count = ${list.length}`);
    for (const a of list) {
      expect(service.choose(a.id)).toBe(true);
      lines.push(
        `colours.${arrangement}.${a.id} = ${canon(a.name)} ${canon(a.family ?? null)} ${drawn(service, a.id)}`,
      );
    }
    expect(service.choose(FOLLOW)).toBe(true);
    for (const dark of [true, false]) {
      computer.shouldUseDarkColors = dark;
      computer.emit('updated');
      lines.push(
        `colours.${arrangement}.follow-${dark ? 'dark' : 'light'} = ${service.now().id} ${drawn(service, null)}`,
      );
    }
    computer.shouldUseDarkColors = true;
    computer.emit('updated');
  }
  // One's own colour (Session 40), measured and drawn in every arrangement.
  const made = service.make({ name: 'Inventory', base: 'dark', accent: '#5aa2ff' });
  expect(made.ok).toBe(true);
  if (!made.ok) return lines;
  for (const arrangement of ACTIVE_ARRANGEMENTS) {
    service.choose(arrangementChoiceCommand(arrangement));
    service.choose(made.id);
    lines.push(`colours.${arrangement}.own-sample = ${drawn(service, made.id)}`);
  }
  return lines;
}

/** A menu item as shown: words, role, kind, key, tick and state; its submenu in order. */
function shown(item: MenuItemConstructorOptions): unknown {
  return {
    id: item.id,
    label: item.label,
    role: item.role,
    type: item.type,
    accelerator: item.accelerator,
    registerAccelerator: item.registerAccelerator,
    checked: item.checked,
    enabled: item.enabled,
    visible: item.visible,
    submenu: Array.isArray(item.submenu) ? item.submenu.map(shown) : undefined,
  };
}

const nothing = () => undefined;
function menuActions(
  mode: 'pro' | 'simple',
  simpleOnly: boolean,
  choices: MenuActions['appearance']['choices'],
) {
  const actions: MenuActions = {
    mode,
    simpleOnly,
    switchMode: nothing,
    setUpScreens: nothing,
    zoomWindow: nothing,
    accessList: nothing,
    reloadOperator: nothing,
    undo: { accelerator: 'CommandOrControl+Z', run: nothing },
    redo: { run: nothing },
    uncoverControls: { accelerator: 'CommandOrControl+Shift+U', run: nothing },
    saveDiagnostics: nothing,
    logDays: () => ['2026-12-17', '2026-12-16'],
    reportProblem: nothing,
    automaticErrorReports: nothing,
    importFromLink: nothing,
    backUpLibrary: nothing,
    restoreLibrary: nothing,
    useAsNode: nothing,
    anotherGmail: nothing,
    scheduledBackups: nothing,
    eventsOut: nothing,
    dropFolder: nothing,
    opening: nothing,
    checkForUpdates: nothing,
    keyboardShortcuts: nothing,
    manual: nothing,
    guides: nothing,
    help: { on: true, toggle: nothing },
    about: nothing,
    tools: nothing,
    simpleFeatures: nothing,
    priority: { ahead: false, toggle: nothing },
    deckAnimations: { on: true, toggle: nothing },
    extras: { shown: false, toggle: nothing },
    safeAreas: { shown: false, toggle: nothing },
    appearance: { choices, chosen: FOLLOW, choose: nothing, open: nothing },
    screenSwitches: { on: { audience: true, stage: true }, toggle: nothing },
    diagnostics: {
      crashOperator: nothing,
      crashOutputs: nothing,
      runSelfTest: nothing,
      openGallery: nothing,
    },
  };
  return actions;
}

function onPlatform<T>(platform: 'darwin' | 'win32', run: () => T): T {
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  try {
    return run();
  } finally {
    if (was) Object.defineProperty(process, 'platform', was);
  }
}

function menuLines(): string[] {
  // Ask once, on this computer's own platform, before onPlatform pretends to be another: packaged() keeps its
  // first answer, and a Windows path read with Mac rules looks packaged, which hides Developer Tools.
  expect(packaged(), 'the unit run is a development run').toBe(false);
  const { service } = appearanceService();
  const choices = appearanceChoices(service.list());
  const lines: string[] = [];
  for (const platform of ['darwin', 'win32'] as const) {
    const kinds = [
      ['pro', () => installMenu(menuActions('pro', false, choices))],
      ['simple', () => installMenu(menuActions('simple', false, choices))],
      ['simple-only', () => installMenu(menuActions('simple', true, choices))],
      [
        'node',
        () =>
          installNodeMenu({
            priority: { ahead: false, toggle: nothing },
            saveDiagnostics: nothing,
            logDays: () => ['2026-12-17'],
            reportProblem: nothing,
            diagnostics: { runSelfTest: nothing, crashWindow: nothing, crashOutputs: nothing },
          }),
      ],
      ['locked', () => installLockedMenu()],
    ] as const;
    for (const [kind, install] of kinds) {
      onPlatform(platform, install);
      const template = built.at(-1) ?? [];
      for (const [i, top] of template.entries()) {
        const name = `${String(i).padStart(2, '0')}-${top.label ?? top.role ?? top.id ?? '?'}`;
        const item = shown(top) as { submenu?: unknown[] };
        const { submenu: topSubmenu, ...topRest } = item;
        lines.push(
          `menu.${platform}.${kind}.${name} = ${canon(topRest)}${topSubmenu ? ` (${topSubmenu.length})` : ''}`,
        );
        const walk = (list: unknown[] | undefined, path: string) => {
          for (const [j, child] of (list ?? []).entries()) {
            const c = child as {
              id?: string;
              label?: string;
              role?: string;
              type?: string;
              submenu?: unknown[];
            };
            const childName = `${path} > ${String(j).padStart(2, '0')} ${c.label ?? c.role ?? c.type ?? '?'}`;
            const { submenu, ...rest } = c;
            // View › Appearance lists the arrangement's colour combinations (each pinned under colours.*): here as
            // one line, their count, order, words and ticks digested.
            const one = c.id === 'appearance' && submenu ? ` sha=${digest(submenu)}` : '';
            lines.push(
              `menu.${platform}.${kind}.${childName} = ${canon(rest)}${submenu ? ` (${submenu.length})` : ''}${one}`,
            );
            if (!one) walk(submenu, childName);
          }
        };
        walk(topSubmenu, name);
      }
    }
  }
  return lines;
}

/** The names of the settings Main keeps (SettingsRepo, "setting.<name>"), read from its own source. */
function settingNames(): string[] {
  const root = join(__dirname, '../../../src');
  const names = new Set<string>();
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (/\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name)) {
        const text = readFileSync(path, 'utf8');
        for (const m of text.matchAll(/\bsettings\??\.(?:get|set)\(\s*['"`]([^'"`]+)['"`]/gu)) {
          const name = m[1] ?? '';
          if (!AI.test(name) && !AI.test(relative(root, path))) names.add(name);
        }
      }
    }
  };
  for (const part of ['main', 'shared', 'preload']) visit(join(root, part));
  return [...names].sort();
}

/** The operator's commands (shared/engine/commands.ts): every action a page, phone or tool can ask of the show. */
function commandTypes(): string[] {
  const options = (engineCommandSchema as unknown as { options: { shape: { type: { value: string } } }[] })
    .options;
  return options
    .map((o) => o.shape.type.value)
    .filter((t) => !AI.test(t))
    .sort();
}

const notAi = (list: readonly string[]) => list.filter((x) => !AI.test(x));

function registryLines(): string[] {
  const entries: [string, unknown][] = [
    // Layouts (alpha.29's twenty arrangements; their geometry is pinned in the renderer's own inventory).
    ['layouts.arrangements', ACTIVE_ARRANGEMENTS],
    ['layouts.legacy-arrangements', ARRANGEMENT_IDS],
    ['layouts.arrangement-default', 'console'],
    ['layouts.legacy-arrangement-default', DEFAULT_ARRANGEMENT],
    ['layouts.layouts', ['saral']],
    ['layouts.legacy-layouts', LAYOUTS],
    ['layouts.layout-default', 'saral'],
    ['layouts.legacy-layout-default', DEFAULT_LAYOUT],
    ['layouts.interface-motions', INTERFACE_MOTIONS],
    ['layouts.motion-kinds', MOTION_KINDS],
    // Colours beyond the catalogues.
    ['colours.approved-30', APPROVED_COLOURS_30],
    ['colours.colour-tokens', COLOUR_TOKENS],
    ['colours.decoration-tokens', DECORATION_TOKENS],
    ['colours.editor-marks', EDITOR],
    ['colours.dark-states', DARK_STATES],
    ['colours.light-states', LIGHT_STATES],
    ['colours.shared-palette', SHARED_COLOUR_PALETTE_SOURCE],
    ['colours.group-colours', GROUP_COLOURS],
    ['colours.group-colour-order', GROUP_COLORS],
    ['colours.slide-themes', BUILTIN_THEMES],
    // Windows and pages.
    ['windows.pages', PAGES],
    ['windows.setup-tools', SETUP_TOOLS],
    ['windows.tools-menu', TOOLS_MENU],
    // Outputs.
    ['outputs.group-roles', GROUP_ROLES],
    ['outputs.group-role-words', GROUP_ROLE_WORDS],
    ['outputs.display-jobs', DISPLAY_JOBS],
    ['outputs.display-job-words', DISPLAY_JOB_WORDS],
    ['outputs.screen-state-words', SCREEN_STATE_WORDS],
    ['outputs.scaling', SCALING_MODES],
    ['outputs.scaling-words', SCALING_WORDS],
    ['outputs.canvas-presets', CANVAS_PRESETS],
    ['outputs.stream-layouts', STREAM_LAYOUTS],
    ['outputs.stream-presets', STREAM_PRESETS],
    ['outputs.pip-layouts', BUILT_IN_PIP_LAYOUTS],
    ['outputs.pip-layout-default', DEFAULT_PIP_LAYOUT_ID],
    // Settings and their defaults.
    ['settings.names', settingNames()],
    ['settings.operator-modes', OPERATOR_MODES],
    ['settings.simple-features', SIMPLE_FEATURES],
    ['settings.simple-feature-commands', SIMPLE_FEATURE_COMMANDS],
    ['settings.simple-refused-commands', notAi(SIMPLE_MODE_REFUSED_COMMANDS)],
    ['settings.playback-default', NO_PLAYBACK_SETTINGS],
    ['settings.opening-default', OPENING_DEFAULT],
    ['settings.opening-sound-kinds', OPENING_SOUND_KINDS],
    ['settings.theme-default', DEFAULT_THEME],
    ['settings.reference-default', DEFAULT_REFERENCE],
    ['settings.languages', LANG_NAMES],
    ['settings.language-short', LANG_SHORT],
    ['settings.quick-bar', { max: QUICK_BAR_MAX, kinds: QUICK_ROW_KINDS }],
    [
      'settings.wallpaper',
      {
        seconds: WALLPAPER_SECONDS_DEFAULT,
        fade: WALLPAPER_FADE_DEFAULT_MS,
        ends: DEFAULT_WHEN_ENDS,
        names: WHEN_ENDS_NAMES,
      },
    ],
    // Keys.
    ['keys.keymap', KEYMAP.filter((b) => !AI.test(b.action))],
    ['keys.groups', KEY_GROUPS],
    ['keys.quick', QUICK_KEYS],
    ['commands.engine', commandTypes()],
    // Looks, lower thirds, transitions, timers, messages, stage.
    ['looks.layers', LOOK_LAYERS],
    ['looks.group-layers', GROUP_LAYERS],
    ['looks.slide-styles', SLIDE_STYLES],
    ['looks.movements', MOVEMENTS],
    ['looks.group-default', DEFAULT_GROUP_LOOK],
    ['looks.live-group-default', DEFAULT_LIVE_GROUP_LOOK],
    ['looks.picture', { plain: PLAIN, crops: CROP_SHAPES, turns: TURNS }],
    ['lower-thirds.styles', LOWER_THIRD_STYLES],
    ['lower-thirds.style-names', STYLE_NAMES],
    ['lower-thirds.motions', LOWER_THIRD_MOTIONS],
    ['lower-thirds.motion-names', MOTION_NAMES],
    ['lower-thirds.animations', LOWER_THIRD_ANIMATIONS],
    ['lower-thirds.animation-speeds', ANIMATION_SPEEDS],
    ['lower-thirds.animation-default', DEFAULT_ANIMATION],
    ['lower-thirds.picks-29', REVIEWED_PICKS_29],
    ['lower-thirds.templates-29', TEMPLATE_REGISTRATIONS_29],
    ['lower-thirds.templates-30', LOWER_THIRD_DESIGNS_30],
    ['transitions.kinds', TRANSITION_KINDS],
    ['transitions.names', TRANSITION_NAMES],
    ['transitions.catalogue', CATALOGUE_TRANSITIONS],
    ['transitions.phase2', PHASE2_TRANSITIONS],
    ['transitions.phase2-paces', PHASE2_PACES],
    ['timers.default-look', DEFAULT_TIMER_LOOK],
    ['timers.start-countdown-look', START_COUNTDOWN_LOOK],
    ['timers.words', { places: PLACE_NAMES, over: OVER_NAMES, shapes: SHAPE_NAMES, atZero: AT_ZERO_NAMES }],
    ['messages.default-look', DEFAULT_MESSAGE_LOOK],
    [
      'messages.words',
      { rows: ROW_NAMES, columns: COLUMN_NAMES, behind: BEHIND_NAMES, weights: WEIGHT_NAMES },
    ],
    ['messages.first-animations', MESSAGE_FIRST_ANIMATIONS],
    ['stage.box-kinds', STAGE_BOX_KINDS],
    ['stage.box-names', STAGE_BOX_NAMES],
    ['stage.box-labels', STAGE_BOX_LABELS],
    ['stage.timer-formats', STAGE_TIMER_FORMATS],
    [
      'stage.templates',
      { names: STAGE_TEMPLATE_NAMES, notes: STAGE_TEMPLATE_NOTES, timers: TEMPLATE_TIMER_NAMES },
    ],
  ];
  return entries.map(([key, value]) => line(key, value));
}

/** The built pages (electron.vite.config.ts's renderer inputs) and their HTML files. */
function pageLines(): string[] {
  const root = join(__dirname, '..', '..', '..');
  const config = readFileSync(join(root, 'electron.vite.config.ts'), 'utf8');
  const inputs = [
    ...config.matchAll(/^\s*'?([a-z-]+)'?: resolve\('src\/renderer\/([a-z-]+)\.html'\)/gmu),
  ].map((m) => `${m[1]}=${m[2]}`);
  const html = readdirSync(join(root, 'src', 'renderer')).filter((f) => f.endsWith('.html'));
  return [line('windows.renderer-inputs', inputs.sort()), line('windows.html', html.sort())];
}

const PIN = './lists/main.txt';

describe('alpha.30 inventory: features retained with owner-approved Console, colours and AI cuts', () => {
  it('pins every layout, colour, menu item, page, output kind, setting, key and look', async () => {
    const lines = [...registryLines(), ...pageLines(), ...menuLines(), ...colourLines()];
    expect(
      lines.filter((l) => AI.test(l.split(' = ')[0] ?? '')),
      'no AI is pinned',
    ).toEqual([]);
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(PIN);
  }, 120_000);

  it('keeps every output and window kind (types)', () => {
    expectTypeOf<ScreenRole>().toEqualTypeOf<'audience' | 'stage' | 'stream' | 'keyfill' | 'other'>();
    expectTypeOf<ScreenFeed>().toEqualTypeOf<'fill' | 'key'>();
    expectTypeOf<ToolWindowKind>().toEqualTypeOf<'messages' | 'timers' | 'pip'>();
    expectTypeOf<LiveState>().toEqualTypeOf<'off' | 'starting' | 'live' | 'reconnecting' | 'ending'>();
    expectTypeOf<RecordingState>().toEqualTypeOf<'off' | 'starting' | 'recording'>();
    expectTypeOf<StreamHealth>().toEqualTypeOf<'good' | 'struggling' | 'reconnecting' | 'off'>();
  });
});
