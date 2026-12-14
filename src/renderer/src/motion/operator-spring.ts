import { supportsFlags } from 'motion-dom';

/** Set the lead-authorised Electron capability before any operator Motion call. */
export function prepareOperatorSpring(): void {
  // Electron Chromium supports linear(); avoid Motion's detached animation-based capability probe.
  supportsFlags['linearEasing'] = true;
}

/** The approved spring samples; the binding 2% bound is applied before WAAPI receives the curve. */
export const OPERATOR_SPRING = { mass: 1, stiffness: 400, damping: 30 } as const;
export const OPERATOR_SPRING_DURATION_MS = 500;
const SAMPLES = [
  0, 0.1419, 0.4081, 0.6576, 0.8394, 0.95, 1.0056, 1.026, 1.0276, 1.0214, 1.0138, 1.0074, 1.0031, 1.0006,
  0.9995, 1, 1,
] as const;
export const operatorSpringProgress = (p: number): number => {
  const position = Math.max(0, Math.min(1, p)) * (SAMPLES.length - 1);
  const index = Math.floor(position);
  const a = SAMPLES[index] ?? 1,
    b = SAMPLES[index + 1] ?? 1;
  return Math.max(0, Math.min(1.02, a + (b - a) * (position - index)));
};
