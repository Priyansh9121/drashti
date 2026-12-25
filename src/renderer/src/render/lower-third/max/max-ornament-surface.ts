import type { OrnamentFrame } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import type { OutputEffectFrame } from '../../transition/big-moments/output-effect-session';

/** What a Max ornament's scene is drawn from: this lower third's frame, and the outgoing one's during a takeover. */
export interface MaxOrnamentGPUFrame extends OutputEffectFrame {
  current: OrnamentFrame;
  previous?: OrnamentFrame;
}
