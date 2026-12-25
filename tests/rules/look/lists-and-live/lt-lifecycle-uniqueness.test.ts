/**
 * The 23 alpha.29 lifecycle lower thirds: their out / takeover / loop operations are pairwise distinct, and every
 * lifecycle registered as an LtMotion29 is one of them, under its own item hash. The table is transcribed from
 * LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a…); with LT_LIFECYCLES_29_JSON naming that file, it is also
 * checked against the JSON itself (read only). In src/main for node:fs (src/shared is typed without Node).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ltMotion29, ltMotionIds29 } from '../../../../src/shared/lower-thirds/motion/kit';
import { sampleLtContext29 } from '../../../../src/shared/lower-thirds/motion/kit/conformance';

/** [id, out op, takeover op, loop op, item sha256], in the JSON's order. */
// prettier-ignore
const LIFECYCLE_OPS_29: readonly (readonly [string, string, string, string, string])[] = [
  ['hairline-centre', 'scaleY', 'splitHeightMorph', 'bilateralDash', 'cace46a15acdf9c906472f7db9412164fce386619dc4c770487c0898793c7d4e'],
  ['double-hairline', 'zipToCorners', 'railBoundsMorph', 'counterphaseHighlights', '2c3b3d37c57cbd8d5327010848d93c32f93fb6384d8946ec65b67589c6ba47f1'],
  ['ribbon-left', 'tailCurlToStrip', 'surfaceExchange', 'ribbonEdgeHighlight', 'd250226b960eb92d3793fb30b24092c2abdba12ddcfd8dd0a82b19d656b02998'],
  ['ribbon-unfold', 'foldToLeadingEdge', 'edgeUnfold', 'thicknessHighlight', '203a6a7420cd7a3c6d72ced45f61455b266af18708e01ed752899b671a2600fc'],
  ['tab-pop-slide', 'contractIntoTab', 'tabConnectionMorph', 'tabPerimeterRelay', 'fd2de358a68b85455c482101ac061f87b293ba0ac7fdcb352fc8e85c3c8edb33'],
  ['tab-flip', 'peelThenHinge', 'hingeFaceExchange', 'hingeFaceReflection', '22bd91703293cc855271d971593097bbfddbfa9872003fda7c39620dd1b53036'],
  ['split-meet', 'thinToParallelRules', 'pairedGroundMorph', 'pairedEdgeDashes', '338d33b7458442024b320c75a0194d7b4a99c30f1b54750d49dc332e221522ff'],
  ['split-cross', 'fourEdgeRelease', 'interlockMorph', 'jointCornerTrace', 'd917e38dde17cdefe016eabc264337b86cb558c42a0cc20eac94b92dfd6d7d95'],
  ['sidebar-rise', 'drainIntoRule', 'ruleHeightAndGroundMorph', 'ruleFootTrace', '72b537fb9f5fe12fd09d43e97553404bf85fc29c2cd287b19f593f00fd030c79'],
  ['corner-brackets', 'bracketStrokeErase', 'bracketContourMorph', 'openBracketTrace', '5446d1dc65de655b263b94a82c16ace8f8d17da21d8aa51471a4ab2d6189771f'],
  ['corner-fill', 'triangularStripRelease', 'polygonUnionMorph', 'diagonalJoinTrace', '5675c5b42f738d69655dbf7f86302a798e55ba49c3576e58576dd9ac2d7c2515'],
  ['underline-sweep', 'underlineToDash', 'baselineAnchorMorph', 'underlineDashTravel', '1af8c80ee7e59b8f6f26a97dbc7339c50ecaf7074648e64098aea105f7f53a58'],
  ['underline-ink', 'openSegmentFade', 'openPathContourMorph', 'inkContourHighlight', '3c4c91220349019c92f72ace975837a67f1df21f026d78f7ac67b9099832130d'],
  ['word-cascade-up', 'mergeStepsToStrip', 'stepWidthMorph', 'steppedEdgeRelay', 'c998e656c3fa007d2971c4448f4c6e8c7a2fb4ef039177098128692749938aa3'],
  ['letter-rise', 'groupedBaselineErase', 'graphemeBaselineMorph', 'clusterBaselineRelay', '26033a760679984d97ecd7c73129df4c9148e2591974c1a13e301f5a3ea1e7e9'],
  ['letter-spread', 'connectorShorten', 'textExtentConnectorMorph', 'extentGuideTravel', 'f41f0cb8db7cf6fe59bef3d2b44046fa6ffb1371697eb77ca405e7cd4e5dd4ea'],
  ['type-caret', 'blankCollectingEdge', 'endpointSeamMorph', 'endEdgeHighlight', '830a5f7fc58bcd15b9e90814883a1793dc5ee747e7a78305cadc083ede2df5b5'],
  ['ticker-band', 'roleBandToSeam', 'roleBandContourMorph', 'dottedBandPath', 'ca8c44122aa6407393008fc45eb79fa60880920dbdce67677fbbdd93024995fa'],
  ['swap-roll', 'viewportSeamClose', 'blankFrontExchange', 'pairedSeamBreath', '20ffed19dca357109cfbdce1754394b2fa23939dbb0996919c55151e6d1b5d6e'],
  ['plate-iris', 'perimeterWedgeRelease', 'arcToContourMorph', 'openArcHighlight', 'b944063f6b85788a860d30f15ad1e2c5ce55c27eb049509678a204fe1e9e4400'],
  ['plate-breath', 'centreAccentRelease', 'singleContourBreath', 'accentOpacitySwell', '18ac8ce5ccf545db6535cc892610d5e60b4811eae16cd44b1e832de8b63b07de'],
  ['card-lift', 'lowerEdgeFold', 'elevationLineMorph', 'elevationEdgeHighlight', '1ecf51ebd21847f597458aad53f3c967b43a62fdb8a1e7a50a106d2c3c1fded6'],
  ['name-first', 'nameContourRelease', 'nameExtentContourMorph', 'outerMarginHighlight', 'ce4b15cb1b6ed9c514c4a066cfa8dc46032c704da9048d74fe7234bb2ca6aeca'],
];
const JSON_SHA256_PREFIX = '4814054aa40c917c';
const jsonPath = process.env['LT_LIFECYCLES_29_JSON'] ?? '';

