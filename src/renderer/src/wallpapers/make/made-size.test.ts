import { describe, expect, it } from 'vitest';
import type { DisplayInfo, ScreenGroupConfig, ScreensSnapshot } from '../../../../shared/screens/screens';
import { madeSize } from './made-size';

const screens = (
  ...of: { width: number; height: number; role: 'audience' | 'stage' }[]
): Pick<ScreensSnapshot, 'groups' | 'displays' | 'status'> => ({
  groups: of.map(
    (s, i) => ({ role: s.role, screens: [{ id: `s${String(i)}` }] }) as unknown as ScreenGroupConfig,
  ),
  displays: of.map(
    (s, i) => ({ id: i, pixelWidth: s.width, pixelHeight: s.height }) as unknown as DisplayInfo,
  ),
  status: of.map((_, i) => ({ screenId: `s${String(i)}`, state: 'showing', displayId: i })),
});

describe('the size a background is made in', () => {
  it('is the sharpest audience screen’s, never a stage screen’s', () => {
    expect(
      madeSize(
        screens(
          { width: 1920, height: 1080, role: 'audience' },
          { width: 2560, height: 1440, role: 'audience' },
          { width: 3840, height: 2160, role: 'stage' },
        ),
      ),
    ).toEqual({ width: 2560, height: 1440 });
  });

  it('is 1080 lines at least and 3840 × 2160 at most', () => {
    expect(madeSize(null)).toEqual({ width: 1920, height: 1080 });
    expect(madeSize(screens({ width: 1280, height: 720, role: 'audience' }))).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(madeSize(screens({ width: 5120, height: 2880, role: 'audience' }))).toEqual({
      width: 3840,
      height: 2160,
    });
  });

  it('keeps a wide wall’s shape, and a slide’s own', () => {
    expect(madeSize(screens({ width: 3840, height: 1080, role: 'audience' }))).toEqual({
      width: 3840,
      height: 1080,
    });
    expect(
      madeSize(screens({ width: 3840, height: 2160, role: 'audience' }), { width: 1024, height: 768 }),
    ).toEqual({ width: 2880, height: 2160 });
  });
});
