import { useEffect, useState } from 'react';
import {
  BUILT_IN_PIP_LAYOUTS,
  findPipLayout,
  PIP_CANVAS,
  pipBoxOnCanvas,
  type PipLayout,
  type PipLayoutBox,
  type PipLayoutBoxKind,
  pipLayoutWithBox,
  pipLayoutWithFront,
  pipLayoutWithLook,
} from '../../../shared/pip/pip-layouts';
import { shortcutText } from '../../../shared/controls/keymap';
import { BoxCanvas } from '../boxes/BoxCanvas';
import { Badge } from '../ui/drawing/Badge';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { Dialog } from '../ui/dialogs/Dialog';
import { ownUndo } from '../ui/panels/edit-undo';
import { ColorInput, Field, TextInput } from '../ui/panels/Field';
import { HoldButton } from '../ui/buttons/HoldButton';
import { CopyPlus, FilePlus, Undo2 } from '../ui/drawing/icons';
import { KeepChangesDialog } from '../ui/dialogs/KeepChanges';
import { useQuitAsks } from '../ui/dialogs/quit-asks';
import { Notice } from '../ui/dialogs/Notice';
import { Checkbox } from '../ui/buttons/Toggle';
import { Truncate } from '../ui/lists/Truncate';
import { TypedNumberField } from '../stage/TypedNumberField';
import { PIP_MINI_COLOURS, PipLayoutMini } from './PipLayoutMini';
import {
  changePipLayout,
  choosePipBox,
  choosePipLayout,
  closePipLayouts,
  dragPipBox,
  deletePipLayout,
  duplicatePipLayoutShown,
  isPipLayoutDirty,
  lastPipStep,
  movePipBox,
  newPipLayoutShown,
  savePipLayout,
  showPipLayout,
  undoPipLayout,
  undoPipLayoutKey,
  usePipLayouts,
} from './pip-layouts-store';

/*
 * Picture in Picture's layout editor (alpha.28, P10; the owner: "Edit layouts…" for his own, editable like the stage
 * screen's layouts; mockup N/reports/ui29/mockups/pip-layouts.html). The stage layout editor's regions (stage/
 * StageLayoutEditor.tsx): the layouts on the left (built in, then his own), the 16:9 screen in the middle with its two
 * boxes placed by hand (boxes/BoxCanvas.tsx: drag, the handles, Tab and the arrow keys), the layout's and the chosen
 * box's settings on the right, Undo and Save below. The built-ins are shown as they are: Duplicate makes one to change.
 * Saving one the box up is in changes the screens at once (main: IPC.pip.saveLayout).
 */

const BOX_NAMES: Record<PipLayoutBoxKind, string> = { slides: 'Slides', speaker: 'Speaker' };
const BOX_WHAT: Record<PipLayoutBoxKind, string> = {
  slides: 'What is live',
  speaker: 'The box’s own picture',
};
const FIELDS = [
  ['x', 'Left'],
  ['y', 'Top'],
  ['width', 'Width'],
  ['height', 'Height'],
] as const;

const percent = (n: number) => Math.round(n * 1000) / 10;

/** The screen behind the boxes: the layout's colour, each box a picture of what it shows, bottom to top. */
function LayoutPicture({ layout }: { layout: PipLayout }) {
  return (
    <div
      aria-hidden="true"
      data-own-colours=""
      className="relative"
      style={{ width: PIP_CANVAS.width, height: PIP_CANVAS.height, background: layout.background }}
    >
      {layout.boxes.map((b) => {
        const r = pipBoxOnCanvas(b);
        return (
          <div
            key={b.kind}
            className="absolute flex items-start"
            style={{
              left: r.x,
              top: r.y,
              width: r.width,
              height: r.height,
              background: PIP_MINI_COLOURS[b.kind],
              borderRadius: b.rounded ? Math.round(r.height * 0.05) : 0,
              boxShadow: b.border ? 'inset 0 0 0 4px rgba(255, 255, 255, 0.85)' : undefined,
            }}
          />
        );
      })}
    </div>
  );
}

