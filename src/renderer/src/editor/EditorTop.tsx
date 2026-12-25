import { useMemo, type Ref } from 'react';
import type { editorKeys } from '../../../shared/controls/window-keys';
import { Button } from '../ui/buttons/Button';
import {
  ArrowLeftRight,
  Download,
  LayoutTemplate,
  ListPlus,
  Palette,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Type,
  Undo2,
} from '../ui/drawing/icons';
import { cx } from '../ui/drawing/cx';
import type { TabItem } from '../ui/panels/Tabs';
import { Tabs } from '../ui/panels/Tabs';
import { Tooltip } from '../ui/panels/Tooltip';
import { Truncate } from '../ui/lists/Truncate';
import { CLOSE_WHEN_SHORT } from './canvas/editor-fold';
import type { EditorGroup } from './editor-store';
import { requestClose, revokeSourceContent, useEditor } from './editor-store';
import { slideWord } from './ops';
import { pdfEditorTabs } from './pdf/pdf-context';
import type { Saving } from './save-slides';
import { finishTextEditing, redoAny, undoAny } from './words/TextBoxEditor';
import type { PdfWork } from './use-pdf-work';
import { editorHasChanges } from './window/editor-events';

/** The groups along the top, in their order (Session 55, Part 17a), behind All tools (alpha.31). */
const GROUPS: readonly TabItem<EditorGroup>[] = [
  { id: 'words', label: 'Words', icon: Type },
  { id: 'insert', label: 'Insert', icon: ListPlus },
  { id: 'arrange', label: 'Arrange', icon: ArrowLeftRight },
  { id: 'design', label: 'Design', icon: Palette },
  { id: 'motion', label: 'Motion', icon: Sparkles },
  { id: 'slides', label: 'Slides', icon: LayoutTemplate },
];

/** Words shown where the top has room for them (alpha.21: a 60rem top); each button is named either way. */
const WORDS_WHEN_ROOM = 'hidden @[60rem]/editor-top:inline';

/**
 * The top of the editor's window: whose slides these are and whether they are saved, Undo and Redo, All tools; at the
 * right, where nothing beside them moves as they change, the ways on: Save, and one gold button that says what it does,
 * Save and close, or Close while nothing has changed. With All tools the groups stand under it, over their own tools.
 */
