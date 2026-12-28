import { leastTime } from '../../../../shared/wallpapers/big-moments';
import { useState } from 'react';
import { DARKEN_STRENGTHS, MAX_TRANSITION_MS } from '../../../../shared/slides/model';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import { Button, IconButton } from '../../ui/buttons/Button';
import { NumberInput, Select } from '../../ui/panels/Field';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowUp,
  BringToFront,
  EyeOff,
  ImagePlus,
  ListPlus,
  SendToBack,
  Timer,
  Type,
} from '../../ui/drawing/icons';
import { commit, currentLook, useEditor, useEditorLook } from '../editor-store';
import { arrangementUnits } from './arrange-ops';
import { addGroup, addSlideAfter, changeSlide, findSlide } from '../ops';
import { NewTimerSlideDialog } from './NewTimerSlide';
import { finishTextEditing } from '../words/TextBoxEditor';
import { Cluster, Divider, GROUP_ROW, Tool } from './RibbonParts';
import { offersPace, PaceSelect } from './TransitionPace';
import { InsertTools } from './InsertTools';
import { ArrangeTools } from './ArrangeTools';
import { DesignTools } from './DesignTools';
import { MotionTools } from './MotionTools';
import { addShape, addTextBox, type Pictures, shownSlide, AddTool } from '../AddTools';
import { SlideTransition } from '../SlideTransition';
import { SlidesTools } from './SlidesTools';
import { alignSelected, orderSelected, spaceSelected } from '../canvas/object-actions';
import { actOnSlides, hideChosenSlides } from '../slide-actions';
import { Toggle } from '../../ui/buttons/Toggle';

/*
 * The slide editor's groups along its top besides Words (Session 55, Part 17a, run 1), each a row of tools in clusters,
 * named under them. Today's tools moved into them: Insert (a text box, a shape, a picture or video, a timer, from the
 * top of the old editor), Arrange (lining up, spacing out, front and back, from the old inspector), Design (the slide's
 * colour and darkening behind its words, quick; all of a slide's settings stay in the side panel), Motion (how the slide
 * comes on and whether it moves on by itself, quick, as in the side panel) and Slides (a timer slide, a section, hidden in
 * the show; a new slide, copies, the order and deleting are the slide list's own, since alpha.31). Run 2 adds Insert's arrows, cropped
 * pictures, sound, tables and icons, and Arrange's persistent groups, turning, reflection, snapping, guides, rulers
 * and grid. Run 3 grows Design (gradients and pictures, slide size, layouts, a master), Motion (each element's
 * animations and their timing), and Slides (the strip to drag about, notes).
 */

/** Insert: what goes on the slide. A text box goes straight into typing. */
export function InsertGroup({ pictures, onSound }: { pictures: Pictures; onSound: () => void }) {
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  return (
    <div className={GROUP_ROW} data-testid="insert-group">
      <Cluster name="On the slide">
        <Tool icon={Type} testId="add-text" disabled={!slide} onClick={addTextBox}>
          Text box
        </Tool>
        <AddTool what="shape" />
        <Tool
          icon={ImagePlus}
          testId="add-media"
          disabled={!slide || pictures.busy}
          onClick={pictures.fromLibrary}
        >
          Picture or video
        </Tool>
        <Tool
          icon={ImagePlus}
          testId="add-picture-file"
          disabled={!slide || pictures.busy}
          title="Choose a picture or video file from this computer"
          onClick={pictures.fromComputer}
        >
          Picture from computer…
        </Tool>
        <AddTool what="timer" />
      </Cluster>
      <Divider />
      <InsertTools key={slide?.id} addShape={addShape} onSound={onSound} />
    </div>
  );
}

