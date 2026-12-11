import type { SlideElement } from './model';

/* PowerPoint's Morph, drawn by Drashti's own engine (alpha.28): Red stub, the tests first. */

export type MorphOption = 'object' | 'word' | 'char';

export interface MorphPair {
  from: string;
  to: string;
}

export const MORPH_SWAP = Number.NaN;

export function morphCurves(_progress: number): { background: number; out: number; in: number } {
  return { background: Number.NaN, out: Number.NaN, in: Number.NaN };
}

export function morphPairs(_from: readonly SlideElement[], _to: readonly SlideElement[]): MorphPair[] {
  return [];
}

export function morphColor(a: string, _b: string, _t: number): string {
  return a;
}

export function morphElement(_from: SlideElement, to: SlideElement, _t: number): SlideElement {
  return to;
}

export function morphSameContent(_from: SlideElement, _to: SlideElement): boolean {
  return false;
}

export function morphLayers(_progress: number): { above: 'out' | 'in'; background: number; shapes: number } {
  return { above: 'in', background: Number.NaN, shapes: Number.NaN };
}
