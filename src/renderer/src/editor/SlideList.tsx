import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { drawnGroupColor } from '../../../shared/slides/group-colors';
import type { RenderSlide } from '../../../shared/slides/model';
import type { EditSlide } from '../../../shared/decks/slide-edit';
import { slidesOf } from '../../../shared/decks/slide-edit';
import { OversetMark } from '../render/letters/measure';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { dragsOver } from '../ui/lists/drags-over';
import '../ui/lists/drop-line.css';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Combine,
  CopyPlus,
  EyeOff,
  Plus,
  SquareCheck,
  Trash2,
} from '../ui/drawing/icons';
import { nearing31, type Nearing31 } from '../ui/lists/in-sight';
import type { MenuEntry, MenuPlace } from '../ui/dialogs/Menu';
import { isMenuKey, Menu, menuBelow, menuPlace } from '../ui/dialogs/Menu';
import { isSelectAll } from '../ui/lists/select-many';
import { plural } from '../ui/drawing/text';
import { Truncate } from '../ui/lists/Truncate';
import { chooseSlide, chooseSlides, setChosenSlides } from './chosen-slides';
import { HIDE_WHEN_SHORT, ONE_ROW_WHEN_SHORT } from './canvas/editor-fold';
import { useEditor } from './editor-store';
import { pictureOf, SmallSlide } from './SmallSlide';
import { canJoinSlides, findSlide, moveSlidesTo, slideWord } from './ops';
import {
  actOnSlides,
  addNewSlide,
  copyChosenSlides,
  deleteChosenSlides,
  hideChosenSlides,
  joinTheseSlides,
  movedSlides,
  moveChosenSlides,
} from './slide-actions';
import { finishTextEditing } from './words/TextBoxEditor';

/** How far outside the list in view a slide's picture is drawn already, so scrolling finds it there. */
const DRAWN_AHEAD_PX = 900;
/** As many slides either side of the one shown are drawn at once as the window opens. */
const DRAWN_AT_ONCE = 6;

/** The keyboard on a slide of the list. */
const keyboardTo = (id: string) => document.querySelector<HTMLElement>(`[data-slide-id="${id}"]`)?.focus();

interface Place {
  groupId: string;
  index: number;
}

/**
 * The slides, group by group: the one being edited is marked; a press shows another, a drag moves it. Over them New slide
 * and Choose; under them what is done to the slide shown, or to all those chosen.
 */
