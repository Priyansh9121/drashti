import type { ReactNode } from 'react';
import { formatDuration } from '../../../../shared/words/format';
import { shortcutText } from '../../../../shared/controls/keymap';
import { DEVICE_KIND_LABEL } from '../../../../shared/phones/network';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import {
  type ScreenSwitch,
  SWITCH_NAMES,
  SWITCHED_OFF_PICTURE,
  openUnder,
} from '../../../../shared/screens/screen-switches';
import { screensSummary } from '../../../../shared/screens/screens-summary';
import { useNetwork } from '../../network/network-store';
import { useNow } from '../../render/timer/useNow';
import { SCREEN_STATES } from '../../screens/screen-states';
import { useScreens } from '../../screens/screens-store';
import { useStream } from '../../stream/stream-store';
import { Kbd } from '../../ui/drawing/Kbd';
import { cx } from '../../ui/drawing/cx';
import { HallStill, PipPreview } from '../pip/PipPreview';
import { useBoxName, usePipBox } from '../pip/pip-store';
import { useScreenSwitches } from './screen-switches-store';
import { SWITCH_KEY } from './ScreenSwitches';
import { StagePreview } from '../tools/StageControls';

/*
 * What the glass card under the top bar says of the key pointed at (alpha.31, the owner: "the right side features and the
 * top features … the hover looks super premium"): how it stands now, and what a press of the key does. All of it is what
 * this window knows already: nothing is asked for, no picture is taken, and the pictures are stills.
 */

/** The keys that have one, as their data-card names them. */
export type TopCardId = 'stream' | 'phones' | 'pip' | 'count' | 'screens' | ScreenSwitch;

/** Rows of a list, and screens, at most. */
const MOST = 4;
const more = (n: number) =>
  n > MOST && <p className="text-xs text-muted">{`and ${String(n - MOST)} more`}</p>;

/** Its name and how it stands, in one row; under it what there is to see, if anything, and what a press of the key does. */
function Card({
  name,
  state,
  on = false,
  does,
  kbd,
  children,
}: {
  name: string;
  /** How it stands, in a word or two, and whether that is on. */
  state: string;
  on?: boolean;
  /** One short line; left out where the key says it. */
  does?: string;
  kbd?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-2 px-3 py-2.5">
      <p className="flex items-center justify-between gap-6">
        <span className="text-sm font-bold whitespace-nowrap">{name}</span>
        <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap tabular-nums">
          <span
            aria-hidden="true"
            className={cx('h-1.5 w-1.5 rounded-full', on ? 'bg-success' : 'bg-field')}
          />
          {state}
        </span>
      </p>
      {children}
      {does && (
        <p className="flex items-center justify-between gap-3 text-xs text-muted">
          {does}
          {kbd && <Kbd className="shrink-0">{kbd}</Kbd>}
        </p>
      )}
    </div>
  );
}
/** A line of the card: what, and how it is. */
function Line({ what, children }: { what: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-xs">
      <span className="min-w-0 truncate text-muted">{what}</span>
      <span className="shrink-0 font-medium tabular-nums">{children}</span>
    </li>
  );
}
function For({ since }: { since: number }) {
  const now = useNow(250, (at) => formatDuration(at - since));
  return formatDuration(now - since);
}
const mbps = (kbps: number) => `${(kbps / 1000).toFixed(1)} Mbps`;
const HEALTH = { good: 'good', struggling: 'struggling', reconnecting: 'reconnecting', off: '' } as const;
const LAST = { stream: 'Last on air for', video: 'Last recording', sound: 'Last sound recording' } as const;

function StreamCard() {
  const status = useStream((s) => s.status);
  const live = status?.live;
  // A recording that has stopped keeps when it began: only one that runs is timed.
  const since = status?.recording.state === 'recording' ? status.recording.since : null;
  const last = status?.lastCompletion;
  const on = live !== undefined && live.state !== 'off';
  return (
    <Card name="Stream" state={on ? 'On air' : 'Off air'} on={on}>
      {(on || since !== null || last) && (
        <ul className="space-y-1">
          {on && live.since !== null && (
            <Line what="On air for">
              <For since={live.since} />
            </Line>
          )}
          {on && (
            <Line what="Connection">
              {[HEALTH[live.health], live.bitrateKbps !== null && mbps(live.bitrateKbps)]
                .filter(Boolean)
                .join(', ')}
            </Line>
          )}
          {on &&
            live.destinations.length > 1 &&
            live.destinations.slice(0, MOST).map((place) => (
              <Line key={place.id} what={place.name}>
                {place.state === 'live' ? 'on air' : place.state}
              </Line>
            ))}
          {since !== null && (
            <Line what="Recording for">
              <For since={since} />
            </Line>
          )}
          {!on && since === null && last && (
            <Line what={LAST[last.kind]}>{formatDuration(last.elapsedMs)}</Line>
          )}
        </ul>
      )}
      {on && status?.noSound && <p className="text-xs text-warning-fg">No sound is reaching it</p>}
    </Card>
  );
}

