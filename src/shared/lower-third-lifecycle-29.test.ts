import { underlineSweepSnapshot } from './lower-third-lifecycle-underline-sweep-29';
import { cornerFillSnapshot } from './lower-third-lifecycle-corner-fill-29';
import { splitCrossSnapshot } from './lower-third-lifecycle-split-cross-29';
import { tabFlipSnapshot } from './lower-third-lifecycle-tab-flip-29';
import { ribbonUnfoldSnapshot } from './lower-third-lifecycle-ribbon-unfold-29';
import { ribbonLeftSnapshot } from './lower-third-lifecycle-ribbon-left-29';
import { describe, expect, it } from 'vitest';
import { WORD_CROSSFADE_29, sampleKeys, wordCrossfade } from './lower-third-lifecycle-core-29';
import { hairlineCentreSnapshot } from './lower-third-lifecycle-hairline-centre-29';
import { cornerBracketsSnapshot } from './lower-third-lifecycle-corner-brackets-29';
import { sidebarRiseSnapshot } from './lower-third-lifecycle-sidebar-rise-29';
import { splitMeetSnapshot } from './lower-third-lifecycle-split-meet-29';
import { tabPopSlideSnapshot } from './lower-third-lifecycle-tab-pop-slide-29';
import { doubleHairlineSnapshot } from './lower-third-lifecycle-double-hairline-29';

// Expected numbers are the authored keyframes of LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a...).
describe('lifecycle core', () => {
  it('samples keyframes linearly and clamps', () => {
    const keys = [
      [0, 1],
      [189, 0.28],
      [420, 0],
    ] as const;
    expect(sampleKeys(keys, -5)).toBe(1);
    expect(sampleKeys(keys, 189)).toBeCloseTo(0.28, 10);
    expect(sampleKeys(keys, 94.5)).toBeCloseTo(0.64, 10);
    expect(sampleKeys(keys, 999)).toBe(0);
  });
  it('word crossfade is the authored opacity-only pair', () => {
    expect(WORD_CROSSFADE_29.takeoverMs).toBe(250);
    expect(wordCrossfade(0)).toEqual({ from: 1, to: 0 });
    expect(wordCrossfade(300)).toEqual({ from: 1, to: 0 });
    expect(wordCrossfade(450).from).toBeCloseTo(0.5, 10);
    expect(wordCrossfade(560).to).toBe(1);
    expect(wordCrossfade(600)).toEqual({ from: 0, to: 1 });
  });
});

describe('hairline-centre', () => {
  it('out scaleY closes the panel onto the retained hairline', () => {
    const at = (t: number) => hairlineCentreSnapshot('out', t);
    expect(at(0).op).toBe('scaleY');
    expect(at(0).parts.panel?.sy).toBe(1);
    expect(at(189).parts.panel?.sy).toBeCloseTo(0.28, 10);
    expect(at(420).parts.panel?.sy).toBe(0);
    expect(at(0).parts.panel?.org).toBe('50% 50%');
    for (const t of [0, 189, 420]) expect(at(t).parts.accent).toMatchObject({ sx: 1, op: 1, kind: 'line' });
    expect(at(210).words.from).toBeCloseTo(0.5, 10);
  });
  it('takeover splitHeightMorph grows both halves from the hairline', () => {
    const at = (t: number) => hairlineCentreSnapshot('takeover', t);
    expect(at(0).metrics).toMatchObject({ upperHeight: 0, lowerHeight: 0 });
    expect(at(270).metrics).toMatchObject({ upperHeight: 0.8, lowerHeight: 0.8 });
    expect(at(600).parts.toPanel?.sy).toBe(1);
    expect(at(270).parts.accent?.op).toBe(1);
    expect(at(450).words.from).toBeCloseTo(0.5, 10);
  });
  it('loop bilateralDash leaves the centre, reaches both ends and returns', () => {
    const at = (t: number) => hairlineCentreSnapshot('loop', t);
    expect(at(0).metrics['offset']).toBe(0);
    expect(at(6000).metrics['offset']).toBe(0.5);
    expect(at(12000).metrics['offset']).toBe(0);
    expect(at(18000).metrics['offset']).toBe(0.5);
    const mid = at(3000).dashes;
    expect(mid).toHaveLength(2);
    const centre = mid.map((d) => (d.from + d.to) / 2);
    expect(centre[0]).toBeCloseTo(0.25, 10);
    expect(centre[1]).toBeCloseTo(0.75, 10);
    expect(mid[0]?.opacity).toBeLessThanOrEqual(0.1);
  });
});

