import { describe, expect, it } from 'vitest';
import type { LtBox29, LtRect29 } from '../kit/contract';
import { sampleLtContext29 } from '../kit/conformance';
import { outgoing } from '../kit/lifecycle-lnd';
import { nameFirst29 } from '../letters/name-first';

/*
 * sc-ltv2, the alpha.29 open-items sweep (A29-OPEN-ITEMS-SWEEP.md, section 1): the items' own gaps.
 */

const rect = (x: number, y: number, width: number, height: number): LtRect29 => ({ x, y, width, height });
const moved = (r: LtRect29, x: number, y: number): LtRect29 => rect(r.x + x, r.y + y, r.width, r.height);

describe('name-first takes the outgoing band once, where the view puts it (A107)', () => {
  // name-first.test.ts's outgoing band: 760x120, its name line at 40,16 in its own pixels, no place of its own (it
  // stands on the incoming band's bottom-left: 88 px down in the 208 px sample band).
  const own: LtBox29 = {
    width: 760,
    height: 120,
    px: 1,
    lines: [{ rect: rect(40, 16, 300, 60), words: [], graphemes: [] }],
  };
  /** The same band as the view hands it over (ltBoxIn29): its place given, its rects already moved there. */
  const placed = (x: number, y: number): LtBox29 => ({
    ...own,
    x,
    y,
    lines: own.lines.map((line) => ({ ...line, rect: moved(line.rect, x, y) })),
  });

  it('the band and its name line are where the view measured them, not moved a second time', () => {
    const from = outgoing(sampleLtContext29({ from: placed(0, 88) }));
    expect(from.band).toEqual(rect(0, 88, 760, 120));
    expect(from.name).toEqual(rect(40, 104, 300, 60));
    // A band laid out elsewhere (a centred look, a lift glide): there, both ways.
    const aside = outgoing(sampleLtContext29({ from: placed(120, 40) }));
    expect(aside.band).toEqual(rect(120, 40, 760, 120));
    expect(aside.name).toEqual(rect(160, 56, 300, 60));
  });

  it('its takeover draws the placed band exactly as the same band standing on the shared bottom-left', () => {
    for (const ms of [0, 90, 180, 270, 400, 600]) {
      const legacy = nameFirst29.frame('takeover', ms, sampleLtContext29({ from: own }));
      const view = nameFirst29.frame('takeover', ms, sampleLtContext29({ from: placed(0, 88) }));
      expect(JSON.stringify(view), `${String(ms)} ms`).toBe(JSON.stringify(legacy));
    }
  });
});
