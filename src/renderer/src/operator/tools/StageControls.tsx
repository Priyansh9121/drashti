import { useEffect, useState } from 'react';
import { useEngine } from '../../engine/engine-store';
import { PlacedInParent } from '../../render/slide/Placed';
import { askForScreens, useFirstGroupLook, useScreens } from '../../screens/screens-store';
import {
  NO_STAGE_SCREEN,
  SET_UP_STAGE,
  stageDevicesPaired,
  stageScreensSet,
} from '../../../../shared/screens/screen-switches';
import { useNetwork } from '../../network/network-store';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { Badge } from '../../ui/drawing/Badge';
import { Button } from '../../ui/buttons/Button';
import { chunk31 } from '../../ui/chunk';
import { ColorInput, Field, Select, TextInput } from '../../ui/panels/Field';
import { usePersistentState } from '../../ui/panels/persist';
import { contrastRatio } from '../../../../shared/words/contrast';
import { AppWindow, LayoutTemplate, Tv } from '../../ui/drawing/icons';
import { useHallPicture } from '../../stage/hall-picture';
import {
  chooseStageLayout,
  connectStageLayouts,
  openStageLayouts,
  STANDARD,
  useStageLayouts,
} from '../../stage/stage-layouts-store';
import { chooseInput, useChosenInput, useVideoInputs } from '../../video-inputs/video-inputs-store';
import { useFliesUp } from '../../motion/showpieces/send-off';
import { Notice } from '../../ui/dialogs/Notice';
import { LIVE_SECTION, Panel, SectionTitle } from '../../ui/panels/Panel';
import { Truncate } from '../../ui/lists/Truncate';
import { dispatch } from '../actions';
import { StageTimerControls } from '../timers/StageTimerControls';
import { layoutTimerIds } from '../../../../shared/stage/stage-timer';
import { AudienceTimerControls } from '../timers/AudienceTimerControls';
import { Checkbox } from '../../ui/buttons/Toggle';
import {
  STAGE_COLOR_PRESETS,
  STAGE_MESSAGE_SIZES,
  STAGE_SIZE_NAMES,
  type StageMessageSize,
  stageColorsRead,
} from '../../../../shared/stage/stage-message';
import { useOperateOnly } from '../../simple/simple-features-store';
import {
  AS_ALWAYS,
  coloursSent,
  isStageColours,
  OWN,
  STAGE_COLOURS_KEY,
  type StageColours,
  tellStageColours,
} from './stage-colours';

export const stageScreen = chunk31(() => import('../../render/stage-screen/StageScreen'));
const StageScreen = stageScreen.part((m) => m.StageScreen);

/** What the stage screens show the performers, small (also on the Stage screen's card in Screens). */
export function StagePreview({ className = 'w-3/5' }: { className?: string }) {
  const state = useEngine((s) => s.state);
  // As the first stage group shows it in the live Look: its layout and languages.
  const first = useFirstGroupLook('stage');
  const translationGroupId = useScreens(
    (value) => value.snapshot?.groups.find((group) => group.role === 'stage')?.id,
  );
  // A layout's audience picture box: the hall's picture, as the stage screens are told it (Session 50).
  const hall = useHallPicture();
  return (
    <div
      className={`relative aspect-video overflow-hidden rounded-md border border-line-strong bg-black ${className}`}
      data-testid="stage-preview"
      data-a11y-picture
      aria-hidden="true"
    >
      {state && (
        <PlacedInParent content={{ width: 1920, height: 1080 }} mode="fit" className="absolute inset-0">
          <div className="relative h-[1080px] w-[1920px]">
            <StageScreen
              backgroundStill
              state={state}
              look={first?.look ?? DEFAULT_LIVE_GROUP_LOOK}
              canvas={{ width: 1920, height: 1080 }}
              hall={hall}
              translationGroupId={translationGroupId}
            />
          </div>
        </PlacedInParent>
      )}
    </div>
  );
}

/**
 * Edit layouts… (Session 26a): the stage layout editor, at the layout every stage screen shows now (Session 55), as
 * Screens' Edit stage layouts… opens it.
 */
