import { useConsolePage30 } from '../ui/use-console-page30';
import { type DragEvent, useEffect, useId, useRef, useState } from 'react';
import { droppedPaths, hasFiles } from '../playlists/drag';
import { panelTakes } from '../../../shared/sabha-flow-drop';
import { NO_FLOW } from '../../../shared/sabha-flow-lines';
import { useWhatIsThis } from '../help/WhatIsThis';
import { useOperateOnly } from '../simple/simple-features-store';
import { SPACE_PILL } from '../operator/space-pill';
import { Button, IconButton } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { cx } from '../ui/cx';
import { DROP_AREA, DROP_COVER } from '../ui/drop-area';
import { FileText, ListOrdered, RefreshCw, Trash2, X } from '../ui/icons';
import { Notice } from '../ui/Notice';
import { LineFigure } from '../ui/LineFigure';
import { EmptyState, Loading } from '../ui/States';
import { TabPanel, Tabs } from '../ui/Tabs';
import { FlowNowNext } from './FlowNowNext';
import type { FlowView } from './FlowViews';
import { FlowReadList, FlowStatusNotice, flowViews } from './FlowViews';
import { FlowPage } from './FlowPage';
import { TodayCalendar } from '../operator/StatusBar';
import { useLibraryTab } from '../library/library-store';
import { FlowItemDialog, type FlowItemTarget } from './FlowItemDialog';
import {
  canAddItem,
  chooseFlow,
  dropFlowFiles,
  cancelDroppedFlow,
  confirmDroppedFlow,
  connectFlow,
  flowBack,
  flowNext,
  removeFlow,
  removeFlowItem,
  setFlowNow,
  setFlowPanelOpen,
  useFlow,
  useFlowPanel,
} from './flow-store';

/*
 * Sabha flow (alpha.23, QA23-FLOW-1 and QA23-FLOW-2; the owner: "a different window on left side with toggle button
 * saying sabha flow"), in a space of its own since alpha.27 (flowspace27, the owner's O31: "make sabha flow in a space
 * of its own … like clicking library opens a new GUI"): the Sabha flow button, beside Library at the top of the operator
 * window's left column, opens it over the playlists, as the library opens, under its own Sabha flow heading with Close;
 * Esc closes it too (the PDF page's Zoom box keeps its own Esc first). One space at a time, and whether it was open is
 * remembered on this computer (flow-store.ts). Open, it holds the PDF chosen with Choose PDF… (Replace… and Remove
 * beside its name), Now and Next up with Back and Next, and two views: the read list (each numbered item as a row; a
 * click marks it Now) and the PDF page (zoomable). A PDF Drashti could not read says so, and shows its page only. Never
 * on an audience or stage screen. In Simple Mode (when chosen in Simple Mode Features…) it leaves out Choose PDF…,
 * Replace… and Remove: the PDF is chosen in Pro Mode. In Pro Mode the read list is the operator's to change (alpha.27,
 * flowedit10): a row's Edit, Add item below and Remove, its right-click menu's Add item above… too, and Add item;
 * the PDF and its page stay as they are (FlowViews.tsx, FlowItemDialog.tsx). A PDF dropped on it, or on its button, in
 * Pro Mode is the running order (alpha.24, QA24-FLOWDROP-1); any other drop, and every drop in Simple Mode, goes by to
 * the window's import of files dropped anywhere (shared/sabha-flow-drop.ts panelTakes).
 */

/** The files' kinds in a drag (all a drag under way tells). */
const kindsOf = (e: DragEvent): string[] =>
  Array.from(e.dataTransfer.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.type);

const TABS: { id: FlowView; label: string }[] = [
  { id: 'list', label: 'Read list' },
  { id: 'page', label: 'PDF page' },
];

/**
 * The close X names its Sabha flow space, matching Library's "Close the library". The lead decided these words
 * for the owner on 4 Dec (B02).
 */
export const CLOSE_FLOW_LABEL = 'Close the Sabha flow';

/** Whether a drag holds what the Sabha flow takes: a PDF, in Pro Mode only (`setup`). */
const takesDrag = (e: DragEvent, setup: boolean) =>
  hasFiles(e) && panelTakes({ types: kindsOf(e) }, { setup });

/**
 * The Sabha flow button (flowspace27), beside Library at the top of the left column while both spaces are shut
 * (operator/LibrarySheet.tsx SpaceButtons): it opens the Sabha flow's space. A PDF dropped on it in Pro Mode opens the
 * space and is the running order, as a drop on the folded heading was; anything else goes by, untouched.
 */
