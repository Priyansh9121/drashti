import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { combinationManifest } from '../shared/appearance/combination-manifest';

describe('the approved Wallpaper consumes only published colour roles', () => {
  it('keeps the arranged chooser explicit without drag-over or drop opening it', () => {
    const host = readFileSync(
      new URL('../renderer/src/wallpapers/ArrangementWallpapers.tsx', import.meta.url),
      'utf8',
    );
    const picker = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-picker.ts', import.meta.url),
      'utf8',
    );
    expect(host).not.toContain('wallpaperHover');
    expect(host).not.toContain('setOpen(true)');
    expect(picker).not.toContain('setTimeout');
    expect(host).toContain('onChoose={toggle}');
    expect(host).toContain('addWallpaperFiles(droppedPaths(event))');
    expect(host).toContain("addWallpapers(droppedIds(event, 'media'))");
  });

  it.each(['wallpaper-row.css', 'wallpaper-picker.css'])('%s has no invented zone role', (file) => {
    const css = readFileSync(new URL(`../renderer/src/wallpapers/${file}`, import.meta.url), 'utf8');
    const roles = new Set(combinationManifest('mirror').roles);
    const used = [
      ...css.matchAll(
        /var\((--(?:zone-[a-z-]+|clear-[a-z-]+|wallpaper-(?:edge|toggle-fill|on-toggle|chosen-edge|on-chosen)))/gu,
      ),
    ];
    expect([...new Set(used.map((match) => match[1]))].filter((role) => !roles.has(role ?? ''))).toEqual([]);
  });

  it.each(['wallpaper-row.css', 'wallpaper-picker.css'])(
    '%s consumes the published Wallpaper edge without shadowing it with another context',
    (file) => {
      const css = readFileSync(new URL(`../renderer/src/wallpapers/${file}`, import.meta.url), 'utf8');
      expect(css).not.toContain('var(--clear-background-edge)');
      // The only local edge mapping is the approved Console palette, cleared for custom appearances.
      const consoleEdge =
        ":root[data-arrangement='console']:not([data-appearance^='own-']) .wallpaper-picker {";
      const base = css.split(consoleEdge)[0] ?? '';
      expect(base).not.toMatch(/--wallpaper-edge\s*:/u);
      const declared = [...css.matchAll(/--wallpaper-edge\s*:\s*([^;]+);/gu)];
      expect(declared.map((match) => match[1])).toEqual(
        file === 'wallpaper-picker.css' ? ['var(--console-ln)'] : [],
      );
      if (file === 'wallpaper-picker.css') {
        const block = css.split(consoleEdge)[1]?.split('}')[0] ?? '';
        expect(block).toContain('--wallpaper-edge: var(--console-ln);');
      }
      expect(css).toContain('var(--wallpaper-edge)');
    },
  );

  it('keeps the ON fill and words on their own Wallpaper surface-specific roles', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-row.css', import.meta.url),
      'utf8',
    );
    const on = css.split(".arrangement-wallpaper-main[data-lit='true'] {")[1]?.split('}')[0];
    expect(on).toContain('background: var(--wallpaper-toggle-fill);');
    expect(on).toContain('color: var(--wallpaper-on-toggle);');
    expect(css).not.toContain('var(--zone-right-live-label)');
    expect(css).not.toContain('var(--zone-right-on-live-label)');
  });

  it('uses the current column muted role for the visible F12 hint', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-row.css', import.meta.url),
      'utf8',
    );
    expect(css).toContain('--wallpaper-muted: var(--zone-left-muted);');
    const mirror = css.split("[data-arrangement='mirror'] .arrangement-wallpaper-row {")[1]?.split('}')[0];
    expect(mirror).toContain('--wallpaper-muted: var(--zone-right-muted);');
    expect(css).toContain('color: var(--wallpaper-muted);');
  });

  it('keeps the count secondary on the picker header', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-picker.css', import.meta.url),
      'utf8',
    );
    const count = css.split(".wallpaper-picker [data-testid='wallpaper-picker-count'] {")[1]?.split('}')[0];
    expect(count).toContain('color: var(--wallpaper-muted);');
  });

  it('keeps pointer feedback after the local button backgrounds override utility states', () => {
    const row = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-row.css', import.meta.url),
      'utf8',
    );
    const picker = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-picker.css', import.meta.url),
      'utf8',
    );
    expect(row).toContain("button:not([data-lit='true']):hover");
    expect(picker).toContain('[data-wallpaper-choice]:hover');
  });
});

describe('Mirror’s Wallpaper uses the physical first column’s LIVE zone', () => {
  it('uses that zone’s selected ground when its chooser is open', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-row.css', import.meta.url),
      'utf8',
    );
    const mirror = css.split("[data-arrangement='mirror'] .arrangement-wallpaper-row {")[1]?.split('}')[0];
    // The approved reference uses LIVE's band here; right.selected is not a published role.
    expect(mirror).toContain('--wallpaper-selected: var(--zone-right-band);');
    const selected = css.split(".arrangement-wallpaper-choose[aria-expanded='true'] {")[1]?.split('}')[0];
    expect(selected).toContain('background: var(--wallpaper-selected);');
  });

  it('keeps portaled picker descendants and its footer on the same zone’s roles', () => {
    const css = readFileSync(
      new URL('../renderer/src/wallpapers/wallpaper-picker.css', import.meta.url),
      'utf8',
    );
    const mirror = css.split(".wallpaper-picker[data-wallpaper-zone='right'] {")[1]?.split('}')[0];
    expect(mirror).toContain('--wallpaper-selected: var(--zone-right-band);');
    expect(mirror).toContain('--wallpaper-line: var(--zone-right-line);');
    expect(css).toContain('--color-panel-2: var(--wallpaper-selected);');
    expect(css).toContain('border-top: 1px solid var(--wallpaper-line);');
  });
});
