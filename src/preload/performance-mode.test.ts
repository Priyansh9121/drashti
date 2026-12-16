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

  it('marks Main’s word on the GPU Chromium draws with, beside its mode, and only a word it knows', () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    expect(markPerformanceMode(root, ['--drashti-performance=auto', '--drashti-gpu=intel-integrated'])).toBe(
      true,
    );
    expect(root.dataset).toEqual({ perfMode: 'auto', perfGpu: 'intel-integrated' });
    const unknown = { dataset: {} as Record<string, string | undefined> };
    expect(markPerformanceMode(unknown, ['--drashti-performance=auto', '--drashti-gpu=radeon'])).toBe(true);
    expect(unknown.dataset).toEqual({ perfMode: 'auto' });
    // Without Main's word on how to draw, nothing at all.
    const none = { dataset: {} as Record<string, string | undefined> };
    expect(markPerformanceMode(none, ['--drashti-gpu=apple'])).toBe(false);
    expect(none.dataset).toEqual({});
  });

  it('leaves a page Main gave no word (or a word it does not know) as it is', () => {
    for (const argv of [[], ['--type=renderer'], ['--drashti-performance=full']]) {
      const root = { dataset: {} as Record<string, string | undefined> };
      expect(markPerformanceMode(root, argv)).toBe(false);
      expect(root.dataset).toEqual({});
    }
  });
});
