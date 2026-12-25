import { z } from 'zod';
import type { DeckSlide } from './deck';
import { deckNativeTransitionSchema, isLaterDeckTransition } from './deck-transition';
import { TRANSITION_KINDS } from '../slides/model';
import { idSchema, transitionSchema } from '../slides/model-schema';
import { FORMULA_LENGTH } from './pptx-formula';

/*
 * A deck's slide as stored (Session 54, C2): a slide's `deck` column (migration 49) holds shared/decks/deck.ts's DeckSlide
 * as JSON, NULL for every other slide. Read back through this schema, so a value that does not read is a slide
 * without its deck (its picture, the last step's last frame, still shows), never an error. Fields this Drashti does
 * not know are kept as they are (a newer Drashti's), as an element's unknown data is (library/slides/slides.ts).
 */

/** A length or a moment in ms: whole, never below 0, at most a day. */
const ms = z
  .number()
  .int()
  .min(0)
  .max(24 * 3600 * 1000);

/** A fraction of the slide's width or height (a box may hang off the slide, as PowerPoint lets it). */
const fraction = z.number().min(-10).max(10);

/**
 * One of PowerPoint's own formulas of a shape's place and size, as the deck wrote it (shared/decks/pptx-formula.ts: one
 * Drashti does not read is drawn as Basic Zoom In, never run).
 */