interface JsonTrack {
  property: string;
}
interface JsonItem {
  id: string;
  sha256: string;
  out: { tracks: JsonTrack[] };
  takeover: { tracks: JsonTrack[] };
  loop: { tracks: JsonTrack[] };
}

describe('lifecycle lower thirds (alpha.29): unique operations', () => {
  it('lists 23 items whose 69 out / takeover / loop op names are pairwise distinct', () => {
    expect(LIFECYCLE_OPS_29).toHaveLength(23);
    expect(new Set(LIFECYCLE_OPS_29.map(([id]) => id)).size).toBe(23);
    const ops = LIFECYCLE_OPS_29.flatMap(([, out, takeover, loop]) => [out, takeover, loop]);
    expect(ops).toHaveLength(69);
    const seen = new Map<string, number>();
    for (const op of ops) seen.set(op, (seen.get(op) ?? 0) + 1);
    expect([...seen].filter(([, n]) => n > 1)).toEqual([]);
  });

  it('registers every lifecycle LtMotion29 under a listed id and its own item hash, keeping the native entry', () => {
    const byId = new Map(LIFECYCLE_OPS_29.map((row) => [row[0], row]));
    const lifecycles = ltMotionIds29().filter((id) => ltMotion29(id)?.kind === 'lifecycle');
    expect(lifecycles.length).toBeGreaterThan(0);
    for (const id of lifecycles) {
      const motion = ltMotion29(id);
      expect(byId.has(id), id).toBe(true);
      expect(motion?.sha256, id).toBe(byId.get(id)?.[4]);
      // Lead-approved (A024): split-cross alone also owns its in, only to fade its joint in; its in-frames give no
      // native slot (below), so it keeps the native entry as every other lifecycle does.
      expect([...(motion?.owns ?? [])].sort(), id).toEqual(
        id === 'split-cross' ? ['in', 'out', 'still', 'takeover'] : ['out', 'still', 'takeover'],
      );
      expect([motion?.outMs, motion?.takeoverMs, motion?.loopMs], id).toEqual([420, 600, 12000]);
    }
    const splitCross = ltMotion29('split-cross');
    if (!splitCross) throw new Error('split-cross');
    for (const movement of ['bold', 'calm'] as const)
      for (const share of [0, 0.25, 0.5, 0.75, 1]) {
        const at = share * splitCross.inMs;
        const native = splitCross.frame('in', at, sampleLtContext29({ movement })).native;
        expect(native, `split-cross ${movement} in@${String(at)}: no native slot`).toBeUndefined();
      }
  });

  it.skipIf(!jsonPath)('matches LT-ANIMATION-LIFECYCLES-29.json itself (read only)', () => {
    const bytes = readFileSync(jsonPath);
    expect(createHash('sha256').update(bytes).digest('hex').startsWith(JSON_SHA256_PREFIX)).toBe(true);
    const items = (JSON.parse(bytes.toString('utf8')) as { items: JsonItem[] }).items;
    const rows = items.map((item) => {
      for (const phase of [item.out, item.takeover, item.loop]) expect(phase.tracks, item.id).toHaveLength(1);
      return [
        item.id,
        item.out.tracks[0]?.property,
        item.takeover.tracks[0]?.property,
        item.loop.tracks[0]?.property,
        item.sha256,
      ];
    });
    expect(rows).toEqual(LIFECYCLE_OPS_29);
  });
});
