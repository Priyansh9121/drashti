import type { TransitionReworkKind, TransitionReworkScene } from '../../../shared/transition-reworks-29';
import type { OutputEffectFrame } from './output-effect-session';

export type ReworkAttribute = number | string | readonly (readonly number[])[];
export interface ReworkCommand {
  id: string;
  primitive: 'rect' | 'ellipse' | 'path' | 'polygon' | 'polyline' | 'extruded-quad' | 'extruded-frame';
  attributes: Readonly<Record<string, ReworkAttribute>>;
  opacity: number;
  paint: 'look-accent';
}
export type ReworkMask =
  | { primitive: 'rect'; x: number; y: number; width: number; height: number }
  | { primitive: 'polygon'; points: readonly (readonly number[])[]; fillRule?: 'evenodd' }
  | { primitive: 'path'; d: string }
  | {
      primitive: 'difference-ellipses';
      outer: { cx: number; cy: number; rx: number; ry: number };
      inner: { cx: number; cy: number; rx: number; ry: number };
      fillRule: 'evenodd';
    };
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
  scene?: TransitionReworkScene;
}
export interface ReworkGPUFrame extends OutputEffectFrame {
  commands: readonly ReworkCommand[];
}
export interface ReworkReadingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
