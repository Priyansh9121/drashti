/** Fixed Q/R core consumer policy (canonical r11): same-core bindings first, then measured local tints. */
import type { CoreCombinationId } from './core-surface-basis';
import policy from './qr-core-consumer-bindings.v1.json';
import { SHARED_TOOL_PALETTE } from './shared-colour-palette';

type LocalArrangement = 'cross-desk' | 'inner-spine';
type CoreValues = Readonly<Partial<Record<CoreCombinationId, Readonly<Record<string, string>>>>>;
interface LocalPolicy {
  readonly bindings: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly tintOverrides: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
  readonly paletteShadeCorrections: Readonly<Partial<Record<LocalArrangement, CoreValues>>>;
}
const local: LocalPolicy = policy;
const surface = /^--zone-(?:top|bar|left|middle|right|side|desk)-surface$/u;
const ground = /^--zone-(?:top|bar|left|middle|right|side|desk)-(?:surface|card|selected)$/u;
const opaque = /^#[a-f0-9]{6}$/u;
/** Q's Wallpaper sits on its Side ground; these four take the canonical light Wallpaper outline shade. */
const wallpaperHosts: readonly CoreCombinationId[] = ['white', 'ash', 'saffron', 'indigo'];

export function applyQrCoreConsumerBindings(
  layout: string,
  id: CoreCombinationId,
  tokens: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  if (layout !== 'cross-desk' && layout !== 'inner-spine') return tokens;
  const previous = { ...tokens };
  const result = { ...tokens };
  const existing = (role: string): string => {
    const value = previous[role];
    if (value === undefined || !opaque.test(value))
      throw new Error('A literal Q/R binding must resolve an existing same-core value.');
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
      throw new Error('A measured Q/R tint may change only its fixed opaque local ground.');
    result[target] = value;
  }
  for (const [target, value] of Object.entries(local.paletteShadeCorrections[layout]?.[id] ?? {})) {
    if (
      layout !== 'cross-desk' ||
      !wallpaperHosts.includes(id) ||
      target !== '--wallpaper-edge' ||
      value !== SHARED_TOOL_PALETTE['video-inputs'].light
    )
      throw new Error('Only the canonical Q Wallpaper outline shade selection is permitted.');
    existing(target);
    result[target] = value;
  }
  return result;
}
