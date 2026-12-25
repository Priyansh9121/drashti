import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CaptionPlace, CaptionsShown } from '../../../../shared/captions/captions';
import { type BackgroundLayer, type EngineState, initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import type { Size } from '../../../../shared/screens/scaling';
import type { StageState } from '../../../../shared/stage/stage-layouts';
import { endsInHeight } from './StageEndsIn';
import { StageScreen } from './StageScreen';

/*
 * alpha.28 (ui-output12's item 3, a28-open.md): live captions placed at the top of a stage screen start below a
 * video's last-seconds strip ("Video ends in 0:05"), which is drawn over everything along the top there. Before, they
 * sat at their own 4% edge under the strip (122 px on a 1080-line screen), their first line hidden. As the stage
 * message's banner (stage-top-strip.test.ts), they keep their own edge below the strip, so the strip's room is the
 * only change; with no strip, and at the bottom, they are where they always were. The stage screens give the captions
 * no screen root to measure (a root would also move the video caption clock's), so the room is handed to them.
 * Rendered without a page. Placeholder words only.
 */

const SCREENS: readonly Size[] = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
];

/** A layout with no boxes (its own branch), and the Standard stage screen (no layout). */
const STAGES: readonly { name: string; stage: StageState }[] = [
  {
    name: 'a layout',
    stage: { layout: { id: 'l', name: 'Placeholder layout', background: '#000000', boxes: [] } },
  },
  { name: 'the Standard stage screen', stage: { layout: null } },
];

const captions = (place: CaptionPlace): CaptionsShown => ({
  lines: ['Placeholder caption words'],
  language: 'gu',
  audience: false,
  size: 'medium',
  place,
});

/** Live captions at this place, and the background video 5 s from its end (held there) or none. */
function onStage(stage: StageState, place: CaptionPlace, ending: boolean): EngineState {
  const state = initialEngineState();
  const video = {
    kind: 'media',
    mediaId: 'placeholder-video',
    media: 'video',
    fit: 'fit',
    loop: false,
    startedAt: 0,
    pausedAtMs: 5000,
    durationMs: 10_000,
    shownAt: 0,
  } as unknown as BackgroundLayer;
  return {
    ...state,
    stage,
    captions: captions(place),
    layers: { ...state.layers, background: ending ? video : null },
  };
}

const drawn = (state: EngineState, canvas: Size) =>
  renderToStaticMarkup(createElement(StageScreen, { state, look: DEFAULT_LIVE_GROUP_LOOK, canvas }));

/** A number of pixels from an element's style in the markup, after its test id; null when the style has none. */
function styleOf(html: string, testId: string, property: string): number | null {
  const from = html.indexOf(`data-testid="${testId}"`);
  expect(from, `${testId} drawn`).toBeGreaterThanOrEqual(0);
  const tag = html.slice(from, html.indexOf('>', from));
  const found = new RegExp(`(?:^|[;"])${property}:\\s*([\\d.]+)(?:px)?`).exec(tag);
  return found ? Number(found[1]) : null;
}

describe('a stage screen’s top captions and a video’s last seconds along the top', () => {
  for (const { name, stage } of STAGES) {
    it.each(SCREENS)(
      `${name}: top captions start their edge below the strip at $width x $height`,
      (canvas) => {
        const edge = Math.round(canvas.height * 0.04);
        const html = drawn(onStage(stage, 'top', true), canvas);
        expect(html).toContain('data-testid="stage-ends-in"');
        expect(styleOf(html, 'captions', 'top'), 'below the strip').toBe(endsInHeight(canvas) + edge);
        expect(styleOf(html, 'captions', 'bottom')).toBeNull();
      },
    );

    it.each(SCREENS)(
      `${name}: with no strip, top captions keep their own edge at $width x $height`,
      (canvas) => {
        const html = drawn(onStage(stage, 'top', false), canvas);
        expect(html).not.toContain('data-testid="stage-ends-in"');
        expect(styleOf(html, 'captions', 'top')).toBe(Math.round(canvas.height * 0.04));
      },
    );

    it.each(SCREENS)(
      `${name}: bottom captions stay at the bottom, strip or none, at $width x $height`,
      (canvas) => {
        for (const ending of [true, false]) {
          const html = drawn(onStage(stage, 'bottom', ending), canvas);
          expect(styleOf(html, 'captions', 'bottom'), `ending ${String(ending)}`).toBe(
            Math.round(canvas.height * 0.04),
          );
          expect(styleOf(html, 'captions', 'top'), `ending ${String(ending)}`).toBeNull();
        }
      },
    );
  }

  it('with Stage off (the audience picture, no strip), top captions keep their own edge', () => {
    const html = drawn(onStage({ layout: null, off: true }, 'top', true), { width: 1920, height: 1080 });
    expect(html).toContain('data-testid="stage-audience-picture"');
    expect(html).not.toContain('data-testid="stage-ends-in"');
    expect(styleOf(html, 'captions', 'top')).toBe(43);
  });
});
