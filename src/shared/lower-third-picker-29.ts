import { animationById, type LowerThirdAnimation } from './lower-third-animations';
import { type LowerThirdTier, TIER_NAMES } from './lower-third-choreographies';
import { LOWER_THIRD_29_IDS, type LowerThird29Id, reviewedLowerThird } from './lower-third-29';
import { searchWords } from './lower-third-search';

/*
 * The 48 reviewed alpha.29 lower thirds in the Studio (the lead, 15 Dec 2026: "the operator can pick all 48"). Each is
 * a design with its own way in, its own life while up and its own way out (shared/lt-motion-29), so the Animation tab
 * lists them apart from the library's ways in and out, found by the same one box, under their family and tier.
 *
 * They stay out of the library's offered list (lower-third-studio.ts OFFERED_LIST): that list is what Messages offer
 * too, and what the Performance run plays row by row. Nothing here changes a saved lower third or what is drawn.
 */

/**
 * The 25 reworks' own names, verbatim from the pinned LT-ANIMATION-REWORKS-29.json (sha256 f3513cf1…). A rework kept
 * its id but is a new design, so the name its id had before (lower-third-29.ts) describes a different motion; the
 * 23 lifecycles keep their reviewed entry, and its name.
 */
export const REWORK_NAMES_29: Readonly<Partial<Record<LowerThird29Id, string>>> = {
  'hairline-type': 'Cluster shuttle',
  'tab-stack': 'Edge drawer',
  'split-stagger': 'Offset press',
  'sidebar-push': 'Hinged plane',
  'sidebar-glint': 'Offset rule',
  'corner-close': 'Dual aperture',
  'underline-dual': 'Continuous meander',
  'glint-edge': 'Dotted edge',
  'glint-twice': 'Orbital sheen',
  'word-cascade-fade': 'Light relay',
  'word-cascade-settle': 'Suspended line',
  'letter-drop': 'Cluster cells',
  'type-both': 'Double impression',
  'ticker-in': 'Split flap',
  'swap-slide': 'Crossing weave',
  'swap-cross': 'Suspended bands',
  'plate-shutter': 'Top seam',
  'plate-slant': 'Faceted junction',
  'plate-drop': 'Tension plane',
  'gold-sparks': 'Trace emitter',
  'ribbon-gl': 'Twisted strip',
  'beam-gl': 'Sheared volume',
  'ribbon-wave': 'Corrugated sheet',
  'gold-thread': 'Extruded frame',
  'particles-gl': 'Depth current',
};

/** One of the 48 as the Studio lists it. */
export interface ReviewedPick29 {
  /** The heading it is listed under: its family and tier ("Hairline (Pro)"). */
  group: string;
  animation: LowerThirdAnimation;
  tier: Exclude<LowerThirdTier, 'standard'>;
}

/** Its name in the Studio, or null for an id that is not one of the 48. */
export function reviewedPickName29(id: string): string | null {
  const item = reviewedLowerThird(id);
  if (!item) return null;
  return REWORK_NAMES_29[item.id] ?? item.name;
}

/** An animation's name where the Studio shows it: one of the 48 by its own name, any other by the library's. */
export const studioAnimationName = (id: string): string => reviewedPickName29(id) ?? animationById(id).name;

function picks(): ReviewedPick29[] {
  const groups = new Map<string, ReviewedPick29[]>();
  for (const id of LOWER_THIRD_29_IDS) {
    const item = reviewedLowerThird(id);
    if (!item || item.tier === 'standard') continue;
    const group = `${item.family} (${TIER_NAMES[item.tier]})`;
    const list = groups.get(group) ?? [];
    list.push({ group, animation: animationById(id), tier: item.tier });
    groups.set(group, list);
  }
  // Each heading once, where its first design is in the reviewed order.
  return [...groups.values()].flat();
}

/** The 48, by their headings, in the reviewed order. */
export const REVIEWED_PICKS_29: readonly ReviewedPick29[] = picks();

/**
 * The words one is found by: its name, the name its id had before (so a word of either finds it), its family and its
 * tier ("pro", "max").
 */
function wordsOf(pick: ReviewedPick29): readonly string[] {
  const item = pick.animation.reviewed;
  return [
    ...searchWords(reviewedPickName29(pick.animation.id) ?? ''),
    ...searchWords(item?.name ?? ''),
    ...searchWords(item?.family ?? ''),
    pick.tier,
  ];
}
const INDEX = REVIEWED_PICKS_29.map(wordsOf);

/** The 48 a search finds, as lower-third-search.ts finds the library's: each word the start of one it has. */
export function findReviewedPicks29(query: string): readonly ReviewedPick29[] {
  const asked = searchWords(query);
  if (asked.length === 0) return REVIEWED_PICKS_29;
  return REVIEWED_PICKS_29.filter((_, i) =>
    asked.every((w) => (INDEX[i] ?? []).some((has) => has.startsWith(w))),
  );
}

/** What decides what the Studio's preview can show of one (render/lower-third-29-environment.ts reads the same). */
export interface PreviewFacts29 {
  /**
   * Motion in the Appearance window, as kept: 'lively' (Bold), 'calm' (Calm) or 'off' (Reduced). The notes name it
   * by the window's words, so an operator finds the choice there.
   */
  motion: string | undefined;
  /** Whether Chromium draws with a graphics chip ('yes'). */
  chip: string | undefined;
  /** The computer is set to reduce motion. */
  reduced: boolean;
}

/**
 * Plain words under the Animation tab while one of the 48 is chosen: its tier (Max's 3D needs a graphics chip; without
 * one it plays as Pro), and why the preview shows less than it does, where it does.
 */
export function reviewedPickNote29(id: string, facts: PreviewFacts29): readonly string[] | null {
  const item = reviewedLowerThird(id);
  if (!item || item.tier === 'standard') return null;
  const tier =
    item.tier === 'max'
      ? 'Max: drawn in 3D on a computer with a graphics chip; without one, it plays its flat Pro version.'
      : 'Pro: it plays its own way in, its own life while up, and its own way out.';
  const preview =
    facts.motion === 'off'
      ? 'This preview holds it still: Motion is Reduced in Appearance.'
      : facts.reduced
        ? 'This preview holds it still: this computer is set to reduce motion.'
        : facts.motion !== 'lively'
          ? 'This preview shows only its calm fade: Motion is Calm. Choose Bold in Appearance to see it play.'
          : facts.chip !== 'yes'
            ? 'This preview shows only its calm fade: this computer draws without a graphics chip.'
            : null;
  return preview ? [tier, preview] : [tier];
}
