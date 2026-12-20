import { describe, expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from './approved-appearance30';
import { APPROVED_COLOURS_30, nearestApprovedColour30 } from './approved-look30';

describe('owner approved alpha.30 colours', () => {
  it('keeps exactly the 51 final round-one identities', () => {
    expect(APPROVED_COLOURS_30).toHaveLength(51);
    expect(new Set(APPROVED_COLOURS_30.map((colour) => colour.id)).size).toBe(51);
    expect(APPROVED_COLOURS_30[0].name).toBe('Royal navy and gold');
  });
  it('maps every supplied surface and button paint into app tokens', () => {
    APPROVED_APPEARANCES_30.forEach((appearance, index) => {
      const source = APPROVED_COLOURS_30[index]!;
      expect(appearance.colours.ink).toBe(source.t.bg);
      expect(appearance.colours.primary).toBe(source.t.acb);
      expect(appearance.colours['on-primary']).toBe(source.t.act);
      expect(appearance.zones.left.panel).toBe(source.t.s1);
    });
  });
  it('keeps exact saved colours and maps retired colours by background distance', () => {
    const navy = APPROVED_COLOURS_30[0];
    expect(nearestApprovedColour30(navy.id, '#ffffff').id).toBe(navy.id);
    expect(nearestApprovedColour30('retired', navy.t.bg).id).toBe(navy.id);
    expect(nearestApprovedColour30('retired', 'invalid').id).toBe(navy.id);
  });
});
