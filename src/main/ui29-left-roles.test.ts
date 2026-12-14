import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Mirror’s Wallpaper uses the physical first column’s LIVE zone', () => {
  it('uses that zone’s selected ground when its chooser is open', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-row.css', import.meta.url),
      'utf8',
    );
    const mirror = css.split("[data-arrangement='mirror'] .arrangement-wallpaper-row {")[1]?.split('}')[0];
    expect(mirror).toContain('--wallpaper-selected: var(--zone-right-selected);');
    const selected = css.split(".arrangement-wallpaper-choose[aria-expanded='true'] {")[1]?.split('}')[0];
    expect(selected).toContain('background: var(--wallpaper-selected);');
  });

  it('keeps portaled picker descendants and its footer on the same zone’s roles', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-picker.css', import.meta.url),
      'utf8',
    );
    const mirror = css.split(".wallpaper-picker[data-wallpaper-zone='right'] {")[1]?.split('}')[0];
    expect(mirror).toContain('--wallpaper-selected: var(--zone-right-selected);');
    expect(mirror).toContain('--wallpaper-line: var(--zone-right-line);');
    expect(css).toContain('--color-panel-2: var(--wallpaper-selected);');
    expect(css).toContain('border-top: 1px solid var(--wallpaper-line);');
  });
});
