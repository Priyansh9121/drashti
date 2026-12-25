import { ConsoleBrandTile, ConsoleModeGroup } from '../ui/ConsoleHeaderParts';
import { useRef, type ReactNode } from 'react';
import { useTopBarDay, useTopBarFolds } from './top-bar-fold';
import { HeaderCalendar } from './HeaderCalendar';
import type { ToolRailPlacement } from './tool-dock-navigation';
import './header-arrangement.css';
// The bars in each Layout, and how their own controls answer (alpha.28 UI pass, P1).
import './layout-topbar.css';
import { shortcutText } from '../../../shared/keymap';
import { HeaderDaySwitch } from '../ui/switches/DaySwitch';
import { LookMotion } from '../appearance/LookMotion';
import { HeaderStates } from '../ui/Decoration';
import { Button } from '../ui/Button';
import { toolIdentityStyle } from '../ui/identity-colours';
import { GujaratiName } from '../ui/Mark';
import { ArrowUpRight, LayoutGrid, PictureInPicture2, Radio, Smartphone } from '../ui/icons';
import { AccessOfflineNotice } from '../access/AccessOfflineNotice';
import { openDashboard } from '../nodes/nodes-store';
import { NetworkBadge } from '../network/NetworkBadge';
import { OscBadge } from '../osc/OscControl';
import { openNetwork, useNetwork } from '../network/network-store';
import { showToday } from './today-store';
import { OnAirBadges } from '../stream/OnAirBadges';
import { openStreamPanel, useStream } from '../stream/stream-store';
import { enterSimpleMode } from './mode-store';
import { useDoubleClickSwitch } from './mode-switch';
import { openPip } from './pip-open';
import { usePipOn } from './pip-store';
import { usePractice } from '../practice/practice-store';
import { Tooltip } from '../ui/Tooltip';
import { cx } from '../ui/cx';
import { LiveStatus, ScreensSummary } from './StatusLine';
import { ScreenSwitchButtons } from './ScreenSwitches';
import { TopCards } from './TopCards';
import {
  COMPACT_HEADER_GAP,
  CROWDED_STATES_GAP,
  GROUP_BUTTON,
  iconClass,
  type IconAloneButton,
  wordmarkClass,
  wordsClass,
} from './top-bar';

/** A button's words: for screen readers only below the width where the top bar has room for them (top-bar.ts). */
function Words({
  button,
  crowded,
  children,
}: {
  button: IconAloneButton;
  crowded: boolean;
  children: string;
}) {
  return (
    <span data-header-words="" className={wordsClass(button, crowded)}>
      {children}
    </span>
  );
}

/**
 * Picture in Picture lit while the box is up (alpha.28 P6): since alpha.31 one dark key with a red lamp in it, the same
 * on every bar. A red tint on a gold, silver or red bar left the lamp at 1.5:1 (a28-a11y.spec measures it).
 */
const PIP_LIT = 'bg-[#1b1519]! text-white! hover:bg-[#33262b]! [--color-live-edge:#ff453a]';

/** Picture in Picture ↗ in the top bar, Pro Mode's and (alpha.31) Simple Mode's: it opens the tool's own window. */
export function TopPip({ crowded = false, card = false }: { crowded?: boolean; card?: boolean }) {
  // The box on the screens now (the show's): lit, red with a dot (alpha.28 P6).
  // Lit for the show's box alone: the practice show never has one (it leaves the hall's alone), as the bottom
  // strip's Take off was unlit there until alpha.28.
  const practising = usePractice((s) => s.on);
  const pipOn = usePipOn() && !practising;
  return (
    <span className="inline-flex rounded-md" data-top-pip="">
      <Tooltip
        content={
          pipOn
            ? 'Picture in Picture is on the screens: opens its window, to change it or go off'
            : 'Picture in Picture: opens its own window, to show something small in a corner of the screens'
        }
        side="bottom"
        pointer={!card}
      >
        <Button
          variant="ghost"
          icon={pipOn ? undefined : PictureInPicture2}
          onClick={() => {
            openPip();
          }}
          data-testid="open-pip"
          data-follow-row31=""
          data-card={card ? 'pip' : undefined}
          data-tool-icon-owner="picture-in-picture"
          style={toolIdentityStyle('picture-in-picture')}
          data-live={pipOn ? 'true' : undefined}
          className={cx(iconClass('pip', crowded), pipOn && PIP_LIT)}
        >
          {pipOn && (
            <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center">
              <span className="h-2 w-2 rounded-full bg-live-edge forced-colors:bg-[Highlight]" />
            </span>
          )}
          <Words button="pip" crowded={crowded}>
            Picture in Picture
          </Words>
          <ArrowUpRight
            size={14}
            aria-hidden="true"
            data-opens-window=""
            className={cx('shrink-0', wordsClass('pip', crowded))}
          />
        </Button>
      </Tooltip>
    </span>
  );
}

