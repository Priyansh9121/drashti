import { useEffect, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import type { ShastraHit, ShastraItemRow, ShastraSectionNode } from '../../../shared/library/shastra';
import { useLibrary } from '../library/list/library-store';
import { AddToPlaylistButton, rowMenu } from '../playlists/add/AddToPlaylist';
import { startDrag } from '../playlists/rows/drag';
import { importWithDialog } from '../library/import/import-store';
import { Button } from '../ui/buttons/Button';
import { TextInput } from '../ui/panels/Field';
import { BookOpen, Import, Search } from '../ui/drawing/icons';
import { InnerBack, InnerPages } from '../ui/panels/InnerPages';
import { rowClass } from '../ui/lists/ListRow';
import { EmptyState } from '../ui/panels/States';
import { nothingHas, plural } from '../ui/drawing/text';
import { TreeLines } from '../ui/lists/TreeLines';
import { TurningChevron } from '../ui/panels/TurningChevron';
import { TextsDialog } from './TextsDialog';
import {
  browse,
  loadTexts,
  openReference,
  openTexts,
  setQuery,
  setReference,
  showPassage,
  useShastra,
  watchShastra,
} from './shastra-store';
import { textLang } from '../render/letters/lang';

/*
 * The Books tab of the library (Session 12; Shastra until alpha.15): type a reference ("SD 14",
 * "Vach G.Pr. 1", "SD 14-16"), search the books' words in any language, or
 * browse a book by its sections. A passage found any way is shown in the
 * slide grid, ready to go up; dragged onto a playlist, it becomes an item.
 */

/** A passage dragged onto a playlist becomes an item there (or fills a slot it is dropped on). */
function dragPassage(e: DragEvent, passageId: string): void {
  startDrag(e, 'passages', [passageId]);
}

/** A passage, as a playlist item (Add to playlist, or its row's menu). */
const pickPassage = (passageId: string) => () => [{ kind: 'shastra' as const, passageId }];

function HitRow({ hit, selected }: { hit: ShastraHit; selected: boolean }) {
  return (
    <div>
      <button
        type="button"
        draggable
        data-testid="shastra-hit"
        aria-current={selected ? 'true' : undefined}
        className={`${rowClass({ selected })} px-2.5 py-1.5`}
        onDragStart={(e) => {
          dragPassage(e, hit.passageId);
        }}
        onClick={() => {
          void showPassage(hit.passageId);
        }}
        {...rowMenu(hit.reference, pickPassage(hit.passageId))}
      >
        <span className="block truncate text-sm font-medium" lang={textLang(hit.reference)}>
          {hit.reference}
        </span>
        <span
          className="block truncate text-xs text-muted"
          data-testid="shastra-hit-line"
          lang={textLang(hit.snippet)}
        >
          {hit.snippet}
        </span>
      </button>
      {selected && <AddToPlaylistButton pick={pickPassage(hit.passageId)} className="pt-1" />}
    </div>
  );
}

function ItemRow({ item, selected }: { item: ShastraItemRow; selected: boolean }) {
  return (
    <div>
      <button
        type="button"
        draggable
        data-testid="shastra-item"
        aria-current={selected ? 'true' : undefined}
        className={`${rowClass({ selected })} flex items-baseline gap-2 px-2.5 py-1`}
        onDragStart={(e) => {
          dragPassage(e, item.passageId);
        }}
        onClick={() => {
          void showPassage(item.passageId);
        }}
        {...rowMenu(`${item.number} ${item.title}`, pickPassage(item.passageId))}
      >
        <span className="w-10 shrink-0 text-right text-sm font-medium tabular-nums">{item.number}</span>
        <span className="min-w-0 truncate text-xs text-muted">{item.title}</span>
      </button>
      {selected && <AddToPlaylistButton pick={pickPassage(item.passageId)} className="pt-1" />}
    </div>
  );
}

function SectionRows({
  node,
  selectedId,
  depth,
  last = false,
}: {
  node: ShastraSectionNode;
  selectedId: string | null;
  depth: number;
  /** Nothing of the section it is in comes after it. */
  last?: boolean;
}) {
  const [open, setOpen] = useState(depth === 0 && node.items.length > 0 && node.items.length <= 40);
  const count = node.items.length + node.sections.length;
  return (
    <li className="relative" style={{ paddingLeft: depth * 12 }}>
      {depth > 0 && <TreeLines lines={[!last]} left={16} row={34} />}
      <button
        type="button"
        aria-expanded={open}
        data-testid="shastra-section"
        className={`${rowClass({})} flex items-center gap-1.5 px-2 py-1.5`}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <TurningChevron open={open} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{node.label}</span>
        {node.abbreviation && <span className="text-xs text-muted">{node.abbreviation}</span>}
        <span className="text-2xs text-faint">{count}</span>
      </button>
      {open && (
        <ul className="mt-0.5 space-y-0.5">
          {node.sections.map((s, i) => (
            <SectionRows
              key={s.id}
              node={s}
              selectedId={selectedId}
              depth={depth + 1}
              last={i + 1 === count}
            />
          ))}
          {node.items.map((it, i) => (
            <li key={it.id} className="relative" style={{ paddingLeft: 12 }}>
              <TreeLines lines={[node.sections.length + i + 1 < count]} left={16} row={28} />
              <ItemRow item={it} selected={it.passageId === selectedId} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** The Books tab; `help` is the library's What is this?, at the end of its first row. */
export function ShastraPanel({ help }: { help?: ReactNode }) {
  const texts = useShastra((s) => s.texts);
  const loaded = useShastra((s) => s.loaded);
  const reference = useShastra((s) => s.reference);
  const problem = useShastra((s) => s.problem);
  const query = useShastra((s) => s.query);
  const hits = useShastra((s) => s.hits);
  const browsing = useShastra((s) => s.browsing);
  const selectedId = useLibrary((s) => s.selectedId);

  useEffect(() => {
    watchShastra();
    void loadTexts();
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="shastra-panel">
      <form
        className="flex items-center gap-1.5 px-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          void openReference();
        }}
      >
        <TextInput
          aria-label="Reference"
          aria-describedby={problem ? 'shastra-problem' : undefined}
          aria-invalid={problem ? true : undefined}
          placeholder="SD 14, Vach G.Pr. 1…"
          data-testid="shastra-reference"
          spellCheck={false}
          className="min-w-0 flex-1"
          value={reference}
          onChange={(e) => {
            setReference(e.target.value);
          }}
        />
        <Button type="submit" size="md" data-testid="shastra-show">
          Show
        </Button>
        {help}
      </form>
      {problem && (
        <p
          id="shastra-problem"
          role="status"
          data-testid="shastra-problem"
          className="px-3 pb-2 text-xs text-warning-fg"
        >
          {problem}
        </p>
      )}
      <div className="px-3 pb-2">
        <span className="relative flex items-center">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-2 text-faint" />
          <TextInput
            type="search"
            aria-label="Search the books' words"
            placeholder="Search the words…"
            data-testid="shastra-search"
            spellCheck={false}
            className="w-full pl-7"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setQuery('');
              }
            }}
          />
        </span>
      </div>
      {/* What a search found, said once: the list itself is not read out (nor its Add to playlist). */}
      <p className="sr-only" role="status" data-testid="shastra-found">
        {query.trim() === '' || hits === null
          ? ''
          : hits.length === 0
            ? 'No passage found'
            : `${plural(hits.length, 'passage')} found`}
      </p>
      {/* A column, so "No books loaded" (flex-1) fills it and is centred, as the Presentations tab's empty places are
          (alpha.27, ui-centre11 a-library: not a flex box, it sat at the top). */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
        {query.trim() !== '' ? (
          hits === null ? null : hits.length === 0 ? (
            <EmptyState icon={Search} title={nothingHas(query)} compact>
              Try fewer letters, or a word in another language.
            </EmptyState>
          ) : (
            <ul className="space-y-1" data-testid="shastra-hits">
              {hits.map((h) => (
                <li key={h.passageId}>
                  <HitRow hit={h} selected={h.passageId === selectedId} />
                </li>
              ))}
            </ul>
          )
        ) : !browsing && loaded && texts.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No books loaded"
            compact
            first
            className="flex-1"
            action={
              <Button size="sm" icon={Import} onClick={() => void importWithDialog('files')}>
                Load a book…
              </Button>
            }
          >
            A book’s verses can then go on the screens. You can also drag its file here.
          </EmptyState>
        ) : (
          <InnerPages
            page={browsing?.text.id ?? ''}
            depth={browsing ? 1 : 0}
            data-testid={browsing ? 'shastra-tree' : 'shastra-texts-list'}
          >
            {browsing ? (
              <>
                <div className="flex min-h-8 items-center gap-2 px-1.5 pb-1" data-inner-head="">
                  <InnerBack label="All books" onClick={() => void browse(null)} />
                  <h3 className="min-w-0 text-sm font-semibold">
                    {browsing.text.name}{' '}
                    <span className="font-normal text-muted">{browsing.text.abbreviation}</span>
                  </h3>
                </div>
                <ul className="space-y-0.5">
                  {browsing.sections.map((s) => (
                    <SectionRows key={s.id} node={s} selectedId={selectedId} depth={0} />
                  ))}
                  {browsing.items.map((it) => (
                    <li key={it.id}>
                      <ItemRow item={it} selected={it.passageId === selectedId} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <ul className="space-y-1">
                {texts.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      data-testid="shastra-text"
                      data-inner-row={t.id}
                      className={`${rowClass({})} px-2.5 py-1.5`}
                      onClick={() => void browse(t.id)}
                    >
                      <span
                        className="block truncate text-sm font-medium"
                        title={`${t.name} ${t.abbreviation}`}
                      >
                        {t.name} <span className="font-normal text-muted">{t.abbreviation}</span>
                      </span>
                      <span className="block text-xs text-muted">
                        {plural(t.itemCount, 'item')}
                        {t.sectionCount > 0 ? ` in ${plural(t.sectionCount, 'section')}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </InnerPages>
        )}
      </div>
      <div className="flex shrink-0 justify-end border-t border-line px-3 py-2">
        <Button size="sm" data-testid="open-shastra-texts" onClick={() => openTexts(true)}>
          Books…
        </Button>
      </div>
      <TextsDialog />
    </div>
  );
}
