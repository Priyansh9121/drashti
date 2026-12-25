import { useState } from 'react';
import { slideCanvas } from '../../../shared/pdf/document-page';
import type { SlideElement } from '../../../shared/slides/model';
import { TIMER_KIND_NAMES } from '../../../shared/messages-and-timers/timers';
import { useEngine } from '../engine/engine-store';
import { TimerForm } from '../operator/timers/TimerForm';
import { Dialog } from '../ui/dialogs/Dialog';
import {
  ArrowUp,
  Circle,
  ImagePlus,
  Minus,
  Monitor,
  Plus,
  RectangleHorizontal,
  Search,
  Shapes,
  Square,
  Timer,
  Type,
} from '../ui/drawing/icons';
import type { MenuEntry, MenuPlace } from '../ui/dialogs/Menu';
import { Menu, menuBelow } from '../ui/dialogs/Menu';
import { commit, currentLook, noteMade, sayDone, startEditing, useEditor } from './editor-store';
import type { ShapeChoice } from './ops';
import {
  addElement,
  deleteElements,
  findSlide,
  newShape,
  newTextBox,
  newTimerElement,
  slideWord,
} from './ops';
import { pdfLineAnew } from './pdf/pdf-marks';
import { Tool } from './tools/RibbonParts';
import { finishTextEditing } from './words/TextBoxEditor';

/*
 * What is put on the slide: words, a shape, a timer (a picture is the window's own work: SlideEditor.tsx). The same from
 * the tools always in sight (QuickTools.tsx, `big`) and from the Insert group.
 */

/** Putting a picture on the slide: from this computer or the library; `busy` while one is being added. */
export interface Pictures {
  busy: boolean;
  fromComputer: () => void;
  fromLibrary: () => void;
  /** One from this computer, behind the slide. */
  behind: () => void;
}

/** The slide shown, in the document as it is now. */
export const shownSlide = () => {
  const s = useEditor.getState();
  return s.doc ? findSlide(s.doc, s.slideId) : undefined;
};

/** New words on the slide shown, chosen and typed in at once. */
export function addTextBox(): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = shownSlide();
  const look = currentLook();
  if (!s.doc || !look || !at) return;
  const box = newTextBox(look, at.elements, slideCanvas(at, s.doc));
  noteMade(box.id);
  commit(addElement(s.doc, at.id, box), { select: [box.id] });
  useEditor.setState({ group: 'words' });
  startEditing(box.id);
}

/** New words in the place of printed ones that cannot be changed; where none are typed, the printed ones stay. */
export function writeAnew(printed: SlideElement): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = shownSlide();
  const look = currentLook();
  if (!s.doc || !look || !at) return;
  const box = pdfLineAnew(at, slideCanvas(at, s.doc), printed, look);
  noteMade(box.id);
  commit(addElement(deleteElements(s.doc, at.id, [printed.id]), at.id, box), { select: [box.id] });
  startEditing(box.id);
}

export function addShape(choice: ShapeChoice): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = shownSlide();
  const look = currentLook();
  if (!s.doc || !look || !at) return;
  const shape = newShape(choice, look, slideCanvas(at, s.doc));
  commit(addElement(s.doc, at.id, shape), { select: [shape.id] });
  sayDone(`The shape is on the ${slideWord(s.doc)}. Drag it where you want it.`);
}

function addTimer(timerId: string): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = shownSlide();
  if (!s.doc || !at) return;
  const el = newTimerElement(timerId, currentLook(), slideCanvas(at, s.doc));
  commit(addElement(s.doc, at.id, el), { select: [el.id] });
  sayDone(`The timer is on the ${slideWord(s.doc)}. Drag it where you want it.`);
}

const SHAPES = [
  ['rectangle', 'Rectangle', Square],
  ['rounded', 'Rounded rectangle', RectangleHorizontal],
  ['ellipse', 'Ellipse', Circle],
  ['line', 'Line', Minus],
  ['arrow', 'Arrow', ArrowUp],
  ['triangle', 'Triangle', Shapes],
  ['diamond', 'Diamond', Shapes],
] as const;

const ADD = {
  all: { icon: Plus, name: 'Add', big: 'Add', testId: 'quick-add', menu: 'Put on this slide' },
  picture: {
    icon: ImagePlus,
    name: 'Picture',
    big: 'Picture or video',
    testId: 'quick-picture',
    menu: 'Add a picture or video',
  },
  shape: { icon: Shapes, name: 'Shape', big: 'Add shape', testId: 'add-shape', menu: 'Add a shape' },
  timer: { icon: Timer, name: 'Timer', big: 'Add timer', testId: 'add-timer', menu: 'Add a timer' },
} as const;

/** One thing to put on the slide, from its menu; or `all` of them, behind one Add. */
export function AddTool({
  what,
  big = false,
  pictures,
}: {
  what: keyof typeof ADD;
  big?: boolean;
  pictures?: Pictures;
}) {
  const on = useEditor((s) => s.slideId !== null);
  const timers = useEngine((e) => e.state?.timers);
  const [open, setOpen] = useState<{ what: keyof typeof ADD; at: MenuPlace } | null>(null);
  const [making, setMaking] = useState(false);
  const { icon, name, big: words, testId } = ADD[what];
  const then = (next: 'shape' | 'timer') => ({
    label: `${ADD[next].name}…`,
    icon: ADD[next].icon,
    onSelect: () => {
      setOpen(open && { what: next, at: open.at });
    },
  });
  const from = (a: string): MenuEntry[] =>
    pictures
      ? [
          {
            label: `${a}rom this computer…`,
            icon: Monitor,
            disabled: pictures.busy,
            onSelect: pictures.fromComputer,
          },
          {
            label: `${a}rom Drashti’s library…`,
            icon: Search,
            disabled: pictures.busy,
            onSelect: pictures.fromLibrary,
          },
        ]
      : [];
  const entries: Record<keyof typeof ADD, () => MenuEntry[]> = {
    all: () => [
      { label: 'Words', icon: Type, onSelect: addTextBox },
      ...from('Picture or video f'),
      then('shape'),
      then('timer'),
    ],
    picture: () => from('F'),
    shape: () =>
      SHAPES.map(([choice, label, icon]) => ({
        label,
        icon,
        onSelect: () => {
          addShape(choice);
        },
      })),
    timer: () => [
      ...(timers ?? []).map((t) => ({
        label: `${t.name} (${TIMER_KIND_NAMES[t.kind]})`,
        icon: Timer,
        onSelect: () => {
          addTimer(t.id);
        },
      })),
      { label: 'New timer…', icon: Plus, onSelect: () => setMaking(true) },
    ],
  };
  return (
    <>
      <Tool
        big={big}
        icon={icon}
        testId={testId}
        disabled={!on || (what === 'picture' && pictures?.busy)}
        menu
        onClick={(e) => {
          if (what === 'timer') finishTextEditing();
          setOpen({ what, at: menuBelow(e.currentTarget) });
        }}
      >
        {big ? words : name}
      </Tool>
      {open && (
        <Menu
          key={open.what}
          at={open.at}
          label={ADD[open.what].menu}
          onClose={() => {
            setOpen(null);
          }}
          entries={entries[open.what]()}
        />
      )}
      {making && (
        <Dialog
          title="New timer for this slide"
          size="sm"
          testId="new-editor-timer"
          onClose={() => setMaking(false)}
        >
          <TimerForm initial={null} onCreated={addTimer} onDone={() => setMaking(false)} />
        </Dialog>
      )}
    </>
  );
}
