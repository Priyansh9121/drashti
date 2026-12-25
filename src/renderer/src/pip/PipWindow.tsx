import type { CSSProperties } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import type { PipMotion, PipPlace } from '../../../shared/engine/state';
import { PIP_MOTIONS } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import { pipLayoutBoxes, type PipLayout } from '../../../shared/pip-layouts';
import { useEngine } from '../engine/engine-store';
import { showQuiet } from '../engine/show-quiet';
import { giveKeysBack31 } from '../operator/handed-keys31';
import { PANEL_KINDS, type PanelKind, startKind } from '../operator/pip-panel';
import { pipRect } from '../render/pip';
import { pipShowTransform } from '../render/pip-layout';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Select } from '../ui/Field';
import { usePersistentState } from '../ui/persist';
import type { Icon } from '../ui/icons';
import { ArrowLeftRight, Check, Image, Presentation, SlidersHorizontal, Video, X } from '../ui/icons';
import { Choices } from './Choices';
import { usePipAsk } from './PipAsk';
import { PipLayoutSlot } from './PipLayoutSlot';
import {
  boxMedia,
  boxName,
  byKeyboardFrom,
  chosenSource,
  goLive,
  lastKindFrom,
  type PipChoice,
  showCommand,
  stateLine,
  WINDOW_WORDS,
} from './pip-window';
import { choosePipLayout, editPipLayouts, sendPip, usePipWindow } from './pip-window-store';
import { chosenShape, showsPlace } from './pip-layouts-seam';

/*
 * Picture in Picture's own window (alpha.28 P8; the owner, 10 Dec 2026: "i click and a new window opens, simple way to
 * go live in picture in picture and go off live"; mockup N/reports/ui29/mockups/pip-window.html). Opened from the top
 * bar's Picture in Picture ↗ (and Tools › Picture in Picture…). Top to bottom:
 * - the state line: OFF, nothing small on the screens; or LIVE, in the live colour, what is in the box, where, how big;
 * - What to show small: Camera, Picture or video, The slides, then which one (the camera first, never the slides by
 *   itself: operator/pip-panel.ts startKind);
 * - the preview of the audience screen, and beside it the layout slot (PipLayoutSlot.tsx: P10's layouts and Edit
 *   layouts…, through pip-layouts-seam.ts; for the classic box, where and how big);
 * - the big Go live in Picture in Picture (Put this in instead while another box is up; Live in Picture in Picture,
 *   pressing nothing, while what is chosen is up) and a clear Go off, with the line under them saying what they do or
 *   why they cannot be pressed;
 * - Swap big and small, and Border and motion… (a thin border, rounded corners, how it comes on and goes off).
 * Simple Mode's too, while Picture in Picture is chosen for it (its section under LIVE did this until alpha.31): the
 * same window without Edit layouts…, which is Pro Mode's. What a mode may do is the main process's to say
 * (main/simple-mode.ts, the engine's refusal); without Picture in Picture in Simple Mode it closes this window.
 * What goes in the box waits for the big button; where, how big, the border and the motion move a box that is up at
 * once (placePip), and with none up are where the next one goes, sent with it.
 */

const KIND_ICONS: Record<PanelKind, Icon> = { input: Video, media: Image, slides: Presentation };

const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';

/** This page's query, where the main process names the kind last put in the box (none in a page without one). */
function pageSearch(): string {
  try {
    return window.location.search;
  } catch {
    return '';
  }
}

const MOTION_NAMES: Record<PipMotion, string> = {
  fade: 'Fade',
  scale: 'Scale',
  slide: 'Slide in',
};

/** The preview's screen: 16:9, the box placed as the screens place it (render/pip.ts pipRect). */
const CANVAS = { width: 1920, height: 1080 };
const pct = (n: number, of: number) => `${String((n / of) * 100)}%`;

/**
 * The audience screen in small, for the eyes (hidden from screen readers; its words are in the caption): the box
 * where it goes with what is in it named, the rest the main picture. Plain boxes and words, never a picture of the
 * library's (this window's page has none: pip.html's policy names no library media). In a layout (P10), as the hall's
 * screens draw it (render/Scene.tsx, PipLayerView.tsx): the layout's colour behind, the slides made smaller whole into
 * their box (pipShowTransform), each box with its own border and corners, the front one over the other.
 */