export function EditorTop({
  ref,
  titleId,
  name,
  more,
  onMore,
  pdf,
  shown,
  blocked,
  dropped,
  onSave,
  onGroup,
}: {
  ref: Ref<HTMLElement>;
  titleId: string;
  name: string;
  more: boolean;
  onMore: (more: boolean) => void;
  pdf: PdfWork;
  /** A key of the window, as this computer writes it. */
  shown: (name: Parameters<typeof editorKeys>[0]) => string;
  /** Something is still at work: not to be saved now. */
  blocked: boolean;
  /** Where the tools fold in a short window: whether they are down over the slide. */
  dropped?: boolean;
  onSave: (how?: Saving) => void;
  onGroup: () => void;
}) {
  const ready = useEditor((s) => s.doc !== null);
  const saving = useEditor((s) => s.saving);
  const whose = useEditor((s) => (slideWord(s.doc) === 'page' ? 'Pages' : 'Slides'));
  const dirty = useEditor(editorHasChanges);
  // Undo and Redo, typing too (Session 55, Part 17a): while typing, its own steps first, then the editor's.
  const canUndo = useEditor(
    (s) => !s.outsideBusy && (s.past.length > 0 || (s.editing !== null && s.typing.undo > 0)),
  );
  const canRedo = useEditor(
    (s) => !s.outsideBusy && (s.future.length > 0 || (s.editing !== null && s.typing.redo > 0)),
  );
  const tabs = useMemo(() => pdfEditorTabs(GROUPS, pdf.page), [pdf.page]);
  const close = () => {
    // Words still being typed count as a change: keep them first, so closing asks.
    finishTextEditing();
    requestClose();
  };
  return (
    <header
      ref={ref}
      data-window-bar=""
      className={cx(
        '@container/editor-top flex shrink-0 flex-col gap-1.5 border-b border-line bg-panel px-3 py-1.5 [@media(max-height:400px)]:py-0.5',
        CLOSE_WHEN_SHORT,
      )}
    >
      {/* Whole controls go onto a second line, in their order, where one cannot hold them (200% zoom). */}
      <div className={cx('flex flex-wrap items-center gap-1.5', CLOSE_WHEN_SHORT)}>
        <div className="mr-1 min-w-20 flex-[0_1_20rem]">
          {/* In Rekha a name the operator typed is set in its words' face (the art director, ART-DIRECTION.md §7). */}
          <h1 id={titleId} className="font-display text-sm font-bold rekha:font-sans">
            <Truncate text={`${whose} of “${name}”`} />
          </h1>
          {ready && (
            <p role="status" data-testid="editor-saved" className="truncate text-xs text-muted">
              {saving ? 'Saving…' : dirty ? 'Not saved yet' : 'Saved'}
            </p>
          )}
        </div>
        <Tooltip content="Undo the last change" kbd={shown('undo')} side="bottom">
          <Button
            size="sm"
            variant="ghost"
            icon={Undo2}
            aria-label="Undo"
            disabled={!canUndo}
            onClick={undoAny}
          >
            <span className={WORDS_WHEN_ROOM}>Undo</span>
          </Button>
        </Tooltip>
        <Tooltip content="Redo the change you undid" kbd={shown('redo')} side="bottom">
          <Button
            size="sm"
            variant="ghost"
            icon={Redo2}
            aria-label="Redo"
            disabled={!canRedo}
            onClick={redoAny}
          >
            <span className={WORDS_WHEN_ROOM}>Redo</span>
          </Button>
        </Tooltip>
        {more && !pdf.rowShown && (
          <Button
            size="sm"
            variant="ghost"
            icon={Download}
            data-testid="pdf-save-copy"
            successKey={pdf.copied}
            aria-label="Save as PDF…"
            title="Save as PDF…"
            busy={pdf.pending === 'save-copy'}
            disabled={!ready || (pdf.busy && pdf.pending !== 'save-copy')}
            onClick={() => {
              void pdf.saveCopy();
            }}
          >
            <span className={WORDS_WHEN_ROOM}>Save as PDF…</span>
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          icon={SlidersHorizontal}
          aria-pressed={more}
          aria-label="All tools"
          title={more ? 'Show only the tools used most' : 'Every tool, and the settings of what is chosen'}
          data-testid="editor-more"
          onClick={() => {
            onMore(!more);
          }}
        >
          <span className={more ? WORDS_WHEN_ROOM : undefined}>All tools</span>
        </Button>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {dirty && (
            <Button
              size="sm"
              disabled={pdf.pending !== null}
              data-testid="editor-close"
              aria-label="Close without saving…"
              onClick={close}
            >
              Close<span className={WORDS_WHEN_ROOM}> without saving</span>…
            </Button>
          )}
          <Tooltip
            content={dirty ? 'Save, and go on here' : 'Everything is saved'}
            kbd={shown('save')}
            side="bottom"
          >
            <Button
              size="sm"
              busy={saving}
              disabled={!dirty || (blocked && !saving)}
              data-testid="save-stay"
              onClick={() => {
                onSave({ stay: true });
              }}
            >
              Save
            </Button>
          </Tooltip>
          <Button
            variant="primary"
            size="sm"
            kbd={shown('saveAndClose')}
            kbdClassName="ml-1 @max-[75rem]/editor-top:hidden"
            busy={saving}
            disabled={blocked && !saving}
            data-testid="save-slides"
            aria-label={dirty ? 'Save and close' : 'Close'}
            onClick={() => {
              onSave();
            }}
          >
            {dirty ? 'Save and close' : 'Close'}
          </Button>
        </div>
      </div>
      {more && (
        <Tabs
          group="editor"
          label="The editor’s groups"
          className="@max-[36rem]/editor-top:[&_svg]:hidden"
          items={tabs}
          value={pdf.shownGroup}
          size="sm"
          {...(dropped === undefined ? {} : { expanded: dropped })}
          onChange={(next) => {
            const now = useEditor.getState();
            if (next !== 'pdf') {
              if (now.pdfTool && now.slideId) revokeSourceContent(now.slideId);
              useEditor.setState({ group: next, pdfTool: null, pdfDrawing: false });
            } else useEditor.setState({ group: next });
            onGroup();
          }}
        />
      )}
    </header>
  );
}