describe('double-hairline', () => {
  it('out zipToCorners zips the rails to opposite corners, then fades the caps', () => {
    const at = (t: number) => doubleHairlineSnapshot('out', t);
    expect(at(0).op).toBe('zipToCorners');
    expect(at(0).parts.accent?.sx).toBe(1);
    expect(at(189).value).toBeCloseTo(0.7, 10);
    expect(at(189).parts.accent?.sx).toBeCloseTo(0, 10);
    expect(at(189).metrics['capOpacity']).toBeCloseTo(1, 10);
    expect(at(189).parts.accent?.org).toBe('0% 50%');
    expect(at(189).parts.flare?.org).toBe('100% 50%');
    expect(at(94.5).parts.flare?.sx).toBeCloseTo(0.5, 10);
    expect(at(420).metrics['capOpacity']).toBe(0);
    expect(at(304.5).metrics['capOpacity']).toBeCloseTo(0.5, 10);
  });
  it('takeover railBoundsMorph moves both rails to the incoming bounds', () => {
    const bounds = { from: { upper: -46, lower: 46 }, to: { upper: -80, lower: 20 } };
    const at = (t: number) => doubleHairlineSnapshot('takeover', t, bounds);
    expect(at(0).parts.accent?.y).toBe(-46);
    expect(at(270).value).toBeCloseTo(0.72, 10);
    expect(at(270).parts.accent?.y).toBeCloseTo(-46 + -34 * 0.72, 10);
    expect(at(270).parts.flare?.y).toBeCloseTo(46 - 26 * 0.72, 10);
    expect(at(600).parts.accent?.y).toBe(-80);
    expect(at(600).parts.flare?.y).toBe(20);
    expect(at(600).parts.accent?.op).toBe(1);
  });
  it('loop counterphaseHighlights run the rails in opposite directions', () => {
    const at = (t: number) => doubleHairlineSnapshot('loop', t);
    expect(at(0).metrics['upperAt']).toBeCloseTo(0.03, 10);
    expect(at(0).metrics['lowerAt']).toBeCloseTo(0.97, 10);
    expect(at(6000).metrics['upperAt']).toBeCloseTo(0.97, 10);
    expect(at(6000).metrics['lowerAt']).toBeCloseTo(0.03, 10);
    expect(at(3000).metrics['upperAt']).toBeCloseTo(0.5, 10);
    expect(at(3000).metrics['lowerAt']).toBeCloseTo(0.5, 10);
    expect(at(12000).metrics['upperAt']).toBeCloseTo(0.03, 10);
  });
});

