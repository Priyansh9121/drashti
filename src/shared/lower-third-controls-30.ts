import { isLowerThirdStyle30 } from './lower-third-identity-30';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from './lower-thirds';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export function controls30(look: LowerThirdLook, bounds = { left: 0, right: 25 }) {
  const scale = clamp(look.size / DEFAULT_LOWER_THIRD_LOOK.size, 0.4, 2.4);
  const x =
    look.align === 'right'
      ? 100 - bounds.right * scale
      : look.align === 'centre'
        ? (100 - (bounds.right - bounds.left) * scale) / 2 - bounds.left * scale
        : 0;
  return {
    scale,
    x,
    y: DEFAULT_LOWER_THIRD_LOOK.bottom - look.bottom,
    opacity: clamp(
      isLowerThirdStyle30(look.style)
        ? look.bandOpacity
        : look.bandOpacity / DEFAULT_LOWER_THIRD_LOOK.bandOpacity,
      0,
      1,
    ),
  };
}
const colours = /#[\da-f]{6}(?:[\da-f]{2})?\b|rgba?\([^)]*\)/giu;
/** Only colour-bearing CSS declarations change; geometry and animation variables stay authored. */
export function recolour30(css: string, look: LowerThirdLook): string {
  const own = look.designColours !== false;
  const alpha = controls30(look).opacity;
  if (own && alpha === 1) return css;
  return css.replace(
    /(^|;)(\s*)(background(?:-color)?|color|border(?:-(?:top|left|right|bottom))?|box-shadow):([^;]*)/giu,
    (_whole, prefix: string, space: string, key: string, value: string) => {
      const kind = key.toLowerCase();
      let out = value;
      if (!own)
        out = out.replace(
          colours,
          kind === 'color'
            ? look.text
            : kind.startsWith('background')
              ? look.band
              : (look.accent ?? '#d4af37'),
        );
      if (alpha < 1 && kind.startsWith('background'))
        out = out.replace(colours, (c) => `color-mix(in srgb, ${c} ${alpha * 100}%, transparent)`);
      return `${prefix}${space}${key}:${out}`;
    },
  );
}
