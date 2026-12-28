import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  DEFAULT_LAYOUT,
  FOLLOW,
  INTERFACE_MOTIONS,
  LAYOUTS,
  type InterfaceMotion,
  type Layout,
} from '../../shared/appearance/colours/appearances';
import { OWN_MAX, OWN_NAME_MAX, type OwnAppearance } from '../../shared/appearance/colours/derive';
import { SWITCH_STYLES, type SwitchStyle } from '../../shared/appearance/switches/switches';
import { readStateTwice, renameThroughLock, setAside } from '../files/state-file';
import {
  ARRANGEMENT_IDS,
  DEFAULT_ARRANGEMENT,
  arrangementOrDefault,
  type ArrangementId,
} from '../../shared/appearance/arrangements/arrangements';
import {
  readArrangementColourState,
  type ArrangementColourState,
} from '../../shared/appearance/colours/arrangement-colour-state';

/*
 * The appearance this computer shows (Sessions 39–40): kept in the data folder beside the role, never in the
 * library, so restoring a backup never changes a computer's look; read as Drashti starts, before any window is
 * made, so each opens on its appearance's colour. A file that cannot be read is set aside (state-file.ts),
 * and the computer shows Follow the computer until something is chosen again.
 *
 * Session 42: a second colour of one's own is kept beside the list (`seconds`, by the appearance's id), never in
 * its entries: a Drashti from before then refuses any field it does not know there (ownSchema is strict) and would
 * set the whole file aside. It reads this file whole, its own appearances worked out from their accents alone.
 */

export const APPEARANCE_FILE = 'drashti-appearance.json';

export interface AppearanceSettings {
  /** FOLLOW, or an appearance's id. */
  choice: string;
  motion: InterfaceMotion;
  /** The Layout (alpha.28 UI pass): Saral until chosen. */
  layout: Layout;
  /** The window grid, independently of the type/density Layout. */
  arrangement: ArrangementId;
  /** Versioned new-colour memories; old same-ID colours are migrated only once. */
  colourState: ArrangementColourState;
  /** The ones a person made on this computer (Session 40), each kept as its base and accent. */
  own: OwnAppearance[];
  /** Moving: On or Off (Session 60). */
  moving: boolean;
  /** The appearances starred on this computer (Session 60). */
  favourites: string[];
  /** How the on/off switches are drawn (alpha.31); none until one is chosen, and each colour then has its own. */
  switches?: SwitchStyle;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  choice: FOLLOW,
  motion: 'calm',
  layout: DEFAULT_LAYOUT,
  arrangement: DEFAULT_ARRANGEMENT,
  colourState: { version: 1, selections: { console: { mode: 'system' } } },
  own: [],
  moving: true,
  favourites: [],
};

/** How many appearances a computer may star (Session 60): all the built-in ones and its own. */
export const FAVOURITES_MAX = 200;