/** Arrange: what is selected lined up with the slide (one) or with each other (several), spaced out, front and back. */
export function ArrangeGroup() {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const selection = useEditor((s) => s.selection);
  const slide = doc ? findSlide(doc, slideId) : undefined;
  const selected = slide?.elements.filter((e) => selection.includes(e.id)) ?? [];
  const units = arrangementUnits(slide?.elements ?? [], selection);
  const none = selected.length === 0 || !slide;
  const single = units.length === 1;
  return (
    <div className={GROUP_ROW} data-testid="arrange-group">
      <Cluster name={single ? 'Line up with the slide' : 'Line up'}>
        {(
          [
            ['left', 'Line up the left edges', AlignStartVertical],
            ['center', 'Line up the middles across', AlignCenterVertical],
            ['right', 'Line up the right edges', AlignEndVertical],
            ['top', 'Line up the tops', AlignStartHorizontal],
            ['middle', 'Line up the middles down', AlignCenterHorizontal],
            ['bottom', 'Line up the bottoms', AlignEndHorizontal],
          ] as const
        ).map(([how, label, icon]) => (
          <IconButton
            key={how}
            icon={icon}
            size="sm"
            label={single ? `${label} (with the slide)` : label}
            disabled={none}
            data-testid={`arrange-${how}`}
            onClick={() => {
              alignSelected(how);
            }}
          />
        ))}
      </Cluster>
      <Divider />
      <Cluster name="Space out">
        <IconButton
          icon={AlignHorizontalDistributeCenter}
          size="sm"
          label="Space out evenly across"
          disabled={units.length < 3}
          data-testid="arrange-across"
          onClick={() => {
            spaceSelected('x');
          }}
        />
        <IconButton
          icon={AlignVerticalDistributeCenter}
          size="sm"
          label="Space out evenly down"
          disabled={units.length < 3}
          data-testid="arrange-down"
          onClick={() => {
            spaceSelected('y');
          }}
        />
      </Cluster>
      <Divider />
      <Cluster name="Front and back">
        {(
          [
            ['front', 'Bring to the front', BringToFront],
            ['forward', 'Bring forward', ArrowUp],
            ['backward', 'Send backward', ArrowDown],
            ['back', 'Send to the back', SendToBack],
          ] as const
        ).map(([how, label, icon]) => (
          <IconButton
            key={how}
            icon={icon}
            size="sm"
            label={label}
            disabled={none}
            data-testid={`arrange-${how}`}
            onClick={() => {
              orderSelected(how);
            }}
          />
        ))}
      </Cluster>
      <ArrangeTools key={slideId} />
    </div>
  );
}

/** Design: the slide's colour behind it and the darkening behind its words, quick (all of it in the side panel). */
export function DesignGroup() {
  const master = useEditor((s) => s.doc?.master?.id === s.slideId);
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const set = (patch: Parameters<typeof changeSlide>[2], coalesce?: string) => {
    const now = useEditor.getState().doc;
    if (now && slide) commit(changeSlide(now, slide.id, patch), coalesce ? { coalesce } : {});
  };
  const off = !slide;
  return (
    <div className={GROUP_ROW} data-testid="design-group">
      <Cluster name="A colour behind it">
        <Toggle
          label="A colour behind the slide"
          hideLabel
          data-testid="design-color-on"
          disabled={off}
          checked={slide?.background != null}
          onChange={(on) => {
            set({ background: on ? '#000000' : null });
          }}
        />
        <input
          type="color"
          aria-label="The colour behind the slide"
          data-testid="design-color"
          disabled={off || slide.background === null}
          value={(slide?.background ?? '#000000').slice(0, 7)}
          onChange={(e) => {
            set({ background: e.target.value }, `background:${slide?.id ?? ''}`);
          }}
          className="h-7 w-9 cursor-pointer rounded-md border border-field bg-panel-2 p-0.5 hover:border-muted disabled:cursor-not-allowed disabled:opacity-40"
        />
      </Cluster>
      <Divider />
      <Cluster name="Darken behind the words">
        {/* Wide enough for its longest choice (alpha.27, ui-editor12: "A band behind the words" was cut). */}
        <Select
          aria-label="Darken behind the words"
          data-testid="design-darken"
          className="w-54"
          disabled={off || master}
          value={slide?.darken?.kind ?? 'none'}
          onChange={(e) => {
            const kind = e.target.value;
            set({
              darken:
                kind === 'band' || kind === 'whole'
                  ? { kind, strength: slide?.darken?.strength ?? 0.6 }
                  : null,
            });
          }}
        >
          <option value="none">None</option>
          <option value="band">A band behind the words</option>
          <option value="whole">The whole picture</option>
        </Select>
        <Select
          aria-label="How dark"
          data-testid="design-darken-strength"
          className="w-20"
          disabled={off || master || !slide.darken}
          value={String(slide?.darken?.strength ?? 0.6)}
          onChange={(e) => {
            const kind = slide?.darken?.kind ?? 'band';
            set({ darken: { kind, strength: Number(e.target.value) } });
          }}
        >
          {DARKEN_STRENGTHS.map((x) => (
            <option key={x} value={String(x)}>
              {Math.round(x * 100)}%
            </option>
          ))}
        </Select>
      </Cluster>
      <DesignTools key={slide?.id} />
    </div>
  );
}

