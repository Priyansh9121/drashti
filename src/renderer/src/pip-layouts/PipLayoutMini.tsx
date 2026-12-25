import type { CSSProperties } from 'react';
import type { PipLayout, PipLayoutBoxKind } from '../../../shared/pip/pip-layouts';
import { cx } from '../ui/drawing/cx';

/*
 * A Picture in Picture layout, small (alpha.28, P10): a 16:9 picture of where its boxes sit, the slides light and the
 * speaker blue, bottom to top, on its colour. For the layout editor's list and the Picture in Picture window's picker.
 * A picture only: the layout's name is said beside it.
 */

/** The boxes' colours in every appearance: a picture of a screen, not part of the window's own look. */
export const PIP_MINI_COLOURS: Record<PipLayoutBoxKind, string> = { slides: '#e8eaee', speaker: '#6f86b0' };

export function PipLayoutMini({ layout, className }: { layout: PipLayout; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-own-colours=""
      data-pip-layout-mini={layout.id}
      className={cx(
        'relative inline-block aspect-video w-12 shrink-0 overflow-hidden rounded-[2px]',
        className,
      )}
      style={{ background: layout.background === '#000000' ? '#1c1f26' : layout.background }}
    >
      {layout.boxes.map((b) => {
        const style: CSSProperties = {
          position: 'absolute',
          left: `${String(b.x * 100)}%`,
          top: `${String(b.y * 100)}%`,
          width: `${String(b.width * 100)}%`,
          height: `${String(b.height * 100)}%`,
          background: PIP_MINI_COLOURS[b.kind],
          borderRadius: b.rounded ? 1 : 0,
          outline: b.border ? '1px solid rgba(255, 255, 255, 0.85)' : undefined,
        };
        return <span key={b.kind} data-box={b.kind} style={style} />;
      })}
    </span>
  );
}
