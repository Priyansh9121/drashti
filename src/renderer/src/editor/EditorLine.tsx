import { useEngine } from '../engine/engine-store';
import { Button, IconButton } from '../ui/Button';
import { cx } from '../ui/cx';
import { Undo2, ZoomIn, ZoomOut } from '../ui/icons';
import type { SlideElement } from '../../../shared/model';
import { useEditor } from './editor-store';
import { findSlide } from './ops';
import { theseNames } from './object-actions';
import { PdfToolLine } from './PdfTools';
import { named, slideWord } from './slide-actions';
import { undoAny } from './TextBoxEditor';
import { type Zoom, zoomIn, zoomLabel, zoomOut } from './zoom';

/** What can be done next with what is chosen, for someone who has never been here. */
function hintFor(
  chosen: readonly SlideElement[],
  typing: boolean,
  empty: boolean,
  word: 'slide' | 'page',
): string {
  if (typing) return 'Type your words. Click beside them when you are done.';
  const [one] = chosen;
  if (!one) return empty ? `This ${word} is empty.` : `Click words or a picture on the ${word} to change it.`;
  const how =
    chosen.length > 1
      ? 'Drag them to move them together.'
      : one.kind === 'text'
        ? 'Type to change these words, or drag them.'
        : `Drag ${theseNames(chosen)} to move it, or a corner to change its size.`;
  return `${how} Click beside the ${word} when you are done.`;
}

/**
 * The one line under the slide (alpha.31): what was just done, with its Undo beside it, else what can be done next; and
 * the zoom, which stood over the slide's corner. While a slide on the screens is shown or changed here, that saving
 * changes it there.
 */
export function EditorLine({
  chosen,
  empty,
  fit,
}: {
  chosen: readonly SlideElement[];
  empty: boolean;
  fit: number;
}) {
  const said = useEditor((s) => (s.said && s.said.doc === s.doc && !s.editing ? s.said.words : null));
  const typing = useEditor((s) => s.editing !== null);
  const pdfTool = useEditor((s) => s.pdfTool);
  const word = useEditor((s) => slideWord(s.doc));
  const zoom = useEditor((s) => s.zoom);
  const onScreens = useEngine((e) => e.state?.layers.slide?.slide.id.split('/')[0]);
  const live = useEditor((s) => {
    const slide = s.doc && onScreens ? findSlide(s.doc, onScreens) : undefined;
    if (!s.doc || !slide) return null;
    if (s.slideId === slide.id) return `This ${slideWord(s.doc)}`;
    return s.opened && findSlide(s.opened, slide.id) !== slide
      ? named(s.doc, [slide.id]).replace(/^./u, (c) => c.toUpperCase())
      : null;
  });
  const set = (next: Zoom) => {
    useEditor.setState({ zoom: next });
  };
  return (
    <div
      className="@container/editor-line flex h-10 shrink-0 items-center gap-2 border-t border-line bg-panel px-3 text-sm leading-tight"
      data-testid="editor-line"
    >
      <p
        role="status"
        className={said && !pdfTool ? 'line-clamp-2 min-w-0 text-fg' : 'sr-only'}
        data-testid="editor-said"
      >
        {said}
      </p>
      {pdfTool ? (
        <PdfToolLine tool={pdfTool} />
      ) : said ? (
        <Button size="sm" icon={Undo2} data-testid="editor-said-undo" onClick={undoAny}>
          Undo
        </Button>
      ) : (
        <p className={cx('line-clamp-2 min-w-0 text-muted', live && 'hidden @[52rem]/editor-line:block')}>
          {hintFor(chosen, typing, empty, word)}
        </p>
      )}
      {live && (
        <p className="ml-auto line-clamp-2 min-w-0 font-medium text-warning-fg" data-testid="editor-live">
          {live} is on the screens: saving changes it there.
        </p>
      )}
      <div role="group" aria-label="Zoom" className="ml-auto flex shrink-0 items-center gap-0.5">
        <IconButton
          icon={ZoomOut}
          size="sm"
          variant="ghost"
          label="Zoom out"
          tooltipSide="top"
          data-testid="zoom-out"
          onClick={() => {
            set(zoomOut(zoom, fit));
          }}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={zoom === 'fit'}
          aria-label={`Fit to the window (now ${zoomLabel(zoom, fit)})`}
          title="Fit the slide to the window"
          data-testid="zoom-fit"
          className="w-14 tabular-nums"
          onClick={() => {
            set('fit');
          }}
        >
          {zoomLabel(zoom, fit)}
        </Button>
        <IconButton
          icon={ZoomIn}
          size="sm"
          variant="ghost"
          label="Zoom in"
          tooltipSide="top"
          data-testid="zoom-in"
          onClick={() => {
            set(zoomIn(zoom, fit));
          }}
        />
      </div>
    </div>
  );
}
