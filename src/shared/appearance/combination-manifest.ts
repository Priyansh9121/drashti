import {
  CLEAR_COLOUR_IDS,
  COMBINATION_TOOL_IDS,
  FRAME_ON_CARD_TOKENS,
  GROUP_COLOUR_CONTEXTS,
  GROUP_COLOUR_SLUGS,
  TOOL_COLOUR_CONTEXTS,
  clearTokenName,
  groupTokenName,
  toolTokenName,
} from './combination-contract';
import { COMBINATION_ID_PATTERN, OPAQUE_HEX_PATTERN } from './layout-token-generator';

/** BUILD-SPEC v2's draft-data arrangements; unrelated to the preserved type/density Layout setting. */
export const DRAFT_ARRANGEMENTS = ['console', 'night', 'daylight'] as const;
export type DraftArrangement = (typeof DRAFT_ARRANGEMENTS)[number];

export const REFERENCE_DEFAULTS = {
  console: { id: 'console', name: 'Console' },
  night: { id: 'night-studio', name: 'Night studio' },
  daylight: { id: 'daylight-bands', name: 'Daylight bands' },
} as const;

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
    chromaMin: 30,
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
  const roles = COMBINATION_ZONES.flatMap((zone) => zoneBase.map((role) => zoneRole(zone, role)));
  for (const [zone, names] of Object.entries(extraRoles))
    roles.push(...names.map((role) => zoneRole(zone, role)));
  for (const tool of COMBINATION_TOOL_IDS)
    roles.push(...TOOL_COLOUR_CONTEXTS.map((context) => toolTokenName(tool, context)));
  for (const slug of Object.values(GROUP_COLOUR_SLUGS))
    roles.push(...GROUP_COLOUR_CONTEXTS.map((context) => groupTokenName(slug, context)));
  roles.push(...CLEAR_COLOUR_IDS.map(clearTokenName), ...Object.values(FRAME_ON_CARD_TOKENS));
  const stripes = arrangement === 'night' ? ['left', 'middle', 'right', 'desk'] : [];
  roles.push(...stripes.map((zone) => zoneRole(zone, 'stripe')));
  roles.sort();

  const aaPairs: AaPair[] = [];
  const aa = (id: string, foreground: string, background: string, floor: 3 | 4.5) => {
    aaPairs.push({ id, rule: 'R1', foreground, background, floor });
  };
  for (const zone of COMBINATION_ZONES) {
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
    aa(
      `${tool}-chip`,
      toolTokenName(tool, 'chrome'),
      zoneRole(arrangement === 'daylight' ? 'right' : 'top', 'surface'),
      3,
    );
    aa(`${tool}-glyph`, toolTokenName(tool, 'on-chrome'), toolTokenName(tool, 'chrome'), 4.5);
    aa(`${tool}-list`, toolTokenName(tool, 'list'), zoneRole('left', 'surface'), 3);
    aa(`${tool}-selected-list`, toolTokenName(tool, 'list'), zoneRole('left', 'selected'), 3);
    aa(`${tool}-open-band`, toolTokenName(tool, 'live'), zoneRole('right', 'band'), 3);
    aa(`${tool}-desk`, toolTokenName(tool, 'desk'), zoneRole('desk', 'surface'), 3);
  }
  for (const slug of Object.values(GROUP_COLOUR_SLUGS)) {
    aa(`${slug}-stage`, groupTokenName(slug, 'stage'), zoneRole('middle', 'surface'), 3);
    aa(`${slug}-card`, groupTokenName(slug, 'card'), zoneRole('middle', 'card'), 3);
  }
  for (const clear of CLEAR_COLOUR_IDS)
    aa(`clear-${clear}`, clearTokenName(clear), zoneRole('bar', 'surface'), 3);
  aa('wallpaper-edge', clearTokenName('background'), zoneRole('left', 'surface'), 3);
  for (const [state, role] of Object.entries(FRAME_ON_CARD_TOKENS))
    aa(`card-frame-${state}`, role, zoneRole('middle', 'card'), 3);
  for (const zone of stripes) aa(`${zone}-stripe`, zoneRole(zone, 'stripe'), zoneRole(zone, 'band'), 3);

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
  main('left', 'middle');
  main('middle', 'right');
  main('right', 'desk');
  if (arrangement === 'night') {
    main('right', 'top');
    main('desk', 'top');
  }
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
  for (const zone of ['left', 'middle', 'right']) bar('top', zone, 'band');
  for (const zone of ['left', 'middle', 'desk']) bar('bar', zone, 'surface');

  const hueContexts = ['chrome', 'list', 'live', 'desk'] as const;
  const reserved = {
    red: [zoneRole('right', 'live-label'), zoneRole('right', 'live-edge'), FRAME_ON_CARD_TOKENS.live],
    saffron: [zoneRole('right', 'next-text'), FRAME_ON_CARD_TOKENS.next],
    amber: [zoneRole('desk', 'meter-hot')],
  };
  return {
    version: 2,
    arrangement,
    roles,
    aaPairs,
    zonePairs,
    signalAnchors: { warning: zoneRole('desk', 'meter-hot'), success: zoneRole('desk', 'meter') },
    bandPairs: COMBINATION_ZONES.map((zone) => ({
      id: `${zone}-band`,
      rule: 'R3',
      band: zoneRole(zone, 'band'),
      surface: zoneRole(zone, 'surface'),
      ratioMin: 1.12,
      deltaEMin: 5,
    })),
    tools: {
      order: TOOL_IDENTITY_ORDER,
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
    ],
    mainSurfaces: ['top', 'left', 'middle', 'right', 'desk'].map((zone) => zoneRole(zone, 'surface')),
    tintChroma:
      arrangement === 'daylight'
        ? { roles: ['left', 'middle', 'right'].map((zone) => zoneRole(zone, 'surface')), min: 4 }
        : null,
    default: REFERENCE_DEFAULTS[arrangement],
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
      version: 2,
      source: {
        spec: 'BUILD-SPEC v2 sections 3, 4, 8 and confirmed pair/promotion rulings',
        sha256: '7a3422849532edeba165c1ab59a8ddac27af7302a0252b7fe1540964c75d1769',
      },
      metadata: {
        status: 'draft',
        idPattern: COMBINATION_ID_PATTERN,
        idMaxLength: 80,
        opaqueHexPattern: OPAQUE_HEX_PATTERN,
        entryFields: ['id', 'name', 'family', 'arrangement', 'base', 'default', 'tokens'],
        candidateFields: ['version', 'status', 'arrangement', 'intendedDefaultId', 'combinations'],
        promotedFields: ['version', 'status', 'arrangement', 'defaultId', 'combinations'],
        defaults: REFERENCE_DEFAULTS,
        familyCountCaseInsensitive: true,
        promotion: {
          numericAndSpreadAnalysisBeforePromotion: true,
          strictParseAfterPromotion: true,
          fullRulesAfterPromotion: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'],
          fallbackDefault: false,
        },
      },
      arrangements: Object.fromEntries(
        DRAFT_ARRANGEMENTS.map((arrangement) => [arrangement, combinationManifest(arrangement)]),
      ),
    },
    null,
    2,
  )}\n`;
}
