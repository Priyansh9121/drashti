import type { TransitionReworkKind } from '../../../../../shared/slides/transition-reworks';

export type ReworkAttribute = number | string | readonly (readonly number[])[];
export interface ReworkCommand {
  id: string;
  primitive: 'rect' | 'ellipse' | 'path' | 'polygon' | 'polyline';
  attributes: Readonly<Record<string, ReworkAttribute>>;
  opacity: number;
  paint: 'look-accent';
}
export type ReworkMask =
  | { primitive: 'rect'; x: number; y: number; width: number; height: number }
  | { primitive: 'polygon'; points: readonly (readonly number[])[]; fillRule?: 'evenodd' };
export interface ReworkSnapshot {
  p: number;
  pictures: { outgoing: number; incoming: number; transform: 'none'; clip: 'none' };
  outgoingWords: { opacity: number; x: number; y: number };
  incomingWords: { opacity: number; x: number; y: number; mask: ReworkMask | null };
  decoration: readonly ReworkCommand[];
}
export interface TransitionReworkPaint {
  kind: TransitionReworkKind;
  commands: readonly ReworkCommand[];
  wordProgress: number;
}
export interface ReworkReadingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
