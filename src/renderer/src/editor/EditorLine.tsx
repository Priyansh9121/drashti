import { Button, IconButton } from '../ui/Button';
import { Undo2, ZoomIn, ZoomOut } from '../ui/icons';
import type { SlideElement } from '../../../shared/model';
import { useEditor } from './editor-store';
import { chosenName } from './object-actions';
import { PdfToolLine } from './PdfTools';
import { undoAny } from './TextBoxEditor';
import { type Zoom, zoomIn, zoomLabel, zoomOut } from './zoom';

/** What can be done next with what is chosen, for someone who has never been here. */
function hintFor(chosen: readonly SlideElement[], typing: boolean, empty: boolean): string {
  if (typing) return 'Type your words. Click beside them when you are done.';
  if (chosen.length > 1) return 'Drag them to move them together.';
  const [one] = chosen;
  if (one?.kind === 'text')
    return 'Type to change these words. Drag them to move them, or a corner to make their box larger.';
  if (one) return `Drag ${chosenName([one]).toLowerCase()} to move it, or a corner to change its size.`;
  return empty ? 'This slide is empty.' : 'Click words or a picture on the slide to change it.';
}

/**
 * The one line under the slide (alpha.31): what was just done, with its Undo beside it, else what can be done next; and
 * the zoom, which stood over the slide's corner.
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
  const zoom = useEditor((s) => s.zoom);
  const set = (next: Zoom) => {
    useEditor.setState({ zoom: next });
  };
  return (
    <div
      className="flex h-10 shrink-0 items-center gap-2 border-t border-line bg-panel px-3 text-sm"
      data-testid="editor-line"
    >
      <p
        role="status"
        className={said && !pdfTool ? 'min-w-0 truncate text-fg' : 'sr-only'}
        data-testid="editor-said"
      >
        {said}
      </p>
      {pdfTool ? (
        <PdfToolLine tool={pdfTool} said={said !== null} />
      ) : said ? (
        <Button size="sm" icon={Undo2} data-testid="editor-said-undo" onClick={undoAny}>
          Undo
        </Button>
      ) : (
        <p className="min-w-0 truncate text-muted">{hintFor(chosen, typing, empty)}</p>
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