describe('tab-pop-slide', () => {
  it('out contractIntoTab contracts the plate into the tab, squeezes once, then dissolves it', () => {
    const at = (t: number) => tabPopSlideSnapshot('out', t);
    expect(at(0).op).toBe('contractIntoTab');
    expect(at(0).parts.panel?.sx).toBe(1);
    expect(at(0).parts.accent).toMatchObject({ sx: 1, op: 1, kind: 'tab' });
    expect(at(189).value).toBeCloseTo(0.72, 10);
    expect(at(189).parts.panel?.sx).toBeCloseTo(0, 10);
    expect(at(189).parts.panel?.org).toBe('0% 50%');
    expect(at(189).parts.accent?.op).toBeCloseTo(1, 10);
    expect(at(94.5).metrics['squeeze']).toBeGreaterThan(0);
    expect(at(94.5).parts.accent?.sx).toBeLessThan(1);
    expect(at(189).metrics['squeeze']).toBeCloseTo(0, 10);
    expect(at(304.5).parts.accent?.op).toBeCloseTo(0.5, 10);
    expect(at(420).parts.accent?.op).toBe(0);
  });
  it('takeover tabConnectionMorph keeps the tab, shifts the seam and opens the new ground', () => {
    const seams = { from: 0.2, to: 0.8 };
    const at = (t: number) => tabPopSlideSnapshot('takeover', t, seams);
    expect(at(0).metrics['seam']).toBe(0.2);
    expect(at(270).metrics['seam']).toBeCloseTo(0.2 + 0.6 * 0.75, 10);
    expect(at(600).metrics['seam']).toBeCloseTo(0.8, 10);
    expect(at(0).parts.toPanel?.cl).toBe('inset(0 100.000% 0 0)');
    expect(at(270).parts.toPanel?.cl).toBe('inset(0 25.000% 0 0)');
    expect(at(600).parts.toPanel?.cl).toBe('inset(0 0.000% 0 0)');
    expect(at(270).parts.accent).toMatchObject({ op: 1, kind: 'tab' });
    expect(at(270).parts.accent?.x).toBeUndefined();
    // the new ground is already 75% open when the words begin to change at 300 ms
    expect(at(300).words.from).toBe(1);
  });
  it('loop tabPerimeterRelay lights the four edges in a closed cycle', () => {
    const at = (t: number) => tabPopSlideSnapshot('loop', t);
    expect(at(0).dashes[0]?.part).toBe('accent.top');
    expect(at(1500).dashes[0]?.part).toBe('accent.right');
    expect(at(3000).dashes[0]?.part).toBe('accent.bottom');
    expect(at(4500).dashes[0]?.part).toBe('accent.left');
    expect(at(6000).dashes[0]?.part).toBe('accent.left');
    expect(at(12000).dashes[0]?.part).toBe('accent.top');
    expect(at(750).dashes[0]?.opacity).toBeLessThanOrEqual(0.1);
  });
});

describe('split-meet', () => {
  const g = { groundHeight: 60, from: { nameW: 400, roleW: 200 }, to: { nameW: 300, roleW: 500 } };
  it('out thinToParallelRules thins the grounds into an upper and a lower rule', () => {
    const at = (t: number) => splitMeetSnapshot('out', t, g);
    expect(at(0).op).toBe('thinToParallelRules');
    expect(at(0).parts.nameGround?.sy).toBe(1);
    expect(at(189).value).toBeCloseTo(0.7, 10);
    expect(at(189).parts.nameGround?.sy).toBeCloseTo(3 / 60, 10);
    expect(at(189).metrics['groundThickness']).toBeCloseTo(3, 10);
    expect(at(189).parts.nameGround?.org).toBe('50% 0%');
    expect(at(189).parts.roleGround?.org).toBe('50% 100%');
    expect(at(94.5).parts.roleGround?.sy).toBeCloseTo((1 + 3 / 60) / 2, 10);
    expect(at(189).parts.roleGround?.op).toBeCloseTo(1, 10);
    expect(at(420).parts.roleGround?.op).toBe(0);
  });
  it('takeover pairedGroundMorph resizes both grounds around a shared junction', () => {
    const at = (t: number) => splitMeetSnapshot('takeover', t, g);
    expect(at(0).metrics).toMatchObject({ nameW: 400, roleW: 200, junctionX: 400 });
    expect(at(270).metrics['nameW']).toBeCloseTo(400 - 100 * 0.8, 10);
    expect(at(270).metrics['roleW']).toBeCloseTo(200 + 300 * 0.8, 10);
    expect(at(600).metrics).toMatchObject({ nameW: 300, roleW: 500, junctionX: 300, total: 800 });
    expect(at(600).parts.nameGround?.sx).toBe(1);
    expect(at(600).parts.roleGround?.x).toBe(0);
    expect(at(270).parts.roleGround?.x).toBeCloseTo(320 - 300, 10);
  });
  it('loop pairedEdgeDashes sends one dash along each outer edge in opposite directions', () => {
    const at = (t: number) => splitMeetSnapshot('loop', t, g);
    expect(at(0).metrics['nameAt']).toBeCloseTo(0.04, 10);
    expect(at(0).metrics['roleAt']).toBeCloseTo(0.96, 10);
    expect(at(6000).metrics['nameAt']).toBeCloseTo(0.96, 10);
    expect(at(6000).metrics['roleAt']).toBeCloseTo(0.04, 10);
    expect(at(3000).dashes.map((d) => d.part)).toEqual(['nameGround.outerEdge', 'roleGround.outerEdge']);
    expect(at(12000).metrics['nameAt']).toBeCloseTo(0.04, 10);
  });
});

