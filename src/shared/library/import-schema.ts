import { z } from 'zod';
import type { ImportOptions } from './import';

/*
 * Checks for import requests arriving over IPC. Whether a path is absolute
 * and exists is checked in the main process, which can see the file system.
 */

const pathSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine((p) => !p.includes('\0'), 'a path cannot contain NUL');

/** The most files and folders one import is asked for; a folder brings all it holds. */
const PATHS_MAX = 1000;
const importPathsSchema = z.array(pathSchema).min(1).max(PATHS_MAX);

/** The files and folders an import, or a drop, is given; or why they cannot be. */
export function importPathsOf(raw: unknown): { ok: true; paths: string[] } | { ok: false; message: string } {
  const paths = importPathsSchema.safeParse(raw);
  if (paths.success) return { ok: true, paths: paths.data };
  const many = Array.isArray(raw) && raw.length > PATHS_MAX;
  return {
    ok: false,
    message: many
      ? 'That is more than 1,000 files at once. Import the folder they are in, or fewer files at a time.'
      : 'Choose one or more files or folders to import.',
  };
}

const choiceSchema = z.enum(['replace', 'keep-both', 'skip']);

export const importOptionsSchema: z.ZodType<ImportOptions> = z
  .object({
    onConflict: z.enum(['ask', 'replace', 'keep-both', 'skip']).optional(),
    maxVideoHeight: z.literal(1080).optional(),
    decisions: z
      .record(pathSchema, choiceSchema)
      .refine((d) => Object.keys(d).length <= 10_000, 'too many decisions')
      .optional(),
  })
  .strict();

export const runIdSchema = z.string().min(1).max(128);
