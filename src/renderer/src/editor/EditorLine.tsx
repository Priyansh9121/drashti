import { useEngine } from '../engine/engine-store';
import { Words31 } from '../ui/movement/Answers31';
import { Button, IconButton } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { ZoomIn, ZoomOut } from '../ui/drawing/icons';
import type { SlideElement } from '../../../shared/slides/model';
import { WORDS_AS_PRINTED, WORDS_STAY } from '../../../shared/pdf/pdf-word-font';
import { writeAnew } from './AddTools';
import { useEditor } from './editor-store';
import { BESIDE_WHEN_NARROW } from './canvas/editor-fold';
import { findSlide, slideWord } from './ops';
import { PdfToolLine } from './pdf/PdfTools';
import { named } from './slide-actions';
import { type Zoom, zoomIn, zoomLabel, zoomOut } from './canvas/zoom';

/** What can be done next with what is chosen, for someone who has never been here; then how to let go of it. */
function hintFor(
  chosen: readonly SlideElement[],
  typing: boolean,
  empty: boolean,
  cut: boolean,
  word: 'slide' | 'page',
): [string, string?] {
  if (typing) return ['Type your words. Click beside them when you are done.'];
  const [one] = chosen;
  if (!one && cut) return ['The dark edges are cut off. Press Cut edges to bring them back.'];
  if (!one)
    return [empty ? `This ${word} is empty.` : `Click words or a picture on the ${word} to change it.`];
  if (chosen.length === 1 && one.name === WORDS_AS_PRINTED) return [WORDS_STAY];
  const how =
    chosen.length > 1
      ? 'Drag them to move them together.'
      : one.kind === 'text'
        ? 'Type to change these words, or drag them.'
        : 'Drag to move it, or a corner to change its size.';
  return [how, `Click beside the ${word} when done.`];
}

/**
 * The one line under the slide (alpha.31): what is being done, or was just done, else what can be done next; and
 * the zoom, which stood over the slide's corner. While a slide on the screens is shown or changed here, that saving
 * changes it there.
 */
export function EditorLine({
  doing,
  chosen,
  empty,
  cut,
  fit,
}: {
  /** What is under way, and takes a moment. */
  doing: string | null;
  chosen: readonly SlideElement[];
  empty: boolean;
  /** Edges are cut off this page: they are darker here, and seen nowhere else. */
  cut: boolean;
  fit: number;
}) {
  const done = useEditor((s) => (s.said?.doc === s.doc && !s.editing ? s.said.words : null));
  const said = doing ?? done;
  const typing = useEditor((s) => s.editing !== null);
  const pdfTool = useEditor((s) => s.pdfTool);
  const word = useEditor((s) => slideWord(s.doc));
  const printed = !pdfTool && chosen.length === 1 && chosen.find((one) => one.name === WORDS_AS_PRINTED);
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
  const [hint, letGo] = hintFor(chosen, typing, empty, cut, word);
  const set = (next: Zoom) => {
    useEditor.setState({ zoom: next });
  };
  return (
    <div
      className={cx(
        '@container/editor-line flex h-10 shrink-0 items-center gap-2 border-t border-line bg-panel px-3 text-sm leading-tight',
        BESIDE_WHEN_NARROW,
      )}
      data-testid="editor-line"
    >
      <p
        role="status"
        className={said && !pdfTool ? 'line-clamp-2 min-w-0 text-fg' : 'sr-only'}
        data-testid="editor-said"
      >
        {doing ? <Words31>{doing}</Words31> : done}
      </p>
      {pdfTool && <PdfToolLine tool={pdfTool} />}
      {!pdfTool && !said && (
        <p className={cx('line-clamp-2 min-w-0 text-muted', live && 'hidden @[52rem]/editor-line:block')}>
          {hint} {/* Only where two lines hold both: not beside every panel in the least window. */}
          {letGo && <span className="hidden @[32rem]/editor-line:inline-block">{letGo}</span>}
        </p>
      )}
      {printed && (
        <Button className="shrink-0" data-testid="write-anew" onClick={() => writeAnew(printed)}>
          Write it anew
        </Button>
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
          title={`Fit the ${word} to the window`}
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
