import { afterEach, describe, expect, it, vi } from 'vitest';
import { WHOLE_BOX } from '../live/live-stand';
import * as accordion from './tool-accordion';

/*
 * An opened tool stays in view with its button while its panel settles (alpha.28; the owner, 11 Dec 2026: "Right under
 * its button … the buttons under it move down", the opened panel scrolled into view with its button). What a panel holds
 * can arrive after it opens (OSC's state, read from the main process; Chat's messages; the inputs the system lists):
 * brought into view only as it opened, its next frame and its motion's end, a panel that grew between them was seen half
 * out of the tools' box until the motion ended (H28's SOLO run, ui-tools.spec.ts at 1280 × 720: OSC's panel 96 px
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

class FakeMutationObserver {
  static made: FakeMutationObserver[] = [];
  observed: { node: object; options: MutationObserverInit }[] = [];
  disconnected = false;
  constructor(readonly changed: () => void) {
    FakeMutationObserver.made.push(this);
  }
  observe(node: object, options: MutationObserverInit): void {
    this.observed.push({ node, options });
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
  FakeMutationObserver.made = [];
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
  it('brings it into view at once, with no frame, when a change in the page moves its panel’s size or the box it scrolls in, and not for one that moves nothing', () => {
    // A size change is heard only as a frame is drawn; what a panel holds and the box it scrolls in can change in the
    // task that opens it, a commit after its opening's reveal (LiveColumn judging whether LIVE stands, the tool's own
    // first layout). Where no frame came in time (GA28b on CI's Mac VM: a28-ui-tools :343, Audio at 1512 × 982 left
    // 3.5 px under the tools' box), a change in the page is heard before the task ends.
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('MutationObserver', FakeMutationObserver);
    let height = 120;
    const { box, panel } = panelIn();
    Object.assign(panel, { getBoundingClientRect: () => ({ height }) });
    const reveal = vi.fn();
    const stop = accordion.followOpenTool(panel, reveal, events());
    const changes = FakeMutationObserver.made[0];
    expect(changes?.observed).toEqual([
      { node: panel, options: { childList: true, subtree: true, attributes: true, characterData: true } },
      { node: box, options: { attributes: true } },
    ]);
    changes?.changed();
    expect(reveal, 'nothing moved').not.toHaveBeenCalled();
    height = 383;
    changes?.changed();
    expect(reveal, 'its panel grew').toHaveBeenCalledTimes(1);
    changes?.changed();
    expect(reveal, 'nothing more moved').toHaveBeenCalledTimes(1);
    stop();
    height = 400;
    changes?.changed();
    expect(reveal, 'stopped').toHaveBeenCalledTimes(1);
    expect(changes?.disconnected).toBe(true);
  });
  it('hears the page only until its first frame, then reads nothing as what the panel shows changes (Timers’ time, Chat’s messages), and cancels that frame if it stops first', () => {
    // The lead's check of the frame-free follow: a panel whose words change many times a second must cost no read of
    // the page once it has been drawn; from its first frame its ResizeObserver hears what changes a size.
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('MutationObserver', FakeMutationObserver);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    const cancelled: number[] = [];
    vi.stubGlobal('cancelAnimationFrame', (id: number) => cancelled.push(id));
    let height = 120;
    let reads = 0;
    const { panel } = panelIn();
    Object.assign(panel, {
      getBoundingClientRect: () => {
        reads += 1;
        return { height };
      },
    });
    const reveal = vi.fn();
    const stop = accordion.followOpenTool(panel, reveal, events());
    const changes = FakeMutationObserver.made[0];
    expect(frames).toHaveLength(1);
    frames[0]?.(0);
    expect(changes?.disconnected, 'its first frame').toBe(true);
    const before = reads;
    height = 383;
    changes?.changed();
    expect(reveal, 'after its first frame').not.toHaveBeenCalled();
    expect(reads, 'no read of the page after its first frame').toBe(before);
    stop();

    // Stopped before its first frame: that frame is cancelled.
    FakeMutationObserver.made = [];
    const again = accordion.followOpenTool(panel, vi.fn(), events());
    again();
    expect(FakeMutationObserver.made[0]?.disconnected).toBe(true);
    expect(cancelled).toEqual([2]);
  });
  it('tells the opening at the operator’s first act, once, so none of its own reveals comes after it; a stop that is no act tells nothing (help-switch :456)', () => {
    // An opening brings its tool into view at once, in its next frame and as its motion ends (ToolDock.tsx), and those
    // came after the operator had acted where a frame or a motion's end came late: GA28c to GA28f's help-switch :456 on
    // CI's Mac VM, the box scrolled back by the reveal's distance (Audio 4 px, Lower Thirds 68, QR code 100) after Help's
    // press. The follow hears the operator's acts; it tells its opening too.
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const { panel } = panelIn();
    const acts = events();
    const acted = vi.fn();
    accordion.followOpenTool(panel, vi.fn(), acts, acted);
    expect(acted).not.toHaveBeenCalled();
    acts.act('click');
    expect(acted, 'at the first act').toHaveBeenCalledTimes(1);
    acts.act('wheel');
    expect(acted, 'once').toHaveBeenCalledTimes(1);
    const closed = vi.fn();
    const stop = accordion.followOpenTool(panel, vi.fn(), events(), closed);
    stop();
    expect(closed, 'closed or another opened: no act').not.toHaveBeenCalled();
    vi.stubGlobal('ResizeObserver', undefined);
    const bare = events();
    const heard = vi.fn();
    accordion.followOpenTool(panel, vi.fn(), bare, heard);
    bare.act('keydown');
    expect(heard, 'with no ResizeObserver too').toHaveBeenCalledTimes(1);
  });
});
