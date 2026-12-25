import { useEffect, useRef, useState } from 'react';
import type { RenderSlide } from '../../../shared/slides/model';
import type { EditDoc, EditSlide } from '../../../shared/decks/slide-edit';
import { renderEditedSlide } from '../../../shared/slides/slide-design';
import { OversetWatch } from '../render/letters/measure';
import { PlacedInParent } from '../render/slide/Placed';
import { SlideView } from '../render/slide/SlideView';
import type { Nearing31 } from '../ui/lists/in-sight';

const drawn = new WeakMap<EditSlide, { doc: EditDoc; at: number; picture: RenderSlide }>();

/** A slide as it is drawn, made again only when the slide, what is behind every slide or the size is another. */
export function pictureOf(doc: EditDoc, slide: EditSlide, at: number): RenderSlide {
  const kept = drawn.get(slide);
  if (
    kept?.at === at &&
    kept.doc.master === doc.master &&
    kept.doc.width === doc.width &&
    kept.doc.height === doc.height
  )
    return kept.picture;
  const picture = renderEditedSlide(doc, slide);
  drawn.set(slide, { doc, at, picture });
  return picture;
}

/**
 * A slide drawn small, as wide as what it is in, and only once it is near what is in sight of its list (`nearing`, one
 * for the list: ui/lists/in-sight.ts), or at once: two hundred of them drawn as a list opened held the window up.
 */
export function SmallSlide({
  picture,
  nearing,
  atOnce,
  onOver,
  shape,
}: {
  picture: RenderSlide;
  nearing: Nearing31;
  atOnce: boolean;
  /** Told as words begin or cease to run past a box on it. */
  onOver?: (over: boolean) => void;
  /** Its room, width by height, where that is not a wide screen's: a PDF's upright pages. */
  shape?: number;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(atOnce);
  useEffect(() => {
    if (near || !box.current) return;
    return nearing(box.current, () => {
      setNear(true);
    });
  }, [near, nearing]);
  return (
    <span
      ref={box}
      className="pointer-events-none relative block aspect-video w-full bg-black"
      style={shape === undefined ? undefined : { aspectRatio: shape }}
      data-a11y-picture
    >
      {near && (
        <PlacedInParent fractional content={picture} mode="fit" className="absolute inset-0">
          {onOver ? (
            <OversetWatch onChange={onOver}>
              <SlideView slide={picture} media="still" />
            </OversetWatch>
          ) : (
            <SlideView slide={picture} media="still" />
          )}
        </PlacedInParent>
      )}
    </span>
  );
}
