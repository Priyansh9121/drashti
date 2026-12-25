import type { ReactNode } from 'react';
import { PDF_CUT_WAIT, PDF_PAGES_WAIT_NOTE } from '../../../../shared/pdf/pdf-work';
import { Button } from '../../ui/buttons/Button';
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
} from '../../ui/drawing/icons';
import { select, useEditor } from '../editor-store';
import type { PdfCanvasTool } from './pdf-marks';
import { Cluster, Divider, GROUP_ROW, Tool } from '../tools/RibbonParts';
import { SlideChangesKey } from '../SlideTransition';

/*
 * What can be done with a PDF's page, in words anyone knows (alpha.31): on the page, the marks and words; to the page, or
 * to all the pages ticked in the list, the rest. `all`: the jobs few people need too, after the others.
 */

/** Each tool of the page: its button, and what to do once it is on. */
const PAGE_TOOLS: Record<PdfCanvasTool, { name: string; icon: Icon; how: string; done: string }> = {
  highlight: {
    name: 'Highlight',
    icon: Highlighter,
    how: 'Drag over the words to colour them.',
    done: 'Highlighted.',
  },
  underline: { name: 'Underline', icon: Underline, how: 'Drag along under the words.', done: 'Underlined.' },
  circle: {
    name: 'Circle',
    icon: Circle,
    how: 'Drag across the words to put a ring round them.',
    done: 'Circled.',
  },
  draw: { name: 'Draw', icon: Pencil, how: 'Draw on the page.', done: 'Drawn.' },
  write: {
    name: 'Write',
    icon: Type,
    how: 'Press the page where the words go, then type.',
    done: 'Written.',
  },
  strike: {
    name: 'Cross out',
    icon: Strikethrough,
    how: 'Drag along through the words.',
    done: 'Crossed out.',
  },
  cover: {
    name: 'Cover',
    icon: RectangleHorizontal,
    how: 'Drag over the part to hide in black. Its words stay in the file underneath.',
    done: 'Covered.',
  },
};
const FRONT: readonly PdfCanvasTool[] = ['highlight', 'underline', 'circle', 'draw', 'write'];
const RARE: readonly PdfCanvasTool[] = ['strike', 'cover'];

/** A mark just made, said in the line under the page. */
export const markMade = (tool: PdfCanvasTool): string => PAGE_TOOLS[tool].done;

/** The page tool put down, and nothing chosen: what is next is the page's again. */
export function stopPdfTool(): void {
  useEditor.setState({ pdfTool: null });
  select([]);
}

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
  // Alone in sight, each has its icon over its word; behind All tools the row is as the others there.
  const big = !all;
  const Part = big ? Kind : Cluster;
  const pageTools = (names: readonly PdfCanvasTool[]) =>
    names.map((name) => (
      <Tool
        key={name}
        icon={PAGE_TOOLS[name].icon}
        big={big}
        testId={`pdf-${name}`}
        disabled={busy}
        aria-pressed={
          tool === name || (name === 'underline' && p.underlined) || (name === 'strike' && p.struckThrough)
        }
        onClick={() => p.onTool(name)}
      >
        {PAGE_TOOLS[name].name}
      </Tool>
    ));
  const waits = { disabled: busy || pagesWait, title: pagesWait ? PDF_PAGES_WAIT_NOTE : undefined };
  const these = pages > 1 ? `${String(pages)} pages` : 'page';
  return (
    <div className={GROUP_ROW} data-testid="pdf-pages-group" aria-busy={p.saving}>
      <Part name="On the page">{pageTools(all ? [...FRONT, ...RARE] : FRONT)}</Part>
      <Divider />
      <Part name="Pages">
        <Tool
          icon={RotateCw}
          big={big}
          testId="pdf-rotate-right"
          disabled={busy || !p.canTurn}
          title={pages > 1 ? 'Turn them a quarter to the right' : 'Turn it a quarter to the right'}
          onClick={p.onTurn}
        >
          Turn {these}
        </Tool>
        <Tool
          icon={Crop}
          big={big}
          testId="pdf-crop-page"
          disabled={busy || pagesWait}
          title={pagesWait ? PDF_CUT_WAIT : 'Cut the white edge off, or show one part only'}
          onClick={p.onCut}
        >
          Cut edges…
        </Tool>
        <Tool
          icon={FilePlus}
          big={big}
          testId="pdf-insert-pages"
          disabled={busy}
          title="Put pages of another PDF in, after this page"
          onClick={p.onAdd}
        >
          Add pages…
        </Tool>
        <Tool
          icon={LayoutGrid}
          big={big}
          testId="pdf-all-pages"
          disabled={busy}
          title="See the pages side by side, and go to one"
          onClick={p.onAllPages}
        >
          All pages…
        </Tool>
        <Tool
          icon={Presentation}
          big={big}
          testId="pdf-make-slide"
          disabled={busy}
          title="This page, or a part of it you drag out, as a slide of its own"
          onClick={p.onMakeSlide}
        >
          Make a slide…
        </Tool>
      </Part>
      {all && (
        <>
          <Divider />
          <Part name="More for pages">
            <Tool icon={Replace} big={big} testId="pdf-swap" {...waits} onClick={p.onSwap}>
              Swap this page…
            </Tool>
            <Tool icon={Copy} big={big} testId="pdf-copy-out" {...waits} onClick={p.onCopyOut}>
              Copy pages out…
            </Tool>
            <Tool
              icon={Scissors}
              big={big}
              testId="pdf-split"
              {...waits}
              disabled={waits.disabled || !p.canSplit}
              title={waits.title ?? (p.canSplit ? undefined : 'Go to the page the second part begins with')}
              onClick={p.onSplit}
            >
              Split in two…
            </Tool>
            <Tool icon={Rows2} big={big} testId="pdf-every-page" {...waits} onClick={p.onEveryPage}>
              Words on every page…
            </Tool>
          </Part>
        </>
      )}
      {big && (
        <>
          <Divider />
          <SlideChangesKey disabled={busy} />
        </>
      )}
      <Divider />
      <Part name="Share">
        <Tool
          icon={Download}
          big={big}
          testId="pdf-save-copy"
          busy={p.saving}
          disabled={blocked}
          title="A PDF file of these pages as they are now. The first file stays as it is."
          workState={p.saving ? 'busy' : undefined}
          successKey={p.copied}
          onClick={p.onSave}
        >
          Save as PDF…
        </Tool>
      </Part>
      {pagesWait && (
        <p className="ml-3 max-w-60 self-center text-xs text-muted" role="status">
          <span data-testid="pdf-crop-wait">{PDF_CUT_WAIT}</span>{' '}
          {all && <span data-testid="pdf-pages-wait">{PDF_PAGES_WAIT_NOTE}</span>}
        </p>
      )}
    </div>
  );
}

/** Tools of one kind where each has its own word large enough: named for screen readers only. */
function Kind({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={name} className="flex items-center gap-1">
      {children}
    </div>
  );
}

/** In the line under the page while one of its tools is on: what was done, what to do, and how to stop. */
export function PdfToolLine({ tool }: { tool: PdfCanvasTool }) {
  return (
    <>
      <p role="status" className="min-w-0 truncate text-fg" data-testid="pdf-tool-line">
        {PAGE_TOOLS[tool].how}
      </p>
      <Button size="sm" data-testid="pdf-tool-stop" onClick={stopPdfTool}>
        Stop
      </Button>
    </>
  );
}
