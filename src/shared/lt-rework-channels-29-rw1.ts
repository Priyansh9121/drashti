import type { LtReworkValues29 } from './lt-rework-sample-29-rw1';

/** Authored properties that the existing PaintPose29 channels already carry, and the channel each maps to. */
const CHANNEL: Readonly<
  Record<string, 'x' | 'y' | 'scaleX' | 'scaleY' | 'opacity' | 'strokeProgress' | 'lightProgress'>
> = {
  opacity: 'opacity',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
  translateXpx: 'x',
  translateYpx: 'y',
  pathProgress: 'strokeProgress',
  highlightProgress: 'lightProgress',
};
/** Authored properties with NO PaintPose29 channel; carried as extras for template-paint-29-rework-rw1.ts. */
export const LT_REWORK_EXTRA_PROPERTIES_29 = [
  'rotateYdeg',
  'cellReveal',
  'dashErase',
  'clipBottom',
  'lengthMorph',
  'boundsMorph',
  'edgeProgress',
  'heightMorph',
  'pointOpacity',
] as const;
export type LtReworkExtra29 = (typeof LT_REWORK_EXTRA_PROPERTIES_29)[number];

export interface LtReworkPaintTarget29 {
  readonly channels: Partial<
    Record<'x' | 'y' | 'scaleX' | 'scaleY' | 'opacity' | 'strokeProgress' | 'lightProgress', number>
  >;
  readonly extras: Partial<Record<LtReworkExtra29, number>>;
}

/** Split sampled authored values into existing paint channels and extras. Unknown properties are a hard error. */
export function reworkPaintTargets29(values: LtReworkValues29): Map<string, LtReworkPaintTarget29> {
  const out = new Map<string, LtReworkPaintTarget29>();
  for (const [target, props] of values) {
    const channels: Record<string, number> = {},
      extras: Record<string, number> = {};
    for (const [property, value] of Object.entries(props)) {
      const channel = Object.hasOwn(CHANNEL, property) ? CHANNEL[property] : undefined;
      if (channel) channels[channel] = value;
      else if ((LT_REWORK_EXTRA_PROPERTIES_29 as readonly string[]).includes(property))
        extras[property] = value;
      else throw new Error(`Unmapped rework property ${property} on ${target}`);
    }
    out.set(target, { channels, extras });
  }
  return out;
}
