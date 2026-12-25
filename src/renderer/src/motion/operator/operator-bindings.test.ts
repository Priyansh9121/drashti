import { describe, expect, it, vi } from 'vitest';
import code from './operator-bindings.ts?raw';
import {
  breathsOfLive,
  heardIn,
  pointerPlaces,
  wirePointerPlaces,
  type PointerPlace,
} from './operator-bindings';

/** A pointer event's id and place, as the still-pointer rule reads them (a mouse's pointerId is 1). */
const at = (clientX: number, clientY: number, pointerId = 1): PointerPlace => ({
  pointerId,
  clientX,
  clientY,
});

/*
 * M1-02 (the Library row's lift and light) answers the pointer's own move only (motionpanels :286, the lead's ruling of
 * 16 Dec): Chromium's pointerover and pointerout after a scroll or a change of layout come at the place the pointer
 * already was, and a row arriving under a still pointer is no hover. pointerOver plays the lift, and pointerOut the
 * leave, only where pointerPlaces says the pointer moved; else the lift plays nothing, and the leave puts the face at
 * rest at once (the e2e: motionpanels :286).
 */
describe('pointerPlaces: only the pointer’s own move is a hover', () => {
  it('counts the first event, with nothing kept yet, as moved: a real first hover still lifts', () => {
    expect(pointerPlaces().moved(at(10, 20))).toBe(true);
  });

  it('counts an event at the kept place, by the same pointer, as still: the page moved under it', () => {
    const places = pointerPlaces();
    places.keep(at(10.5, 20.25));
    expect(places.moved(at(10.5, 20.25))).toBe(false);
    // Asked again, the same: asking keeps nothing.
    expect(places.moved(at(10.5, 20.25))).toBe(false);
  });

  it('counts a new place as moved, by a pixel or a fraction of one, across or down', () => {
    const places = pointerPlaces();
    places.keep(at(10.5, 20.25));
    expect(places.moved(at(11.5, 20.25))).toBe(true);
    expect(places.moved(at(10.5, 20.5))).toBe(true);
    expect(places.moved(at(10.75, 20.25))).toBe(true);
  });

  it('keeps the latest place: the move after it is measured from there', () => {
    const places = pointerPlaces();
    places.keep(at(10, 20));
    places.keep(at(30, 40));
    expect(places.moved(at(30, 40))).toBe(false);
    expect(places.moved(at(10, 20))).toBe(true);
  });

  it('counts another pointer as moved, even at the same place: a pen’s or a touch’s next contact is a new pointerId', () => {
    const places = pointerPlaces();
    places.keep(at(10, 20, 1));
    expect(places.moved(at(10, 20, 2))).toBe(true);
  });

  it('holds a pen and a touch to the same rule as a mouse', () => {
    for (const pointer of [
      { pointerType: 'mouse', pointerId: 1 },
      { pointerType: 'pen', pointerId: 2 },
      { pointerType: 'touch', pointerId: 7 },
    ]) {
      const places = pointerPlaces();
      const here: PointerPlace & { pointerType: string } = { ...pointer, clientX: 5, clientY: 6 };
      expect(places.moved(here), `${pointer.pointerType}: first`).toBe(true);
      places.keep(here);
      expect(places.moved({ ...here }), `${pointer.pointerType}: still`).toBe(false);
      expect(places.moved({ ...here, clientX: 6 }), `${pointer.pointerType}: moved`).toBe(true);
    }
  });

  it('forgets the place when told (the pointer left the window: wirePointerPlaces): the next event counts as moved', () => {
    const places = pointerPlaces();
    places.keep(at(10, 20));
    places.forget();
    expect(places.moved(at(10, 20))).toBe(true);
  });
});

/** An event as the window hears it, with the fields the wiring reads (Node has EventTarget and Event, no DOM). */
const heard = (type: string, fields: Record<string, unknown> = {}): Event =>
  Object.assign(new Event(type), fields);

/*
 * sc-review-2's L1 (the lead's ruling of 16 Dec evening): a focus change moves no pointer. With the place forgotten on
 * blur and focus, Cmd-Tab, a notification or an OS focus landing late (as on CI's machines), then a row arriving under
 * the resting pointer, lifted it: motionpanels :286's stray paint again. The place is kept across focus changes and
 * forgotten only when the pointer leaves the window (a pointerout to nothing in the page).
 */