function Preview({
  place,
  inBox,
  behind,
  swapped,
  layout,
}: {
  place: PipPlace;
  inBox: string;
  behind: string;
  swapped: boolean;
  layout?: PipLayout;
}) {
  const arranged = layout ? pipLayoutBoxes(layout, swapped) : null;
  const r = arranged
    ? {
        x: arranged.speaker.x * CANVAS.width,
        y: arranged.speaker.y * CANVAS.height,
        width: arranged.speaker.width * CANVAS.width,
        height: arranged.speaker.height * CANVAS.height,
      }
    : pipRect(place, CANVAS);
  const small = !layout && swapped ? behind : inBox;
  const large = !layout && swapped ? inBox : behind;
  const fit = arranged
    ? pipShowTransform(
        {
          x: arranged.slides.x * CANVAS.width,
          y: arranged.slides.y * CANVAS.height,
          width: arranged.slides.width * CANVAS.width,
          height: arranged.slides.height * CANVAS.height,
        },
        CANVAS,
      )
    : null;
  const main: CSSProperties | undefined = fit
    ? {
        left: pct(fit.x, CANVAS.width),
        top: pct(fit.y, CANVAS.height),
        width: pct(CANVAS.width * fit.scale, CANVAS.width),
        height: pct(CANVAS.height * fit.scale, CANVAS.height),
        zIndex: arranged?.front === 'slides' ? 2 : 0,
        background: '#1c1f26',
      }
    : undefined;
  // Each box's border and corners: the layout's own in a layout, the box's place's for the classic box.
  const boxLook = arranged ? arranged.speaker : place;
  const mainLook = arranged ? arranged.slides : null;
  const box: CSSProperties = {
    left: pct(r.x, CANVAS.width),
    top: pct(r.y, CANVAS.height),
    width: pct(r.width, CANVAS.width),
    height: pct(r.height, CANVAS.height),
  };
  return (
    <div
      aria-hidden="true"
      data-a11y-picture=""
      className="relative aspect-video w-full overflow-hidden rounded-md bg-black text-white forced-colors:border forced-colors:border-[CanvasText]"
      style={layout ? { background: layout.background } : undefined}
    >
      <span
        className={cx(
          'absolute inset-0 flex items-center justify-center overflow-hidden px-2 text-center text-xs text-white/80',
          mainLook?.border && 'outline-[1.5px] outline-white/85 outline-solid',
          mainLook?.rounded && 'rounded-[3px]',
        )}
        style={main}
      >
        {large}
      </span>
      <span
        className={cx(
          'absolute flex items-end overflow-hidden bg-[color-mix(in_oklab,var(--color-accent)_35%,black)] p-1 text-[10px] leading-tight font-semibold',
          boxLook.border && 'outline-[1.5px] outline-white/85 outline-solid',
          boxLook.rounded && 'rounded-[3px]',
        )}
        style={box}
        data-testid="pip-window-preview-box"
      >
        <span className="truncate">{small}</span>
      </span>
    </div>
  );
}

