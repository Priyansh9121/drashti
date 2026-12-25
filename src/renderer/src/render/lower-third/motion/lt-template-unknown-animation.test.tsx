import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { isLowerThirdAnimation } from '../../../../../shared/lower-thirds/designs/lower-third-animations';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { TEMPLATE_REGISTRATIONS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-registration';
import { resolveLowerThirdTier } from '../../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { lowerThirdInputSchema } from '../../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from '../LowerThirdView';
import { templateFrameAt29 } from '../template/template-lower-third';
import { loadTemplateDesigns29 } from '../template/template-designs';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * A template saved with an animation, exit or background motion this Drashti does not know (A010, SC-RVSEAM-REPORT-2):
 * the schema refuses one, but a hand-edited or corrupted file can carry it. The tier resolver gave it the legacy
 * drawing, and a template's scene draws no frame for that: it was not drawn at all. It now plays its own animation at
 * its own tier, at its own plan's lengths, and the resolver says so once.
 */

const canvas = { width: 1920, height: 1080 };
const lines = ['Placeholder name', 'Placeholder role'];
const UNKNOWN = 'placeholder-unknown-animation';
const UNKNOWN_OUT = 'placeholder-unknown-out';
const OWN = new Map<string, string>(TEMPLATE_REGISTRATIONS_29.map((row) => [row.style, row.animation]));
/** Saved values no animation id can be (named, as the lint keeps literal animation values off the screens' code). */
const NOT_TEXT = 29;
const NOTHING = null;
const SAID_ONCE = 'placeholder-said-once';
const phaseOf = (html: string) => /data-lt-phase="([a-z]+)"/u.exec(html)?.[1];
const draw = (props: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, { layer: null, off: null, canvas, place: 'hall', ...props }),
  );
type Design = (typeof TEMPLATE_DESIGNS_29)[number];
const inputOf = (design: Design) => lowerThirdInputSchema.parse(design.template.input);

/** The saved forms a file can carry that the schema refuses, each beside the template's own look. */
function unknownSaves(design: Design): readonly [string, Record<string, unknown>][] {
  const input = inputOf(design);
  const own = OWN.get(input.look.style ?? '') ?? '';
  return [
    ['an unknown animation', { ...input, animation: UNKNOWN }],
    ['an unknown animation and out', { ...input, animation: UNKNOWN, outAnimation: UNKNOWN_OUT }],
    ['its own animation and an unknown out', { ...input, animation: own, outAnimation: UNKNOWN_OUT }],
    [
      'an unknown background motion',
      { ...input, animation: own, look: { ...input.look, motion: 'placeholder-motion' } },
    ],
    ['an animation too long to be an id', { ...input, animation: 'x'.repeat(300) }],
    ['an animation that is not text', { ...input, animation: NOT_TEXT }],
    ['an animation of null', { ...input, animation: NOTHING }],
  ];
}

describe('a template saved with an animation this Drashti does not know', () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the case is real: none of these saves is one the schema takes', () => {
    expect(isLowerThirdAnimation(UNKNOWN)).toBe(false);
    expect(isLowerThirdAnimation(UNKNOWN_OUT)).toBe(false);
    for (const design of TEMPLATE_DESIGNS_29)
      for (const [name, saved] of unknownSaves(design))
        expect(lowerThirdInputSchema.safeParse(saved).success, `${design.id}: ${name}`).toBe(false);
  });

  it('says so once, naming the template and what it was saved with; a known save says nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const [design] = TEMPLATE_DESIGNS_29;
    if (!design) throw new Error('no template designs');
    const input = inputOf(design);
    resolveLowerThirdTier(input);
    resolveLowerThirdTier({ ...input, animation: OWN.get(input.look.style ?? '') });
    expect(warn).not.toHaveBeenCalled();
    const saved = { ...input, animation: SAID_ONCE };
    for (let i = 0; i < 5; i++) resolveLowerThirdTier(saved);
    expect(warn).toHaveBeenCalledTimes(1);
    const line: unknown = warn.mock.calls[0]?.[0];
    expect(line).toContain(design.id);
    expect(line).toContain('"placeholder-said-once"');
    // Not text: named by its kind, never its contents.
    resolveLowerThirdTier({ ...input, animation: { secret: 'placeholder' } });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[1]?.[0]).toContain('object');
    expect(warn.mock.calls[1]?.[0]).not.toContain('secret');
  });

  it("every template takes its own tier's drawing, never the legacy one", () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const design of TEMPLATE_DESIGNS_29) {
      const own = resolveLowerThirdTier(inputOf(design));
      expect(own.drawing, design.id).toBe('tiered');
      expect(own.tier, design.id).toBe(design.template.tier);
      for (const [name, saved] of unknownSaves(design))
        expect(resolveLowerThirdTier(saved), `${design.id}: ${name}`).toBe(own);
    }
  });

  it("every template's scene has a frame coming in, held and going out", () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const design of TEMPLATE_DESIGNS_29)
      for (const [name, saved] of unknownSaves(design)) {
        const options = { ...resolveLowerThirdTier(saved), movement: 'bold' as const, reduced: false };
        const plan = design.motion.plan;
        for (const [phase, ms] of [
          ['in', plan.in.ms / 2],
          ['hold', 1000],
          ['out', plan.out.ms / 2],
        ] as const)
          expect(
            templateFrameAt29(design.template.input.look.style, phase, ms, options),
            `${design.id}: ${name}: ${phase}`,
          ).not.toBeNull();
      }
  });

  it.each(TEMPLATE_DESIGNS_29.map((design) => [design.id, design] as const))(
    '%s: on a screen, drawn coming in, landed and going out at its own lengths',
    (_, design) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const input = inputOf(design);
      const plan = design.motion.plan;
      for (const [animation, outAnimation] of [
        [UNKNOWN, UNKNOWN_OUT],
        [OWN.get(input.look.style ?? '') ?? '', UNKNOWN_OUT],
      ] as const) {
        const shown: LowerThirdLayer = {
          ...input,
          id: 'placeholder',
          animation,
          outAnimation,
          lines,
          shownAt: 0,
        };
        const cases = [
          [{ layer: shown, frozenAt: plan.in.ms - 1 }, 'in'],
          [{ layer: shown, frozenAt: plan.in.ms }, 'still'],
          [{ off: { layer: shown, at: 5000 }, frozenAt: 5000 + plan.out.ms - 1 }, 'out'],
        ] as const;
        for (const [props, phase] of cases) {
          const html = draw(props);
          expect(phaseOf(html), `${animation}/${outAnimation}: ${phase}`).toBe(phase);
          expect(html, `${animation}/${outAnimation}: ${phase}`).toContain(`data-lt-template="${design.id}"`);
          expect(html, `${animation}/${outAnimation}: ${phase}`).toContain(
            `data-lt-live-tier="${design.template.tier}"`,
          );
        }
        const gone = draw({ off: { layer: shown, at: 5000 }, frozenAt: 5000 + plan.out.ms });
        expect(gone, `${animation}/${outAnimation}: gone`).not.toContain('data-lt-');
      }
    },
  );
});