function EditLayoutButton() {
  const chosen = useEngine((s) => s.state?.stage?.layout?.id ?? STANDARD);
  return (
    <Button
      size="sm"
      icon={LayoutTemplate}
      data-testid="stage-edit-layout"
      onClick={() => {
        openStageLayouts(chosen);
      }}
    >
      Edit layouts…
    </Button>
  );
}

/**
 * Stage preview (alpha.22): a window on this computer showing what a stage screen would, its layout with Stage on and
 * the audience picture with it off, so a layout can be made and seen with only one projector. Pressed again, the
 * same window comes forward.
 */
function StagePreviewButton() {
  return (
    <Button
      size="sm"
      icon={AppWindow}
      data-testid="stage-preview-open"
      onClick={() => void window.drashti.screens.openStagePreview()}
    >
      Stage preview
    </Button>
  );
}

/**
 * No screen is set to Stage (alpha.22; the owner, 24 Nov 2026: "right now i am unable to setup stage screen even its
 * on"): said plainly, with Set up Stage screen…, which opens Screens, where one click gives a display the Stage job.
 * A stage screen whose display is unplugged or whose node is offline, and a tablet paired as Stage while the Network
 * is on, are set to Stage (alpha.23, a22-review-stage S8). Nothing is said before the screens and the paired devices
 * are known.
 */
function NoStageScreen() {
  const tablets = useNetwork((s) => (s.status ? stageDevicesPaired(s.status) : null));
  const none = useScreens((s) =>
    s.snapshot && tablets !== null ? stageScreensSet(s.snapshot, tablets) === 0 : false,
  );
  if (!none) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="stage-no-screen">
      <p className="text-xs text-muted">{NO_STAGE_SCREEN} Stage preview shows the stage on this computer.</p>
      <Button
        size="sm"
        variant="secondary"
        data-testid="stage-set-up"
        onClick={() => {
          askForScreens();
        }}
      >
        {SET_UP_STAGE}
      </Button>
    </div>
  );
}

/**
 * Layout (Session 55): the one stage layout every stage screen shows, chosen here at once, and kept over a restart;
 * Standard is the stage screen Drashti comes with. No longer chosen per Look.
 */
