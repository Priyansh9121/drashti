import { expect, it } from 'vitest';
import { growAuthoredPlates30, plateGrowthBounds30 } from './lower-third-plate-growth30';
import type { Piece30 } from './authored-geometry-30';
const scene: Piece30[] = [
  {
    o: '',
    r: 'left:5cqw;width:40cqw;height:8cqw;',
    faces: [
      {
        f: 'left:0cqw;width:40cqw;height:8cqw;',
        i: 'font-size:3.3cqw;padding:0 2cqw;',
        t: '<div style="left:2cqw;width:36cqw;font-size:3.3cqw;">Name</div>',
        i2: '',
        t2: '',
        words: [],
      },
    ],
  },
  { o: '', r: 'left:45cqw;width:2cqw;height:8cqw;', faces: [] },
  {
    o: '',
    r: 'left:0cqw;width:5cqw;height:5cqw;border-radius:50%;',
    faces: [],
  },
];
it('grows linked plate geometry and attachments before type, preserving type and round seals', () => {
  const grown = growAuthoredPlates30(scene, 2);
  expect(grown[0]?.r).toContain('width:80cqw');
  expect(grown[1]?.r).toContain('left:90cqw');
  expect(grown[2]?.r).toContain('width:5cqw;height:5cqw');
  expect(grown[0]?.faces[0]?.i).toContain('font-size:3.3cqw');
  expect(grown[0]?.faces[0]?.i).toContain('padding:0 4cqw');
  expect(grown[0]?.faces[0]?.t).toContain('width:72cqw;font-size:3.3cqw');
  expect(scene[0]?.r).toContain('width:40cqw');
});
it('caps a request at the safe right edge and leaves an already fitting scene untouched', () => {
  const limit = plateGrowthBounds30(scene).max;
  expect(limit).toBeCloseTo(95 / 47);
  expect(growAuthoredPlates30(scene, 20)).toEqual(growAuthoredPlates30(scene, limit));
  expect(growAuthoredPlates30(scene, 1)).toBe(scene);
});

it('keeps a depth face centred on the grown plate instead of pushing it into the name', () => {
  const piece: Piece30 = {
    o: '',
    r: 'left:5cqw;width:40cqw;height:8cqw;',
    faces: [
      {
        f: 'left:17.5cqw;top:0;width:5cqw;height:8cqw;transform:rotateY(90deg) translateZ(20cqw);',
        i: '',
        i2: '',
        t: '',
        t2: '',
        words: [],
      },
    ],
  };
  const side = growAuthoredPlates30([piece], 2)[0]?.faces[0]?.f;
  expect(side).toContain('left:37.5cqw');
  expect(side).toContain('width:5cqw');
  expect(side).toContain('translateZ(40cqw)');
});
