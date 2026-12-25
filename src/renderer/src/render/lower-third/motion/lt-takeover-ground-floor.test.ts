import { describe, expect, it } from 'vitest';
import {
  layersReadOverAnything29,
  lookFill29,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { ltLookInks29 } from './lt-motion-overlay-29';

/*
 * A takeover's outgoing look (BAND round 4, D159: the same rule as the ground): an alpha.29 motion's nodes in the
 * outgoing ground (fromGround) draw it as its band was drawn a moment before, never under the floor its words read at
 * over any picture (lookFill29), not at the slider's bare value (at its minimum, nothing at all).
 */

describe('the outgoing look’s ground in a takeover (D159)', () => {
  it('is drawn as its band was before: as solid as the slider says, never under the floor its words read at', () => {
    for (const bandOpacity of [0, 0.35, 0.85, 1]) {
      const outgoing = { ...DEFAULT_LOWER_THIRD_LOOK, band: '#7a1f3d', text: '#fde68a', bandOpacity };
      const { ground } = ltLookInks29(outgoing);
      expect(ground).toBe(lookFill29(outgoing.band, bandOpacity, outgoing.text));
      expect(
        layersReadOverAnything29(outgoing.text, [
          { colour: ground.slice(0, 7), alpha: parseInt(ground.slice(7, 9), 16) / 255 },
        ]),
        String(bandOpacity),
      ).toBe(true);
    }
  });
});
