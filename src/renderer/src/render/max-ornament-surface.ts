import type { OrnamentFrame } from '../../../shared/max-ornament';
import type { OutputEffectFrame } from './output-effect-session';

/** What a Max ornament's scene is drawn from: this lower third's frame, and the outgoing one's during a takeover. */
export interface MaxOrnamentGPUFrame extends OutputEffectFrame {
  current: OrnamentFrame;
  previous?: OrnamentFrame;
}
