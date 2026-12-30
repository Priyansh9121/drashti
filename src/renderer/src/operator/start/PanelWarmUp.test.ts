import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  KIND_KEEP_MS,
  keeperMove,
  keeperShift,
  onWholePixels,
  PanelKindKeeper,
  PanelWarmUp,
} from './PanelWarmUp';
import {
  StructuralWarmUp,
  structuralWarmGeometry,
  structuralWarmSlot,
} from '../../ui/panels/structure-warm-up';

/*
 * The Stream panel's pieces drawn unseen with the LIVE picture's warm-up (Session 60, X21's second part). A graphics
 * chip draws a tile that holds a path (an icon) multisampled and one with none plainly, and makes each kind of drawing
 * once for each: so the pieces come twice, once beside icons and once with none, each in a layer of its own; and on
 * whole device pixels, as the panel draws them (a box between pixels is drawn another way, its edges smoothed).
 */

const markup = () => renderToStaticMarkup(createElement(PanelWarmUp));
/** The real panel's words, which a test may look for while the warm-up is still drawn. */
const PANEL_WORDS = ['Go live', 'Window for Zoom', 'Stream settings', 'Close stream', 'Starting the stream'];

/** Each layer of pieces (the root's children), as markup. */
function layers(html: string): string[] {
  const doc = html.replace(/^<div[^>]*>/u, '').replace(/<\/div>$/u, '');
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (const m of doc.matchAll(/<(\/?)div\b[^>]*>/gu)) {
    if (m[1] === '') {
      if (depth === 0) start = m.index;
      depth++;
    } else {
      depth--;
      if (depth === 0) out.push(doc.slice(start, m.index + m[0].length));
    }
  }
  return out;
}