describe('sidebar-rise', () => {
  const h = { from: 80, to: 120 };
  it('out drainIntoRule drains the ground into the rule; the foot clears last', () => {
    const at = (t: number) => sidebarRiseSnapshot('out', t, h);
    expect(at(0).op).toBe('drainIntoRule');
    expect(at(0).parts.panel?.sx).toBe(1);
    expect(at(0).parts.accent).toMatchObject({ sy: 1, org: '50% 100%', kind: 'bar' });
    expect(at(189).parts.panel?.sx).toBeCloseTo(0, 10);
    expect(at(189).parts.panel?.org).toBe('0% 50%');
    expect(at(189).parts.accent?.sy).toBeCloseTo(0.28, 10);
    expect(at(420).parts.accent?.sy).toBe(0);
    expect(at(94.5).parts.panel?.sx).toBeCloseTo(0.5, 10);
  });
  it('takeover ruleHeightAndGroundMorph extends the rule and grows the plate from it', () => {
    const at = (t: number) => sidebarRiseSnapshot('takeover', t, h);
    expect(at(0).metrics['ruleHeight']).toBe(80);
    expect(at(270).metrics['ruleHeight']).toBeCloseTo(80 + 40 * 0.8, 10);
    expect(at(600).metrics['ruleHeight']).toBe(120);
    expect(at(0).parts.accent?.sy).toBeCloseTo(80 / 120, 10);
    expect(at(600).parts.accent?.sy).toBe(1);
    expect(at(0).parts.toPanel?.cl).toBe('inset(0 100.000% 0 0)');
    expect(at(270).parts.toPanel?.cl).toBe('inset(0 20.000% 0 0)');
    expect(at(600).parts.toPanel?.cl).toBe('inset(0 0.000% 0 0)');
  });
  it('loop ruleFootTrace runs down the rule, round the foot and back', () => {
    const at = (t: number) => sidebarRiseSnapshot('loop', t, h);
    expect(at(0).metrics['at']).toBeCloseTo(0.06, 10);
    expect(at(0).metrics['onFoot']).toBe(0);
    expect(at(6000).metrics['at']).toBeCloseTo(0.94, 10);
    expect(at(6000).metrics['onFoot']).toBe(1);
    expect(at(6000).metrics['footStart']).toBeCloseTo(120 / 132, 10);
    expect(at(12000).metrics['at']).toBeCloseTo(0.06, 10);
    expect(at(3000).dashes[0]?.opacity).toBeLessThanOrEqual(0.1);
  });
});

