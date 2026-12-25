import { z } from 'zod';
import { isArrangementId, type ArrangementId } from '../arrangements/arrangements';
import { COMBINATION_ID_PATTERN } from '../arrangements/layout-token-generator';

export const colourChoiceSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('system') }).strict(),
  z
    .object({
      mode: z.literal('chosen'),
      id: z.string().max(80).regex(new RegExp(COMBINATION_ID_PATTERN, 'u')),
    })
    .strict(),
]);
export type ColourChoice = z.infer<typeof colourChoiceSchema>;
export const runtimeColourPolicySchema = z
  .object({
    version: z.literal(1),
    dark: z.literal('black'),
    light: z.literal('white'),
  })
  .strict();
export type RuntimeColourPolicy = z.infer<typeof runtimeColourPolicySchema>;
export const RUNTIME_COLOUR_POLICY: Readonly<RuntimeColourPolicy> = Object.freeze({
  version: 1,
  dark: 'black',
  light: 'white',
});

export function parseColourChoice(input: unknown): ColourChoice {
  return colourChoiceSchema.parse(input);
}

/** This consumes only the old appearance COLOUR field, never the density Layout field. */
export function migrateLegacyColourChoice(input: unknown): ColourChoice {
  return input === 'black' || input === 'white' ? { mode: 'chosen', id: input } : { mode: 'system' };
}

export function resolveColourChoice(
  choice: ColourChoice,
  systemDark: boolean,
  valid: ReadonlySet<string>,
): string {
  const parsed = parseColourChoice(choice);
  if (parsed.mode === 'chosen' && valid.has(parsed.id)) return parsed.id;
  const id = RUNTIME_COLOUR_POLICY[systemDark ? 'dark' : 'light'];
  if (!valid.has(id)) throw new Error(`The arrangement has no required ${id} combination.`);
  return id;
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
