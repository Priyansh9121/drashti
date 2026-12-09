import { useWhatIsThis } from '../help/WhatIsThis';
import type { ReactNode } from 'react';
import { shortcutText } from '../../../shared/keymap';
import { LookMotion } from '../appearance/LookMotion';
import { LiveSurfaces } from '../appearance/LiveSurfaces';
import { Band, HeaderStates } from '../ui/Decoration';
import { Button } from '../ui/Button';
import { WordMark } from '../ui/Mark';
import { LayoutGrid, Monitor, PictureInPicture2, Radio, Smartphone } from '../ui/icons';
import { NetworkBadge } from '../network/NetworkBadge';
import { OscBadge } from '../osc/OscControl';
import { openNetwork, useNetwork } from '../network/network-store';
import { OnAirBadges } from '../stream/OnAirBadges';
import { openStreamPanel } from '../stream/stream-store';
import { enterSimpleMode } from './mode-store';
import { useDoubleClickSwitch } from './mode-switch';
import { openPip } from './pip-open';
import { Tooltip } from '../ui/Tooltip';
import { cx } from '../ui/cx';
import { LiveStatus } from './StatusLine';
import { ScreenSwitchButtons } from './ScreenSwitches';
import {
  COMPACT_HEADER_GAP,
  groupEndClass,
  HELP_ROOM,
  HIDDEN_IF_NARROWER,
  iconClass,
  type IconAloneButton,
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
  return <span className={wordsClass(button, crowded)}>{children}</span>;
}

/** A hairline between the top bar group's parts (alpha.24, uitop): decoration only. */
function Divider() {
  return <span aria-hidden="true" className="h-5 w-px shrink-0 bg-header-field/40" />;
}

/**
 * A ? beside a button, or its room while Help is off (top-bar.ts, HELP_ROOM): gone below 1280 px while the top bar is
 * crowded, as each panel has its own (top-bar.ts), with Help on or off alike.
 */
function Help({ crowded, children }: { crowded: boolean; children: ReactNode }) {
  return <span className={cx('flex', crowded && HIDDEN_IF_NARROWER)}>{children}</span>;
}

/**
 * Across the top: the name, what is on the screens, and the settings the operator opens; in the appearance's
 * header colour (Session 42), with its band under it. Since alpha.24 (uitop, the owner's "too congested") the
 * settings are one quiet group: a hairline round them and between their parts, every button without a box of its own
 * (Audience and Stage a dot and their word), each showing its icon alone only where the bar has no room for its words
 * (top-bar.ts). Same buttons, same order, same names.
 */
