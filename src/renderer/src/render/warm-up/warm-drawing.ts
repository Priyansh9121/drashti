import { createContext } from 'react';

/**
 * Whether this is a warm-up's drawing (render/warm-up/WarmUp.tsx): every transition part-way, unseen, for the GPU, the page's
 * clock paused at one moment. A slide that came on there by a slow zoom draws its zoom where it is at the clock's moment,
 * as its animation would draw it there, and starts no animation (SlideLayerView.tsx's Zoomed): no slide was shown, so no
 * zoom was asked for. Its scenes turn at idle moments (sc-warm E188), so the LIVE picture's started up to four 20 s
 * zooms in the operator window after it had drawn, outside any operator motion's paint (ui29-operator-motion-items),
 * and they ran once the clock went again, until the warm-up was taken away.
 */
export const WarmDrawing = createContext(false);
