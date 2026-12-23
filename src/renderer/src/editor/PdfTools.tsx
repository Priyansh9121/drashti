import type { ReactNode } from 'react';
import { PDF_CUT_WAIT, PDF_PAGES_WAIT_NOTE } from '../../../shared/pdf-work';
import { Button } from '../ui/Button';
import {
  Circle,
  Copy,
  Crop,
  Download,
  FilePlus,
  Highlighter,
  LayoutGrid,
  Pencil,
  Presentation,
  RectangleHorizontal,
  Replace,
  RotateCw,
  Rows2,
  Scissors,
  Strikethrough,
  Type,
  Underline,
  type Icon,
} from '../ui/icons';
import { useEditor } from './editor-store';
import type { PdfCanvasTool } from './pdf-marks';
import { Cluster, Divider, GROUP_ROW } from './RibbonParts';

/*
 * What can be done with a PDF's page, in words anyone knows (alpha.31): on the page, the marks and words; to the page, or
 * to all the pages ticked in the list, the rest. `all`: the jobs few people need too, after the others.
 */

/** Each tool of the page: its button, and what to do once it is on. */
const PAGE_TOOLS: Record<PdfCanvasTool, { name: string; icon: Icon; how: string }> = {
  highlight: { name: 'Highlight', icon: Highlighter, how: 'Drag over the words to colour them.' },
  underline: { name: 'Underline', icon: Underline, how: 'Drag along under the words.' },
  circle: { name: 'Circle', icon: Circle, how: 'Drag across the words to put a ring round them.' },
  draw: { name: 'Draw', icon: Pencil, how: 'Draw on the page.' },
  write: { name: 'Write', icon: Type, how: 'Press the page where the words go, then type.' },
  strike: { name: 'Cross out', icon: Strikethrough, how: 'Drag along through the words.' },
  cover: {
    name: 'Cover',
    icon: RectangleHorizontal,
    how: 'Drag over the part to hide in black. Its words stay in the file underneath.',
  },
};
const FRONT: readonly PdfCanvasTool[] = ['highlight', 'underline', 'circle', 'draw', 'write'];
const RARE: readonly PdfCanvasTool[] = ['strike', 'cover'];

export interface PdfToolsProps {
  /** The rare jobs too. */
  all?: boolean;
  /** The page tool that is on, until it is pressed again. */
  tool: PdfCanvasTool | null;
  /** The words chosen on the page are so already. */
  underlined: boolean;
  struckThrough: boolean;
  /** How many pages what is done to pages is done to. */
  pages: number;
  /** Loading, library save, a source-warning dialog, or an unfinished page job. */
  blocked: boolean;
  /** A PDF is being written. */
  saving: boolean;
  copied: number;
  /**
   * The stream is on air or recording (or the editor does not know yet): the jobs that read or change whole pages wait,
   * and a note says so; everything else here goes on during a show.
   */
  pagesWait?: boolean;
  canTurn: boolean;
  canSplit: boolean;
  onTool: (tool: PdfCanvasTool) => void;
  onTurn: () => void;
  onCut: () => void;
  onAdd: () => void;
  onAllPages: () => void;
  onMakeSlide: () => void;
  onSave: () => void;
  onSwap: () => void;
  onCopyOut: () => void;
  onSplit: () => void;
  onEveryPage: () => void;
}

