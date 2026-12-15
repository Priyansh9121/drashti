import { REWORK_LT4_ITEMS_29 } from './lower-third-rework-lt4-data-29';
import type { ReworkItem29 } from './lower-third-rework-lt4-types-29';

export { REWORK_LT4_ITEMS_29 } from './lower-third-rework-lt4-data-29';

/** rw4's authored items (swap-cross, plate-shutter, plate-slant, plate-drop) by id; LtMotion29 samples them (rw4-kit). */
const BY_ID = new Map(REWORK_LT4_ITEMS_29.map((item) => [item.id, item]));
export function reworkItem29(id: string): ReworkItem29 | undefined {
  return BY_ID.get(id);
}

/** "to.p2+p3" means to.p2 and to.p3: later members inherit the first member's prefix. */
export function reworkTargets29(target: string): string[] {
  const [first = '', ...rest] = target.split('+');
  const dot = first.lastIndexOf('.');
  const prefix = dot < 0 ? '' : first.split('.').slice(0, -1).join('.') + '.';
  return [first, ...rest.map((id) => (id.includes('.') ? id : prefix + id))];
}