describe('corner-brackets', () => {
  it('out bracketStrokeErase erases strokes in place; the end points go last', () => {
    const at = (t: number) => cornerBracketsSnapshot('out', t);
    expect(at(0).op).toBe('bracketStrokeErase');
    expect(at(0).metrics['strokeRemaining']).toBe(1);
    expect(at(189).value).toBeCloseTo(0.8, 10);
    expect(at(189).metrics['strokeRemaining']).toBeCloseTo(0, 10);
    expect(at(189).metrics['endPointOpacity']).toBeCloseTo(1, 10);
    expect(at(94.5).metrics['strokeRemaining']).toBeCloseTo(0.5, 10);
    expect(at(304.5).metrics['endPointOpacity']).toBeCloseTo(0.5, 10);
    expect(at(420).metrics['endPointOpacity']).toBe(0);
    // nothing slides: no translation on either bracket at any time
    for (const t of [0, 189, 420]) {
      expect(at(t).parts.accent?.x).toBeUndefined();
      expect(at(t).parts.flare?.y).toBeUndefined();
    }
  });
  it('takeover bracketContourMorph keeps the corners and interpolates the arm lengths', () => {
    const arms = { from: { x: 58, y: 58 }, to: { x: 138, y: 98 } };
    const at = (t: number) => cornerBracketsSnapshot('takeover', t, arms);
    expect(at(0).metrics).toMatchObject({ armX: 58, armY: 58 });
    expect(at(270).metrics['armX']).toBeCloseTo(58 + 80 * 0.76, 10);
    expect(at(270).metrics['armY']).toBeCloseTo(58 + 40 * 0.76, 10);
    expect(at(600).metrics).toMatchObject({ armX: 138, armY: 98 });
    expect(at(270).parts.accent?.org).toBe('0% 0%');
    expect(at(270).parts.flare?.org).toBe('100% 100%');
    expect(at(270).parts.accent?.x).toBeUndefined();
  });
  it('loop openBracketTrace follows the open contour round the corner', () => {
    const at = (t: number) => cornerBracketsSnapshot('loop', t);
    expect(at(0).metrics['at']).toBeCloseTo(0.07, 10);
    expect(at(3000).metrics['at']).toBeCloseTo(0.5, 10);
    expect(at(3000).metrics['aroundCorner']).toBe(1);
    expect(at(6000).metrics['at']).toBeCloseTo(0.93, 10);
    expect(at(12000).metrics['at']).toBeCloseTo(0.07, 10);
    expect(at(3000).dashes.map((d) => d.part)).toEqual(['accent.contour', 'flare.contour']);
  });
});

describe('ribbon-left', () => {
  const g = { panelWidth: 600 };
  it('out tailCurlToStrip curls the tail into a short strip that disappears last', () => {
    const at = (t: number) => ribbonLeftSnapshot('out', t, g);
    expect(at(0).op).toBe('tailCurlToStrip');
    expect(at(0).parts.panel?.sx).toBe(1);
    expect(at(189).value).toBeCloseTo(0.65, 10);
    expect(at(189).parts.panel?.sx).toBeCloseTo(12 / 600, 10);
    expect(at(189).parts.panel?.org).toBe('0% 50%');
    expect(at(189).metrics['stripOpacity']).toBeCloseTo(1, 10);
    expect(at(304.5).metrics['stripOpacity']).toBeCloseTo(0.5, 10);
    expect(at(420).parts.panel?.op).toBe(0);
  });
  it('takeover surfaceExchange travels one seam across the plate', () => {
    const at = (t: number) => ribbonLeftSnapshot('takeover', t, g);
    expect(at(0).metrics['seam']).toBe(0);
    expect(at(270).metrics['seam']).toBeCloseTo(0.7, 10);
    expect(at(270).parts.toPanel?.cl).toBe('inset(0 30.000% 0 0)');
    expect(at(270).parts.panel?.cl).toBe('inset(0 0 0 70.000%)');
    expect(at(600).parts.toPanel?.cl).toBe('inset(0 0.000% 0 0)');
    expect(at(600).parts.panel?.cl).toBe('inset(0 0 0 100.000%)');
  });
  it('loop ribbonEdgeHighlight advances along the edge and returns', () => {
    const at = (t: number) => ribbonLeftSnapshot('loop', t, g);
    expect(at(0).metrics['at']).toBeCloseTo(0.05, 10);
    expect(at(3000).metrics['at']).toBeCloseTo(0.5, 10);
    expect(at(6000).metrics['at']).toBeCloseTo(0.95, 10);
    expect(at(12000).metrics['at']).toBeCloseTo(0.05, 10);
    expect(at(3000).dashes[0]?.opacity).toBeLessThanOrEqual(0.1);
  });
});

