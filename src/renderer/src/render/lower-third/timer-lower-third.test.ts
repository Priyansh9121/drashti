import { describe, expect, it } from 'vitest';
import { timerClearOfLowerThird } from '../timer/AudienceTimer';

/*
 * alpha.27 (ui-output12, the A wave): a timer for the audience in a bottom corner was drawn over a lower third on air on
 * its side (the timer 5% up, the lower third 8% up and two or three lines tall: a timer bottom left covered the name of
 * a lower third on the left, its usual place). Now it sits just above the lower third while that is on air there.
 * Nothing else moves: a timer full screen, in a top corner, in a bottom corner the lower third does not reach, or with
 * no lower third on air stays exactly where it was.
 *
 * Spans in canvas pixels: left and right across, bottom and top up from the canvas's bottom edge.
 */

const HD = { width: 1920, height: 1080 };
const SD = { width: 1024, height: 768 };
const gapOf = (canvas: { height: number }) => Math.round(canvas.height * 0.02);

/** A timer's box at its own place in a bottom corner, 5% in and 5% up. */
function corner(
  canvas: { width: number; height: number },
  side: 'left' | 'right',
  width: number,
  height: number,
) {
  const left = side === 'left' ? canvas.width * 0.05 : canvas.width * 0.95 - width;
  const bottom = canvas.height * 0.05;
  return { left, right: left + width, bottom, top: bottom + height };
}

/** A lower third's band: its own height up (8% by default), so many pixels tall and across. */
function band(canvas: { width: number; height: number }, left: number, right: number, height: number) {
  const bottom = canvas.height * 0.08;
  return { left, right, bottom, top: bottom + height };
}

describe('a timer in a bottom corner and a lower third on air', () => {
  it('sits just above a lower third on its side, at 1080 lines and on a 4:3 screen', () => {
    // The default lower third: on the left, 5% in, two lines of 5% type.
    const hdBand = band(HD, 96, 900, 150);
    expect(timerClearOfLowerThird('bottom-left', corner(HD, 'left', 300, 120), hdBand, gapOf(HD))).toBe(
      hdBand.top + gapOf(HD),
    );
    const sdBand = band(SD, 51, 600, 107);
    expect(timerClearOfLowerThird('bottom-left', corner(SD, 'left', 200, 85), sdBand, gapOf(SD))).toBe(
      sdBand.top + gapOf(SD),
    );
    // One across the whole width reaches both corners.
    const wide = band(HD, 0, HD.width, 150);
    expect(timerClearOfLowerThird('bottom-right', corner(HD, 'right', 300, 120), wide, gapOf(HD))).toBe(
      wide.top + gapOf(HD),
    );
  });

  it('stays where it is in the other bottom corner, which the lower third does not reach', () => {
    expect(
      timerClearOfLowerThird(
        'bottom-right',
        corner(HD, 'right', 300, 120),
        band(HD, 96, 900, 150),
        gapOf(HD),
      ),
    ).toBeNull();
    expect(
      timerClearOfLowerThird('bottom-right', corner(SD, 'right', 200, 85), band(SD, 51, 600, 107), gapOf(SD)),
    ).toBeNull();
  });

  it('stays where it is with no lower third on air', () => {
    expect(timerClearOfLowerThird('bottom-left', corner(HD, 'left', 300, 120), null, gapOf(HD))).toBeNull();
    expect(timerClearOfLowerThird('bottom-left', corner(SD, 'left', 200, 85), null, gapOf(SD))).toBeNull();
  });

  it('stays where it is full screen and in a top corner, whatever is on air', () => {
    const across = band(HD, 0, HD.width, 150);
    const box = corner(HD, 'left', 300, 120);
    expect(timerClearOfLowerThird('full', box, across, gapOf(HD))).toBeNull();
    expect(timerClearOfLowerThird('top-left', box, across, gapOf(HD))).toBeNull();
    expect(timerClearOfLowerThird('top-right', box, across, gapOf(HD))).toBeNull();
  });

  it('stays where it is when already clear: a lower third set higher than it, or one it is already above', () => {
    const box = corner(HD, 'left', 300, 120);
    // A lower third set at 30% up: the timer (54 to 174 px up) is under it.
    expect(
      timerClearOfLowerThird('bottom-left', box, { left: 96, right: 900, bottom: 324, top: 474 }, 22),
    ).toBeNull();
    // A timer lifted over the messages' band, above a lower third at its own height.
    const lifted = { ...box, bottom: 300, top: 420 };
    expect(timerClearOfLowerThird('bottom-left', lifted, band(HD, 96, 900, 150), 22)).toBeNull();
  });
});