export function SabhaFlowButton() {
  const setup = !useOperateOnly();
  const [dragging, setDragging] = useState(false);
  // Read as the window starts, so the space shows the flow at once when it opens.
  useEffect(() => {
    connectFlow();
  }, []);
  return (
    <Button
      size="md"
      variant="ghost"
      icon={ListOrdered}
      data-testid="sabha-flow-button"
      data-dragging={dragging ? 'true' : undefined}
      aria-expanded={false}
      aria-controls="sabha-flow-space"
      // A target of its own, as a row is: the one row drop (ui/row-drop.css: warmed by colour, a field line drawn out
      // from its centre; alpha.28 UI P2, left audit B4; a heading ring before).
      className={cx(
        'min-w-max flex-1 justify-start',
        SPACE_PILL,
        dragging && 'list-row-drop bg-[var(--d-hover,var(--color-panel-2))]',
      )}
      onClick={() => {
        setFlowPanelOpen(true);
      }}
      onDragOver={(e) => {
        if (!takesDrag(e, setup)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }}
      onDragEnter={(e) => {
        if (!takesDrag(e, setup)) return;
        e.preventDefault();
        e.stopPropagation();
        setDragging(true);
      }}
      // Only on leaving the pill itself, not its icon or words (alpha.28 UI P2, left audit C4).
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (!hasFiles(e)) return;
        const paths = droppedPaths(e);
        if (!panelTakes({ types: kindsOf(e), paths }, { setup })) return;
        e.preventDefault();
        e.stopPropagation();
        // Open, the keyboard left where it was: a drop of a PDF never takes it (alpha.24).
        setFlowPanelOpen(true, false);
        dropFlowFiles(paths, setup);
      }}
    >
      Sabha flow
    </Button>
  );
}

/** The Sabha flow's space, over the playlists in the left column while it is open (flowspace27); nothing while shut. */
export function SabhaFlowPanel() {
  const open = useFlowPanel((s) => s.open);
  return open ? <OpenFlowSpace /> : null;
}

function OpenFlowSpace() {
  const setup = !useOperateOnly();
  const [dragging, setDragging] = useState(false);
  const dropped = useFlow((s) => s.dropped);
  const flow = useFlow((s) => s.flow);
  const titleId = useId();
  const help = useWhatIsThis('sabhaflow', { compact: true });
  const ref = useRef<HTMLElement>(null);
  useConsolePage30(ref, 'library-flow', 1, () => useLibraryTab.getState().open);
  useEffect(() => {
    connectFlow();
  }, []);
  // Opened by the operator, it takes the keyboard (as the library puts it in its search box): the view shown (Read list
  // or PDF page), else Choose PDF…, else Close. Shut, it gives it back to the Sabha flow button, if it was in the space.
  useEffect(() => {
    const space = ref.current;
    if (useFlowPanel.getState().asked) {
      const first =
        space?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
        space?.querySelector<HTMLElement>('[data-testid="flow-choose"]') ??
        space?.querySelector<HTMLElement>('[data-testid="sabha-flow-close"]');
      first?.focus();
    }
    return () => {
      // Shut, the space's own element that had the keyboard is gone: the window's body has it then.
      const active = document.activeElement;
      if (active === null || active === document.body || space?.contains(active) === true)
        document.querySelector<HTMLElement>('[data-testid="sabha-flow-button"]')?.focus();
    };
  }, []);
  return (
    <section
      ref={ref}
      id="sabha-flow-space"
      aria-labelledby={titleId}
      // Over the playlists, folders and wallpapers, in the left column, exactly where the library opens.
      // One seam at each edge (alpha.28 UI P2, left audit A8): its heading's own line under it, no rule of its own.
      className="absolute inset-0 z-30 flex min-h-0 flex-col bg-panel"
      data-testid="sabha-flow"
      // Only a drag holding a PDF, in Pro Mode, is the space's: anything else goes by, untouched, to the window's
      // import of files dropped anywhere on it (bughunt S2-1).
      onDragOver={(e) => {
        if (!takesDrag(e, setup)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }}
      onDragEnter={(e) => {
        if (!takesDrag(e, setup)) return;
        e.preventDefault();
        e.stopPropagation();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (!hasFiles(e)) return;
        const paths = droppedPaths(e);
        if (!panelTakes({ types: kindsOf(e), paths }, { setup })) return;
        e.preventDefault();
        e.stopPropagation();
        dropFlowFiles(paths, setup);
      }}
      onKeyDown={(e) => {
        // The PDF page's Zoom box stops its own Esc, and a dialog's Esc never comes here. The What is this? card's Esc
        // does come here, up the React tree from its portal, already prevented: this check keeps the space open.
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        setFlowPanelOpen(false);
      }}
    >
      {dragging && (
        // The column's one drop language (alpha.28 UI P2, left audit B4), on the space's 30 px line.
        <div data-testid="flow-drop-overlay" className={cx('absolute inset-1.5 z-10', DROP_COVER, DROP_AREA)}>
          <FileText size={28} aria-hidden="true" className="text-muted" />
          Drop the PDF to use it as the running order
        </div>
      )}
      {dropped && (
        <ConfirmDialog
          title="Replace the running order?"
          confirmLabel="Replace"
          testId="flow-replace-confirm"
          onCancel={cancelDroppedFlow}
          onConfirm={confirmDroppedFlow}
        >
          <p>
            Use “{dropped.name}” instead of “{flow?.fileName}”? Now will start again.
          </p>
        </ConfirmDialog>
      )}
      {/* One heading height, gap and icon size in the column (alpha.28 UI P2, left audit A6, A7); its 30 px line kept. */}
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b border-line px-1.5" data-strip="">
        <ListOrdered size={15} aria-hidden="true" className="shrink-0 text-muted" />
        <h2 id={titleId} className="min-w-0 flex-1 truncate font-display text-sm font-bold text-heading">
          Sabha flow
        </h2>
        {help.button}
        {/* Today's date and festivals (alpha.28.1: in the status bar until then), as at the space buttons' end, in Pro
            Mode (Simple Mode's is in its top bar, always in sight). */}
        {setup && <TodayCalendar />}
        <IconButton
          icon={X}
          label={CLOSE_FLOW_LABEL}
          size="sm"
          data-testid="sabha-flow-close"
          onClick={() => {
            setFlowPanelOpen(false);
          }}
        />
      </header>
      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable]"
        data-testid="sabha-flow-body"
      >
        <FlowBody />
      </div>
    </section>
  );
}

