import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVED_APPEARANCES_30 } from '../../../../shared/appearance/approved-appearance30';
import { SWITCH_STOPS } from '../../../../shared/appearance/switch-stops';
import { contrastRatio } from '../../../../shared/contrast';
import { crossDay, drawnBack, knobWay } from './day-crossing';
import { beadStand, standAt, standing } from './day-look';

/*
 * The sun switch's crossing: the colours are chosen once, at the press; what the light has not reached is drawn back so
 * that every word is as plain as before; a second press turns it round; and what goes live finds everything done. How it
 * looks is seen in tests/e2e/a31-sun-switch.spec.ts.
 */
let may = true;
vi.mock('../../motion/showpiece31', () => ({ showpiece31: () => may }));
vi.mock('../fold', () => ({ seenOf: (part: Part) => part.getBoundingClientRect() }));

let frames: ((at: number) => void)[] = [];
let moves: Move[] = [];
let looksUp: (() => void)[] = [];
let over: Part[] = [];
let clock = 0;

class Move {
  ends: () => void = () => undefined;
  finished = new Promise<void>((ends) => {
    this.ends = ends;
  });
  cancel = (): void => undefined;
  finish = (): void => {
    this.ends();
  };
}
/** Only what the crossing asks of a page. */
class Part {
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  children: Part[] = [];
  isConnected = true;
  setAttribute = (): void => undefined;
  append(...parts: Part[]): void {
    this.children.push(...parts);
  }
  animate(): Move {
    const move = new Move();
    moves.push(move);
    return move;
  }
  getBoundingClientRect = () => ({ left: 900, top: 8, width: 32, height: 32 });
  querySelector = (): Part | null => null;
  querySelectorAll = (): Part[] => this.children;
  remove(): void {
    this.isConnected = false;
  }
}
const html = new Part();
let pill: Part;

const turn = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
/** So many ms of frames. */
const pass = async (ms: number): Promise<void> => {
  for (let gone = 0; gone < ms; gone += 16) {
    clock += 16;
    for (const next of frames.splice(0)) next(clock);
    await turn();
  }
};
const lit = () => over.filter((part) => part.isConnected);
/** A choice as the app makes it: the window is drawn in it, and then the answer is back. */
const choose = vi.fn((id: string) => {
  html.dataset['appearance'] = id;
  for (const look of looksUp) look();
  return Promise.resolve();
});
const asked = (id: string) => ({ id, looks: APPROVED_APPEARANCES_30, choose });
const press = (stop: number): Promise<void> =>
  crossDay(pill as unknown as Element, stop, asked(SWITCH_STOPS[stop] ?? ''));

beforeEach(() => {
  may = true;
  frames = [];
  moves = [];
  looksUp = [];
  over = [];
  clock = 0;
  choose.mockClear();
  html.dataset['appearance'] = 's82';
  pill = new Part();
  for (const name of ['knob', 'disc', 'glass2']) {
    const part = new Part();
    part.dataset['dayPart'] = name;
    pill.append(part);
  }
  vi.stubGlobal('performance', { now: () => clock });
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 900);
  vi.stubGlobal('requestAnimationFrame', (next: (at: number) => void) => frames.push(next));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '0px' }));
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(private readonly look: () => void) {}
      observe = (): void => {
        looksUp.push(this.look);
      };
      disconnect = (): void => {
        looksUp = looksUp.filter((look) => look !== this.look);
      };
    },
  );
  vi.stubGlobal('document', {
    documentElement: html,
    createElement: () => new Part(),
    querySelector: (what: string) => (what.includes('showpiece31') ? over.at(-1) : null),
    querySelectorAll: (what: string) => (what === '[data-day-switch]' ? [pill] : []),
    body: { append: (part: Part) => over.push(part) },
  });
});
afterEach(async () => {
  may = false;
  await pass(64);
  for (const move of moves) move.ends();
  await turn();
  vi.unstubAllGlobals();
});

describe('the way of the knob', () => {
  it('starts where it is, ends at its stop, never turns back, and waits where the sun is dark', () => {
    const way = knobWay(standAt(1), standAt(3), 60);
    expect(way).toHaveLength(61);
    expect(way[0]).toEqual(standAt(1));
    expect(way[60]?.at).toBeCloseTo(3, 6);
    for (let i = 1; i < way.length; i++) expect(way[i]?.at ?? 0).toBeGreaterThanOrEqual(way[i - 1]?.at ?? 9);
    // It is under a third of its way, and takes over a third of its time.
    expect(way.filter(({ sign }) => sign > 1.34 && sign < 1.92).length / 61).toBeGreaterThan(0.33);
    // Out of the bead it comes with the sign it goes to.
    expect(new Set(knobWay(beadStand(true), standAt(0), 10).map(({ sign }) => sign))).toEqual(new Set([0]));
  });
});