function LayoutPicker({ onProblem }: { onProblem: (problem: string | null) => void }) {
  const layouts = useStageLayouts((s) => s.layouts);
  const chosen = useEngine((s) => s.state?.stage?.layout ?? null);
  useEffect(() => {
    connectStageLayouts();
  }, []);
  // The chosen one is offered even before the list is read, so the field never shows another.
  const listed = layouts ?? (chosen ? [chosen] : []);
  return (
    <Field label="Layout" className="min-w-0 flex-1">
      <Select
        data-testid="stage-layout-choice"
        value={chosen?.id ?? STANDARD}
        onChange={(e) => {
          const id = e.target.value === STANDARD ? null : e.target.value;
          void chooseStageLayout(id).then(onProblem);
        }}
      >
        <option value={STANDARD}>Standard</option>
        {listed.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/**
 * Video input (Session 55): the one a stage layout's video input box shows and LIVE's one press puts up on the
 * audience. Offered only on a computer with video inputs in Media; the first is chosen until another is. Also in
 * Simple Mode's Video inputs section (alpha.22, operator/start/SetupTools.tsx).
 */
export function InputPicker({ onProblem }: { onProblem: (problem: string | null) => void }) {
  const inputs = useVideoInputs((s) => s.inputs);
  const chosen = useChosenInput();
  if (!inputs || inputs.length === 0 || !chosen) return null;
  return (
    <Field label="Video input" className="min-w-0 flex-1">
      <Select
        data-testid="stage-input-choice"
        value={chosen.id}
        onChange={(e) => {
          void chooseInput(e.target.value).then(onProblem);
        }}
      >
        {inputs.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

const NO_RECENT: string[] = [];

/**
 * The colours of the next stage message: a few that read well, or the operator's own box and words colours, with a
 * plain word when those are hard to read (never refused). Remembered on this computer.
 */
function StageColoursChoice({
  value,
  onChange,
}: {
  value: StageColours;
  onChange: (next: StageColours) => void;
}) {
  const reads = stageColorsRead(value.box, value.text);
  return (
    <>
      <Field label="Colours" layout="inline">
        <Select
          aria-label="Colours of the stage message"
          value={value.preset}
          onChange={(e) => {
            const preset = STAGE_COLOR_PRESETS.find((p) => p.id === e.target.value);
            onChange(
              preset ? { preset: preset.id, box: preset.box, text: preset.text } : { ...value, preset: OWN },
            );
          }}
        >
          {STAGE_COLOR_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value={OWN}>Your own colours</option>
        </Select>
      </Field>
      {value.preset === OWN && (
        <>
          <Field label="Box" layout="inline">
            <ColorInput
              aria-label="Box colour of the stage message"
              value={value.box}
              onChange={(e) => {
                onChange({ ...value, box: e.target.value.toLowerCase() });
              }}
            />
          </Field>
          <Field label="Words" layout="inline">
            <ColorInput
              aria-label="Words colour of the stage message"
              value={value.text}
              onChange={(e) => {
                onChange({ ...value, text: e.target.value.toLowerCase() });
              }}
            />
          </Field>
        </>
      )}
      {/* How the message will look: its words on its box (a picture of the stage's, as the preview is). */}
      <span
        aria-hidden="true"
        data-a11y-picture
        data-own-colours=""
        data-testid="stage-colours-sample"
        className="rounded-sm px-2 py-0.5 text-xs font-bold"
        style={{ background: value.box, color: value.text }}
      >
        Aa
      </span>
      {!reads && (
        <p data-testid="stage-colours-contrast" className="basis-full text-xs text-warning-fg">
          Hard to read: these colours are only {contrastRatio(value.box, value.text).toFixed(1)} to 1 apart.
          4.5 to 1 or more reads well from the stage.
        </p>
      )}
    </>
  );
}

/**
 * The stage screen: what the performers see, and a message for them only (the audience never sees it). Since Session 55
 * (Part 15) the message as the old program had its own: its size, a flash as it comes up, Show on every stage screen
 * and Hide, and the last few a tap away; and a timer for the audience, started, shown and hidden here too.
 */
export function StageMessageControl() {
  const shown = useEngine((s) => s.state?.stageMessage ?? null);
  const recent = useEngine((s) => s.state?.stageRecent) ?? NO_RECENT;
  // Stage off (Session 55): every stage screen shows the audience picture, said here.
  const off = useEngine((s) => s.state?.stage?.off === true);
  // Whether its timers' part holds anything (both its blocks draw nothing with no timers), so its title never stands
  // over nothing (ui29 audit TL8).
  const anyTimer = useEngine(
    (s) => (s.state?.timers.length ?? 0) > 0 || layoutTimerIds(s.state?.stage?.layout ?? null).length > 0,
  );
  const [text, setText] = useState('');
  const [size, setSize] = useState<StageMessageSize>('standard');
  const [flash, setFlash] = useState(false);
  // Its colours (the owner, 24 Nov 2026), remembered on this computer; sent only when not amber and black. The show is
  // told them as they change (alpha.22), for a message sent without colours (a phone's, OSC's): stage-colours.ts.
  const [colours, keepColours] = usePersistentState(STAGE_COLOURS_KEY, AS_ALWAYS, isStageColours);
  const setColours = (next: StageColours) => {
    keepColours(next);
    tellStageColours(next);
  };
  const [problem, setProblem] = useState<string | null>(null);
  // In Simple Mode (alpha.22, the Stage screen chosen for it): the message and the timers; the layout, its editor, the
  // video input and the message's colours stay Pro Mode's (its messages there take the colours chosen in Pro Mode).
  const operateOnly = useOperateOnly();
  const fliesUp = useFliesUp(shown !== null);
  const show = (words: string) => {
    if (words.trim() === '') return;
    fliesUp();
    void dispatch({ type: 'setStageMessage', text: words, size, flash, ...coloursSent(colours) });
  };
  return (
    <Panel
      help="stage"
      title="Stage screen"
      icon={Tv}
      {...LIVE_SECTION}
      remember="stage"
      bodyClassName="space-y-4 px-3 pb-3"
      data-testid="stage-message-control"
    >
      {/* Nine blocks in three parts, each under its own section title (ui29 audit TL8): what the stage shows and how it
          is laid out, the message, and the timers. */}
      <div className="space-y-2">
        <SectionTitle>Preview and layout</SectionTitle>
        <div className="flex items-end gap-2">
          <StagePreview />
          {!operateOnly && (
            <div className="flex flex-col items-start gap-2">
              <StagePreviewButton />
              <EditLayoutButton />
            </div>
          )}
        </div>
        {/* No screen set to Stage (alpha.22): said, with the way to set one up (Pro Mode). */}
        {!operateOnly && <NoStageScreen />}
        {off && (
          <p className="text-xs text-warning-fg" data-testid="stage-off-note">
            Stage is off: every stage screen shows the audience picture.
          </p>
        )}
        {/* One layout for every stage screen, and the video input (Session 55). */}
        {!operateOnly && (
          <div className="flex flex-wrap items-end gap-2">
            <LayoutPicker onProblem={setProblem} />
            <InputPicker onProblem={setProblem} />
          </div>
        )}
        {problem && (
          <Notice tone="danger" compact>
            {problem}
          </Notice>
        )}
      </div>
      <div className="space-y-2">
        <SectionTitle>Message</SectionTitle>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            show(text);
          }}
        >
          <TextInput
            aria-label="Message for the stage"
            placeholder="Seen on stage screens only"
            value={text}
            maxLength={300}
            onChange={(e) => {
              setText(e.target.value);
            }}
            className="flex-1"
          />
          {/* Show controls (alpha.24): what the stage screens show changes at once, and they never move. */}
          <Button type="submit" instant disabled={text.trim() === ''}>
            Show
          </Button>
        </form>
        {/* Its own size, and a flash as it comes up (Session 55), and its colours. */}
        <div className="flex flex-wrap items-center gap-3">
          <Field label="Size" layout="inline">
            <Select
              aria-label="Size of the stage message"
              value={size}
              onChange={(e) => {
                setSize(e.target.value as StageMessageSize);
              }}
            >
              {STAGE_MESSAGE_SIZES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_SIZE_NAMES[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Checkbox
            label="Flash as it comes up"
            className="text-xs"
            checked={flash}
            onChange={(e) => {
              setFlash(e.target.checked);
            }}
          />
          {/* Its colours (the owner, 24 Nov 2026). Simple Mode (alpha.22) never shows the choice: its messages take the
            colours last chosen in Pro Mode on this computer. */}
          {!operateOnly && <StageColoursChoice value={colours} onChange={setColours} />}
        </div>
        {shown !== null && (
          // Its edge the solid warning colour (ui29 audit TL8, X10): a see-through one fell under 3:1 in light looks.
          <div className="flex items-center gap-2 rounded-md border border-warning bg-warning-bg px-2 py-1 text-sm text-warning-fg">
            <Badge tone="warning" data-lands="">
              On stage
            </Badge>
            <Truncate text={shown} className="flex-1" data-testid="stage-message-shown" />
            <Button
              variant="ghost"
              size="sm"
              instant
              onClick={() => void dispatch({ type: 'clearStageMessage' })}
            >
              Hide
            </Button>
          </div>
        )}
        {/* The last few, a tap away: one press shows it again on every stage screen (Session 55). */}
        {recent.length > 0 && (
          <div data-testid="stage-recent" data-tool-keys="" className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-muted">Shown before:</span>
            {recent.map((r) => (
              <Button
                key={r}
                size="sm"
                variant={r === shown ? 'live' : 'ghost'}
                instant
                className="max-w-full"
                title={r}
                onClick={() => {
                  show(r);
                }}
              >
                <span className="max-w-40 truncate">{r}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
      {anyTimer && (
        <div className="space-y-2">
          <SectionTitle>Timers</SectionTitle>
          {/* The stage layout's timers, with Start, Pause and Reset (Session 54). */}
          <StageTimerControls />
          {/* A timer for the audience (Session 55, Part 15). */}
          <AudienceTimerControls />
        </div>
      )}
    </Panel>
  );
}