function FlowBody() {
  const flow = useFlow((s) => s.flow);
  const now = useFlow((s) => s.now);
  const loaded = useFlow((s) => s.loaded);
  const choosing = useFlow((s) => s.choosing);
  const problem = useFlow((s) => s.problem);
  const note = useFlow((s) => s.note);
  // Choose PDF…, Replace… and Remove set the flow up: Pro Mode's (Simple Mode shows it, and marks Now).
  const setup = !useOperateOnly();
  // The view chosen, for the flow it was chosen for: a new PDF opens on its read list (or its page, when nothing could
  // be read from it).
  const [chosen, setChosen] = useState<{ flowId: string; view: FlowView } | null>(null);
  const [removing, setRemoving] = useState(false);
  // Edit… or Add item… open: for the flow it was asked for.
  const [itemTarget, setItemTarget] = useState<{ flowId: string; target: FlowItemTarget } | null>(null);
  const views = flow ? flowViews(flow.status) : [];
  const view: FlowView = chosen !== null && chosen.flowId === flow?.id ? chosen.view : 'list';
  const shown: FlowView = views.includes(view) ? view : 'page';
  const setView = (next: FlowView) => {
    if (flow) setChosen({ flowId: flow.id, view: next });
  };

  const problemNotice = problem !== null && (
    <Notice
      tone="warning"
      compact
      className="mx-1.5 mt-2"
      data-testid="flow-problem"
      onDismiss={() => {
        useFlow.setState({ problem: null });
      }}
    >
      {problem}
    </Notice>
  );

  if (!loaded) return <Loading label="Reading the Sabha flow…" />;
  if (flow === null)
    return (
      <>
        {problemNotice}
        {/* Centred in the panel while it fits, from its top when it does not (alpha.27, ui-centre11: it sat at the
            panel's top, the Library's and the playlists' empty places centred in theirs). */}
        <div className="my-auto">
          <EmptyState
            figure={<LineFigure name="cards" />}
            title={NO_FLOW}
            first
            compact
            data-testid="flow-empty"
            action={
              setup ? (
                <Button
                  size="sm"
                  icon={FileText}
                  data-testid="flow-choose"
                  disabled={choosing}
                  onClick={() => void chooseFlow()}
                >
                  Choose PDF…
                </Button>
              ) : undefined
            }
          >
            {/* One sentence, then who sees it, quieter (left audit E3, welcome audit E16). */}
            {setup
              ? 'Choose the sabha’s running order as a PDF: Drashti shows Now and Next from it.'
              : 'The sabha’s running order is chosen in Pro Mode, with Choose PDF… in its Sabha flow.'}
            <span className="mt-1 block">
              Only this window and a paired phone show it, never the screens.
            </span>
          </EmptyState>
          {choosing && <Loading label="Reading the PDF…" immediate />}
        </div>
      </>
    );

  return (
    <>
      {/* The list keeps this part still; in PDF page the whole body can scroll it along with the zoom row. */}
      <div className="flex shrink-0 flex-col">
        {/* Over the plate under it: Replace and Remove are keys, and their feet lie on it. */}
        <div className="relative z-1 flex shrink-0 items-center gap-1 px-1.5 pt-1">
          <FileText size={14} aria-hidden="true" className="shrink-0 text-muted" />
          <span
            className="min-w-0 flex-1 truncate text-xs text-muted"
            title={flow.fileName}
            data-testid="flow-file"
          >
            {flow.fileName}
          </span>
          {setup && (
            <>
              <IconButton
                icon={RefreshCw}
                size="sm"
                label="Replace… (choose another PDF)"
                data-testid="flow-replace"
                disabled={choosing}
                onClick={() => void chooseFlow()}
              />
              <IconButton
                icon={Trash2}
                size="sm"
                label="Remove the Sabha flow"
                data-testid="flow-remove"
                disabled={choosing}
                onClick={() => {
                  setRemoving(true);
                }}
              />
            </>
          )}
        </div>
        {flow.status !== 'read' && (
          <div className="shrink-0 px-1.5 pt-2">
            <FlowStatusNotice status={flow.status} tooMuchText={flow.tooMuchText === true} />
          </div>
        )}
        {flow.status === 'read' && (
          <FlowNowNext
            flow={flow}
            now={now}
            size="panel"
            onBack={flowBack}
            onNext={flowNext}
            compact={shown === 'page'}
          />
        )}
        {views.length > 1 && (
          <Tabs
            group="sabha-flow"
            label="Sabha flow view"
            size="sm"
            items={TABS}
            value={shown}
            onChange={setView}
            className="shrink-0 px-1.5 pt-1"
          />
        )}
      </div>
      {/* A choice still being read and a problem to say come under the pinned part, in the list's room: they come and go
          without moving Now and Next up, the splitter or the playlists (lead 2, CI 8967). */}
      {choosing && <Loading label="Reading the PDF…" immediate className="shrink-0 py-1" />}
      {problemNotice}
      {note && (
        <Notice compact className="mx-1.5 mt-2" data-testid="flow-note">
          {note}
        </Notice>
      )}
      {views.length > 1 ? (
        // The list scrolls under its steady lines. The page frame keeps its room inside the body’s whole scroll.
        <TabPanel
          group="sabha-flow"
          id={shown}
          className={
            shown === 'list' ? 'min-h-24 flex-1 overflow-y-auto' : 'flex min-h-48 flex-1 shrink-0 flex-col'
          }
        >
          {shown === 'list' ? (
            <FlowReadList
              flow={flow}
              now={now}
              onPick={(i) => void setFlowNow(i)}
              edits={
                setup
                  ? {
                      onEdit: (at) => {
                        setItemTarget({ flowId: flow.id, target: { kind: 'edit', at } });
                      },
                      onAdd: (at) => {
                        setItemTarget({ flowId: flow.id, target: { kind: 'add', at } });
                      },
                      onRemove: removeFlowItem,
                      canAdd: canAddItem(flow),
                    }
                  : undefined
              }
            />
          ) : (
            <FlowPage key={flow.id} flow={flow} />
          )}
        </TabPanel>
      ) : (
        <div className="flex min-h-48 flex-1 shrink-0 flex-col pt-1">
          <FlowPage key={flow.id} flow={flow} />
        </div>
      )}
      {itemTarget !== null && itemTarget.flowId === flow.id && setup && (
        <FlowItemDialog
          flow={flow}
          target={itemTarget.target}
          onClose={() => {
            setItemTarget(null);
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Remove the Sabha flow?"
          confirmLabel="Remove"
          testId="flow-remove-confirm"
          onCancel={() => {
            setRemoving(false);
          }}
          onConfirm={() => {
            setRemoving(false);
            void removeFlow();
          }}
        >
          <p>
            Drashti’s copy of “{flow.fileName}” and what it read from it go, with Now. The PDF you chose stays
            where it is.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
