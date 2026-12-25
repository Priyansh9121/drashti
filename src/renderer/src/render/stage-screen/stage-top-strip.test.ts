import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type BackgroundLayer, type EngineState, initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import type { Size } from '../../../../shared/screens/scaling';
import { endsInHeight } from './StageEndsIn';
import { StageScreen } from './StageScreen';

/*
 * alpha.27 (ui-output12): on a stage screen whose layout has no message box, the stage message's banner across the top
 * starts below a video's last-seconds strip ("Video ends in 0:05"), which is drawn over everything there: before, the
 * banner sat 48 px from the top under the 121 px strip, its first line of words hidden. Rendered without a page.
 */

const SCREENS: readonly Size[] = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
];

/** A layout without a message box, a stage message up, and the background video 5 s from its end (held there). */
function ending(withVideo: boolean): EngineState {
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
    stage: { layout: { id: 'l', name: 'Placeholder layout', background: '#000000', boxes: [] } },
    stageMessage: 'Placeholder words for the people on the stage',
    layers: { ...state.layers, background: withVideo ? video : null },
  };
}

const drawn = (state: EngineState, canvas: Size) =>
  renderToStaticMarkup(createElement(StageScreen, { state, look: DEFAULT_LIVE_GROUP_LOOK, canvas }));

/** A number of pixels from an element's style in the markup, after its test id. */
function styleOf(html: string, testId: string, property: string): number {
  const from = html.indexOf(`data-testid="${testId}"`);
  expect(from, `${testId} drawn`).toBeGreaterThanOrEqual(0);
  const tag = html.slice(from, html.indexOf('>', from));
  const found = new RegExp(`(?:^|[;"])${property}:\\s*([\\d.]+)(?:px)?`).exec(tag);
  expect(found, `${property} of ${testId}`).not.toBeNull();
  return Number(found?.[1]);
}

describe('a stage screen’s banner and a video’s last seconds along the top', () => {
  it.each(SCREENS)('the banner starts below the strip at $width x $height, all its words seen', (canvas) => {
    const k = canvas.height / 1080;
    const html = drawn(ending(true), canvas);
    // The strip as drawn: one line of its words and its padding, no taller than the room kept for it.
    const size = styleOf(html, 'stage-ends-in', 'font-size');
    const strip = size * 1.2 + 2 * Math.round(size * 0.2);
    expect(strip).toBeLessThanOrEqual(endsInHeight(canvas));
    expect(endsInHeight(canvas) - strip).toBeLessThan(1);
    // The banner its margin below it, and no taller than the screen left under it.
    const top = styleOf(html, 'stage-message-banner', 'top');
    expect(top).toBeCloseTo(endsInHeight(canvas) + 48 * k, 5);
    expect(styleOf(html, 'stage-message-banner', 'max-height')).toBeCloseTo(
      canvas.height - 96 * k - endsInHeight(canvas),
      5,
    );
  });

  it('keeps the banner at its own margin with no video ending', () => {
    const html = drawn(ending(false), { width: 1920, height: 1080 });
    expect(html).not.toContain('data-testid="stage-ends-in"');
    expect(styleOf(html, 'stage-message-banner', 'top')).toBe(48);
    expect(styleOf(html, 'stage-message-banner', 'max-height')).toBe(1080 - 96);
  });
});
