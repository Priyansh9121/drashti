import { z } from 'zod';
import { isArrangementId, type ArrangementId } from '../arrangements/arrangements';

export const colourChoiceSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('system') }).strict(),
  z
    .object({
      mode: z.literal('chosen'),
      id: z
        .string()
        .max(80)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
    })
    .strict(),
]);
export type ColourChoice = z.infer<typeof colourChoiceSchema>;

/** This consumes only the old appearance COLOUR field, never the density Layout field. */
export function migrateLegacyColourChoice(input: unknown): ColourChoice {
  return input === 'black' || input === 'white' ? { mode: 'chosen', id: input } : { mode: 'system' };
}

const ARRANGEMENT_COMMAND = 'arrangement:';
/** Uses the existing <=80-character appearance.choose string route; no IPC extension. */
export function arrangementChoiceCommand(arrangement: ArrangementId): string {
  if (!isArrangementId(arrangement)) throw new Error('Unknown arrangement.');
  return `${ARRANGEMENT_COMMAND}${arrangement}`;
}
export function parseArrangementChoiceCommand(command: unknown): ArrangementId | null {
  if (typeof command !== 'string' || command.length > 80 || !command.startsWith(ARRANGEMENT_COMMAND))
    return null;
  const id = command.slice(ARRANGEMENT_COMMAND.length);
  return isArrangementId(id) ? id : null;
}
