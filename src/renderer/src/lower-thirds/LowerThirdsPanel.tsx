import { useEffect, useRef } from 'react';
import { lowerThirdName, shownLines, WHERE_NAMES } from '../../../shared/lower-thirds/lower-third-words';
import { useEngine } from '../engine/engine-store';
import { clickedMany } from '../music/music-store';
import { aboutToShow } from '../operator/live/about-to-show';
import { isRemoveKey } from '../playlists/panel/playlist-shared';
import { Button, IconButton } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { Captions, Palette, Pencil, Plus } from '../ui/drawing/icons';
import { rowClass } from '../ui/lists/ListRow';
import { LIVE_SECTION, Panel } from '../ui/panels/Panel';
import { LineFigure } from '../ui/drawing/LineFigure';
import { EmptyState } from '../ui/panels/States';
import {
  BoxOverlay,
  boxChoice,
  ChosenBar,
  chosenBarShown,
  isSelectAll,
  rowsTouching,
  useBoxSelect,
} from '../ui/lists/select-many';
import { SteadyRoom, useSteadyRoom } from '../ui/panels/steady-room';
import { TrashButton } from '../ui/buttons/TrashButton';
import { Truncate } from '../ui/lists/Truncate';
import { useOperateOnly } from '../simple/simple-features-store';
import {
  connectLowerThirds,
  deleteLowerThirds,
  openStudio,
  showOrHide,
  useLowerThirds,
} from './lower-thirds-store';

/*
 * Lower Thirds (Session 44; a section of its own under LIVE since alpha.22, after Timers): each lower third a row with its first lines and where
 * it shows (and how long, one that hides itself), and one button that shows it and hides it again (a show control:
 * it changes the screens at once, and says it is up in LIVE's colour). Studio, New… and Edit open the Lower Thirds
 * studio, a window of its own with a live preview (Session 55, Part 16); several can be chosen together (a box
 * dragged over them, Shift and Cmd or Ctrl clicks, Cmd or Ctrl-A) and deleted at once, with one Undo.
 */
