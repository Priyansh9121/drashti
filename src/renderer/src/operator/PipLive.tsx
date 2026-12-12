import { useState } from 'react';
import type { EngineState } from '../../../shared/engine/state';
import type { LiveGroupLook } from '../../../shared/looks';
import type { Size } from '../../../shared/scaling';
import { usePractice } from '../practice/practice-store';
import { droppedPlace, type PipBand, PIP_NO_BAND, pipRect, pipShownFor } from '../render/pip';
import { Button, IconButton } from '../ui/Button';
import { cx } from '../ui/cx';
import { ArrowLeftRight, PictureInPicture2, Settings, X } from '../ui/icons';
import { dispatch, useNotice } from './actions';
import { useToolHere } from '../simple/simple-features-store';
import { useMode } from './mode-store';
import { openPip } from './pip-open';
import { openPipDialog, placeBox, takeOffPip, useBoxName, usePipBox } from './pip-store';

/*
 * The picture-in-picture box under LIVE (Session 50, Pro Mode): what is in it, in words, with Swap and Take off a
 * click away and its settings (Picture in Picture…); and over the LIVE picture, the box itself to drag anywhere
 * on the screen, let go near a corner to put it there. Dragging is never the only way: the dialog's corners do it
 * from the keyboard. The practice show has no box. Simple Mode (whose LIVE this is too) only names the box and
 * takes it off: setting one up, swapping and moving it are Pro Mode's, and (alpha.22) Simple Mode's too while
 * Picture in Picture is chosen for it in Pro Mode's Edit › Simple Mode Features….
 */

/**
 * In the Picture in Picture section (operator/SetupTools.tsx), first, while a box is up (the owner's review, 8 Dec
 * 2026, item 4: "I can't find how to take it off"): what is in it, and Take off Picture in Picture, where the box
 * was set up. Before, the section only had Picture in Picture… and the preview, and Take off was in LIVE's line and
 * inside the dialog. The section is the show's: the practice show has no tools.
 */
export function PipSectionNow() {
  const box = usePipBox();
  const name = useBoxName(box);
  if (!box) return null;
  return (
    <div
      role="status"
      data-testid="pip-section-now"
      className="flex flex-wrap items-center gap-2 rounded-md border border-live bg-panel-2 px-2.5 py-2 text-xs"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-bold">On the screens now</span>
        <span className="block truncate" title={name}>
          {name}
          {box.swapped ? ' · swapped' : ''}
        </span>
      </span>
      <Button size="sm" instant icon={X} data-testid="pip-section-take-off" onClick={() => void takeOffPip()}>
        Take off Picture in Picture
      </Button>
    </div>
  );
}

/**
 * What is in the box, with Swap and Take off, while one is up. In Pro Mode, Change… (alpha.27, pipux10: an icon-only
 * gear opening the dialog before) opens Picture in Picture's own window (pip-open.ts), where the corner, the size and
 * what is in the box change; Pro Mode has no Picture in Picture panel since the owner's 11 Dec 2026 "only keep on top".
 * Simple Mode's keeps its gear, opening the dialog, as before.
 */
export function PipLiveStrip() {
  const box = usePipBox();
  const name = useBoxName(box);
  const practising = usePractice((s) => s.on);
  const boxLocked = !useToolHere('picture-in-picture');
  const pro = useMode((s) => s.mode !== 'simple');
  if (!box || practising) return null;
  // `data-live-own`: in LIVE's block, under its levels, its coming is the operator's own (a box put up), so where it
  // comes alone what the block gives is judged afresh (LiveColumn.tsx, comingHeight): a box up at 1280 × 740 leaves
  // LIVE standing at once.
  return (
    <div
      role="status"
      data-testid="live-pip"
      data-live-own=""
      data-swapped={box.swapped ? 'true' : 'false'}
      className="flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-panel-2 py-1 pr-1 pl-2 text-xs"
    >
      <PictureInPicture2 size={14} aria-hidden="true" className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate" title={name}>
        <span className="font-bold">Picture in picture</span> · {name}
        {box.swapped ? ' · swapped' : ''}
      </span>
      {!boxLocked && (
        <Button
          size="sm"
          instant
          icon={ArrowLeftRight}
          data-testid="live-pip-swap"
          onClick={() => void dispatch({ type: 'swapPip' })}
        >
          Swap
        </Button>
      )}
      <Button
        size="sm"
        instant
        icon={X}
        data-testid="live-pip-take-off"
        title="Take off Picture in Picture: only the box comes off"
        onClick={() => void takeOffPip()}
      >
        Take off
      </Button>
      {pro ? (
        <Button
          size="sm"
          data-testid="live-pip-change"
          title="Change Picture in Picture: its corner, its size or what is in it, in its own window"
          onClick={() => {
            openPip();
          }}
        >
          Change…
        </Button>
      ) : (
        !boxLocked && (
          <IconButton
            icon={Settings}
            size="sm"
            label="Picture in Picture settings"
            data-testid="live-pip-settings"
            onClick={openPipDialog}
          />
        )
      )}
    </div>
  );
}