describe('ribbon-unfold', () => {
  it('out foldToLeadingEdge folds to the leading edge, a low-opacity line that fades', () => {
    const at = (t: number) => ribbonUnfoldSnapshot('out', t);
    expect(at(0).op).toBe('foldToLeadingEdge');
    expect(at(0).parts.panel).toMatchObject({ sx: 1, op: 1 });
    expect(at(189).value).toBeCloseTo(0.76, 10);
    expect(at(189).parts.panel?.sx).toBeCloseTo(0.06, 10);
    expect(at(189).parts.panel?.org).toBe('0% 50%');
    expect(at(189).parts.panel?.op).toBeCloseTo(0.3, 10);
    expect(at(304.5).parts.panel?.op).toBeCloseTo(0.15, 10);
    expect(at(420).parts.panel?.op).toBe(0);
  });
  it('takeover edgeUnfold keeps the edge and unfolds the new plane', () => {
    const at = (t: number) => ribbonUnfoldSnapshot('takeover', t);
    expect(at(0).parts.toPanel?.sx).toBeCloseTo(0.06, 10);
    expect(at(270).parts.toPanel?.sx).toBeCloseTo(0.06 + 0.94 * 0.8, 10);
    expect(at(600).parts.toPanel?.sx).toBe(1);
    expect(at(270).parts.accent).toMatchObject({ op: 1, kind: 'bar' });
    expect(at(270).parts.accent?.sx).toBeUndefined();
  });
  it('loop thicknessHighlight runs up the thickness edge only', () => {
    const at = (t: number) => ribbonUnfoldSnapshot('loop', t);
    expect(at(0).metrics['at']).toBeCloseTo(0.06, 10);
    expect(at(6000).metrics['at']).toBeCloseTo(0.94, 10);
    expect(at(12000).metrics['at']).toBeCloseTo(0.06, 10);
    expect(at(3000).dashes[0]?.part).toBe('accent.thickness');
    expect(at(3000).parts.panel).toBeUndefined();
  });
});

describe('tab-flip', () => {
  it('out peelThenHinge peels the plate, then hinges the empty tab upward', () => {
    const at = (t: number) => tabFlipSnapshot('out', t);
    expect(at(0).op).toBe('peelThenHinge');
    expect(at(0).parts.panel?.cl).toBe('inset(0 0.000% 0 0)');
    expect(at(0).parts.accent?.r).toBeCloseTo(0, 10);
    expect(at(189).value).toBeCloseTo(0.7, 10);
    expect(at(189).parts.panel?.cl).toBe('inset(0 100.000% 0 0)');
    expect(at(189).parts.accent?.r).toBeCloseTo(0, 10);
    expect(at(304.5).parts.accent?.r).toBeCloseTo(-45, 10);
    expect(at(420).parts.accent?.r).toBeCloseTo(-90, 10);
    expect(at(420).parts.accent?.op).toBe(0);
    expect(at(304.5).parts.accent?.org).toBe('0% 0%');
  });
  it('takeover hingeFaceExchange turns the face once about a fixed hinge', () => {
    const at = (t: number) => tabFlipSnapshot('takeover', t);
    expect(at(0).parts.accent?.sx).toBeCloseTo(1, 10);
    expect(at(0).parts.toPanel?.op).toBe(0);
    expect(at(270).parts.toPanel?.op).toBeCloseTo(0.8, 10);
    expect(at(300).metrics['showingNewFace']).toBe(1);
    expect(at(600).parts.accent?.sx).toBeCloseTo(-1, 10);
    expect(at(600).parts.toPanel?.op).toBe(1);
    expect(at(270).parts.panel?.op).toBe(1);
    expect(at(270).parts.accent?.org).toBe('0% 0%');
    expect(at(270).metrics['hingeVisible']).toBe(1);
  });
  it('loop hingeFaceReflection tilts a narrow face by under one degree', () => {
    const at = (t: number) => tabFlipSnapshot('loop', t);
    expect(at(0).metrics['tilt']).toBe(0);
    expect(at(6000).metrics['tilt']).toBeLessThan(1);
    expect(at(6000).metrics['tilt']).toBeGreaterThan(0);
    expect(at(12000).metrics['tilt']).toBe(0);
    expect(at(3000).dashes[0]?.part).toBe('accent.face');
  });
});

