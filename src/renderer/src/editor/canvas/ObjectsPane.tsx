import type { EditSlide } from '../../../../shared/decks/slide-edit';
import { cx } from '../../ui/drawing/cx';
import { Button } from '../../ui/buttons/Button';
import { EyeOff, Type } from '../../ui/drawing/icons';
import { SectionTitle } from '../../ui/panels/SectionTitle';
import { commit, select, startEditing, useEditor } from '../editor-store';
import { elementName } from './objects';
import { arrange, canMoveInOrder, mapElements } from '../ops';
import { addTextBox } from '../AddTools';
import { finishTextEditing } from '../words/TextBoxEditor';
import { ownNames } from '../../ui/own-names';

export function ObjectsPane({ slide }: { slide: EditSlide }) {
  const selection = useEditor((s) => s.selection);
  const elements = slide.elements;
  const selected = new Set(selection);
  const nameCounts = new Map<string, number>();
  const reorder = (how: 'forward' | 'backward') => {
    finishTextEditing();
    const now = useEditor.getState();
    if (now.doc && now.slideId === slide.id)
      commit(arrange(now.doc, slide.id, selection, how), { select: selection });
  };
  const toggleVisibility = (id: string) => {
    finishTextEditing();
    const now = useEditor.getState();
    if (!now.doc || now.slideId !== slide.id) return;
    commit(
      mapElements(now.doc, slide.id, [id], (el) => {
        if (!el.hidden) return { ...el, hidden: true };
        const { hidden: _hidden, ...shown } = el;
        return shown;
      }),
    );
  };
  return (
    <section
      aria-label="Objects"
      data-testid="editor-objects"
      className="space-y-2 border-b border-line px-3 py-3"
    >
      <SectionTitle>Objects</SectionTitle>
      {elements.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted">No objects on this slide.</p>
          {/* Insert's own Text box (audit middle C3). */}
          <Button size="sm" icon={Type} data-testid="objects-add-text" onClick={addTextBox}>
            Text box
          </Button>
        </div>
      ) : (
        <>
          {/* Room for a row's focus ring (4 px out) inside the list's scroll (alpha.27, ui-editor12: a row's ring and
              its Hide's were cut on three sides): padded 4 px, the padding taken back by the margin, so the rows
              stand where they stood and as many show. Wrapped, so the section's spacing keeps its own margins. */}
          <div>
            <ol className="-m-1 max-h-38 space-y-1 overflow-y-auto p-1">
              {[...elements].reverse().map((el) => {
                const baseName = elementName(el);
                const number = (nameCounts.get(baseName) ?? 0) + 1;
                nameCounts.set(baseName, number);
                const name = number === 1 ? baseName : `${baseName} (${String(number)})`;
                const visibility = el.hidden ? 'Show' : 'Hide';
                return (
                  <li
                    key={el.id}
                    data-testid="editor-object"
                    data-object-id={el.id}
                    data-hidden={el.hidden ? 'true' : undefined}
                    className="flex min-w-0 gap-1"
                  >
                    <Button
                      size="sm"
                      variant="ghost"
                      // Hidden on the slide: a mark and the quietest words, never italics (audit middle E11).
                      icon={el.hidden ? EyeOff : undefined}
                      aria-pressed={selected.has(el.id)}
                      title={name}
                      data-testid="object-select"
                      className={cx('min-w-0 flex-1 justify-start', el.hidden && 'text-faint')}
                      onClick={() => {
                        finishTextEditing();
                        select([el.id], { expandGroups: false });
                      }}
                      onDoubleClick={() => startEditing(el.id)}
                    >
                      <span className="truncate">{ownNames(name)}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`${visibility} ${name}`}
                      title={`${visibility} this object on the slide`}
                      onClick={() => toggleVisibility(el.id)}
                    >
                      {visibility}
                    </Button>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="flex flex-wrap gap-1">
            <Button
              size="sm"
              disabled={!canMoveInOrder(elements, selection, 1)}
              title="Move the selected objects one place closer to the front"
              onClick={() => reorder('forward')}
            >
              Bring forward
            </Button>
            <Button
              size="sm"
              disabled={!canMoveInOrder(elements, selection, -1)}
              title="Move the selected objects one place closer to the back"
              onClick={() => reorder('backward')}
            >
              Send backward
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