export function SlideList({ platform, horizontal = false }: { platform: string; horizontal?: boolean }) {
  const doc = useEditor((s) => s.doc);
  const current = useEditor((s) => s.slideId);
  const chosen = useEditor((s) => s.chosenSlides);
  const choosing = useEditor((s) => s.choosingSlides);
  const preparing = useEditor((s) => s.preparingSource);
  const word = slideWord(doc);
  // The slides being dragged: the ref for the drag itself, the state for how they look meanwhile.
  const carried = useRef<readonly string[]>([]);
  const [carrying, setCarrying] = useState<readonly string[]>([]);
  const [dropAt, setDropAt] = useState<Place | null>(null);
  const [menu, setMenu] = useState<MenuPlace | null>(null);
  // A slide deleted or moved from the list itself: the keyboard goes on from the slide shown then, not out of the list.
  const keepsKeyboard = useRef(false);
  const [hands] = useState<Hands>(() => ({
    nearing: nearing31('[data-slides-in-view]', DRAWN_AHEAD_PX),
    drag: (id: string) => {
      finishTextEditing();
      const { chosenSlides } = useEditor.getState();
      carried.current = chosenSlides.includes(id) ? chosenSlides : [id];
      setCarrying(carried.current);
    },
    carries: () => carried.current.length > 0,
    over: (place: Place) => {
      if (carried.current.length === 0) return false;
      setDropAt((was) => (was?.groupId === place.groupId && was.index === place.index ? was : place));
      return true;
    },
    end: () => {
      carried.current = [];
      setCarrying([]);
      setDropAt(null);
    },
    press: (e: MouseEvent, id: string) => {
      finishTextEditing();
      const add = e.metaKey || e.ctrlKey || useEditor.getState().choosingSlides;
      chooseSlide(id, e.shiftKey ? 'through' : add ? 'toggle' : 'only');
    },
    menu: (id: string, at: MenuPlace) => {
      finishTextEditing();
      if (!useEditor.getState().chosenSlides.includes(id)) chooseSlide(id, 'only');
      setMenu(at);
    },
    here: (act: () => void) => {
      const was = useEditor.getState().doc;
      act();
      keepsKeyboard.current = useEditor.getState().doc !== was;
    },
  }));
  useLayoutEffect(() => {
    if (keepsKeyboard.current && current) keyboardTo(current);
    keepsKeyboard.current = false;
  });
  if (!doc) return null;
  const all = slidesOf(doc);
  const numbers = new Map(all.map((s, i) => [s.id, i]));
  const shownAt = numbers.get(current ?? '') ?? 0;
  // The master is edited apart from the slides, and nothing here is for it.
  const acting = choosing ? chosen.length > 0 : numbers.has(current ?? '');
  const several = chosen.length > 1 || choosing;
  const shown = findSlide(doc, chosen[0] ?? current);
  const drop = () => {
    const ids = carried.current;
    if (dropAt)
      actOnSlides((d) => movedSlides(d, moveSlidesTo(d, ids, dropAt.groupId, dropAt.index), ids), ids);
    hands.end();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const thumb = (e.target as Element).closest<HTMLElement>('[data-slide-id]');
    if (!thumb) return;
    const mod = platform === 'darwin' ? e.metaKey : e.ctrlKey;
    const step =
      e.key === 'ArrowUp' || e.key === 'ArrowLeft'
        ? -1
        : e.key === 'ArrowDown' || e.key === 'ArrowRight'
          ? 1
          : 0;
    const act = () => {
      if (isMenuKey(e)) hands.menu(thumb.dataset['slideId'] ?? '', menuBelow(thumb));
      else if (isSelectAll(e, platform)) setChosenSlides(all.map((s) => s.id));
      else if (step && e.altKey) hands.here(() => moveChosenSlides(step));
      else if (step && !mod) {
        const next = all[(numbers.get(thumb.dataset['slideId'] ?? '') ?? 0) + step];
        if (next) chooseSlide(next.id, e.shiftKey ? 'through' : choosing ? 'show' : 'only');
        if (next) keyboardTo(next.id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') hands.here(deleteChosenSlides);
      else if (mod && e.key.toLowerCase() === 'd') copyChosenSlides();
      else return false;
      return true;
    };
    if (act()) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const these = several ? `these ${word}s` : `this ${word}`;
  const actions: (MenuEntry & { short: string; testId: string })[] = [
    {
      label: `Copy ${these}`,
      short: 'Copy',
      testId: 'slide-duplicate',
      icon: CopyPlus,
      disabled: !acting,
      onSelect: copyChosenSlides,
    },
    {
      label: `Delete ${these}`,
      short: 'Delete',
      testId: 'slide-delete',
      icon: Trash2,
      danger: true,
      disabled: !acting || all.length < 2,
      onSelect: deleteChosenSlides,
    },
    {
      label: `Move ${these} up`,
      short: 'Move up',
      testId: 'slide-up',
      icon: ArrowUp,
      disabled: !acting || (chosen.length < 2 && shownAt === 0),
      onSelect: () => moveChosenSlides(-1),
    },
    {
      label: `Move ${these} down`,
      short: 'Move down',
      testId: 'slide-down',
      icon: ArrowDown,
      disabled: !acting || (chosen.length < 2 && shownAt === all.length - 1),
      onSelect: () => moveChosenSlides(1),
    },
  ];
  // Several chosen: made one, with a button of its own. One: with the slide after it, from its menu.
  const joining = several ? chosen : [shown?.id ?? '', all[shownAt + 1]?.id ?? ''];
  const join: typeof actions = canJoinSlides(doc, joining)
    ? [
        {
          label: several ? `Join ${these} into one` : `Join with the ${word} after it`,
          short: 'Join into one',
          testId: 'slide-join',
          icon: Combine,
          onSelect: () => joinTheseSlides(joining),
        },
      ]
    : [];
  return (
    <nav
      aria-label={word === 'page' ? 'Pages' : 'Slides'}
      className={cx(
        'flex shrink-0 bg-panel',
        horizontal ? 'h-40 w-full border-t border-line' : 'w-56 flex-col border-r border-line',
      )}
      data-testid="editor-slides"
      data-direction={horizontal ? 'across' : 'down'}
      // The one drop line stands upright between slides laid across (ui/lists/drop-line.css).
      data-drop-across={horizontal ? '' : undefined}
      onKeyDown={onKeyDown}
      onDragLeave={(e) => {
        // Out of the list (over the canvas, say): its drop place goes until the drag comes back (audit middle E4).
        const into = e.relatedTarget;
        if (dropAt && !(into instanceof Node && e.currentTarget.contains(into))) setDropAt(null);
      }}
    >
      <div
        className={cx(
          'flex shrink-0 gap-2 p-2 [@media(max-height:400px)]:py-1',
          horizontal ? 'w-56 flex-col border-r border-line' : 'border-b border-line',
        )}
      >
        {choosing ? (
          <p className="flex h-8 min-w-0 flex-1 items-center text-sm font-bold">
            {chosen.length === 0 ? `Tick the ${word}s` : plural(chosen.length, word)}
          </p>
        ) : (
          <Button
            icon={Plus}
            className="min-w-0 flex-1 px-2"
            data-testid="slide-new"
            disabled={!acting}
            onClick={addNewSlide}
          >
            New {word}
          </Button>
        )}
        <Button
          variant="ghost"
          className="px-2"
          icon={choosing ? undefined : SquareCheck}
          data-testid="slides-choose"
          title={choosing ? undefined : `Choose several ${word}s, to copy, move or delete them together`}
          disabled={all.length < 2}
          onClick={() => {
            finishTextEditing();
            chooseSlides(!choosing);
          }}
        >
          {choosing ? 'Done' : 'Choose'}
        </Button>
      </div>
      <p role="status" className="sr-only" data-testid="slides-chosen">
        {chosen.length > 0 ? `${plural(chosen.length, word)} chosen` : ''}
      </p>
      <div
        data-slides-in-view=""
        className={
          horizontal ? 'flex min-w-0 flex-1 gap-4 overflow-x-auto p-2' : 'min-h-0 flex-1 overflow-y-auto p-2'
        }
      >
        {doc.groups.map((g) => (
          <section
            key={g.id}
            className={horizontal ? 'shrink-0' : 'mb-3'}
            aria-label={g.name || `${word === 'page' ? 'Pages' : 'Slides'} without a section name`}
            data-testid="editor-group"
            data-group={g.name}
            {...dragsOver((e) => {
              // Over the group but no slide: at its end.
              if (!hands.carries()) return;
              e.preventDefault();
              if (e.target === e.currentTarget) hands.over({ groupId: g.id, index: g.slides.length });
            })}
            onDrop={(e) => {
              e.preventDefault();
              drop();
            }}
          >
            {(g.name || (g.color ?? '') || doc.groups.length > 1) && (
              <h3 className="mb-1 flex items-center gap-2 text-xs font-bold text-fg">
                <span
                  aria-hidden="true"
                  data-own-colours=""
                  className="h-3 w-3 shrink-0 rounded-sm border border-line-strong"
                  style={{ background: drawnGroupColor(g.color) ?? 'transparent' }}
                />
                <Truncate text={g.name || 'No name'} />
              </h3>
            )}
            <ol className={cx(horizontal ? 'flex gap-2' : 'space-y-2', '[--drop-gap:0.5rem]')}>
              {g.slides.map((s, index) => {
                const at = numbers.get(s.id) ?? 0;
                const last = index === g.slides.length - 1;
                return (
                  <SlideTile
                    key={s.id}
                    slide={s}
                    picture={pictureOf(doc, s, at)}
                    at={at}
                    word={word}
                    groupId={g.id}
                    index={index}
                    here={s.id === current}
                    chosen={chosen.includes(s.id)}
                    choosing={several}
                    preparing={preparing.has(s.id)}
                    carried={carrying.includes(s.id)}
                    drop={
                      dropAt?.groupId !== g.id
                        ? undefined
                        : dropAt.index === index
                          ? 'before'
                          : last && dropAt.index === g.slides.length
                            ? 'after'
                            : undefined
                    }
                    horizontal={horizontal}
                    drawnAtOnce={Math.abs(at - shownAt) <= DRAWN_AT_ONCE}
                    hands={hands}
                  />
                );
              })}
            </ol>
            {/* A group with no slides: the drop line where its first will go. */}
            {dropAt?.groupId === g.id && g.slides.length === 0 && (
              <div aria-hidden="true" data-drop="before" className="mt-2 [--drop-gap:0px]" />
            )}
          </section>
        ))}
      </div>
      <div
        role="group"
        aria-label={`What to do with ${these}`}
        className={cx(
          'grid shrink-0 grid-cols-2 content-start gap-2 p-2',
          ONE_ROW_WHEN_SHORT,
          horizontal ? 'w-56 border-l border-line' : 'border-t border-line',
        )}
      >
        <p aria-hidden="true" className={cx('col-span-2 text-xs leading-none text-muted', HIDE_WHEN_SHORT)}>
          {several ? plural(chosen.length, word) : `This ${word}`}
        </p>
        {[...actions, ...(several ? join : [])].map(
          ({ label, short, testId, icon, danger, disabled, onSelect }) => (
            <Button
              key={testId}
              className={cx('px-1.5 text-xs', testId === 'slide-join' && 'col-span-2')}
              icon={icon}
              variant={danger ? 'danger' : 'secondary'}
              aria-label={label}
              title={label}
              data-testid={testId}
              disabled={disabled}
              onClick={onSelect}
            >
              <span className={HIDE_WHEN_SHORT}>{short}</span>
            </Button>
          ),
        )}
      </div>
      {menu && (
        <Menu
          at={menu}
          label={several ? `These ${word}s` : `This ${word}`}
          entries={[
            ...actions.filter((a) => !a.danger),
            ...join,
            {
              label: shown?.enabled === false ? 'Show in the show again' : 'Hide in the show',
              icon: EyeOff,
              onSelect: hideChosenSlides,
            },
            ...actions
              .filter((a) => a.danger)
              .map((a) => ({ ...a, separatorBefore: true, onSelect: () => hands.here(a.onSelect) })),
          ]}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
    </nav>
  );
}

interface Hands {
  nearing: Nearing31;
  drag: (id: string) => void;
  carries: () => boolean;
  over: (place: Place) => boolean;
  end: () => void;
  press: (e: MouseEvent, id: string) => void;
  menu: (id: string, at: MenuPlace) => void;
  here: (act: () => void) => void;
}

/** One slide in the list, drawn again only when something about it is another; its picture only near the list in view. */
const SlideTile = memo(function SlideTile({
  slide,
  picture,
  at,
  word,
  groupId,
  index,
  here,
  chosen,
  choosing,
  preparing,
  carried,
  drop,
  horizontal,
  drawnAtOnce,
  hands,
}: {
  slide: EditSlide;
  picture: RenderSlide;
  at: number;
  word: 'slide' | 'page';
  groupId: string;
  index: number;
  here: boolean;
  chosen: boolean;
  choosing: boolean;
  preparing: boolean;
  carried: boolean;
  drop: 'before' | 'after' | undefined;
  horizontal: boolean;
  drawnAtOnce: boolean;
  hands: Hands;
}) {
  const box = useRef<HTMLLIElement>(null);
  // Words past a box (Sessions 31–36, SLD-1), marked on its picture.
  const [over, setOver] = useState(false);
  // The slide shown is in sight in the list too: a new one, or one an Undo went back to.
  useEffect(() => {
    if (here) box.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [here, at]);
  const n = String(at + 1);
  const label = `${word === 'page' ? 'Page' : 'Slide'} ${n}${slide.label ? `: ${slide.label}` : ''}${slide.enabled ? '' : ' (hidden in the show)'}${over ? ', words run past a box' : ''}${preparing ? `, preparing when ${READ_WHEN}` : ''}`;
  return (
    <li
      ref={box}
      data-editor-slide=""
      // The one being edited: its rail (editor-looks.css, audit middle E5).
      data-current={here ? '' : undefined}
      data-across={horizontal ? '' : undefined}
      data-drop={drop}
      className={cx('rounded-md', horizontal && 'w-36 shrink-0')}
      {...dragsOver((e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const past = horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
        if (hands.over({ groupId, index: past ? index + 1 : index })) e.preventDefault();
      })}
    >
      <button
        type="button"
        draggable
        // One stop for Tab, at the slide shown; the arrow keys go to the others.
        tabIndex={here ? 0 : -1}
        data-testid="editor-slide-thumb"
        data-slide-id={slide.id}
        data-chosen={chosen || undefined}
        data-source-preparing={preparing || undefined}
        aria-current={here ? 'true' : undefined}
        aria-pressed={choosing ? chosen : undefined}
        aria-label={label}
        title={label}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', slide.id);
          hands.drag(slide.id);
        }}
        onDragEnd={hands.end}
        onClick={(e) => {
          hands.press(e, slide.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          hands.menu(slide.id, menuPlace(e));
        }}
        className={cx(
          // The black stops at the edge: under it, a light colour's thin line was a black frame on every slide.
          'relative w-full overflow-hidden rounded-md border-2 bg-black bg-clip-padding text-left',
          // Chosen in the look's second colour; the accent is the focus ring's alone (audit middle M7).
          here || chosen
            ? 'border-[var(--console-chosen-edge,var(--color-second))]'
            : 'border-line hover:border-field',
          !slide.enabled && 'opacity-50',
          carried && 'opacity-40',
        )}
      >
        <SmallSlide picture={picture} nearing={hands.nearing} atOnce={drawnAtOnce} onOver={setOver} />
        {over && <OversetMark />}
        {choosing && (
          <span
            aria-hidden="true"
            className={cx(
              'absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-md border-2',
              chosen
                ? 'border-[var(--console-chosen-edge,var(--color-second))] bg-panel text-fg'
                : 'border-field bg-panel',
            )}
          >
            {chosen && <Check size={16} strokeWidth={3} />}
          </span>
        )}
        <span
          data-slide-caption
          className="flex h-6 items-center gap-1 bg-panel-2 px-1.5 text-2xs text-muted"
        >
          <span className="font-bold tabular-nums">{n}</span>
          {/* Hidden in the show: said by a mark, not by its faded picture alone (audit middle E5). */}
          {!slide.enabled && (
            <EyeOff size={12} aria-hidden="true" className="shrink-0" data-testid="slide-hidden-mark" />
          )}
          {slide.label && <Truncate text={slide.label} className="min-w-0 flex-1" />}
          {slide.autoAdvanceMs !== null && <span className="ml-auto">{slide.autoAdvanceMs / 1000} s</span>}
        </span>
      </button>
    </li>
  );
});

/**
 * When Drashti reads a page's or slide's words and shapes for editing (Session 58, PD-2): one phrase for the Preparing
 * chip, a slide's name in the list and the operator guide (operator-guide.md's PowerPoint and PDF paragraph).
 */
export const READ_WHEN = 'nothing is up and the stream is neither on air nor recording';
