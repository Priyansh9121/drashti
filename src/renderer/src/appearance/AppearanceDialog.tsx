import { LiquidHeart30 } from '../ui/drawing/LiquidHeart';
import { useId, useState } from 'react';
import type {
  AppearanceView,
  InterfaceMotion,
  OwnAppearance,
} from '../../../shared/appearance/colours/appearances';
import {
  BLACK,
  familyOf,
  FOLLOW,
  OWN_FAMILY,
  WHITE,
  type Appearance,
} from '../../../shared/appearance/colours/appearances';
import { AS_THE_COLOUR, switchStyleOf } from '../../../shared/appearance/switches/switches';
import { SwitchesChoice } from './SwitchesChoice';
import { Button } from '../ui/buttons/Button';
import { listCard } from '../ui/lists/cards';
import { ChosenMark, choiceCard } from '../ui/buttons/choice';
import { cx } from '../ui/drawing/cx';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { SectionTitle } from '../ui/panels/SectionTitle';
import { TextInput } from '../ui/panels/Field';
import { Copy, Search } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { onePress, radioKeys, radioTabIndex } from '../ui/buttons/radio';
import { Toggle } from '../ui/buttons/Toggle';
import { TrashButton } from '../ui/buttons/TrashButton';
import { CardPreview, DepthPreview } from './DepthPreview';
import { ArrangementChoice } from './ArrangementChoice';
import { DayChoice } from '../ui/switches/DaySwitch';
import { MotionPreview } from './MotionPreview';
import {
  chooseAppearance,
  chooseMotion,
  chooseMoving,
  closeAppearance,
  removeAppearance,
  starAppearance,
  useAppearance,
  useArrangementSelection,
} from './appearance-store';
import { usePageReducedMotion } from '../render/slide/page-reduced-motion';
import { OwnAppearanceForm, type OwnStart } from './OwnAppearanceForm';
import { APPROVED_COLOURS_30 } from '../../../shared/appearance/colours/approved-look';
import { CORE_DISPLAY_GROUP } from '../../../shared/appearance/combinations/combination-manifest';
import { burst31 } from '../motion/showpieces/burst';

/*
 * The Appearance window (Sessions 39–40; View › Appearance…, Pro Mode): every appearance drawn as a small
 * picture of the operator window, with Follow the computer first (Black and White side by side). Choosing one
 * changes every one of Drashti's own windows at once and lasts over a restart; it is this computer's, never the
 * library's. The screens in the hall, the stream and the phones never change with it. Session 40: a copy of
 * any appearance can be made one's own (a name, a base and an accent, every rule checked as it is made), and
 * one's own deleted (asked first); a built-in one can't be.
 *
 * alpha.28 UI pass (P6, reports/ui29/audit/tools.md AP2–AP8): the short settings first (Interface motion and Moving,
 * which sat under all the cards), then the looks; the star beside the search; one choice card for every choice, whose
 * chosen mark has its own slot (choosing resizes nothing) and whose note always holds two lines; Follow the computer
 * over two columns, its two pictures full size; and the chosen look the keyboard's first stop as the sheet opens.
 */

/**
 * Follow the computer's picture: the first dark colour and the first light one of the list, which are what it opens in,
 * in the same Depth structure as every other choice.
 */
export function FollowPreview({ defaults }: { defaults?: readonly Appearance[] }) {
  const dark = defaults?.find((appearance) => appearance.base === 'dark') ?? BLACK;
  const light = defaults?.find((appearance) => appearance.base === 'light') ?? WHITE;
  return (
    <div className="grid grid-cols-2 gap-1.5" aria-hidden="true">
      <DepthPreview appearance={dark} />
      <DepthPreview appearance={light} />
    </div>
  );
}

/** What is said of a colour beside its name, where its entry has something: its colours, or what it is for. */
function saidOf(id: string): string {
  const colour = APPROVED_COLOURS_30.find((entry) => entry.id === id);
  return colour && 'use' in colour ? ` · ${colour.use}` : '';
}

interface Choice {
  id: string;
  name: string;
  note: string;
  appearance: Appearance | null;
  /** Its family (Session 60); none for Follow the computer. */
  family: string | null;
}

/** The starred ones' group, first (Session 60); the families follow in the list's order, one's own last. */
const FAVOURITES = 'Favourites';

/**
 * Moving: On / Off (Session 60, the owner's safety rule): whether a live appearance's touch moves at all, and what
 * the one shown moves, in words.
 */
