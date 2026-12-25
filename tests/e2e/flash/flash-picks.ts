import type { LowerThirdTier } from '../../../src/shared/lower-thirds/designs/lower-third-choreographies';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import { REVIEWED_LOWER_THIRD_TIERS_29 } from '../../../src/shared/lower-thirds/lifecycle/lower-third-tier-data';
import { ltMotion29, ltMotionIds29 } from '../../../src/shared/lower-thirds/motion/kit';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { PHASE2_TRANSITIONS } from '../../../src/shared/decks/phase2-transition-registry';
import {
  ADDED_TRANSITION_KINDS,
  LEGACY_TRANSITION_KINDS,
} from '../../../src/shared/slides/transition-registry';
import { motionItems, savedItems, templateItems, type LtItem, type StudioPick } from './flash';

/*
 * One of each kind of thing alpha.29 draws, read from the registries, for the flash checks of a screen or a setting
 * that draws every one of a kind alike (another size, the operator's or a phone's picture, a key and fill pair, the
 * Studio, Reduced): each kind of transition, each tier of each kind of lower third. Every one of them is checked on
 * the hall and the stream by the flash-29 suites themselves.
 */

const firstOfEach = <T>(items: readonly T[], key: (item: T) => string): T[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/**
 * A transition of each kind of drawing: the first of alpha.28's own (cut aside); the first and the last alpha.29
 * added (the last, impact-cut, draws its own white flash); the first alpha.29 transition of each family at each tier
 * (its reworks, its GPU scenes and its WebGL shaders among them).
 */
export function transitionsOfEachKind(): TransitionKind[] {
  const legacy = LEGACY_TRANSITION_KINDS.filter((k) => k !== 'cut');
  return [
    ...legacy.slice(0, 1),
    ...ADDED_TRANSITION_KINDS.slice(0, 1),
    ...ADDED_TRANSITION_KINDS.slice(-1),
    ...firstOfEach(PHASE2_TRANSITIONS, (t) => `${t.family} ${t.tier}`).map((t) => t.kind),
  ];
}

const motionTier = (id: string): LowerThirdTier => REVIEWED_LOWER_THIRD_TIERS_29[id] ?? 'pro';

/** A reviewed motion of each kind (rework, lifecycle) at each tier. */
export function motionsOfEachKind(): string[] {
  return firstOfEach(ltMotionIds29(), (id) => `${ltMotion29(id)?.kind ?? '?'} ${motionTier(id)}`);
}

/** An alpha.29 template of each tier, and one saved before alpha.29 of each tier. */
export function templatesOfEachTier() {
  return {
    designs: firstOfEach(TEMPLATE_DESIGNS_29, (d) => d.template.tier),
    saved: firstOfEach(LEGACY_LOWER_THIRD_TEMPLATES, (t) => t.tier),
  };
}

/** Every one of those lower thirds, as a run shows them. */
export function lowerThirdsOfEachKind(): LtItem[] {
  const { designs, saved } = templatesOfEachTier();
  return [...motionItems(motionsOfEachKind()), ...templateItems(designs), ...savedItems(saved)];
}

/** The same, as the Studio picks them: a motion from its Animation tab, a template from its gallery. */
export function studioPicksOfEachKind(): StudioPick[] {
  const { designs, saved } = templatesOfEachTier();
  return [
    ...motionsOfEachKind().map((motion) => ({ motion })),
    ...designs.map((d) => ({
      template: d.id,
      name: d.template.name,
      animation: d.template.input.animation,
      design: true,
    })),
    ...saved.map((t) => ({ template: t.id, name: t.name, animation: t.input.animation, design: false })),
  ];
}
