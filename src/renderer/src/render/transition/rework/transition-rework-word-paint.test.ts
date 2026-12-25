import { describe, expect, it, vi } from 'vitest';
import { catalogueFrame, paintCatalogueLayers } from '../catalogue-paint';
import {
  paintReworkWordEntries,
  restoreReworkWordEntries,
  invalidateReworkWordLayout,
} from './transition-rework-word-paint';
import { transitionReworkFrame } from './transition-reworks';

const size = { width: 1280, height: 720 };
function fixture() {
  const nodes = Array.from({ length: 10 }, (_, index) => ({
    style: { opacity: '', transform: '', clipPath: '' },
    textContent: index % 2 ? 'નામ' : 'Name',
    getBoundingClientRect: vi.fn(() => ({
      left: 100 + (index % 5) * 100,
      top: index < 5 ? 100 : 200,
      width: 70,
      height: 32,
      right: 170 + (index % 5) * 100,
      bottom: (index < 5 ? 100 : 200) + 32,
    })),
  }));
  const root = {
    style: { opacity: '', transform: '', clipPath: '' },
    textContent: 'Name નામ',
    querySelectorAll: (selector: string) => (selector.includes('data-rework') ? nodes : []),
  } as unknown as HTMLDivElement;
  return { nodes, root };
}
const frame = (p: number) => {
  const value = transitionReworkFrame('dip-white', p, size);
  if (!value) throw new Error('Missing source frame');
  return value.rework;
};
describe('stationary native-word entry painter', () => {
  it('keeps the incoming parent hidden at p0, including native timer/text parts without word markers', () => {
    const x = fixture();
    paintReworkWordEntries(x.root, frame(0), size);
    expect(x.root.style.opacity).toBe('0');
    expect(x.nodes.every((node) => node.style.opacity === '0')).toBe(true);
  });
  it('paints different word opacities without changing geometry, text, transforms or clips', () => {
    const x = fixture();
    expect(paintReworkWordEntries(x.root, frame(0.2), size)).toBe(true);
    expect(x.root.style.opacity).toBe('1');
    expect(new Set(x.nodes.map((node) => node.style.opacity)).size).toBeGreaterThan(1);
    for (const node of x.nodes) expect(node.style).toMatchObject({ transform: '', clipPath: '' });
    expect(x.root.textContent).toBe('Name નામ');
    paintReworkWordEntries(x.root, frame(0.5), size);
    expect(x.nodes.every((node) => node.style.opacity === '1')).toBe(true);
  });
  it('caches native box measurements and invalidates them for font/fit/resize events', () => {
    const x = fixture();
    expect(paintReworkWordEntries(x.root, frame(0.2), size)).toBe(true);
    paintReworkWordEntries(x.root, frame(0.25), size);
    for (const node of x.nodes) expect(node.getBoundingClientRect).toHaveBeenCalledTimes(1);
    invalidateReworkWordLayout(x.root);
    paintReworkWordEntries(x.root, frame(0.3), size);
    for (const node of x.nodes) expect(node.getBoundingClientRect).toHaveBeenCalledTimes(2);
  });
  it('restores a partial entry before it becomes the next outgoing slide', () => {
    const x = fixture();
    paintReworkWordEntries(x.root, frame(0.2), size);
    restoreReworkWordEntries(x.root);
    expect(x.nodes.every((node) => node.style.opacity === '1')).toBe(true);
  });
  it('is called by the existing shared catalogue painter rather than leaving every word on its parent fade', () => {
    const x = fixture();
    const empty = () => ({ style: {}, querySelectorAll: () => [] }) as unknown as HTMLDivElement;
    paintCatalogueLayers(
      { in: empty(), out: empty(), wordsIn: x.root, wordsOut: empty() },
      'dip-white',
      0.2,
      size,
    );
    expect(x.root.style.opacity).toBe('1');
    expect(new Set(x.nodes.map((node) => node.style.opacity)).size).toBeGreaterThan(1);
    expect(catalogueFrame('dip-white', 0.2, size).rework).toHaveProperty('wordProgress', 0.2);
  });
  it('never brings native words ahead of their existing readable ornament/floor layer', () => {
    const x = fixture();
    const empty = () => ({ style: {}, querySelectorAll: () => [] }) as unknown as HTMLDivElement;
    const floor = empty();
    paintCatalogueLayers(
      { in: empty(), out: empty(), wordsIn: x.root, wordsOut: empty(), ornamentsIn: floor },
      'dip-white',
      0.2,
      size,
    );
    expect(Number(floor.style.opacity)).toBeGreaterThanOrEqual(Number(x.root.style.opacity));
  });
});
