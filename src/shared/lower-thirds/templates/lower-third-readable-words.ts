import {
  animationFrame,
  REST,
  type AnimationFrame,
  type LowerThirdAnimation,
  type Pose,
} from '../designs/lower-third-animations';

// Shared-only intake of the actual output envelope; no catalogue, Main, timer or graphics dependency.
/** Preserve each source curve while limiting the old percentage-based Max word travel at1080p. */
function boundedMaxWord(pose: Pose): Pose {
  const legacy = /^translate\((-?[\d.]+)%, (-?[\d.]+)%\)$/u.exec(pose.transform);
  if (!legacy) return pose;
  const x = (Number(legacy[1]) * 24) / 145;
  const y = (Number(legacy[2]) * 24) / 145;
  const scale = Math.min(1, 24 / Math.max(1, Math.hypot(x, y)));
  const pixel = (v: number) =>
    `calc(var(--lt29-pixel, 1px) * ${String(Math.round(v * scale * 100000) / 100000)})`;
  return { ...pose, transform: x === 0 && y === 0 ? '' : `translate(${pixel(x)}, ${pixel(y)})` };
}

export function readableLowerThirdWords(
  animation: LowerThirdAnimation,
  phase: 'in' | 'out',
  t: number,
  units: number,
  length: number,
  frame: AnimationFrame,
  boundTravel: boolean,
): AnimationFrame {
  const textAt = phase === 'in' ? (Math.max(0, t) * length) / Math.min(600, length) : t;
  const text = phase === 'in' ? animationFrame(animation, phase, textAt, units, 'bold') : frame;
  const word = (pose: Pose) => (boundTravel ? boundedMaxWord(pose) : pose);
  return {
    ...frame,
    logo: text.logo,
    unit: (i, context) => word(text.unit(i, context)),
    ...(frame.reviewed &&
      text.reviewed && {
        reviewed: {
          parts: {
            ...frame.reviewed.parts,
            name: text.reviewed.parts.name,
            role: text.reviewed.parts.role,
            nu: text.reviewed.parts.nu,
            ru: text.reviewed.parts.ru,
          },
          words: (line) => word(text.reviewed?.words(line) ?? REST),
        },
      }),
  };
}
