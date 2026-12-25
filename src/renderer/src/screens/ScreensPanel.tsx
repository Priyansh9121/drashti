import { useEffect, useState } from 'react';
import type {
  DisplayInfo,
  NodeDisplays,
  ScreenConfig,
  ScreenGroupConfig,
  ScreenState,
  ScalingMode,
} from '../../../shared/screens/screens';
import { shortcutText } from '../../../shared/controls/keymap';
import {
  CANVAS_PRESETS,
  GROUP_ROLE_WORDS,
  SCALING_MODES,
  SCALING_WORDS,
  SCREEN_STATE_WORDS,
} from '../../../shared/screens/screens';
import { SWITCH_NAMES, switchFor } from '../../../shared/screens/screen-switches';
import { screenLabels } from '../../../shared/screens/screen-labels';
import { insetCard } from '../ui/lists/cards';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { Field, Select, TextInput } from '../ui/panels/Field';
import { Blend, Crop, Plus, ScanEye, Wand2 } from '../ui/drawing/icons';
import { openSetup } from '../setup/setup-store';
import { Kbd } from '../ui/drawing/Kbd';
import { Notice } from '../ui/dialogs/Notice';
import { SectionTitle } from '../ui/panels/Panel';
import { LineFigure } from '../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../ui/panels/States';
import { Checkbox } from '../ui/buttons/Toggle';
import { nodesAction } from '../nodes/nodes-store';
import { useScreenLight31 } from './screen-light';
import { cancelCover, connectScreens, screensAction, useScreens } from './screens-store';
import { GroupLanguages } from './GroupLanguages';
import { connectStageLayouts } from '../stage/stage-layouts-store';
import { SoundOutput } from './SoundOutput';
import { ScreenCards } from './ScreenCards';
import { DeleteGroup, RemoveScreen } from './RemoveAsk';
import { NodesSection } from './NodesSection';
import { DisplayRow } from './DisplayRow';
import { useControlsDisplay } from './controls-display';
import { AdjustPicture } from './AdjustPicture';
import {
  HEARTBEAT_KEEPS_A_PAGE,
  RESTARTING_WORDS,
  restartingSentence,
  stoppedSentence,
} from '../../../shared/screens/screens-summary';
import { WidePicture } from './WidePicture';
import { MoreAbout } from '../ui/panels/MoreAbout';

// The words are a phone's too (Session 54, the phone as a full Drashti).
const stateText = SCREEN_STATE_WORDS;
const stateTone: Record<ScreenState, string> = {
  showing: 'border-success bg-success-bg text-success-fg',
  'missing-display': 'border-warning bg-warning-bg text-warning-fg',
  unassigned: 'border-line-strong bg-panel-2 text-muted',
  disabled: 'border-line-strong bg-panel-2 text-muted',
  'switched-off': 'border-line-strong bg-panel-2 text-muted',
  'node-offline': 'border-warning bg-warning-bg text-warning-fg',
  stopped: 'border-danger bg-danger-bg text-danger-fg',
};

const bridge = () => window.drashti.screens;

function NumberField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  // Follow changes that come from the main process (adjusting state while rendering, as React recommends).
  if (shown !== value) {
    setShown(value);
    setText(String(value));
  }
  const commit = () => {
    const n = Number(text);
    if (Number.isInteger(n) && n >= 16 && n <= 16384 && n !== value) onCommit(n);
    else setText(String(value));
  };
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted">
      {label}
      <TextInput
        className="w-20 tabular-nums"
        inputMode="numeric"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </label>
  );
}

