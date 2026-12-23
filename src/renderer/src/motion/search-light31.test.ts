import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEARCHES31 } from './answers-bindings31';
import { discAt31, drawnFrames31, EDGE31, lightFrames31, round31 } from './edge-light31';
import { handed31 } from './search-light31';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

/** The way of the light round an edge, and which press gives a search box its light. The app: tests/e2e/a31-stack.spec.ts. */
describe('once round an edge', () => {
  it('goes the way a clock does from where it was pressed, and back to there', () => {
    expect(round31(200, 30, 50).map(({ x, y }) => [x, y])).toEqual([
      [50, 0],
      [200, 0],
      [200, 30],
      [0, 30],
      [0, 0],
      [50, 0],
    ]);
  });

  it('is as quick on a short side as on a long one', () => {
    const way = round31(200, 30, 50);
    expect(way[0]?.at).toBe(0);
    expect(way.at(-1)?.at).toBe(1);
    for (const [i, stop] of way.entries()) {
      const last = way[i - 1];
      if (!last) continue;
      const far = Math.abs(stop.x - last.x) + Math.abs(stop.y - last.y);
      expect((stop.at - last.at) * 460).toBeCloseTo(far, 6);
    }
  });

  it('sets off on the edge, however far outside it the press was', () => {
    expect(round31(200, 30, -40)[0]).toMatchObject({ x: 0, y: 0 });
    expect(round31(200, 30, 900)[0]).toMatchObject({ x: 200, y: 0 });
    expect(round31(0, 0).every(({ at }) => at === 0)).toBe(true);
  });

  it('has the middle of its disc on the edge, also under a frame that stands further out', () => {
    const way = round31(200, 30, 50);
    expect(lightFrames31(way, 130)[0]?.['transform']).toBe(discAt31(50, 0, 130));
    expect(lightFrames31(way, 130, 9)[1]?.['transform']).toBe(discAt31(209, 9, 130));
    expect(discAt31(50, 0, 130)).toBe('translate(-15px, -65px)');
  });

  it('draws nothing of the edge at first, what it has passed on its way, and all of it in the end', () => {
    const frames = drawnFrames31(round31(200, 30, 50), 200, 30).map((frame) => String(frame['clipPath']));
    const points = frames.map((cut) => cut.slice('polygon('.length, -1).split(', '));
    // The same points in each, so that one cut turns into the next.
    expect(new Set(points.map((cut) => cut.length))).toEqual(new Set([7]));
    expect(points.every(([middle]) => middle === '100px 15px')).toBe(true);
    expect(new Set(points[0]?.slice(1))).toEqual(new Set(['50px 0px']));
    expect(points[2]?.slice(1, 4)).toEqual(['50px 0px', '200px 0px', '200px 30px']);
    expect(points.at(-1)?.slice(1)).toEqual([
      '50px 0px',
      '200px 0px',
      '200px 30px',
      '0px 30px',
      '0px 0px',
      '50px 0px',
    ]);
  });

  it('is drawn as wide as it is reckoned', () => {
    const css = read('motion/edge-light31.css');
    expect(css).toContain(`border: ${String(EDGE31.wide)}px solid var(--edge31, `);
    expect(css).toContain(
      `inset: -${String(EDGE31.glow)}px;\n    padding: ${String(EDGE31.glow + EDGE31.wide)}px;`,
    );
  });
});

/** Stands in for a page's part: only what is asked of it here is there. */
const part = (search: { contains: (other: unknown) => boolean } | null) =>
  ({ closest: (selector: string) => (selector === "[role='search']" ? search : null) }) as unknown as Element;

describe('a search box given the hand', () => {
  it('has it from a press on the box, just now', () => {
    const box = part(null);
    expect(handed31(box, { on: box, at: 1000 }, 1005)).toBe(true);
    expect(handed31(box, { on: box, at: 1000 }, 1900)).toBe(false);
  });

  it('has it from its own magnifying glass, and from nothing else: a key, or the button a dialog came out of', () => {
    const glass = part(null);
    const elsewhere = part(null);
    const box = part({ contains: (other) => other === glass });
    expect(handed31(box, { on: glass, at: 1000 }, 1050)).toBe(true);
    expect(handed31(box, { on: elsewhere, at: 1000 }, 1050)).toBe(false);
    expect(handed31(box, { on: null, at: -Infinity }, 1050)).toBe(false);
  });

  it('is every search box the operator has', () => {
    expect(SEARCHES31).toBe("input[type='search'], [role='search'] input, input[data-search31]");
    for (const path of [
      'operator/PresentationList.tsx',
      'shastra/ShastraPanel.tsx',
      'shastra/PassagePicker.tsx',
      'appearance/AppearanceDialog.tsx',
      'help/GuidesDialog.tsx',
      'help/ManualDialog.tsx',
      'help/ReportDialog.tsx',
      'library/KirtanBundleExport.tsx',
      'lower-thirds/studio/FindBox.tsx',
      'playlists/AddVideoDialog.tsx',
      'playlists/TemplateDialogs.tsx',
      'access-list/AccessListApp.tsx',
    ])
      expect(read(path), path).toContain('type="search"');
    for (const path of ['playlists/PlaylistFind.tsx', 'editor/FindPanel.tsx'])
      expect(read(path), path).toContain('role="search"');
    expect(read('editor/MediaPicker.tsx')).toContain('data-search31=""');
    // Each window that has one of them moves by the one motion of the app's windows, which has the light.
    expect(read('ui/use-console-motion30.ts')).toContain('installSearchLight31(doc)');
  });
});
