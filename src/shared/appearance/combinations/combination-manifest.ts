import type { ReferenceArrangementId } from '../arrangements/arrangements';
import jklConsumerPolicy from '../colours/core-consumer-bindings.v1.json';
import mopConsumerPolicy from '../colours/mop-core-consumer-bindings.v1.json';
import rowFillPolicy from '../colours/core-row-fills.v1.json';
import qrConsumerPolicy from '../colours/qr-core-consumer-bindings.v1.json';
import stConsumerPolicy from '../colours/st-core-consumer-bindings.v1.json';
import {
  APPROVED_ARRANGEMENT_IDS,
  isApprovedArrangementId,
  isExpansionArrangementId,
  expansionColourContext,
  expansionRegistration,
  type ApprovedArrangementId,
} from '../arrangements/arrangement-registration';
import { expansionColourTopology } from '../colours/expansion-colour-topology';
import {
  SHARED_COLOUR_PALETTE_SOURCE,
  SHARED_COLOUR_PALETTE_VERSION,
  SHARED_TOOL_PALETTE,
  SHARED_GROUP_PALETTE,
} from '../colours/shared-colour-palette';
import {
  CLEAR_COLOUR_IDS,
  COMBINATION_TOOL_IDS,
  FRAME_ON_CARD_TOKENS,
  WALLPAPER_COLOUR_TOKENS,
  NIGHT_BAND_STRIPE_TOKENS,
  GROUP_COLOUR_CONTEXTS,
  GROUP_COLOUR_SLUGS,
  TOOL_COLOUR_CONTEXTS,
  clearTokenName,
  groupTokenName,
  toolTokenName,
} from './combination-contract';
import { COMBINATION_ID_PATTERN, OPAQUE_HEX_PATTERN } from '../arrangements/layout-token-generator';

/** All twenty approved grids; unrelated to the preserved type/density Layout setting. */
export const DRAFT_ARRANGEMENTS = APPROVED_ARRANGEMENT_IDS;
export type DraftArrangement = ApprovedArrangementId;
export const COMBINATION_MANIFEST_REVISION = 11;
export const ROLE_INVENTORY_REVISION = 5;
export const CORE_DISPLAY_GROUP = 'Default';

/** Ordinary reference names only; these are no longer arrangement defaults. */
export const REFERENCE_COMBINATIONS = {
  console: { id: 'console', name: 'Console' },
  night: { id: 'night-studio', name: 'Night studio' },
  daylight: { id: 'daylight-bands', name: 'Daylight bands' },
} as const;

export const SYSTEM_DEFAULT_IDS = { dark: 'black', light: 'white' } as const;
export const CORE_COMBINATIONS = [
  { id: 'black', name: 'Black', base: 'dark' },
  { id: 'white', name: 'White', base: 'light' },
  { id: 'graphite', name: 'Graphite', base: 'dark' },
  { id: 'slate', name: 'Slate', base: 'dark' },
  { id: 'ash', name: 'Ash', base: 'light' },
  { id: 'saffron', name: 'Saffron', base: 'light' },
  { id: 'teal', name: 'Teal', base: 'dark' },
  { id: 'indigo', name: 'Indigo', base: 'light' },
  { id: 'plum', name: 'Plum', base: 'dark' },
  { id: 'rich-gold', name: 'Rich gold', base: 'dark' },
] as const;

export const COMBINATION_ZONES = ['top', 'left', 'middle', 'right', 'desk', 'bar'] as const;
const zoneRole = (zone: string, role: string) => `--zone-${zone}-${role}`;
const zoneBase = ['surface', 'band', 'text', 'muted', 'on-band', 'edge', 'line'];
const extraRoles = {
  left: ['selected', 'selected-edge'],
  middle: ['card', 'on-card'],
  right: ['live-edge', 'next-text', 'live-label', 'on-live-label'],
  bar: ['blackout', 'on-blackout'],
  desk: ['meter', 'meter-hot'],
};

