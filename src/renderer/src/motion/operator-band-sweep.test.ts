import { describe, expect, it } from 'vitest';
import {
  bandSweepLook,
  causeByChoice,
  choiceCause,
  pressedChoice,
  sweepOncePerChange,
  type ChoiceNode,
} from './operator-band-sweep';

/*
 * D-02 starts once for one Layout change (sc-opmo's finding 6: it started at 0, 3 and 122 ms in Bold, twice in Calm).
 * The writes one change makes, as the binding hears them: the preload's draw on <html> (data-arrangement, and in Lively
 * data-band-sweep's next turn, in one batch), the grid's own data-arrangement a commit later, and later draws that
 * change nothing on <html>. Each write is `drawn` with <html>'s look then, and a sweep follows it when the pointer
 * caused it (`sweeps`), over the blocks shown then.
 */
const html = (arrangement: string, appearance: string, bandSweep?: string) => ({
  arrangement,
  appearance,
  base: 'dark',
  windowLook: 'depth',
  ...(bandSweep ? { bandSweep } : {}),
});
type Look = ReturnType<typeof html>;
interface Write {
  look: Look;
  sweeps?: boolean;
  shown?: object[];
}

/** Each block's starts over a run of writes, from `first` (the look when the binding began). */
function starts(first: Look, writes: Write[], blocks: object[]): number[] {
  const gate = sweepOncePerChange<object>(bandSweepLook(first));
  const counts = new Map(blocks.map((block) => [block, 0]));
  for (const { look, sweeps = true, shown = blocks } of writes) {
    gate.drawn(bandSweepLook(look));
    if (!sweeps) {
      gate.passed();
      continue;
    }
    for (const block of shown)
      if (gate.due(block)) {
        gate.swept(block);
        counts.set(block, (counts.get(block) ?? 0) + 1);
      }
  }
  return blocks.map((block) => counts.get(block) ?? 0);
}

describe('D-02’s sweep, once for each change of look', () => {
  const night = html('night', 'black', 'b');
  const banded = html('console', 'own-band', 'a');

  it('starts once in Bold for the preload’s two writes, the grid’s and a draw that changes nothing', () => {
    expect(
      starts(night, [{ look: banded }, { look: banded }, { look: banded }, { look: banded }], [{}]),
    ).toEqual([1]);
  });

  it('starts each of Calm’s three blocks once, where the preload turns no sweep', () => {
    const calm = html('console', 'own-band');
    expect(starts(html('night', 'black'), [{ look: calm }, { look: calm }], [{}, {}, {}])).toEqual([1, 1, 1]);
  });

  it('starts again as the operator comes back to the band’s Layout by one that shows no band (the probe’s trials)', () => {
    const back = { look: html('console', 'own-band', 'a') };
    const away = { look: html('night', 'black', 'b'), shown: [] };
    expect(starts(night, [back, back, away, away, back, back, away, back, back], [{}])).toEqual([3]);
  });

  it('starts again after a change the keyboard made, which swept nothing', () => {
    expect(
      starts(banded, [{ look: night, sweeps: false }, { look: banded }, { look: banded }], [{}]),
    ).toEqual([1]);
  });

  it('starts nothing later for a change made where no sweep may start (the keyboard, Off or Reduced)', () => {
    expect(
      starts(night, [{ look: banded, sweeps: false }, { look: banded }, { look: banded }], [{}]),
    ).toEqual([0]);
    expect(
      starts(
        night,
        [{ look: banded, sweeps: false }, { look: banded }, { look: night }, { look: banded }],
        [{}],
      ),
    ).toEqual([2]);
  });

  it('starts for every kind of change: another Layout, appearance, base, window look or sweep turn', () => {
    const a = html('wide', 'own-band', 'a');
    const looks = [
      html('narrow', 'own-band', 'a'),
      a,
      html('wide', 'set-1', 'a'),
      { ...a, base: 'light' },
      { ...a, windowLook: 'flat' },
      html('wide', 'own-band', 'b'),
    ];
    expect(
      starts(
        a,
        looks.map((look) => ({ look })),
        [{}],
      ),
    ).toEqual([looks.length]);
  });

  it('starts nothing for draws that change nothing, and a block the change had not reached as it comes', () => {
    expect(starts(banded, [{ look: banded }, { look: banded }], [{}])).toEqual([0]);
    const [first, later] = [{}, {}];
    expect(
      starts(
        night,
        [
          { look: banded, shown: [first] },
          { look: banded, shown: [first, later] },
        ],
        [first, later],
      ),
    ).toEqual([1, 1]);
  });

  it('keeps every part of the look apart, and a missing one as empty', () => {
    expect(
      bandSweepLook({ arrangement: 'a', appearance: 'b', base: 'c', windowLook: 'd', bandSweep: 'e' }),
    ).toBe('a|b|c|d|e');
    expect(bandSweepLook({ arrangement: 'a|b' })).not.toBe(
      bandSweepLook({ arrangement: 'a', appearance: 'b' }),
    );
    expect(bandSweepLook({})).toBe('||||');
  });
});

