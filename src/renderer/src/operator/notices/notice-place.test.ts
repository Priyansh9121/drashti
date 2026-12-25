import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitInTool31, inTool31 } from './notice-place';

/**
 * Pro Mode's notices' place (alpha.31, the owner's walk: at 1440 × 831 the status cards filled it, the import's messages
 * stood over its top edge, out of sight or cut through, and never lay on each other). Card heights as they are drawn: a
 * message of one line 30 px, a status card 30, the screens' line 24.
 */
const LINE = 30;
const COUNT = 28;
const UNDER = 8;
const CARDS = [30, 24, 30];
const at = (slot: number, front: number, count: number, cards: readonly number[] = CARDS) =>
  inTool31({ slot, under: UNDER, front, count, cards });

describe('the height and order of the notices in the tool slot', () => {
  it('is all that stands there, whole, wherever that leaves the open tool 72 px under its header', () => {
    expect(at(266, LINE, COUNT)).toEqual({ height: 162, frontFirst: false, folds: true });
    expect(at(242, LINE, 0)).toEqual({ height: 138, frontFirst: false, folds: true });
    // With none it was 295 px: messages never lay on each other over two status cards.
    expect(at(295, LINE, COUNT, [30, 30])).toEqual({ height: 134, frontFirst: false, folds: true });
    // The status cards alone, none cut through.
    expect(at(231, 0, 0)).toEqual({ height: 104, frontFirst: false, folds: true });
  });

  it('is the usual most, as before, where less than that is wanted', () => {
    expect(at(231, LINE, COUNT, []).height).toBe(92);
    expect(at(140, LINE, COUNT, []).height).toBe(72);
  });

  it('has the front message first where not all goes in, with how many wait, and only whole cards over it', () => {
    // With a tool open the walk's slot was 231 px: the place was 92 px, and the message out of sight. All of it whole left
    // the tool 37 px.
    expect(at(231, LINE, COUNT)).toEqual({ height: 124, frontFirst: true, folds: true });
    expect(at(231, LINE, 0)).toEqual({ height: 100, frontFirst: true, folds: true });
    // 152 px of room: the message and "2 more"; alone, with one card.
    expect(at(184, LINE, COUNT)).toEqual({ height: 66, frontFirst: true, folds: true });
    expect(at(184, LINE, 0)).toEqual({ height: 72, frontFirst: true, folds: true });
    // 72 px: the message and "2 more" alone.
    expect(at(104, LINE, COUNT)).toEqual({ height: 66, frontFirst: true, folds: true });
  });

  it('is the front message alone in the shortest window, never folded where “2 more” would be out of sight', () => {
    expect(at(76, LINE, COUNT)).toEqual({ height: 38, frontFirst: true, folds: false });
    expect(at(76, LINE, 0)).toEqual({ height: 38, frontFirst: true, folds: true });
  });

  it('leaves the status cards at its end under a message too long for the usual most: a warning keeps its OK', () => {
    expect(at(184, 140, 0, [30])).toEqual({ height: 152, frontFirst: false, folds: false });
  });

  it('has a long message first too where a whole status card goes over it, and in the shortest window', () => {
    expect(at(231, 126, 0)).toEqual({ height: 168, frontFirst: true, folds: true });
    // Though the message alone would leave the tool its 72 px: the card may be a warning, with its OK.
    expect(at(240, 126, 0, [30, 30])).toEqual({ height: 168, frontFirst: true, folds: true });
    expect(at(76, 126, 0)).toMatchObject({ height: 44, frontFirst: true });
  });

  it('never takes the open tool its header, nor cuts a card or a short message through, in a slot of any height', () => {
    for (let slot = 76; slot <= 420; slot++)
      for (const cards of [[], [30], [24, 30], CARDS, [30, 30, 54, 24, 30]])
        for (const [front, count] of [
          [0, 0],
          [LINE, 0],
          [LINE, COUNT],
          [46, COUNT],
        ] as const) {
          const { height, frontFirst } = at(slot, front, count, cards);
          const where = JSON.stringify({ slot, cards, front, count, height });
          const room = Math.max(44, slot - 32);
          expect(height, where).toBeLessThanOrEqual(room);
          // A longer message than the usual most is the case before this one.
          const usual = Math.min(room, Math.max(72, slot * 0.4));
          if (UNDER + front > usual) continue;
          // The tool keeps its 72 px, but for the usual most, as before, and for the message with how many wait.
          expect(height, where).toBeLessThanOrEqual(Math.max(usual, room - 72, UNDER + front + count));
          // Each one's foot and top, from the place's end up.
          const drawn: [number, number][] = [];
          let foot = UNDER;
          const add = (tall: number, over: number) => {
            drawn.push([foot, foot + tall]);
            foot += tall + over;
          };
          if (frontFirst) add(front, count || 4);
          for (const card of cards) add(card, 4);
          if (!frontFirst && front > 0) add(front, count || 4);
          for (const [from, to] of drawn) expect(from >= height || to <= height, where).toBe(true);
          if (front > 0) expect(drawn[frontFirst ? 0 : cards.length]?.[1], where).toBeLessThanOrEqual(height);
        }
  });
});

