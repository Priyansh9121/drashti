import { describe, expect, it } from 'vitest';
import { ltPreviousVolumes29 } from '../../../../../shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29 } from '../../../../../shared/lower-thirds/motion/kit';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import type { LtMotion29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { createLtTakeoverShare29, ltTakeoverContext29 } from './lt-motion-overlay-29';
import { ltSayTakeoverOutgoing29, ltTakeoverPrevious29 } from './lt-motion-volume';

/*
 * sc-ltv2 (sweep A127): the lift glide is in ctx.from for the GPU's previous volumes too. The volume layer asks for
 * them with no clock of its own, at the takeover's first frame, just after the view has drawn that frame; they took
 * ctx.from with no glide, so a Max takeover during a glide started its outgoing volumes where the band is laid out.
 */

const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(id);
  return motion;
};
const COLOURS = { accent: '#d4a017', text: '#ffffff', ground: '#102030' };

describe("the GPU's previous volumes start where the outgoing band is drawn (A127)", () => {
  it("asked with no clock, the share gives ctx.from at the view's latest frame, its glide included", () => {
    const ctx = sampleLtContext29();
    const share = createLtTakeoverShare29(motionOf('beam-gl'));
    share.setCtx(ctx);
    share.setFrom(ctx.box, { x: 300, y: 820 });
    share.setTo({ x: 100, y: 820 });
    share.setGlide('from', { distance: 40, start: 1000 });
    // Before any frame: no glide, as before.
    expect(ltTakeoverContext29(share)?.from).toMatchObject({ x: 200, y: 0 });
    // The view's frame at the glide's start, then a reader with no clock: the same place.
    const first = ltTakeoverContext29(share, 1000);
    expect(first?.from).toMatchObject({ x: 200, y: 40 });
    expect(ltTakeoverContext29(share)).toEqual(first);
    if (!first?.from) throw new Error('the outgoing band');
    ltSayTakeoverOutgoing29(share, motionOf('gold-thread'), COLOURS);
    const previous = ltTakeoverPrevious29(share);
    expect(previous).toEqual(ltPreviousVolumes29(motionOf('gold-thread'), first.from, first.box));
    // Not where the band is laid out (the negative control: the glide moves them).
    const laidOut = ltTakeoverContext29(share, 1000 + 10_000)?.from;
    if (!laidOut) throw new Error('the outgoing band, landed');
    expect(laidOut.y).toBe(0);
    expect(previous).not.toEqual(ltPreviousVolumes29(motionOf('gold-thread'), laidOut, first.box));
  });
});
