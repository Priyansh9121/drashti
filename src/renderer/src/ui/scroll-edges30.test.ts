import { expect, it } from 'vitest';
import { scrollEdges30 } from './scroll-edges30';
it('fades only edges with offscreen content, never a fitting or hidden list', () => {
  expect(scrollEdges30(0, 200, 200)).toBe('');
  expect(scrollEdges30(0, 600, 200)).toBe('bottom');
  expect(scrollEdges30(50, 600, 200)).toBe('top bottom');
  expect(scrollEdges30(400, 600, 200)).toBe('top');
  expect(scrollEdges30(-5, 600, 200)).toBe('bottom');
  expect(scrollEdges30(405, 600, 200)).toBe('top');
  expect(scrollEdges30(0, 600, 0)).toBe('');
});
