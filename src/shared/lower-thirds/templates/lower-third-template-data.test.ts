import { describe, expect, it } from 'vitest';
import expected from '../../__fixtures__/lower-third-tier-templates-29.json';
import sourceExpected from '../../__fixtures__/lower-third-template-source-29.json';
import {
  NEW_LOWER_THIRD_TEMPLATES_29,
  TEMPLATE_DESIGNS_29,
  TEMPLATE_STYLE_IDS_29,
  TEMPLATE_DATA_PINS_29,
  templateDesign29,
} from './lower-third-template-data';
import { resolveLowerThirdTier } from '../lifecycle/lower-third-tier';
import { NEW_LOWER_THIRD_TEMPLATES_29 as lightCatalogue } from '../designs/lower-third-designs-29';

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, stable(item)]),
    );
  return value;
}
async function hash(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(stable(value)));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('unmounted template source DATA for the existing renderer and catalogue paths', () => {
  it('contains every one of the200 current canonical identities exactly once', () => {
    expect(TEMPLATE_DESIGNS_29).toHaveLength(200);
    expect(TEMPLATE_STYLE_IDS_29).toEqual(expected.templates.map((item) => item.input.look.style));
    expect(new Set(TEMPLATE_STYLE_IDS_29).size).toBe(200);
    expect(NEW_LOWER_THIRD_TEMPLATES_29).toEqual(TEMPLATE_DESIGNS_29.map((item) => item.template));
    expect(NEW_LOWER_THIRD_TEMPLATES_29).toBe(lightCatalogue);
  });

  it.each(sourceExpected.templates)(
    'ports every $id scene and all phase data exactly from the pinned source',
    async (row) => {
      const design = templateDesign29(row.id);
      expect(design).toBeDefined();
      if (!design) return;
      expect(await hash(design.template)).toBe(row.template);
      expect(await hash(design.scene)).toBe(row.scene);
      expect(await hash(design.motion)).toBe(row.motion);
      expect(await hash(design.gpu)).toBe(row.gpu);
      expect(design.provenance.proposalSha256).toBe(row.proposalSha256);
      const batch = design.provenance.batch;
      expect(TEMPLATE_DATA_PINS_29[batch]).toBe(sourceExpected.dataPins[batch]);
    },
  );

  it.each(expected.templates)(
    'preserves $id input, tier and its own complete phase contracts',
    async ({ id, input, tier }) => {
      const design = templateDesign29(input.look.style);
      expect(design, id).toBeDefined();
      if (!design) return;
      expect(design.template.id).toBe(id);
      expect(design.template.input).toEqual(input);
      expect(design.template.tier).toBe(tier);
      expect(design.template.tier).toBe(resolveLowerThirdTier(input).tier);
      const plan = design.motion.plan;
      expect(design.motion.maxWordTravelAt1080p).toBe(0);
      expect(design.motion.wordsReadableByMs).toBeLessThanOrEqual(600);
      expect(design.motion.reduced).toEqual({ loop: null, takeover: 'cut' });
      expect(design.motion.operatorReducedPreview).toEqual({
        tracks: [],
        factoryCalls: 0,
        rafCalls: 0,
        frame: 'landed',
      });
      const words = new Set(design.scene.nodes.filter((node) => node.kind === 'text').map((node) => node.id));
      expect(words.size).toBeGreaterThanOrEqual(1);
      if (tier === 'standard') {
        expect(plan).toEqual({
          in: { kind: 'whole-fade', ms: 250 },
          out: { kind: 'whole-fade', ms: 180 },
          loop: null,
          takeover: null,
        });
      } else {
        expect(plan.in.kind).toBe('custom-tracks');
        expect(plan.out.kind).toBe('custom-tracks');
        expect(plan.loop?.tracks.length).toBeGreaterThan(0);
        expect(plan.takeover?.tracks.length).toBeGreaterThan(0);
        for (const track of plan.loop?.tracks ?? []) expect(words.has(track.target)).toBe(false);
        for (const phase of [plan.in, plan.out, plan.takeover]) {
          if (!phase || !('tracks' in phase)) continue;
          for (const track of phase.tracks)
            if (words.has(track.target)) {
              for (const frame of track.keyframes) expect(Object.keys(frame.pose)).toEqual(['opacity']);
            }
        }
        expect(await hash(plan.in)).not.toBe(await hash(plan.out));
      }
      if (tier === 'max') {
        expect(design.gpu?.required).toBe(true);
        expect(design.gpu?.fallbackTier).toBe('pro');
        expect(design.gpu?.textures).toEqual([]);
        expect(design.gpu?.textInGpu).toBe(false);
        for (const volume of design.gpu?.sceneGraph ?? []) {
          expect(volume.assembly.length).toBeGreaterThan(1);
          expect(volume.exit.length).toBeGreaterThan(1);
          expect(volume.takeover.keyframes.length).toBeGreaterThan(1);
          expect(volume.liveLoop.keyframes.length).toBeGreaterThan(1);
        }
      } else expect(design.gpu).toBeNull();
    },
  );

  it('does not register prior symbolic proposal aliases as designs', () => {
    for (const previous of expected.previousTemplates)
      expect(templateDesign29(previous.input.look.style)).toBeUndefined();
  });

  it.each([null, undefined, {}, [], 0, Symbol('unknown'), '__proto__', 'constructor', 'toString', 'unknown'])(
    'returns no drawing for an unknown lookup %s',
    (value) => {
      expect(templateDesign29(value)).toBeUndefined();
    },
  );
});
