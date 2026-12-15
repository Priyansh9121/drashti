import { describe, expect, it } from 'vitest';
import { markPerformanceMode } from './performance-mode';

describe('Main’s word on how a page draws, on its <html>', () => {
  it('marks each mode Main gives', () => {
    for (const mode of ['auto', 'capable', 'light', 'minimal']) {
      const root = { dataset: {} as Record<string, string | undefined> };
      expect(markPerformanceMode(root, ['electron', `--drashti-performance=${mode}`])).toBe(true);
      expect(root.dataset['perfMode']).toBe(mode);
    }
  });

  it('leaves a page Main gave no word (or a word it does not know) as it is', () => {
    for (const argv of [[], ['--type=renderer'], ['--drashti-performance=full']]) {
      const root = { dataset: {} as Record<string, string | undefined> };
      expect(markPerformanceMode(root, argv)).toBe(false);
      expect(root.dataset).toEqual({});
    }
  });
});
