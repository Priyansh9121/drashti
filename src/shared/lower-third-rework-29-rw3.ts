import { REWORK_DESIGNS_RW3_29 } from './lower-third-rework-data-29-rw3';
import type { ReworkDesign29 } from './lower-third-rework-types-29-rw3';

/** The authored rw3 reworks (word-cascade-settle, letter-drop, type-both, ticker-in, swap-slide) by id; LtMotion29 samples them (rw3a-kit). */
export function reworkDesignRw3(id: string): ReworkDesign29 | null {
  return REWORK_DESIGNS_RW3_29.find((design) => design.id === id) ?? null;
}
