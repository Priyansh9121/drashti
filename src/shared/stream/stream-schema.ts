import { z } from 'zod';
import type { DeviceChoice, StreamProfileInput } from './stream';
import { MAX_PLACES, placeName, SOUND_DELAY_MAX_MS, STREAM_LAYOUTS, STREAM_PRESET_IDS } from './stream';
import { cleanNameSchema } from '../words/rename-name';

/*
 * Stream settings as they arrive over IPC, checked before anything is kept.
 */

export const deviceChoiceSchema: z.ZodType<DeviceChoice> = z.object({
  id: z.string().min(1).max(500),
  label: z.string().max(300),
});

/** rtmp:// or rtmps://, a host, and a path; no key in a query or after a #. */
export const streamUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((u) => {
    try {
      const url = new URL(u);
      return (
        (url.protocol === 'rtmps:' || url.protocol === 'rtmp:') &&
        url.hostname !== '' &&
        url.search === '' &&
        url.hash === '' &&
        url.username === '' &&
        url.password === ''
      );
    } catch {
      return false;
    }
  }, 'An address starting rtmps:// (or rtmp://), with no key in it.')
  // Facebook takes a stream only over a secure connection (Session 28).
  .refine(
    (u) => !(placeName(u) === 'Facebook' && /^rtmp:/iu.test(u)),
    'Facebook takes only a secure address: rtmps://.',
  );

export const streamProfileInputSchema: z.ZodType<StreamProfileInput> = z.object({
  name: cleanNameSchema(80),
  url: streamUrlSchema,
  preset: z.enum(STREAM_PRESET_IDS),
  camera: deviceChoiceSchema.nullable(),
  sound: deviceChoiceSchema.nullable(),
  soundDelayMs: z.number().int().min(0).max(SOUND_DELAY_MAX_MS),
  mixOwnSound: z.boolean(),
  // The other places (Session 28): three at most, the profile's own address with them.
  more: z
    .array(z.object({ id: z.string().min(1).max(100).optional(), url: streamUrlSchema }))
    .max(MAX_PLACES - 1, 'Three places at most.')
    .optional(),
});

/**
 * A stream key as YouTube gives it: letters, digits and dashes, with no
 * spaces or slashes (so it cannot change the address it is added to).
 */
export const streamKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/u, 'A stream key is letters, digits and dashes.');

/**
 * A stream key pasted on the end of the address (security SEC-2): the address without it, and the key, when the
 * address's last folder (after the service's own) is key-shaped, 16 or more of a key's letters, digits, dashes and
 * underscores. Such an address is still taken as it is; Stream settings say so and offer to move the key into
 * Stream key, where it is kept in this computer's secure storage instead of the library (and its backups).
 */
export function keyInAddress(url: string): { address: string; key: string } | null {
  const trimmed = url.trim().replace(/\/+$/u, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'rtmps:' && parsed.protocol !== 'rtmp:') return null;
  if (parsed.search !== '' || parsed.hash !== '') return null;
  if (parsed.pathname.split('/').filter((part) => part !== '').length < 2) return null;
  const [, address = '', key = ''] = /^(.*)\/([^/]*)$/u.exec(trimmed) ?? [];
  if (key.length < 16 || !streamKeySchema.safeParse(key).success) return null;
  return { address, key };
}

export const streamLayoutSchema = z.enum(STREAM_LAYOUTS);

/** Going live and ending are public: a window must say the operator confirmed. */
export const confirmedSchema = z.object({ confirmed: z.literal(true) });