export const COLOUR_RULES = {
  R1: { words: 4.5, marks: 3, compareUnrounded: true },
  R2: { ratio: 1.6, deltaE: 15, dividerWidthPx: 2, dividerContrast: 3, dividerScope: 'bar-only' },
  R3: { ratio: 1.12, deltaE: 5 },
  R4: {
    normalDeltaE: 15,
    cvdAdjacentDeltaE: 8,
    cvdAnyDeltaE: 3,
    reservedDeltaE: 15,
    hueTolerance: 12,
    chromaMinByShade: { light: 30, deep: 20 },
    slateChromaMax: 10,
  },
  R5: { deltaE: 10, blankChromaMax: 10 },
  R6: {
    deltaE: 20,
    cvdDeltaE: 8,
    widthPx: 2,
    liveStyle: 'solid',
    nextStyle: 'dashed',
    previewPairArrangements: ['studio'],
  },
  R7: { deltaE: 12, minDifferentSurfaces: 2 },
  R8: { minEntries: 50, minFamilies: 8, maxPerFamily: 10, minDark: 15, minLight: 15 },
} as const;

export const TOOL_IDENTITY_ORDER = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'picture-in-picture',
  'slate',
] as const;
const hueCentres = {
  audio: 305,
  stage: 185,
  messages: 255,
  chat: 345,
  timers: 115,
  'lower-thirds': 215,
  'video-inputs': 145,
  'picture-in-picture': 280,
};

export interface AaPair {
  id: string;
  rule: 'R1';
  foreground: string;
  background: string;
  floor: 3 | 4.5;
}

export interface ZonePair {
  id: string;
  rule: 'R2';
  kind: 'main' | 'bar';
  left: string;
  right: string;
  ratioMin: number;
  deltaEMin: number;
  divider: { role: string; widthPx: number; contrastMin: number } | null;
}

