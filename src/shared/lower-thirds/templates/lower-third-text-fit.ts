/** Intrinsic ink, measured before any authored 3D projection. Positive left is ink before its text origin. */
export interface TextInk30 {
  advance: number;
  left: number;
  right: number;
  ascent: number;
  descent: number;
}
export interface TextExtent30 {
  width: number;
  height: number;
}
export function textFootprint30(ink: TextInk30, align: 'left' | 'centre' = 'left'): TextExtent30 {
  const { advance, left, right, ascent, descent } = ink;
  return {
    width:
      align === 'centre'
        ? Math.max(advance, 2 * Math.max(advance / 2 + left, right - advance / 2))
        : Math.max(advance, Math.max(0, left) + right),
    height: Math.max(0, ascent) + Math.max(0, descent),
  };
}
/** One scale for an entire current/next glyph set; authored text never grows or loses graphemes. */
export function textFitScale30(box: TextExtent30, ink: readonly TextExtent30[]): number {
  if (
    !Number.isFinite(box.width) ||
    !Number.isFinite(box.height) ||
    box.width <= 0 ||
    box.height <= 0 ||
    ink.some((i) => !Number.isFinite(i.width) || !Number.isFinite(i.height))
  )
    return 1;
  return Math.min(
    1,
    ...ink.map((i) => Math.min(box.width / Math.max(1, i.width), box.height / Math.max(1, i.height))),
  );
}
/** Request authored plate geometry growth before shrinking any text. All widths except pixels are cqw. */
export function requestedPlateWidth30(
  current: number,
  max: number,
  inkWidth: number,
  availableWidth: number,
  cqwPixels: number,
): number {
  if (
    ![current, max, inkWidth, availableWidth, cqwPixels].every(Number.isFinite) ||
    current <= 0 ||
    max < current ||
    cqwPixels <= 0
  )
    return current;
  return Math.min(max, current + Math.max(0, inkWidth - availableWidth) / cqwPixels);
}
