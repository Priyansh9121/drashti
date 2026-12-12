import { afterEach, describe, expect, it, vi } from 'vitest';
import { WHOLE_BOX } from './live-stand';
import * as accordion from './tool-accordion';

/*
 * An opened tool stays in view with its button while its panel settles (alpha.28; the owner, 11 Dec 2026: "Right under
 * its button … the buttons under it move down", the opened panel scrolled into view with its button). What a panel holds
 * can arrive after it opens (OSC's state, read from the main process; Chat's messages; the inputs the system lists):
 * brought into view only as it opened, its next frame and its motion's end, a panel that grew between them was seen half
 * out of the tools' box until the motion ended (H28's SOLO run, a28-ui-tools.spec.ts at 1280 × 720: OSC's panel 96 px
 * under the box). So it follows each change of the panel's size and of the box it scrolls in, until the operator acts
 * (a wheel, a press, a key, a touch: their scroll is theirs) or the tool closes.
 */

type Listener = (event: Event) => void;

class FakeResizeObserver {
  static made: FakeResizeObserver[] = [];
  observed: object[] = [];
  disconnected = false;
  constructor(readonly heard: () => void) {
    FakeResizeObserver.made.push(this);
  }
  observe(node: object): void {
    this.observed.push(node);
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

function events() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    listeners,
    addEventListener: (type: string, listener: Listener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(listener);
    },
    removeEventListener: (type: string, listener: Listener) => {
      listeners.get(type)?.delete(listener);
    },
    act(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener({ type } as Event);
    },
  };
}

function panelIn() {
  const box = { id: 'tools-box' };
  const panel = {
    id: 'osc-panel',
    closest: (selector: string) => (selector === `[${WHOLE_BOX}]` ? box : null),
  };
  return { box, panel: panel as unknown as HTMLElement };
}

afterEach(() => {
  FakeResizeObserver.made = [];
  vi.unstubAllGlobals();
});

describe('an opened tool followed into view as its panel settles (followOpenTool)', () => {
  it('brings it into view again each time its panel or the tools’ box changes size after it opens', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const { box, panel } = panelIn();
    const reveal = vi.fn();
    const heard = events();
    const stop = accordion.followOpenTool(panel, reveal, heard);
    const seen = FakeResizeObserver.made[0];
    expect(seen?.observed).toEqual([panel, box]);
    seen?.heard();
    seen?.heard();
    expect(reveal).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stops for good once the operator acts, by wheel, press, key, touch or click: the scroll is theirs', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    // A click alone too: what a screen reader's or Voice Control's press sends, with no press or key before it, as Help's
    // switch turned on that way grew QR code's panel and the tools' box scrolled 100 px (GA28b's help-switch :456).
    for (const act of ['wheel', 'pointerdown', 'keydown', 'touchstart', 'click']) {
      FakeResizeObserver.made = [];
      const { panel } = panelIn();
      const reveal = vi.fn();
      const heard = events();
      accordion.followOpenTool(panel, reveal, heard);
      const seen = FakeResizeObserver.made[0];
      heard.act(act);
      seen?.heard();
      expect(reveal, act).not.toHaveBeenCalled();
      expect(seen?.disconnected, act).toBe(true);
      expect(
        [...heard.listeners.values()].every((set) => set.size === 0),
        act,
      ).toBe(true);
    }
  });

  it('stops as the tool closes or another opens (what it returns), leaving nothing listening', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const { panel } = panelIn();
    const reveal = vi.fn();
    const heard = events();
    const stop = accordion.followOpenTool(panel, reveal, heard);
    const seen = FakeResizeObserver.made[0];
    stop();
    seen?.heard();
    expect(reveal).not.toHaveBeenCalled();
    expect(seen?.disconnected).toBe(true);
    expect([...heard.listeners.values()].every((set) => set.size === 0)).toBe(true);
  });

  it('never scrolls LIVE’s column: where the box the panel scrolls in holds LIVE’s block (LIVE giving way), nothing is brought into view (a28-fix-vcs696)', () => {
    // At 1024 × 645 with a video's bar and LIVE's rows up the whole column scrolls; a later size change (Messages' list
    // arriving, a message made elsewhere) brought it down, LIVE's picture, Next and Back and a cued video's Go with it,
    // with no hand on the window (video-cue-still.spec.ts). The tools' own box still follows.
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('getComputedStyle', (node: { overflowY?: string }) => ({
      overflowY: node.overflowY ?? 'visible',
    }));
    for (const holdsLive of [true, false]) {
      FakeResizeObserver.made = [];
      const scroller = {
        parentElement: null,
        overflowY: 'auto',
        scrollHeight: 900,
        clientHeight: 528,
        querySelector: (selector: string) => (holdsLive && selector === '[data-live-block]' ? {} : null),
      };
      const panel = { closest: () => null, parentElement: scroller } as unknown as HTMLElement;
      const reveal = vi.fn();
      const stop = accordion.followOpenTool(panel, reveal, events());
      FakeResizeObserver.made[0]?.heard();
      expect(reveal, holdsLive ? 'LIVE’s whole column' : 'the tools’ own box').toHaveBeenCalledTimes(
        holdsLive ? 0 : 1,
      );
      stop();
    }
  });

  it('follows the panel alone where it is in no tools’ box, and nothing where there is no ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const lone = { closest: () => null } as unknown as HTMLElement;
    const stop = accordion.followOpenTool(lone, vi.fn(), events());
    expect(FakeResizeObserver.made[0]?.observed).toEqual([lone]);
    stop();
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() => {
      accordion.followOpenTool(lone, vi.fn(), events())();
    }).not.toThrow();
  });
});
