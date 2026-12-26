import { useTimeOfDay } from '../../render/timer/useNow';
import { HumanDate30 } from '../../ui/numbers/HumanDate';
import { useWorkProps30 } from '../start/operator-work';
import { OperatorSkeleton30 } from '../start/OperatorSkeleton';
import { CardFan31 } from '../layout/CardFan';
import { WordReveal31 } from '../../motion/showpieces/WordReveal';
import { LinkWords31 } from '../../ui/drawing/LinkWords';
import { RollNumber30 } from '../../ui/numbers/RollNumber';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { RenderSlide } from '../../../../shared/slides/model';
import { samvatLine } from '../../../../shared/calendar/calendar';
import { useEngine } from '../../engine/engine-store';
import { importWithDialog } from '../../library/import/import-store';
import { openLibrary, useLibrary } from '../../library/list/library-store';
import { newFromWords } from '../../library/words/words-store';
import { openLinkDialog } from '../../links/link-store';
import { useNetwork } from '../../network/network-store';
import { createNode, itemName, usePlaylists } from '../../playlists/panel/playlist-store';
import { MediaStill } from '../../render/video/MediaStill';
import { PlacedInParent } from '../../render/slide/Placed';
import { SlideView } from '../../render/slide/SlideView';
import { setFlowPanelOpen } from '../../sabha-flow/flow-store';
import { openSetup } from '../../setup/setup-store';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import {
  BookOpen,
  Check,
  FileText,
  FolderOpen,
  Import,
  Link2,
  ListMusic,
  ListOrdered,
  ListPlus,
  Monitor,
  Type,
  type Icon,
} from '../../ui/drawing/icons';
import { MenuButton } from '../../ui/dialogs/Menu';
import { CentredPlace } from '../../ui/panels/States';
import { useScreenSwitches } from '../top-bar/screen-switches-store';
import { continueIn, openRecent, readToday, useToday } from './today-store';
import {
  cardPicture,
  type ContinueCard,
  continueCard,
  dateLine,
  dayWords,
  firstSteps,
  type FirstStep,
  greeting,
  plainGround31,
  recentCards,
  type TodayPicture,
} from './today-view';
import { ownNames } from '../../ui/own-names';
import './layout-today.css';

/*
 * Today (alpha.28 UI pass, P8; build-plan A1, the welcome audit's S1–S5): the middle with nothing chosen, as the window
 * opens for an operator with somewhere to continue, and from "Drashti" in the top bar (today-store.ts says when). In
 * place of Start here, which greeted everyone as a beginner: a Gujarati greeting with the date (and the Samvat date
 * when a calendar is loaded), the hall's screens and phones, Continue where you left off, Recent playlists, then
 * either the three first steps (a new library: done steps ticked, only the first undone one leads) or quick starts.
 *
 * Its words unfold and its cards are laid on it one after another (alpha.31: motion/showpieces/WordReveal.tsx, cascade.ts's
 * layToday31) as "Drashti" is pressed by the mouse, and once as the window builds itself after the opening
 * (motion/showpieces/window-build.ts); at every other time, and whenever anything is live, it is simply there. Hover and press are
 * its own (layout-today.css, on <html data-layout>), colour only. It holds no show control and takes no keys: nothing in it has the keyboard until the operator Tabs there, so Space and the arrows stay the show's.
 */

