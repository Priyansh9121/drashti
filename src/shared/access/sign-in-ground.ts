import { z } from 'zod';

/** What stands behind the card where people sign in (alpha.32), chosen in File › Sign-In Page: the Earth, or the mandir's doors. */
export const SIGN_IN_GROUNDS = ['earth', 'doors'] as const;
export type SignInGround = (typeof SIGN_IN_GROUNDS)[number];
export const signInGroundSchema = z.object({ ground: z.enum(SIGN_IN_GROUNDS) });
