/** Browser serialization of the approved fixture's literal sRGB paints, preserving supplied alpha. */
export function cssPaint30(value: string): string {
  if (/^#[\da-f]{6}$/iu.test(value))
    return `rgb(${[1, 3, 5].map((at) => Number.parseInt(value.slice(at, at + 2), 16)).join(', ')})`;
  const rgba = /^rgba?\(([^)]+)\)$/iu.exec(value);
  if (!rgba) throw new Error(`Unsupported approved literal paint ${value}`);
  const parts = (rgba[1] ?? '').split(',').map(Number);
  if (parts.length !== 3 && parts.length !== 4) throw new Error(`Invalid approved literal paint ${value}`);
  const opaque = parts.length === 3 || parts[3] === 1;
  return `${opaque ? 'rgb' : 'rgba'}(${(opaque ? parts.slice(0, 3) : parts).join(', ')})`;
}