/*
 * Whose change it was (the lead's design B, 16 Dec): a change is the pointer's only where <html> lands on the value a
 * pointer's press on a choice was to write, however late the write lands; any other change is not, and a press is
 * dropped by <html> landing elsewhere, by the next choice, or by its choice failing or its window closing.
 */
describe('D-02’s cause: the change the pressed choice was to write', () => {
  const away = html('night', 'black');
  const back = html('console', 'own-band');
  const onLayout = (layout: string, at: ReturnType<typeof html> = away) =>
    pressedChoice({ layout, appearance: null }, at);
  /** Each write's cause, as the binding hears them, after `press` (the choice pressed, if any). */
  function causes(
    press: ReturnType<typeof pressedChoice> | undefined,
    writes: ReturnType<typeof html>[],
  ): boolean[] {
    const by = causeByChoice(bandSweepLook(away));
    if (press !== undefined) by.pressed(press);
    return writes.map((w) => by.drawn(bandSweepLook(w), w));
  }

  it('a press on a Layout is to write that Layout, and on an appearance that appearance', () => {
    expect(onLayout('console')).toEqual({ key: 'arrangement', expect: 'console', from: 'night' });
    expect(pressedChoice({ layout: null, appearance: 'own-band' }, away)).toEqual({
      key: 'appearance',
      expect: 'own-band',
      from: 'black',
    });
  });

  it('a press on the chosen card, on Follow the computer or on a card with no value writes nothing it can be matched to', () => {
    expect(onLayout('night')).toBeNull();
    expect(pressedChoice({ layout: null, appearance: 'black' }, away)).toBeNull();
    expect(pressedChoice({ layout: null, appearance: 'follow' }, away)).toBeNull();
    expect(pressedChoice({ layout: '', appearance: null }, away)).toBeNull();
  });

  it('the write the press started is the pointer’s however late it lands, after any number of writes that change nothing', () => {
    // The grid's own data-arrangement and other draws first, <html> unchanged; then <html> lands on the pressed Layout.
    expect(causes(onLayout('console'), [away, away, away, back, back])).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
  });

  it('a press is used up once: the next change, even to the same value again, is not the pointer’s', () => {
    expect(causes(onLayout('console'), [back, away, back])).toEqual([true, false, false]);
  });

  it('a write no press started is never the pointer’s', () => {
    expect(causes(undefined, [back, away, back])).toEqual([false, false, false]);
  });

  it('<html> landing on another value drops the press, so a later write of the pressed value is not the pointer’s', () => {
    expect(causes(onLayout('console'), [html('wide', 'black'), back])).toEqual([false, false]);
  });

  it('a change of another part of the look keeps the press, and the Layout landing later is the pointer’s', () => {
    expect(
      causes(onLayout('console'), [
        { ...away, base: 'light' },
        { ...back, base: 'light' },
      ]),
    ).toEqual([false, true]);
  });

  it('the next choice replaces the press, a keyboard’s or one that writes nothing as much as a pointer’s', () => {
    const by = causeByChoice(bandSweepLook(away));
    by.pressed(onLayout('console'));
    by.pressed(null);
    expect(by.drawn(bandSweepLook(back), back)).toBe(false);
    // Pressed the night Layout, then the wide one: <html> landing on night is the first press's, now replaced.
    by.pressed(onLayout('night', back));
    by.pressed(onLayout('wide', back));
    expect(by.drawn(bandSweepLook(away), away)).toBe(false);
  });

  it('a choice that fails, or whose window closes, is dropped', () => {
    const by = causeByChoice(bandSweepLook(away));
    by.pressed(onLayout('console'));
    expect(by.pending()).toBe(true);
    by.dropped();
    expect(by.pending()).toBe(false);
    expect(by.drawn(bandSweepLook(back), back)).toBe(false);
  });
});

/*
 * A press is one write's, and only a while (sc-maxgpu's review of design B, the lead's fix, 16 Dec). The press is used up
 * by the write it lands on: every later write of that look is not the pointer's, so a draw that changes nothing minutes
 * later (the window shown again, the chip or Motion told) sweeps no block, and a block not shown as the write landed is
 * passed, never swept later. A press not landed within 3 s is dropped (a held write took 600 to 900 ms).
 */