function MovingChoice({ on, shown }: { on: boolean; shown: Appearance | null }) {
  const titleId = useId();
  const name = shown?.name ?? 'This appearance';
  return (
    <section aria-labelledby={titleId} className="space-y-2" data-testid="appearance-moving-section">
      <SectionTitle id={titleId}>Moving</SectionTitle>
      <Toggle
        checked={on}
        onChange={(next) => void chooseMoving(next)}
        label="Moving"
        data-testid="appearance-moving"
      />
      {/* Two lines' room, always: one line for a still colour moved every card 16 px as it was chosen,
          and the scroll that made up for it ended the bar's sweep. */}
      <p className="min-h-[2lh] text-xs text-muted" data-testid="appearance-moving-words">
        {shown?.moving ? `${name} moves: ${shown.moving.words}.` : `${name} is still.`} LIVE and the show’s
        controls stay still.
      </p>
    </section>
  );
}

const MOTIONS: readonly { id: InterfaceMotion; name: string; words: string }[] = [
  {
    id: 'lively',
    name: 'Bold',
    words: 'Panels, tabs, selections and moved rows glide into place.',
  },
  {
    id: 'calm',
    name: 'Calm',
    words: 'Dialogs, sheets, menus and notices arrive and leave gently.',
  },
  { id: 'off', name: 'Reduced', words: 'The interface stays still.' },
];

/**
 * Interface motion (Session 40): how Drashti's own windows move. In every one, the show's controls, the slides'
 * thumbnails and the live picture never move, and the screens in the hall keep their own transitions.
 */