const formula = z
  .string()
  .min(1)
  .max(FORMULA_LENGTH)
  .regex(/^[-+*/^().,#_a-z0-9 ]+$/iu);

const stepSchema = z.looseObject({
  clipId: idSchema,
  clipMs: ms,
  transitionMs: ms.optional(),
  lastId: idSchema,
  holdId: idSchema.optional(),
  holdMs: ms.optional(),
});

const effectSchema = z.looseObject({
  shapeId: idSchema,
  step: z.number().int().min(0).max(9999),
  phase: z.enum(['in', 'out', 'emphasis']),
  kind: z.enum([
    'appear',
    'fade',
    'fly',
    'wipe',
    'zoom',
    'spin',
    'pulse',
    'float',
    'split',
    'grow-shrink',
    'shape',
    'wheel',
    'bars',
    'bounce',
  ]),
  delayMs: ms,
  durationMs: ms,
  accel: z.number().min(0).max(1).optional(),
  decel: z.number().min(0).max(1).optional(),
  autoReverse: z.literal(true).optional(),
  direction: z.enum(['left', 'right', 'up', 'down']).optional(),
  verticalDirection: z.enum(['up', 'down']).optional(),
  degrees: z.number().optional(),
  fade: z.literal(true).optional(),
  distance: z.number().min(0).max(1).optional(),
  splitAxis: z.enum(['x', 'y']).optional(),
  scale: z.number().min(0).max(10).optional(),
  scaleFrom: z.number().min(0).max(10).optional(),
  path: z
    .array(z.array(z.number().min(-100).max(100)))
    .min(2)
    .max(1000)
    .refine(
      ([first, ...rest]) =>
        first?.length === 2 && rest.every((entry) => entry.length === 2 || entry.length === 6),
      { message: 'A motion path starts at a point, then goes by lines and curves.' },
    )
    .optional(),
  color: z
    .string()
    .regex(/^[0-9A-Fa-f]{6}$/u)
    .optional(),
  zoomAway: z.object({ w: formula, h: formula, x: formula.optional(), y: formula.optional() }).optional(),
  shape: z.enum(['circle', 'box', 'diamond', 'plus']).optional(),
  inward: z.literal(true).optional(),
  spokes: z.number().int().min(1).max(8).optional(),
  bars: z.enum(['horizontal', 'vertical']).optional(),
  paragraphs: z
    .tuple([z.number().int().min(0).max(9999), z.number().int().min(0).max(9999)])
    .refine(([first, last]) => first <= last, { message: 'A paragraph range must not run backwards.' })
    .optional(),
});

const motionSchema = z
  .looseObject({
    effects: z.array(effectSchema).max(10_000),
    stepsMs: z.array(ms).min(1).max(10_000),
    approximate: z.boolean(),
  })
  .refine(({ effects, stepsMs }) => effects.every((effect) => effect.step < stepsMs.length), {
    message: 'An effect must belong to a deck step.',
    path: ['effects'],
  });

const startSchema = z.union([
  z.looseObject({ step: z.number().int().min(0).max(10_000), offsetMs: ms }),
  z.looseObject({ clicked: z.literal(true) }),
]);

const mediaSchema = z.looseObject({
  kind: z.enum(['video', 'audio']),
  mediaId: idSchema,
  box: z.object({ x: fraction, y: fraction, w: fraction.nonnegative(), h: fraction.nonnegative() }),
  posterId: idSchema.optional(),
  clip: z.object({ startMs: ms, endMs: ms.nullable() }).optional(),
  loop: z.boolean(),
  volume: z.number().min(0).max(1),
  muted: z.boolean().optional(),
  fadeInMs: ms.optional(),
  fadeOutMs: ms.optional(),
  start: startSchema,
  acrossSlides: z.number().int().min(1).max(10_000).optional(),
  name: z.string().max(300).optional(),
  hideWhenStopped: z.boolean().optional(),
  enterStep: z.number().int().min(0).max(10_000).optional(),
  exitStep: z.number().int().min(0).max(10_000).optional(),
});

export const deckSlideSchema = z.looseObject({
  transition: z
    .looseObject({
      name: z.string().min(1).max(200),
      durationMs: ms,
      nativeTransition: deckNativeTransitionSchema.optional(),
      soundId: idSchema.optional(),
    })
    .optional(),
  deckAdvanceMs: ms.optional(),
  after: idSchema.optional(),
  sourceStillId: idSchema.optional(),
  steps: z.array(stepSchema).max(10_000),
  motion: motionSchema.optional(),
  media: z.array(mediaSchema).max(1000),
  preparing: z.literal(true).optional(),
  drashti: z.object({ transition: transitionSchema, mode: z.enum(['over', 'instead']) }).optional(),
  // Each click's own, over its motion or instead of it (C2's show: the slide editor sets both).
  stepTransitions: z
    .record(
      z.string().regex(/^\d{1,5}$/u),
      z.object({ transition: transitionSchema, mode: z.enum(['over', 'instead']) }),
    )
    .optional(),
});

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** A slide change of a kind only a later Drashti has (alpha.31). One it knows and cannot read is damaged, not later. */
export function isLaterChange(change: unknown): boolean {
  const kind = record(change)?.['kind'];
  return typeof kind === 'string' && !(TRANSITION_KINDS as readonly string[]).includes(kind);
}

/** A deck without the slide changes only a later Drashti has: its builds and its other changes still play. */
export function withoutLaterChanges(kept: unknown): unknown {
  const deck = record(structuredClone(kept));
  if (!deck) return kept;
  const later = (own: unknown) => isLaterChange(record(own)?.['transition']);
  if (later(deck['drashti'])) delete deck['drashti'];
  const steps = Object.entries(record(deck['stepTransitions']) ?? {});
  if (steps.some(([, step]) => later(step)))
    deck['stepTransitions'] = Object.fromEntries(steps.filter(([, step]) => !later(step)));
  const own = record(deck['transition']);
  if (own && isLaterDeckTransition(record(own['nativeTransition']) ?? {})) delete own['nativeTransition'];
  return deck;
}

/** A slide's deck as stored, or null for none (and for one that does not read). */
export function deckFromJson(json: string | null | undefined): DeckSlide | null {
  if (!json) return null;
  try {
    const kept: unknown = JSON.parse(json);
    const parsed = deckSlideSchema.safeParse(kept);
    if (parsed.success) return parsed.data;
    // It stays in the library as it was.
    const without = deckSlideSchema.safeParse(withoutLaterChanges(kept));
    return without.success ? without.data : null;
  } catch {
    return null;
  }
}

/** A slide's deck as it is stored: JSON, or null for a slide made from no deck. */
export function deckToJson(deck: DeckSlide | null | undefined): string | null {
  return deck ? JSON.stringify(deck) : null;
}

/** Every media item a deck's slide uses: its steps' clips, last frames and holds, its media and their posters. */
export function deckMediaIds(deck: DeckSlide): string[] {
  const ids = new Set<string>();
  if (deck.sourceStillId) ids.add(deck.sourceStillId);
  for (const s of deck.steps) {
    ids.add(s.clipId);
    ids.add(s.lastId);
    if (s.holdId) ids.add(s.holdId);
  }
  for (const m of deck.media) {
    ids.add(m.mediaId);
    if (m.posterId) ids.add(m.posterId);
  }
  if (deck.transition?.soundId) ids.add(deck.transition.soundId);
  return [...ids];
}

/** The same deck with every media id `swap` gives (an import's references made library ids, or a copy's). */
export function mapDeckMedia(deck: DeckSlide, swap: (id: string) => string): DeckSlide {
  return {
    ...deck,
    ...(deck.transition
      ? {
          transition: {
            ...deck.transition,
            ...(deck.transition.soundId ? { soundId: swap(deck.transition.soundId) } : {}),
          },
        }
      : {}),
    ...(deck.after ? { after: swap(deck.after) } : {}),
    ...(deck.sourceStillId ? { sourceStillId: swap(deck.sourceStillId) } : {}),
    steps: deck.steps.map((s) => ({
      ...s,
      clipId: swap(s.clipId),
      lastId: swap(s.lastId),
      ...(s.holdId ? { holdId: swap(s.holdId) } : {}),
    })),
    media: deck.media.map((m) => ({
      ...m,
      mediaId: swap(m.mediaId),
      ...(m.posterId ? { posterId: swap(m.posterId) } : {}),
    })),
  };
}