describe('D-02’s cause: a press is used up once, and dropped 3 s on', () => {
  const away = html('night', 'black');
  const back = html('console', 'own-band');
  const onLayout = (layout: string) => pressedChoice({ layout, appearance: null }, away);

  it('a press is used up by the write it lands on: every later write of that same look is not the pointer’s', () => {
    const by = causeByChoice(bandSweepLook(away));
    by.pressed(onLayout('console'));
    expect([back, back, back].map((w) => by.drawn(bandSweepLook(w), w))).toEqual([true, false, false]);
  });

  it('a press not landed within 3 s is dropped: 2.9 s late is the pointer’s, 3.1 s late is not', () => {
    let now = 0;
    const by = causeByChoice(bandSweepLook(away), () => now);
    by.pressed(onLayout('console'));
    now = 2_900;
    expect(by.pending()).toBe(true);
    expect(by.drawn(bandSweepLook(back), back)).toBe(true);
    now = 0;
    const late = causeByChoice(bandSweepLook(away), () => now);
    late.pressed(onLayout('console'));
    now = 3_100;
    expect(late.pending()).toBe(false);
    expect(late.drawn(bandSweepLook(back), back)).toBe(false);
  });
});

/** An element as D-02's cause reads it: the selectors it is (each part of a list alone), its parent and attributes. */
class Part implements ChoiceNode {
  isConnected = true;
  textContent: string | null = null;
  constructor(
    readonly is: string[],
    readonly parent: Part | null = null,
    readonly attributes: Record<string, string> = {},
  ) {}
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
  closest(selector: string): Part | null {
    const parts = selector.split(',').map((part) => part.trim());
    return parts.some((part) => this.is.includes(part)) ? this : (this.parent?.closest(selector) ?? null);
  }
  querySelector(): Part | null {
    return null;
  }
}

/*
 * D-02 in the page, as operator-bindings.ts runs it: the choices pressed in the Appearance window (choiceCause), and at
 * each write on <html> the sweep over the blocks shown then, where the write is the pointer's, else passed.
 */
function page(first: Record<string, string>) {
  const data: Record<string, string | undefined> = { ...first };
  let now = 0;
  const cause = choiceCause(data, () => now);
  const gate = sweepOncePerChange<object>(bandSweepLook(data));
  const swept = new Map<object, number>();
  const dialog = new Part(['[data-testid="appearance-dialog"]']);
  const layout = (id: string) =>
    new Part(['[data-arrangement-choice]'], dialog, { 'data-arrangement-choice': id });
  const appearance = (id: string) =>
    new Part(['[data-testid="appearance-choice"][data-choice]'], dialog, { 'data-choice': id });
  return {
    cause,
    layout,
    appearance,
    elsewhere: new Part(['div'], dialog),
    words: (card: Part) => new Part(['span'], card),
    at: (ms: number) => {
      now = ms;
    },
    write: (look: Record<string, string>, shown: object[]) => {
      Object.assign(data, look);
      const drawn = bandSweepLook(data);
      gate.drawn(drawn);
      if (!cause.drawn(drawn)) {
        gate.passed();
        return;
      }
      for (const block of shown)
        if (gate.due(block)) {
          gate.swept(block);
          swept.set(block, (swept.get(block) ?? 0) + 1);
        }
    },
    swept: (block: object) => swept.get(block) ?? 0,
  };
}

describe('D-02 in the page: the press’s own ends', () => {
  const night = html('night', 'black', 'b');
  const banded = html('console', 'own-band', 'a');
  const MINUTES = 5 * 60_000;

  it('a Layout pressed sweeps as its write lands; a draw of that look minutes later (the window shown again, the chip, Motion) sweeps nothing, a block not shown as it landed included', () => {
    const p = page(night);
    const [shown, later] = [{}, {}];
    const card = p.layout('console');
    p.cause.pointerDown(card, 0);
    p.cause.pointerUp(p.words(card), false);
    p.at(900);
    p.write(banded, [shown]);
    // The grid's own data-arrangement, a commit later.
    p.write(banded, [shown]);
    p.at(MINUTES);
    p.write(banded, [shown, later]);
    expect([p.swept(shown), p.swept(later)]).toEqual([1, 0]);
  });

  it('a right-click on a card chooses nothing: the menu then choosing that appearance sweeps nothing', () => {
    const p = page(night);
    const block = {};
    const card = p.appearance('own-band');
    p.cause.pointerDown(card, 2);
    p.cause.pointerUp(card, false);
    p.at(400);
    p.write({ ...night, appearance: 'own-band' }, [block]);
    expect(p.swept(block)).toBe(0);
  });

  it('a press let go off its card, or cancelled, chooses nothing: the menu then choosing that Layout sweeps nothing', () => {
    for (const [off, cancelled] of [
      ['elsewhere', false],
      ['nowhere', false],
      ['card', true],
    ] as const) {
      const p = page(night);
      const block = {};
      const card = p.layout('console');
      p.cause.pointerDown(card, 0);
      p.cause.pointerUp(off === 'elsewhere' ? p.elsewhere : off === 'nowhere' ? null : card, cancelled);
      p.at(400);
      p.write(banded, [block]);
      expect(p.swept(block), `${off}${cancelled ? ', cancelled' : ''}`).toBe(0);
    }
  });

  it('a primary press let go on its card, on its words or not, sweeps as its write lands 900 ms later', () => {
    for (const on of ['words', 'card'] as const) {
      const p = page(night);
      const block = {};
      const card = p.layout('console');
      p.cause.pointerDown(on === 'words' ? p.words(card) : card, 0);
      p.cause.pointerUp(on === 'words' ? p.words(card) : card, false);
      p.at(900);
      p.write(banded, [block]);
      expect(p.swept(block), on).toBe(1);
    }
  });

  it('a press whose write has not landed 3 s on is dropped: that Layout written later sweeps nothing', () => {
    const p = page(night);
    const block = {};
    const card = p.layout('console');
    p.cause.pointerDown(card, 0);
    p.cause.pointerUp(card, false);
    p.at(3_100);
    p.write(banded, [block]);
    expect(p.swept(block)).toBe(0);
  });
});