/** Its edge, two screen pixels wide however small LIVE draws the picture. */
function Edge({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cx(
        'pointer-events-none absolute inset-0 h-full w-full overflow-visible text-accent',
        className,
      )}
    >
      <rect
        x="0"
        y="0"
        width="100"
        height="100"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Dragged less than this far (CSS pixels), it was a click: the box stays where it is. */
const CLICK = 4;

/**
 * The box in LIVE, to drag (inside the LIVE picture, on its canvas): its edge shows under the pointer, and while
 * it is dragged, where it will land. Let go, the screens move it there by its motion, and the library remembers
 * it. Only where LIVE draws the box (the first audience group's Look).
 */
export function PipDragHandle({
  state,
  canvas,
  look,
  band = PIP_NO_BAND,
}: {
  state: EngineState;
  canvas: Size;
  look: LiveGroupLook;
  /**
   * The band of standard messages LIVE's picture draws (alpha.28): a box in a corner along it is drawn clear of it
   * (render/pip.ts pipRect), so the handle is there too, and a drag starts from the box as it is seen.
   */
  band?: PipBand;
}) {
  const [drag, setDrag] = useState<{ x: number; y: number; scale: number; dx: number; dy: number } | null>(
    null,
  );
  const boxLocked = !useToolHere('picture-in-picture');
  const box = state.layers.pip;
  // Moving the box is Pro Mode's (and Simple Mode's with Picture in Picture chosen for it, alpha.22).
  if (boxLocked) return null;
  // Only where LIVE draws it: a box of the slides draws nothing with no slide up.
  const slidesAway = state.layers.slide === null || !look.layers.includes('slide');
  if (!box || !pipShownFor(look) || (box.source.kind === 'slides' && slidesAway)) return null;
  // A box in a layout (P10) is placed by its layout (Edit layouts…): a drag would only set the classic box's corner.
  if (box.layout !== undefined) return null;
  const rect = pipRect(box.place, canvas, band);
  const landing = drag
    ? droppedPlace(box.place, canvas, drag.dx / drag.scale, drag.dy / drag.scale, band)
    : null;
  const ghost = landing ? pipRect(landing, canvas, band) : null;
  return (
    <>
      <div
        data-testid="live-pip-handle"
        title="Drag to move the box; let go near a corner to put it there"
        className="group absolute cursor-grab touch-none active:cursor-grabbing"
        style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          // The box's own drag, never the live zoom's (LiveZoom.tsx) under it.
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          const shown = e.currentTarget.getBoundingClientRect();
          setDrag({
            x: e.clientX,
            y: e.clientY,
            scale: shown.width > 0 ? shown.width / rect.width : 1,
            dx: 0,
            dy: 0,
          });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y });
        }}
        onPointerUp={(e) => {
          setDrag(null);
          if (!drag) return;
          // Where it was let go (not the last move drawn).
          const dx = e.clientX - drag.x;
          const dy = e.clientY - drag.y;
          if (Math.hypot(dx, dy) < CLICK) return;
          void placeBox(droppedPlace(box.place, canvas, dx / drag.scale, dy / drag.scale, band)).then(
            (problem) => {
              if (problem) useNotice.setState({ text: problem });
            },
          );
        }}
        onPointerCancel={() => {
          setDrag(null);
        }}
      >
        <Edge className={drag ? 'opacity-40' : 'opacity-0 group-hover:opacity-100'} />
      </div>
      {ghost && (
        <div
          data-testid="live-pip-landing"
          className="pointer-events-none absolute"
          style={{ left: ghost.x, top: ghost.y, width: ghost.width, height: ghost.height }}
        >
          <Edge />
        </div>
      )}
    </>
  );
}