/** Pure metadata only. Palette values and the common numerical acceptance implementation are not here. */
export function combinationManifest(arrangement: DraftArrangement) {
  if (!isApprovedArrangementId(arrangement)) throw new Error('Unknown arrangement; no palette is borrowed.');
  const expansion = isExpansionArrangementId(arrangement) ? expansionColourContext(arrangement) : null;
  const topology = expansion ? expansionColourTopology(arrangement) : null;
  const side = expansion?.side ?? (arrangement === 'studio' || arrangement === 'big-live');
  const striped = arrangement === 'night' || expansion?.coreGround === 'B';
  const cues = arrangement === 'cue-list' || expansion?.slides === 'cues';
  const chipZone = expansion?.chipZone ?? (arrangement === 'daylight' ? 'right' : 'top');
  const zones: readonly string[] = side ? [...COMBINATION_ZONES, 'side'] : COMBINATION_ZONES;
  const roles = zones.flatMap((zone) => zoneBase.map((role) => zoneRole(zone, role)));
  for (const [zone, names] of Object.entries(extraRoles))
    roles.push(...names.map((role) => zoneRole(zone, role)));
  for (const tool of COMBINATION_TOOL_IDS)
    roles.push(...TOOL_COLOUR_CONTEXTS.map((context) => toolTokenName(tool, context)));
  for (const slug of Object.values(GROUP_COLOUR_SLUGS))
    roles.push(...GROUP_COLOUR_CONTEXTS.map((context) => groupTokenName(slug, context)));
  roles.push(
    ...CLEAR_COLOUR_IDS.map(clearTokenName),
    ...Object.values(FRAME_ON_CARD_TOKENS),
    ...Object.values(WALLPAPER_COLOUR_TOKENS),
  );
  const stripes = striped ? ['left', 'middle', 'right', 'desk'] : [];
  roles.push(...stripes.map((zone) => zoneRole(zone, 'stripe')));
  if (striped) roles.push(NIGHT_BAND_STRIPE_TOKENS.library, NIGHT_BAND_STRIPE_TOKENS.playlist);
  if (arrangement === 'studio')
    roles.push(zoneRole('right', 'next-edge'), zoneRole('right', 'on-next-label'));
  if (cues) roles.push(...['row-alt', 'live-row', 'next-row'].map((role) => zoneRole('middle', role)));
  roles.sort();

  const aaPairs: AaPair[] = [];
  const aa = (id: string, foreground: string, background: string, floor: 3 | 4.5) => {
    aaPairs.push({ id, rule: 'R1', foreground, background, floor });
  };
  for (const zone of zones) {
    for (const word of ['text', 'muted'])
      aa(`${zone}-${word}`, zoneRole(zone, word), zoneRole(zone, 'surface'), 4.5);
    aa(`${zone}-band-words`, zoneRole(zone, 'on-band'), zoneRole(zone, 'band'), 4.5);
    aa(`${zone}-control-edges`, zoneRole(zone, 'edge'), zoneRole(zone, 'surface'), 3);
  }
  for (const word of ['text', 'muted'])
    aa(`selected-${word}`, zoneRole('left', word), zoneRole('left', 'selected'), 4.5);
  aa('selected-edge', zoneRole('left', 'selected-edge'), zoneRole('left', 'selected'), 3);
  aa('card-words', zoneRole('middle', 'on-card'), zoneRole('middle', 'card'), 4.5);
  aa('program-edge', zoneRole('right', 'live-edge'), zoneRole('right', 'surface'), 3);
  aa('up-next-words', zoneRole('right', 'next-text'), zoneRole('right', 'surface'), 4.5);
  aa('live-label-mark', zoneRole('right', 'live-label'), zoneRole('right', 'surface'), 3);
  aa('live-label-words', zoneRole('right', 'on-live-label'), zoneRole('right', 'live-label'), 4.5);
  aa('blackout-words', zoneRole('bar', 'on-blackout'), zoneRole('bar', 'blackout'), 4.5);
  for (const meter of ['meter', 'meter-hot'])
    aa(`desk-${meter}`, zoneRole('desk', meter), zoneRole('desk', 'surface'), 3);
  aa('next-button-words', zoneRole('right', 'surface'), zoneRole('right', 'text'), 4.5);
  for (const tool of COMBINATION_TOOL_IDS) {
    aa(`${tool}-chip`, toolTokenName(tool, 'chrome'), zoneRole(chipZone, 'surface'), 3);
    aa(`${tool}-glyph`, toolTokenName(tool, 'on-chrome'), toolTokenName(tool, 'chrome'), 4.5);
    aa(`${tool}-list`, toolTokenName(tool, 'list'), zoneRole('left', 'surface'), 3);
    aa(`${tool}-selected-list`, toolTokenName(tool, 'list'), zoneRole('left', 'selected'), 3);
    aa(`${tool}-open-band`, toolTokenName(tool, 'live'), zoneRole(side ? 'side' : 'right', 'band'), 3);
    aa(`${tool}-desk`, toolTokenName(tool, 'desk'), zoneRole('desk', 'surface'), 3);
  }
  for (const slug of Object.values(GROUP_COLOUR_SLUGS)) {
    aa(`${slug}-stage`, groupTokenName(slug, 'stage'), zoneRole('middle', 'surface'), 3);
    aa(`${slug}-card`, groupTokenName(slug, 'card'), zoneRole('middle', 'card'), 3);
  }
  for (const clear of CLEAR_COLOUR_IDS)
    aa(`clear-${clear}`, clearTokenName(clear), zoneRole('bar', 'surface'), 3);
  aa(
    'wallpaper-edge',
    WALLPAPER_COLOUR_TOKENS.edge,
    zoneRole(expansion?.wallpaperZone ?? (arrangement === 'mirror' ? 'right' : 'left'), 'surface'),
    3,
  );
  for (const [state, role] of Object.entries(FRAME_ON_CARD_TOKENS))
    aa(`card-frame-${state}`, role, zoneRole('middle', 'card'), 3);
  for (const zone of stripes) aa(`${zone}-stripe`, zoneRole(zone, 'stripe'), zoneRole(zone, 'band'), 3);
  if (striped) {
    aa('library-stripe', NIGHT_BAND_STRIPE_TOKENS.library, zoneRole('left', 'band'), 3);
    aa('playlist-stripe', NIGHT_BAND_STRIPE_TOKENS.playlist, zoneRole('left', 'band'), 3);
  }

  const wallpaperColumn = expansion?.wallpaperZone ?? (arrangement === 'mirror' ? 'right' : 'left');
  aa('wallpaper-chosen-frame', WALLPAPER_COLOUR_TOKENS.chosenEdge, zoneRole(wallpaperColumn, 'surface'), 3);
  aa('wallpaper-chosen-words', WALLPAPER_COLOUR_TOKENS.onChosen, WALLPAPER_COLOUR_TOKENS.chosenEdge, 4.5);
  aa('wallpaper-on-toggle', WALLPAPER_COLOUR_TOKENS.toggleFill, zoneRole(wallpaperColumn, 'surface'), 3);
  aa('wallpaper-on-toggle-words', WALLPAPER_COLOUR_TOKENS.onToggle, WALLPAPER_COLOUR_TOKENS.toggleFill, 4.5);
  aa('wallpaper-picker-count', zoneRole(wallpaperColumn, 'muted'), zoneRole(wallpaperColumn, 'band'), 4.5);
  if (wallpaperColumn !== 'left')
    aa(
      'wallpaper-picker-open-words',
      zoneRole(wallpaperColumn, 'text'),
      zoneRole(wallpaperColumn, 'band'),
      4.5,
    );
  for (const use of ['name', 'hint', 'f12'])
    aa(
      `wallpaper-${use}`,
      zoneRole(wallpaperColumn, use === 'name' ? 'text' : 'muted'),
      zoneRole(wallpaperColumn, 'surface'),
      4.5,
    );

  if (arrangement === 'studio') {
    aa('preview-next-edge', zoneRole('right', 'next-edge'), zoneRole('right', 'surface'), 3);
    aa('preview-next-label', zoneRole('right', 'on-next-label'), zoneRole('right', 'next-edge'), 4.5);
  }
  if (cues) {
    for (const word of ['text', 'muted'])
      aa(`alternate-row-${word}`, zoneRole('middle', word), zoneRole('middle', 'row-alt'), 4.5);
    for (const state of ['live', 'next'])
      aa(`${state}-row-mark`, zoneRole('middle', `${state}-row`), zoneRole('middle', 'surface'), 3);
  }

  const zonePairs: ZonePair[] = [];
  const main = (a: string, b: string) =>
    zonePairs.push({
      id: `${a}-${b}`,
      rule: 'R2',
      kind: 'main',
      left: zoneRole(a, 'surface'),
      right: zoneRole(b, 'surface'),
      ratioMin: COLOUR_RULES.R2.ratio,
      deltaEMin: COLOUR_RULES.R2.deltaE,
      divider: null,
    });
  const baseMain = [
    ['left', 'middle'],
    ['middle', 'right'],
    ['right', 'desk'],
  ] as const;
  const sideMain = [
    ['left', 'right'],
    ['left', 'middle'],
    ['right', 'middle'],
    ['right', 'side'],
    ['middle', 'side'],
    ['side', 'desk'],
  ] as const;
  const touching: Record<ReferenceArrangementId, readonly (readonly [string, string])[]> = {
    console: baseMain,
    night: [...baseMain, ['right', 'top'], ['desk', 'top']],
    daylight: baseMain,
    mirror: [
      ['right', 'middle'],
      ['middle', 'left'],
      ['right', 'desk'],
    ],
    'slides-first': baseMain,
    studio: [...sideMain, ['side', 'top'], ['desk', 'top']],
    'big-live': sideMain,
    'cue-list': baseMain,
  };
  for (const [a, b] of topology?.main ?? touching[arrangement as ReferenceArrangementId]) main(a, b);
  const bar = (a: 'top' | 'bar', b: string, role: 'band' | 'surface') =>
    zonePairs.push({
      id: `${a}-${b}`,
      rule: 'R2',
      kind: 'bar',
      left: zoneRole(a, 'surface'),
      right: zoneRole(b, role),
      ratioMin: COLOUR_RULES.R2.ratio,
      deltaEMin: COLOUR_RULES.R2.deltaE,
      divider: { role: zoneRole(a, 'line'), widthPx: 2, contrastMin: 3 },
    });
  for (const zone of topology?.top ?? (side ? ['left', 'right', 'side'] : ['left', 'middle', 'right']))
    bar('top', zone, 'band');
  for (const zone of topology?.bottom ??
    (arrangement === 'mirror' ? ['right', 'middle', 'left'] : ['left', 'middle', 'desk']))
    bar('bar', zone, 'surface');

  const hueContexts = ['chrome', 'list', 'live', 'desk'] as const;
  const reserved = {
    red: [
      zoneRole('right', 'live-label'),
      zoneRole('right', 'live-edge'),
      FRAME_ON_CARD_TOKENS.live,
      WALLPAPER_COLOUR_TOKENS.toggleFill,
    ],
    saffron: [
      zoneRole('right', 'next-text'),
      FRAME_ON_CARD_TOKENS.next,
      ...(arrangement === 'studio' ? [zoneRole('right', 'next-edge')] : []),
    ],
    amber: [zoneRole('desk', 'meter-hot')],
  };
  return {
    version: 3,
    revision: COMBINATION_MANIFEST_REVISION,
    roleInventoryRevision: ROLE_INVENTORY_REVISION,
    arrangement,
    ...(expansion
      ? { approvedExpansion: { ...expansionRegistration(arrangement), colourContexts: expansion } }
      : {}),
    roles,
    aaPairs,
    zonePairs,
    signalAnchors: { warning: zoneRole('desk', 'meter-hot'), success: zoneRole('desk', 'meter') },
    bandStripes: striped
      ? [
          {
            id: 'library',
            foreground: NIGHT_BAND_STRIPE_TOKENS.library,
            background: zoneRole('left', 'band'),
          },
          {
            id: 'playlist',
            foreground: NIGHT_BAND_STRIPE_TOKENS.playlist,
            background: zoneRole('left', 'band'),
          },
          {
            id: 'slides',
            foreground: NIGHT_BAND_STRIPE_TOKENS.slides,
            background: zoneRole('middle', 'band'),
          },
          { id: 'live', foreground: NIGHT_BAND_STRIPE_TOKENS.live, background: zoneRole('right', 'band') },
          {
            id: 'open-tool',
            foreground: NIGHT_BAND_STRIPE_TOKENS.openTool,
            background: zoneRole(expansion?.openToolZone ?? 'right', 'band'),
          },
          { id: 'sound', foreground: NIGHT_BAND_STRIPE_TOKENS.sound, background: zoneRole('desk', 'band') },
        ]
      : [],
    openToolStripeRoles: striped ? COMBINATION_TOOL_IDS.map((id) => toolTokenName(id, 'live')) : [],
    bandPairs: zones.map((zone) => ({
      id: `${zone}-band`,
      rule: 'R3',
      band: zoneRole(zone, 'band'),
      surface: zoneRole(zone, 'surface'),
      ratioMin: 1.12,
      deltaEMin: 5,
    })),
    tools: {
      paletteRef: 'sharedPalette.tools',
      grounds: {
        chrome: [zoneRole(chipZone, 'surface')],
        list: [zoneRole('left', 'surface'), zoneRole('left', 'selected')],
        live: [zoneRole(side ? 'side' : 'right', 'band')],
        desk: [zoneRole('desk', 'surface')],
      },
      order: TOOL_IDENTITY_ORDER,
      reservedIdentities: Object.keys(hueCentres),
      contexts: Object.fromEntries(
        hueContexts.map((context) => [
          context,
          Object.fromEntries(
            TOOL_IDENTITY_ORDER.map((tool) => [
              tool,
              toolTokenName(tool === 'slate' ? 'qr-code' : tool, context),
            ]),
          ),
        ]),
      ),
      sharedSlate: Object.fromEntries(
        hueContexts.map((context) => [
          context,
          ['qr-code', 'midi', 'osc'].map((tool) => `--tool-${tool}-${context}`),
        ]),
      ),
      hueCentres,
      reserved,
      reservedHueBands: { red: [25, 35], saffron: [55, 70], amber: [75, 90] },
      requiredVisibleCues: ['icon', 'name'],
      clearIdentities: {
        background: 'video-inputs',
        audio: 'audio',
        messages: 'messages',
        'lower-thirds': 'lower-thirds',
      },
    },
    groups: Object.fromEntries(
      GROUP_COLOUR_CONTEXTS.map((context) => [
        context,
        Object.fromEntries(
          Object.values(GROUP_COLOUR_SLUGS).map((slug) => [slug, groupTokenName(slug, context)]),
        ),
      ]),
    ),
    groupPairwiseSlugs: Object.values(GROUP_COLOUR_SLUGS).filter((slug) => slug !== 'blank'),
    framePairs: [
      {
        id: 'card-live-next',
        rule: 'R6',
        live: FRAME_ON_CARD_TOKENS.live,
        next: FRAME_ON_CARD_TOKENS.next,
        deltaEMin: 20,
        cvdDeltaEMin: 8,
        liveStyle: 'solid',
        nextStyle: 'dashed',
        widthPx: 2,
      },
      ...(arrangement === 'studio'
        ? [
            {
              id: 'preview-live-next',
              rule: 'R6',
              live: zoneRole('right', 'live-edge'),
              next: zoneRole('right', 'next-edge'),
              deltaEMin: 20,
              cvdDeltaEMin: 8,
              liveStyle: 'solid',
              nextStyle: 'dashed',
              widthPx: 2,
            },
          ]
        : []),
    ],
    mainSurfaces: ['top', 'left', 'middle', 'right', 'desk'].map((zone) => zoneRole(zone, 'surface')),
    tintChroma:
      arrangement === 'daylight' || expansion?.coreGround === 'C'
        ? { roles: ['left', 'middle', 'right'].map((zone) => zoneRole(zone, 'surface')), min: 4 }
        : null,
    systemDefaultIds: SYSTEM_DEFAULT_IDS,
    rules: COLOUR_RULES,
    math: {
      contrast: 'WCAG 2.2',
      difference: 'CIEDE2000',
      whitePoint: 'D65',
      cvd: 'Machado 2009',
      severity: 1,
      types: ['protan', 'deutan', 'tritan'],
      linearRgb: true,
      compareUnrounded: true,
    },
  };
}

