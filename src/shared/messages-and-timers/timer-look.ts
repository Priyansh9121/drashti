import { z } from 'zod';
import { LOWER_THIRD_FONTS, type LowerThirdFont } from '../lower-thirds/templates/lower-third-fonts';
import { STAGE_TIMER_FORMATS, type StageTimerFormat } from '../stage/stage-layouts';

/*
 * A timer's look for the audience (Session 55, Part 15), kept with the timer in the library: where it goes (full
 * screen or a corner), over the wallpaper or over what is up, its size, font and colours, a label above it, a ring or
 * a bar of the time left, a warning colour and a flash near the end, what it does at zero, and whether the stage
 * screens show it too. How it draws is shared/messages-and-timers/audience-timer.ts's.
 */

export type AudienceTimerPlace = 'full' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'free';
export const AUDIENCE_TIMER_PLACES = [
  'full',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'free',
] as const satisfies readonly AudienceTimerPlace[];
export const PLACE_NAMES: Record<AudienceTimerPlace, string> = {
  full: 'Full screen',
  'top-left': 'Top left corner',
  'top-right': 'Top right corner',
  'bottom-left': 'Bottom left corner',
  'bottom-right': 'Bottom right corner',
  free: 'Where you put it',
};

/**
 * Where a timer stands that was put there by hand (alpha.32, the owner, 28 Dec: "navigate timer via pixel/drag"): its
 * middle, in parts of the picture from the left and from the top, and how large it is beside one in a corner (1).
 */
export interface TimerSpot {
  x: number;
  y: number;
  scale: number;
}
/** A fraction of a corner's, to an animation as wide as the picture. */
export const TIMER_SCALE = { min: 0.4, max: 3.8 } as const;
/** Kept on the picture, and told as finely as a pixel of a 4K screen. */
export function timerSpot(x: number, y: number, scale: number): TimerSpot {
  const keep = (v: number, min: number, max: number, by: number) =>
    Math.round(Math.min(max, Math.max(min, v)) * by) / by;
  return {
    x: keep(x, 0, 1, 1e4),
    y: keep(y, 0, 1, 1e4),
    scale: keep(scale, TIMER_SCALE.min, TIMER_SCALE.max, 1e3),
  };
}
/** Until it is moved: the middle, somewhat larger than in a corner. */
export const spotOf = (look: Pick<AudienceTimerLook, 'at'>): TimerSpot =>
  look.at ?? { x: 0.5, y: 0.5, scale: 1.6 };

/** What is behind it: the chosen wallpaper (black until one is chosen), or whatever is up. */
export type AudienceTimerOver = 'wallpaper' | 'content';
export const AUDIENCE_TIMER_OVER = ['wallpaper', 'content'] as const satisfies readonly AudienceTimerOver[];
export const OVER_NAMES: Record<AudienceTimerOver, string> = {
  wallpaper: 'Over the wallpaper',
  content: 'Over what is up',
};

/** The time left drawn as a ring round the time, a bar under it, or neither. */
export type TimeLeftShape = 'ring' | 'bar' | 'none';
export const TIME_LEFT_SHAPES = ['ring', 'bar', 'none'] as const satisfies readonly TimeLeftShape[];
export const SHAPE_NAMES: Record<TimeLeftShape, string> = { ring: 'A ring', bar: 'A bar', none: 'Neither' };

/**
 * At zero (a countdown's): it stays (at 0:00, or counting on below zero when its timer does), shows a message in its
 * place, shows the wallpaper (the whole screen, until it is hidden), or goes by itself (what is up shows again).
 */
export type AudienceTimerAtZero = 'stay' | 'message' | 'wallpaper' | 'gone';
export const AUDIENCE_TIMER_AT_ZERO = [
  'stay',
  'message',
  'wallpaper',
  'gone',
] as const satisfies readonly AudienceTimerAtZero[];
export const AT_ZERO_NAMES: Record<AudienceTimerAtZero, string> = {
  stay: 'It stays',
  message: 'It shows a message',
  wallpaper: 'It shows the wallpaper',
  gone: 'It goes by itself',
};

/** The timer animations drawn for children, the last of them all; under a heading of their own in the gallery. */
export const CHILDREN_SHOWS = ['chicks', 'lion', 'popcorn', 'elephant', 'race', 'penguins'] as const;
/**
 * The timer animations (alpha.31, the owner, 23 Dec 2026: "crazy timers animations … when shown in audience screen"), each
 * drawn whole, numbers and all, by render/timer-shows/, with an end of its own at zero.
 */
