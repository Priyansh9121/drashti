import { useEffect, useId, useState } from 'react';
import type { EngineCommand } from '../../../../shared/engine/commands';
import type { PipMotion, PipPlace, PipSource } from '../../../../shared/engine/state';
import { PIP_CORNERS, PIP_MOTIONS, PIP_SIZES } from '../../../../shared/engine/state';
import { DEFAULT_PIP_PLACE, PIP_CORNER_NAMES, PIP_SIZE_NAMES } from '../../../../shared/pip/pip';
import type { VideoInput } from '../../../../shared/video-and-sound/video-inputs';
import { loadMedia, useMedia } from '../../library/list/library-store';
import { usePractice } from '../../practice/practice-store';
import { SectionTitle } from '../../ui/panels/SectionTitle';
import { insetCard } from '../../ui/lists/cards';
import { Button } from '../../ui/buttons/Button';
import { choiceCard } from '../../ui/buttons/choice';
import { cx } from '../../ui/drawing/cx';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, Select } from '../../ui/panels/Field';
import type { Icon } from '../../ui/drawing/icons';
import { ArrowLeftRight, Image, PictureInPicture2, Presentation, Video, X } from '../../ui/drawing/icons';
import { Notice } from '../../ui/dialogs/Notice';
import { radioKeys, radioTabIndex } from '../../ui/buttons/radio';
import { Toggle } from '../../ui/buttons/Toggle';
import { WaitWords } from '../../ui/numbers/Waiting';
import { dispatch } from '../actions';
import {
  boxName,
  boxWhere,
  closePipDialog,
  placeBox,
  rememberedPlace,
  takeOffPip,
  usePipBox,
  usePipLast,
  usePipUi,
} from './pip-store';
import { startKind } from './pip-panel';
import type { PreviewSource } from './pip-preview';
import { PipPreview } from './PipPreview';

/*
 * Picture in Picture… (Session 50): what goes in the box on the audience screens (a video input, a picture or
 * video from Media, or the slides, made small while the main picture shows the background), and where it sits and how it looks: a corner (or dragged anywhere in LIVE), Small, Medium or
 * Large, a thin border and rounded corners, and how it comes on and goes off. Those are on the screens at once
 * while a box is up, and remembered in the library for the next. Swap and Take off are here and under LIVE.
 * Nothing goes up until Show in the box. (Another app's
 * window, from Show a Window…'s list, could go in it until alpha.25: both were removed, the owner's item 4.)
 * Beside the choices (QA24-PIPPREVIEW-1), a preview of the box as chosen over what the screens show now, following
 * each choice as it is made, sending nothing (operator/pip/PipPreview.tsx); kept in view as the choices scroll.
 * Only the practice show opens it (operator/pip/pip-open.ts), so it is Pro Mode's alone: for the show, Picture in Picture's
 * own window does this in both modes (Simple Mode's section opened the dialog until alpha.31).
 * In the practice show (rc4 review 9, finding 1) the bar and the header still open it, but all it sends works the
 * hall's real screens, so Show in the box, Take off, Swap and every placing choice are off there, one line saying
 * why; what goes in the box can still be chosen and previewed (that sends nothing).
 */

type Kind = PipSource['kind'];

const KINDS: { id: Kind; label: string; hint: string; icon: Icon }[] = [
  {
    id: 'slides',
    label: 'The slides',
    hint: 'Made small; the main picture shows the background',
    icon: Presentation,
  },
  { id: 'input', label: 'A video input', hint: 'A camera or a capture input on this computer', icon: Video },
  { id: 'media', label: 'A picture or video', hint: 'From Media; a video plays without sound', icon: Image },
];

const MOTION_NAMES: Record<PipMotion, string> = {
  fade: 'Fade',
  scale: 'Scale',
  slide: 'Slide in from its corner',
};

const GRID: Record<2 | 3 | 4, string> = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' };

