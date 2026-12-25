import { describe, expect, it } from 'vitest';
import { longestPcmHold, longestPcmWait, type PcmPacketStamp } from './pcm-gaps';

/*
 * mount's R1b for the long-frame control (tests/e2e/video-cue/video-cue-audio-queue.spec.ts;
 * S/proposals/avfade27-test-migration.md): judge the receiver by each packet's own hold, its arrival at the
 * encoder's stand-in less its post by the sound page's worker, matched by ordinal. R1, as committed, judges
 * the wait between deliveries (<= 60 ms), which is a hold plus up to one render (10 ms): a 50-60 ms hold,
 * which pipeline-receive-stall.test.ts proves unheard, can fail it. R1 stays until the first alpha.27 window;
 * this is ready for the lead if that window fails R1 with every hold <= 60.
 */

const FRAME = { from: 200, to: 700 };

/** A packet posted every 10 ms from 0 to 1000, each arriving 2 ms later unless the receiver was `held`. */
function packets(held?: { from: number; to: number }) {
  const posts: PcmPacketStamp[] = [];
  const arrivals: PcmPacketStamp[] = [];
  for (let wall = 0, ordinal = 1; wall <= 1000; wall += 10, ordinal++) {
    posts.push({ ordinal, wall });
    const arrives = wall + 2;
    arrivals.push({ ordinal, wall: held && arrives > held.from && arrives < held.to ? held.to : arrives });
  }
  return { posts, arrivals };
}

/** The longest hold through FRAME with the receiver `held`. */
function hold(held?: { from: number; to: number }): number {
  const { posts, arrivals } = packets(held);
  return longestPcmHold(posts, arrivals, FRAME.from, FRAME.to);
}

describe('each packet’s own hold through the long frame (mount’s R1b)', () => {
  it('a 57 ms hold, whose wait with the render before it is 65 ms, is judged by its hold', () => {
    // The receiver not run from 292 to 357: the packet posted at 300 waits there 57 ms; the wait between the
    // deliveries at 292 and 357 is 65 ms.
    const { arrivals } = packets({ from: 292, to: 357 });
    const asDeliveries = arrivals.map((a) => ({ wall: a.wall, mono: a.wall }));
    expect(longestPcmWait(asDeliveries, FRAME.from, FRAME.to), 'R1 as committed').toBe(65);
    expect(hold({ from: 292, to: 357 }), 'R1b').toBe(57);
  });

  it('a 61 ms hold is still over 60, and an unheld run holds each packet 2 ms', () => {
    expect(hold({ from: 292, to: 361 })).toBe(61);
    expect(hold()).toBe(2);
  });

  it('counts a hold that crosses the frame’s start or end, and none that ends before it', () => {
    expect(hold({ from: 160, to: 205 })).toBe(45);
    expect(hold({ from: 690, to: 740 })).toBe(50);
    expect(hold({ from: 100, to: 150 })).toBe(2);
  });

  it('fails closed: a packet posted by the frame’s end that never came is no hold at all', () => {
    const { posts, arrivals } = packets();
    const lost = arrivals.filter((a) => a.ordinal !== 40);
    expect(longestPcmHold(posts, lost, FRAME.from, FRAME.to)).toBe(Number.POSITIVE_INFINITY);
    // Packets that came before the receiver's watch began are not in its record: not lost.
    const watched = arrivals.filter((a) => a.ordinal > 5);
    expect(longestPcmHold(posts, watched, FRAME.from, FRAME.to)).toBe(2);
  });

  it('fails closed: no frame, no packet in it, or an arrival in it with no known post is an error', () => {
    const { posts, arrivals } = packets();
    expect(() => longestPcmHold(posts, arrivals, 700, 200)).toThrow(/No long frame/u);
    expect(() => longestPcmHold(posts, arrivals, 2000, 2500)).toThrow(/No packet/u);
    expect(() => longestPcmHold(posts.slice(0, 30), arrivals, FRAME.from, FRAME.to)).toThrow(/post/u);
    const early = arrivals.map((a) => (a.ordinal === 40 ? { ...a, wall: a.wall - 5 } : a));
    expect(() => longestPcmHold(posts, early, FRAME.from, FRAME.to)).toThrow(/before its post/u);
  });

  it('fails closed on a repeated ordinal: one post and one arrival for each packet (mount’s review, M1)', () => {
    // Packet 31, posted at 300 and held to 357, waits 57 ms. A second post with its ordinal (a second
    // probe, or a frame posted again) was kept in its place, pairing the arrival with it: 7 ms, and the
    // longest read 47, a false pass. It would also hide a packet lost under the same ordinal.
    const held = packets({ from: 292, to: 357 });
    const reposted = [...held.posts, { ordinal: 31, wall: 350 }];
    expect(() => longestPcmHold(reposted, held.arrivals, FRAME.from, FRAME.to)).toThrow(
      /31 was posted twice/u,
    );
    // Received twice: never a shorter hold, but not one packet's one arrival either.
    const { posts, arrivals } = packets();
    const again = [...arrivals, { ordinal: 40, wall: 420 }];
    expect(() => longestPcmHold(posts, again, FRAME.from, FRAME.to)).toThrow(/40 arrived twice/u);
  });
});
