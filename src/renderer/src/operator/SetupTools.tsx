import { useState } from 'react';
import type { Icon } from '../ui/icons';
import {
  ChevronRight,
  KeyboardMusic,
  PictureInPicture2,
  QrCode,
  SlidersHorizontal,
  Video,
} from '../ui/icons';
import { EmptyState } from '../ui/States';
import { LIVE_SECTION, Panel } from '../ui/Panel';
import { openQrSlide } from '../library/QrSlideDialog';
import { openAddInput } from '../video-inputs/video-inputs-store';
import { openPipDialog, usePipOn } from './pip-store';
import { PipSectionNow } from './PipLive';
import { openReady } from './ready-store';
import { PipSectionPreview } from './PipPreview';
import { openPip } from './pip-open';
import { PipPanel } from './PipPanel';
import { Badge } from '../ui/Badge';
import { openStudio } from '../lower-thirds/lower-thirds-store';
import { openMidiDialog } from '../midi/MidiTool';
import { openOsc } from '../osc/osc-store';
import { useOperateOnly } from '../simple/simple-features-store';
import { useVideoInputs } from '../video-inputs/video-inputs-store';
import { Notice } from '../ui/Notice';
import { InputOnAudience } from './InputOnAudience';
import { InputPicker } from './StageControls';
import {
  SETUP_TOOLS,
  type SetupTool,
  type SetupToolWords,
  type ToolsMenuItem,
} from '../../../shared/setup-tools';

/*
 * The tools' own sections under LIVE (alpha.22; the owner, 24 Nov 2026: "remove more tools, bring out all the features
 * with collapsable, like this. and by default it should be collapsed"): after Timers and Lower Thirds, Video inputs,
 * Picture in Picture and QR code (in the Tools menu's order; Show a Window, before them until alpha.25, is gone), then the MIDI controller
 * and OSC control, each a folding section of its own with its own "?", folded at each start as every section under
 * LIVE is. Each holds a line saying what the tool does and the button that opens its window. Their buttons were in
 * More tools from alpha.20 (Session 60, x36), and in the library's rows before. The menu bar's Tools menu opens the
 * same windows (openTool, below).
 */

/** Each tool's button: its test id (the same as when it was in the library), its icon, and what it opens. */
const TOOL_PARTS: Record<SetupTool, { testId: string; icon: Icon; open: () => void }> = {
  'add-video-input': { testId: 'add-video-input', icon: Video, open: openAddInput },
  'picture-in-picture': { testId: 'pip-open', icon: PictureInPicture2, open: openPipDialog },
  'qr-code': { testId: 'qr-code-open', icon: QrCode, open: openQrSlide },
};

const WORDS = Object.fromEntries(SETUP_TOOLS.map((t) => [t.id, t])) as Record<SetupTool, SetupToolWords>;

/** What an item of the Tools menu opens: a setup tool's window as its button does, or another tool's. */
export function openTool(item: ToolsMenuItem): void {
  // Ready? (alpha.27, item 10): its window, checking at once, as its top-bar button did until then.
  if (item === 'ready') openReady();
  else if (item === 'lower-thirds-studio') void openStudio(null);
  else if (item === 'midi') openMidiDialog();
  else if (item === 'osc') openOsc();
  // Its own window (alpha.28 P8; its panel beside LIVE in alpha.27), not the dialog.
  else if (item === 'picture-in-picture') openPip();
  else TOOL_PARTS[item].open();
}

/**
 * A tool whose panel only opens its window (Video inputs, QR code, MIDI, OSC; ui29 audit TL7): one launcher card, the
 * whole of it the button, so one press reaches the window. Its icon in a tile, its name (the button's name, as the
 * button's words were), the line saying what the tool does (its description, as before) and a chevron. Its test ids
 * stay. It answers the pointer as a tool's row does (operator/tools-layout.css), and a press as a button's.
 */
function ToolLine({
  testId,
  line,
  label,
  icon: IconShape,
  open,
}: {
  testId: string;
  line: string;
  label: string;
  icon: Icon;
  open: () => void;
}) {
  const lineId = `${testId}-line`;
  return (
    <button
      type="button"
      data-testid={testId}
      data-tool-launcher=""
      // A secondary button's answers to the pointer and a press (P0's, by data-variant; ui/motion.css).
      data-variant="secondary"
      aria-label={label}
      aria-describedby={lineId}
      onClick={open}
      className="flex w-full min-w-0 items-center gap-3 rounded-md border border-field bg-panel-2 px-3 py-2 text-left transition-[background-color,border-color,color,box-shadow]"
    >
      <span
        aria-hidden="true"
        data-tool-tile=""
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-panel-3 text-heading"
      >
        <IconShape size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg">{label}</span>
        <span id={lineId} data-testid={lineId} className="block text-xs text-muted">
          {line}
        </span>
      </span>
      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
    </button>
  );
}

/** A setup tool's line and button, its words from shared/setup-tools.ts. */
function SetupToolLine({ id }: { id: SetupTool }) {
  const { line, label } = WORDS[id];
  return <ToolLine {...TOOL_PARTS[id]} line={line} label={label} />;
}

/*
 * Each tool's section, one component each, so another place (Simple Mode's chosen features) can show the same one.
 * Each is a collapsible Panel with LIVE_SECTION's folding: folded at each start, kept while Drashti runs.
 */