export function MotionChoice({ motion }: { motion: InterfaceMotion }) {
  const titleId = useId();
  const ids = MOTIONS.map((m) => m.id);
  const reduced = usePageReducedMotion();
  const choose = (id: InterfaceMotion) => {
    if (id !== motion) void chooseMotion(id);
  };
  return (
    <section aria-labelledby={titleId} className="space-y-2" data-testid="appearance-motion">
      <SectionTitle id={titleId}>Motion</SectionTitle>
      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="grid gap-2 sm:grid-cols-3"
        onKeyDown={onePress(radioKeys(ids, motion, choose))}
      >
        {MOTIONS.map((m, i) => {
          const checked = m.id === motion;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={radioTabIndex(checked, i, true)}
              data-testid="appearance-motion-choice"
              data-tilt=""
              data-motion-choice={m.id}
              onClick={() => {
                choose(m.id);
              }}
              {...choiceCard(checked, 'flex flex-col gap-1 p-2')}
            >
              <MotionPreview motion={m.id} />
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 font-bold text-fg">{m.name}</span>
                <ChosenMark chosen={checked} />
              </span>
              <span className="text-xs text-muted">{m.words}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        The show’s controls, thumbnails and live preview stay in place.
        {reduced && ' This computer is set to reduce motion, so the interface stays still.'}
      </p>
    </section>
  );
}

export function AppearanceDialog() {
  const open = useAppearance((s) => s.open);
  const view = useAppearance((s) => s.view);
  if (!open) return null;
  return <AppearanceSheet view={view} />;
}

export function AppearanceSheet({ view }: { view: AppearanceView | null }) {
  const { arrangement, chooseArrangement } = useArrangementSelection();
  const pending = useAppearance((state) => state.pending);
  const problem = useAppearance((s) => s.problem);
  const [making, setMaking] = useState<OwnStart | null>(null);
  const [deleting, setDeleting] = useState<OwnAppearance | null>(null);
  // What Follow the computer shows now, said only while it is chosen: while another appearance is, the
  // computer's own setting is not Drashti's to read (the native parts follow the appearance then).
  const following = view?.choice === FOLLOW;
  const shown = view?.list.find((a) => a.id === view.shown) ?? null;
  const ownIds = new Set(view?.own.map((o) => o.id) ?? []);
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const follow: Choice = {
    id: FOLLOW,
    name: 'Follow the computer',
    note: `Dark or light, as this computer is set${following && shown ? ` (now ${shown.name})` : ''}`,
    appearance: null,
    family: null,
  };
  const all: Choice[] = (view?.list ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    note: `${a.base === 'dark' ? 'Dark' : 'Light'}${a.moving ? ', moves' : ''}${ownIds.has(a.id) ? ', your own' : ''}${saidOf(a.id)}`,
    appearance: a,
    family: familyOf(a),
  }));
  // Found by a word of its name, of its family (Session 60) or of what is said of it.
  const found = (c: Choice) =>
    [c.name, c.family ?? '', saidOf(c.id)].some((said) => said.toLowerCase().includes(words));
  // Favourites first, in the order they were starred, each shown there and not again in its family.
  const starred = new Set(view?.favourites ?? []);
  const hasCatalogue = all.some((choice) => choice.family === CORE_DISPLAY_GROUP);
  const families = [...new Set(all.flatMap((choice) => (choice.family === null ? [] : [choice.family])))];
  // The search names three of this arrangement's own families (D092), never families of the appearances alpha.29 took
  // away, nor Default, Favourites or Your own, which are not families of its colour sets.
  const named = families
    .filter((family) => family !== CORE_DISPLAY_GROUP && family !== OWN_FAMILY)
    .slice(0, 3);
  const searchHint = named.length > 0 ? `A name or a family: ${named.join(', ')}…` : 'A name or a family…';
  // The approved ten stay first; a starred core retains its star without duplicating its radio.
  const ordinary = all.filter(
    (choice) => choice.family !== CORE_DISPLAY_GROUP && !starred.has(choice.id) && found(choice),
  );
  const groups = (
    hasCatalogue
      ? [
          {
            key: 'defaults',
            name: CORE_DISPLAY_GROUP,
            choices: all.filter((choice) => choice.family === CORE_DISPLAY_GROUP && found(choice)),
          },
          {
            key: 'favourites',
            name: FAVOURITES,
            choices: (view?.favourites ?? []).flatMap((id) =>
              all.filter(
                (choice) => choice.id === id && choice.family !== CORE_DISPLAY_GROUP && found(choice),
              ),
            ),
          },
          ...families
            .filter((family) => family !== CORE_DISPLAY_GROUP && family !== OWN_FAMILY)
            .map((name) => ({
              key: `family:${name}`,
              name,
              choices: ordinary.filter((choice) => choice.family === name),
            })),
          {
            key: 'own',
            name: OWN_FAMILY,
            choices: ordinary.filter((choice) => choice.family === OWN_FAMILY),
          },
        ]
      : [FAVOURITES, ...families.filter((name) => name !== OWN_FAMILY), OWN_FAMILY].map((name) => ({
          key: name,
          name,
          choices:
            name === FAVOURITES
              ? (view?.favourites ?? []).flatMap((id) => all.filter((c) => c.id === id && found(c)))
              : all.filter((c) => c.family === name && !starred.has(c.id) && found(c)),
        }))
  ).filter((g) => g.choices.length > 0);
  const followShown = found(follow);
  const choices: Choice[] = [...(followShown ? [follow] : []), ...groups.flatMap((g) => g.choices)];
  const ids = choices.map((c) => c.id);
  const chosen = view?.choice ?? FOLLOW;
  const isStarred = shown !== null && !following && starred.has(shown.id);
  const choose = (id: string) => {
    if (id !== chosen) void chooseAppearance(id);
  };
  /**
   * One choice's card: a small picture of the window in it, its name and its note. The chosen one is the keyboard's
   * first stop as the sheet opens (DG1: it was the header's Close, the way out). Follow the computer spans two columns,
   * so its two pictures are full size (AP8).
   */
  const card = (c: Choice, i: number) => {
    const checked = c.id === chosen;
    return (
      <button
        key={c.id}
        type="button"
        role="radio"
        aria-checked={checked}
        tabIndex={radioTabIndex(checked, i, ids.includes(chosen))}
        data-testid="appearance-choice"
        data-console-pointer-light=""
        data-tilt=""
        data-choice={c.id}
        data-autofocus={checked ? '' : undefined}
        onClick={() => {
          choose(c.id);
        }}
        {...choiceCard(checked, cx('flex flex-col gap-2 p-2', c.id === FOLLOW && 'col-span-2'))}
      >
        {c.appearance ? <CardPreview appearance={c.appearance} /> : <FollowPreview defaults={view?.list} />}
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-bold text-fg" title={c.name}>
            {c.name}
          </span>
          <ChosenMark chosen={checked} />
        </span>
        <span className="min-h-[1lh] text-xs text-muted">{c.note}</span>
      </button>
    );
  };
  /**
   * A copy of what is shown now: its base, and its primary (or its accent, for one's own) to start from, with its
   * second colour (chosen, if one's own had one chosen).
   */
  const copyStart = (): OwnStart | null => {
    if (!view || !shown) return null;
    const own = view.own.find((o) => o.id === shown.id);
    return {
      from: shown.name,
      base: shown.base,
      accent: own?.accent ?? shown.colours.primary,
      second: own?.second ?? shown.decoration.second,
      ownSecond: own?.second !== undefined,
    };
  };
  return (
    <Dialog
      title="Appearance"
      subtitle="How Drashti’s own windows look on this computer. The screens in the hall, the stream and the phones never change with it."
      placement="right"
      size="lg"
      onClose={closeAppearance}
      testId="appearance-dialog"
    >
      <div className="space-y-5" aria-busy={pending}>
        {/* Said, and given no room: put in over the list, it moved every card 40 px down and back at each choice. */}
        <p role="status" className="sr-only">
          {pending && 'Applying colours…'}
        </p>
        <DayChoice />
        <ArrangementChoice arrangement={arrangement} onChoose={chooseArrangement} />
        {/* The short settings first (AP2): they sat under all the cards. */}
        <MotionChoice motion={view?.motion ?? 'calm'} />
        <MovingChoice on={view?.moving ?? true} shown={shown} />
        <SwitchesChoice
          chosen={view?.switches ?? AS_THE_COLOUR}
          colours={switchStyleOf(view?.coloursSwitches)}
        />
        <SectionTitle id="appearance-choose">Colours</SectionTitle>
        {/* The favourite heart beside the search, naming the one shown (AP2): it sat far below the card it stars. */}
        <div className="flex items-center gap-2">
          <span className="relative flex min-w-0 flex-1 items-center">
            <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-2 text-faint" />
            <TextInput
              type="search"
              aria-label="Find an appearance"
              data-testid="appearance-search"
              className="w-full pl-7"
              placeholder={searchHint}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
          </span>
          {shown && !following && (
            <Button
              aria-pressed={isStarred}
              aria-label={`Favourite: ${shown.name}`}
              data-testid="appearance-favourite"
              onClick={(e) => {
                if (!isStarred) burst31('sparks', e.currentTarget.querySelector('svg'));
                void starAppearance(shown.id, !isStarred);
              }}
            >
              <LiquidHeart30 checked={isStarred} />
              Favourite
            </Button>
          )}
        </div>
        <div
          role="radiogroup"
          aria-labelledby="appearance-choose"
          className="space-y-4"
          onKeyDown={onePress(
            radioKeys(ids, chosen, choose, (id, group) =>
              group.querySelector<HTMLElement>(`[role="radio"][data-choice="${id}"]`),
            ),
          )}
          data-testid="appearance-choices"
        >
          {followShown && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{card(follow, ids.indexOf(FOLLOW))}</div>
          )}
          {groups.map((g) => (
            <div key={g.key} className="space-y-2" data-testid="appearance-family" data-family={g.name}>
              <SectionTitle level={4}>{g.name}</SectionTitle>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {g.choices.map((c) => card(c, ids.indexOf(c.id)))}
              </div>
            </div>
          ))}
        </div>
        {choices.length === 0 && (
          <p className="text-sm text-muted" data-testid="appearance-none-found">
            No appearance is called that.
          </p>
        )}
        {problem && (
          <Notice tone="danger" data-testid="appearance-problem">
            {problem}
          </Notice>
        )}
        {making ? (
          <OwnAppearanceForm
            start={making}
            onDone={() => {
              setMaking(null);
            }}
          />
        ) : (
          shown && (
            <Button
              icon={Copy}
              data-testid="appearance-copy"
              onClick={() => {
                setMaking(copyStart());
              }}
            >
              Make a copy of “{shown.name}”…
            </Button>
          )
        )}
        {view && view.own.length > 0 && (
          <section aria-labelledby="appearance-own" className="space-y-2" data-testid="appearance-own">
            <SectionTitle id="appearance-own">Your own</SectionTitle>
            <ul {...listCard()}>
              {view.own.map((o) => (
                <li key={o.id} className="flex items-center gap-2 px-2 py-1">
                  <span
                    aria-hidden="true"
                    data-own-colours=""
                    className="h-4 w-4 shrink-0 rounded-sm border border-field"
                    style={{ background: o.accent }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-fg" title={o.name}>
                    {o.name}
                  </span>
                  {/* The list's own trash, as every other list's (AP6): it still asks first. */}
                  <TrashButton
                    label={`Delete “${o.name}”`}
                    testId="appearance-delete"
                    onPress={() => {
                      setDeleting(o);
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {deleting && (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          confirmLabel="Delete"
          forGood
          testId="appearance-delete-confirm"
          onCancel={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            const id = deleting.id;
            setDeleting(null);
            void removeAppearance(id);
          }}
        >
          It goes from this computer. If it is the one in use, Drashti follows the computer again: dark or
          light, as the computer is set.
        </ConfirmDialog>
      )}
    </Dialog>
  );
}
