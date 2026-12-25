import type { AnimationSpeed, LowerThirdAnimation } from '../designs/lower-third-animations';
import { isTemplateAnimation29, REVIEWED_TEMPLATES_29 } from './lower-third-template-registration';

/*
 * The 171 reviewed template animations (alpha.29): each one's own name and plan lengths, so animationById gives a
 * template its own animation instead of the default. A light projection of TEMPLATE_SOURCES_29 (4.6 MB, never loaded
 * here), pinned exactly by lower-third-template-animation.test.ts. 170 are one template's own motion
 * (lt29-motion-<style>, named as its template); lt29-still is the shared whole fade of 30.
 */
export interface TemplateAnimationRow29 {
  readonly id: string;
  readonly name: string;
  readonly speed: AnimationSpeed;
  /** Its plan's in and out (ms). */
  readonly inMs: number;
  readonly outMs: number;
  /** When its words are readable (ms into the in). */
  readonly wordsReadableByMs: number;
}

export const TEMPLATE_ANIMATION_ROWS_29: readonly TemplateAnimationRow29[] = Object.freeze([
  { id: 'lt29-still', name: 'Still', speed: 'steady', inMs: 250, outMs: 180, wordsReadableByMs: 315 },
  ...REVIEWED_TEMPLATES_29.flatMap(({ animation: id, name, motion }): TemplateAnimationRow29[] =>
    // Every plan of its own has its words readable a third (35%) of its in after it begins.
    motion
      ? [{ id, name, speed: 'steady', ...motion, wordsReadableByMs: Math.round(motion.inMs * 0.35) }]
      : [],
  ),
]);

const ROWS = new Map(TEMPLATE_ANIMATION_ROWS_29.map((row) => [row.id, row]));
const CACHE = new Map<string, LowerThirdAnimation>();
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** A reviewed template animation by its id, or null for any other id. */
export function templateAnimation29(id: string): LowerThirdAnimation | null {
  const made = CACHE.get(id);
  if (made) return made;
  if (!isTemplateAnimation29(id)) return null;
  const row = ROWS.get(id);
  if (!row) return null;
  const animation: LowerThirdAnimation = {
    id: row.id,
    name: row.name,
    unit: 'box',
    speed: row.speed,
    keywords: ['template', 'name', 'role'],
    timing: { box: row.inMs },
    template: { inMs: row.inMs, outMs: row.outMs },
    // The box pose of a renderer without the template's own scene: its words never travel (maxWordTravelAt1080p 0)
    // and are readable by its own wordsReadableByMs, or by the end of its in (lt29-still: a whole fade of 250 ms).
    pose: (p) => ({
      opacity: clamp((clamp(p) * row.inMs) / Math.min(row.inMs, row.wordsReadableByMs)),
      transform: '',
      clip: '',
      origin: '',
    }),
  };
  CACHE.set(id, animation);
  return animation;
}