export function PdfTools(p: PdfToolsProps) {
  const { all = false, blocked, pages, pagesWait = false, tool } = p;
  const busy = blocked || p.saving;
  const pageTools = (names: readonly PdfCanvasTool[]) =>
    names.map((name) => (
      <PdfTool
        key={name}
        icon={PAGE_TOOLS[name].icon}
        id={`pdf-${name}`}
        disabled={busy}
        on={tool === name || (name === 'underline' && p.underlined) || (name === 'strike' && p.struckThrough)}
        onClick={() => p.onTool(name)}
      >
        {PAGE_TOOLS[name].name}
      </PdfTool>
    ));
  const waits = { disabled: busy || pagesWait, title: pagesWait ? PDF_PAGES_WAIT_NOTE : undefined };
  const these = pages > 1 ? `${String(pages)} pages` : 'page';
  return (
    <div className={GROUP_ROW} data-testid="pdf-pages-group" aria-busy={p.saving}>
      <Cluster name="On the page">{pageTools(all ? [...FRONT, ...RARE] : FRONT)}</Cluster>
      <Divider />
      <Cluster name="Pages">
        <PdfTool
          icon={RotateCw}
          id="pdf-rotate-right"
          disabled={busy || !p.canTurn}
          title={pages > 1 ? 'Turn them a quarter to the right' : 'Turn it a quarter to the right'}
          onClick={p.onTurn}
        >
          Turn {these}
        </PdfTool>
        <PdfTool
          icon={Crop}
          id="pdf-crop-page"
          disabled={busy || pagesWait}
          title={pagesWait ? PDF_CUT_WAIT : 'Cut the white edge off, or show one part only'}
          onClick={p.onCut}
        >
          Cut edges…
        </PdfTool>
        <PdfTool
          icon={FilePlus}
          id="pdf-insert-pages"
          disabled={busy}
          title="Put pages of another PDF in, after this page"
          onClick={p.onAdd}
        >
          Add pages…
        </PdfTool>
        <PdfTool
          icon={LayoutGrid}
          id="pdf-all-pages"
          disabled={busy}
          title="See the pages side by side, and go to one"
          onClick={p.onAllPages}
        >
          All pages…
        </PdfTool>
        <PdfTool
          icon={Presentation}
          id="pdf-make-slide"
          disabled={busy}
          title="This page, or a part of it you drag out, as a slide of its own"
          onClick={p.onMakeSlide}
        >
          Make a slide…
        </PdfTool>
      </Cluster>
      {all && (
        <>
          <Divider />
          <Cluster name="More for pages">
            <PdfTool icon={Replace} id="pdf-swap" {...waits} onClick={p.onSwap}>
              Swap this page…
            </PdfTool>
            <PdfTool icon={Copy} id="pdf-copy-out" {...waits} onClick={p.onCopyOut}>
              Copy pages out…
            </PdfTool>
            <PdfTool
              icon={Scissors}
              id="pdf-split"
              {...waits}
              disabled={waits.disabled || !p.canSplit}
              title={waits.title ?? (p.canSplit ? undefined : 'Go to the page the second part begins with')}
              onClick={p.onSplit}
            >
              Split in two…
            </PdfTool>
            <PdfTool icon={Rows2} id="pdf-every-page" {...waits} onClick={p.onEveryPage}>
              Words on every page…
            </PdfTool>
          </Cluster>
        </>
      )}
      <Divider />
      <Cluster name="Share">
        <PdfTool
          icon={Download}
          id="pdf-save-copy"
          disabled={busy}
          title="A PDF file of these pages as they are now. The first file stays as it is."
          busy={p.saving}
          successKey={p.copied}
          onClick={p.onSave}
        >
          Save as PDF…
        </PdfTool>
      </Cluster>
      {pagesWait && (
        <p className="ml-3 self-center text-xs text-muted" role="status" data-testid="pdf-pages-wait">
          {PDF_CUT_WAIT} {all && PDF_PAGES_WAIT_NOTE}
        </p>
      )}
    </div>
  );
}

function PdfTool({
  icon,
  id,
  on,
  busy = false,
  children,
  ...rest
}: {
  icon: Icon;
  id: string;
  on?: boolean;
  busy?: boolean;
  disabled: boolean;
  title?: string | undefined;
  successKey?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      icon={icon}
      data-testid={id}
      aria-pressed={on}
      workState={busy ? 'busy' : undefined}
      {...rest}
    >
      {children}
    </Button>
  );
}

/** Over the page while one of its tools is on: what to do, and how to stop. */
export function PdfToolHint() {
  const tool = useEditor((s) => s.pdfTool);
  if (!tool) return null;
  return (
    <div
      className="absolute top-2 left-1/2 z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-line-strong bg-panel py-1 pr-1 pl-3 text-sm text-fg shadow-overlay"
      data-testid="pdf-tool-hint"
    >
      <p role="status">{PAGE_TOOLS[tool].how}</p>
      <Button onClick={() => useEditor.setState({ pdfTool: null })}>Stop</Button>
    </div>
  );
}
