import { z } from 'zod';
import { CALENDAR_LANGS } from '../calendar/calendar';
import { isAnimation } from '../lower-thirds/designs/lower-third-animations';
import { LOWER_THIRD_FONTS } from '../lower-thirds/templates/lower-third-fonts';
import {
  keptLook,
  MESSAGE_BEHIND,
  MESSAGE_COLUMNS,
  MESSAGE_ROWS,
  MESSAGE_SECONDS,
  MESSAGE_SIZE,
  type MessageLook,
  type MessagePlace,
} from './message-look';
import type { MessageField, MessageTemplate, MessageTemplateFields } from './messages';
import { cleanNameSchema } from '../words/rename-name';

/*
 * The checks of a message and its look, for what arrives over IPC and what is read from the library. Apart from their
 * shapes (messages.ts, message-look.ts), as they bring every animation with them, which no window starts with.
 */

const hex = z.string().regex(/^#[0-9a-f]{6}$/iu, 'a colour as #rrggbb');
const fraction = z.number().min(0).max(1);

export const messagePlaceSchema: z.ZodType<MessagePlace> = z.union([
  z.object({ row: z.enum(MESSAGE_ROWS), column: z.enum(MESSAGE_COLUMNS) }).strict(),
  z.object({ x: fraction, y: fraction }).strict(),
]);

export const messageLookSchema: z.ZodType<MessageLook> = z
  .object({
    place: messagePlaceSchema,
    animation: z.string().max(80).refine(isAnimation, 'an animation from the library'),
    font: z.enum(LOWER_THIRD_FONTS),
    size: z.number().int().min(MESSAGE_SIZE.min).max(MESSAGE_SIZE.max),
    color: hex,
    weight: z.union([z.literal(400), z.literal(500), z.literal(700)]),
    behind: z.enum(MESSAGE_BEHIND),
    behindColor: hex,
    behindOpacity: fraction,
  })
  .strict();

/** A look read from the library or a saved state: whole and valid, or none (the standard look). */
export function readLook(value: unknown): MessageLook | undefined {
  const parsed = messageLookSchema.safeParse(value);
  return parsed.success ? keptLook(parsed.data) : undefined;
}

/** How long a message stays up, read the same way: whole seconds within the limits, or none (until taken off). */
export function readSeconds(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MESSAGE_SECONDS.min &&
    value <= MESSAGE_SECONDS.max
    ? value
    : undefined;
}

const fieldSchema: z.ZodType<MessageField> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text') }).strict(),
  z.object({ kind: z.literal('timer'), timerId: z.string().min(1).max(128) }).strict(),
  z.object({ kind: z.literal('samvat'), lang: z.enum(CALENDAR_LANGS) }).strict(),
]);

export const messageTemplateSchema: z.ZodType<MessageTemplateFields> = z
  .object({
    name: cleanNameSchema(80),
    template: z.string().trim().min(1).max(300),
    fields: z
      .record(z.string().min(1).max(40), fieldSchema)
      .refine((f) => Object.keys(f).length <= 20, 'too many fields'),
    // Session 55 (Part 15): its look and its time up, each left out for the standard.
    look: messageLookSchema.optional(),
    seconds: z.number().int().min(MESSAGE_SECONDS.min).max(MESSAGE_SECONDS.max).optional(),
  })
  .strict();

/** A template put back as it was (Undo of a change or a removal, Session 55): its id too. */
export const keptTemplateSchema: z.ZodType<MessageTemplate> = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(80),
    template: z.string().trim().min(1).max(300),
    fields: z
      .record(z.string().min(1).max(40), fieldSchema)
      .refine((f) => Object.keys(f).length <= 20, 'too many fields'),
    look: messageLookSchema.optional(),
    seconds: z.number().int().min(MESSAGE_SECONDS.min).max(MESSAGE_SECONDS.max).optional(),
  })
  .strict();
