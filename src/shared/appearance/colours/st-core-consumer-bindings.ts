/** Authorised fixed S/T producer policy; canonical installation belongs to source4. */
import type { CoreCombinationId } from './core-surface-basis';
import { SHARED_TOOL_PALETTE } from './shared-colour-palette';
import policy from './st-core-consumer-bindings.v1.json';

type LocalArrangement = 'broadcast-bridge' | 'paired-bays';
type CoreValues = Readonly<Partial<Record<CoreCombinationId, Readonly<Record<string, string>>>>>;
interface LocalPolicy {
  readonly bindings: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly tintOverrides: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly paletteShadeCorrections: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly omittedCountWordBindings: CoreValues;
}
const local: LocalPolicy = policy;
const surface = /^--zone-(?:top|bar|left|middle|right|side|desk)-surface$/u;
const ground = /^--zone-(?:top|bar|left|middle|right|side|desk)-(?:surface|card|selected)$/u;
const opaque = /^#[a-f0-9]{6}$/u;

export function applyStCoreConsumerBindings(
  layout: string,
  id: CoreCombinationId,
  tokens: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  if (layout !== 'broadcast-bridge' && layout !== 'paired-bays') return tokens;
  const previous = { ...tokens };
  const result = { ...tokens };
  const existing = (role: string): string => {
    const value = previous[role];
    if (value === undefined || !opaque.test(value))
      throw new Error('A literal S/T binding must resolve an existing same-core value.');
    return value;
  };
  for (const [target, donor] of Object.entries(local.bindings[layout]?.[id] ?? {})) {
    if (
      !surface.test(target) ||
      !ground.test(donor) ||
      target === donor ||
      existing(target) === existing(donor)
    )
      throw new Error('A zone must bind to a distinct existing ground of its same core.');
    result[target] = existing(donor);
  }
  for (const [target, value] of Object.entries(local.tintOverrides[layout]?.[id] ?? {})) {
    if (!surface.test(target) || !opaque.test(value) || existing(target) === value)
      throw new Error('A measured S/T tint may change only its fixed opaque local ground.');
    result[target] = value;
  }
  for (const [target, value] of Object.entries(local.paletteShadeCorrections[layout]?.[id] ?? {})) {
    if (
      layout !== 'paired-bays' ||
      (id !== 'graphite' && id !== 'slate') ||
      target !== '--wallpaper-edge' ||
      value !== SHARED_TOOL_PALETTE['video-inputs'].deep
    )
      throw new Error('Only the canonical T Wallpaper outline shade selection is permitted.');
    existing(target);
    result[target] = value;
  }
  if (layout === 'paired-bays') {
    for (const [target, donor] of Object.entries(local.omittedCountWordBindings[id] ?? {})) {
      if (
        !['black', 'teal', 'plum'].includes(id) ||
        target !== '--zone-middle-muted' ||
        donor !== '--zone-right-text' ||
        previous[target] !== undefined
      )
        throw new Error('Only the required omitted T count words may be added; no provided word may change.');
      result[target] = existing(donor);
    }
  }
  return result;
}
