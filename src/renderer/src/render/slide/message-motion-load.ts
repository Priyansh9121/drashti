import { laterPiece } from '../later-piece';

/**
 * How the hall's messages come and go (shared/messages-and-timers/message-motion.ts, with every animation a lower third has), a piece of
 * its own (later-piece.ts: the hall, the stream, the stage, a node and a phone started with 150 KB of it). A message
 * shown before it is there stands at once, without its movement (HallMessages.tsx). Unit tests have it at once
 * (vitest.config.ts, lower-third-drawing-now.ts).
 */
export const { load: loadMessageMotion, use: useMessageMotion } = laterPiece(
  () => import('../../../../shared/messages-and-timers/message-motion'),
);
