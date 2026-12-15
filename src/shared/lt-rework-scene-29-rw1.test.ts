import { describe, expect, it } from 'vitest';
import { LT_REWORK_BAND_29, ltReworkPaintedFrame29, ltReworkScene29 } from './lt-rework-scene-29-rw1';
import { ltReworkItem29 } from './lt-rework-sample-29-rw1';

// [id, kind, x, y, width, height] verbatim from LT-ANIMATION-REWORKS-29.json (sha f3513cf1)
const PARTS: Record<string, [string, string, number, number, number, number][]> = {
  'hairline-type': [
    ['p0', 'line', 0, 0.58, 1, 0.01],
    ['p1', 'rect', 0, 0.12, 1, 0.42],
    ['p2', 'round-rect', 0, 0.51, 0.04, 0.07],
  ],
  'tab-stack': [
    ['p0', 'rect', 0.66, 0, 0.24, 0.04],
    ['p1', 'blank-plane', 0.72, 0.04, 0.12, 0.52],
    ['p2', 'line', 0.55, 0.6, 0.4, 0.01],
  ],
  'split-stagger': [
    ['p0', 'round-rect', 0, 0.05, 0.78, 0.4],
    ['p1', 'round-rect', 0.12, 0.61, 0.88, 0.28],
    ['p2', 'rect', 0.12, 0.5, 0.66, 0.04],
  ],
  'sidebar-push': [
    ['p0', 'line', 0.02, 0.04, 0.008, 0.92],
    ['p1', 'blank-plane', 0.04, 0.04, 0.96, 0.92],
    ['p2', 'rect', 0.035, 0.04, 0.02, 0.92],
  ],
  'sidebar-glint': [
    ['p0', 'line', 0.04, 0.22, 0.008, 0.7],
    ['p1', 'rect', 0.01, 0.12, 0.12, 0.04],
    ['p2', 'line', 0.04, 0.2, 0.18, 0.008],
  ],
};
const round = (n: number) => Math.round(n * 1000) / 1000;
const plain = (m: ReadonlyMap<string, unknown>) => Object.fromEntries(m);

describe.each(Object.keys(PARTS))('%s scene', (id) => {
  const item = ltReworkItem29(id);
  if (!item) throw new Error('missing item');
  const scene = ltReworkScene29(item);

  it('has the JSON part ids and band-mapped geometry, then grounds and word slots', () => {
    const b = LT_REWORK_BAND_29;
    for (const [pid, kind, x, y, w, h] of PARTS[id] ?? []) {
      const node = scene.nodes.find((n) => n.id === pid);
      if (node?.kind !== 'rect') throw new Error(`${pid} missing`);
      expect(round(node.x)).toBe(round(b.x + x * b.width));
      expect(round(node.y)).toBe(round(b.y + y * b.height));
      expect(round(node.width)).toBe(round(w * b.width));
      expect(round(node.height)).toBe(round(kind === 'line' ? Math.max(1, h * b.height) : h * b.height));
      expect(node.role).toBe('integrated-structural-paint');
      expect(node.radius !== undefined).toBe(kind === 'round-rect');
    }
    expect(scene.nodes.map((n) => n.id)).toEqual([
      'p0',
      'p1',
      'p2',
      'ground-0',
      'ground-1',
      'words-0',
      'words-1',
    ]);
    expect(scene.nodes.filter((n) => n.role === 'opaque-reading-ground')).toHaveLength(2);
    const words = scene.nodes.filter((n) => n.kind === 'text');
    expect(words.map((n) => n.ground)).toEqual(['ground-0', 'ground-1']);
  });

  it('paints the mid-in frame (350 ms) through the sampler and channel split', () => {
    const frame = ltReworkPaintedFrame29(id, 'in', 350);
    if (!frame) throw new Error('no frame');
    const roundPose = (o: object) =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v as number)]));
    expect({
      poses: Object.fromEntries([...frame.poses].map(([k, v]) => [k, roundPose(v)])),
      extras: Object.fromEntries([...frame.extras].map(([k, v]) => [k, roundPose(v)])),
      scoped: Object.keys(plain(frame.scoped)),
    }).toMatchSnapshot();
    // grounds never fade; every scene node has a pose
    expect(frame.poses.get('ground-0')?.opacity).toBe(1);
    expect(frame.poses.size).toBe(scene.nodes.length);
  });
});

describe('painted frame', () => {
  it('keeps takeover scopes out of scene nodes and rejects unknown ids', () => {
    const f = ltReworkPaintedFrame29('tab-stack', 'takeover', 280);
    expect([...(f?.scoped.keys() ?? [])].sort()).toEqual(['from.words', 'shared.slot', 'to.p1', 'to.words']);
    expect(f?.scoped.get('shared.slot')?.extras.boundsMorph).toBe(1);
    expect(ltReworkPaintedFrame29('nope', 'in', 0)).toBeNull();
  });
  it('lands the words at the end of in and uses the extras path for sidebar-push rotateY', () => {
    const end = ltReworkPaintedFrame29('sidebar-push', 'in', 700);
    expect(end?.poses.get('words-0')?.opacity).toBe(1);
    expect(ltReworkPaintedFrame29('sidebar-push', 'in', 0)?.extras.get('p1')?.rotateYdeg).toBe(-58);
  });
});