/** Motion: how the slide comes on, and whether it moves on by itself, quick (as in the side panel). */
export function MotionGroup() {
  const master = useEditor((s) => s.doc?.master?.id === s.slideId);
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const set = (patch: Parameters<typeof changeSlide>[2], coalesce?: string) => {
    const now = useEditor.getState().doc;
    if (now && slide) commit(changeSlide(now, slide.id, patch), coalesce ? { coalesce } : {});
  };
  // A deck's slide comes on with its deck's own transition, set in the side panel (Session 54, C2).
  const deck = slide?.deck !== undefined;
  const transition = slide?.transition ?? null;
  const [seconds, setSeconds] = useState<string | null>(null);
  const [taking, setTaking] = useState<string | null>(null);
  /** The least its change may take, and what it takes: never less, whatever was saved. */
  const least = leastTime(transition?.kind ?? '', 100);
  const takes = String(Math.max(least, transition?.durationMs ?? 800) / 1000);
  return (
    <div className={`${GROUP_ROW} max-[1100px]:[&>span[aria-hidden]]:mx-[3px]`} data-testid="motion-group">
      <Cluster name="Slide change">
        {/* The kind over its seconds and, for alpha.29's forty new kinds, its pace beside them (E071). The kind 184 px
            (w-46, 176 before), the pace the rest of its line: "Steady" whole there, and the group as wide with the pace
            as without it, still on one row at 1024 × 645. NumberInput stays 80 px (its w-20 wins over a narrower one). */}
        <div className="flex flex-col gap-1">
          <SlideTransition className="w-46" />
          <div className="flex items-center gap-1">
            <NumberInput
              aria-label="Transition takes (seconds)"
              data-testid="motion-transition-seconds"
              className="h-7 w-20"
              unit="s"
              min={least / 1000}
              max={MAX_TRANSITION_MS / 1000}
              step={0.1}
              disabled={!slide || deck || master || !transition || transition.kind === 'cut'}
              value={taking ?? takes}
              onFocus={() => setTaking(takes)}
              onBlur={() => setTaking(null)}
              onChange={(e) => {
                setTaking(e.target.value);
                const n = Number(e.target.value);
                const now = shownSlide()?.transition;
                if (
                  e.target.value.trim() &&
                  Number.isFinite(n) &&
                  n >= 0.1 &&
                  n * 1000 <= MAX_TRANSITION_MS &&
                  now &&
                  now.kind !== 'cut'
                )
                  set(
                    { transition: { ...now, durationMs: Math.max(least, Math.round(n * 1000)) } },
                    `transition:${slide?.id ?? ''}`,
                  );
              }}
            />
            {transition && offersPace(transition) && (
              <PaceSelect
                compact
                className="h-7 flex-1"
                testId="motion-transition-pace"
                transition={transition}
                disabled={!slide || deck || master}
                onChange={(t) => {
                  set({ transition: t }, `transition:${slide?.id ?? ''}`);
                }}
              />
            )}
          </div>
        </div>
      </Cluster>
      <Divider />
      <Cluster name="Moves on by itself">
        {/* A tick box: this row has no room for a switch at 1024 (ui-editor-studio.spec.ts). */}
        <input
          type="checkbox"
          aria-label="Moves on by itself"
          data-testid="motion-auto"
          disabled={!slide || master}
          checked={slide?.autoAdvanceMs != null}
          onChange={(e) => {
            set({ autoAdvanceMs: e.target.checked ? 5000 : null });
          }}
          className="h-4 w-4 accent-accent"
        />
        <NumberInput
          aria-label="Moves on after (seconds)"
          data-testid="motion-auto-seconds"
          className="h-7 w-16"
          unit="s"
          min={0.5}
          max={3600}
          step={0.5}
          disabled={master || (slide?.autoAdvanceMs ?? null) === null}
          value={seconds ?? String((slide?.autoAdvanceMs ?? 5000) / 1000)}
          onFocus={() => {
            setSeconds(String((slide?.autoAdvanceMs ?? 5000) / 1000));
          }}
          onBlur={() => {
            setSeconds(null);
          }}
          onChange={(e) => {
            setSeconds(e.target.value);
            const n = Number(e.target.value);
            if (!Number.isFinite(n) || n < 0.5 || n > 3600) return;
            set({ autoAdvanceMs: Math.round(n * 1000) }, `auto:${slide?.id ?? ''}`);
          }}
        />
      </Cluster>
      <MotionTools key={slide?.id} />
    </div>
  );
}