export const TIMER_SHOWS = [
  'volcano',
  'rocket',
  'fuse',
  'sparks',
  'liquid',
  'cubes',
  'flaps',
  'drums',
  'ring',
  'neon',
  'sand',
  'film',
  'lotus',
  'mandir',
  'gate',
  'flight',
  'garland',
  'rangoli',
  'diyas',
  'universes',
  'hole',
  'waterfall',
  'rain',
  'bell',
  'hourglass',
  'marble',
  'fireflies',
  'marigolds',
  'valley',
  'dunes',
  'feather',
  'reef',
  'two',
  'space',
  'rings',
  'himalaya',
  'river',
  'padma',
  'sunset',
  'aurora',
  'above',
  'mercury',
  'crystal',
  'circle',
  'watch',
  ...CHILDREN_SHOWS,
] as const;
export type TimerShow = (typeof TIMER_SHOWS)[number];

/**
 * How the time is drawn (alpha.31): letters in its font, a board of round lamps (render/timer/timer-dots.ts), whose last ten
 * seconds stand alone and large when it is full screen, or one of the animations. A look kept before has none: letters.
 */
export const TIMER_DIGITS = ['letters', 'dots', ...TIMER_SHOWS] as const;
export type TimerDigits = (typeof TIMER_DIGITS)[number];
export const DIGITS_NAMES: Record<TimerDigits, string> = {
  letters: 'Letters',
  dots: 'Dots',
  volcano: 'Volcano',
  rocket: 'Rocket launch',
  fuse: 'Fuse and fireworks',
  sparks: 'Golden sparks',
  liquid: 'Liquid gold',
  cubes: 'Glass cubes',
  flaps: 'Flip board',
  drums: 'Rolling drums',
  ring: 'Ring of light',
  neon: 'Neon',
  sand: 'Sand glass',
  film: 'Old film',
  lotus: 'Lotus',
  mandir: 'Mandir rises',
  gate: 'The mandir’s doors',
  flight: 'Flight to sunrise',
  garland: 'Garland',
  rangoli: 'Rangoli',
  diyas: 'Thousand diyas',
  universes: 'Journey through universes',
  hole: 'Black hole',
  waterfall: 'Forest waterfall',
  rain: 'Rain on leaves',
  bell: 'Bell and diya',
  hourglass: 'Golden hourglass',
  marble: 'Marble gateway',
  fireflies: 'Fireflies',
  marigolds: 'Garden of marigolds',
  valley: 'Snow on a quiet valley',
  dunes: 'Desert dunes',
  feather: 'Peacock feather',
  reef: 'Coral reef',
  two: 'Two worlds',
  space: 'Space flight',
  rings: 'Saturn’s rings',
  himalaya: 'Himalayan sunrise',
  river: 'Diyas on the river',
  padma: 'Lotus at dawn',
  sunset: 'Sea at sunset',
  aurora: 'Northern lights',
  above: 'Above the clouds',
  mercury: 'Mercury',
  crystal: 'Crystal',
  circle: 'Circle of light',
  watch: 'Grand watch',
  chicks: 'Ten little chicks',
  lion: 'Sleepy lion',
  popcorn: 'Popcorn',
  elephant: 'Elephant’s bath',
  race: 'Tortoise and hare',
  penguins: 'Penguin slide',
};

export interface AudienceTimerLook {
  place: AudienceTimerPlace;
  /** Where it was put by hand, when its place is that. */
  at?: TimerSpot | undefined;
  over: AudienceTimerOver;
  /** Steps from its standard size (0): each a fifth bigger or smaller, -3 to 4. */
  size: number;
  font: LowerThirdFont;
  /** The time's colour, "#rrggbb", and the label's. */
  color: string;
  labelColor: string;
  /** The words above the time ("Activity ends in"); empty for none. */
  label: string;
  format: StageTimerFormat;
  timeLeft: TimeLeftShape;
  /** The ring's or the bar's colour. */
  timeLeftColor: string;
  /** From this much left (ms), the time and its ring or bar turn this colour; null for never. */
  warn: { fromMs: number; color: string } | null;
  /** Near the end (from its warning, else the last 10 seconds) and at zero, it flashes, slowly. */
  flash: boolean;
  atZero: AudienceTimerAtZero;
  /** The message at zero ("Time is up", placeholder words), when it shows one. */
  zeroText: string;
  /** On the stage screens too, as on the audience's. */
  stage: boolean;
  /** How the time is drawn; left out, letters, as in every look kept before alpha.31. */
  digits?: TimerDigits | undefined;
}

/** How a look's time is drawn: letters unless it says otherwise. */
export const digitsOf = (look: Pick<AudienceTimerLook, 'digits'>): TimerDigits => look.digits ?? 'letters';

/** The animation a look's time is, or null: letters or dots. */
export function showOf(look: Pick<AudienceTimerLook, 'digits'>): TimerShow | null {
  const digits = digitsOf(look);
  return digits === 'letters' || digits === 'dots' ? null : digits;
}