/** A row of choices, one Tab stop, the arrows moving the choice (ui/buttons/radio.ts). */
function Choices<T extends string>({
  labelledBy,
  choices,
  value,
  onChoose,
  testId,
  columns,
  disabled = false,
}: {
  labelledBy: string;
  choices: readonly { id: T; label: string; hint?: string; icon?: Icon }[];
  value: T | null;
  onChoose: (choice: T) => void;
  testId: string;
  columns: 2 | 3 | 4;
  /** Every choice off (the practice show: placing works the hall's screens). */
  disabled?: boolean;
}) {
  const first = choices[0]?.id;
  if (first === undefined) return null;
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className={cx('grid gap-1.5', GRID[columns])}
      onKeyDown={radioKeys(
        choices.map((c) => c.id),
        value ?? first,
        onChoose,
      )}
    >
      {choices.map((c, i) => {
        const on = c.id === value;
        const IconShape = c.icon;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={radioTabIndex(on, i, value !== null)}
            data-testid={`${testId}-${c.id}`}
            disabled={disabled}
            onClick={() => {
              onChoose(c.id);
            }}
            // One choice card (X4): choosing never makes its words bold. A show control (a28-review-ui #2): it
            // changes the screens at once while a box is up, so it is never eased, lifted or sunk.
            data-show-control=""
            {...choiceCard(
              on,
              'flex min-w-0 items-start gap-2 px-2.5 py-1.5 text-sm text-fg disabled:cursor-not-allowed disabled:opacity-40',
            )}
          >
            {IconShape && <IconShape size={16} aria-hidden="true" className="mt-0.5 shrink-0" />}
            <span className="min-w-0">
              <span className="block">{c.label}</span>
              {c.hint && <span className="block text-xs text-muted">{c.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** This computer's video inputs, as Media names them, followed while the dialog is open. */
function useInputs(open: boolean): VideoInput[] | null {
  const [inputs, setInputs] = useState<VideoInput[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const off = window.drashti.videoInputs.onChanged((view) => {
      if (live) setInputs(view.inputs);
    });
    window.drashti.videoInputs.list().then(
      (view) => {
        if (live) setInputs(view.inputs);
      },
      () => {
        if (live) setInputs([]);
      },
    );
    return () => {
      live = false;
      off();
    };
  }, [open]);
  return inputs;
}

export function PipDialog() {
  const open = usePipUi((s) => s.open);
  if (!open) return null;
  return <PipDialogBody />;
}

function PipDialogBody() {
  const box = usePipBox();
  // The practice show never reaches the hall: nothing here sends while it is on.
  const practising = usePractice((s) => s.on);
  const allMedia = useMedia((s) => s.media);
  const mediaLoaded = useMedia((s) => s.loaded);
  const chosenRow = useMedia((s) => s.anchorId);
  // What goes in the box: as picked, else the box's, else as the panel starts (startKind: the last put in, a camera, a
  // picture or video), once the inputs and Media are read. Never The slides by itself (alpha.27, pipux10: the least
  // expected, the slide going small).
  const [picked, setKind] = useState<Kind | null>(() => box?.source.kind ?? null);
  const last = usePipLast((s) => s.kind);
  const [inputId, setInputId] = useState<string | null>(() =>
    box?.source.kind === 'input' ? box.source.inputId : null,
  );
  const [mediaId, setMediaId] = useState<string | null>(() =>
    box?.source.kind === 'media' ? box.source.mediaId : null,
  );
  // The place shown: the box's while one is up, else the one the library remembers.
  const [place, setPlace] = useState<PipPlace>(() => box?.place ?? DEFAULT_PIP_PLACE);
  // Changed here: the place the library remembers, read meanwhile, never undoes it.
  const [touched, setTouched] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputs = useInputs(true);
  const kindsId = useId();
  const whereId = useId();
  const sizeId = useId();
  const motionId = useId();

  useEffect(() => {
    if (!mediaLoaded) void loadMedia();
  }, [mediaLoaded]);
  // With no box up, the place the library remembers, once it is read.
  const up = box !== null;
  useEffect(() => {
    if (up || touched) return;
    let live = true;
    void rememberedPlace().then((remembered) => {
      if (live) setPlace(remembered);
    });
    return () => {
      live = false;
    };
  }, [up, touched]);

  const media = allMedia.filter(
    (m) => (m.kind === 'image' || m.kind === 'video') && !m.missing && m.unplayable === null,
  );
  const read = inputs !== null && mediaLoaded;
  const kind: Kind | null =
    picked ?? (read ? startKind({ last, inputs: inputs.length, media: media.length }) : null);
  // What is chosen of each kind: as picked, else the Media list's chosen row, else the first there is.
  const input = inputs?.find((i) => i.id === inputId) ?? inputs?.[0] ?? null;
  const picture =
    media.find((m) => m.id === mediaId) ?? media.find((m) => m.id === chosenRow) ?? media[0] ?? null;
  const source: Extract<EngineCommand, { type: 'showPip' }>['source'] | null =
    kind === null
      ? null
      : kind === 'slides'
        ? { kind: 'slides' }
        : kind === 'input'
          ? input && { kind: 'input', inputId: input.id }
          : picture && { kind: 'media', mediaId: picture.id };
  // Already in the box: nothing to put up.
  const same =
    box !== null &&
    source !== null &&
    source.kind === box.source.kind &&
    (source.kind === 'slides' ||
      (source.kind === 'input' && box.source.kind === 'input' && source.inputId === box.source.inputId) ||
      (source.kind === 'media' && box.source.kind === 'media' && source.mediaId === box.source.mediaId));

  // The preview's box: what is chosen, by its name (a video input named, never opened there).
  let shown: PreviewSource = { kind: 'none' };
  if (kind === 'slides') shown = { kind: 'slides' };
  else if (kind === 'input' && input) shown = { kind: 'input', name: input.name };
  else if (kind === 'media' && picture && picture.kind !== 'audio')
    shown = { kind: 'media', mediaId: picture.id, media: picture.kind, name: picture.name };

  const change = (next: Partial<PipPlace>) => {
    if (practising) return;
    const changed = { ...place, ...next };
    setTouched(true);
    setPlace(changed);
    void placeBox(changed).then(setProblem);
  };
  const show = async () => {
    if (!source || practising) return;
    setBusy(true);
    const result = await window.drashti.engine.dispatch({ type: 'showPip', source, place });
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    usePipLast.setState({ kind: source.kind });
    closePipDialog();
  };

  return (
    <Dialog
      title="Picture in Picture"
      subtitle="Something small in a corner of the hall’s screens: a camera, a picture, or the slides."
      onClose={closePipDialog}
      closeLabel="Close Picture in Picture"
      size="lg"
      testId="pip-dialog"
      note={
        practising
          ? null
          : source === null
            ? 'Choose what goes in the box first.'
            : same && 'This is in the box now.'
      }
      footer={
        <>
          {/* Take off where every dialog's buttons are (the owner's review, 8 Dec 2026, item 4), only while a box is
              up: the box alone comes off, the dialog stays open to put up another. */}
          {box && (
            <Button
              instant
              icon={X}
              data-testid="pip-take-off"
              className="mr-auto"
              disabled={practising}
              onClick={() => void takeOffPip()}
            >
              Take off Picture in Picture
            </Button>
          )}
          <Button onClick={closePipDialog}>Close</Button>
          <Button
            variant="primary"
            icon={PictureInPicture2}
            data-testid="pip-show"
            disabled={source === null || same || busy || practising}
            onClick={() => void show()}
          >
            {up ? 'Put this in the box' : 'Show in the box'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        {/* The preview first, as in the Lower Thirds studio; kept in view while the choices scroll beside it. */}
        <PipPreview place={place} source={shown} className="md:sticky md:top-0 md:w-72 md:shrink-0" />
        <div className="min-w-0 flex-1 space-y-5">
          {practising && (
            <Notice tone="warning" compact role="status" data-testid="pip-practice">
              Practice is on: Picture in Picture works the hall’s screens. Stop practising first.
            </Notice>
          )}
          {problem && (
            <Notice tone="danger" compact onDismiss={() => setProblem(null)}>
              {problem}
            </Notice>
          )}
          {box && (
            <div
              role="status"
              data-testid="pip-now"
              {...insetCard('flex flex-wrap items-center gap-2 px-3 py-2 text-sm', false)}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-bold">In the box now: {boxName(box.source, allMedia)}</span>
                <span className="block text-xs text-muted">{boxWhere(box)}</span>
              </span>
              <Button
                size="sm"
                instant
                icon={ArrowLeftRight}
                data-testid="pip-swap"
                disabled={practising}
                onClick={() => void dispatch({ type: 'swapPip' })}
              >
                Swap
              </Button>
            </div>
          )}

          <section className="space-y-2">
            <SectionTitle id={kindsId}>What goes in the box</SectionTitle>
            <Choices
              labelledBy={kindsId}
              choices={KINDS}
              value={kind}
              onChoose={setKind}
              testId="pip-kind"
              columns={2}
            />
            {kind === null && read && (
              <p className="text-xs text-muted" data-testid="pip-choose-first">
                Choose what goes in the box first.
              </p>
            )}
            {kind === 'slides' && (
              <p className="text-xs text-muted">
                The slide as designed, made small. The main picture shows the background and messages without
                it.
              </p>
            )}
            {kind === 'input' &&
              (inputs === null ? (
                <p role="status" className="text-xs text-muted">
                  <WaitWords>Looking for video inputs…</WaitWords>
                </p>
              ) : inputs.length === 0 ? (
                <p className="text-xs text-muted" data-testid="pip-no-inputs">
                  No video inputs yet: name one under Video inputs in Media first.
                </p>
              ) : (
                <Field label="Video input">
                  <Select
                    data-testid="pip-input"
                    value={input?.id ?? ''}
                    onChange={(e) => {
                      setInputId(e.target.value);
                    }}
                  >
                    {inputs.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            {kind === 'media' &&
              (!mediaLoaded ? (
                <p role="status" className="text-xs text-muted">
                  <WaitWords>Looking for pictures and videos…</WaitWords>
                </p>
              ) : media.length === 0 ? (
                <p className="text-xs text-muted" data-testid="pip-no-media">
                  No pictures or videos in Media yet: import some first.
                </p>
              ) : (
                <Field label="Picture or video">
                  <Select
                    data-testid="pip-media"
                    value={picture?.id ?? ''}
                    onChange={(e) => {
                      setMediaId(e.target.value);
                    }}
                  >
                    {media.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
          </section>

          <section className="space-y-2">
            <SectionTitle id={whereId}>Where it sits</SectionTitle>
            <Choices
              labelledBy={whereId}
              choices={PIP_CORNERS.map((id) => ({ id, label: PIP_CORNER_NAMES[id] }))}
              value={place.corner}
              onChoose={(corner) => {
                change({ corner });
              }}
              testId="pip-corner"
              columns={4}
              disabled={practising}
            />
            <p className="text-xs text-muted" data-testid="pip-where">
              {place.corner === null
                ? `Where it was dragged: ${String(Math.round(place.x * 100))}% across, ${String(Math.round(place.y * 100))}% down. Choose a corner, or drag the box in LIVE.`
                : 'Or drag the box in LIVE to put it anywhere on the screen.'}
            </p>
          </section>

          <section className="space-y-2">
            <SectionTitle id={sizeId}>Size</SectionTitle>
            <Choices
              labelledBy={sizeId}
              choices={PIP_SIZES.map((id) => ({ id, ...PIP_SIZE_NAMES[id] }))}
              value={place.size}
              onChoose={(size) => {
                change({ size });
              }}
              testId="pip-size"
              columns={3}
              disabled={practising}
            />
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
              <Toggle
                label="A thin border"
                checked={place.border}
                onChange={(border) => {
                  change({ border });
                }}
                data-testid="pip-border"
                disabled={practising}
              />
              <Toggle
                label="Rounded corners"
                checked={place.rounded}
                onChange={(rounded) => {
                  change({ rounded });
                }}
                data-testid="pip-rounded"
                disabled={practising}
              />
            </div>
          </section>

          <section className="space-y-2">
            <SectionTitle id={motionId}>How it comes on and goes off</SectionTitle>
            <Choices
              labelledBy={motionId}
              choices={PIP_MOTIONS.map((id) => ({ id, label: MOTION_NAMES[id] }))}
              value={place.motion}
              onChoose={(motion) => {
                change({ motion });
              }}
              testId="pip-motion"
              columns={3}
              disabled={practising}
            />
            <p className="text-xs text-muted">
              Swap and moving it move the same way on every screen. The box makes no sound: a video in it
              plays muted.
            </p>
          </section>
        </div>
      </div>
    </Dialog>
  );
}