export function LowerThirdsPanel({ platform }: { platform: string }) {
  const list = useLowerThirds((s) => s.list);
  const marked = useLowerThirds((s) => s.marked);
  const upId = useEngine((s) => s.state?.layers.lowerThird?.id ?? null);
  // In Simple Mode (alpha.22, Lower Thirds chosen for it): each one's Show and Hide; the studio, New…, Edit and Delete
  // (one or several chosen together) stay Pro Mode's.
  const operateOnly = useOperateOnly();
  useEffect(() => {
    connectLowerThirds();
  }, []);
  const listRef = useRef<HTMLUListElement>(null);
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/panels/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) => (listRef.current ? rowsTouching(listRef.current, b) : []),
    begin: () => {
      boxBase.current = useLowerThirds.getState().marked;
      holdBar();
    },
    onBox: (ids, adding) => {
      const chosen = boxChoice(boxBase.current, ids, adding);
      useLowerThirds.setState({ marked: chosen, anchor: chosen[0] ?? null });
    },
    onClear: () => {
      useLowerThirds.setState({ marked: [], anchor: null });
    },
  });
  const items = list ?? [];
  const many = marked.length > 1;
  /** Delete for this row: the chosen ones together when it is one of them. */
  const deleting = (id: string) => (many && marked.includes(id) ? marked : [id]);
  return (
    <Panel
      {...LIVE_SECTION}
      help="lowerthirds"
      title="Lower Thirds"
      icon={Captions}
      remember="lower-thirds"
      bodyClassName="space-y-2 px-3 pb-3"
      data-testid="lower-thirds-panel"
      actions={
        operateOnly ? undefined : (
          <>
            <Button
              variant="ghost"
              size="sm"
              icon={Palette}
              data-testid="lower-third-studio"
              onClick={() => void openStudio(null)}
            >
              Studio
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={Plus}
              data-testid="lower-third-new"
              onClick={() => void openStudio({ make: true })}
            >
              New…
            </Button>
          </>
        )
      }
    >
      {/* The tools' one empty state (ui29 audit TL6): what a lower third is, said only while there is none (the rest
          is in its ?). The strip's New… above is the way in, with no second one here (one Tab stop, as Messages' and
          Timers' empty states: focus-keeper :410). */}
      {items.length === 0 ? (
        <EmptyState figure={<LineFigure name="microphone" />} title="No lower thirds yet" compact first>
          <p>A lower third shows a name, a title or a place across the bottom of the picture.</p>
          {operateOnly && <p>They are made in Pro Mode.</p>}
        </EmptyState>
      ) : (
        <>
          {!operateOnly && (
            <SteadyRoom
              roomRef={barRoom}
              height={barHeight}
              held={box.box !== null}
              shown={chosenBarShown(marked.length)}
            >
              <ChosenBar
                count={marked.length}
                noun="lower thirds"
                onDelete={() => {
                  void deleteLowerThirds(marked);
                }}
                onClear={() => {
                  useLowerThirds.setState({ marked: [], anchor: null });
                }}
              />
            </SteadyRoom>
          )}
          <ul
            ref={listRef}
            tabIndex={-1}
            aria-label="Lower thirds"
            data-testid="lower-thirds"
            data-targets-box31=""
            data-follow31=""
            className="relative max-h-64 space-y-1 overflow-y-auto focus:outline-none"
            onPointerDown={operateOnly ? undefined : box.onPointerDown}
            onKeyDown={(e) => {
              if (operateOnly || !isSelectAll(e, platform)) return;
              e.preventDefault();
              const ids = items.map((l) => l.id);
              useLowerThirds.setState({ marked: ids, anchor: ids[0] ?? null });
            }}
          >
            <BoxOverlay box={box.box} as="li" />
            {items.map((lt) => {
              const name = lowerThirdName(lt.lines);
              const rest = shownLines(lt.lines).slice(1).join(' · ');
              const up = lt.id === upId;
              const chosen = marked.includes(lt.id);
              return (
                <li
                  key={lt.id}
                  className="flex items-center gap-1.5"
                  data-select-id={lt.id}
                  data-testid="lower-third-row"
                  data-tool-keys31=""
                  data-id={lt.id}
                  data-up={up ? 'true' : undefined}
                  data-marked={chosen ? 'true' : undefined}
                  {...aboutToShow({ lowerThirdId: lt.id })}
                >
                  <button
                    type="button"
                    aria-pressed={many ? chosen : undefined}
                    className={cx(
                      rowClass({ selected: chosen && !many, marked: many && chosen }),
                      'flex min-w-0 flex-1 flex-col items-start gap-0.5 px-2.5 py-1.5 text-left',
                    )}
                    onClick={(e) => {
                      // In Simple Mode one is chosen at a time: nothing there acts on several.
                      const mods = operateOnly
                        ? { toggle: false, range: false }
                        : {
                            toggle: platform === 'darwin' ? e.metaKey : e.ctrlKey,
                            range: e.shiftKey,
                          };
                      const s = useLowerThirds.getState();
                      if (mods.toggle || mods.range) {
                        const next = clickedMany(
                          items.map((x) => x.id),
                          s.marked,
                          s.anchor,
                          lt.id,
                          mods,
                        );
                        useLowerThirds.setState({ marked: next.marked, anchor: next.anchor });
                        return;
                      }
                      useLowerThirds.setState({ marked: [lt.id], anchor: lt.id });
                    }}
                    onDoubleClick={operateOnly ? undefined : () => void openStudio({ id: lt.id })}
                    onKeyDown={(e) => {
                      if (operateOnly || !isRemoveKey(e, platform)) return;
                      e.preventDefault();
                      void deleteLowerThirds(deleting(lt.id));
                    }}
                  >
                    <Truncate text={name} className="w-full text-sm font-medium text-fg" />
                    <span className="flex w-full min-w-0 items-center gap-1.5 text-xs text-muted">
                      <span className="shrink-0">
                        {WHERE_NAMES[lt.where]}
                        {lt.seconds === undefined ? '' : ` · ${String(lt.seconds)} s`}
                      </span>
                      {rest && <Truncate text={`· ${rest}`} className="min-w-0" />}
                    </span>
                  </button>
                  <Button
                    variant={up ? 'live' : 'secondary'}
                    size="sm"
                    instant
                    data-testid="lower-third-show"
                    aria-label={up ? `Hide “${name}”` : `Show “${name}”`}
                    onClick={() => void showOrHide(lt, up)}
                  >
                    {up ? 'Hide' : 'Show'}
                  </Button>
                  {!operateOnly && (
                    <>
                      <IconButton
                        icon={Pencil}
                        label={`Edit “${name}”`}
                        size="sm"
                        data-testid="lower-third-edit"
                        onClick={() => void openStudio({ id: lt.id })}
                      />
                      <TrashButton
                        label={`Delete “${name}”`}
                        testId="lower-third-delete"
                        onPress={() => void deleteLowerThirds(deleting(lt.id))}
                      />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}