describe('split-cross', () => {
  const g = { from: { x: 300, w: 100 }, to: { x: 340, w: 60 } };
  it('out fourEdgeRelease opens the joint into four edge pieces that fade independently', () => {
    const at = (t: number) => splitCrossSnapshot('out', t, g);
    expect(at(0).op).toBe('fourEdgeRelease');
    expect(at(0).parts.joint?.op).toBe(1);
    expect(at(189).value).toBeCloseTo(0.6, 10);
    expect(at(189).parts.joint?.op).toBeCloseTo(0, 10);
    expect(at(189).metrics['pieceLength']).toBeCloseTo(0.3, 10);
    for (const edge of ['top', 'right', 'bottom', 'left'])
      expect(at(189).metrics[`${edge}Opacity`]).toBeCloseTo(1, 10);
    // 0.7 on the track: top piece gone, right still fading
    const t07 = 189 + (0.1 / 0.4) * 231;
    expect(at(t07).metrics['topOpacity']).toBeCloseTo(0, 10);
    expect(at(t07).metrics['rightOpacity']).toBeCloseTo(1, 10);
    expect(at(420).metrics['leftOpacity']).toBeCloseTo(0, 10);
  });
  it('takeover interlockMorph keeps one continuous joint and re-interlocks the grounds', () => {
    const at = (t: number) => splitCrossSnapshot('takeover', t, g);
    expect(at(0).metrics).toMatchObject({ jointX: 300, jointW: 100, nameGroundRight: 400 });
    expect(at(270).metrics['jointX']).toBeCloseTo(300 + 40 * 0.78, 10);
    expect(at(270).metrics['jointW']).toBeCloseTo(100 - 40 * 0.78, 10);
    expect(at(600).metrics).toMatchObject({ jointX: 340, jointW: 60, roleGroundLeft: 340 });
    expect(at(600).parts.joint).toMatchObject({ x: 0, sx: 1 });
    for (const t of [0, 270, 600]) expect(at(t).parts.joint?.op).toBe(1);
  });
  it('loop jointCornerTrace follows the joint contour round its corners', () => {
    const at = (t: number) => splitCrossSnapshot('loop', t, g);
    expect(at(0).metrics['at']).toBeCloseTo(0.06, 10);
    expect(at(3000).metrics['at']).toBeCloseTo(0.5, 10);
    expect(at(3000).metrics['corner']).toBe(2);
    expect(at(6000).metrics['at']).toBeCloseTo(0.94, 10);
    expect(at(3000).dashes[0]?.part).toBe('joint.contour');
  });
});