type Rgb = [number, number, number];
const numbers = (colour: string): number[] => (colour.match(/[\d.]+/gu) ?? []).map(Number);
const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const hex = (colour: Rgb): string =>
  `#${colour.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
const light = ([r, g, b]: Rgb): number => 0.3 * r + 0.59 * g + 0.11 * b;
/** What the sheets make of a colour under them, as the browser blends. */
function blended(under: Rgb, sheets: ReturnType<typeof drawnBack>): Rgb {
  let now = under;
  for (const [blend, paint] of sheets) {
    const [r = 0, g = 0, b = 0, much = 1] = numbers(paint);
    const top: Rgb = [r, g, b];
    const each = (make: (under: number, top: number) => number) =>
      now.map((part, i) => part * (1 - much) + much * make(part, top[i] ?? 0)) as Rgb;
    if (blend === 'difference') now = each((a, c) => Math.abs(a - c));
    else if (blend === 'multiply') now = each((a, c) => (a * c) / 255);
    else if (blend === 'color-dodge') now = each((a, c) => (a === 0 ? 0 : Math.min(255, a / (1 - c / 255 || 1e-6))));
    else {
      // The hue of the sheet, the lightness of what is under it.
      const lift = light(now) - light(top);
      now = top.map((part) => Math.min(255, Math.max(0, part + lift))) as Rgb;
    }
  }
  return now;
}

describe('what the light has not reached yet', () => {
  const stops = SWITCH_STOPS.map((id) => APPROVED_APPEARANCES_30.find((look) => look.id === id));
  const pairs = stops.flatMap((now) => stops.flatMap((was) => (now && was && now !== was ? [{ now, was }] : [])));

  it('is seen in the ground it had, the panels and the top bar', () => {
    expect(pairs).toHaveLength(12);
    for (const { now, was } of pairs)
      for (const [a, b] of [
        [now.colours.panel, was.colours.panel],
        [now.decoration.header, was.decoration.header],
      ] as const) {
        const seen = blended(rgb(a), drawnBack(rgb(a), rgb(b)));
        seen.forEach((part, i) => {
          expect(Math.abs(part - (rgb(b)[i] ?? 0)), `${now.id} ${a} as ${was.id} ${b}: ${hex(seen)}`).toBeLessThan(26);
        });
      }
  });

  it('keeps its words and keys at half their strength or more, and is no darker than the darker look', () => {
    for (const { now, was } of pairs) {
      const sheets = drawnBack(rgb(now.colours.panel), rgb(was.colours.panel));
      const ground = hex(blended(rgb(now.colours.panel), sheets));
      for (const [word, on] of [
        [now.colours.fg, now.colours.panel],
        [now.colours.muted, now.colours.panel],
        [now.colours['on-primary'], now.colours.primary],
      ] as const) {
        const [ink, paper] = [word, on].map((colour) => hex(blended(rgb(colour), sheets))) as [string, string];
        const least = Math.min(contrastRatio(word, on), 9) / 2;
        expect(contrastRatio(ink, paper), `${now.id} drawn as ${was.id}: ${word} on ${on}`).toBeGreaterThan(least);
      }
      const darkest = Math.min(...[now, was].map((look) => light(rgb(look.colours.ink))));
      expect(light(rgb(ground)), `${now.id} drawn as ${was.id}`).toBeGreaterThanOrEqual(darkest);
    }
  });
});

describe('the crossing', () => {
  it('chooses at the press, once; its light lies there from the first frame of the new look, and is gone at its end', async () => {
    const crossed = vi.fn();
    void press(3).then(crossed);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    // In the same turn as the window took its colours: nobody sees them bare.
    await turn();
    expect(lit()).toHaveLength(1);
    const [turned, grey] = over[0]?.children ?? [];
    expect([turned, grey].map((sheet) => sheet?.style['mixBlendMode'])).toEqual(['difference', 'color']);
    const before = turned?.style['clipPath'];
    await pass(200);
    expect(turned?.style['clipPath']).not.toBe(before);
    await pass(500);
    expect(lit()).toHaveLength(0);
    expect(crossed).not.toHaveBeenCalled();
    for (const move of moves) move.ends();
    await turn();
    expect(crossed).toHaveBeenCalledOnce();
    expect(choose).toHaveBeenCalledOnce();
    expect(standing(pill as unknown as Element)).toEqual(standAt(3));
  });

  it('turns round on a second press: the light goes back, and then the look it came from is chosen', async () => {
    void press(3);
    await pass(300);
    void press(1);
    await pass(200);
    expect(over).toHaveLength(1);
    expect(choose).toHaveBeenCalledOnce();
    await pass(200);
    expect(choose.mock.calls).toEqual([['s83'], ['s82']]);
    expect(lit()).toHaveLength(0);
    expect(standing(pill as unknown as Element)).toEqual(standAt(1));
  });

  it('goes to a third stop from half-way: one light at a time', async () => {
    void press(3);
    await pass(300);
    void press(0);
    await turn();
    expect(choose.mock.calls).toEqual([['s83'], ['s75']]);
    expect(over).toHaveLength(2);
    expect(lit()).toHaveLength(1);
    await pass(700);
    expect(lit()).toHaveLength(0);
    expect(choose).toHaveBeenCalledTimes(2);
  });

  it('is done at once when something goes live: the light gone, the look the new one, the knob there', async () => {
    const crossed = vi.fn();
    void press(3).then(crossed);
    await pass(100);
    may = false;
    await pass(48);
    expect(lit()).toHaveLength(0);
    expect(crossed).toHaveBeenCalledOnce();
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
  });

  it('only slides the knob home where the look is already the one asked for', async () => {
    void press(1);
    await turn();
    expect(over).toHaveLength(0);
    expect(choose).not.toHaveBeenCalled();
  });
});
