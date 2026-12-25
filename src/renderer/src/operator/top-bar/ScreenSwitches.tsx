import { useEffect, useId } from 'react';
import { type OperatorAction, shortcutText } from '../../../../shared/controls/keymap';
import {
  SCREEN_SWITCHES,
  type ScreenSwitch,
  stageOffHint,
  stageTabletsShowing,
  type ScreenSwitches,
  SWITCH_NAMES,
  SWITCH_OFF_WORDS,
  switchOffQuestion,
  TURN_OFF,
} from '../../../../shared/screens/screen-switches';
import { Button, type ButtonVariant } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Monitor, MonitorOff, TabletSmartphone } from '../../ui/drawing/icons';
import { Tooltip } from '../../ui/panels/Tooltip';
import { cx } from '../../ui/drawing/cx';
import { useNetwork } from '../../network/network-store';
import { useNotice } from '../actions';
import {
  answerFromOutput,
  cancelAsk,
  confirmAsk,
  toggleSwitch,
  turnOnIfOff,
  useScreenSwitches,
} from './screen-switches-store';
import { GROUP_WORDS } from './top-bar';

/*
 * Audience and Stage (Session 50) in the operator window: the top bar's two switches beside Screens (Pro Mode),
 * each saying On or Off in words (since alpha.24 after a small dot, and quiet while on); the question before one goes
 * off while its screens show something; and, while one is off, the status bar's "Audience off" with Turn on, in both
 * modes (Simple Mode's only way to change them, and only on). When an output covers these controls, it asks the same, large (Session 51, S2-2).
 */

export const SWITCH_KEY: Record<ScreenSwitch, OperatorAction> = {
  audience: 'toggleAudience',
  stage: 'toggleStage',
};

/** The screens each covers, as the tooltips say them. */
const WHOSE: Record<ScreenSwitch, string> = {
  audience: 'the hall’s screens on this computer (key and fill too)',
  stage: 'the stage screens on this computer',
};

/**
 * A switch's tooltip: its name first, as every top bar button's since uitop ("Stream: …", "Ready?: …"; topbar, the a25
 * list's item 39: it began "Turn off the …"), then what pressing it does.
 */
export function switchTip(which: ScreenSwitch, on: boolean): string {
  const name = SWITCH_NAMES[which];
  if (!on) return `${name}: turn on ${WHOSE[which]} again, where they were.`;
  return which === 'stage'
    ? `${name}: turn off ${WHOSE[which]}. They show the audience picture instead; the show carries on.`
    : `${name}: turn off ${WHOSE[which]}. Their displays go back to the computer; the show carries on.`;
}

const say = (problem: string | null) => {
  if (problem) useNotice.setState({ text: problem });
};

/**
 * A switch as the top bar shows it (alpha.22, a22-review-stage S6): pressed only once the main process has said
 * which are on, so it never says On and then flips to Off as a library with Stage kept off starts. The keys and the
 * View menu are not held back: they ask first in those moments (Session 51, S2-4).
 */
export function switchButton(
  which: ScreenSwitch,
  switches: ScreenSwitches,
  known: boolean,
): { on: boolean; disabled: boolean } {
  return { on: switches[which], disabled: !known };
}

/**
 * How a switch looks in the top bar's group (alpha.24, uitop): on, a quiet ghost button, a small dot in the success
 * colour before its name and On; off, the warning's box and its dot, with Off. The words say it, never the colour alone.
 */
export function switchLook(on: boolean): { variant: ButtonVariant; dot: string; word: 'On' | 'Off' } {
  return on
    ? { variant: 'ghost', dot: 'bg-success', word: 'On' }
    : { variant: 'warning', dot: 'bg-warning', word: 'Off' };
}

/**
 * Audience and Stage change the hall's screens, so no interface motion ever moves them (uimotion's review): no lift
 * as the pointer rests on one, no press, no press dim (ui/movement/motion.css's, the release lead's review MUST-2), no press
 * shade (a box-shadow: the alpha.28 UI pass's pressed-in shade; audit topbar §2 item 1), no colour
 * fade; each state is there at once, as a show control's is. They are not marked show controls (data-show-control) all
 * the same: the header's decoration gradient never lies under one (appearance-drawing.spec.ts, in every appearance that
 * has one). Important, so these hold over the motion rules.
 */