/** Slides: what the slide list itself has no button for: a timer slide, a new section, hidden in the show, notes. */
export function SlidesGroup() {
  const doc = useEditor((s) => s.doc);
  const current = useEditor((s) => s.slideId);
  const theme = useEditorLook();
  const master = doc?.master?.id === current;
  const [timerSlide, setTimerSlide] = useState(false);
  const slide = doc && !master ? findSlide(doc, current) : undefined;
  const at = doc ? slidesOf(doc).findIndex((s) => s.id === current) : -1;
  return (
    <div className={GROUP_ROW} data-testid="slides-group">
      <Cluster name="New">
        <Button
          icon={Timer}
          size="sm"
          variant="ghost"
          data-testid="slide-new-timer"
          disabled={!slide}
          onClick={() => {
            finishTextEditing();
            setTimerSlide(true);
          }}
        >
          Timer slide…
        </Button>
        <Button
          icon={ListPlus}
          size="sm"
          variant="ghost"
          title="A section: slides kept together under a name, with a colour of their own"
          data-testid="group-new"
          disabled={!doc || master}
          onClick={() => {
            actOnSlides((d) => {
              const look = currentLook();
              const made = addGroup(
                d,
                'New section',
                look && d.master ? { ...look, background: null } : look,
              );
              return { doc: made.doc, show: made.slideId, said: 'A new section, with one slide in it.' };
            });
          }}
        >
          Section
        </Button>
      </Cluster>
      <Divider />
      <Cluster name="This slide">
        <Button
          icon={EyeOff}
          size="sm"
          variant="ghost"
          title="The show goes past it"
          aria-pressed={slide ? !slide.enabled : false}
          data-testid="slides-hide"
          disabled={!slide}
          onClick={hideChosenSlides}
        >
          Hide in the show
        </Button>
      </Cluster>
      <SlidesTools />
      {timerSlide && doc && (
        <NewTimerSlideDialog
          where={`after slide ${String(at + 1)}`}
          look={theme}
          size={doc}
          onAdd={(made) => {
            actOnSlides((d, ids) => ({
              doc: addSlideAfter(d, ids.at(-1) ?? '', made),
              show: made.id,
              said: 'The timer slide is in.',
            }));
            return null;
          }}
          onClose={() => {
            setTimerSlide(false);
          }}
        />
      )}
    </div>
  );
}