/*
 * sc-review-2's L2 and L3 (SC-REVIEW-2-NIGHT.md, the lead's fix for alpha.29, 16 Dec): a card chooses as it is let go
 * on it (its click), so the press's write starts there, and its 3 s count with it; a press that chooses nothing (let go
 * off its card, or cancelled) leaves the press before it waiting for its own write.
 */
describe('D-02 in the page: the choice is made as the press is let go on its card', () => {
  const night = html('night', 'black', 'b');
  const banded = html('console', 'own-band', 'a');

  it('L2: a press held 2.2 s, its write landing 900 ms after it is let go, sweeps: the 3 s count from the release', () => {
    const p = page(night);
    const block = {};
    const card = p.layout('console');
    p.cause.pointerDown(card, 0);
    p.at(2_200);
    p.cause.pointerUp(card, false);
    p.at(3_100);
    p.write(banded, [block]);
    expect(p.swept(block)).toBe(1);
  });

  it('L2: a press held past 3 s while the page changes sweeps as its write lands; 3.1 s after the release it does not', () => {
    for (const [landed, sweeps] of [
      [3_900, 1],
      [6_700, 0],
    ] as const) {
      const p = page(night);
      const block = {};
      const card = p.layout('console');
      p.cause.pointerDown(card, 0);
      // The page changes under the held pointer (its hover, a clock): each change asks whether the press still waits.
      for (const at of [1_000, 3_200, 3_500]) {
        p.at(at);
        p.cause.changed();
      }
      p.at(3_600);
      p.cause.pointerUp(card, false);
      p.at(landed);
      p.cause.changed();
      p.write(banded, [block]);
      expect(p.swept(block), `landing at ${String(landed)} ms`).toBe(sweeps);
    }
  });

  it('L3: the same card pressed again while its write is pending, let go off it or cancelled, keeps the first press’s sweep', () => {
    for (const [off, cancelled] of [
      ['elsewhere', false],
      ['nowhere', false],
      ['card', true],
    ] as const) {
      const p = page(night);
      const block = {};
      const card = p.layout('console');
      p.cause.pointerDown(card, 0);
      p.cause.pointerUp(card, false);
      p.at(300);
      p.cause.pointerDown(card, 0);
      p.at(500);
      p.cause.pointerUp(off === 'elsewhere' ? p.elsewhere : off === 'nowhere' ? null : card, cancelled);
      p.at(900);
      p.write(banded, [block]);
      expect(p.swept(block), `${off}${cancelled ? ', cancelled' : ''}`).toBe(1);
    }
  });

  it('L3: another card pressed and let go off it keeps the first press’s sweep too, on its own 3 s from its own release', () => {
    for (const [landed, sweeps] of [
      [900, 1],
      [3_200, 0],
    ] as const) {
      const p = page(night);
      const block = {};
      const first = p.layout('console');
      p.cause.pointerDown(first, 0);
      p.at(100);
      p.cause.pointerUp(first, false);
      p.at(2_000);
      const other = p.appearance('black-band');
      p.cause.pointerDown(p.words(other), 0);
      p.at(2_500);
      p.cause.pointerUp(p.elsewhere, false);
      p.at(landed);
      p.write(banded, [block]);
      expect(p.swept(block), `landing at ${String(landed)} ms`).toBe(sweeps);
    }
  });

  it('a second press let go on its card is the choice: the first press’s write landing then is not the pointer’s', () => {
    const p = page(night);
    const block = {};
    const first = p.layout('console');
    p.cause.pointerDown(first, 0);
    p.cause.pointerUp(first, false);
    p.at(300);
    const other = p.layout('stack');
    p.cause.pointerDown(other, 0);
    p.cause.pointerUp(other, false);
    p.at(900);
    p.write(banded, [block]);
    expect(p.swept(block)).toBe(0);
  });
});