/** Single machine-readable input for the sole common checker; contains no candidate colour values. */
export function serializeCombinationManifests(): string {
  return `${JSON.stringify(
    {
      version: 3,
      revision: COMBINATION_MANIFEST_REVISION,
      source: {
        spec: 'BUILD-SPEC v2 sections 3, 4, 8 plus 14 Dec all-eight/core/paired-default/system-policy rulings',
        sha256: '6d60f618b61acbf44642568c78746a82dd9a0b87a37cf10141be3e6e7bd25f4e',
        wallpaper: {
          section: 'BUILD-SPEC 1b',
          sha256: 'ac3b50e403c8463c131839fdea0343dfd414efdbaac6a011b6f8140014a4fa4c',
          approval: '14 Dec: Approve as shown',
        },
        stripeRuling: '14 Dec: distinct Library/Playlist roles; all six Night stripes use exact 8.8 values',
        wallpaperGroundRuling:
          '14 Dec 12:09: actual picker grounds; Mirror text/band, own-column muted/band; names/hint/F12 on surface, all words 4.5:1',
        derivedRoleRuling:
          '14 Dec final: smallest passing derived selected/muted/edge and reserved-red fill corrections; shared palette unchanged',
        daylightTintRuling:
          '14 Dec answer to 12:20: minimal C-only failing core zone-surface tints; other seven arrangements grounds and all bands, identity and tool palette byte-exact',
        coreConsumerBindingRuling:
          '14 Dec direct lead: J/K/L and M/O/P same-core existing-ground consumer bindings first; only local minimum tints L White side #313433 and P Ash right #1c2c1f; original donor maps and unrelated completed paints preserved; no rule or role inventory change',
        coreRowFillRuling:
          '14 Dec direct lead conditional authority satisfied: five NEW unsupplied O LIVE-row fills needed for the existing actual middle-surface R1 3:1 mark rule; no provided ground, bar divider, label or floor changes',
        coreStConsumerBindingRuling:
          '14 Dec direct lead approval: S/T13 same-core ground bindings,7 minimum one-ground tints and2 existing Wallpaper outline shade selections; preserve original donor maps/marks/glyphs and add only3 required omitted T count words from own original glyph anchors; rules/roles unchanged',
        coreQrConsumerBindingRuling:
          '15 Dec owner approve-all: Q/R 12 same-core ground bindings, 3 minimum local tints (Q Black side, Q Slate left, R White top/middle/side hue tints at the same lightness) and 4 canonical Q Wallpaper outline shade selections; rules/roles unchanged',
        displayGroupRuling: '14 Dec: Default is a display group, never a family or an R8 waiver',
        approvedExpansion: {
          source: 'layouts-2/ARRANGEMENTS-I-P.json',
          sha256: '8b5e717bd1dc08dfb571d78a3bbfcceb129225f6eff45b5f93205a2dc00fd209',
          registrationVersion: 1,
          approval: '14 Dec explicit owner approve-all/build order for currently reviewed I-P',
          topology: 'Actual grid and 116px nested Sound desk contacts; no A-H adjacency substitution',
          coreGrounds:
            'Exact reviewed A/B/C core ground references, approved hexes only; own catalogues required',
        },
        approvedAdditionalExpansion: {
          source: 'layouts-2/ARRANGEMENTS-Q-T.json',
          sha256: '6b1e3fe34a72b3a5d3116c708f39626a3581ab972a8cf9a1f1d0f747a7c95a9c',
          registrationVersion: 2,
          approval: '14 Dec explicit owner approved-all/build order; live review may reject',
          topology: 'Actual Q-T grids including five-column internal rails and explicit 116px Sound feet',
          coreGrounds: 'Exact source A/B/C ten-core ground references; only existing approved derived values',
        },
        wallpaperBindingCorrections: {
          '--clear-background-edge': WALLPAPER_COLOUR_TOKENS.edge,
          '--zone-right-live-label': WALLPAPER_COLOUR_TOKENS.toggleFill,
          '--zone-right-on-live-label': WALLPAPER_COLOUR_TOKENS.onToggle,
        },
        rulesReference: {
          file: 'rules.py',
          sha256: '9f208371d821030358151314a70ef93ce5a00f119ecab7b20485d58f29d98d7f',
        },
      },
      metadata: {
        status: 'draft',
        catalogueVersion: 3,
        roleInventoryRevision: ROLE_INVENTORY_REVISION,
        idPattern: COMBINATION_ID_PATTERN,
        idMaxLength: 80,
        opaqueHexPattern: OPAQUE_HEX_PATTERN,
        entryFields: ['id', 'name', 'family', 'arrangement', 'base', 'default', 'tokens'],
        candidateFields: ['version', 'status', 'arrangement', 'intendedDefaultIds', 'combinations'],
        promotedFields: ['version', 'status', 'arrangement', 'defaultIds', 'combinations'],
        systemDefaultIds: SYSTEM_DEFAULT_IDS,
        ordinaryReferenceCombinations: REFERENCE_COMBINATIONS,
        core: {
          group: CORE_DISPLAY_GROUP,
          entries: CORE_COMBINATIONS,
          firstInOrder: true,
          valuesStatus: 'published-8.8-plus-authorized-derived-r3-unpromoted',
          derivedRevision: 3,
          richGoldBase: 'dark',
        },
        coreConsumerBindings: {
          revision: 1,
          jkl: { producerCommit: '387a17a176ffadc45bcc70446e6eb820a13f6893', policy: jklConsumerPolicy },
          mop: { producerCommit: 'd4e6c2304142451f1c4d48f7ab0a39dfae1be7bd', policy: mopConsumerPolicy },
        },
        coreRowFills: { revision: 1, policy: rowFillPolicy },
        coreStConsumerBindings: {
          revision: 1,
          producerCommit: 'a75a9271191c3a04f70c17420893639a65ab1999',
          policy: stConsumerPolicy,
        },
        coreQrConsumerBindings: {
          revision: 1,
          producerCommit: '04c224bf01c69ab39e1f793d99c9869ffc4cb2ed',
          policy: qrConsumerPolicy,
        },
        familyCountCaseInsensitive: true,
        familyReservedDisplayGroups: [CORE_DISPLAY_GROUP],
        promotion: {
          numericAndSpreadAnalysisBeforePromotion: true,
          strictParseAfterPromotion: true,
          fullRulesAfterPromotion: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'],
          fallbackDefault: false,
          defaultIds: SYSTEM_DEFAULT_IDS,
          markedEntries: 2,
          requireBothDefaultsPassing: true,
          requirePublishedCoreValues: true,
        },
      },
      sharedPalette: {
        version: SHARED_COLOUR_PALETTE_VERSION,
        source: SHARED_COLOUR_PALETTE_SOURCE,
        selection: 'higher-contrast-on-every-actual-ground',
        shadeVariantFrom: 'actual-role-value-not-combination-base',
        tieBreak: 'light',
        chromaMinByShade: COLOUR_RULES.R4.chromaMinByShade,
        tools: SHARED_TOOL_PALETTE,
        groups: SHARED_GROUP_PALETTE,
      },
      arrangements: Object.fromEntries(
        DRAFT_ARRANGEMENTS.map((arrangement) => [arrangement, combinationManifest(arrangement)]),
      ),
    },
    null,
    2,
  )}\n`;
}