/**
 * In Simple Mode (alpha.22, Video inputs chosen for it in Edit › Simple Mode Features…): which input it is, and LIVE's
 * one press that puts it up on the audience and takes it off again. Adding one, and the rest, stay Pro Mode's.
 */
function VideoInputsOperate() {
  const inputs = useVideoInputs((s) => s.inputs);
  const [problem, setProblem] = useState<string | null>(null);
  // The tools' one empty state (ui29 audit TL6), not a bare line.
  if (inputs !== null && inputs.length === 0)
    return (
      <EmptyState
        icon={Video}
        title="No video input on this computer yet"
        compact
        data-testid="video-inputs-none"
      >
        One is added in Pro Mode.
      </EmptyState>
    );
  return (
    <>
      {inputs !== null && inputs.length > 1 && <InputPicker onProblem={setProblem} />}
      <InputOnAudience className="" />
      {problem && (
        <Notice tone="danger" compact>
          {problem}
        </Notice>
      )}
    </>
  );
}

/** Video inputs: Add a Video Input… names a camera or capture input for Media; in Simple Mode, its one press. */
export function VideoInputsSection() {
  const operateOnly = useOperateOnly();
  return (
    <Panel
      {...LIVE_SECTION}
      help="videoinputs"
      title="Video inputs"
      icon={Video}
      remember="video-inputs"
      bodyClassName="space-y-2 px-3 pb-3"
      data-testid="section-video-inputs"
    >
      {operateOnly ? <VideoInputsOperate /> : <SetupToolLine id="add-video-input" />}
    </Panel>
  );
}

/**
 * Picture in Picture: something small in a corner of the screens; under its button, a preview of where the next box
 * goes and how it looks, over what the screens show now, or of the box up now (QA24-PIPPREVIEW-1). While a box is up
 * (the owner's review, 8 Dec 2026, item 4), its heading says On, folded or not, and its first line names the box
 * with Take off Picture in Picture (PipLive.tsx PipSectionNow).
 */
export function PictureInPictureSection() {
  const on = usePipOn();
  return (
    <Panel
      {...LIVE_SECTION}
      help="pip"
      title="Picture in Picture"
      icon={PictureInPicture2}
      remember="picture-in-picture"
      badge={
        on ? (
          <Badge tone="live" data-testid="pip-on-badge">
            On
          </Badge>
        ) : undefined
      }
      bodyClassName="space-y-2 px-3 pb-3"
      data-testid="section-picture-in-picture"
    >
      <PipSectionNow />
      <SetupToolLine id="picture-in-picture" />
      <PipSectionPreview />
    </Panel>
  );
}

/**
 * Picture in Picture in Pro Mode (alpha.27, pipux10; the owner, 9 Dec: "it was hard for users to figure out how to use
 * it, even with the guide"): its panel, the whole job beside LIVE (PipPanel.tsx), the dialog as its More choices….
 * Simple Mode's chosen Picture in Picture keeps its section as it was (PictureInPictureSection, above).
 */
export function PipPanelSection() {
  const on = usePipOn();
  return (
    <Panel
      {...LIVE_SECTION}
      help="pip"
      title="Picture in Picture"
      icon={PictureInPicture2}
      remember="picture-in-picture"
      badge={
        on ? (
          <Badge tone="live" data-testid="pip-on-badge">
            On
          </Badge>
        ) : undefined
      }
      bodyClassName="px-3 pb-3"
      data-testid="section-picture-in-picture"
    >
      <PipPanel />
    </Panel>
  );
}

/** QR code: a slide with a large code, or the code saved as a picture. */
export function QrCodeSection() {
  return (
    <Panel
      {...LIVE_SECTION}
      help="qrcode"
      title="QR code"
      icon={QrCode}
      remember="qr-code"
      bodyClassName="space-y-2 px-3 pb-3"
      data-testid="section-qr-code"
    >
      <SetupToolLine id="qr-code" />
    </Panel>
  );
}

/** The MIDI controller: pads, keys or a foot switch mapped to the show's actions. */
export function MidiSection() {
  return (
    <Panel
      {...LIVE_SECTION}
      help="midi"
      title="MIDI controller"
      icon={KeyboardMusic}
      remember="midi"
      bodyClassName="space-y-2 px-3 pb-3"
      data-testid="section-midi"
    >
      <ToolLine
        testId="open-midi"
        line="A MIDI controller’s pads, keys or foot switch can work Next, Back, Clear all, Black-out and the Wallpaper."
        label="MIDI controller…"
        icon={KeyboardMusic}
        open={openMidiDialog}
      />
    </Panel>
  );
}

/** OSC control: a sound or lighting console on the network running the show. */
export function OscSection() {
  return (
    <Panel
      {...LIVE_SECTION}
      help="osc"
      title="OSC control"
      icon={SlidersHorizontal}
      remember="osc"
      bodyClassName="space-y-2 px-3 pb-3"
      data-testid="section-osc"
    >
      <ToolLine
        testId="open-osc"
        line="A sound or lighting console, or Companion, on this network can run the show. It is off until an admin turns it on."
        label="OSC control…"
        icon={SlidersHorizontal}
        open={openOsc}
      />
    </Panel>
  );
}
