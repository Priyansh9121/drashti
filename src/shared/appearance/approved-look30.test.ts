import { contrastRatio } from '../contrast';
import { describe, expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from './approved-appearance30';
import { APPROVED_COLOURS_30, approvedConsoleVars30, nearestApprovedColour30 } from './approved-look30';

describe('owner approved alpha.30 colours', () => {
  it('keeps exactly the 51 final round-one identities', () => {
    expect(APPROVED_COLOURS_30).toHaveLength(51);
    expect(new Set(APPROVED_COLOURS_30.map((colour) => colour.id)).size).toBe(51);
    expect(APPROVED_COLOURS_30[0]?.name).toBe('Royal navy and gold');
  });
  it('maps every supplied surface and button paint into app tokens', () => {
    APPROVED_APPEARANCES_30.forEach((appearance, index) => {
      const source = APPROVED_COLOURS_30[index];
      if (!source) throw new Error('Missing source palette.');
      expect(appearance.colours.ink).toBe(source.t.bg);
      expect(appearance.colours.primary).toBe(source.t.acb);
      expect(appearance.colours['on-primary']).toBe(source.t.act);
      expect(appearance.zones.left.panel).toBe(source.t.s1);
      for (const surface of [source.t.bg, source.t.s1, source.t.s2, source.t.s3]) {
        expect(contrastRatio(appearance.colours.fg, surface)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(appearance.colours.muted, surface)).toBeGreaterThanOrEqual(7);
      }
    });
  });
  it('meets the final words and button contrast budgets', () => {
    for (const { t } of APPROVED_COLOURS_30) {
      expect(contrastRatio(t.tx, t.bg)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.act, t.acb)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.act, t.ach)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.act, t.acp)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('keeps exact saved colours and maps retired colours by background distance', () => {
    const navy = APPROVED_COLOURS_30[0];
    if (!navy) throw new Error('Missing navy palette.');
    expect(nearestApprovedColour30(navy.id, '#ffffff').id).toBe(navy.id);
    expect(nearestApprovedColour30('retired', navy.t.bg).id).toBe(navy.id);
    expect(nearestApprovedColour30('retired', 'invalid').id).toBe(navy.id);
  });
});

it('transports exact authored Console paints and resets them for a custom appearance', () => {
  const first = APPROVED_COLOURS_30[0];
  if (!first) throw new Error('Missing approved palette');
  expect(approvedConsoleVars30(first.t)['--console-s1']).toBe(first.t.s1);
  expect(approvedConsoleVars30(first.t)['--console-acbi']).toBe(first.t.acbi);
  expect(approvedConsoleVars30()['--console-s1']).toBe('initial');
  expect(approvedConsoleVars30()['--console-acbi']).toBe('initial');
});
