import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { EngineCommand } from '../../../shared/engine/commands';
import type { PipCorner, PipPlace, PipSize, PipSource } from '../../../shared/engine/state';
import { PIP_CORNERS, PIP_SIZES } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE, PIP_CORNER_NAMES, PIP_SIZE_NAMES } from '../../../shared/pip';
import { loadMedia, useMedia } from '../library/library-store';
import { usePractice } from '../practice/practice-store';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import type { Icon } from '../ui/icons';
import {
  ArrowLeftRight,
  Image,
  PictureInPicture2,
  Plus,
  Presentation,
  SlidersHorizontal,
  Video,
  X,
} from '../ui/icons';
import { Notice } from '../ui/Notice';
import { usePersistentState } from '../ui/persist';
import { radioKeys, radioTabIndex } from '../ui/radio';
import { openAddInput, useVideoInputs } from '../video-inputs/video-inputs-store';
import { dispatch } from './actions';
import { isKeyboardFocused } from './focus-origin';
import { SHORT_WINDOW } from './live-stand';
import { useLiveStanding } from './live-standing';
import {
  boxLine,
  gutterWhileScrolling,
  keyboardOnly,
  letGoAfterPointer,
  PANEL_KINDS,
  type PanelKind,
  panelAction,
  startKind,
  thinBarWidth,
} from './pip-panel';
import {
  openPipDialog,
  placeBox,
  takeOffPip,
  useBoxName,
  usePipBox,
  usePipLast,
  usePipPlace,
  usePipUi,
} from './pip-store';
import { PipSectionPreview } from './PipPreview';

/*
 * Picture in Picture's panel beside LIVE (alpha.27, pipux10; the owner, 9 Dec 2026: "it was hard for users to figure out
 * how to use it, even with the guide, a user should be able to use it very easily"). Pro Mode's Picture in Picture tool:
 * the whole job in one place, with LIVE in view above it and the show's keys still working (the dialog it replaced as
 * the way in hid LIVE and held the keys). Top to bottom:
 * - while a box is up, "On the screens now" in the live colour: what is in it, where and how big, with Swap big and
 *   small and Take off;
 * - the first time, a one-line hint (Got it; gone too once a box has gone up from here);
 * - What to show small: Camera, Picture or video, The slides (the camera first, the slides never chosen by itself:
 *   pip-panel.ts startKind), then which one;
 * - its one button, Show on the screens (Put this in instead with a box up), and the line under it saying what it does
 *   or why it cannot be pressed (pip-panel.ts panelAction): what is in the box changes only by this button;
 * - Where (four corners, each a small picture of the screen) and Size (Small, Medium, Large, each pictured): they move a
 *   box up at once, and are where the next one goes otherwise (pip-store.ts placeBox, remembered in the library);
 * - the preview of where it goes (PipPreview.tsx PipSectionPreview);
 * - More choices…: the dialog (a border, rounded corners, how it comes on and goes off).
 * In the practice show nothing here reaches the hall (rc4 review 9): the button, Swap, Take off and the places are off,
 * the line saying why. The tiles, Show on the screens and its line come first, so they are in view as it opens at
 * 1024 × 645; asked for (pip-open.ts openPip), it scrolls them into view and puts the focus on its first choice.
 */

const KIND_ICONS: Record<PanelKind, Icon> = { input: Video, media: Image, slides: Presentation };

/** The box's share of the screen's width by size (render/pip.ts PIP_WIDTHS: a quarter, a third, two fifths). */
const SIZE_SHARE: Record<PipSize, number> = { small: 0.25, medium: 1 / 3, large: 0.4 };

const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';

/** A small picture of the screen with the box in a corner at a size: drawn in the words' colour (forced colours too). */
function PlacePicture({ corner, size }: { corner: PipCorner; size: PipSize }) {
  const w = 32 * SIZE_SHARE[size];
  const h = w * (9 / 16);
  const x = corner.endsWith('left') ? 2 : 30 - w;
  const y = corner.startsWith('top') ? 2 : 16 - h;
  return (
    <svg aria-hidden="true" viewBox="0 0 32 18" className="h-[18px] w-8 shrink-0 overflow-visible">
      <rect x="0.5" y="0.5" width="31" height="17" rx="1.5" fill="none" stroke="currentColor" />
      <rect x={x} y={y} width={w} height={h} rx="0.75" fill="currentColor" />
    </svg>
  );
}