export function Today() {
  const facts = useToday((s) => s.facts);
  const shown = useToday((s) => s.shown);
  const tree = usePlaylists((s) => s.tree);
  const presentations = useLibrary((s) => s.presentations.length);
  // Relative dates advance at local midnight, without redrawing the whole welcome every minute.
  const clock = useTimeOfDay(60_000, (at) => dateLine(new Date(at)));
  const now = new Date(clock);
  useEffect(() => {
    void readToday();
  }, []);
  const card = continueCard(facts?.continueAt ?? null, tree);
  const recent = recentCards(facts?.recent ?? [], tree, card?.node.id ?? null);
  const steps = firstSteps({ presentations, playlists: tree.filter((n) => !n.isFolder).length });
  const newHere = !(steps[0]?.done === true && steps[1]?.done === true);
  // The cards' pictures, read again only when the cards shown change.
  const pictures = useCardPictures(
    JSON.stringify([
      ...(card ? [[card.node.id, card.itemId]] : []),
      ...recent.map(({ node }) => [node.id, null]),
    ]),
  );
  return (
    <CentredPlace data-testid="today" data-today-place="">
      <section aria-label="Today" data-today="" className="today">
        <Greeting now={now} />
        {card && <Continue card={card} now={now} picture={pictures.get(card.node.id)} />}
        {recent.length > 0 && (
          <Part title="Recent" part="recent">
            <ul data-today-recent="" className="today-recent">
              {recent.map(({ node, at }) => (
                <li key={node.id}>
                  <button
                    type="button"
                    data-testid="today-recent"
                    data-today-tile=""
                    data-console-magnetic=""
                    data-tilt=""
                    className="today-tile"
                    onClick={() => void openRecent(node.id)}
                  >
                    <CardFan31 playlistId={node.id} itemId={null} />
                    <Thumb picture={pictures.get(node.id)} size="tile" />
                    <span className="min-w-0">
                      <span className="own-name today-tile-name" title={node.name}>
                        {node.name}
                      </span>
                      <span className="today-tile-when">
                        <HumanDate30 value={at} now={now} />
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Part>
        )}
        {/* One gold button in a place: with a playlist to continue, its own leads and no step does (alpha.31). */}
        {newHere ? (
          <FirstSteps steps={card ? steps.map((step) => ({ ...step, now: false })) : steps} />
        ) : (
          <QuickStarts />
        )}
        {shown && (
          <p data-today-foot="" className="today-foot">
            Show keys work at once · Esc or any pick opens your work · “Drashti” (top left) comes back here
          </p>
        )}
      </section>
    </CentredPlace>
  );
}

/** Jai Swaminarayan, the date, and the hall's screens and phones at a glance. */
function Greeting({ now }: { now: Date }) {
  const calendar = useEngine((s) => s.state?.calendar ?? null);
  const switches = useScreenSwitches((s) => s.switches);
  const known = useScreenSwitches((s) => s.known);
  const phones = useNetwork((s) => s.status?.connected ?? null);
  return (
    <header data-headline-light="" className="today-head">
      <p data-today-date="" className="today-date" title={dateLine(now)}>
        <HumanDate30 value={now} now={now} />
        {calendar && <span className="today-samvat">{ownNames(samvatLine(calendar, 'en'))}</span>}
      </p>
      <h2 lang="gu" data-today-greeting="" className="today-greeting font-display">
        <WordReveal31 text="જય સ્વામિનારાયણ" />
      </h2>
      <p className="today-line">
        <WordReveal31 text={`${greeting(now)}.`} after={2} />
      </p>
      {known && (
        <ul aria-label="The screens and phones" data-today-hall="" data-group-lift="" className="today-hall">
          <Hall on={switches.audience}>{switches.audience ? 'Audience on' : 'Audience off'}</Hall>
          <Hall on={switches.stage}>{switches.stage ? 'Stage on' : 'Stage off'}</Hall>
          {phones !== null && (
            <Hall on={phones > 0}>
              {phones === 0 ? (
                'No phones joined'
              ) : (
                <span>
                  <RollNumber30 value={phones} /> {phones === 1 ? 'phone joined' : 'phones joined'}
                </span>
              )}
            </Hall>
          )}
        </ul>
      )}
    </header>
  );
}

function Hall({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <li data-on={on ? 'true' : 'false'} className="today-chip">
      <span aria-hidden="true" className="today-dot" />
      {children}
    </li>
  );
}

/** A part of Today under its small heading (the pass's one section-title hook: P0's data-section-title). */
function Part({
  title,
  part,
  testId,
  children,
}: {
  title: string;
  part: string;
  testId?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-testid={testId} data-today-part={part} className="today-part">
      <h3 id={id} data-section-title="" className="today-title">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Where the operator left off: the playlist, and the row and slide last put up from it. */
function Continue({ card, now, picture }: { card: ContinueCard; now: Date; picture: Shown | undefined }) {
  const row = useRowName(card.node.id, card.itemId);
  const slide = card.slideIndex === null ? null : card.slideIndex + 1;
  const when = dayWords(card.at, now);
  return (
    <Part title="Continue where you left off" part="continue">
      <div data-testid="today-continue" data-today-card="" data-tilt="" className="today-card">
        <CardFan31 playlistId={card.node.id} itemId={card.itemId} />
        <Thumb picture={picture} size="card" />
        <div data-today-words="" className="min-w-0 flex-1">
          <p className="today-kicker">
            Playlist
            {when ? (
              <>
                {' '}
                · <HumanDate30 value={card.at} now={now} />
              </>
            ) : (
              ''
            )}
          </p>
          <p className="own-name today-card-name">{card.node.name}</p>
          <p className="today-card-meta">
            <RollNumber30 value={card.node.itemCount} /> {card.node.itemCount === 1 ? 'item' : 'items'}
            {row !== null && (
              <>
                {' '}
                · last up: <bdi>{row}</bdi>
                {slide !== null && `, slide ${String(slide)}`}
              </>
            )}
          </p>
          <div data-tilt-still="" className="today-actions">
            <Button
              variant="primary"
              icon={ListMusic}
              data-testid="today-open"
              data-help-text-link=""
              onClick={() => void continueIn(card, false)}
            >
              <LinkWords31>Open playlist</LinkWords31>
            </Button>
            {card.itemId !== null && (
              <Button
                data-testid="today-open-at"
                data-help-text-link=""
                onClick={() => void continueIn(card, true)}
              >
                <LinkWords31>
                  {slide === null ? 'Open at its last row' : `Open at slide ${String(slide)}`}
                </LinkWords31>
              </Button>
            )}
          </div>
        </div>
      </div>
    </Part>
  );
}

/** A card's picture as read: a slide, a still, none (its icon), or not read yet (an empty field, so no icon flashes). */
type Shown = { kind: 'slide'; slide: RenderSlide } | Extract<TodayPicture, { kind: 'media' }> | null;

/**
 * Each card's picture, as the playlist's own cards draw theirs: its rows read (an existing read), then its
 * presentations' first slides (another). `cards` is a JSON list of [playlist, row to continue at] pairs.
 */
function useCardPictures(cards: string): Map<string, Shown> {
  const [shown, setShown] = useState<Map<string, Shown>>(() => new Map());
  useEffect(() => {
    const gone = new AbortController();
    const wanted = JSON.parse(cards) as [string, string | null][];
    void (async () => {
      const chosen = await Promise.all(
        wanted.map(async ([id, itemId]) => {
          const items = await window.drashti.playlists.items(id).catch(() => []);
          return [id, cardPicture(items, itemId)] as const;
        }),
      );
      const decks = [...new Set(chosen.flatMap(([, p]) => (p?.kind === 'slide' ? [p.presentationId] : [])))];
      const slides: Record<string, RenderSlide | null> =
        decks.length > 0 ? await window.drashti.playlists.firstSlides(decks).catch(() => ({})) : {};
      if (gone.signal.aborted) return;
      setShown(
        new Map(
          chosen.map(([id, p]): [string, Shown] => {
            if (p?.kind !== 'slide') return [id, p];
            const slide = slides[p.presentationId];
            return [id, slide ? { kind: 'slide', slide } : null];
          }),
        ),
      );
    })();
    return () => {
      gone.abort();
    };
  }, [cards]);
  return shown;
}

/**
 * A card's picture box: the slide or still in the black of a screen, or the playlist's icon on a quiet field. Continue's
 * (`card`) is filled from edge to edge, by the same files: a slide of words on one colour stands whole in it, on that
 * colour; one with no picture has the colour's metal (layout-today.css).
 */
function Thumb({ picture, size }: { picture: Shown | undefined; size: 'card' | 'tile' }) {
  const card = size === 'card';
  const ground = card && picture?.kind === 'slide' ? plainGround31(picture.slide) : null;
  return (
    <span
      aria-hidden="true"
      data-today-thumb={size}
      data-picture={picture ? '' : undefined}
      data-metal31={card && picture === null ? '' : undefined}
      data-a11y-picture={picture ? '' : undefined}
      className={cx('today-thumb', picture && 'bg-black')}
      style={ground === null ? undefined : { backgroundColor: ground }}
    >
      {picture?.kind === 'slide' ? (
        <PlacedInParent
          content={picture.slide}
          mode={card && ground === null ? 'fill' : 'fit'}
          className={ground === null ? 'absolute inset-0' : 'today-whole'}
        >
          <SlideView slide={picture.slide} media="still" />
        </PlacedInParent>
      ) : picture?.kind === 'media' ? (
        <MediaStill mediaId={picture.mediaId} media={picture.media} fit={card ? 'fill' : 'fit'} />
      ) : (
        picture === null && <ListMusic size={size === 'card' ? 22 : 16} />
      )}
      <OperatorSkeleton30 identity={`today-${size}`} pending={picture === undefined ? true : undefined} />
    </span>
  );
}

/** The name of the row to continue at, read with the playlist's items (an existing read); null until then. */
function useRowName(playlistId: string, itemId: string | null): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (itemId === null) return;
    let live = true;
    void window.drashti.playlists
      .items(playlistId)
      .then((items) => {
        const item = items.find((i) => i.id === itemId);
        if (live) setName(item ? itemName(item) : null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [playlistId, itemId]);
  return itemId === null ? null : name;
}

const IMPORT_ENTRIES = [
  {
    label: 'Files…',
    icon: FileText,
    onSelect: () => void importWithDialog('files', undefined, 'today-import'),
  },
  {
    label: 'A Folder…',
    icon: FolderOpen,
    onSelect: () => void importWithDialog('folder', undefined, 'today-import'),
  },
  { label: 'From a Link…', icon: Link2, onSelect: openLinkDialog },
  { label: 'Type the Words…', icon: Type, onSelect: newFromWords },
];

/**
 * The three first steps, for a new library (the audit's S1–S5): a step done is ticked and its button no longer
 * primary; only the first step not done leads. Each card's button is its only target. Exported for its words' test.
 */
export function FirstSteps({ steps }: { steps: FirstStep[] }) {
  const work = useWorkProps30('today-import');
  const [one, two, three] = steps;
  const id = useId();
  return (
    <section aria-labelledby={id} data-testid="start-here" data-today-part="start" className="today-part">
      <h3 id={id} data-section-title="" className="today-title">
        Start here · 3 steps
      </h3>
      <ol className="today-steps" aria-label="Three steps to a sabha">
        <Step
          n={1}
          step={one}
          title="Bring in what you show"
          text="Presentations, kirtans, pictures and videos, or type the words yourself"
        >
          <MenuButton
            label="Import"
            icon={Import}
            variant={one?.now ? 'primary' : 'secondary'}
            size="sm"
            {...work}
            entries={IMPORT_ENTRIES}
          >
            Import…
          </MenuButton>
        </Step>
        <Step n={2} step={two} title="Make this week’s playlist" text="The running order for the sabha">
          <Button
            size="sm"
            variant={two?.now ? 'primary' : 'secondary'}
            icon={ListPlus}
            onClick={() => void createNode(false)}
          >
            New playlist
          </Button>
        </Step>
        {/* Session 55: a display plugged in is used at once; Set Up Screens… changes what each shows. */}
        <Step
          n={3}
          step={three}
          title="The screens set themselves"
          text="The first extra screen shows the audience picture; the next shows the stage"
        >
          <Button
            size="sm"
            variant={three?.now ? 'primary' : 'secondary'}
            icon={Monitor}
            onClick={() => void openSetup(1)}
          >
            Set Up Screens…
          </Button>
        </Step>
      </ol>
    </section>
  );
}

function Step({
  n,
  step,
  title,
  text,
  children,
}: {
  n: number;
  step: FirstStep | undefined;
  title: string;
  text: string;
  children: ReactNode;
}) {
  const done = step?.done === true;
  return (
    <li
      data-testid="start-step"
      data-now={step?.now ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
      className="today-step"
    >
      <span aria-hidden="true" className="today-step-n">
        {done ? <Check size={14} strokeWidth={2} /> : n}
      </span>
      {/* Its buttons beside its words, or under them where there is no room for both (Session 51, alpha.27). */}
      <span className="today-step-body">
        <span className="today-step-words">
          <span className="today-step-title block font-medium">
            {title}
            {done && <span className="sr-only"> (done)</span>}
          </span>
          <span className="today-step-text">{text}</span>
        </span>
        <span className="today-step-action">{children}</span>
      </span>
    </li>
  );
}

/** For a library that is set up: the usual ways in, each an existing action. */
function QuickStarts() {
  const work = useWorkProps30('today-import');
  return (
    <Part title="Start something" part="start" testId="start-here">
      <ul className="today-quick">
        <Quick icon={ListPlus} onClick={() => void createNode(false)}>
          New playlist
        </Quick>
        <li data-tilt="button">
          <MenuButton
            label="Import"
            icon={Import}
            variant="secondary"
            size="md"
            className="today-quick-menu w-full justify-start"
            {...work}
            entries={IMPORT_ENTRIES}
          >
            Import…
          </MenuButton>
        </li>
        <Quick icon={BookOpen} onClick={openLibrary}>
          Open the library
        </Quick>
        <Quick
          icon={ListOrdered}
          onClick={() => {
            setFlowPanelOpen(true);
          }}
        >
          Plan the Sabha flow
        </Quick>
      </ul>
    </Part>
  );
}

function Quick({
  icon: IconOf,
  onClick,
  children,
}: {
  icon: Icon;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        data-today-tile=""
        data-console-magnetic=""
        data-tilt=""
        data-help-text-link=""
        className={cx('today-tile', 'today-quick-tile')}
        onClick={onClick}
      >
        <span aria-hidden="true" data-today-icon="" className="today-icon">
          <IconOf size={16} />
        </span>
        <span className="today-tile-name">
          <span data-help-link-words="">{children}</span>
        </span>
      </button>
    </li>
  );
}
