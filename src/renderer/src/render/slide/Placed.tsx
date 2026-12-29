import type { CSSProperties, ReactNode } from 'react';
import { useRef } from 'react';
import type { Size } from '../../../../shared/screens/scaling';
import { placementTransform } from '../../../../shared/screens/scaling';
import type { ScreenPart } from '../../../../shared/screens/screen-geometry';
import { partClip, placePart } from '../../../../shared/screens/screen-geometry';
import type { ScalingMode } from '../../../../shared/screens/screens';
import { useElementSize } from './useElementSize';
import { onWholePixels } from './whole-pixels';

/**
 * Draw `children` at `content` size, scaled into a box of known size. With a `part` (x27: a screen's share of one wide
 * picture), only that slice of the content, placed as the content would be, the rest clipped away; unless `clip` is
 * false (a picture warped out of square: render/slide/canvas-clip.ts), when what covers the rest is the page's.
 */
export function Placed({
  content,
  box,
  mode,
  part = null,
  clip: clipped = true,
  wholePixels = false,
  children,
}: {
  content: Size;
  box: Size;
  mode: ScalingMode;
  part?: ScreenPart | null;
  clip?: boolean;
  /**
   * A screen's whole picture (alpha.27, ui-output12): fitted on whole pixels, a side within 1% of the box filling it,
   * so no half-drawn line or 1 px gap shows at its edges (render/slide/whole-pixels.ts). Not a part of a wide picture.
   */
  wholePixels?: boolean;
  children: ReactNode;
}) {
  const placed = placePart(content, part, box, mode);
  const p = wholePixels && part === null ? onWholePixels(placed, content, box, mode) : placed;
  const clip = clipped ? partClip(content, part) : undefined;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: content.width,
        height: content.height,
        transformOrigin: '0 0',
        transform: placementTransform(p),
        ...(clip === undefined ? {} : { clipPath: clip }),
      }}
    >
      {children}
    </div>
  );
}

/**
 * Like Placed, but the box is this element's own size. `className` must give
 * it a position (relative or absolute) and a size, for example
 * "relative aspect-video w-full" or "absolute inset-0". `style` goes on the box itself: an output's whole picture
 * warped (x27, output/main.tsx); its size is measured without it. `clip` false (a picture warped out of square,
 * render/slide/canvas-clip.ts): the box clips nothing, nor the part.
 */
export function PlacedInParent({
  content,
  mode,
  className,
  children,
  fractional = false,
  part = null,
  style,
  clip = true,
  wholePixels = false,
  sameFrame = false,
}: {
  content: Size;
  mode: ScalingMode;
  className: string;
  children: ReactNode;
  fractional?: boolean;
  part?: ScreenPart | null;
  style?: CSSProperties;
  clip?: boolean;
  /** A screen's whole picture on whole pixels (Placed). */
  wholePixels?: boolean;
  /** The operator window's: never behind its box while that window is made larger or smaller (useElementSize). */
  sameFrame?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useElementSize(ref, fractional, sameFrame);
  return (
    <div
      ref={ref}
      className={clip ? `overflow-hidden ${className}` : className}
      data-box={`${box.width}x${box.height}`}
      style={style}
    >
      {box.width > 0 && (
        <Placed
          content={content}
          box={box}
          mode={mode}
          part={part}
          clip={clip}
          wholePixels={wholePixels && !fractional}
        >
          {children}
        </Placed>
      )}
    </div>
  );
}
