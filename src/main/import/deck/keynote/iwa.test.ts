import { describe, expect, it } from 'vitest';
import { iwaObjectBytes, iwaPart, pb, snappyLiterals } from '../../testing/make-key';
import {
  IwaError,
  iwaBytes,
  iwaObjects,
  protoBool,
  protoMessage,
  protoMessages,
  protoNumber,
  protoReal,
  protoRef,
  protoRefs,
  protoString,
  protoStrings,
  readProto,
  snappyBlock,
} from './iwa';

describe('Snappy blocks (Google’s raw format, as Keynote writes its .iwa parts)', () => {
  it('reads literals, short and long', () => {
    const long = Buffer.from('Placeholder words '.repeat(40));
    expect(snappyBlock(snappyLiterals(Buffer.from('abc'))).toString()).toBe('abc');
    expect(snappyBlock(snappyLiterals(long)).equals(long)).toBe(true);
  });

  it('reads back-copies of every size of offset, a run overlapping what it writes too', () => {
    // "abc", then a copy of 9 bytes from 3 back (1-byte offset: it overlaps itself).
    const one = Buffer.from([12, 2 << 2, 0x61, 0x62, 0x63, ((9 - 4) << 2) | 1, 3]);
    expect(snappyBlock(one).toString()).toBe('abcabcabcabc');
    // "xy", then 4 bytes from 2 back (2-byte offset), then 2 bytes from 2 back (4-byte offset).
    const two = Buffer.from([
      8,
      1 << 2,
      0x78,
      0x79,
      ((4 - 1) << 2) | 2,
      2,
      0,
      ((2 - 1) << 2) | 3,
      2,
      0,
      0,
      0,
    ]);
    expect(snappyBlock(two).toString()).toBe('xyxyxyxy');
  });

  it('refuses a copy from before the block, one past its length, a short block and one over its limit', () => {
    expect(() => snappyBlock(Buffer.from([4, ((4 - 4) << 2) | 1, 1]))).toThrow(IwaError);
    expect(() => snappyBlock(Buffer.from([2, 0 << 2, 0x61, ((4 - 4) << 2) | 1, 1]))).toThrow(IwaError);
    expect(() => snappyBlock(Buffer.from([5, 1 << 2, 0x61, 0x62]))).toThrow('shorter than it says');
    expect(() => snappyBlock(snappyLiterals(Buffer.alloc(100)), 99)).toThrow('too large');
    expect(() => snappyBlock(Buffer.from([0x80]))).toThrow(IwaError);
  });
});

describe('.iwa parts (Apple’s framing) and their objects', () => {
  const objects = [
    { id: 1, type: 1, message: pb([[2, pb([[1, 7]])]]) },
    { id: 7, type: 2, message: pb([[8, true]]) },
  ];

  it('reads every object, chunk after chunk, with its identifier, type and message', () => {
    const big = { id: 9, type: 2001, message: pb([[3, 'Placeholder note '.repeat(5000)]]) };
    const read = iwaObjects(iwaBytes(iwaPart(iwaObjectBytes([...objects, big]))));
    expect(read.map((o) => [o.id, o.type])).toEqual([
      [1, 1],
      [7, 2],
      [9, 2001],
    ]);
    expect(protoString(readProto(read[2]?.message ?? Buffer.alloc(0)), 3)).toBe(
      'Placeholder note '.repeat(5000),
    );
  });

  it('merges an object’s later messages of its own type, as protocol buffers merge', () => {
    const first = pb([[1, 1]]);
    const second = pb([[2, 'Placeholder']]);
    const info = pb([
      [1, 5],
      [
        2,
        pb([
          [1, 2],
          [3, first.length],
        ]),
      ],
      [
        2,
        pb([
          [1, 2],
          [3, second.length],
        ]),
      ],
    ]);
    const bytes = Buffer.concat([Buffer.from([info.length]), info, first, second]);
    const [object] = iwaObjects(bytes);
    const m = readProto(object?.message ?? Buffer.alloc(0));
    expect([protoNumber(m, 1), protoString(m, 2)]).toEqual([1, 'Placeholder']);
  });

  it('refuses a chunk of another kind, one past its part, and a message past its object', () => {
    expect(() => iwaBytes(Buffer.from([1, 0, 0, 0]))).toThrow('unknown kind');
    expect(() => iwaBytes(Buffer.from([0, 9, 0, 0, 1]))).toThrow('runs past its part');
    const info = pb([
      [1, 5],
      [
        2,
        pb([
          [1, 2],
          [3, 50],
        ]),
      ],
    ]);
    expect(() => iwaObjects(Buffer.concat([Buffer.from([info.length]), info, Buffer.alloc(3)]))).toThrow(
      'runs past its part',
    );
  });

  it('stops at its limit uncompressed', () => {
    expect(() => iwaBytes(iwaPart(Buffer.alloc(200)), 100)).toThrow('too large');
  });
});

describe('protocol buffer fields by number', () => {
  const m = readProto(
    pb([
      [1, 300],
      [2, true],
      [3, { double: 1.5 }],
      [4, { float: 0.25 }],
      [5, 'one'],
      [5, 'two'],
      [6, pb([[1, 42]])],
      [7, pb([[1, 1]])],
      [7, pb([[1, 2]])],
      [8, pb([[1, 2 ** 40]])],
    ]),
  );

  it('reads each kind', () => {
    expect(protoNumber(m, 1)).toBe(300);
    expect(protoBool(m, 2)).toBe(true);
    expect(protoReal(m, 3)).toBe(1.5);
    expect(protoReal(m, 4)).toBe(0.25);
    expect(protoString(m, 5)).toBe('two');
    expect(protoStrings(m, 5)).toEqual(['one', 'two']);
    expect(protoRef(m, 6)).toBe(42);
    expect(protoRefs(m, 7)).toEqual([1, 2]);
    expect(protoMessages(m, 7)).toHaveLength(2);
    expect(protoRef(m, 8)).toBe(2 ** 40);
    expect(protoMessage(m, 9)).toBeUndefined();
    expect(protoNumber(m, 5)).toBeUndefined();
  });

  it('refuses a field past its message, a field numbered 0 and an unknown kind', () => {
    expect(() => readProto(Buffer.from([0x2a, 5, 1]))).toThrow(IwaError);
    expect(() => readProto(Buffer.from([0x00, 1]))).toThrow('numbered 0');
    expect(() => readProto(Buffer.from([0x0b]))).toThrow('unknown kind');
    expect(() => readProto(Buffer.from([0x08, 0x80]))).toThrow(IwaError);
  });
});