describe('the Stream panel’s pieces, warmed unseen', () => {
  it('come twice, each in a layer of its own under brightness(0): one beside icons, one with none', () => {
    const [withIcons = '', plain = ''] = layers(markup());
    for (const layer of [withIcons, plain]) {
      expect(layer).toContain('will-change-transform');
      expect(layer).toContain('[filter:brightness(0)]');
      // The primary button (its gradient, inset light, ring and glow), a card's and the sheet's shadows, the dim, the
      // Program box's picture.
      expect(layer).toContain('from-primary-hi');
      expect(layer).toContain('shadow-primary');
      expect(layer).toContain('shadow-card');
      expect(layer).toContain('shadow-overlay');
      expect(layer).toContain('bg-black/60');
      expect(layer).toContain('<canvas');
      // A see-through fill under rounded corners narrower than their radius (rounded-lg, 8 px: a 4 px bar), and the
      // meter's quiet bar the same.
      expect(layer).toMatch(/overflow-hidden rounded-lg"><span class="block h-full w-1 bg-black\/60"/u);
      expect(layer).toMatch(/rounded-full[^"]*"><span class="block h-full w-1 bg-success"/u);
      // The sheet's shadow where its box is not: the box just above a clip, its shadow's tail inside it.
      expect(layer).toMatch(
        /overflow-hidden"><span class="absolute -top-14 left-2 block h-14 w-14 [^"]*shadow-overlay"/u,
      );
    }
    expect(withIcons).toContain('<svg');
    expect(withIcons).toContain('data-waiting="joining"');
    expect(plain).not.toContain('<svg');
    // The new look's own two, drawn plainly as the panel opened (stream-panel-warm.spec.ts :107, 24 Dec): a box's inset
    // shadow hardly blurred, and the bead of a switch (buttons.css: the track's mark, the bead straight in it).
    expect(plain).toContain('box-shadow:inset 0 1px 1px #000');
    expect(plain).toMatch(/<span data-toggle-track=""[^>]*><span class="[^"]*\brounded-full"/u);
  });

  it('has every layer of its own black, the pouring panel’s cut with them: one tile whole, between pixels', () => {
    const own = [...markup().matchAll(/<\w+[^>]*will-change[^>]*>/gu)].map(([tag]) => tag);
    // A count's figure at rest but for a hair is black by its own colour: another filter would be another kind.
    const figure = own.filter((tag) => tag.includes('blur(0.01px)'));
    expect(figure).toHaveLength(1);
    expect(figure[0]).toMatch(/\btext-black\b.*scale\(0\.998\);opacity:0\.998;filter:blur\(0\.01px\)/u);
    for (const tag of own) if (tag !== figure[0]) expect(tag).toContain('[filter:brightness(0)]');
    // Two pixels more on each side make 64, a tile: a pixel more or less and the compositor draws a part of one.
    const cut = own.filter((tag) => tag.includes('mask-image'));
    expect(cut).toHaveLength(1);
    expect(cut[0]).toMatch(/width:60px;height:60px;transform:translate\(0\.5px, 0\.5px\)/u);
  });

  it('can’t be reached or read out, has no button, and its words are none of the panel’s', () => {
    const html = markup();
    expect(html).toMatch(/^<div[^>]*aria-hidden="true"[^>]*inert=""[^>]*data-chip-warm-up=""/u);
    expect(html.match(/data-testid=/gu)).toHaveLength(1);
    // Nothing in it is a button: the window's one primary stays its own (first-start.spec.ts, next-thing.spec.ts).
    expect(html).not.toContain('<button');
    expect(html).not.toContain('data-variant');
    for (const words of PANEL_WORDS) expect(html).not.toContain(words);
  });

  it('has the preview’s picture beneath, unfiltered: a canvas the graphics chip draws, under rounded corners', () => {
    // At least 128 x 129 px, so Chromium draws it on the GPU as a layer of its own (smaller, it is drawn in its tile).
    expect(markup()).toMatch(
      /^<div[^>]*><span class="absolute [^"]*overflow-hidden rounded-lg[^"]*"><canvas width="320" height="180"/u,
    );
    const [withIcons = '', plain = ''] = layers(markup());
    expect(withIcons + plain).not.toContain('width="320"');
  });

  it('draws the sheet’s shadow tail whole: its box just above the clip, wider and taller than twice the spread', () => {
    // A blurred shadow is drawn with its own box cut out; only where the box is outside the tile's clip is it drawn with
    // no clip (the panel's sheet is as tall as the window: the tail below it). The overlay's spread is -18 px less the
    // Layouts' grown corners (Ek's 4: -22), and a box no more than twice that has no shadow at all (stream-panel-warm
    // .spec.ts :107, GA28: "AnalyticBlurRenderStep + SolidColor SrcOver" new as the panel opened).
    for (const layer of layers(markup())) {
      const [, top = '0', h = '0', w = '0'] =
        /overflow-hidden"><span class="absolute -top-(\d+) [^"]*\bh-(\d+) w-(\d+) [^"]*shadow-overlay"/u.exec(
          layer,
        ) ?? [];
      expect(top, 'the box just above the clip').toBe(h);
      for (const side of [h, w]) expect(Number(side) * 4).toBeGreaterThan(2 * 22);
    }
  });

  it('starts on a whole device pixel', () => {
    expect(onWholePixels(10, 3, 1)).toEqual({ dx: 0, dy: 0 });
    expect(onWholePixels(10.5, 3.25, 1)).toEqual({ dx: 0.5, dy: -0.25 });
    // Two device pixels a CSS pixel: a half is whole already, a quarter is not.
    expect(onWholePixels(10.5, 3.25, 2)).toEqual({ dx: 0, dy: 0.25 });
    // A ratio it cannot read counts as one.
    expect(onWholePixels(10.5, 3, Number.NaN)).toEqual({ dx: 0.5, dy: 0 });
    expect(onWholePixels(Number.NaN, 3, 1)).toEqual({ dx: 0, dy: 0 });
  });
});

/*
 * The primary button's kind kept in use (the owner's "A + keep tracing", Q60-9). The warm-up makes it at the start, but
 * the GPU's pipeline cache drops a kind left unused for minutes: in the Performance check's step, about seven minutes
 * in, the Stream panel's Go live made it again (its compile 184 ms on CI's Mac, the hall's frame 183 ms: x21-macos-21's
 * trace). So the LIVE heading keeps a tiny copy of it, drawn again every KIND_KEEP_MS under a cover of the panel's own
 * colour: the gradient and its inset light under rounded corners, beside an icon (a tile with a path is multisampled).
 */
describe('the primary button’s kind, kept in use', () => {
  const keeper = () => renderToStaticMarkup(createElement(PanelKindKeeper));

  it('draws the primary’s gradient and inset light under rounded corners beside an icon, a layer of its own', () => {
    const html = keeper();
    expect(html).toMatch(/^<span[^>]*aria-hidden="true"[^>]*inert=""[^>]*data-chip-warm-up=""/u);
    expect(html).toContain('will-change-transform');
    expect(html).toMatch(/rounded-lg[^"]*bg-linear-to-b from-primary-hi via-primary via-55% to-primary-lo/u);
    expect(html).toContain('shadow-[inset_0_1px_0_var(--depth-primary-top)]');
    expect(html).toContain('<svg');
    expect(html).not.toContain('<button');
  });

  it('is hidden under a cover of the panel’s colour drawn after it, a pixel larger all round', () => {
    const html = keeper();
    const cover = html.lastIndexOf('<span class="absolute inset-px bg-panel"');
    expect(cover).toBeGreaterThan(html.indexOf('from-primary-hi'));
    expect(html).toMatch(/<span class="absolute inset-\[2px\] [^"]*from-primary-hi/u);
  });

  it('leaves its layer’s edge uncovered: a tile all of one colour is never drawn (Chromium shows it as that colour)', () => {
    // The cover is inset a pixel from the layer, so the layer is not one colour: x21-macos-25's trace at 94b70d52,
    // with the cover filling the layer, still made the primary's kind new at the step.
    expect(keeper()).not.toContain('class="absolute inset-0 bg-panel"');
  });

  it('starts on a whole device pixel, wherever the heading falls', () => {
    // Measured with the shift it has, so a second look keeps a whole pixel.
    expect(keeperShift({ left: 720.5, top: 63.25 }, { dx: 0, dy: 0 }, 1)).toEqual({ dx: 0.5, dy: -0.25 });
    expect(keeperShift({ left: 721, top: 63 }, { dx: 0.5, dy: -0.25 }, 1)).toEqual({ dx: 0.5, dy: -0.25 });
    expect(keeperShift({ left: 720, top: 63 }, { dx: 0, dy: 0 }, 2)).toEqual({ dx: 0, dy: 0 });
  });

  it('draws it again the same way: the whole button a pixel down, never its background moved within it', () => {
    // Its background moved a pixel within its box (background-position 0 1px, a24-streamwarm) was drawn as a repeated
    // picture: CI's Mac made two kinds of its own at the keeper's first step, 20 s after the window opened (the gradient
    // drawn into a picture first, then that picture under the rounded corners), as the Stream panel's test traced.
    const still = keeperMove(false, 1);
    const moved = keeperMove(true, 1);
    expect(still).toEqual({});
    expect(moved).toEqual({ transform: 'translateY(1px)' });
    for (const step of [still, moved])
      expect(Object.keys(step).some((k) => k.startsWith('background'))).toBe(false);
    expect(keeper()).not.toContain('background-position');
  });

  it('moves it one device pixel at any screen scale, so its edge never reaches past the cover', () => {
    // The review of streamwarm 793ac30a4: a whole CSS pixel down put the button's bottom edge on the cover's edge, and at
    // Windows' 125 %, 175 % and 225 % a strip of its border showed below the cover, 20 s in every 40 s (measured).
    for (const ratio of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3]) {
      expect(keeperMove(false, ratio), `${String(ratio)}: at rest`).toEqual({});
      expect(keeperMove(true, ratio), `${String(ratio)}: moved`).toEqual({
        transform: `translateY(${String(1 / ratio)}px)`,
      });
    }
    // A ratio not known (none, or nonsense) moves it a CSS pixel, as at 1.
    expect(keeperMove(true, 0)).toEqual({ transform: 'translateY(1px)' });
    expect(keeperMove(true, Number.NaN)).toEqual({ transform: 'translateY(1px)' });
  });

  it('keeps a gradient of many stops and the shade of a box out of sight beside it, with no icon: drawn once a pixel', () => {
    // Made at the start and dropped by the time the Stream panel opened, in Pearl Night: a show makes some 550 kinds by
    // then, and the cache holds 512 (stream-panel-warm.spec.ts, 25 Dec 2026).
    const [first = '', flat = ''] = keeper().split(/(?=<span[^>]*data-testid="panel-kind-keeper")/u);
    expect(first).toContain('<svg');
    // The panel's soft shade under round corners, beside an icon: drawn multisampled (seen made anew, 26 Dec 2026).
    expect(first).toMatch(/overflow-hidden rounded-lg.*<svg.*box-shadow:0 28px 4px/u);
    expect(flat).toMatch(/^<span[^>]*aria-hidden="true"[^>]*inert=""[^>]*data-chip-warm-up=""/u);
    expect(flat).toMatch(/class="[^"]*overflow-hidden will-change-transform"/u);
    expect(flat).not.toContain('<svg');
    expect(/linear-gradient\(([^)]*)\)/u.exec(flat)?.[1]?.split(',').length).toBeGreaterThan(8);
    expect(flat).toContain('box-shadow:0 28px 4px');
    expect(flat.lastIndexOf('<span class="absolute inset-px bg-panel"')).toBeGreaterThan(
      flat.indexOf('box-shadow'),
    );
  });

  it('has the whole of that shade under its cover, at rest and moved: not one pixel of the window changes (alpha.33)', () => {
    const flat = keeper().split(/(?=<span[^>]*data-testid="panel-kind-keeper")/u)[1] ?? '';
    // In the layer, 16 high: it is cut 2 in all round, moves one device pixel, and its cover goes from 1 to 15.
    expect(flat).toMatch(
      /<span class="absolute inset-\[2px\] overflow-hidden"[^>]*>.*box-shadow:0 28px 4px/u,
    );
    expect(flat).toMatch(/<span class="absolute inset-px bg-panel">/u);
    // As high as the panel's: a box one pixel high has another kind of shade (stream-panel-warm.spec.ts).
    expect(flat).toContain('h-[3px]');
  });

  it('keeps the picture the compositor draws under rounded corners: two clear ones in a see-through group', () => {
    const [, , picture = ''] = keeper().split(/(?=<span[^>]*data-testid="panel-kind-keeper")/u);
    expect(picture).toMatch(/^<span[^>]*aria-hidden="true"[^>]*inert=""[^>]*data-chip-warm-up=""/u);
    expect(picture).toMatch(/^<span[^>]*class="[^"]*opacity-\[0\.999\] will-change-\[opacity\]"/u);
    expect(picture).toContain('overflow-hidden rounded-sm');
    expect(picture.match(/<canvas[^>]*will-change-transform/gu)).toHaveLength(2);
    // Clear all through: they need no cover, and an opaque one would have the compositor leave them out.
    expect(picture).not.toContain('bg-');
  });

  it('draws it again often enough to stay in the GPU’s cache', () => {
    expect(KIND_KEEP_MS).toBeGreaterThanOrEqual(5_000);
    expect(KIND_KEEP_MS).toBeLessThanOrEqual(30_000);
  });
});

describe('structural drawing is made during the real warm-up', () => {
  it('draws the sheet, focus outline and rounded drag edges outside brightness filters', () => {
    const html = renderToStaticMarkup(createElement(StructuralWarmUp));
    expect(html).toContain('data-warm-structure');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('inert=""');
    expect(html).toContain('border-accent');
    expect(html).toContain('outline');
    expect(html).toContain('<svg');
    expect(html).toContain('shadow-overlay');
    expect(html).not.toMatch(/brightness|opacity:0(?:[;"}]|$)|display:none|visibility:hidden/u);
    expect(html).not.toContain('<button');
    expect(html).not.toContain('data-testid');
  });
});

describe('structural warm-up draws native operator pixels instead of scaled slide pixels', () => {
  it('counter-scales the paper so a 196 px search field is still 196 operator pixels', () => {
    expect(structuralWarmGeometry(1920, 1080, 320, 180)).toEqual({
      left: 96,
      top: 96,
      width: 288,
      height: 148,
      transform: 'scale(6, 6)',
      transformOrigin: '0 0',
    });
  });

  it('paints all three Cover and four structural copies for at least two frames in the existing three steady passes', () => {
    const slots = Array.from({ length: 21 }, (_, frame) => structuralWarmSlot(frame));
    for (let slot = 0; slot < 7; slot++)
      expect(slots.filter((seen) => seen === slot).length).toBeGreaterThanOrEqual(2);
    expect(slots.slice(0, 6)).toEqual([0, 0, 1, 1, 2, 2]);
    // The painted wide Cover needs its four whole/half places, each for two frames.
    expect(slots.filter((slot) => slot === 2)).toHaveLength(8);
  });

  it('places the native grid on whole device pixels even when the LIVE box is between them', () => {
    const placed = structuralWarmGeometry(1920, 1080, 320, 180, 0.25, 0.5, 2);
    expect(placed?.left).toBe(97.5);
    expect(placed?.top).toBe(96);
  });

  it('draws the actual native search field and a composited RGBA picture beside the rounded feedback', () => {
    const html = renderToStaticMarkup(createElement(StructuralWarmUp));
    expect(html).toContain('type="search"');
    expect(html).toContain('width="320" height="180"');
    expect(html).toContain('will-change:transform, opacity');
  });
});

// Its icon, as "This playlist is empty" draws it (ListPlus, 20 px, 1.5 stroke): no lamp there since 11 Dec 2026 (the
// owner, of the diya above "Nothing chosen yet" and in the empty places: "Both of those"); until then the compact lamp
// (viewBox 240 470 544 410) with its wisp.
it('warms the empty playlist’s native dashed rounded border and its icon, no lamp, before its first selection', () => {
  const html = renderToStaticMarkup(createElement(StructuralWarmUp));
  expect(html).toContain('border-dashed');
  // Re-pinned 12 Dec 2026 (alpha.28 UI P2, was the icon straight inside the dashed edge, placed by its own classes): the
  // icon on the empty places' tile, as every empty place draws it now, the tile placed, the icon with no class of its own.
  expect(html).toMatch(
    /border-dashed[^"]*"><span aria-hidden="true" data-empty-tile="" class="[^"]*\bempty-tile\b[^"]*"><svg [^>]*width="20" height="20"[^>]*stroke-width="1\.5"[^>]*class="lucide lucide-list-plus"/,
  );
  expect(html).not.toContain('viewBox="240 470 544 410"');
  expect(html).not.toContain('lamp-wisp');
});

it('warms the Library’s editable native search decoration without making it reachable', () => {
  const html = renderToStaticMarkup(createElement(StructuralWarmUp));
  expect(html).toContain('type="search"');
  expect(html).toContain('inert=""');
  // Match the real editable search control; its inert parent keeps the warm copy unreachable.
  expect(html).not.toContain('readOnly=""');
});
