import { describe, expect, it } from 'vitest';
import type { LtMotionFrame29 } from '../../../shared/lt-motion-29/contract';
import {
  paintLtFrame29,
  type LtMotionTargets29,
  type LtPaintable29,
  type LtPaintStyle29,
} from './lt-motion-overlay-29';

/*
 * sc-pout (alpha.29): a frame compares each field with what was last painted on the node, kept per set of targets,
 * instead of reading the page back (particles-gl writes 229 fields a frame). Only a field never written yet is read
 * back once; new targets (every drawing of the view reads new ones) read again, so what React drew is never missed.
 */

/** A node that counts every read of an attribute or a style, and logs every write. */
function counted(): LtPaintable29 & { reads: string[]; writes: string[]; attributes: Map<string, string> } {
  const attributes = new Map<string, string>();
  const reads: string[] = [];
  const writes: string[] = [];
  const values: Record<string, string> = {};
  const style = new Proxy(values, {
    set(target, key, value: string) {
      writes.push(`style.${String(key)}=${value}`);
      target[String(key)] = value;
      return true;
    },
    get(target, key) {
      reads.push(`style.${String(key)}`);
      return target[String(key)] ?? '';
    },
  }) as unknown as LtPaintStyle29;
  return {
    style,
    reads,
    writes,
    attributes,
    getAttribute: (name) => {
      reads.push(name);
      return attributes.get(name) ?? null;
    },
    setAttribute: (name, value) => {
      writes.push(`${name}=${value}`);
      attributes.set(name, value);
    },
  };
}

const targetsOf = (nodes: Map<string, LtPaintable29>): LtMotionTargets29 => ({
  svg: { style: { opacity: '', transform: '' } } as never,
  nodes,
});

const frame = (x: number, opacity: number): LtMotionFrame29 => ({
  nodes: [{ id: 'p0', x, y: 4, opacity, transform: 'translate(1px,2px)' }],
});

describe('painting an alpha.29 frame from what was last painted', () => {
  it('reads each field back only the first time; the same frame again reads and writes nothing', () => {
    const node = counted();
    const targets = targetsOf(new Map([['p0', node]]));
    paintLtFrame29(targets, frame(10, 0.5));
    expect(node.writes).toEqual(['x=10', 'y=4', 'style.opacity=0.5', 'style.transform=translate(1px,2px)']);
    expect(node.reads).toEqual(['x', 'y', 'style.opacity', 'style.transform']);
    node.reads.length = 0;
    node.writes.length = 0;
    paintLtFrame29(targets, frame(10, 0.5));
    expect(node.reads).toEqual([]);
    expect(node.writes).toEqual([]);
  });

  it('writes a changed field without reading it, and leaves the unchanged ones alone', () => {
    const node = counted();
    const targets = targetsOf(new Map([['p0', node]]));
    paintLtFrame29(targets, frame(10, 0.5));
    node.reads.length = 0;
    node.writes.length = 0;
    paintLtFrame29(targets, frame(11, 0.5));
    expect(node.reads).toEqual([]);
    expect(node.writes).toEqual(['x=11']);
    // And back: the page holds 11, so 10 is written again.
    paintLtFrame29(targets, frame(10, 0.5));
    expect(node.writes).toEqual(['x=11', 'x=10']);
  });

  it('new targets (a new drawing) read the page again: what was drawn on the node meanwhile is painted over', () => {
    const node = counted();
    const nodes = new Map([['p0', node]]);
    paintLtFrame29(targetsOf(nodes), frame(10, 0.5));
    // React draws the node's rest geometry again on a new drawing: the page now differs from the last paint.
    node.attributes.set('x', '0');
    node.reads.length = 0;
    node.writes.length = 0;
    paintLtFrame29(targetsOf(nodes), frame(10, 0.5));
    expect(node.reads).toEqual(['x', 'y', 'style.opacity', 'style.transform']);
    expect(node.writes).toEqual(['x=10']);
  });

  it('nodes a Max item’s volumes draw instead (hidden) are not painted; shown again, they get the frame in full (A183)', () => {
    const node = counted();
    const other = counted();
    const targets = targetsOf(
      new Map([
        ['p0', node],
        ['p1', other],
      ]),
    );
    const both = (x: number): LtMotionFrame29 => ({
      nodes: [
        { id: 'p0', x, opacity: 1 },
        { id: 'p1', x, opacity: 1 },
      ],
    });
    paintLtFrame29(targets, both(10));
    node.writes.length = 0;
    other.writes.length = 0;
    // While the volumes draw p0: only p1 is painted, frame after frame.
    paintLtFrame29(targets, both(11), new Set(['p0']));
    paintLtFrame29(targets, both(12), new Set(['p0']));
    expect(node.writes).toEqual([]);
    expect(other.writes).toEqual(['x=11', 'x=12']);
    // Shown again: p0 at this frame's pose at once.
    paintLtFrame29(targets, both(13));
    expect(node.writes).toEqual(['x=13']);
    expect(node.attributes.get('x')).toBe('13');
  });

  it('a node the frame leaves out keeps its last paint, and one the targets do not hold is skipped', () => {
    const node = counted();
    const targets = targetsOf(new Map([['p0', node]]));
    paintLtFrame29(targets, frame(10, 0.5));
    node.writes.length = 0;
    paintLtFrame29(targets, { nodes: [{ id: 'gone', x: 1 }] });
    paintLtFrame29(targets, {});
    expect(node.writes).toEqual([]);
    expect(node.attributes.get('x')).toBe('10');
  });
});
