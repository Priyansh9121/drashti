import { describe, expect, it } from 'vitest';
import type { InputCarried } from '../db/show/input-renames';
import { whenInputRenamed } from './input-renamed';

/*
 * F6's rider (alpha.27): a video input renamed changes only the presentations whose slides named it, so its library
 * change names them. The operator's window and the phones then read only those again (F1), never every one they show.
 * Placeholder names and ids.
 */

const setup = (carried: InputCarried | Error) => {
  const done: string[] = [];
  const renamed = whenInputRenamed({
    carry: (from, to) => {
      done.push(`carried ${from} to ${to}`);
      if (carried instanceof Error) throw carried;
      return carried;
    },
    slides: { invalidate: (id) => done.push(`let go ${id}`) },
    revisions: { carryInput: (from, to) => done.push(`undo copies ${from} to ${to}`) },
    changed: (ids) => done.push(ids === undefined ? 'changed (any)' : `changed ${ids.join(' ')}`),
    log: () => done.push('logged'),
  });
  return { done, renamed };
};

describe('a video input renamed (F6’s rider, alpha.27)', () => {
  it('names the presentations whose slides took the new name, once their slides are let go', () => {
    const { done, renamed } = setup({
      items: ['placeholder-item'],
      cues: ['placeholder-cue-1', 'placeholder-cue-2'],
      presentations: ['placeholder-p1', 'placeholder-p2'],
    });
    const after = renamed('Placeholder Camera', 'Placeholder Stage Camera');
    expect(done, 'the one write, before anything else').toEqual([
      'carried Placeholder Camera to Placeholder Stage Camera',
    ]);
    after();
    expect(done).toEqual([
      'carried Placeholder Camera to Placeholder Stage Camera',
      'let go placeholder-p1',
      'let go placeholder-p2',
      'undo copies Placeholder Camera to Placeholder Stage Camera',
      'changed placeholder-p1 placeholder-p2',
      'logged',
    ]);
  });

  it('tells no library change when no slide named it', () => {
    const { done, renamed } = setup({ items: ['placeholder-item'], cues: [], presentations: [] });
    renamed('Placeholder Camera', 'Placeholder Stage Camera')();
    expect(done.filter((d) => d.startsWith('changed'))).toEqual([]);
    expect(done.at(-1)).toBe('logged');
  });

  it('is refused by its one write, and then does nothing', () => {
    const { done, renamed } = setup(new Error('placeholder refusal'));
    expect(() => renamed('Placeholder Camera', 'Placeholder Stage Camera')).toThrow('placeholder refusal');
    expect(done).toEqual(['carried Placeholder Camera to Placeholder Stage Camera']);
  });
});