export function PipWindow() {
  const box = useEngine((s) => s.state?.layers.pip ?? null);
  const ready = useEngine((s) => s.state !== null);
  const simple = usePipWindow((s) => s.simple);
  const inputs = usePipWindow((s) => s.inputs);
  const chosenInput = usePipWindow((s) => s.chosenInput);
  const media = boxMedia(usePipWindow((s) => s.media));
  const allMedia = usePipWindow((s) => s.media);
  const remembered = usePipWindow((s) => s.remembered);
  const layouts = usePipWindow((s) => s.layouts);
  const [picked, setPicked] = useState<PanelKind | null>(null);
  const [inputId, setInputId] = useState<string | null>(null);
  const [mediaId, setMediaId] = useState<string | null>(null);
  // Where the next box goes, as changed here with none up (sent with Go live; the main process remembers it then).
  const [draft, setDraft] = useState<Partial<PipPlace>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(0);
  const desiredPlace = useRef<PipPlace | null>(null);
  const [more, setMore] = useState(false);
  // The kind last put in the box this run, as the main process named it opening this window (the panel's, pipux10).
  const [last] = useState(() => lastKindFrom(pageSearch()));
  // The panel's first-time hint (alpha.27 A), the same remembered answer: gone after Got it or the first box from here.
  const [hintDone, setHintDone] = usePersistentState('pip.panelHint', false, isBoolean);
  const top = useRef<HTMLElement>(null);
  const ask = usePipAsk(top, simple);
  const hintId = useId();
  const kindsId = useId();
  const lineId = useId();
  const lookId = useId();
  const motionId = useId();

  const up = box !== null;
  const counts = { inputs: inputs?.length ?? null, media: media?.length ?? null };
  const kind = picked ?? box?.source.kind ?? startKind({ last, ...counts });
  const choice: PipChoice | null = chosenSource(kind, {
    inputs,
    chosenInput,
    media,
    inputId,
    mediaId,
    box: box?.source ?? null,
  });
  const action = goLive({ ready, box, kind, choice, ...counts, simple });
  // Only while Go live can be pressed and nothing is up, so a line saying why it cannot is never left alone with it.
  const hinted = !hintDone && !up && action.enabled;
  const place: PipPlace = box?.place ?? { ...(remembered ?? DEFAULT_PIP_PLACE), ...draft };
  const state = stateLine(box, box ? boxName(box.source, allMedia) : '');
  const chosenName =
    choice === null
      ? 'Nothing chosen'
      : choice.kind === 'slides'
        ? 'The slides'
        : choice.kind === 'input'
          ? (inputs?.find((i) => i.id === choice.inputId)?.name ?? 'A camera')
          : (media?.find((m) => m.id === choice.mediaId)?.name ?? 'A picture or video');
  const behind = choice?.kind === 'slides' ? 'The background' : 'The slides';
  const swapped = box?.swapped === true;
  // The layout the screens draw: the box up's while one is up, else the one chosen for the next (owner look, 11 Dec).
  const shown = box ? box.layout : chosenShape(layouts);
  const previewSmall = swapped && !shown ? behind : chosenName;
  const previewLarge = swapped && !shown ? chosenName : behind;

  // Opened, or brought forward, by the keyboard: it goes to the chosen kind, once what chooses it is read (until then
  // Camera had it, beside a chosen Picture or video) and unless it is on something already; no key here is the show's
  // before that. By the mouse: nothing has it, so one kind alone looks chosen and the show's keys stay the show's
  // (operator/handed-keys31.ts).
  const [opened] = useState(() => (byKeyboardFrom(pageSearch()) ? 1 : 0));
  const asked = opened + usePipWindow((s) => s.askedAgain);
  const placed = useRef(0);
  const known = ready && inputs !== null && allMedia !== null;
  useEffect(() => {
    if (!known || placed.current === asked) return;
    const frame = requestAnimationFrame(() => {
      placed.current = asked;
      if (document.activeElement !== null && document.activeElement !== document.body) return;
      top.current
        ?.querySelector<HTMLElement>('[data-testid="pip-window-kind"] [tabindex="0"]')
        ?.focus({ preventScroll: true, focusVisible: true });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [asked, known]);

  const send = async (command: Parameters<typeof sendPip>[0]): Promise<boolean> => {
    pending.current += 1;
    setBusy(true);
    const wrong = await sendPip(command);
    pending.current -= 1;
    setBusy(pending.current > 0);
    setProblem(wrong);
    return wrong === null;
  };
  // Where, Size, Border, Rounded corners and How it comes on stay live while a change is on its way (as the panel's
  // were): each change builds on the one still on its way, so quick keys are all kept.
  const change = (next: Partial<PipPlace>) => {
    if (box) {
      const place = {
        ...(pending.current === 0 ? box.place : (desiredPlace.current ?? box.place)),
        ...next,
      };
      desiredPlace.current = place;
      void send({ type: 'placePip', place });
    } else setDraft((d) => ({ ...d, ...next }));
  };
  const goLiveNow = async () => {
    if (pending.current > 0 || !action.enabled || choice === null) return;
    if (await send(showCommand(choice, place, layouts.chosenId))) {
      setDraft({});
      setHintDone(true);
      // The next key is the show's, as it was when this was a dialog that shut here.
      giveKeysBack31(top.current?.querySelector('[data-testid="pip-window-go-live"]'));
    }
  };

  return (
    <main
      ref={top}
      aria-label="Picture in Picture window"
      data-window-ground=""
      className="relative flex h-screen min-h-0 flex-col bg-panel text-sm text-fg"
    >
      {/* Its header: the state line, and Picture in Picture's ? (PipAsk.tsx) at its end, the window being its panel.
          Steady as the box goes live (a28-live-steady, the LIVE column audit's L3): its edge is 1 px either way, the
          live red's second pixel drawn inside it as a shadow, which takes no room (it went 1 to 2 px, moving all under
          it); and the chip is as wide for OFF as for LIVE, so its words never slide. */}
      <div
        data-testid="pip-window-state"
        data-window-bar=""
        data-live={state.live ? 'true' : undefined}
        className={cx(
          'flex shrink-0 items-center gap-2.5 border-b px-4 py-2.5',
          state.live
            ? 'border-live-edge bg-panel-2 shadow-[inset_0_-1px_0_var(--color-live-edge)]'
            : 'border-line',
        )}
      >
        <span role="status" className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={cx(
              'min-w-12 shrink-0 rounded-md border px-1.5 py-0.5 text-center text-xs font-bold tracking-wide',
              state.live
                ? 'border-live bg-live text-white forced-colors:border-[Highlight]'
                : 'border-field text-muted',
            )}
          >
            {state.chip}
          </span>
          <span className="min-w-0 truncate font-medium" title={state.words}>
            {state.words}
          </span>
        </span>
        {ask.button}
      </div>
      {ask.card}

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
        <section aria-labelledby={kindsId} className="space-y-2">
          <h2 id={kindsId} className="text-sm font-semibold">
            What to show small
          </h2>
          <Choices
            label="What to show small"
            testId="pip-window-kind"
            className="grid-cols-3"
            value={kind}
            onChoose={(next) => {
              setPicked(next);
              setProblem(null);
            }}
            choices={PANEL_KINDS.map((k) => {
              const KindIcon = KIND_ICONS[k.id];
              return {
                id: k.id,
                label: k.label,
                description: k.line,
                picture: <KindIcon size={16} aria-hidden="true" className="shrink-0" />,
              };
            })}
          />
          <div className="flex min-h-8 items-center text-xs text-muted">
            {kind === 'input' && inputs !== null && inputs.length > 0 && choice?.kind === 'input' && (
              <Select
                aria-label="Camera"
                data-testid="pip-window-input"
                value={choice.inputId}
                onChange={(e) => {
                  setInputId(e.target.value);
                }}
                className="w-full"
              >
                {inputs.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            )}
            {kind === 'media' && media !== null && media.length > 0 && choice?.kind === 'media' && (
              <Select
                aria-label="Picture or video"
                data-testid="pip-window-media"
                value={choice.mediaId}
                onChange={(e) => {
                  setMediaId(e.target.value);
                }}
                className="w-full"
              >
                {media.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
            {kind === 'slides' && <span>{PANEL_KINDS.find((k) => k.id === 'slides')?.line}</span>}
          </div>
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)_200px] items-start gap-4 max-[520px]:grid-cols-1">
          <div data-testid="pip-window-preview" className="space-y-1.5">
            <Preview place={place} inBox={chosenName} behind={behind} swapped={swapped} layout={shown} />
            <p className="text-xs text-muted">
              {WINDOW_WORDS.preview}
              <span className="sr-only">
                {shown
                  ? `: ${chosenName} in the speaker box, ${behind.toLowerCase()} in the slides box${swapped ? ', places swapped' : ''}.`
                  : `: ${previewSmall} small, over ${previewLarge.toLowerCase()}.`}
              </span>
            </p>
          </div>
          <PipLayoutSlot
            place={place}
            up={up}
            disabled={busy}
            onChange={change}
            layouts={layouts}
            simple={simple}
            onChooseLayout={choosePipLayout}
            onEditLayouts={() => {
              editPipLayouts(layouts.chosenId);
            }}
          />
        </div>

        {problem && (
          <p role="alert" data-testid="pip-window-problem" className="text-xs text-danger">
            {problem}
          </p>
        )}
      </div>

      <div data-window-side="" className="shrink-0 space-y-2 border-t border-line px-4 pt-3 pb-3">
        {/* The first time, what to do, over the button it names, with Got it (the panel's hint, in its line until the
            owner's "only keep on top", 11 Dec 2026). */}
        {hinted && (
          <div className="flex items-center gap-2">
            <p id={hintId} data-testid="pip-window-hint" className="min-w-0 flex-1 text-xs text-fg">
              Choose what to show small, then press <b>{WINDOW_WORDS.goLive}</b>.
              {/* The panel's second sentence, word for word, wherever the corners and sizes show (the lead, 12 Dec). */}
              {showsPlace(layouts.chosenId) && ' A corner or a size below moves it.'}
            </p>
            <Button
              size="sm"
              variant="secondary"
              data-testid="pip-window-hint-ok"
              aria-describedby={hintId}
              onClick={() => {
                setHintDone(true);
                // Got it goes with the hint: the keyboard on the button it named rather than lost.
                top.current?.querySelector<HTMLElement>('[data-testid="pip-window-go-live"]')?.focus();
              }}
            >
              Got it
            </Button>
          </div>
        )}
        {/* Go live, Go off and Swap change the screens at once: show controls, as Swap and Take off are in LIVE's strip
            (a28-live-steady, the LIVE column audit's L2), so no colour fade and no lift, edge or dim of the interface
            motion (ui/motion.css leaves data-show-control out). */}
        <div className="grid grid-cols-[1.6fr_1fr] gap-2.5">
          <Button
            size="lg"
            instant
            data-testid="pip-window-go-live"
            aria-describedby={lineId}
            // While its answer is on the way it is only said to be off, as Swap is: disabled, it lost the keyboard.
            disabled={!action.enabled && !action.live}
            aria-disabled={action.live || busy ? true : undefined}
            icon={action.live ? Check : undefined}
            variant={action.live ? 'secondary' : 'live'}
            className={cx(
              'h-13 text-base font-bold',
              action.live && 'border-2 border-live-edge! hover:border-live-edge! hover:bg-panel-2',
            )}
            onClick={() => void goLiveNow()}
          >
            {!action.live && (
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-white forced-colors:bg-[ButtonText]"
              />
            )}
            {action.words}
          </Button>
          <Button
            size="lg"
            instant
            data-testid="pip-window-go-off"
            icon={X}
            variant="secondary"
            disabled={!up}
            className={cx('h-13 text-base', up && 'border-2 border-fg! font-bold')}
            onClick={() => void send({ type: 'hidePip' })}
          >
            {WINDOW_WORDS.goOff}
          </Button>
        </div>
        <p id={lineId} data-testid="pip-window-line" className="min-h-4 text-xs text-muted" role="status">
          {action.line ??
            (up ? 'Go off takes only the box off: the picture, background and sound stay.' : '')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {/* The ghost buttons' words on the content's edges (the LIVE column audit's L13): their own 8 px padding
              given back outside them, so Swap's icon starts and More's words end where the cards above do. */}
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowLeftRight}
            instant
            className="-ml-2"
            data-testid="pip-window-swap"
            disabled={!up}
            aria-disabled={busy || undefined}
            title={up ? 'The box’s picture and the main picture change places' : 'Go live first'}
            onClick={() => {
              if (pending.current === 0) void send({ type: 'swapPip' });
            }}
          >
            {WINDOW_WORDS.swap}
          </Button>
          <span className="flex-1" />
          <Button
            size="sm"
            variant="ghost"
            icon={SlidersHorizontal}
            className="-mr-2"
            data-testid="pip-window-more"
            aria-expanded={more}
            aria-controls={lookId}
            onClick={() => {
              setMore((m) => !m);
            }}
          >
            {WINDOW_WORDS.more}
          </Button>
        </div>
        {more && (
          <div
            id={lookId}
            role="group"
            aria-label="Border and motion"
            data-testid="pip-window-look"
            data-reveal31={showQuiet() ? '' : undefined}
            className="space-y-2 rounded-md border border-line bg-panel-2 px-3 py-2"
          >
            <div className="flex flex-wrap gap-x-6 gap-y-1">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={place.border}
                  onChange={(e) => {
                    change({ border: e.target.checked });
                  }}
                  className="h-4 w-4 accent-accent"
                />
                Border
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={place.rounded}
                  onChange={(e) => {
                    change({ rounded: e.target.checked });
                  }}
                  className="h-4 w-4 accent-accent"
                />
                Rounded corners
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span id={motionId} className="text-xs text-muted">
                How it comes on and goes off
              </span>
              <Choices
                labelledBy={motionId}
                label="How it comes on and goes off"
                testId="pip-window-motion"
                className="grid-cols-3 [&>button]:min-h-8"
                value={place.motion}
                onChoose={(motion) => {
                  change({ motion });
                }}
                choices={PIP_MOTIONS.map((motion) => ({
                  id: motion,
                  label: MOTION_NAMES[motion],
                  picture: null,
                }))}
              />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
