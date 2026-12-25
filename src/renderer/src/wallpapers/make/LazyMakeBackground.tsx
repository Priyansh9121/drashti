import { chunk31 } from '../../ui/chunk';

/** Make a background (MakeBackground.tsx), a chunk of its own, asked for as it is first opened: no window starts with it. */
export const MakeBackground = chunk31(() => import('./MakeBackground')).part((m) => m.MakeBackground);
