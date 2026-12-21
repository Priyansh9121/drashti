export const tooltipWarm30 = (last: number | null, now: number) =>
  last !== null && now >= last && now - last <= 300;