/** A hairline between the top bar group's parts (alpha.24, uitop): decoration only. */
function Divider() {
  return <span aria-hidden="true" className="h-5 w-px shrink-0 bg-header-field/40" />;
}

/**
 * Across the top: the name, what is on the screens, and the settings the operator opens; in the appearance's
 * header colour (Session 42). Since alpha.24 (uitop, the owner's "too congested") the
 * settings are one quiet group: a hairline round them and between their parts, every button without a box of its own
 * (Audience and Stage a dot and their word), each showing its icon alone only where the bar has no room for its words
 * (top-bar.ts). Same buttons, same order, same names.
 */
export function Header({
  platform,
  onOpenScreens,
  extra,
  arranged = false,
  screensOpen = false,
  day,
  tools,
  toolPlacement = 'topbar',
}: {
  arranged?: boolean;
  /** Screens and sound stands open: its key is lit, as Stream's and Phones' are over theirs. */
  screensOpen?: boolean;
  day?: ReactNode;
  tools?: ReactNode;
  toolPlacement?: ToolRailPlacement;
  platform: string;
  onOpenScreens: () => void;
  /** More on the right (the Simple Mode switch). */
  extra?: ReactNode;
}) {
  // No ? in the top bar since alpha.27 (ui-top11, the lead's call A): Stream's and Phones' are in their panels'
  // headers (help/WhatIsThis.tsx, DialogAsk), as the room each held beside its button with Help off was a hole the size
  // of a button in the group (50 and 37 px between what was drawn, 15 elsewhere).
  // Phones on (Session 51, S2-3): the network's badge too, so the others give up their words at wider windows than
  // with Phones off (top-bar.ts).
  // A side rail has no header chips to fold, but its states still need the same measured give-way order.
  const header = useRef<HTMLElement>(null);
  const keys = useRef<HTMLDivElement>(null);
  const pillFrom = toolPlacement === 'topbar' ? 1920 : 1440;
  useTopBarFolds(arranged && toolPlacement !== 'topbar', header, 0, 0, pillFrom);
  const dayRound = useTopBarDay((s) => s.round);
  const crowded = useNetwork((s) => s.status?.on ?? false);
  const phonesOpen = useNetwork((s) => s.open);
  const streamOpen = useStream((s) => s.panelOpen);
  // To Simple Mode: a double-click (or Enter twice), nothing else (the owner, 11 Nov 2026); one click says so.
  const toSimple = useDoubleClickSwitch('Simple Mode', () => void enterSimpleMode());
  const headerStates = (
    <HeaderStates>
      <OnAirBadges />
      {/* Crowded and below 1280 px, how many devices alone (top-bar.ts). */}
      <NetworkBadge compact={crowded} />
      <OscBadge />
      {/* Its end is cut, if it must be, rather than drawn over the buttons beside it. */}
      <div className="min-w-0 flex-1 overflow-hidden">
        <LiveStatus />
      </div>
      {/* The access list not answering (alpha.28.1: in the status bar until then), last of the states: what is live
              gives it its room, so nothing else moves as it comes and goes (access-stop.spec.ts). */}
      <AccessOfflineNotice />
    </HeaderStates>
  );
  const auxiliaryControls = (
    <>
      <Tooltip content="Stream: to YouTube, and recording" side="bottom" pointer={!arranged}>
        <Button
          variant="ghost"
          icon={Radio}
          onClick={openStreamPanel}
          data-testid="open-stream"
          data-follow-row31=""
          data-card="stream"
          data-chosen={streamOpen ? '' : undefined}
          className={iconClass('stream', crowded)}
        >
          <Words button="stream" crowded={crowded}>
            Stream
          </Words>
        </Button>
      </Tooltip>
      <Tooltip
        content="Phones and tablets on this Wi-Fi: a remote, a stage screen"
        side="bottom"
        pointer={!arranged}
      >
        <Button
          variant="ghost"
          icon={Smartphone}
          onClick={openNetwork}
          data-testid="open-network"
          data-follow-row31=""
          data-card="phones"
          data-chosen={phonesOpen ? '' : undefined}
          className={iconClass('phones', crowded)}
        >
          <Words button="phones" crowded={crowded}>
            Phones
          </Words>
        </Button>
      </Tooltip>
    </>
  );
  const pip = <TopPip crowded={crowded} card={arranged} />;
  const pipInTools = arranged && toolPlacement === 'topbar';
  return (
    <header
      ref={header}
      className={cx(
        'flex h-12 shrink-0 items-center gap-4 border-b border-line bg-header px-4 text-on-header',
        crowded && COMPACT_HEADER_GAP,
        crowded && CROWDED_STATES_GAP,
      )}
      data-header-arranged={arranged ? '' : undefined}
      // Where the arrangement's tools sit, and Phones on. With the tools here the group's words show only where the
      // bar measures room for them (top-bar-fold.ts sets data-header-words-fit; header-arrangement.css).
      data-header-tools={arranged ? toolPlacement : undefined}
      data-header-crowded={arranged && crowded ? '' : undefined}
      data-header=""
      data-testid="app-header"
    >
      <LookMotion />
      {/* The name, then its Gujarati 10 px on (Signature 3), where the bar has room (top-bar.ts). No diya before it since
            11 Dec 2026 (the owner: "Both of those", the top bar's and the empty places'). The name in the Layout's
            title face (alpha.28 UI pass, P1; top-bar.ts holds room for the widest of the three). */}
      <div className={arranged ? 'arrangement-header-brand' : 'flex shrink-0 items-center gap-2.5'}>
        {/* The name is the way back to Today (alpha.28 UI pass, P8; build-plan C4): the welcome over the middle. */}
        <ConsoleBrandTile />
        <h1 className="shrink-0 font-display text-base font-bold tracking-wide">
          <button
            type="button"
            data-testid="drashti-home"
            title="Today: back to the welcome"
            className="today-home"
            onClick={showToday}
          >
            <span data-press31="" className="inline-block">
              Drashti
            </span>
          </button>
        </h1>
        <GujaratiName className={wordmarkClass(crowded)} />
      </div>
      {arranged && <HeaderCalendar day={day} />}
      {headerStates}
      {arranged && (
        <div className="arrangement-header-tools">
          {tools}
          {pipInTools && pip}
        </div>
      )}

      <div
        className="flex shrink-0 items-center gap-0.5 rounded-lg border border-header-field/40 p-0.5"
        data-top-group=""
        data-crowded={crowded ? 'true' : undefined}
      >
        {/* The keys that open something and say how it stands lie in one tray of the bar's own glass (alpha.31), a light
              going with the mouse from one to the next (ui/follow-light.ts) and one card under them (TopCards.tsx),
              which names what stands as its icon alone (top-bar.ts). */}
        <div ref={keys} data-top-keys="" data-follow31="" data-follow31-live="">
          {auxiliaryControls}
          <Divider />
          {/* Picture in Picture (alpha.27, the owner's review of 8 Dec, item 9: "add Picture in Picture to the TOP
              header near Screens/Stream/Phones"), where Ready? was until then. Since alpha.28 (P6, P8; the owner: "only
              on top, i click and a new window opens") it opens Picture in Picture's own window, marked ↗ as a window
              of its own, as Tools › Picture in Picture… does: the source is chosen there, never here. While the box is
              up it is lit: a red tint and a red dot in its icon's place (the same room, so nothing moves), its name the
              same and its tooltip saying so. Its tooltip names it, as it may show its icon alone (top-bar.ts), and then
              its ↗ goes with its words. */}
          {!pipInTools && pip}
          <Divider />
          {/* Screens and the switches always keep their words (top-bar.ts); since alpha.24 a ghost too, no box. Since
              alpha.28.1 (the status bar went) how many screens show is in its icon's place, a pill of its own that opens
              the screens dashboard, in the warning colours while a screen is in trouble. */}
          <ScreensSummary onOpen={openDashboard} card={arranged} />
          <Tooltip
            content="Screens and sound"
            kbd={shortcutText('openScreens', platform)}
            side="bottom"
            pointer={!arranged}
          >
            <Button
              variant="ghost"
              onClick={onOpenScreens}
              data-follow-row31=""
              data-card="screens"
              data-chosen={screensOpen ? '' : undefined}
              className={`${GROUP_BUTTON} px-1.25! min-[1200px]:pr-2! min-[1200px]:pl-1!`}
            >
              Screens
            </Button>
          </Tooltip>
          {/* Audience and Stage (Session 50): this computer's screens of each kind, off and on. */}
          <ScreenSwitchButtons platform={platform} iconWords={arranged} />
        </div>
        {arranged && <TopCards keys={keys} platform={platform} />}
        <Divider />
        {/* The time of day (alpha.31): four colours in one pill of glass; a round key where the bar has no room for it. */}
        {arranged && <HeaderDaySwitch wideFrom={pillFrom} round={dayRound} />}
        {/* Its tooltip names it, as it may show its icon alone (top-bar.ts). */}
        <ConsoleModeGroup mode="pro" toggle={toSimple}>
          <Tooltip
            content="Simple Mode: double-click (or press Enter twice) for this window with only what a sabha with one projector needs, for volunteers."
            side="bottom"
          >
            <Button
              variant="ghost"
              aria-label="Simple Mode"
              data-console-mode-action=""
              icon={LayoutGrid}
              onClick={toSimple.onClick}
              onDoubleClick={toSimple.onDoubleClick}
              data-space-next=""
              data-testid="simple-mode-switch"
              className={iconClass('simple', crowded)}
            >
              <Words button="simple" crowded={crowded}>
                Simple Mode
              </Words>
              <span className="console-mode-label-short" aria-hidden="true">
                Simple
              </span>
            </Button>
          </Tooltip>
        </ConsoleModeGroup>
        {extra}
      </div>
    </header>
  );
}
