/** Fit the whole column, rather than independently fitting rows that overlap when stacked. Values are CSS pixels. */
export function columnFitScale30(
  availableHeight: number,
  heights: readonly number[],
  margins: readonly number[],
): number {
  const total = [...heights, ...margins].reduce((sum, value) => sum + Math.max(0, value), 0);
  if (
    !Number.isFinite(availableHeight) ||
    !Number.isFinite(total) ||
    availableHeight <= 0 ||
    total <= availableHeight
  )
    return 1;
  return Math.max(0, availableHeight - 2) / total;
}
