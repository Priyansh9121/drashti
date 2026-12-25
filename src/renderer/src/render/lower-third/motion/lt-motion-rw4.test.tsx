import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import type { Pose } from '../../../../../shared/lower-thirds/designs/lower-third-animations';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { reviewedFrame, reviewedPose } from '../../../../../shared/lower-thirds/lower-third-frame';
import { reviewedLowerThird } from '../../../../../shared/lower-thirds/lower-third';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import {
  ltMotion29,
  registerLtMotion29,
  unregisterLtMotion29,
} from '../../../../../shared/lower-thirds/motion/kit/contract';
import { LowerThirdView } from '../LowerThirdView';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/** rw4's four reworks: once drawn by an interim hook inside reviewedFrame, now by their LtMotion29 items only. */
const RW4 = ['swap-cross', 'plate-shutter', 'plate-slant', 'plate-drop'] as const;
const HIDDEN: Pose = { opacity: 0, transform: '', clip: '', origin: '' };
const ctx = sampleLtContext29();

const frameSource = Object.values(
  import.meta.glob<string>('../../../../../shared/lower-thirds/lower-third-frame.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)[0];

const layer = (animation: string): LowerThirdLayer => ({
  id: 'shown',
  lines: ['સાંજની સભા', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation,
  shownAt: 0,
  logo: { media: 'placeholder-logo' },
});
const draw = (animation: string, at: number) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: layer(animation),
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: at,
    }),
  );

const reviewed = (id: string) => {
  const item = reviewedLowerThird(id);
  if (!item) throw new Error(id);
  return item;
};

/** Runs `fn` with `id` unregistered, then puts the stack's own item back. */
function withoutLtMotion29<T>(id: string, fn: () => T): T {
  const own = ltMotion29(id);
  if (own) unregisterLtMotion29(id);
  try {
    return fn();
  } finally {
    if (own) registerLtMotion29(own);
  }
}

/** reviewedFrame's in at `t` is exactly the reviewed item's own pose over its own length. */
function expectOwnPose(id: string, t: number) {
  const item = reviewed(id);
  const own = item.pose(Math.min(1, Math.max(0, t / item.inMs)), null);
  const frame = reviewedFrame(item, 'in', t, 1, 'bold');
  expect(frame.panel, `${id} panel at ${t}`).toEqual(reviewedPose(own.panel, HIDDEN));
  expect(frame.accent, `${id} accent at ${t}`).toEqual(reviewedPose(own.accent, HIDDEN));
  expect(frame.reviewed?.words(0), `${id} name at ${t}`).toEqual(reviewedPose(own.name));
  expect(frame.reviewed?.words(1), `${id} role at ${t}`).toEqual(reviewedPose(own.role));
}

describe("rw4's four reworks draw through LtMotion29 and the overlay", () => {
  it.each(RW4)('%s is a registered LtMotion29 rework with a scene of its own', (id) => {
    const motion = ltMotion29(id);
    expect(motion?.kind).toBe('rework');
    expect(motion?.owns).toEqual(expect.arrayContaining(['in', 'out']));
    expect(motion?.scene(ctx).length).toBeGreaterThan(0);
    expect(motion?.frame('in', 100, ctx).nodes?.length).toBeGreaterThan(0);
  });

  it.each(RW4)('%s: the view draws its LtMotion29 overlay, once, part-way through its in', (id) => {
    expect(draw(id, 300).match(new RegExp(`<svg data-lt-motion29="${id}"`, 'gu'))).toHaveLength(1);
  });

  it.each(RW4)('%s: reviewedFrame gives the reviewed item its own pose, registered or not', (id) => {
    const item = reviewed(id);
    for (const t of [0, item.inMs / 2, item.inMs]) expectOwnPose(id, t);
    // With no LtMotion29 for the id (a bundle without the registry), no other rework path takes over.
    withoutLtMotion29(id, () => {
      for (const t of [0, item.inMs / 2, item.inMs]) expectOwnPose(id, t);
    });
  });

  it('the reviewed frame has no rework hook of its own', () => {
    expect(frameSource).toBeTypeOf('string');
    expect(frameSource).not.toMatch(/lower-third-rework|reworkProvider|registerRework/u);
  });
});