/** A look with its time drawn so: letters are left unsaid, so such a look is kept as it always was. */
export function withDigits(look: AudienceTimerLook, digits: TimerDigits): AudienceTimerLook {
  const { digits: _was, ...rest } = look;
  return digits === 'letters' ? rest : { ...rest, digits };
}

export const AUDIENCE_TIMER_SIZE = { min: -3, max: 4 } as const;
export const LABEL_MAX = 80;
export const ZERO_TEXT_MAX = 120;

/** A timer's look until it is given one: full screen over what is up, as Show on the screens put a timer up. */
export const DEFAULT_TIMER_LOOK: AudienceTimerLook = {
  place: 'full',
  over: 'content',
  size: 0,
  font: 'Noto Sans',
  color: '#ffffff',
  labelColor: '#d6dae3',
  label: '',
  format: 'auto',
  timeLeft: 'none',
  timeLeftColor: '#f5a524',
  warn: { fromMs: 60_000, color: '#f5a524' },
  flash: false,
  atZero: 'stay',
  zeroText: 'Time is up',
  stage: false,
};

/** Countdown to the start (Q): over the wallpaper on the audience and the stage, gone by itself at zero. */
export const START_COUNTDOWN_NAME = 'Countdown to the start';
export const START_COUNTDOWN_LOOK: AudienceTimerLook = {
  ...DEFAULT_TIMER_LOOK,
  over: 'wallpaper',
  label: 'The sabha starts in',
  timeLeft: 'ring',
  atZero: 'gone',
  stage: true,
};

// ---- checks for requests arriving over IPC ----------------------------------------

const hex = z.string().regex(/^#[0-9a-f]{6}$/iu, 'a colour as #rrggbb');

const timerSpotSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    scale: z.number().min(TIMER_SCALE.min).max(TIMER_SCALE.max),
  })
  .strict();

export const audienceTimerLookSchema: z.ZodType<AudienceTimerLook> = z
  .object({
    place: z.enum(AUDIENCE_TIMER_PLACES),
    over: z.enum(AUDIENCE_TIMER_OVER),
    size: z.number().int().min(AUDIENCE_TIMER_SIZE.min).max(AUDIENCE_TIMER_SIZE.max),
    font: z.enum(LOWER_THIRD_FONTS),
    color: hex,
    labelColor: hex,
    label: z.string().max(LABEL_MAX),
    format: z.enum(STAGE_TIMER_FORMATS),
    timeLeft: z.enum(TIME_LEFT_SHAPES),
    timeLeftColor: hex,
    warn: z
      .object({
        fromMs: z
          .number()
          .int()
          .min(1000)
          .max(3600 * 1000),
        color: hex,
      })
      .strict()
      .nullable(),
    flash: z.boolean(),
    atZero: z.enum(AUDIENCE_TIMER_AT_ZERO),
    zeroText: z.string().max(ZERO_TEXT_MAX),
    stage: z.boolean(),
    // alpha.31: left out, letters, so a look kept before reads as it was.
    digits: z.enum(TIMER_DIGITS).optional(),
    // alpha.32: only where it was put by hand.
    at: timerSpotSchema.optional(),
  })
  .strict();

/**
 * A look without its place by hand, as a Drashti before alpha.32 can read it: in the corner nearest to it, about as large.
 */
export function withoutSpot(look: AudienceTimerLook): AudienceTimerLook {
  const { at: _at, ...rest } = look;
  if (look.place !== 'free') return rest;
  const { x, y, scale } = spotOf(look);
  const size = Math.round(Math.log(scale) / Math.log(1.2));
  return {
    ...rest,
    place: `${y < 0.5 ? 'top' : 'bottom'}-${x < 0.5 ? 'left' : 'right'}`,
    size: Math.min(AUDIENCE_TIMER_SIZE.max, Math.max(AUDIENCE_TIMER_SIZE.min, size)),
  };
}
/** A look with the place it was put at, unless it has been moved since by a Drashti that knows no such place. */
export function withSpot(look: AudienceTimerLook, spot: unknown): AudienceTimerLook {
  const at = timerSpotSchema.safeParse(spot).data;
  if (!at) return look;
  const put: AudienceTimerLook = { ...look, place: 'free', at };
  const was = withoutSpot(put);
  return was.place === look.place && was.size === look.size ? put : look;
}

/** A look read from the library: whole and valid, else none (the default). */
export function readTimerLook(value: unknown): AudienceTimerLook | undefined {
  const parsed = audienceTimerLookSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** A time of day as Countdown to the start takes it: "19:30". */
export const startTimeSchema = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/u);
