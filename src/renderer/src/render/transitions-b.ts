import type { TransitionKind } from '../../../shared/model';
import type { Size } from '../../../shared/scaling';
import type { TransitionPartsFrame } from './transition-parts';

/** The registry scaffold hands this module exclusively to the T10–T18 implementation owner. */
export function transitionBFrame(
  _kind: TransitionKind,
  _progress: number,
  _size: Size,
): TransitionPartsFrame | undefined {
  return undefined;
}
