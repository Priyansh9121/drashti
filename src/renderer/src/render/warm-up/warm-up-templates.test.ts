import { describe, expect, it } from 'vitest';
import type { LowerThirdLayer } from '../../../../shared/engine/state';
import { animationById, cutIntoUnits } from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { isTemplateStyle29 } from '../../../../shared/lower-thirds/designs/lower-third-designs-29';
import { LOWER_THIRD_FONT_CHOICES } from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import { lowerThirdLiveLength } from '../../../../shared/lower-thirds/lifecycle/lower-third-live';
import { templateSceneFrame29 } from '../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import type { TemplateDesign29 } from '../../../../shared/lower-thirds/templates/lower-third-template-types';
import { resolveLowerThirdTier } from '../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { maxVolumeRoute29 } from '../../../../shared/lower-thirds/volumes/max-template-volume';
import { loadedTemplateDesign29, loadTemplateDesigns29 } from '../lower-third/template/template-designs';
import {
  type WarmScene,
  WARM_MAX_TEMPLATE_29,
  WARM_TEMPLATE_29,
  warmScenes,
  warmTemplateDesigns29,
} from './WarmUp';

/*
 * The warm-up's alpha.29 templates (render/warm-up/WarmUp.tsx; SC-SCOPE row 1): before a page first draws the show, it draws a
 * Pro template's authored scene in both Movements and a Max template in Bold (its GPU volumes on a hall screen or the
 * stream's page with a graphics chip), part-way through their own ins, so the first template or Max item on air does
 * not hitch. Their designs (a chunk of their own) are loaded before it draws. Placeholder words only.
 */

/** The engine's time as the warm-up's scenes are drawn part-way. */
const AT = 1_800_000_000_000;

const ours = (): WarmScene[] => warmScenes().filter((s) => s.key.startsWith('lower-third-template29'));

function layerOf(s: WarmScene, during: boolean): LowerThirdLayer | null {
  return s.state(during, AT).layers.lowerThird;
}

/** Every design, loaded. */
async function designs(): Promise<TemplateDesign29[]> {
  const lookup = await loadTemplateDesigns29();
  const { TEMPLATE_STYLE_IDS_29 } =
    await import('../../../../shared/lower-thirds/designs/lower-third-designs-29');
  return TEMPLATE_STYLE_IDS_29.map((style) => {
    const design = lookup(style);
    if (!design) throw new Error(`no design for ${style}`);
    return design;
  });
}

/** How a template's in moves its parts part-way (PART of its own in, Bold): the kinds of paint the GPU draws. */
function moves(design: TemplateDesign29, elapsedMs: number): Set<string> {
  const { tier, drawing } = resolveLowerThirdTier(design.template.input);
  const frame = templateSceneFrame29(design, 'in', elapsedMs, {
    movement: 'bold',
    tier,
    reduced: false,
    drawing,
  });
  const seen = new Set<string>();
  for (const pose of frame?.poses.values() ?? []) {
    if (pose.opacity > 0 && pose.opacity < 1) seen.add('opacity');
    if (pose.x || pose.y) seen.add('move');
    if (pose.rotateZ) seen.add('turn');
    if (pose.scaleX !== 1 || pose.scaleY !== 1) seen.add('scale');
    if (pose.aperture < 1) seen.add('clip');
    if (pose.strokeProgress < 1) seen.add('stroke');
  }
  return seen;
}

const partKinds = (design: TemplateDesign29) =>
  new Set(
    design.scene.nodes.map((node) => `${node.kind}${'stroke' in node && node.stroke ? '+stroke' : ''}`),
  );

