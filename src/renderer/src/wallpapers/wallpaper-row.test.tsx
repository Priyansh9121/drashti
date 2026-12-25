import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers/wallpapers';
import { WallpaperRowView } from './WallpaperRow';
import { wallpaperRowModel } from './wallpaper-row';

const wallpaper: Wallpaper = {
  id: 'placeholder-wallpaper',
  name: 'Placeholder wallpaper',
  pictures: [
    { mediaId: 'placeholder-missing', name: 'Missing picture', missing: true },
    { mediaId: 'placeholder-picture', name: 'Chosen picture', missing: false },
  ],
  secondsEach: 12,
  fadeMs: 500,
};

const view: WallpapersView = { wallpapers: [wallpaper], chosenId: wallpaper.id, quotesToDraw: null };

interface TestButton {
  children?: ReactNode;
  'data-testid'?: string;
  onClick?: () => void;
}
function findButton(tree: ReactNode, testId: string): ReactElement<TestButton> | undefined {
  for (const child of Children.toArray(tree)) {
    if (!isValidElement<TestButton>(child)) continue;
    if (child.props['data-testid'] === testId) return child;
    const found = findButton(child.props.children, testId);
    if (found) return found;
  }
  return undefined;
}

describe('the Wallpaper split row', () => {
  it('shows the chosen wallpaper and its first playable thumbnail while the cover is off', () => {
    expect(wallpaperRowModel(view, false)).toEqual({
      words: 'Wallpaper',
      chosen: wallpaper,
      thumbnailId: 'placeholder-picture',
    });
  });

  it('says the cover is on independently of whether a wallpaper is chosen', () => {
    expect(wallpaperRowModel({ wallpapers: [], chosenId: null, quotesToDraw: null }, true)).toEqual({
      words: 'Wallpaper is on',
      chosen: null,
      thumbnailId: null,
    });
  });

  it('does not substitute an unchosen wallpaper for black or use an unplayable picture', () => {
    const broken = {
      ...wallpaper,
      pictures: [
        {
          mediaId: 'placeholder-unplayable',
          name: 'Unreadable picture',
          missing: false,
          unplayable: 'Unreadable',
        },
      ],
    };
    expect(wallpaperRowModel({ ...view, wallpapers: [broken], chosenId: broken.id }, false)).toMatchObject({
      chosen: broken,
      thumbnailId: null,
    });
    expect(wallpaperRowModel({ ...view, chosenId: null }, false).chosen).toBeNull();
    expect(wallpaperRowModel(null, false).chosen).toBeNull();
  });

  it('keeps the current toggle command immediate and distinct from choosing', () => {
    const run = vi.fn();
    const onChoose = vi.fn();
    const row = WallpaperRowView({ on: false, view: null, keyText: 'F12', run, onChoose });
    const button = findButton(row, 'wallpaper-button');
    expect(button).toBeDefined();
    button?.props.onClick?.();
    expect(run).toHaveBeenCalledExactlyOnceWith('toggleWallpaper');
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('opens existing wallpaper access from the chooser without toggling the cover', () => {
    const run = vi.fn();
    const onChoose = vi.fn();
    const row = WallpaperRowView({ on: false, view: null, keyText: 'F12', run, onChoose });
    const chooser = findButton(row, 'wallpaper-choose');
    expect(chooser).toBeDefined();
    chooser?.props.onClick?.();
    expect(onChoose).toHaveBeenCalledExactlyOnceWith();
    expect(run).not.toHaveBeenCalled();
  });

  it('provides a live chooser callback and an accessible expanded state without inventing picker content', () => {
    const html = renderToStaticMarkup(
      createElement(WallpaperRowView, {
        on: true,
        view: null,
        keyText: 'F12',
        run: () => undefined,
        onChoose: () => undefined,
        pickerExpanded: true,
        pickerControls: 'current-wallpapers',
      }),
    );
    expect(html).toContain('data-testid="wallpaper-choose"');
    expect(html).toContain('aria-label="Choose the wallpaper"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="current-wallpapers"');
    expect(html).toContain('Wallpaper is on');
    expect(html).toContain('F12');
    expect(html).toContain('data-show-control=""');
    expect(html).not.toContain('role="dialog"');
  });

  it('is one key beside the folded column: the wallpaper’s picture, which opens the chooser and switches nothing', () => {
    const run = vi.fn();
    const onChoose = vi.fn();
    const rail = { on: true, view, keyText: 'F12', run, onChoose, rail: true };
    const row = WallpaperRowView(rail);
    expect(findButton(row, 'wallpaper-button')).toBeUndefined();
    findButton(row, 'wallpaper-choose')?.props.onClick?.();
    expect(onChoose).toHaveBeenCalledExactlyOnceWith();
    expect(run).not.toHaveBeenCalled();
    const draw = (more: object) =>
      renderToStaticMarkup(createElement(WallpaperRowView, { ...rail, ...more }));
    expect(draw({})).toContain('data-wallpaper-thumbnail="placeholder-picture"');
    expect(draw({})).toContain('aria-label="Wallpaper is on"');
    expect(draw({ on: false })).toMatch(/<button[^>]*aria-label="Wallpaper"[^>]*data-tip="Wallpaper"/u);
    // Over its own open chooser it has no tip, and with none chosen a sign in place of a black picture.
    expect(draw({ pickerExpanded: true })).not.toContain('data-tip');
    expect(draw({ view: null })).toContain('lucide-wallpaper');
    expect(draw({ view: null })).not.toContain('data-wallpaper-thumbnail');
  });
});
