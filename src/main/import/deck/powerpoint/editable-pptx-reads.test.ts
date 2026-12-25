import type * as fs from 'node:fs/promises';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { makeTestDeck, placeholderDeckMedia, type TestDeckSlide } from '../../testing/make-deck';
import { readEditablePptx } from './editable-pptx';

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof fs>();
  return { ...real, open: vi.fn(real.open) };
});

const deck = (count: number) =>
  makeTestDeck(
    Array.from({ length: count }, (_, i): TestDeckSlide => ({
      key: `slide-${String(i)}`,
      bg: 'FFFFFF',
      transition: { kind: '', dur: 0 },
      notes: '',
      shapes: [
        {
          id: 2,
          type: 'text',
          name: 'Words',
          x: 0,
          y: 0,
          w: 9_144_000,
          h: 914_400,
          paras: [{ text: `Placeholder ${String(i)}` }],
        },
      ],
      effects: [],
    })),
    placeholderDeckMedia(),
  );

// Its list of parts was read again for every four of them: a deck of 200 slides took a hundred times one of 10.
it('opens a deck’s file as often for forty slides as for four', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-deck-reads-'));
  try {
    const opens = async (count: number) => {
      const file = join(dir, `${String(count)}.pptx`);
      writeFileSync(file, deck(count));
      vi.mocked(open).mockClear();
      const read = await readEditablePptx(file, dir);
      expect(read.slides).toHaveLength(count);
      return vi.mocked(open).mock.calls.filter(([path]) => path === file).length;
    };
    expect(await opens(40)).toBe(await opens(4));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
