import { describe, expect, it } from 'vitest';
import { APPROVED_COLOURS_30, nearestApprovedColour30 } from './approved-look30';

describe('owner approved alpha.30 colours', () => {
  it('keeps exactly the 51 final round-one identities', () => {
    expect(APPROVED_COLOURS_30).toHaveLength(51);
    expect(new Set(APPROVED_COLOURS_30.map((colour) => colour.id)).size).toBe(51);
    expect(APPROVED_COLOURS_30[0].name).toBe('Royal navy and gold');
  });
  it('keeps exact saved colours and maps retired colours by background distance', () => {
    const navy = APPROVED_COLOURS_30[0];
    expect(nearestApprovedColour30(navy.id, '#ffffff').id).toBe(navy.id);
    expect(nearestApprovedColour30('retired', navy.t.bg).id).toBe(navy.id);
    expect(nearestApprovedColour30('retired', 'invalid').id).toBe(navy.id);
  });
});