export function Header({
  platform,
  onOpenScreens,
  extra,
}: {
  platform: string;
  onOpenScreens: () => void;
  /** More on the right (the Simple Mode switch). */
  extra?: ReactNode;
}) {
  // What is this? (Sessions 31–36) for Stream and Phones: each ? beside its button, its words under the header, in the
  // window's flow; its room held while Help is off, so Help moves nothing in the bar (topbar).
  const stream = useWhatIsThis('stream', HELP_ROOM);
  const phones = useWhatIsThis('phones', HELP_ROOM);
  // Phones on (Session 51, S2-3): the network's badge too, so the others give up their words at wider windows than
  // with Phones off (top-bar.ts).
  const crowded = useNetwork((s) => s.status?.on ?? false);
  // To Simple Mode: a double-click (or Enter twice), nothing else (the owner, 11 Nov 2026); one click says so.
  const toSimple = useDoubleClickSwitch('Simple Mode', () => void enterSimpleMode());
  return (
    <>
      <header
        className={cx(
          'flex h-12 shrink-0 items-center gap-4 border-b border-line bg-header px-4 text-on-header',
          crowded && COMPACT_HEADER_GAP,
        )}
        data-header=""
        data-testid="app-header"
      >
        <LookMotion where="header" />
        <h1 className="shrink-0 text-base font-bold tracking-wide">
          <WordMark />
        </h1>
        <HeaderStates>
          <OnAirBadges />
          {/* Crowded and below 1280 px, how many devices alone (top-bar.ts). */}
          <NetworkBadge compact={crowded} />
          <OscBadge />
          {/* Its end is cut, if it must be, rather than drawn over the buttons beside it. */}
          <div className="min-w-0 flex-1 overflow-hidden">
            <LiveStatus />
          </div>
        </HeaderStates>
        {/* Its right end's room where Stream shows its words and Simple Mode its icon alone (top-bar.ts), so the first
            icon and the last stand as far in (alpha.27, ui-top11). */}
        <div
          className={cx(
            'flex shrink-0 items-center gap-0.5 rounded-lg border border-header-field/40 p-0.5',
            groupEndClass(crowded),
          )}
          data-top-group=""
          data-crowded={crowded ? 'true' : undefined}
        >
          <span className="flex items-center gap-0.5">
            {/* Its tooltip names it, as it may show its icon alone (top-bar.ts). */}
            <Tooltip content="Stream: to YouTube, and recording" side="bottom">
              <Button
                variant="ghost"
                icon={Radio}
                onClick={openStreamPanel}
                data-testid="open-stream"
                className={iconClass('stream', crowded)}
              >
                <Words button="stream" crowded={crowded}>
                  Stream
                </Words>
              </Button>
            </Tooltip>
            <Help crowded={crowded}>{stream.button}</Help>
          </span>
          <span className="flex items-center gap-0.5">
            <Tooltip content="Phones and tablets on this Wi-Fi: a remote, a stage screen" side="bottom">
              <Button
                variant="ghost"
                icon={Smartphone}
                onClick={openNetwork}
                data-testid="open-network"
                className={iconClass('phones', crowded)}
              >
                <Words button="phones" crowded={crowded}>
                  Phones
                </Words>
              </Button>
            </Tooltip>
            <Help crowded={crowded}>{phones.button}</Help>
          </span>
          <Divider />
          {/* Picture in Picture (alpha.27, the owner's review of 8 Dec, item 9: "add Picture in Picture to the TOP
              header near Screens/Stream/Phones"), where Ready? was until then (item 10: its checks are in the Tools
              menu, Ready? Check Before the Sabha…). It opens Picture in Picture's panel beside LIVE (alpha.27,
              pipux10), as Tools › Picture in Picture… does: the source is chosen there, never here. Its tooltip names it, as
              it may show its icon alone (top-bar.ts). */}
          <Tooltip
            content="Picture in Picture: something small in a corner of the screens while the main picture carries on"
            side="bottom"
          >
            <Button
              variant="ghost"
              icon={PictureInPicture2}
              onClick={() => {
                openPip();
              }}
              data-testid="open-pip"
              className={iconClass('pip', crowded)}
            >
              <Words button="pip" crowded={crowded}>
                Picture in Picture
              </Words>
            </Button>
          </Tooltip>
          <Divider />
          {/* Screens and the switches always keep their words (top-bar.ts); since alpha.24 a ghost too, no box. */}
          <Tooltip content="Screens and sound" kbd={shortcutText('openScreens', platform)} side="bottom">
            <Button variant="ghost" icon={Monitor} onClick={onOpenScreens}>
              Screens
            </Button>
          </Tooltip>
          {/* Audience and Stage (Session 50): this computer's screens of each kind, off and on. */}
          <ScreenSwitchButtons platform={platform} />
          <Divider />
          {/* Its tooltip names it, as it may show its icon alone (top-bar.ts). */}
          <Tooltip
            content="Simple Mode: double-click (or press Enter twice) for this window with only what a sabha with one projector needs, for volunteers."
            side="bottom"
          >
            <Button
              variant="ghost"
              icon={LayoutGrid}
              onClick={toSimple.onClick}
              onDoubleClick={toSimple.onDoubleClick}
              data-space-next=""
              className={iconClass('simple', crowded)}
            >
              <Words button="simple" crowded={crowded}>
                Simple Mode
              </Words>
            </Button>
          </Tooltip>
          {extra}
        </div>
      </header>
      <Band />
      <LookMotion where="band" />
      <LiveSurfaces />
    </>
  );
}
