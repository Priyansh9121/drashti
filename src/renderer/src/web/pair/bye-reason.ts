import { BYE_TEXT, type ByeReason } from '../../../../shared/phones/network';

/** Why the device was sent to pairing, from the address's ?why=: only a reason of its own (security NET-9), else null. */
export function byeReason(why: string | null): ByeReason | null {
  return why && Object.hasOwn(BYE_TEXT, why) ? (why as ByeReason) : null;
}
