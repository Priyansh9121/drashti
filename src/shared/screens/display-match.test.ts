import { describe, expect, it } from 'vitest';
import { describeDisplay, matchDisplays, seenAs } from './display-match';
import type { DisplayInfo, DisplayKey } from './screens';

function display(id: number, label: string, w: number, h: number, x = 0, y = 0): DisplayInfo {
  const key: DisplayKey = { id, label, pixelWidth: w, pixelHeight: h, x, y, internal: false };
  return {
    id,
    label,
    bounds: { x, y, width: w, height: h },
    workArea: { x, y, width: w, height: h },
    scaleFactor: 1,
    pixelWidth: w,
    pixelHeight: h,
    refreshHz: 60,
    rotation: 0,
    internal: false,
    primary: id === 1,
    key,
  };
}
const saved = (screenId: string, d: DisplayInfo, overrides: Partial<DisplayKey> = {}) => ({
  screenId,
  key: { ...d.key, ...overrides },
});

describe('matchDisplays', () => {
  const laptop = display(1, 'Built-in', 2880, 1800);
  const hall = display(2, 'Hall TV', 1920, 1080, 1440, 0);
  const stage = display(3, 'Stage TV', 1920, 1080, 3360, 0);

  it('matches by id and size', () => {
    const m = matchDisplays([saved('a', hall), saved('b', stage)], [laptop, hall, stage]);
    expect([...m]).toEqual([
      ['a', 2],
      ['b', 3],
    ]);
  });

  it('falls back to the label when the id changed', () => {
    const m = matchDisplays(
      [saved('a', hall, { id: 77 })],
      [laptop, display(8, 'Hall TV', 1920, 1080, 1440, 0)],
    );
    expect(m.get('a')).toBe(8);
  });

  it('uses the position for unlabelled displays of the same size', () => {
    const left = display(10, '', 1920, 1080, 0, 0);
    const right = display(11, '', 1920, 1080, 1920, 0);
    const m = matchDisplays([saved('r', right, { id: 99 }), saved('l', left, { id: 98 })], [left, right]);
    expect(m.get('r')).toBe(11);
    expect(m.get('l')).toBe(10);
  });

  it('never one known to be another by its name, size or place: moved up to the screen’s, it is not the screen’s', () => {
    // The hall's projector is pulled out, and the computer moves the display beside it up to where it was.
    for (const label of ['Stage TV', '', hall.label]) {
      const beside = display(3, label, 1920, 1080, 1440, 0);
      const known = { ...saved('a', hall), not: new Set([seenAs(beside)]) };
      expect(matchDisplays([known], [laptop, beside]).get('a')).toBeNull();
      // Not known, it is a new one there: a converter, a new projector.
      expect(matchDisplays([saved('a', hall)], [laptop, beside]).get('a')).toBe(3);
    }
  });

  it('finds a monitor whose resolution changed by its label', () => {
    const m = matchDisplays(
      [saved('a', hall, { id: 5 })],
      [laptop, display(6, 'Hall TV', 1280, 720, 1440, 0)],
    );
    expect(m.get('a')).toBe(6);
  });

  it('two of one name, one of them there with a new id: the screen whose place it has, not the first asked', () => {
    const one = display(2, 'Projector', 1920, 1080, 1440, 0);
    const two = display(3, 'Projector', 1920, 1080, 3360, 0);
    for (const [w, h] of [
      [1920, 1080],
      [1280, 720],
    ] as const) {
      const back = display(9, 'Projector', w, h, 3360, 0);
      for (const asked of [
        [saved('one', one), saved('two', two)],
        [saved('two', two), saved('one', one)],
      ]) {
        const m = matchDisplays(asked, [laptop, back]);
        expect([m.get('one'), m.get('two')]).toEqual([null, 9]);
      }
    }
  });

  it('reports a missing display as null', () => {
    const m = matchDisplays([saved('a', hall), saved('b', stage)], [laptop, hall]);
    expect(m.get('a')).toBe(2);
    expect(m.get('b')).toBeNull();
  });

  it('never gives one display to two screens', () => {
    const m = matchDisplays([saved('a', hall), saved('b', hall)], [laptop, hall]);
    expect([m.get('a'), m.get('b')]).toEqual([2, null]);
  });

  // x53 (the owner's Q60-31 bug hunt, x52's D2): a display that gives no name and no serial number (some cheap
  // projectors, HDMI converters, extenders) changing its resolution: its id holds, as a named display's name does.
  it('keeps a display with no name whose resolution changed by its id: never a new screen for it', () => {
    const projector = display(900, '', 1920, 1080, 1440, 0);
    const m = matchDisplays([saved('hall', projector)], [laptop, display(900, '', 1280, 720, 1440, 0)]);
    expect(m.get('hall')).toBe(900);
  });

  it('two projectors of one model with one name, both at another resolution: each keeps its own by its id', () => {
    const a = display(900, 'PJ', 1920, 1080, 1440, 0);
    const b = display(901, 'PJ', 1920, 1080, 3360, 0);
    const m = matchDisplays(
      [saved('left', a), saved('right', b)],
      [laptop, display(901, 'PJ', 1280, 720, 3360, 0), display(900, 'PJ', 1280, 720, 1440, 0)],
    );
    expect([m.get('left'), m.get('right')]).toEqual([900, 901]);
  });

  it('never gives a screen another display on its old id: a different name there, or a different identity', () => {
    const hallTv = display(900, 'Hall TV', 1920, 1080, 1440, 0);
    expect(
      matchDisplays([saved('hall', hallTv)], [laptop, display(900, 'Stage TV', 1280, 720)]).get('hall'),
    ).toBeNull();
    const known = {
      ...display(900, '', 1920, 1080),
      key: { ...display(900, '', 1920, 1080).key, hardwareId: 'edid:a:b:n1' },
    };
    const other = {
      ...display(900, '', 1280, 720),
      key: { ...display(900, '', 1280, 720).key, hardwareId: 'edid:a:b:n2' },
    };
    expect(matchDisplays([saved('hall', known)], [laptop, other]).get('hall')).toBeNull();
  });

  it('does not guess between two equally good displays', () => {
    const tv1 = display(21, 'TV', 1920, 1080, 0, 0);
    const tv2 = display(22, 'TV', 1920, 1080, 1920, 0);
    const m = matchDisplays([saved('a', tv1, { id: 5, x: 500 })], [tv1, tv2]);
    expect(m.get('a')).toBeNull();
  });

  // Session 55: a display's own identity (its maker, model and serial number) finds it wherever it is plugged in.
  describe('by the display’s own identity', () => {
    const projector = (id: number, hardwareId: string | null, x: number) => {
      const d = display(id, 'EPSON PJ', 1920, 1080, x, 0);
      return { ...d, key: { ...d.key, hardwareId } };
    };

    it('two projectors of one model swapped between ports: each screen follows its own projector', () => {
      // Saved: A on display 5 at 1440, B on display 6 at 3360. Now A is on the port B was on, and B on A's.
      const a = projector(5, 'edid:4c2d:1234:n1111', 1440);
      const b = projector(6, 'edid:4c2d:1234:n2222', 3360);
      const nowA = projector(6, 'edid:4c2d:1234:n1111', 3360);
      const nowB = projector(5, 'edid:4c2d:1234:n2222', 1440);
      const m = matchDisplays([saved('hall', a), saved('stage', b)], [laptop, nowB, nowA]);
      expect(m.get('hall')).toBe(6);
      expect(m.get('stage')).toBe(5);
    });

    it('another port and a new id after a restart: found by its identity alone', () => {
      const a = projector(5, 'edid:4c2d:1234:n1111', 1440);
      const m = matchDisplays([saved('hall', a)], [laptop, projector(77, 'edid:4c2d:1234:n1111', 3360)]);
      expect(m.get('hall')).toBe(77);
    });

    it('a display known to be another is never taken for it, however alike (same id, label, size and place)', () => {
      const a = projector(5, 'edid:4c2d:1234:n1111', 1440);
      const m = matchDisplays([saved('hall', a)], [laptop, projector(5, 'edid:4c2d:1234:n9999', 1440)]);
      expect(m.get('hall')).toBeNull();
    });

    it('without an identity on one side (no serial number, not read yet, a key saved before), as before', () => {
      const old = projector(5, null, 1440);
      expect(
        matchDisplays([saved('hall', old)], [laptop, projector(5, 'edid:4c2d:1234:n1111', 1440)]).get('hall'),
      ).toBe(5);
      const known = projector(5, 'edid:4c2d:1234:n1111', 1440);
      expect(matchDisplays([saved('hall', known)], [laptop, projector(9, null, 1440)]).get('hall')).toBe(9);
    });
  });

  it('describes a display for the UI', () => {
    expect(describeDisplay({ ...hall, refreshHz: 59.94 })).toBe('Hall TV · 1920 × 1080 · 59.94 Hz');
    expect(describeDisplay(display(4, '', 1280, 720))).toBe('Display 4 · 1280 × 720 · 60 Hz');
  });
});
