import { join } from 'node:path';
import { signInGroundSchema, type SignInGround } from '../../shared/access/sign-in-ground';
import { readState, writePrivateState } from '../files/state-file';

/*
 * What stands behind the card where people sign in (alpha.32), chosen in File › Sign-In Page. Kept in the data folder, not
 * with the library's settings: that page is there before the library is opened. No file, or one it cannot read: the Earth.
 */
export const SIGN_IN_FILE = 'drashti-sign-in.json';

export function readSignInGround(userData: string): SignInGround {
  const kept = readState(
    join(userData, SIGN_IN_FILE),
    (raw) => signInGroundSchema.safeParse(raw).data ?? null,
  );
  return kept.status === 'ok' ? kept.value.ground : 'earth';
}

export function keepSignInGround(userData: string, ground: SignInGround): void {
  writePrivateState(join(userData, SIGN_IN_FILE), JSON.stringify({ ground }));
}