function ScreenRow({
  screen,
  state,
  displays,
  role,
}: {
  screen: ScreenConfig;
  state: ScreenState;
  displays: DisplayInfo[];
  /** Its group's: which switch, Audience or Stage, it answers to (Session 50). */
  role: ScreenGroupConfig['role'];
}) {
  const update = (patch: Parameters<ReturnType<typeof bridge>['updateScreen']>[1]) =>
    void screensAction((consent) => bridge().updateScreen(screen.id, patch, consent));
  const switchName = SWITCH_NAMES[switchFor(role) ?? 'audience'];
  const preset = CANVAS_PRESETS.find(
    (p) => p.width === screen.canvasWidth && p.height === screen.canvasHeight,
  );
  const shownOn = displays.find((d) => d.key.id === screen.displayKey?.id);
  // Its name in words: two of one name (two TVs of one model) told apart, "… (2)", as the red Stopped notice says it
  // (S1-1).
  const label = useScreens(
    (s) =>
      (s.snapshot && screenLabels(s.snapshot.groups.flatMap((g) => g.screens)).get(screen.id)) ?? screen.name,
  );
  // Showing, but restarted again and again by the heartbeat (a23-heartbeat): how many times in a row.
  const restarts = useScreens(
    (s) => s.snapshot?.status.find((st) => st.screenId === screen.id && st.state === 'showing')?.restarts,
  );
  // Held for the owner (QA23-HEARTBEAT-1, A): Stopped, its page kept as it is, not answering.
  const notAnswering = useScreens(
    (s) => s.snapshot?.status.find((st) => st.screenId === screen.id && st.state === 'stopped')?.notAnswering,
  );
  const node = useScreens((s) =>
    screen.nodeId ? s.snapshot?.nodes.find((n) => n.id === screen.nodeId) : undefined,
  );
  // Adjust the picture… (x27): its display's own pixels for the numbers, as last seen when it is not connected now.
  const [adjusting, setAdjusting] = useState(false);
  const pixels = shownOn
    ? { width: shownOn.pixelWidth, height: shownOn.pixelHeight }
    : screen.displayKey
      ? { width: screen.displayKey.pixelWidth, height: screen.displayKey.pixelHeight }
      : { width: screen.canvasWidth, height: screen.canvasHeight };
  return (
    <li className="space-y-2 rounded-lg border border-line bg-panel px-3 py-2.5" data-testid="screen-row">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium" data-testid="screen-name">
          {label}
        </span>
        <span
          className={cx(
            'rounded-full border px-2 py-0.5 text-xs font-medium',
            restarts === undefined ? stateTone[state] : stateTone.stopped,
          )}
          data-testid="screen-state"
        >
          {restarts === undefined ? stateText[state] : RESTARTING_WORDS}
          {state === 'showing' && shownOn ? ` on ${shownOn.label || `display ${shownOn.id}`}` : ''}
          {node ? ` · ${node.name}` : ''}
        </span>
        {state === 'missing-display' && (
          <span className="text-xs text-warning-fg">It opens by itself when the display is connected.</span>
        )}
        {state === 'switched-off' && (
          <span className="text-xs text-muted" data-testid="screen-switched-off">
            {switchName} is off: its display shows this computer’s desktop until {switchName} is on again.
          </span>
        )}
        {state === 'showing' && restarts !== undefined && (
          <>
            {/* Restarted again and again by the heartbeat (a23-heartbeat): said, with Try again afresh. */}
            <span className="text-xs text-danger-fg" data-testid="screen-restarting">
              {restartingSentence(restarts, HEARTBEAT_KEEPS_A_PAGE)}
            </span>
            <Button
              variant="primary"
              size="sm"
              data-testid="screen-restart-afresh"
              onClick={() => void nodesAction(() => window.drashti.nodes.reload(screen.nodeId, screen.id))}
            >
              Try again
            </Button>
          </>
        )}
        {state === 'stopped' && (
          <>
            <span className="text-xs text-danger-fg" data-testid="screen-stopped">
              {stoppedSentence({
                screenId: screen.id,
                state,
                displayId: null,
                ...(notAnswering ? { notAnswering } : {}),
              })}
            </span>
            {/* The stopped screen's next step, its one primary (Session 26g). */}
            <Button
              variant="primary"
              size="sm"
              data-testid="screen-try-again"
              onClick={() => void nodesAction(() => window.drashti.nodes.reload(null, screen.id))}
            >
              Try again
            </Button>
          </>
        )}
        <span className="flex-1" />
        {screen.feed !== null && (
          <label className="flex items-center gap-1.5 text-xs text-muted">
            Sends
            <Select
              aria-label={`What ${label} sends`}
              data-testid="screen-feed"
              value={screen.feed}
              onChange={(e) => {
                update({ feed: e.target.value === 'key' ? 'key' : 'fill' });
              }}
            >
              <option value="fill">The fill (the picture)</option>
              <option value="key">The key (white where the fill has something)</option>
            </Select>
          </label>
        )}
        <Checkbox
          label="On"
          checked={screen.enabled}
          onChange={(e) => {
            update({ enabled: e.target.checked });
          }}
        />
        <RemoveScreen id={screen.id} name={label} testId="screen-remove-confirm" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {/* Its picture's zoom, move and corners (x27); a key and fill pair's key draws its fill's. */}
        {screen.feed === 'key' ? (
          <span className="text-xs text-muted" data-testid="screen-key-follows">
            Its picture follows the fill’s.
          </span>
        ) : (
          <Button
            size="sm"
            icon={Crop}
            data-testid="adjust-picture-open"
            onClick={() => {
              setAdjusting(true);
            }}
          >
            Adjust the picture…
          </Button>
        )}
        {screen.geometry && (
          <span className="text-xs text-muted" data-testid="screen-adjusted">
            Adjusted
          </span>
        )}
      </div>
      {/* For an LED wall and the like: the usual display never needs it. */}
      <MoreAbout label={`Picture size: ${String(screen.canvasWidth)} × ${String(screen.canvasHeight)}`}>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-muted">
            A usual size
            <Select
              value={preset ? preset.label : 'custom'}
              onChange={(e) => {
                const p = CANVAS_PRESETS.find((x) => x.label === e.target.value);
                if (p) update({ canvasWidth: p.width, canvasHeight: p.height });
              }}
            >
              {!preset && <option value="custom">Custom</option>}
              {CANVAS_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </Select>
          </label>
          <NumberField
            label="Width"
            value={screen.canvasWidth}
            onCommit={(canvasWidth) => {
              update({ canvasWidth });
            }}
          />
          <NumberField
            label="Height"
            value={screen.canvasHeight}
            onCommit={(canvasHeight) => {
              update({ canvasHeight });
            }}
          />
          <label className="flex items-center gap-1.5 text-xs text-muted">
            On the display
            <Select
              value={screen.scaling}
              onChange={(e) => {
                update({ scaling: e.target.value as ScalingMode });
              }}
            >
              {SCALING_MODES.map((m) => (
                <option key={m} value={m}>
                  {SCALING_WORDS[m]}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </MoreAbout>
      {adjusting && (
        <AdjustPicture
          screen={screen}
          pixels={pixels}
          onClose={() => {
            setAdjusting(false);
          }}
        />
      )}
    </li>
  );
}

function GroupCard({
  group,
  states,
  displays,
  nodes,
}: {
  group: ScreenGroupConfig;
  states: Map<string, ScreenState>;
  displays: DisplayInfo[];
  /** Output nodes and their displays (a screen on a node shows on one of those). */
  nodes: NodeDisplays[];
}) {
  const [name, setName] = useState(group.name);
  const [shown, setShown] = useState(group.name);
  if (shown !== group.name) {
    setShown(group.name);
    setName(group.name);
  }
  // One wide picture… (x27, edge blend): an audience group's two to four screens side by side.
  const [widening, setWidening] = useState(false);
  const canWiden = group.role === 'audience' && group.screens.length >= 2 && group.screens.length <= 4;
  return (
    <section id={`screen-group-${group.id}`} {...insetCard('space-y-2')} data-testid="screen-group">
      <div className="flex flex-wrap items-center gap-2">
        <TextInput
          aria-label="Group name"
          className="min-w-40 flex-1 border-transparent bg-transparent text-base font-bold hover:border-field focus:border-accent"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          onBlur={() => {
            if (name.trim() && name !== group.name)
              void screensAction(() => bridge().renameGroup(group.id, name));
            else setName(group.name);
          }}
        />
        <label className="flex items-center gap-2 text-xs text-muted">
          Shows
          <Select
            aria-label="What the group shows"
            data-testid="group-role"
            value={group.role === 'stage' || group.role === 'keyfill' ? group.role : 'audience'}
            onChange={(e) => {
              const v = e.target.value;
              const role = v === 'stage' || v === 'keyfill' ? v : 'audience';
              void screensAction(() => bridge().setGroupRole(group.id, role));
            }}
          >
            <option value="audience">{GROUP_ROLE_WORDS.audience}</option>
            <option value="stage">{GROUP_ROLE_WORDS.stage}</option>
            <option value="keyfill">{GROUP_ROLE_WORDS.keyfill}</option>
          </Select>
        </label>
        {canWiden && (
          <Button
            size="sm"
            icon={Blend}
            data-testid="wide-picture-open"
            onClick={() => {
              setWidening(true);
            }}
          >
            One wide picture…
          </Button>
        )}
        <DeleteGroup group={group} />
      </div>
      {widening && (
        <WidePicture
          group={group}
          onClose={() => {
            setWidening(false);
          }}
        />
      )}
      {/* Its languages (Session 55: here, now that Looks are gone). */}
      <GroupLanguages groupId={group.id} role={group.role} />
      {group.role === 'keyfill' && (
        <p className="px-2 text-xs text-muted" data-testid="keyfill-hint">
          Two displays: the fill and the key, each into the video switcher (an ATEM, for example). Set its key
          to pre-multiplied. Black-out and the Wallpaper are for the hall: they take these graphics off.
        </p>
      )}
      {group.screens.length === 0 ? (
        <p className="px-2 text-sm text-muted">
          No screens yet. Choose a display above and press “Use this display”.
        </p>
      ) : (
        <ul className="space-y-2">
          {group.screens.map((sc) => (
            <ScreenRow
              key={sc.id}
              screen={sc}
              role={group.role}
              state={states.get(sc.id) ?? 'unassigned'}
              displays={sc.nodeId ? (nodes.find((n) => n.id === sc.nodeId)?.displays ?? []) : displays}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Cover the controls?" - shown before an output goes on the display the operator window is on. */
function CoverConfirm({ platform }: { platform: string }) {
  const pending = useScreens((s) => s.pendingCover);
  if (!pending) return null;
  return (
    <ConfirmDialog
      title="Cover the Drashti controls?"
      confirmLabel="Cover the controls"
      onCancel={cancelCover}
      onConfirm={pending.proceed}
      testId="cover-confirm"
    >
      <p>
        {pending.message} It will cover them completely: you will not be able to see or click the controls on
        this display while it shows.
      </p>
      <p>
        To get the controls back, press{' '}
        <Kbd className="text-fg">{shortcutText('uncoverControls', platform)}</Kbd> (Uncover the controls). It
        works even while Drashti is covered, and turns that output off.
      </p>
    </ConfirmDialog>
  );
}

/**
 * Screens opened at a display (Session 55: the notice's Change…): its row in sight, its job's choice with the
 * keyboard, once the displays are listed.
 */
function useFocusDisplay(listed: boolean): void {
  const focusId = useScreens((s) => s.focusDisplayId);
  useEffect(() => {
    if (focusId === null || !listed) return;
    useScreens.setState({ focusDisplayId: null });
    const row = document.querySelector<HTMLElement>(
      `[data-testid="display-row"][data-display-id="${String(focusId)}"]`,
    );
    row?.scrollIntoView({ block: 'center' });
    row?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus({ preventScroll: true });
  }, [focusId, listed]);
}

export function ScreensPanel({ onClose, platform }: { onClose: () => void; platform: string }) {
  const { snapshot, error, busy } = useScreens();
  useFocusDisplay(snapshot !== null);
  useScreenLight31();
  const [newGroup, setNewGroup] = useState('');
  // The display the controls are on, marked in the list (Session 50).
  const controlsDisplayId = useControlsDisplay();
  useEffect(() => {
    connectScreens();
    connectStageLayouts();
  }, []);

  const states = new Map((snapshot?.status ?? []).map((s) => [s.screenId, s.state]));
  const usedBy = new Map<number, string>();
  for (const st of snapshot?.status ?? []) {
    if (st.displayId === null) continue;
    const screen = snapshot?.groups.flatMap((g) => g.screens).find((s) => s.id === st.screenId);
    // This computer's displays only (a node's displays are listed under the node).
    if (screen?.nodeId === null) usedBy.set(st.displayId, screen.name);
  }

  return (
    <Dialog
      title="Screens"
      subtitle="Where the show goes: each display, YouTube, and the sound."
      placement="right"
      size="lg"
      onClose={onClose}
      closeLabel="Close screens"
      bodyClassName="space-y-6"
      headerActions={
        <>
          <Button
            icon={Wand2}
            data-testid="open-setup"
            onClick={() => {
              onClose();
              void openSetup(1);
            }}
          >
            Set Up Screens…
          </Button>
          <Button icon={ScanEye} onClick={() => void window.drashti.screens.identify()}>
            Identify screens
          </Button>
        </>
      }
    >
      {error && <Notice tone="danger">{error}</Notice>}
      <ScreenCards onClose={onClose} />
      <SoundOutput />
      <section className="space-y-2">
        <SectionTitle>Connected displays</SectionTitle>
        <p className="text-sm text-muted">
          A display sets itself when it is plugged in, and remembers its job. Change it here.
        </p>
        {!snapshot ? (
          <Loading label="Looking for displays…" />
        ) : (
          <ul className="space-y-2" data-group-lift31="">
            {snapshot.displays.map((d) => (
              <DisplayRow
                key={d.id}
                display={d}
                usedBy={usedBy.get(d.id) ?? null}
                groups={snapshot.groups.filter((g) => g.role !== 'stream')}
                controls={d.id === controlsDisplayId}
                use={snapshot.uses.find((u) => u.displayId === d.id)}
              />
            ))}
          </ul>
        )}
        <MoreAbout label="How a display sets itself">
          <p>Plugged in, the first extra screen shows the audience picture; the next shows the stage.</p>
          <p>Resolution and refresh rate are what the computer reports. Drashti never changes them.</p>
        </MoreAbout>
      </section>
      <NodesSection groups={(snapshot?.groups ?? []).filter((g) => g.role !== 'stream')} />
      <section className="space-y-3">
        <SectionTitle>Screen groups</SectionTitle>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void screensAction(() => bridge().createGroup(newGroup)).then((ok) => {
              if (ok) setNewGroup('');
            });
          }}
        >
          <Field label="New group" layout="inline" className="flex-1">
            <TextInput
              aria-label="New group name"
              placeholder="For example Main Hall"
              className="flex-1"
              value={newGroup}
              onChange={(e) => {
                setNewGroup(e.target.value);
              }}
            />
          </Field>
          <Button variant="primary" icon={Plus} type="submit" busy={busy} disabled={!newGroup.trim()}>
            Add group
          </Button>
        </form>
        {snapshot?.groups.every((g) => g.role === 'stream') && (
          <EmptyState figure={<LineFigure name="projector" />} title="No screen groups yet" compact first>
            A group shows one picture on several displays, for example Main Hall. Add one above.
          </EmptyState>
        )}
        {/* The stream's group is YouTube's card, above. */}
        {(snapshot?.groups ?? [])
          .filter((g) => g.role !== 'stream')
          .map((g) => (
            <GroupCard
              key={g.id}
              group={g}
              states={states}
              displays={snapshot?.displays ?? []}
              nodes={snapshot?.nodes ?? []}
            />
          ))}
      </section>
      <CoverConfirm platform={platform} />
    </Dialog>
  );
}