describe('the status card about the hall itself (a screen computer offline, a mirrored screen)', () => {
  /** The hall's card is 30 px, and the last. */
  const withHall = (slot: number, front: number, count: number, cards: readonly number[] = CARDS) =>
    inTool31({ slot, under: UNDER, front, count, cards, hall: true });

  it('wins over a message, long or short, where only one of them goes in: the smallest window over an open tool', () => {
    for (const [front, count] of [
      [LINE, 0],
      [LINE, COUNT],
      [126, 0],
      [222, COUNT],
    ] as const) {
      expect(withHall(76, front, count)).toEqual({ height: 38, frontFirst: false, folds: false });
      // No other card does.
      expect(at(76, front, count).frontFirst).toBe(true);
    }
  });

  it('stands whole over the front message where both go in, though the tool keeps a little less', () => {
    // 1024 × 645 with a tool open and four messages: 66 px without it, and no status card in sight.
    expect(withHall(184, LINE, COUNT)).toEqual({ height: 96, frontFirst: true, folds: true });
    expect(at(184, LINE, COUNT).height).toBe(66);
  });

  it('is whole in a slot of any height, whatever stands there, and never takes the open tool its header', () => {
    for (let slot = 76; slot <= 420; slot++)
      for (const cards of [[30], CARDS, [30, 30, 54, 24, 30]])
        for (const [front, count] of [
          [0, 0],
          [LINE, 0],
          [LINE, COUNT],
          [126, 0],
          [222, COUNT],
        ] as const) {
          const { height, frontFirst, folds } = withHall(slot, front, count, cards);
          const where = JSON.stringify({ slot, cards, front, count, height, frontFirst });
          expect(height, where).toBeLessThanOrEqual(Math.max(44, slot - 32));
          const foot = frontFirst ? UNDER + front + (folds && count > 0 ? count : 4) : UNDER;
          expect(foot + 30, where).toBeLessThanOrEqual(height);
        }
  });
});

describe('a status card that comes while a long message stands there', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A stand-in for the place at 1024 × 645 with no tool open, a slot of 222 px, and what stands in it. */
  const slotOf = (clientHeight: number) => {
    const holds = { front: 0, cards: [] as number[], hall: -1 };
    const marks = new Set<string>();
    const box = (height: number, nth = -1) => ({
      height,
      offsetHeight: height,
      hasAttribute: (name: string) => name === 'data-hall31' && nth >= 0 && nth === holds.hall,
    });
    let front = box(0);
    vi.stubGlobal('getComputedStyle', (part: { height?: number }) => ({
      height: `${String(part.height ?? 0)}px`,
      paddingBottom: `${String(UNDER)}px`,
      getPropertyValue: () => '28px',
    }));
    const place = {
      scrollTop: 0,
      style: { maxHeight: '' },
      parentElement: { clientHeight },
      firstElementChild: { hasAttribute: () => false },
      hasAttribute: (name: string) => marks.has(name),
      toggleAttribute: (name: string, on: boolean) => (on ? marks.add(name) : marks.delete(name)),
      querySelector: () => (holds.front > 0 ? front : null),
      querySelectorAll: () => holds.cards.map((height, nth) => box(height, nth)),
    };
    return {
      place,
      /** `tall` px of message, a new one, and the status cards, the `hall`th of them about the hall itself. */
      stands: (tall: number, cards: number[], hall = -1) => {
        if (tall !== holds.front) front = box(tall);
        Object.assign(holds, { front: tall, cards, hall });
        fitInTool31(place as unknown as HTMLElement);
        return place.scrollTop;
      },
    };
  };

  it('is brought into sight with its button, though the message was shown from its start (scheduled-backups :210)', () => {
    const { place, stands } = slotOf(222);
    // “Library backed up to …”: 222 px in 190, its first words and its Dismiss in sight.
    expect(stands(222, [])).toBe(-40);
    // The browser keeps the words where they are as the warning comes under them.
    place.scrollTop = -90;
    expect(stands(222, [46])).toBe(0);
    // Read on by hand, it stays there; until one more comes.
    place.scrollTop = -60;
    expect(stands(222, [46])).toBe(-60);
    expect(stands(222, [46, 30])).toBe(0);
  });

  it('is the hall’s own in the smallest window over an open tool, wherever it stands among the others, while it is so', () => {
    const { place, stands } = slotOf(76);
    // The message, from its start. Stage off and an import's line come, and stay out of sight.
    expect(stands(222, [])).toBe(-186);
    expect(stands(222, [30, 24])).toBe(-186);
    // “Placeholder hall 2” offline, a line taller: it alone is what the place shows.
    expect(stands(222, [30, 34, 24], 1)).toBe(0);
    expect(place.style.maxHeight).toBe('42px');
    // Back online: the message is there again, from its start.
    expect(stands(222, [30, 24])).toBe(-186);
    expect(place.style.maxHeight).toBe('44px');
  });

  it('stays in sight as the message comes after it, and gives the end back to the message as it goes', () => {
    const { stands } = slotOf(222);
    expect(stands(0, [46])).toBe(0);
    expect(stands(222, [46])).toBe(0);
    expect(stands(222, [])).toBe(-40);
  });
});
