import { groupedSelection } from '../../../../shared/decks/element-groups';
import { legacyFontOf, type EditDoc, type EditSlide } from '../../../../shared/decks/slide-edit';
import { Menu, type MenuPlace } from '../../ui/dialogs/Menu';
import { groupElements, ungroupElements } from '../tools/arrange-ops';
import { hasCopied } from '../words/clipboard';
import { commit, startEditing, useEditor } from '../editor-store';
import {
  copySelectedObjects,
  deleteSelectedObjects,
  duplicateSelectedObjects,
  orderSelected,
  pasteSelectedObjects,
} from './object-actions';
import { canMoveInOrder } from '../ops';

export function ObjectMenu({
  at,
  slide,
  target,
  onClose,
}: {
  at: MenuPlace;
  slide: EditSlide;
  target: string | null;
  onClose: () => void;
}) {
  const selection = useEditor((s) => s.selection);
  const empty = selection.length === 0;
  const grouped = groupedSelection(slide.elements, selection);
  const inGroup = slide.elements.some((el) => el.groupId && selection.includes(el.id));
  const text = slide.elements.find((el) => el.id === target);
  const canEdit = text?.kind === 'text' && !text.hidden && legacyFontOf(text) === null;
  const change = (action: (doc: EditDoc, ids: string[]) => EditDoc) => {
    const now = useEditor.getState();
    if (!now.doc || now.slideId !== slide.id) return;
    const ids = groupedSelection(slide.elements, now.selection);
    commit(action(now.doc, ids), { select: ids });
  };
  return (
    <Menu
      at={at}
      label="What is chosen"
      onClose={onClose}
      entries={[
        { label: 'Cut', disabled: empty, onSelect: () => copySelectedObjects(true) },
        { label: 'Copy', disabled: empty, onSelect: () => copySelectedObjects() },
        { label: 'Paste', disabled: !hasCopied(), onSelect: () => pasteSelectedObjects() },
        {
          label: 'Duplicate',
          disabled: empty,
          separatorBefore: true,
          onSelect: duplicateSelectedObjects,
        },
        { label: 'Delete', disabled: empty, danger: true, onSelect: deleteSelectedObjects },
        {
          label: 'Bring forward',
          disabled: !canMoveInOrder(slide.elements, selection, 1),
          separatorBefore: true,
          onSelect: () => orderSelected('forward'),
        },
        {
          label: 'Send backward',
          disabled: !canMoveInOrder(slide.elements, selection, -1),
          onSelect: () => orderSelected('backward'),
        },
        {
          label: 'Keep together',
          disabled: grouped.length < 2,
          onSelect: () => change((doc, ids) => groupElements(doc, slide.id, ids)),
        },
        {
          label: 'Take apart',
          disabled: !inGroup,
          onSelect: () => change((doc, ids) => ungroupElements(doc, slide.id, ids)),
        },
        {
          label: 'Change the words',
          disabled: !canEdit,
          separatorBefore: true,
          onSelect: () => {
            if (canEdit) startEditing(text.id);
          },
        },
      ]}
    />
  );
}
