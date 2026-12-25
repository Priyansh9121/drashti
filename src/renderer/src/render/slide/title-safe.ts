import { TITLE_SAFE } from '../../../../shared/screens/safe-areas';
import type { Size } from '../../../../shared/screens/scaling';

/**
 * How far in from each side a band across the picture keeps its words (canvas pixels): its words' own size, as it
 * always was, but never past the title-safe edge (5% of the width each side, shared/screens/safe-areas.ts), so a long message
 * that runs the width stays inside it on every screen, a 4:3 one too (alpha.27, ui-output12). The standard messages'
 * band (render/Scene.tsx) and a message's own band (render/slide/HallMessages.tsx) alike.
 */
export function bandSidePx(canvas: Size, size: number): number {
  return Math.max(size, Math.round((canvas.width * (1 - TITLE_SAFE)) / 2));
}
