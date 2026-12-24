import { useState } from 'react';
import { LOWER_THIRD_FONTS } from '../../../shared/lower-third-fonts';
import { Select } from '../ui/Field';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BringToFront,
  CopyPlus,
  Crop,
  Download,
  Italic,
  Maximize2,
  RotateCw,
  SendToBack,
  SquareDashed,
  Trash2,
  Type,
  Underline,
} from '../ui/icons';
import { cx } from '../ui/cx';
import { AddTool, addTextBox, type Pictures } from './AddTools';
import { ColourTool } from './ColourTool';
import { BackgroundTool } from './DesignTools';
import { commit, useEditor } from './editor-store';
import { CropDialog } from './InsertTools';
import {
  alignSelected,
  deleteSelectedObjects,
  duplicateSelectedObjects,
  fillSlideWithSelected,
  orderSelected,
  theseNames,
  turnSelected,
} from './object-actions';
import { findSlide, mapElements, setShapeFill } from './ops';
import { Divider, GROUP_ROW, NamedTool, NumberTool, Tool } from './RibbonParts';
import { SlideTransition } from './SlideTransition';
import { USUAL_FONT, useWords } from './use-words';

/*
 * The one row of tools always in sight (alpha.31; the owner: "even a laymen should understand"). It follows what is
 * chosen: words, only what is done to words; a picture, only what is done to pictures; nothing, what can be put on the
 * slide (behind one Add, first in the row, while something is chosen). Each has its icon and its word. Everything else is behind All tools (SlideEditor.tsx).
 */
export function QuickTools({ pictures, savePdf }: { pictures: Pictures; savePdf: (() => void) | null }) {
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const selection = useEditor((s) => s.selection);
  const chosen = slide?.elements.filter((e) => selection.includes(e.id)) ?? [];
  const kinds = new Set(chosen.map((e) => (e.kind === 'video' ? 'image' : e.kind)));
  const kind = kinds.size === 1 ? [...kinds][0] : undefined;
  const these = theseNames(chosen);
  return (
    <div
      role="group"
      aria-label={
        chosen.length === 0 ? 'Put on this slide' : kind === 'text' ? 'These words' : 'What is chosen'
      }
      className={cx(GROUP_ROW, 'gap-x-1')}
      data-testid="quick-tools"
      data-for={chosen.length === 0 ? 'slide' : (kind ?? 'several')}
    >
      {chosen.length === 0 ? (
        <SlideTools pictures={pictures} savePdf={savePdf} />
      ) : (
        <>
          <AddTool what="all" big pictures={pictures} />
          <Divider />
          {kind === 'text' && <WordTools />}
          {kind === 'image' && <PictureTools key={chosen[0]?.id} />}
          {kind === 'shape' && <ShapeColour />}
          {kind !== 'text' && (
            <>
              <Tool
                big
                icon={SquareDashed}
                testId="quick-middle"
                onClick={() => {
                  alignSelected('center', 'middle');
                }}
              >
                To the middle
              </Tool>
              <Tool big icon={BringToFront} testId="quick-front" onClick={() => orderSelected('front')}>
                In front
              </Tool>
              <Tool big icon={SendToBack} testId="quick-back" onClick={() => orderSelected('back')}>
                Behind
              </Tool>
            </>
          )}
          <Divider />
          <Tool
            big
            icon={CopyPlus}
            testId="quick-copy"
            title={`Copy ${these}`}
            onClick={duplicateSelectedObjects}
          >
            Copy
          </Tool>
          <Tool
            big
            icon={Trash2}
            testId="quick-delete"
            title={`Delete ${these}`}
            onClick={deleteSelectedObjects}
          >
            Delete
          </Tool>
        </>
      )}
    </div>
  );
}

function SlideTools({ pictures, savePdf }: { pictures: Pictures; savePdf: (() => void) | null }) {
  const master = useEditor((s) => s.doc?.master?.id === s.slideId);
  return (
    <>
      <Tool big icon={Type} testId="quick-words" onClick={addTextBox}>
        Add words
      </Tool>
      <AddTool what="picture" big pictures={pictures} />
      <AddTool what="shape" big />
      <AddTool what="timer" big />
      <Divider />
      <BackgroundTool pictures={pictures} />
      {!master && (
        <NamedTool name="How it comes in">
          <SlideTransition className="w-46" />
        </NamedTool>
      )}
      <Divider />
      <Tool
        big
        icon={Download}
        testId="quick-pdf"
        title="All the slides in one file, to print or to send"
        disabled={!savePdf}
        onClick={() => savePdf?.()}
      >
        Save as PDF…
      </Tool>
    </>
  );
}

