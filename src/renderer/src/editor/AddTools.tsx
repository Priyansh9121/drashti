import { useState } from 'react';
import { slideCanvas } from '../../../shared/document-page';
import { TIMER_KIND_NAMES } from '../../../shared/timers';
import { useEngine } from '../engine/engine-store';
import { TimerForm } from '../operator/TimerForm';
import { Dialog } from '../ui/Dialog';
import { ArrowUp, Circle, Minus, Plus, RectangleHorizontal, Shapes, Square, Timer } from '../ui/icons';
import type { MenuPlace } from '../ui/Menu';
import { Menu, menuBelow } from '../ui/Menu';
import { commit, currentLook, noteMade, sayDone, startEditing, useEditor } from './editor-store';
import type { ShapeChoice } from './ops';
import { addElement, findSlide, newShape, newTextBox, newTimerElement } from './ops';
import { Tool } from './RibbonParts';
import { finishTextEditing } from './TextBoxEditor';

/*
 * What is put on the slide: words, a shape, a timer (a picture is the window's own work: SlideEditor.tsx). The same from
 * the tools always in sight (QuickTools.tsx, `big`) and from the Insert group.
 */

/** Putting a picture on the slide: from this computer or the library; `busy` while one is being added. */
export interface Pictures {
  busy: boolean;
  fromComputer: () => void;
  fromLibrary: () => void;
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

export function addShape(choice: ShapeChoice): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = shownSlide();
  const look = currentLook();
  if (!s.doc || !look || !at) return;
  const shape = newShape(choice, look, slideCanvas(at, s.doc));
  commit(addElement(s.doc, at.id, shape), { select: [shape.id] });
  sayDone('The shape is on the slide. Drag it where you want it.');
}

function addTimer(timerId: string): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = shownSlide();
  if (!s.doc || !at) return;
  const el = newTimerElement(timerId, currentLook(), slideCanvas(at, s.doc));
  commit(addElement(s.doc, at.id, el), { select: [el.id] });
  sayDone('The timer is on the slide. Drag it where you want it.');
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

export function ShapeTool({ big = false }: { big?: boolean }) {
  const on = useEditor((s) => s.slideId !== null);
  const [at, setAt] = useState<MenuPlace | null>(null);
  return (
    <>
      <Tool
        big={big}
        icon={Shapes}
        testId="add-shape"
        disabled={!on}
        menu
        onClick={(e) => {
          setAt(menuBelow(e.currentTarget));
        }}
      >
        {big ? 'Add shape' : 'Shape'}
      </Tool>
      {at && (
        <Menu
          at={at}
          label="Add a shape"
          onClose={() => {
            setAt(null);
          }}
          entries={SHAPES.map(([choice, label, icon]) => ({
            label,
            icon,
            onSelect: () => {
              addShape(choice);
            },
          }))}
        />
      )}
    </>
  );
}

export function TimerTool({ big = false }: { big?: boolean }) {
  const on = useEditor((s) => s.slideId !== null);
  const timers = useEngine((e) => e.state?.timers);
  const [at, setAt] = useState<MenuPlace | null>(null);
  const [making, setMaking] = useState(false);
  return (
    <>
      <Tool
        big={big}
        icon={Timer}
        testId="add-timer"
        disabled={!on}
        menu
        onClick={(e) => {
          finishTextEditing();
          setAt(menuBelow(e.currentTarget));
        }}
      >
        {big ? 'Add timer' : 'Timer'}
      </Tool>
      {at && (
        <Menu
          at={at}
          label="Add a timer"
          onClose={() => {
            setAt(null);
          }}
          entries={[
            ...(timers ?? []).map((t) => ({
              label: `${t.name} (${TIMER_KIND_NAMES[t.kind]})`,
              icon: Timer,
              onSelect: () => {
                addTimer(t.id);
              },
            })),
            { label: 'New timer…', icon: Plus, onSelect: () => setMaking(true) },
          ]}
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