export const SWITCH_STILL =
  'translate-none! transform-none! transition-none! active:opacity-100! active:shadow-none!';

/**
 * Audience and Stage as tall as the group's other buttons (32 px; alpha.27, ui-top11), so the warning's box while off
 * and the pointer's are the others' height; 28 px before. Their words at the group's 14 px (alpha.28 UI pass, P1: audit
 * topbar T1; 12 px, the small size's, until then, in a group of 14 px words), so the bar's word widths (top-bar.ts)
 * were worked out again. Their padding stays the small size's. Marked important, as each is the same property as the
 * small size's own. Below top-bar.ts's SMALL_WORDS_BELOW, 13 px with the whole group (GROUP_WORDS; the lead's ruling of
 * 12 Dec), never a size of their own.
 */
export const SWITCH_SIZE = `h-8! text-sm! ${GROUP_WORDS}`;

function SwitchButton({
  which,
  platform,
  iconWords = false,
}: {
  which: ScreenSwitch;
  platform: string;
  iconWords?: boolean;
}) {
  const switches = useScreenSwitches((s) => s.switches);
  const known = useScreenSwitches((s) => s.known);
  const { on, disabled } = switchButton(which, switches, known);
  const look = switchLook(on);
  const name = SWITCH_NAMES[which];
  const words = (
    <>
      {name}
      <span
        aria-hidden="true"
        className="inline-grid font-bold after:invisible after:col-start-1 after:row-start-1 after:content-['Off']"
      >
        <span className="col-start-1 row-start-1">{look.word}</span>
      </span>
    </>
  );
  return (
    <Tooltip
      content={switchTip(which, on)}
      kbd={shortcutText(SWITCH_KEY[which], platform)}
      side="bottom"
      pointer={!iconWords}
    >
      {/* Its name is read out with its state (a switch, on or off); On and Off are there for the eye, in words.
          Not a show control (no `instant`): the header is decoration, and no show control sits on it; still all the
          same (SWITCH_STILL). */}
      <Button
        size="sm"
        variant={look.variant}
        role="switch"
        aria-checked={on}
        aria-label={iconWords ? name : undefined}
        icon={iconWords ? (which === 'audience' ? Monitor : TabletSmartphone) : undefined}
        disabled={disabled}
        data-testid={`switch-${which}`}
        data-on={on ? 'true' : 'false'}
        // The light lies on it while it is on; off, it has the warning's own box.
        data-follow-row31={on ? '' : undefined}
        data-card={iconWords ? which : undefined}
        className={cx(SWITCH_STILL, SWITCH_SIZE)}
        onClick={() => void toggleSwitch(which).then(say)}
      >
        <span aria-hidden="true" className={cx('h-1.5 w-1.5 shrink-0 rounded-full', look.dot)} />
        {/* On and Off in the same room, the wider word's: Off, held unseen in the same cell (not in its words), so
            turning one moves nothing beside it (lead 2's hands-on pass). */}
        {iconWords ? (
          <span data-header-words="" className="inline-flex items-center gap-1">
            {words}
          </span>
        ) : (
          words
        )}
      </Button>
    </Tooltip>
  );
}

/** The top bar's switches, beside Screens in its group (Pro Mode). */
export function ScreenSwitchButtons({
  platform,
  iconWords = false,
}: {
  platform: string;
  iconWords?: boolean;
}) {
  return (
    <span
      role="group"
      aria-label="This computer’s screens"
      data-testid="screen-switches"
      className="flex items-center gap-0.5"
    >
      {SCREEN_SWITCHES.map((which) => (
        <SwitchButton key={which} which={which} platform={platform} iconWords={iconWords} />
      ))}
    </span>
  );
}

/**
 * The question itself, as a confirmation asks (an alertdialog, Cancel then the danger button), with the keyboard
 * on Cancel, so Enter or Esc never turns the screens off unseen. While an output covers these controls and asks
 * the same in its middle (Session 51, S2-2), Turn off has it instead, so Enter does what that output says.
 */