function BoxFields({ layout, box }: { layout: PipLayout; box: PipLayoutBox }) {
  const name = BOX_NAMES[box.kind].toLocaleLowerCase();
  return (
    <section
      className="space-y-3"
      aria-label={`${BOX_NAMES[box.kind]} box`}
      data-testid="pip-layout-box-settings"
    >
      <h3 className="text-sm font-semibold">{BOX_NAMES[box.kind]} box</h3>
      <div className="grid grid-cols-2 gap-2">
        {FIELDS.map(([key, label]) => (
          <TypedNumberField
            key={key}
            label={label}
            value={percent(box[key])}
            min={key === 'width' || key === 'height' ? 5 : 0}
            max={100}
            unit="%"
            testId={`pip-layout-box-${key}`}
            onChange={(v) => {
              changePipLayout(
                (l) =>
                  pipLayoutWithBox(l, box.kind, {
                    x: box.x,
                    y: box.y,
                    width: box.width,
                    height: box.height,
                    [key]: v / 100,
                  }),
                `Changed the ${name} box’s ${label.toLocaleLowerCase()}`,
              );
            }}
          />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <Checkbox
          label="White border"
          checked={box.border}
          data-testid="pip-layout-box-border"
          onChange={(e) => {
            const border = e.currentTarget.checked;
            changePipLayout(
              (l) => pipLayoutWithLook(l, box.kind, { border }),
              `Changed the ${name} box’s border`,
            );
          }}
        />
        <Checkbox
          label="Rounded corners"
          checked={box.rounded}
          data-testid="pip-layout-box-rounded"
          onChange={(e) => {
            const rounded = e.currentTarget.checked;
            changePipLayout(
              (l) => pipLayoutWithLook(l, box.kind, { rounded }),
              `Changed the ${name} box’s corners`,
            );
          }}
        />
      </div>
      <Button
        size="sm"
        disabled={layout.boxes.at(-1)?.kind === box.kind}
        data-testid="pip-layout-box-front"
        onClick={() => {
          changePipLayout((l) => pipLayoutWithFront(l, box.kind), `Brought the ${name} box to the front`);
        }}
      >
        Bring to front
      </Button>
    </section>
  );
}

export function PipLayoutEditor({ platform = '' }: { platform?: string }) {
  const s = usePipLayouts();
  const [ask, setAsk] = useState<
    null | { why: 'close' } | { why: 'switch'; to: string } | { why: 'new' } | { why: 'duplicate' }
  >(null);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!(event.target instanceof Element)) return;
      const dialog = event.target.closest('[aria-modal="true"]');
      if (!dialog?.matches('[data-testid="pip-layout-editor"]')) return;
      const text = event.target.closest('input, textarea, [contenteditable="true"]') !== null;
      if (undoPipLayoutKey(event, text)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('keydown', key);
    const off = ownUndo({ undo: undoPipLayout });
    return () => {
      document.removeEventListener('keydown', key);
      off();
    };
  }, []);
  const e = s.editing;
  const dirty = isPipLayoutDirty(s);
  useQuitAsks('pipLayout', dirty, ask !== null || s.saving, () => {
    setAsk({ why: 'close' });
  });
  const shown = e ?? findPipLayout(s.shownId, s.own) ?? BUILT_IN_PIP_LAYOUTS[0];
  const box = e && s.boxKind ? (e.boxes.find((b) => b.kind === s.boxKind) ?? null) : null;
  const step = lastPipStep(s);
  const go = (to: string) => {
    if (dirty) setAsk({ why: 'switch', to });
    else showPipLayout(to);
  };
  const row = (l: PipLayout) => {
    const on = s.shownId === l.id;
    const inUse = s.chosenId === l.id;
    return (
      <li key={l.id} className="flex items-center gap-1">
        <button
          type="button"
          aria-current={on ? 'true' : undefined}
          aria-describedby={inUse ? 'pip-layout-in-use' : undefined}
          data-testid="pip-layout-item"
          data-follow-row=""
          data-layout-id={l.id}
          disabled={s.saving}
          onClick={() => {
            go(l.id);
          }}
          className={cx(
            'flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
            on ? 'bg-panel-3 font-medium text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
          )}
        >
          <PipLayoutMini layout={l} />
          <Truncate text={l.name} />
        </button>
        {inUse && (
          <Badge tone="info" data-testid="pip-layout-in-use">
            In use
          </Badge>
        )}
      </li>
    );
  };
  return (
    <Dialog
      title="Picture in Picture layouts"
      subtitle="Where the slides and the speaker sit on the hall’s screens."
      size="full"
      onClose={() => {
        if (s.saving) return;
        if (dirty) setAsk({ why: 'close' });
        else closePipLayouts();
      }}
      closeLabel="Close Picture in Picture layouts"
      testId="pip-layout-editor"
      bodyClassName="flex gap-4 overflow-hidden [&_:focus-visible]:-outline-offset-2"
      footer={
        <>
          <div className="mr-auto flex min-w-0 flex-1 items-center gap-2" data-testid="pip-layout-undo-line">
            {step && (
              <>
                <Button
                  size="sm"
                  icon={Undo2}
                  kbd={platform ? shortcutText('undo', platform) : undefined}
                  data-testid="pip-layout-undo"
                  onClick={(e) => {
                    // Once for a double click, as the operator window's Undo line (library/undo/undo.ts pressLineUndo).
                    if (e.detail <= 1) undoPipLayout();
                  }}
                >
                  Undo
                </Button>
                <Truncate text={step.text} className="min-w-0 flex-1 text-xs text-muted" />
              </>
            )}
          </div>
          {e && (
            <Button
              variant="primary"
              busy={s.saving}
              disabled={!dirty}
              onClick={() => void savePipLayout()}
              data-testid="pip-layout-save"
            >
              Save
            </Button>
          )}
        </>
      }
    >
      <nav
        aria-label="Picture in Picture layouts"
        data-follow=""
        className="ring-room flex w-60 shrink-0 flex-col gap-2 overflow-y-auto"
      >
        <h3 className="px-1 text-xs font-semibold text-muted">Built in</h3>
        <ul className="space-y-1" data-testid="pip-layout-built-in">
          {BUILT_IN_PIP_LAYOUTS.map(row)}
        </ul>
        <h3 className="px-1 text-xs font-semibold text-muted">Yours</h3>
        <ul className="space-y-1" data-testid="pip-layout-own">
          {s.own.map(row)}
          {e?.id === '' && (
            <li>
              <Truncate
                text={`${e.name} (not saved)`}
                className="w-full rounded-md bg-panel-3 px-2 py-1.5 text-sm font-medium"
              />
            </li>
          )}
          {s.own.length === 0 && e?.id !== '' && (
            <li className="px-2 text-xs text-muted">None yet. New or Duplicate makes one.</li>
          )}
        </ul>
        <p id="pip-layout-in-use" className="sr-only">
          Picture in Picture shows this layout
        </p>
        <Button
          icon={FilePlus}
          data-testid="pip-layout-new"
          disabled={s.saving}
          onClick={() => {
            if (dirty) setAsk({ why: 'new' });
            else newPipLayoutShown();
          }}
        >
          New
        </Button>
        <Button
          icon={CopyPlus}
          data-testid="pip-layout-duplicate"
          disabled={s.saving}
          onClick={() => {
            if (dirty) setAsk({ why: 'duplicate' });
            else duplicatePipLayoutShown();
          }}
        >
          Duplicate
        </Button>
        {e && e.id !== '' && (
          <HoldButton
            to="delete"
            data-testid="pip-layout-delete"
            disabled={s.saving}
            onHeld={() => void deletePipLayout(e.id)}
          />
        )}
        {shown && s.shownId !== '' && s.chosenId !== s.shownId && !dirty && (
          <Button
            data-testid="pip-layout-use"
            disabled={s.saving}
            onClick={() => void choosePipLayout(s.shownId)}
          >
            Use this layout
          </Button>
        )}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {!e && shown && (
          <Notice tone="info">
            {shown.name} is built in and cannot be changed. Duplicate it to make a layout of your own to place
            as you like.
          </Notice>
        )}
        {e ? (
          <BoxCanvas
            size={PIP_CANVAS}
            boxes={e.boxes.map((b) => ({
              id: b.kind,
              frame: pipBoxOnCanvas(b),
              name: BOX_NAMES[b.kind],
              min: { width: PIP_CANVAS.width * 0.05, height: PIP_CANVAS.height * 0.05 },
            }))}
            selected={s.boxKind}
            onSelect={(id) => {
              choosePipBox(id === 'slides' || id === 'speaker' ? id : null);
            }}
            onChange={(id, frame, done) => {
              if (id !== 'slides' && id !== 'speaker') return;
              // Drawn as it is dragged; the whole drag one step for Undo, at its end.
              if (done) movePipBox(id, frame);
              else dragPipBox(id, frame);
            }}
            picture={<LayoutPicture layout={e} />}
            label="The Picture in Picture layout. Tab chooses the next box, the arrow keys move it (Shift for ten pixels), and with Alt or Option they make it larger or smaller."
            testId="pip-layout-canvas"
          />
        ) : (
          shown && (
            <div
              className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-line"
              data-testid="pip-layout-preview"
            >
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <PipLayoutMini layout={shown} className="w-full max-w-[960px]" />
              </div>
            </div>
          )
        )}
      </div>

      {e && (
        <aside aria-label="Layout and box settings" className="w-72 shrink-0 space-y-4 overflow-y-auto pr-1">
          {s.problem && <Notice tone="danger">{s.problem}</Notice>}
          <Field label="Layout name">
            <TextInput
              value={e.name}
              maxLength={60}
              data-testid="pip-layout-name"
              onChange={(ev) => {
                const name = ev.currentTarget.value;
                changePipLayout((l) => ({ ...l, name }), 'Renamed the layout');
              }}
            />
          </Field>
          <Field label="Behind the boxes">
            <ColorInput
              value={e.background}
              data-testid="pip-layout-background"
              onChange={(ev) => {
                const background = ev.currentTarget.value;
                changePipLayout((l) => ({ ...l, background }), 'Changed the colour behind the boxes');
              }}
            />
          </Field>
          <section aria-label="Boxes" className="space-y-2">
            <h3 className="text-sm font-semibold">Boxes</h3>
            <ul className="overflow-hidden rounded-lg border border-line" data-testid="pip-layout-boxes">
              {[...e.boxes].reverse().map((b) => (
                <li key={b.kind}>
                  <button
                    type="button"
                    aria-current={s.boxKind === b.kind ? 'true' : undefined}
                    data-testid={`pip-layout-box-${b.kind}`}
                    className={cx(
                      'flex h-9 w-full items-center gap-2 px-3 text-left text-sm',
                      s.boxKind === b.kind ? 'bg-panel-3 font-medium' : 'hover:bg-panel-2',
                    )}
                    onClick={() => {
                      choosePipBox(b.kind);
                    }}
                  >
                    <span
                      aria-hidden="true"
                      data-own-colours=""
                      className="h-3 w-3 rounded-sm"
                      style={{ background: PIP_MINI_COLOURS[b.kind] }}
                    />
                    {BOX_NAMES[b.kind]}
                    <span className="ml-auto text-xs text-muted">{BOX_WHAT[b.kind]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {box ? (
            <BoxFields key={box.kind} layout={e} box={box} />
          ) : (
            <p className="text-xs text-muted">Choose a box to change it.</p>
          )}
        </aside>
      )}

      {ask && (
        <KeepChangesDialog
          name={<>the Picture in Picture layout “{e?.name ?? ''}”</>}
          lost={s.saved === null ? 'This new layout is not saved yet.' : 'You changed this layout.'}
          live="Saving changes the audience screens at once if Picture in Picture shows this layout."
          onKeepEditing={() => {
            setAsk(null);
          }}
          onSave={() => {
            const was = ask;
            setAsk(null);
            void savePipLayout().then((ok) => {
              if (!ok || isPipLayoutDirty(usePipLayouts.getState())) return;
              if (was.why === 'close') closePipLayouts();
              else if (was.why === 'new') newPipLayoutShown();
              else if (was.why === 'duplicate') duplicatePipLayoutShown();
              else showPipLayout(was.to);
            });
          }}
          onThrowAway={() => {
            const was = ask;
            setAsk(null);
            if (was.why === 'close') closePipLayouts();
            else if (was.why === 'switch') showPipLayout(was.to);
            else {
              showPipLayout(s.saved?.id ?? s.chosenId);
              if (was.why === 'new') newPipLayoutShown();
              else duplicatePipLayoutShown();
            }
          }}
        />
      )}
    </Dialog>
  );
}