function WordTools() {
  const { none, first, shown, allIndic, bold, apply, applyBox, step, setBold } = useWords();
  const align = first?.style.align;
  return (
    <>
      <Tool big icon={AArrowDown} testId="quick-smaller" disabled={none} onClick={() => step(-1)}>
        Smaller
      </Tool>
      <NamedTool name="Size">
        <NumberTool
          label="Size of the words"
          testId="quick-size"
          className="h-8 w-16"
          min={4}
          max={2000}
          value={Math.round(shown.size)}
          disabled={none}
          onChange={(size) => {
            apply({ size }, `size:${first?.id ?? ''}`);
          }}
        />
      </NamedTool>
      <Tool big icon={AArrowUp} testId="quick-bigger" disabled={none} onClick={() => step(1)}>
        Bigger
      </Tool>
      <ColourTool
        label="Colour of the words"
        value={shown.color}
        testId="quick-colour"
        disabled={none}
        onChoose={(colour, dragging) => {
          apply({ color: colour }, dragging ? `color:${first?.id ?? ''}` : undefined);
        }}
      />
      <Divider />
      <Tool big icon={Bold} testId="quick-bold" aria-pressed={bold} disabled={none} onClick={setBold}>
        Bold
      </Tool>
      {/* Gujarati, Hindi and Sanskrit are always drawn upright (I18N-2): Italic is not offered for them. */}
      {!allIndic && (
        <Tool
          big
          icon={Italic}
          testId="quick-italic"
          aria-pressed={shown.italic}
          disabled={none}
          onClick={() => {
            apply({ italic: !shown.italic });
          }}
        >
          Italic
        </Tool>
      )}
      <Tool
        big
        icon={Underline}
        testId="quick-underline"
        aria-pressed={shown.underline}
        disabled={none}
        onClick={() => {
          apply({ underline: !shown.underline });
        }}
      >
        Underline
      </Tool>
      <Divider />
      {(
        [
          ['left', 'Left', AlignLeft],
          ['center', 'Centre', AlignCenter],
          ['right', 'Right', AlignRight],
        ] as const
      ).map(([side, name, icon]) => (
        <Tool
          key={side}
          big
          icon={icon}
          testId={`quick-${side}`}
          aria-pressed={align === side}
          disabled={none}
          onClick={() => {
            applyBox({ align: side });
          }}
        >
          {name}
        </Tool>
      ))}
      {/* In All tools too, with this computer's own fonts: here only where the row has room. */}
      <span className="hidden @[62rem]/editor-tools:inline-flex">
        <NamedTool name="Letters">
          <Select
            aria-label="Letters (font)"
            data-testid="quick-font"
            className="w-30 @[66rem]/editor-tools:w-40"
            disabled={none}
            value={shown.font ?? ''}
            onChange={(e) => {
              apply({ font: e.target.value || null });
            }}
          >
            <option value="">{USUAL_FONT}</option>
            {shown.font && !(LOWER_THIRD_FONTS as readonly string[]).includes(shown.font) && (
              <option value={shown.font}>{shown.font}</option>
            )}
            {LOWER_THIRD_FONTS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        </NamedTool>
      </span>
    </>
  );
}

function PictureTools() {
  const [cropping, setCropping] = useState(false);
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const selection = useEditor((s) => s.selection);
  const only = selection.length === 1 ? slide?.elements.find((e) => e.id === selection[0]) : undefined;
  return (
    <>
      <Tool big icon={Maximize2} testId="quick-fill" onClick={fillSlideWithSelected}>
        Fill the slide
      </Tool>
      {only?.kind === 'image' && (
        <Tool
          big
          icon={Crop}
          testId="quick-crop"
          onClick={() => {
            setCropping(true);
          }}
        >
          Crop…
        </Tool>
      )}
      <Tool big icon={RotateCw} testId="quick-turn" onClick={() => turnSelected(90)}>
        Turn
      </Tool>
      {cropping && only?.kind === 'image' && slide && (
        <CropDialog el={only} slideId={slide.id} onClose={() => setCropping(false)} />
      )}
    </>
  );
}

function ShapeColour() {
  const shape = useEditor((s) => {
    const slide = s.doc ? findSlide(s.doc, s.slideId) : undefined;
    return slide?.elements.find((e) => s.selection.includes(e.id));
  });
  if (shape?.kind !== 'shape') return null;
  return (
    <ColourTool
      label="Colour of the shape"
      value={shape.fill}
      testId="quick-colour"
      onChoose={(colour, dragging) => {
        const s = useEditor.getState();
        if (s.doc && s.slideId)
          commit(
            mapElements(s.doc, s.slideId, s.selection, (el) => setShapeFill(el, colour)),
            dragging ? { coalesce: `fill:${shape.id}` } : {},
          );
      }}
    />
  );
}