describe("the warm-up's alpha.29 templates", () => {
  // First: the designs are one module's, loaded once a page.
  it('loads their designs before it draws (their own chunk, not loaded until then)', async () => {
    expect(
      loadedTemplateDesign29(WARM_TEMPLATE_29),
      'not loaded by the warm-up’s scenes themselves',
    ).toBeUndefined();
    await warmTemplateDesigns29();
    expect(loadedTemplateDesign29(WARM_TEMPLATE_29)?.id).toBe(WARM_TEMPLATE_29);
    expect(loadedTemplateDesign29(WARM_MAX_TEMPLATE_29)?.id).toBe(WARM_MAX_TEMPLATE_29);
  });

  it('draws a Pro template in both Movements and a Max one in Bold, on every page', () => {
    expect(ours().map((s) => [s.key, s.look.movement, s.pages])).toEqual([
      [`lower-third-template29/${WARM_TEMPLATE_29}/calm`, 'calm', undefined],
      [`lower-third-template29/${WARM_TEMPLATE_29}/bold`, 'bold', undefined],
      [`lower-third-template29-max/${WARM_MAX_TEMPLATE_29}/bold`, 'bold', undefined],
    ]);
  });

  it.each(ours().map((s) => [s.key, s] as const))(
    '%s: nothing before, then part-way through its own in as the screens time it',
    (_key, s) => {
      expect(layerOf(s, false)).toBeNull();
      const layer = layerOf(s, true);
      if (!layer) throw new Error(`${s.key}: no lower third`);
      expect(isTemplateStyle29(layer.look.style)).toBe(true);
      const { tier, drawing } = resolveLowerThirdTier(layer);
      expect(tier).toBe(s.key.includes('-max/') ? 'max' : 'pro');
      const animation = animationById(layer.animation);
      expect(animation.id).toBe(layer.animation);
      const units = cutIntoUnits(layer.lines, animation).units;
      const length = lowerThirdLiveLength(animation, 'in', units, {
        movement: s.look.movement,
        tier,
        reduced: false,
        drawing,
      });
      const through = (AT - layer.shownAt) / length;
      expect(through).toBeGreaterThan(0.3);
      expect(through).toBeLessThan(0.7);
      expect(layer.lines.join(' ')).toContain('Placeholder');
    },
  );

  it('draws them in the screens’ own font: no studio font is asked for while a page starts (Session 55)', () => {
    for (const s of ours()) {
      const font = layerOf(s, true)?.look.font;
      const choice = LOWER_THIRD_FONT_CHOICES.find((c) => c.families.includes(font ?? ''));
      expect(choice?.bundled, `${s.key}: ${String(font)}`).toBe('noto');
    }
  });

  it('the Max one draws its GPU volumes where a show’s Max template would, and nowhere else', async () => {
    await loadTemplateDesigns29();
    const design = loadedTemplateDesign29(WARM_MAX_TEMPLATE_29);
    expect(design?.gpu?.sceneGraph.length ?? 0).toBeGreaterThan(0);
    const route = (more: Partial<Parameters<typeof maxVolumeRoute29>[0]>) =>
      maxVolumeRoute29({
        gpu: design?.gpu,
        tier: 'max',
        movement: 'bold',
        reduced: false,
        chip: true,
        scope: 'output',
        visible: true,
        failed: false,
        ...more,
      });
    expect(route({})).toEqual({ mode: 'max', reason: 'drawn' });
    // Its Pro version (nothing on the GPU) wherever a show's would show that: no chip, the LIVE picture (an operator's).
    expect(route({ chip: false })).toEqual({ mode: 'pro', reason: 'no-gpu' });
    expect(route({ scope: 'operator' })).toEqual({ mode: 'pro', reason: 'operator' });
  });

  it('between them they draw every kind of part, volume and move the 200 templates have', async () => {
    const all = await designs();
    const warm = all.filter((d) => d.id === WARM_TEMPLATE_29 || d.id === WARM_MAX_TEMPLATE_29);
    expect(warm).toHaveLength(2);
    // Every kind of part (rectangles, stroked polylines and ellipses, words).
    const kinds = new Set(warm.flatMap((d) => [...partKinds(d)]));
    for (const d of all) for (const kind of partKinds(d)) expect(kinds, `${d.id}: ${kind}`).toContain(kind);
    // Every kind of GPU volume: each geometry with each profile any Max template's has (one material and light for all).
    const volumes = (d: TemplateDesign29) => new Set(d.gpu?.sceneGraph.map((v) => v.geometry) ?? []);
    const profiles = (d: TemplateDesign29) => new Set(d.gpu?.sceneGraph.map((v) => v.profile) ?? []);
    const max = loadedTemplateDesign29(WARM_MAX_TEMPLATE_29);
    if (!max) throw new Error('the Max design');
    for (const d of all) {
      for (const geometry of volumes(d)) expect(volumes(max), `${d.id}: ${geometry}`).toContain(geometry);
      for (const profile of profiles(d)) expect(profiles(max), `${d.id}: ${profile}`).toContain(profile);
    }
    // Part-way through their ins, their parts move each way a template's in moves them (fading, moving, turning,
    // scaling, opening a clip, drawing a stroke).
    const moved = new Set(
      ours()
        .filter((s) => s.look.movement === 'bold')
        .flatMap((s) => {
          const layer = layerOf(s, true);
          const design = loadedTemplateDesign29(layer?.look.style);
          return design && layer ? [...moves(design, AT - layer.shownAt)] : [];
        }),
    );
    expect([...moved].sort()).toEqual(['clip', 'move', 'opacity', 'scale', 'stroke', 'turn']);
  });
});