export const ownSchema = z
  .object({
    id: z.string().regex(/^own-[a-z0-9]{6,32}$/u),
    name: z.string().trim().min(1).max(OWN_NAME_MAX),
    base: z.enum(['dark', 'light']),
    accent: z.string().regex(/^#[0-9a-f]{6}$/u),
  })
  .strict();

/** The things of a list that read, up to `max`: one this Drashti cannot read never takes the others with it. */
const each = <T>(one: z.ZodType<T>, max: number) =>
  z
    .array(z.unknown())
    .default([])
    .catch([])
    .transform((all) =>
      all
        .flatMap((value) => {
          const read = one.safeParse(value);
          return read.success ? [read.data] : [];
        })
        .slice(0, max),
    );

// Each thing in it is read by itself (alpha.31): a value only a later Drashti knows is this one's default, and the rest
// of the file is kept, one's own colours and stars above all. Only a file that is no such file at all is set aside.
const fileSchema = z.object({
  version: z.literal(1),
  choice: z.string().min(1).max(80),
  motion: z.enum(INTERFACE_MOTIONS as [InterfaceMotion, ...InterfaceMotion[]]).catch('calm'),
  // Session 40: absent in a file written before it.
  own: each(ownSchema, OWN_MAX),
  // Session 42: one's own second colours, by id; absent in a file written before it.
  seconds: z.record(z.string(), z.unknown()).default({}).catch({}),
  // Session 60: Moving: On or Off, and the appearances starred; absent in a file written before it (Moving On).
  moving: z.boolean().default(true).catch(true),
  favourites: each(z.string().regex(/^[a-z0-9-]{1,80}$/u), FAVOURITES_MAX),
  // alpha.28 UI pass: the Layout; absent in a file written before it (Saral). One this Drashti does not know (a later
  // Drashti's) reads as Saral, and the rest of the file is kept: never set aside for it.
  layout: z
    .enum(LAYOUTS as [Layout, ...Layout[]])
    .default(DEFAULT_LAYOUT)
    .catch(DEFAULT_LAYOUT),
  // alpha.31: how the switches are drawn; absent until chosen. One only a later Drashti knows is Plain.
  switches: z.enum(SWITCH_STYLES).optional().catch('plain'),
  arrangement: z.enum(ARRANGEMENT_IDS).default(DEFAULT_ARRANGEMENT).catch(DEFAULT_ARRANGEMENT),
  // Validate memories individually; an unknown future arrangement never discards unrelated settings.
  colourState: z.unknown().optional(),
});

/** What the file says, or the default (Follow the computer, Calm), saying why when it could not be read. */
export function readAppearance(userData: string, say: (line: string) => void): AppearanceSettings {
  const file = join(userData, APPEARANCE_FILE);
  const read = readStateTwice(file, (raw) => {
    const parsed = fileSchema.safeParse(raw);
    if (!parsed.success) return null;
    const { choice, motion, layout, arrangement, own, seconds, moving, favourites, switches } = parsed.data;
    // A file from before alpha.29 (no colourState) kept the choice alone. One's own appearance named there is still
    // offered, so it stays chosen ("your own ones too", bh-upgrade BH-UP-1); a retired built-in one, or an own id no
    // longer in the list, follows the computer.
    const ownKept = parsed.data.colourState === undefined && own.some((o) => o.id === choice);
    const colourState = readArrangementColourState(
      ownKept
        ? { version: 1, selections: { [arrangement]: { mode: 'chosen', id: choice } } }
        : parsed.data.colourState,
      choice,
      arrangement,
    );
    const active = colourState.selections[arrangement];
    return {
      choice: active?.mode === 'chosen' ? active.id : FOLLOW,
      motion,
      layout,
      arrangement,
      colourState,
      moving,
      favourites: [...new Set(favourites)],
      ...(switches === undefined ? {} : { switches }),
      own: own.map((o) => {
        const second = seconds[o.id];
        return typeof second === 'string' && /^#[0-9a-f]{6}$/u.test(second) ? { ...o, second } : o;
      }),
    };
  });
  if (read.status === 'ok') return read.value;
  if (read.status !== 'missing') {
    const aside = setAside(file);
    say(
      `Appearance: ${APPEARANCE_FILE} could not be read (${read.reason}), so this computer follows its own light or dark setting${aside ? `; the file was set aside as ${aside}` : ''}`,
    );
  }
  return {
    ...DEFAULT_APPEARANCE,
    colourState: readArrangementColourState(undefined, FOLLOW, DEFAULT_ARRANGEMENT),
    own: [],
    favourites: [],
  };
}

/**
 * How a new install starts, kept in its file at that first start: its windows move Lively (alpha.24; the owner's QA24-UI-3
 * "more interactive and more animated"), and its switches are Ink (alpha.32, the owner, 28 Dec). A computer that had
 * Drashti before keeps what it has: Calm, and the colour's own switches, until someone chooses.
 */
export const NEW_INSTALL = {
  motion: 'lively',
  switches: 'ink',
} as const satisfies Partial<AppearanceSettings>;

/**
 * A data folder Drashti has never started in: no role kept (every start writes it, since Session 13), no library (a
 * computer from before roles has one) and no appearance kept.
 */
export function isNewInstall(userData: string): boolean {
  return !['drashti-role.json', 'drashti.sqlite', APPEARANCE_FILE].some((name) =>
    existsSync(join(userData, name)),
  );
}

/** Keep the choice (written whole, then put in place). */
export function writeAppearance(userData: string, settings: AppearanceSettings): void {
  const file = join(userData, APPEARANCE_FILE);
  // A new install's first start keeps its motion before anything else has made the data folder (alpha.24).
  mkdirSync(userData, { recursive: true });
  const own = settings.own.map(({ id, name, base, accent }) => ({ id, name, base, accent }));
  const seconds = Object.fromEntries(
    settings.own.flatMap((o) => (o.second === undefined ? [] : [[o.id, o.second] as const])),
  );
  // On the disk before the move: a power cut leaves the old file or the whole new one (pairsafe27 SHOULD-5).
  writeFileSync(
    `${file}.writing`,
    JSON.stringify(
      {
        version: 1,
        choice: settings.choice,
        motion: settings.motion,
        layout: settings.layout,
        arrangement: arrangementOrDefault(settings.arrangement),
        colourState: readArrangementColourState(
          settings.colourState,
          settings.choice,
          arrangementOrDefault(settings.arrangement),
        ),
        own,
        seconds,
        moving: settings.moving,
        favourites: settings.favourites,
        switches: settings.switches,
      },
      null,
      2,
    ),
    { flush: true },
  );
  renameThroughLock(`${file}.writing`, file);
}
