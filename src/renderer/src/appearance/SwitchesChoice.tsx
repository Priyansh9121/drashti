import { Fragment, useEffect, useId, useState } from 'react';
import {
  CHILDREN_SWITCHES,
  SWITCH_NAMES,
  SWITCH_STYLES,
  type SwitchStyle,
} from '../../../shared/appearance/switches';
import { ChosenMark, choiceCard } from '../ui/choice';
import { Button } from '../ui/Button';
import { radioKeys, radioTabIndex } from '../ui/radio';
import { SectionTitle } from '../ui/SectionTitle';
import { Track } from '../ui/Toggle';
import { GlassTrack } from '../ui/switches/GlassTrack';
import { bringSwitches, switchesNow, useSwitchesShown } from '../ui/switches/styles-shown';
import { chooseSwitches } from './appearance-store';

/*
 * Switches, in the Appearance window (alpha.31, the owner's film of toggles): every one of them large, and each works. A
 * press turns it on and makes it this computer's; pressed again, it goes off and on, to be tried as often as one likes,
 * and stays the one chosen. A first row of them stands over the colours, and one press shows all.
 */

/** How many stand in the first row. */
const FIRST = 4;
/** The first row: the first of the list, and the chosen one if it is not among them. */
export function firstSwitches(chosen: SwitchStyle): readonly SwitchStyle[] {
  const first = SWITCH_STYLES.slice(0, FIRST);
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

export function SwitchesChoice({ chosen }: { chosen: SwitchStyle }) {
  const titleId = useId();
  /** The one pressed last, and whether it stands on or off now; until one is, the chosen one is on. */
  const [tried, setTried] = useState<{ style: SwitchStyle; on: boolean } | null>(null);
  const [all, setAll] = useState(false);
  // The row stays as it opened: one chosen in it does not move the others about.
  const [first] = useState(() => firstSwitches(chosen));
  const styles = all ? SWITCH_STYLES : first;
  // One a frame, so the window opens at once and they come into it one after another.
  useEffect(() => {
    let next = 0;
    const bring = (i: number) => {
      const style = styles[i];
      if (style === undefined) return;
      bringSwitches(style);
      next = requestAnimationFrame(() => {
        bring(i + 1);
      });
    };
    bring(0);
    return () => {
      cancelAnimationFrame(next);
    };
  }, [styles]);
  const press = (style: SwitchStyle) => {
    const again = tried ? tried.style === style : style === chosen;
    setTried({ style, on: again ? !(tried?.on ?? true) : true });
    if (style !== chosen) void chooseSwitches(style);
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
        onKeyDown={radioKeys(styles, chosen, press)}
      >
        {styles.map((style, i) => (
          <Fragment key={style}>
            {all && style === CHILDREN_SWITCHES[0] ? (
              <p className="col-span-full pt-1 text-xs font-bold text-muted">For a children’s sabha</p>
            ) : null}
            <button
              type="button"
              role="radio"
              aria-checked={style === chosen}
              tabIndex={radioTabIndex(style === chosen, i, styles.includes(chosen))}
              data-testid="appearance-switches-choice"
              data-switches-choice={style}
              onClick={() => {
                press(style);
              }}
              {...choiceCard(style === chosen, 'flex flex-col items-center gap-1.5 p-1.5')}
            >
              <Picture
                style={style}
                on={tried ? tried.style === style && tried.on : style === chosen}
                moves={tried?.style === style}
              />
              <span className="flex w-full items-center gap-2 px-1">
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-fg">
                  {SWITCH_NAMES[style]}
                </span>
                <ChosenMark chosen={style === chosen} />
              </span>
            </button>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