function Asking({ which, covered, platform }: { which: ScreenSwitch; covered: boolean; platform: string }) {
  const textId = useId();
  const name = SWITCH_NAMES[which];
  return (
    <Dialog
      title={switchOffQuestion(which)}
      role="alertdialog"
      size="sm"
      onClose={cancelAsk}
      closeButton={false}
      describedBy={textId}
      testId="screen-switch-ask"
      footer={
        <>
          <Button data-autofocus={covered ? undefined : true} onClick={cancelAsk}>
            Cancel
          </Button>
          <Button
            variant="danger"
            data-autofocus={covered ? true : undefined}
            data-testid="screen-switch-turn-off"
            onClick={() => void confirmAsk().then(say)}
          >
            {TURN_OFF}
          </Button>
        </>
      }
    >
      <div id={textId} className="space-y-2 text-sm text-muted">
        <p>{SWITCH_OFF_WORDS[which]}</p>
        <p>
          The show carries on. {name} On ({shortcutText(SWITCH_KEY[which], platform)}) puts them back where
          they were.
        </p>
        {covered && (
          <p data-testid="screen-switch-covered">
            An output covers these controls now and asks the same in its middle: Enter turns {name} off, Esc
            cancels.
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** "Turn Audience off?": asked before one goes off while its screens show something (Pro Mode). */
export function ScreenSwitchAsk({ platform }: { platform: string }) {
  const asking = useScreenSwitches((s) => s.asking);
  const covered = useScreenSwitches((s) => s.covered);
  // Answered on the output over these controls, as it had the keyboard: acted on here, as this window's buttons.
  useEffect(
    () =>
      window.drashti.screenSwitches.onAnswered((yes) => {
        void answerFromOutput(yes).then(say);
      }),
    [],
  );
  if (!asking) return null;
  // Made again when an output over the controls starts or stops asking, so the keyboard starts where it should.
  return <Asking key={covered ? 'covered' : 'here'} which={asking} covered={covered} platform={platform} />;
}

/**
 * The status bar's word while one is off, with Turn on: one click (both modes). With Stage off and a stage tablet
 * connected (alpha.23, the owner's QA23-STAGE8-2, "Keep Off, say so (Rec.)"), Stage's says that the tablet shows the
 * audience picture: a tablet in place of the screen icon, the sentence as its tooltip and in its words for screen
 * readers, so the status bar is not one pixel wider (a22-review-stage8, third look: in CI's 1024 × 645 with Audience
 * off too, the row has no room for more words).
 */
export function SwitchedOffStatus() {
  const switches = useScreenSwitches((s) => s.switches);
  const tablets = useNetwork((s) => (s.status ? stageTabletsShowing(s.status) : 0));
  const hint = stageOffHint(tablets);
  return (
    <>
      {SCREEN_SWITCHES.filter((which) => !switches[which]).map((which) => {
        // Said only of Stage, only with a tablet connected.
        const said = which === 'stage' ? hint : null;
        const item = (
          <div
            key={which}
            role="status"
            data-testid={`switch-off-${which}`}
            className="flex shrink-0 items-center gap-1.5 rounded-sm bg-warning-bg px-1.5 text-warning-fg"
          >
            {said !== null ? (
              <TabletSmartphone
                size={13}
                aria-hidden="true"
                className="shrink-0"
                data-testid="switch-off-stage-tablet"
              />
            ) : (
              <MonitorOff size={13} aria-hidden="true" className="shrink-0" />
            )}
            <span className="font-medium">{SWITCH_NAMES[which]} off</span>
            {said !== null && (
              <span className="sr-only">
                {' · '}
                <span data-testid="switch-off-stage-hint">{said}</span>
              </span>
            )}
            {/* 24 px, a target's least, inside the 28 px status bar (alpha.24, uitop): its h-5 had lost to the small
                button's own h-7, and 28 px with the item's padding ran 3 px past the bar, so the page scrolled. */}
            <Button
              variant="secondary"
              size="sm"
              className="h-6!"
              aria-label={`Turn on ${SWITCH_NAMES[which]}`}
              onClick={() => void turnOnIfOff(which).then(say)}
            >
              Turn on
            </Button>
          </div>
        );
        return said !== null ? (
          // The words are in the item already, for screen readers: the tooltip only shows them.
          <Tooltip key={which} content={`Stage off: ${said}.`} describes={false}>
            {item}
          </Tooltip>
        ) : (
          item
        );
      })}
    </>
  );
}
