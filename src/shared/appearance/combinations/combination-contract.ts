/**
 * UI29's shared colour-combination names. Piece 4 owns this contract and global application; components consume
 * inherited properties and palette authors fill the roles. These names contain no palette, legacy appearance
 * choice, layout geometry or saved-setting policy. Full zone/reserved roles and values await BUILD-SPEC.
 */
export const COMBINATION_CONTRACT_VERSION = 1;

/** Eight tool hues, plus the three separately named utilities that share slate. */
export const COMBINATION_TOOL_IDS = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'picture-in-picture',
  'qr-code',
  'midi',
  'osc',
] as const;
export type CombinationToolId = (typeof COMBINATION_TOOL_IDS)[number];

/**
 * chrome: chip on chrome; on-chrome: its glyph on that chip; list: playlist dot; live: open-tool edge;
 * desk: identity on the Sound desk. Each is measured against its own adjacent surface, never interchanged.
 */
export const TOOL_COLOUR_CONTEXTS = ['chrome', 'on-chrome', 'list', 'live', 'desk'] as const;
export type ToolColourContext = (typeof TOOL_COLOUR_CONTEXTS)[number];
export type ToolColourToken = `--tool-${CombinationToolId}-${ToolColourContext}`;

export function toolTokenName(id: CombinationToolId, context: ToolColourContext): ToolColourToken {
  return `--tool-${id}-${context}`;
}

/** Built-in section names from the approved design source; imported group names and colours stay stored. */
export const GROUP_COLOUR_SLUGS = {
  Verse: 'verse',
  Chorus: 'chorus',
  'Pre-chorus': 'pre-chorus',
  Bridge: 'bridge',
  Tag: 'tag',
  'Intro / Ending': 'intro-ending',
  Background: 'background',
  Blank: 'blank',
} as const;
export type BuiltInGroupColourSlug = (typeof GROUP_COLOUR_SLUGS)[keyof typeof GROUP_COLOUR_SLUGS];
export const GROUP_COLOUR_CONTEXTS = ['stage', 'card'] as const;
export type GroupColourContext = (typeof GROUP_COLOUR_CONTEXTS)[number];
export type GroupColourToken = `--group-${string}-${GroupColourContext}`;

/** A trusted, stable contract slug, not an imported group name or a colour value. */
export function groupTokenName(slug: string, context: GroupColourContext): GroupColourToken {
  return `--group-${slug}-${context}`;
}

/** Clear all is neutral; the other edges inherit their layer identity on the bottom strip. */
export const CLEAR_COLOUR_IDS = ['all', 'slide', 'background', 'audio', 'messages', 'lower-thirds'] as const;
export type ClearColourId = (typeof CLEAR_COLOUR_IDS)[number];
export type ClearColourToken = `--clear-${ClearColourId}-edge`;

export function clearTokenName(id: ClearColourId): ClearColourToken {
  return `--clear-${id}-edge`;
}

/**
 * Measured against the slide card itself. A column/preview frame or Up-next text colour is a separate role;
 * consumers must not reuse one for these card outlines. Their values come from the validated combination.
 */
export const FRAME_ON_CARD_TOKENS = {
  live: '--frame-live-on-card',
  next: '--frame-next-on-card',
} as const;
export type FrameOnCardToken = (typeof FRAME_ON_CARD_TOKENS)[keyof typeof FRAME_ON_CARD_TOKENS];

/** Approved Wallpaper picker roles; values are supplied by each validated combination. */
export const WALLPAPER_COLOUR_TOKENS = {
  edge: '--wallpaper-edge',
  toggleFill: '--wallpaper-toggle-fill',
  onToggle: '--wallpaper-on-toggle',
  chosenEdge: '--wallpaper-chosen-edge',
  onChosen: '--wallpaper-on-chosen',
} as const;
export type WallpaperColourToken = (typeof WALLPAPER_COLOUR_TOKENS)[keyof typeof WALLPAPER_COLOUR_TOKENS];

/** Night's six drawn stripe locations; the open-tool reference is Messages, using its existing live role. */
export const NIGHT_BAND_STRIPE_TOKENS = {
  library: '--zone-left-library-stripe',
  playlist: '--zone-left-playlist-stripe',
  slides: '--zone-middle-stripe',
  live: '--zone-right-stripe',
  openTool: '--tool-messages-live',
  sound: '--zone-desk-stripe',
} as const;

/** The sanctioned namespace only: BUILD-SPEC must define the exact surface, band and text suffixes. */
export const ZONE_COLOUR_PREFIX = '--zone-';
export type ZoneColourToken = `--zone-${string}`;
export type CombinationColourToken =
  | ToolColourToken
  | GroupColourToken
  | ClearColourToken
  | FrameOnCardToken
  | WallpaperColourToken
  | ZoneColourToken;

/** Inherit a role without masking an incomplete combination behind a hard-coded fallback colour. */
export function colourVar(token: CombinationColourToken): string {
  return `var(${token})`;
}
