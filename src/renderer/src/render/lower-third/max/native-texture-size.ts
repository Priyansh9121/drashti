import type { Size } from '../../../../../shared/screens/scaling';
/** Match the displayed pixel grid, within the established 4096×2304 native capture ceiling. */
export function nativeTextureSize30(logical: Size, visible?: Size, ratio = 1): Size {
  const positive = (n: number) => Number.isFinite(n) && n > 0;
  const measured = visible && positive(visible.width) && positive(visible.height) ? visible : logical;
  const dpr = positive(ratio) ? ratio : 1;
  const width = measured.width * dpr,
    height = measured.height * dpr;
  const scale = Math.min(1, 4096 / width, 2304 / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