/** A choice's look: chosen, it has the accent's edge and bold words; in forced colours, the system's highlight edge. */
const CHOICE =
  'flex min-w-0 items-center gap-2 rounded-md border px-2 text-left text-xs disabled:cursor-not-allowed disabled:opacity-40';
const CHOSEN =
  'border-accent bg-panel-3 font-bold text-fg forced-colors:border-[Highlight] forced-colors:border-2';
const UNCHOSEN = 'border-field bg-panel-2 text-muted hover:border-muted forced-colors:border-[ButtonText]';

/**
 * A row of choices, one Tab stop, the arrows moving the choice (ui/radio.ts) when the keyboard put the focus there
 * (keyboardOnly): a choice the mouse made leaves the arrows to Next and Back.
 */
function Choices<T extends string>({
  label,
  choices,
  value,
  onChoose,
  testId,
  className,
  disabled = false,
  firstStop = false,
}: {
  label: string;
  /** `shown`: a shorter word to show (alpha.27 A); `label` stays its name for a screen reader and its tooltip. */
  choices: readonly { id: T; label: string; shown?: string; picture: ReactNode; description?: string }[];
  value: T | null;
  onChoose: (choice: T) => void;
  testId: string;
  className: string;
  disabled?: boolean;
  /** The choice the panel focuses when asked for (openPip). */
  firstStop?: boolean;
}) {
  const first = choices[0]?.id;
  if (first === undefined) return null;
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      className={cx('grid gap-1.5', className)}
      onKeyDown={keyboardOnly(
        isKeyboardFocused,
        radioKeys(
          choices.map((c) => c.id),
          value ?? first,
          onChoose,
        ),
      )}
    >
      {choices.map((c, i) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={radioTabIndex(on, i, value !== null)}
            aria-label={c.shown === undefined ? undefined : c.label}
            title={
              c.shown === undefined ? c.description : [c.label, c.description].filter(Boolean).join(': ')
            }
            data-testid={`${testId}-${c.id}`}
            data-pip-first={firstStop && radioTabIndex(on, i, value !== null) === 0 ? '' : undefined}
            disabled={disabled}
            onClick={() => {
              onChoose(c.id);
            }}
            className={cx(CHOICE, on ? CHOSEN : UNCHOSEN)}
          >
            {c.picture}
            <span className="min-w-0 truncate">{c.shown ?? c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Whether the window is short (live-stand.ts SHORT_WINDOW): read as each render is made, so in the render that brings
 * LIVE's verdict (live-standing.ts) the two agree, and heard as the window crosses the line with no verdict changed.
 */
function useShortWindow(): boolean {
  return useSyncExternalStore(hearShortWindow, isShortWindow, () => false);
}

function hearShortWindow(changed: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => undefined;
  const list = matchMedia(SHORT_WINDOW);
  list.addEventListener('change', changed);
  return () => {
    list.removeEventListener('change', changed);
  };
}

function isShortWindow(): boolean {
  return typeof matchMedia === 'function' && matchMedia(SHORT_WINDOW).matches;
}

/** Whether the box up holds what is chosen. */
function sameSource(box: PipSource, chosen: Extract<EngineCommand, { type: 'showPip' }>['source']): boolean {
  if (chosen.kind === 'slides') return box.kind === 'slides';
  if (chosen.kind === 'input') return box.kind === 'input' && box.inputId === chosen.inputId;
  return box.kind === 'media' && box.mediaId === chosen.mediaId;
}

/** "On the screens now", in the live colour, with Swap and Take off, while a box is up (`alone`: no other button). */
function OnTheScreens({
  practising,
  alone,
  onTakenOff,
}: {
  practising: boolean;
  alone: boolean;
  /** Taken off from here: the panel keeps the keyboard's place (the block, and Take off with it, is gone). */
  onTakenOff: () => void;
}) {
  const box = usePipBox();
  const name = useBoxName(box);
  if (!box) return null;
  return (
    <div
      role="status"
      data-testid="pip-panel-on"
      // One row (alpha.27 A, the owner's yes to short words): the live dot, what is in the box and where (cut short
      // here, whole in its tooltip and below in the corner and size chosen), Swap and Take off. Its heading is read, not
      // shown: the red edge and the dot say it.
      className="flex items-center gap-1.5 rounded-md border-2 border-live-edge bg-panel-2 px-2 py-1 forced-colors:border-[Highlight]"
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full bg-live-edge forced-colors:bg-[Highlight]"
      />
      <span className="sr-only">On the screens now: </span>
      <p
        className="min-w-0 flex-1 truncate text-xs font-bold"
        data-testid="pip-panel-on-line"
        title={boxLine(name, box.place, box.swapped)}
      >
        {boxLine(name, box.place, box.swapped)}
      </p>
      <Button
        size="sm"
        instant
        icon={ArrowLeftRight}
        className="shrink-0"
        data-testid="pip-panel-swap"
        data-pip-first=""
        aria-label="Swap big and small"
        title="Swap big and small"
        disabled={practising}
        onClick={() => void dispatch({ type: 'swapPip' })}
      >
        Swap
      </Button>
      <Button
        size="sm"
        instant
        // The one thing to do while nothing else is offered; beside Put this in instead, a plain button.
        variant={alone ? 'primary' : 'secondary'}
        icon={X}
        className="shrink-0"
        data-testid="pip-section-take-off"
        aria-label="Take off Picture in Picture"
        title="Take off Picture in Picture: only the box comes off"
        disabled={practising}
        onClick={() => {
          onTakenOff();
          void takeOffPip();
        }}
      >
        Take off
      </Button>
    </div>
  );
}

export function PipPanel() {
  const box = usePipBox();
  const up = box !== null;
  const practising = usePractice((s) => s.on);
  const inputs = useVideoInputs((s) => s.inputs);
  const chosenInput = useVideoInputs((s) => s.chosenId);
  const allMedia = useMedia((s) => s.media);
  const mediaLoaded = useMedia((s) => s.loaded);
  const chosenRow = useMedia((s) => s.anchorId);
  const last = usePipLast((s) => s.kind);
  const remembered = usePipPlace((s) => s.place);
  const asked = usePipUi((s) => s.asked);
  // When it opened: from the rail's tool since alpha.28 (P8: the top bar and the Tools menu open its own window), its
  // first part comes into view as it did when openPip asked for it (the focus stays where it was).
  const [openedAt] = useState(() => Date.now());
  const [picked, setPicked] = useState<PanelKind | null>(null);
  const [inputId, setInputId] = useState<string | null>(null);
  const [mediaId, setMediaId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hintDone, setHintDone] = usePersistentState('pip.panelHint', false, isBoolean);
  // When a box went up from here (its first part, with On the screens now, brought into view).
  const [shownAt, setShownAt] = useState(0);
  // When a tile was chosen here: the first part's height changes with it (Show beside a list or under a line), and LIVE
  // may stand or give way with it.
  const [chosenAt, setChosenAt] = useState(0);
  const standing = useLiveStanding();
  // The drawer's scrollbar's width while LIVE stands, kept free while it does not in a short window (pip-panel.ts
  // gutterWhileScrolling).
  const short = useShortWindow();
  const [bar] = useState(() => (typeof document === 'undefined' ? 0 : thinBarWidth(document)));
  const gutter = gutterWhileScrolling(standing, short, bar);
  const top = useRef<HTMLDivElement>(null);
  // A button the keyboard goes to once it is drawn, as the one pressed goes (Show on the screens, Take off).
  const focusNext = useRef<string | null>(null);
  const lineId = useId();
  const whereId = useId();
  const sizeId = useId();
  const moreId = useId();

  useEffect(() => {
    if (!mediaLoaded) void loadMedia();
  }, [mediaLoaded]);
  useEffect(() => {
    const want = focusNext.current;
    const next = want ? top.current?.querySelector<HTMLElement>(want) : null;
    if (!next) return;
    focusNext.current = null;
    // Only where the focus was left: in the panel, or nowhere (the button pressed gone), or on what holds the panel,
    // where the focus keeper (ui/focus-keeper.ts) put it two frames after the button went, when the box came up later
    // than that (CI's Windows, run 48200991210: Swap never focused, once).
    const at = document.activeElement;
    const panel = top.current;
    if (at === null || at === document.body || (panel !== null && (panel.contains(at) || at.contains(panel))))
      next.focus();
  });
  // Asked for just now (openPip): the focus on its first choice.
  useEffect(() => {
    if (Date.now() - asked > 2000) return;
    const frame = requestAnimationFrame(() => {
      top.current?.querySelector<HTMLElement>('[data-pip-first]')?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [asked]);
  // Its first part into view, asked for or put up from here just now, and again as LIVE's column lays itself out afresh
  // around it: in a short window, a first part taller than the room under a standing LIVE block makes the whole column
  // scroll instead (data-live-whole, live-stand.ts), and the scroll it carries over would leave it out of sight (CI's
  // Windows at 1024 × 645: a room of about 190 px, the tiles cut, run 48200991210). After a tile is chosen too, so the
  // tile just pressed stays in sight if LIVE gives way with the part's new height.
  useEffect(() => {
    if (Date.now() - Math.max(asked, openedAt, shownAt, chosenAt) > 2000) return;
    const frame = requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [asked, openedAt, shownAt, chosenAt, standing]);

  const media = allMedia.filter(
    (m) => (m.kind === 'image' || m.kind === 'video') && !m.missing && m.unplayable === null,
  );
  const counts = { inputs: inputs?.length ?? null, media: mediaLoaded ? media.length : null };
  const kind = picked ?? box?.source.kind ?? startKind({ last, ...counts });
  // Which one: as picked, else the box's own, else the chosen input or the Media list's chosen row, else the first.
  const boxInput = box?.source.kind === 'input' ? box.source.inputId : null;
  const boxMedia = box?.source.kind === 'media' ? box.source.mediaId : null;
  const input =
    [inputId, boxInput, chosenInput].map((id) => inputs?.find((i) => i.id === id)).find(Boolean) ??
    inputs?.[0] ??
    null;
  const picture =
    [mediaId, boxMedia, chosenRow].map((id) => media.find((m) => m.id === id)).find(Boolean) ??
    media[0] ??
    null;
  const source: Extract<EngineCommand, { type: 'showPip' }>['source'] | null =
    kind === 'slides'
      ? { kind: 'slides' }
      : kind === 'input'
        ? input && { kind: 'input', inputId: input.id }
        : kind === 'media'
          ? picture && { kind: 'media', mediaId: picture.id }
          : null;
  const same = box !== null && source !== null && sameSource(box.source, source);
  const action = panelAction({ up, same, practising, kind, ...counts });
  // Show on the screens beside which one where that is a list (a camera or a picture), so the first part is a row
  // shorter and LIVE stands over it in more short windows (alpha.27 A, S/drafts/a28-pip-compact.md). Beside the slides'
  // line or No camera yet it would squeeze them into many lines: there it stays under them, as before.
  const listed =
    (kind === 'input' && inputs !== null && inputs.length > 0) || (kind === 'media' && media.length > 0);
  const beside = listed && action.button !== null;
  // The first-time hint, in the line (alpha.27 A): only while Show can be pressed, so a line saying why it cannot is
  // never hidden behind it; gone after Got it or the first box from here, as before.
  const hinted = !hintDone && !up && action.enabled;
  const place: PipPlace = box?.place ?? remembered ?? DEFAULT_PIP_PLACE;

  const change = (next: Partial<PipPlace>) => {
    if (practising) return;
    void placeBox({ ...place, ...next }).then(setProblem);
  };
  const show = async () => {
    if (!source || !action.enabled || kind === null || busy) return;
    setBusy(true);
    const result = await window.drashti.engine.dispatch({ type: 'showPip', source, place });
    // Up: the button pressed has gone, so the keyboard goes on to Swap, first in On the screens now. Refused: the
    // focus stays on the button, beside the problem (review11 PX4).
    if (result.ok) focusNext.current = '[data-testid="pip-panel-swap"]';
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    setProblem(null);
    usePipLast.setState({ kind });
    setHintDone(true);
    setShownAt(Date.now());
  };

  return (
    <div
      // A size container, so its parts stack as before alpha.27 A where it is narrow (under 16 rem: LIVE at its least, 300
      // px, the panel about 200), and side by side where there is room (at 1280 wide LIVE is 380, the panel about 300).
      // On this, not its first part: a container is a formatting context of its own, which would keep the first part's
      // last row's margin inside it and make it taller than LIVE reckons (live-stand.ts).
      className="@container/pip-panel space-y-3"
      data-testid="pip-panel"
      style={gutter > 0 ? { paddingRight: gutter } : undefined}
    >
      <div
        ref={top}
        // No scroll margin: LIVE's judgement counts this part's own height only (live-stand.ts wholeNeeds), and the
        // scrollIntoView above would count a margin too: with less than it to spare, the line under Show was cut (CI's
        // Windows at 1280 × 720, 5 px of an 8 px scroll-mt-2, runs 48214209560 and 48216644383).
        className="space-y-2"
        // Seen whole under a still LIVE block, or the whole column scrolls (operator/live-stand.ts), as Chat's messages.
        data-live-whole=""
      >
        <OnTheScreens
          practising={practising}
          alone={action.button === null}
          onTakenOff={() => {
            // Take off goes with the block: the keyboard goes back to Show on the screens.
            focusNext.current = '[data-testid="pip-panel-show"]';
          }}
        />
        <Choices
          label="What to show small"
          choices={PANEL_KINDS.map((k) => {
            const KindIcon = KIND_ICONS[k.id];
            return {
              id: k.id,
              label: k.label,
              shown: k.short,
              description: k.line,
              picture: <KindIcon size={16} aria-hidden="true" className="shrink-0" />,
            };
          })}
          value={kind}
          onChoose={(next) => {
            setPicked(next);
            setProblem(null);
            setChosenAt(Date.now());
          }}
          testId="pip-panel-kind"
          // Each icon beside its short word: one short row (alpha.27 A). Where the panel is narrow (LIVE at its least) the
          // icon above the word, as before: beside it there, "Camera" would not fit.
          className="grid-cols-3 [&>button]:h-auto [&>button]:min-h-9 [&>button]:justify-center [&>button]:gap-1 [&>button]:px-1 [&>button]:py-1 [&>button>span]:whitespace-normal @max-[16rem]/pip-panel:[&>button]:flex-col @max-[16rem]/pip-panel:[&>button]:gap-0.5"
          firstStop={!up}
        />
        <div
          data-testid="pip-panel-pick"
          className={
            beside
              ? 'flex items-center gap-2 @max-[16rem]/pip-panel:flex-col @max-[16rem]/pip-panel:items-stretch'
              : 'space-y-2'
          }
        >
          {/* Which one (always one line, so nothing under it moves as the choice changes). */}
          <div className="flex min-h-8 min-w-0 flex-1 items-center gap-2 text-xs text-muted">
            {kind === 'input' &&
              (inputs === null ? null : inputs.length === 0 ? (
                <>
                  <span className="min-w-0 flex-1" data-testid="pip-panel-no-camera">
                    No camera yet.
                  </span>
                  <Button size="sm" icon={Plus} data-testid="pip-panel-add-camera" onClick={openAddInput}>
                    Add a camera…
                  </Button>
                </>
              ) : (
                <select
                  aria-label="Camera"
                  data-testid="pip-panel-input"
                  value={input?.id ?? ''}
                  onChange={(e) => {
                    setInputId(e.target.value);
                    letGoAfterPointer(e.target, isKeyboardFocused);
                  }}
                  className="h-8 w-full min-w-0 truncate rounded-md border border-field bg-panel-2 px-2 text-sm text-fg hover:border-muted"
                >
                  {inputs.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              ))}
            {kind === 'media' && media.length > 0 && (
              <select
                aria-label="Picture or video"
                data-testid="pip-panel-media"
                value={picture?.id ?? ''}
                onChange={(e) => {
                  setMediaId(e.target.value);
                  letGoAfterPointer(e.target, isKeyboardFocused);
                }}
                className="h-8 w-full min-w-0 truncate rounded-md border border-field bg-panel-2 px-2 text-sm text-fg hover:border-muted"
              >
                {media.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
            {kind !== null && kind !== 'input' && !(kind === 'media' && media.length > 0) && (
              <span>{PANEL_KINDS.find((k) => k.id === kind)?.line}</span>
            )}
          </div>
          {action.button !== null && (
            <Button
              variant="primary"
              icon={PictureInPicture2}
              // Beside a list, its words whole and the list takes what is left (a long camera name is cut in the list,
              // whole in its menu).
              className={beside ? 'shrink-0 whitespace-nowrap @max-[16rem]/pip-panel:w-full' : 'w-full'}
              data-testid="pip-panel-show"
              aria-describedby={lineId}
              disabled={!action.enabled}
              // Busy (sending): pressed once only, and kept focused, so a refusal leaves the keyboard where it was.
              aria-disabled={busy || undefined}
              onClick={() => void show()}
            >
              {action.button}
            </Button>
          )}
        </div>
        {/* The line: what Show does or why it cannot be pressed. The first time, while it can be pressed and nothing is up,
            it says what to do instead, with Got it (alpha.27 A: the hint folded into the line); none while a box is up
            holding what is chosen (On the screens now says it). Its live region stays in place, empty then, so a line
            that comes back (another tile chosen, or after Take off) is read out: one arriving already filled often is not
            (review12). */}
        <div className={action.line === null ? 'sr-only' : 'flex items-start gap-2'}>
          <div role="status" className="min-w-0 flex-1">
            {action.line !== null && (
              <p id={lineId} data-testid="pip-panel-line" className="text-xs text-muted">
                {hinted ? (
                  <span data-testid="pip-panel-hint" className="text-fg">
                    Choose what to show small, then press <b>Show on the screens</b>. A corner or a size below
                    moves it.
                  </span>
                ) : (
                  action.line
                )}
              </p>
            )}
          </div>
          {hinted && (
            <button
              type="button"
              data-testid="pip-panel-hint-ok"
              className="h-6 shrink-0 rounded-md border border-accent bg-panel-2 px-2 text-xs font-bold text-accent hover:bg-panel-3 forced-colors:border-[ButtonText]"
              onClick={() => {
                setHintDone(true);
              }}
            >
              Got it
            </button>
          )}
        </div>
        {problem && (
          <Notice tone="danger" compact onDismiss={() => setProblem(null)}>
            {problem}
          </Notice>
        )}
      </div>

      {/* Groups named by their headings, not sections: a named section is a landmark of its own inside one tool, and LIVE
          reads each section in it as a tool (help-targets.spec.ts, CI's Black run 48226821880). */}
      <div role="group" aria-labelledby={whereId} className="space-y-1.5">
        <h3 id={whereId} className="text-xs font-medium text-muted">
          {up ? 'Where: moves it on the screens at once' : 'Where: press a corner'}
        </h3>
        <Choices
          label="Where"
          choices={PIP_CORNERS.map((corner) => ({
            id: corner,
            label: PIP_CORNER_NAMES[corner],
            picture: <PlacePicture corner={corner} size={place.size} />,
          }))}
          value={place.corner}
          onChoose={(corner) => {
            change({ corner });
          }}
          testId="pip-panel-corner"
          // The picture above the name, as Size's, so the name has the button's width (about 80 px with LIVE at its least,
          // 300 px): whole on one line or two, never cut short. Beside the picture, "Bottom" alone was wider than its room
          // there (operator-fit.spec.ts, CI's Black run 48226821880).
          className="grid-cols-2 [&>button]:h-auto [&>button]:min-h-11 [&>button]:flex-col [&>button]:justify-center [&>button]:gap-0.5 [&>button]:py-1 [&>button]:text-center [&>button>span]:whitespace-normal"
          disabled={practising}
        />
      </div>

      <div role="group" aria-labelledby={sizeId} className="space-y-1.5">
        <h3 id={sizeId} className="text-xs font-medium text-muted">
          {up ? 'Size: changes it at once' : 'Size'}
        </h3>
        <Choices
          label="Size"
          choices={PIP_SIZES.map((size) => ({
            id: size,
            label: PIP_SIZE_NAMES[size].label,
            description: PIP_SIZE_NAMES[size].hint,
            picture: <PlacePicture corner={place.corner ?? 'bottom-right'} size={size} />,
          }))}
          value={place.size}
          onChoose={(size) => {
            change({ size });
          }}
          testId="pip-panel-size"
          className="grid-cols-3 [&>button]:h-auto [&>button]:min-h-11 [&>button]:flex-col [&>button]:justify-center [&>button]:gap-0.5 [&>button]:py-1"
          disabled={practising}
        />
      </div>

      <PipSectionPreview />

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button
          size="sm"
          icon={SlidersHorizontal}
          data-testid="pip-open"
          aria-describedby={moreId}
          onClick={openPipDialog}
        >
          More choices…
        </Button>
        <span id={moreId} data-testid="pip-open-line" className="text-xs text-muted">
          A border, rounded corners, how it comes on
        </span>
      </div>
    </div>
  );
}
