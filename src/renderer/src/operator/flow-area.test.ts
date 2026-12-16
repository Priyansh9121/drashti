import { afterEach, describe, expect, it, vi } from 'vitest';
import { flowRoomMinimum, observeFlowMinimum } from './flow-area';

afterEach(() => vi.unstubAllGlobals());

describe('the full-column Sabha flow’s measured minimum room', () => {
  it('keeps the actual header and whole steady Now/Next content', () => {
    expect(flowRoomMinimum(40, 196)).toBe(332);
  });

  it('follows the real wrapping height as the list column narrows', () => {
    expect(flowRoomMinimum(40, 284)).toBe(420);
    expect(flowRoomMinimum(40, 360)).toBe(496);
  });

  it('never rounds away the final pixel of a measured line', () => {
    expect(flowRoomMinimum(39.5, 201.4)).toBe(337);
  });

  it('adds no invented minimum or reserved playlist share before measurement', () => {
    expect(flowRoomMinimum(0, 0)).toBe(0);
    expect(flowRoomMinimum(40, 0)).toBe(136);
  });

  it('cannot produce a negative minimum from a detached element', () => {
    expect(flowRoomMinimum(-1, 201)).toBe(297);
  });

  it('keeps the existing 192px PDF frame floor below its actual pinned part', () => {
    expect(flowRoomMinimum(40, 196, 'page')).toBe(428);
  });
});

describe('the real flow view determines its floor before PDF pixels arrive', () => {
  function view(page: boolean) {
    class Measured {
      firstElementChild: Measured | null = null;
      constructor(readonly height: number) {}
      getBoundingClientRect() {
        return { height: this.height };
      }
    }
    const header = new Measured(40);
    const pinned = new Measured(196);
    const body = new Measured(0);
    body.firstElementChild = pinned;
    const document = {
      page,
      querySelector(selectors: string) {
        if (selectors === '[data-testid="sabha-flow"] > header') return header;
        if (selectors === '[data-testid="sabha-flow-body"]') return body;
        if (this.page && selectors.includes('[data-testid="flow-page-view"]')) return new Measured(192);
        return null;
      },
    };
    let changed: () => void = () => undefined;
    const resizeDisconnected = vi.fn();
    const mutationsDisconnected = vi.fn();
    vi.stubGlobal('HTMLElement', Measured);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = resizeDisconnected;
      },
    );
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe = vi.fn();
        disconnect = mutationsDisconnected;
      },
    );
    const report = vi.fn();
    const stop = observeFlowMinimum(document as unknown as HTMLElement, report);
    return { document, report, stop, changed: () => changed(), resizeDisconnected, mutationsDisconnected };
  }

  it('reserves all 192px as soon as PDF view exists, with no loaded page image', () => {
    const space = view(true);
    expect(space.report).toHaveBeenLastCalledWith(428);
    space.stop();
  });

  it('changes the floor between read list and PDF while observing the same pinned part', () => {
    const space = view(false);
    expect(space.report).toHaveBeenLastCalledWith(332);
    space.document.page = true;
    space.changed();
    expect(space.report).toHaveBeenLastCalledWith(428);
    space.document.page = false;
    space.changed();
    expect(space.report).toHaveBeenLastCalledWith(332);
    space.stop();
    expect(space.resizeDisconnected).toHaveBeenCalled();
    expect(space.mutationsDisconnected).toHaveBeenCalledOnce();
  });
});
