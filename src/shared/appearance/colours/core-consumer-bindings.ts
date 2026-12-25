/** Producer candidate: install beside core-surface-basis.ts through source4. */
import type { CoreCombinationId } from './core-surface-basis';
import policy from './core-consumer-bindings.v1.json';

type LocalArrangement = 'reading-desk' | 'media-workbench' | 'laptop-deck';
type CoreValues = Readonly<Partial<Record<CoreCombinationId, Readonly<Record<string, string>>>>>;
interface LocalPolicy {
  readonly bindings: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly preserveDerivedBindings: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly tintOverrides: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
}
const local: LocalPolicy = policy;
const surface = /^--zone-(?:top|bar|left|middle|right|side|desk)-surface$/u;
const line = /^--zone-(?:top|bar|left|middle|right|side|desk)-line$/u;
const opaque = /^#[a-f0-9]{6}$/u;

export function applyCoreConsumerBindings(
  layout: string,
  id: CoreCombinationId,
  tokens: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  if (layout !== 'reading-desk' && layout !== 'media-workbench' && layout !== 'laptop-deck') return tokens;
  const previous = { ...tokens };
  const result = { ...tokens };
  const existing = (source: string): string => {
    const value = previous[source];
    if (value === undefined || !opaque.test(value))
      throw new Error('A local binding must resolve an existing same-core ground.');
    return value;
  };
  for (const [target, source] of Object.entries(local.preserveDerivedBindings[layout]?.[id] ?? {})) {
    if (!line.test(target) || !surface.test(source) || target !== source.replace(/surface$/u, 'line'))
      throw new Error('Only the original same-zone derived line may be preserved.');
    if (previous[target] !== undefined && previous[target] !== existing(source))
      throw new Error('A provided canonical line must remain byte-exact.');
    result[target] = existing(source);
  }
  for (const [target, source] of Object.entries(local.bindings[layout]?.[id] ?? {})) {
    if (
      !surface.test(target) ||
      (!surface.test(source) && source !== '--zone-middle-card' && source !== '--zone-left-selected')
    )
      throw new Error('A consumer may bind only to an existing same-core ground role.');
    result[target] = existing(source);
  }
  for (const [target, value] of Object.entries(local.tintOverrides[layout]?.[id] ?? {})) {
    if (!surface.test(target) || !opaque.test(value))
      throw new Error('A local tint is restricted to its authorised opaque ground.');
    result[target] = value;
  }
  return result;
}
