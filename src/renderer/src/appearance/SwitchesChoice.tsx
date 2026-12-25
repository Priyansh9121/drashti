import { Fragment, useEffect, useId, useState } from 'react';
import {
  AS_THE_COLOUR,
  CHILDREN_SWITCHES,
  SWITCH_NAMES,
  SWITCH_STYLES,
  type ChosenSwitches,
  type SwitchStyle,
} from '../../../shared/appearance/switches/switches';
import { ChosenMark, choiceCard } from '../ui/buttons/choice';
import { Button } from '../ui/buttons/Button';
import { onePress, radioKeys, radioTabIndex } from '../ui/buttons/radio';
import { SectionTitle } from '../ui/panels/SectionTitle';
import { Track } from '../ui/buttons/Toggle';
import { GlassTrack } from '../ui/switches/GlassTrack';
import { bringSwitches, switchesNow, useSwitchesShown } from '../ui/switches/styles-shown';
import { chooseSwitches } from './appearance-store';

/*
 * Switches, in the Appearance window (alpha.31, the owner's film of toggles): every one of them large, and each works. A
 * press turns it on and makes it this computer's; pressed again, it goes off and on, to be tried as often as one likes,
 * and stays the one chosen. First of all stands As the colour, chosen until another is: a volunteer who changes the
 * colour with the time of day keeps the switches made for it. A first row stands over the colours; one press shows all.
 */

const CHOICES: readonly ChosenSwitches[] = [AS_THE_COLOUR, ...SWITCH_STYLES];
/** How many stand in the first row. */
const FIRST = 4;
/** The first row: the first of the list, and the chosen one if it is not among them. */
export function firstSwitches(chosen: ChosenSwitches): readonly ChosenSwitches[] {
  const first = CHOICES.slice(0, FIRST);
  return first.includes(chosen) ? first : [...first.slice(0, -1), chosen];
}

function Picture({ style, on, moves }: { style: SwitchStyle; on: boolean; moves: boolean }) {
  useSwitchesShown();
  const { style: shown, ready, drawn, dark, dpr } = switchesNow(style);
  if (drawn)
    return (
      <drawn.Face
        name={style}
        drawing={drawn.drawing}
        on={on}
        dark={dark}
        dpr={dpr}
        large
        still={!moves}
        className="rounded-md"
      />
    );
  return (
    <span className="flex h-24.5 w-46 items-center justify-center rounded-md bg-ink">
      {shown === 'plain' ? (
        <Track checked={on} size="show" />
      ) : style === 'glass' && ready ? (
        <GlassTrack checked={on} h={60} />
      ) : null}
    </span>
  );
}

export function SwitchesChoice({ chosen, colours }: { chosen: ChosenSwitches; colours: SwitchStyle }) {
  const titleId = useId();
  /** The one pressed last, and whether it stands on or off now; until one is, the chosen one is on. */
  const [tried, setTried] = useState<{ choice: ChosenSwitches; on: boolean } | null>(null);
  const [all, setAll] = useState(false);
  // The row stays as it opened: one chosen in it does not move the others about.
  const [first] = useState(() => firstSwitches(chosen));
  const choices = all ? CHOICES : first;
  // One a frame, so the window opens at once and they come into it one after another.
  useEffect(() => {
    let next = 0;
    const bring = (i: number) => {
      const choice = choices[i];
      if (choice === undefined) return;
      bringSwitches(choice === AS_THE_COLOUR ? colours : choice);
      next = requestAnimationFrame(() => {
        bring(i + 1);
      });
    };
    bring(0);
    return () => {
      cancelAnimationFrame(next);
    };
  }, [choices, colours]);
  const press = (choice: ChosenSwitches) => {
    const again = tried ? tried.choice === choice : choice === chosen;
    setTried({ choice, on: again ? !(tried?.on ?? true) : true });
    if (choice !== chosen) void chooseSwitches(choice);
  };
  return (
    <section aria-labelledby={titleId} className="space-y-2" data-testid="appearance-switches">
      <div className="flex items-end justify-between gap-2">
        <SectionTitle id={titleId}>Switches</SectionTitle>
        <Button
          size="sm"
          aria-expanded={all}
          data-testid="appearance-switches-all"
          onClick={() => {
            setAll(!all);
          }}
        >
          {all ? 'Fewer' : `All ${String(SWITCH_STYLES.length)} switches`}
        </Button>
      </div>
      <p className="text-xs text-muted">
        Press one to try it. It is then every on and off switch in Drashti’s own windows; the show’s controls
        stay as they are.
      </p>
      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2"
        onKeyDown={onePress(radioKeys(choices, chosen, press))}
      >
        {choices.map((choice, i) => (
          <Fragment key={choice}>
            {all && choice === CHILDREN_SWITCHES[0] ? (
              <p className="col-span-full pt-1 text-xs font-bold text-muted">For a children’s sabha</p>
            ) : null}
            <button
              type="button"
              role="radio"
              aria-checked={choice === chosen}
              tabIndex={radioTabIndex(choice === chosen, i, choices.includes(chosen))}
              data-testid="appearance-switches-choice"
              data-switches-choice={choice}
              onClick={() => {
                press(choice);
              }}
              {...choiceCard(choice === chosen, 'flex flex-col items-center gap-1.5 p-1.5')}
            >
              <Picture
                style={choice === AS_THE_COLOUR ? colours : choice}
                on={tried ? tried.choice === choice && tried.on : choice === chosen}
                moves={tried?.choice === choice}
              />
              <span className="flex w-full items-center gap-2 px-1">
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-fg">
                  {choice === AS_THE_COLOUR ? (
                    <>
                      As the colour <span className="font-normal text-muted">({SWITCH_NAMES[colours]})</span>
                    </>
                  ) : (
                    SWITCH_NAMES[choice]
                  )}
                </span>
                <ChosenMark chosen={choice === chosen} />
              </span>
            </button>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
