import { useUndo } from '../../library/undo/undo';
import { confirms31, pulsePressed31 } from '../../motion/showpieces/pulse';
import { endedWell31 } from '../../motion/answers/work-light';
import { useNotice } from '../actions';

/**
 * The window's own words for work that is done, heard once for all of it: what was added, made or brought back
 * (library/undo/undo.ts), and what was saved or copied (a notice). The button pressed for it answers with its ring
 * (motion/showpieces/pulse.ts). What was moved or taken away answers where it was: a row glides, or goes as dust.
 */
export function confirmWork31(): () => void {
  const stops = [
    useUndo.subscribe((now, was) => {
      if (now.said !== was.said && confirms31(now.said.text))
        pulsePressed31({ kept: now.said.text.startsWith('Undone') });
    }),
    useNotice.subscribe((now, was) => {
      if (now.text !== null && now.text !== was.text && endedWell31(now.text)) pulsePressed31();
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
