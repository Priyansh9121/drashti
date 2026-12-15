import type { LtReworkExtra29 } from '../../../shared/lt-rework-channels-29-rw1';

export interface ReworkExtraStyle29 {
  transform: string;
  clipPath: string;
  setProperty(name: string, value: string): void;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const TEMPLATE_BASE = /\s*perspective\([^)]*\) rotateY\([^)]*\)/u;

/**
 * Write the extras the TemplatePaint29 core has no channel for. rotateYdeg and clipBottom use the element's own
 * style (appended to / replacing only their own transform and clip-path parts); every morph/progress extra is a
 * CSS custom property (--lt29-x-<name>) read by the item's scene, so no layout or word slot is touched.
 */
export function paintReworkExtras29(
  style: ReworkExtraStyle29,
  extras: Partial<Record<LtReworkExtra29, number>>,
  baseTransform: string,
): void {
  const rotateY = extras.rotateYdeg;
  const base = baseTransform.replace(TEMPLATE_BASE, '').trim();
  const transform =
    rotateY === undefined || rotateY === 0
      ? base
      : `${base} perspective(900px) rotateY(${String(rotateY)}deg)`.trim();
  if (style.transform !== transform) style.transform = transform;
  if (extras.clipBottom !== undefined) {
    const clip = clamp(extras.clipBottom);
    const value = clip > 0 ? `inset(0 0 ${String(100 * clip)}% 0)` : '';
    if (style.clipPath !== value) style.clipPath = value;
  }
  for (const name of [
    'cellReveal',
    'dashErase',
    'lengthMorph',
    'boundsMorph',
    'edgeProgress',
    'heightMorph',
    'pointOpacity',
  ] as const) {
    const v = extras[name];
    if (v !== undefined) style.setProperty(`--lt29-x-${name}`, String(clamp(v)));
  }
}