function PhonesCard() {
  const status = useNetwork((s) => s.status);
  const devices = status?.devices.filter((device) => device.connected) ?? [];
  const on = status?.on ?? false;
  const many = devices.length === 0 ? 'None connected' : `${String(devices.length)} connected`;
  return (
    <Card name="Phones" state={on ? many : 'Off'} on={on && devices.length > 0}>
      {on && devices.length > 0 && (
        // A phone is often called by its owner's name.
        <ul className="space-y-1" {...{ [REPORT_PRIVATE_ATTR]: '' }}>
          {devices.slice(0, MOST).map((device) => (
            <Line key={device.id} what={device.name}>
              {DEVICE_KIND_LABEL[device.kind]}
            </Line>
          ))}
        </ul>
      )}
      {more(devices.length)}
    </Card>
  );
}

function PipCard() {
  const box = usePipBox();
  const name = useBoxName(box);
  return (
    <Card name="Picture in Picture" state={box ? 'On the screens' : 'Off'} on={box !== null}>
      {box && (
        <div className="w-70 space-y-1.5">
          <PipPreview
            place={box.place}
            source={box.source.kind === 'slides' ? box.source : { ...box.source, name }}
            words={false}
          />
          <p className="truncate text-xs text-muted">{name}</p>
        </div>
      )}
    </Card>
  );
}

function ScreensCard({ does, kbd }: { does: string; kbd?: string | undefined }) {
  const snapshot = useScreens((s) => s.snapshot);
  const screens =
    snapshot?.groups.flatMap((group) => group.screens.map((screen) => ({ ...screen, role: group.role }))) ??
    [];
  const status = snapshot?.status ?? [];
  const summary = screensSummary(status);
  return (
    <Card
      name="Screens"
      state={summary.text}
      on={status.some((one) => one.state === 'showing')}
      does={does}
      kbd={kbd}
    >
      {screens.length > 0 && (
        <ul className={cx('grid w-70 gap-2', screens.length > 1 && 'grid-cols-2')}>
          {screens.slice(0, MOST).map((screen) => {
            const state = status.find((one) => one.screenId === screen.id)?.state ?? 'unassigned';
            return (
              <li key={screen.id} className="min-w-0 space-y-1 text-xs">
                <Stands which={screen.role === 'stage' ? 'stage' : 'audience'} shows={state === 'showing'} />
                <p className="truncate font-medium">{screen.name}</p>
                <p className="truncate text-muted">{SCREEN_STATES[state].text}</p>
              </li>
            );
          })}
        </ul>
      )}
      {more(screens.length)}
    </Card>
  );
}
/** What stands on the hall's or the stage's screens, or that nothing of Drashti's does. */
function Stands({ which, shows, off }: { which: ScreenSwitch; shows: boolean; off?: string }) {
  if (shows) return which === 'stage' ? <StagePreview className="w-full" /> : <HallStill />;
  return (
    <div className="flex aspect-video w-full items-center justify-center rounded-md border border-line bg-black px-2 text-center text-xs text-white/80">
      {off}
    </div>
  );
}

const PRESS: Record<ScreenSwitch, string> = {
  audience: 'Press to turn the hall’s screens off',
  stage: 'Press to turn the stage screens off',
};

function SwitchCard({ which, platform }: { which: ScreenSwitch; platform: string }) {
  const on = useScreenSwitches((s) => s.switches[which]);
  const open = useScreens((s) => (s.snapshot ? openUnder(s.snapshot, which) : 0));
  return (
    <Card
      name={SWITCH_NAMES[which]}
      state={on ? 'On' : 'Off'}
      on={on}
      does={on ? PRESS[which] : 'Press to turn them on, where they were'}
      kbd={shortcutText(SWITCH_KEY[which], platform)}
    >
      <div className="w-70">
        <Stands
          // Stage off, its screens stand there still, with the audience's picture.
          which={on ? which : 'audience'}
          shows={open > 0}
          off={on ? 'No screen is set to it here' : SWITCHED_OFF_PICTURE}
        />
      </div>
    </Card>
  );
}

/** The card of one key. */
export function TopCard({ id, platform }: { id: TopCardId; platform: string }) {
  switch (id) {
    case 'stream':
      return <StreamCard />;
    case 'phones':
      return <PhonesCard />;
    case 'pip':
      return <PipCard />;
    case 'count':
      return <ScreensCard does="Press to see what each screen shows" />;
    case 'screens':
      return (
        <ScreensCard does="Press to open Screens and sound" kbd={shortcutText('openScreens', platform)} />
      );
    case 'audience':
    case 'stage':
      return <SwitchCard which={id} platform={platform} />;
  }
}
