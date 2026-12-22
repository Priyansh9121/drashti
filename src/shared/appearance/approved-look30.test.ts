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
  it('keeps every header ring at least 3:1 using only its own accent or words', () => {
    let fallbacks = 0;
    APPROVED_APPEARANCES_30.forEach((appearance, index) => {
      const source = APPROVED_COLOURS_30[index];
      if (!source) throw new Error('Missing source palette.');
      const { t } = source;
      const ring = appearance.decoration['header-ring'];
      expect(ring).toBe(contrastRatio(t.fr, t.hd) >= 3 ? t.fr : t.hdt);
      expect(contrastRatio(ring, t.hd)).toBeGreaterThanOrEqual(3);
      if (ring !== t.fr) fallbacks++;
      expect(appearance.decoration['header-field']).toBe(t.fr);
      expect(appearance.colours['primary-edge']).toBe(t.fr);
    });
    expect(fallbacks).toBe(2);
  });
  it('keeps the rail ring at 3:1 at rest, active and hover without changing authored paints', () => {
    let fallbacks = 0;
    for (const { t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      const ring = vars['--console-rail-ring'];
      expect([t.fr, t.tx]).toContain(ring);
      for (const ground of [t.s1, t.s2, t.s3])
        expect(contrastRatio(ring ?? '', ground)).toBeGreaterThanOrEqual(3);
      expect(vars['--console-fr']).toBe(t.fr);
      if (ring !== t.fr) fallbacks++;
    }
    expect(fallbacks).toBe(9);
    expect(approvedConsoleVars30()['--console-rail-ring']).toBe('initial');
  });
  it('keeps live and on-air words at 4.5:1 in all 51 without changing state fills', () => {
    for (const { t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      for (const [key, ground] of [
        ['live', 'live'],
        ['onair', 'ac'],
      ] as const) {
        const words = vars[`--console-${key}-words`] ?? '';
        expect(['#ffffff', t.act, t.tx, t.hdt, t.bg, t.hd]).toContain(words);
        expect(contrastRatio(words, t[ground])).toBeGreaterThanOrEqual(4.5);
        expect(vars[`--console-${ground}`]).toBe(t[ground]);
      }
    }
    expect(approvedConsoleVars30()['--console-live-words']).toBe('initial');
    expect(approvedConsoleVars30()['--console-onair-words']).toBe('initial');
  });
  it('keeps active divider paint at 3:1 on every adjacent surface in all 51 palettes', () => {
    for (const { t } of APPROVED_COLOURS_30) {
      const vars = approvedConsoleVars30(t);
      const paint = vars['--console-divider-active'] ?? '';
      expect([t.ac, t.fr, t.tx]).toContain(paint);
      for (const ground of [t.bg, t.s1, t.s2, t.s3])
        expect(contrastRatio(paint, ground)).toBeGreaterThanOrEqual(3);
      expect(vars['--console-ln']).toBe(t.ln);
    }
    expect(approvedConsoleVars30()['--console-divider-active']).toBe('initial');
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
