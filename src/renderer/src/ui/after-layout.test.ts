import { describe, expect, it } from 'vitest';
import { afterLayout, type LayoutDraw } from './after-layout';

/*
 * A row's group colour bars, drawn after the frame's styles and layout (sc-panim round 5, E191): nothing is read at the
 * event; at the target's next observation every due drawing reads, and only then does any write.
 */
function harness() {
  const log: string[] = [];
  const watched = new Set<Element>();
  let deliver: (targets: readonly Element[]) => void = () => undefined;
  const later = afterLayout((given) => {
    deliver = given;
    return {
      observe: (target) => {
        log.push(`observe ${(target as unknown as { id: string }).id}`);
        watched.add(target);
      },
      unobserve: (target) => {
        log.push(`unobserve ${(target as unknown as { id: string }).id}`);
        watched.delete(target);
      },
    };
  });
  const row = (id: string) => ({ id }) as unknown as Element;
  const bar = (name: string): LayoutDraw => ({
    read: () => log.push(`read ${name}`),
    write: () => log.push(`write ${name}`),
  });
  const frame = () => {
    deliver([...watched]);
  };
  return { log, watched, later, row, bar, frame };
}

describe('afterLayout', () => {
  it('reads and writes nothing when asked, only at the target’s next observation', () => {
    const h = harness();
    const a = h.row('a');
    h.later.request(a, h.bar('stage'));
    h.later.request(a, h.bar('card'));
    expect(h.log).toEqual(['observe a']);
    h.frame();
    expect(h.log).toEqual([
      'observe a',
      'unobserve a',
      'read stage',
      'read card',
      'write stage',
      'write card',
    ]);
    expect(h.watched.size).toBe(0);
  });

  it('reads every bar of every row due in that frame before it writes any (a pointer crossing two rows)', () => {
    const h = harness();
    const [a, b] = [h.row('a'), h.row('b')];
    for (const [target, name] of [
      [a, 'a stage'],
      [a, 'a card'],
      [b, 'b stage'],
      [b, 'b card'],
    ] as const)
      h.later.request(target, h.bar(name));
    h.frame();
    const steps = h.log.filter((line) => /^(read|write) /u.test(line));
    expect(steps.slice(0, 4).every((line) => line.startsWith('read'))).toBe(true);
    expect(steps.slice(4).every((line) => line.startsWith('write'))).toBe(true);
    expect(steps).toHaveLength(8);
  });

  it('draws a bar asked for again and again before the frame once, and asks the next frame afresh', () => {
    const h = harness();
    const a = h.row('a');
    const stage = h.bar('stage');
    for (let i = 0; i < 4; i++) h.later.request(a, stage);
    h.frame();
    expect(h.log.filter((line) => line === 'read stage')).toHaveLength(1);
    h.later.request(a, stage);
    expect(h.log.filter((line) => line === 'observe a')).toHaveLength(2);
    h.frame();
    expect(h.log.filter((line) => line === 'write stage')).toHaveLength(2);
  });

  it('lets a target go once its bars are no longer wanted, and draws none of them', () => {
    const h = harness();
    const a = h.row('a');
    const [stage, card] = [h.bar('stage'), h.bar('card')];
    h.later.request(a, stage);
    h.later.request(a, card);
    h.later.cancel(a, stage);
    expect(h.watched.has(a)).toBe(true);
    h.later.cancel(a, card);
    expect(h.watched.has(a)).toBe(false);
    h.later.cancel(a, card);
    h.frame();
    expect(h.log.filter((line) => /^(read|write) /u.test(line))).toEqual([]);
  });

  it('ignores an observation of a target with nothing due', () => {
    const h = harness();
    expect(() => {
      h.frame();
    }).not.toThrow();
    expect(h.log).toEqual([]);
  });
});
