/** Authorised producer candidate, installed only through canonical source4. */
import type { CoreCombinationId } from './core-surface-basis';
import policy from './mop-core-consumer-bindings.v1.json';

type LocalArrangement = 'lyrics-desk' | 'stage-cues' | 'room-to-read';
type CoreValues = Readonly<Partial<Record<CoreCombinationId, Readonly<Record<string, string>>>>>;
interface LocalPolicy {
  readonly bindings: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly tintOverrides: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
}
const local: LocalPolicy = policy;
const surface = /^--zone-(?:top|bar|left|middle|right|desk)-surface$/u;
const ground = /^--zone-(?:top|bar|left|middle|right|desk)-(?:surface|card|selected)$/u;
const opaque = /^#[a-f0-9]{6}$/u;

export function applyMopCoreConsumerBindings(
  layout: string,
  id: CoreCombinationId,
  tokens: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  if (layout !== 'lyrics-desk' && layout !== 'stage-cues' && layout !== 'room-to-read') return tokens;
  const previous = { ...tokens };
  const result = { ...tokens };
  const existing = (role: string): string => {
    const value = previous[role];
    if (value === undefined || !opaque.test(value))
      throw new Error('An authorised local binding must resolve an existing same-core ground.');
    return value;
  };
  for (const [target, donor] of Object.entries(local.bindings[layout]?.[id] ?? {})) {
    if (!surface.test(target) || !ground.test(donor) || target === donor)
      throw new Error('An authorised consumer must bind to a distinct same-core ground role.');
    existing(target);
    result[target] = existing(donor);
  }
  for (const [target, value] of Object.entries(local.tintOverrides[layout]?.[id] ?? {})) {
    if (layout !== 'room-to-read' || id !== 'ash' || target !== '--zone-right-surface' || !opaque.test(value))
      throw new Error('Only the authorised P Ash conflicting ground may receive its minimum local tint.');
    existing(target);
    result[target] = value;
  }
  return result;
}
