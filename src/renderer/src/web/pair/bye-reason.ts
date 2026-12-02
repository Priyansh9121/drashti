import { BYE_TEXT, type ByeReason } from '../../../../shared/network';

/** Why the device was sent to pairing, from the address's ?why= (null when it names no reason). */
export function byeReason(why: string | null): ByeReason | null {
  return why && why in BYE_TEXT ? (why as ByeReason) : null;
}
