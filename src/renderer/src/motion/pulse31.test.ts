import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../../shared/contrast';
import { pressStands31, type Pressed31 } from './press31';
import { confirms31, PULSE31, ringColour31 } from './pulse31';

describe('the ring that says the work is done (the owner’s nine rules, 1)', () => {
  it('goes out for work that has ended well, in the app’s own words, and for nothing else', () => {
    for (const said of [
      'Added “Placeholder kirtan” to “Placeholder list”',
      'Saved “Placeholder layout”',
      'Undone: Removed “Placeholder kirtan”',
      'Made the slide “Placeholder”',
    ])
      expect(confirms31(said), said).toBe(true);
    for (const said of [
      'Removed “Placeholder”',
      'Moved “Placeholder” up',
      'Deleted 3 playlists',
      'Could not add',
    ])
      expect(confirms31(said), said).toBe(false);
  });

  it('is seen: 2 to 3 px thick, 12 to 16 px out, and over in under half a second', () => {
    expect(PULSE31.line).toBeGreaterThanOrEqual(2);
    expect(PULSE31.line).toBeLessThanOrEqual(3);
    expect(PULSE31.out).toBeGreaterThanOrEqual(12);
    expect(PULSE31.out).toBeLessThanOrEqual(16);
    expect(PULSE31.duration).toBeLessThan(500);
  });

  it('is the button’s own colour: its face where that stands out, else its edge, else its words', () => {
    const [dark, light] = [[20, 24, 40] as const, [246, 246, 250] as const];
    const gold = [232, 180, 60, 1] as const;
    const grey = [34, 38, 56, 1] as const;
    const white = [240, 240, 245, 1] as const;
    expect(ringColour31([gold, grey, white], [dark])).toBe('#e8b43c');
    expect(ringColour31([grey, [0, 0, 0, 0], white], [dark])).toBe('#f0f0f5');
    // Pale on a pale window: never a ring nobody sees where one of its colours is seen.
    const ring = ringColour31(
      [
        [250, 250, 252, 1],
        [190, 192, 200, 1],
        [30, 34, 60, 1],
      ],
      [light],
    );
    expect(contrastRatio(ring ?? '#fff', '#f6f6fa')).toBeGreaterThan(3);
    expect(ringColour31([[0, 0, 0, 0]], [dark])).toBeNull();
  });
});

describe('where what was pressed stands once its work is done', () => {
  const control = (there: boolean, left: number) =>
    ({
      isConnected: there,
      checkVisibility: () => there,
      getBoundingClientRect: () => ({ left, top: 0, width: 80, height: 32 }),
    }) as unknown as HTMLElement;
  const press = (at: HTMLElement, over: Element | null, home: Pressed31 | null): Pressed31 =>
    ({ control: at, over, home, at: 0 }) as unknown as Pressed31;
  const closed = { isConnected: false } as Element;
  const open = { isConnected: true } as Element;

  it('is the button itself while it is there, and what opened its dialog once that has closed', () => {
    const opener = press(control(true, 5), null, null);
    expect(pressStands31(press(control(true, 40), open, opener))?.box.left).toBe(40);
    expect(pressStands31(press(control(false, 40), closed, opener))?.box.left).toBe(5);
  });

  it('is nowhere while a dialog is still over what opened it, and where nothing of it is left', () => {
    const opener = press(control(true, 5), null, null);
    expect(pressStands31(press(control(false, 40), open, opener))).toBeNull();
    expect(pressStands31(press(control(false, 40), null, null))).toBeNull();
  });
});