describe('corner-fill', () => {
  it('out triangularStripRelease cuts three diagonal strips that flatten, then fade', () => {
    const at = (t: number) => cornerFillSnapshot('out', t);
    expect(at(0).op).toBe('triangularStripRelease');
    expect(at(0).parts.strip0?.cl).toBe('polygon(0.000% 0%, 66.667% 0%, -33.333% 100%, -100.000% 100%)');
    expect(at(0).parts.strip2?.cl).toBe('polygon(133.333% 0%, 200.000% 0%, 100.000% 100%, 33.333% 100%)');
    expect(at(189).value).toBeCloseTo(0.7, 10);
    expect(at(189).metrics['stripWidth']).toBeCloseTo(0, 10);
    expect(at(189).parts.strip1?.op).toBeCloseTo(1, 10);
    expect(at(94.5).metrics['stripWidth']).toBeCloseTo((200 / 3) * 0.5, 10);
    expect(at(304.5).parts.strip1?.op).toBeCloseTo(0.5, 10);
    expect(at(420).parts.strip0?.op).toBe(0);
    // strips never translate
    expect(at(94.5).parts.strip1?.x).toBeUndefined();
  });
  it('takeover polygonUnionMorph expands one union between the corners; ground opaque by 270 ms', () => {
    const c = { from: { x: 100, y: 0 }, to: { x: 100, y: 100 } };
    const at = (t: number) => cornerFillSnapshot('takeover', t, c);
    expect(at(0).metrics).toMatchObject({ cornerX: 100, cornerY: 0, groundOpacity: 0 });
    expect(at(270).metrics['cornerY']).toBeCloseTo(80, 10);
    expect(at(270).metrics['groundOpacity']).toBeCloseTo(1, 10);
    expect(at(600).metrics['cornerY']).toBeCloseTo(100, 10);
    expect(at(270).parts.joint?.cl).toBe('polygon(0% 0%, 100.000% 0.000%, 100.000% 80.000%)');
    expect(at(600).parts.toPanel?.cl).toBe('polygon(0% 0%, 200.000% 0%, 100.000% 100%, 0% 100%)');
  });
  it('loop diagonalJoinTrace follows the diagonal edge', () => {
    const at = (t: number) => cornerFillSnapshot('loop', t);
    expect(at(0).metrics['at']).toBeCloseTo(0.05, 10);
    expect(at(6000).metrics['at']).toBeCloseTo(0.95, 10);
    expect(at(12000).metrics['at']).toBeCloseTo(0.05, 10);
    expect(at(3000).dashes[0]?.part).toBe('panel.edge');
  });
});

describe('underline-sweep', () => {
  it('out underlineToDash shortens the underline to one dim dash, then fades it', () => {
    const at = (t: number) => underlineSweepSnapshot('out', t);
    expect(at(0).op).toBe('underlineToDash');
    expect(at(0).parts.accent).toMatchObject({ sx: 1, op: 1, kind: 'under' });
    expect(at(189).value).toBeCloseTo(0.72, 10);
    expect(at(189).parts.accent?.sx).toBeCloseTo(0.08, 10);
    expect(at(189).parts.accent?.op).toBeCloseTo(0.1, 10);
    expect(at(189).parts.accent?.org).toBe('50% 50%');
    expect(at(304.5).parts.accent?.op).toBeCloseTo(0.05, 10);
    expect(at(420).parts.accent?.op).toBe(0);
    expect(at(94.5).parts.flare?.op).toBe(0);
    expect(at(210).words.from).toBeCloseTo(0.5, 10);
  });
  it('takeover baselineAnchorMorph keeps one continuous line and changes its length', () => {
    const a = { from: { length: 200 }, to: { length: 500 } };
    const at = (t: number) => underlineSweepSnapshot('takeover', t, a);
    expect(at(0).metrics['length']).toBe(200);
    expect(at(270).metrics['length']).toBeCloseTo(200 + 300 * 0.76, 10);
    expect(at(600).metrics['length']).toBe(500);
    expect(at(600).parts.accent?.sx).toBe(1);
    expect(at(0).parts.accent?.sx).toBeCloseTo(0.4, 10);
    expect(at(270).parts.accent?.org).toBe('0% 50%');
    for (const t of [0, 270, 600]) expect(at(t).parts.accent?.op).toBe(1);
    expect(at(450).words.from).toBeCloseTo(0.5, 10);
  });
  it('loop underlineDashTravel moves a dash along a static baseline', () => {
    const at = (t: number) => underlineSweepSnapshot('loop', t);
    expect(at(0).metrics['at']).toBeCloseTo(0.05, 10);
    expect(at(3000).metrics['at']).toBeCloseTo(0.5, 10);
    expect(at(6000).metrics['at']).toBeCloseTo(0.95, 10);
    expect(at(12000).metrics['at']).toBeCloseTo(0.05, 10);
    for (const t of [0, 3000, 6000]) expect(at(t).parts.accent).toMatchObject({ sx: 1, op: 1 });
  });
});