describe('wirePointerPlaces: the place kept across focus changes, forgotten when the pointer leaves the window', () => {
  it('keeps the place across the window’s blur and focus: a row arriving under a still pointer after them lifts nothing', () => {
    const win = new EventTarget();
    const places = pointerPlaces();
    wirePointerPlaces(win, places);
    places.keep(at(10, 20));
    win.dispatchEvent(heard('blur'));
    expect(places.moved(at(10, 20)), 'after blur').toBe(false);
    win.dispatchEvent(heard('focus'));
    expect(places.moved(at(10, 20)), 'after focus').toBe(false);
  });

  it('forgets it when the pointer leaves the window (a pointerout to nothing in the page): where it comes back is a move', () => {
    const win = new EventTarget();
    const places = pointerPlaces();
    wirePointerPlaces(win, places);
    places.keep(at(10, 20));
    win.dispatchEvent(heard('pointerout', { relatedTarget: null }));
    expect(places.moved(at(10, 20))).toBe(true);
  });

  it('keeps it on a pointerout to another part of the page, and on an event that names no relatedTarget', () => {
    const win = new EventTarget();
    const places = pointerPlaces();
    wirePointerPlaces(win, places);
    places.keep(at(10, 20));
    win.dispatchEvent(heard('pointerout', { relatedTarget: new EventTarget() }));
    win.dispatchEvent(heard('pointerout'));
    win.dispatchEvent(heard('pointerover', { relatedTarget: null }));
    expect(places.moved(at(10, 20))).toBe(false);
  });

  it('hears nothing once removed', () => {
    const win = new EventTarget();
    const places = pointerPlaces();
    const unwire = wirePointerPlaces(win, places);
    places.keep(at(10, 20));
    unwire();
    win.dispatchEvent(heard('pointerout', { relatedTarget: null }));
    win.dispatchEvent(heard('blur'));
    expect(places.moved(at(10, 20))).toBe(false);
  });
});

/*
 * LIVE's three breaths (M1-11) are for something going live, and only that (alpha.31; the owner, 23 Dec 2026: "such design
 * can cause issues while live sabha, distraction"). Until then every press of the mouse and every Next began them again.
 */
describe('breathsOfLive: three breaths as something goes live, never for a press', () => {
  const dot = (may = true) => {
    vi.useFakeTimers();
    const breathe = vi.fn();
    const breaths = breathsOfLive({
      may: () => may,
      wait: (then) => {
        const timer = setTimeout(then, 801);
        return () => {
          clearTimeout(timer);
        };
      },
      breathe,
    });
    return { breaths, breathe };
  };

  it('breathes once the show is quiet after the dot lit up, and never again as one slide follows another', () => {
    const { breaths, breathe } = dot();
    breaths.lit(true);
    expect(breaths.waiting()).toBe(true);
    vi.advanceTimersByTime(300);
    // Main's last word on a clip's start, a moment after it: still the same going live.
    breaths.changed();
    vi.advanceTimersByTime(800);
    expect(breathe).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(breathe).toHaveBeenCalledTimes(1);
    expect(breaths.waiting()).toBe(false);
    for (let next = 0; next < 5; next++) {
      breaths.changed();
      vi.advanceTimersByTime(5000);
    }
    expect(breathe).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('breathes no more where the dot went out, a key came, or it may not', () => {
    const { breaths, breathe } = dot();
    breaths.lit(true);
    breaths.lit(false);
    breaths.lit(true);
    breaths.end();
    vi.advanceTimersByTime(5000);
    const still = dot(false);
    still.breaths.lit(true);
    vi.advanceTimersByTime(5000);
    expect(breathe).not.toHaveBeenCalled();
    expect(still.breathe).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('is told of the dot alone: no press begins them, and no clock’s figures are moved at all', () => {
    expect(code).toContain('breathe: aura,');
    expect(code).not.toMatch(/\baura\(\)/u);
    expect(code).not.toMatch(/elapsed"\]|'digit'|M1-10/u);
  });
});

/*
 * alpha.31: whatever is put into the window is looked through for what its motion hears of. It was looked through three
 * times, once for each kind: 123,000 elements as a playlist of 100 rows opened.
 */
describe('heardIn: what is put in is looked through once', () => {
  let looks = 0;
  /** A part with a role or a test id, as `[name="value"]`, and the parts under it. */
  const part = (is: string, ...under: object[]) => ({
    is,
    firstElementChild: under[0] ?? null,
    matches: (selector: string) => is !== '' && selector.includes(is),
    querySelectorAll(selector: string): object[] {
      looks++;
      const all = (of: object): object[] =>
        (of as { under: object[] }).under.flatMap((one) => [one, ...all(one)]);
      return all(this).filter((one) => (one as { matches: (s: string) => boolean }).matches(selector));
    },
    under,
  });
  const heardOf = (put: object) =>
    (heardIn(put as HTMLElement) as unknown as { is: string }[]).map(({ is }) => is);

  it('itself first, then all under it in their order, of every kind, in one look', () => {
    looks = 0;
    const put = part(
      '[role="dialog"]',
      part('', part('[role="switch"]'), part('[data-testid="playlist-node"]')),
      part('[data-testid="presentation-row"]', part('[role="menu"]')),
    );
    expect(heardOf(put)).toEqual([
      '[role="dialog"]',
      '[role="switch"]',
      '[data-testid="playlist-node"]',
      '[data-testid="presentation-row"]',
      '[role="menu"]',
    ]);
    expect(looks).toBe(1);
  });

  it('a part with nothing under it is not looked through at all', () => {
    looks = 0;
    expect(heardOf(part(''))).toEqual([]);
    expect(heardOf(part('[role="switch"]'))).toEqual(['[role="switch"]']);
    expect(looks).toBe(0);
  });
});
