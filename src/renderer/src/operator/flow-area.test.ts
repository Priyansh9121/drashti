import { describe, expect, it } from 'vitest';
import { flowRoomMinimum } from './flow-area';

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
