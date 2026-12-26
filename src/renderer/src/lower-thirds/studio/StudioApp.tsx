import '../../ui/buttons/hit-areas';
import { ConsoleChoicePill } from '../../ui/buttons/ConsoleChoicePill';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { isLowerThirdStyle30 } from '../../../../shared/lower-thirds/templates/lower-third-identity';
import { resolveLowerThirdTier } from '../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { lowerThirdName, shownLines, WHERE_NAMES } from '../../../../shared/lower-thirds/lower-third-words';
import { connectEngine, useEngine } from '../../engine/engine-store';
import { Button } from '../../ui/buttons/Button';
import { answerUndo } from '../../ui/panels/edit-undo';
import { choiceCard } from '../../ui/buttons/choice';
import { chunk31 } from '../../ui/chunk';
import { cx } from '../../ui/drawing/cx';
import { Captions, Play, Plus, Trash2 } from '../../ui/drawing/icons';
import { Notice } from '../../ui/dialogs/Notice';
import { radioKeys, radioTabIndex } from '../../ui/buttons/radio';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { CentredPlace, EmptyState } from '../../ui/panels/States';
import { Truncate } from '../../ui/lists/Truncate';
import {
  BACKDROP_NAMES,
  BACKDROPS,
  type Backdrop,
  backdropDraw,
  rememberBackdrop,
  rememberedBackdrop,
  watchesLive,
} from './backdrop';
import { StudioPreview } from './StudioPreview';
import { TemplatePicker } from './LazyTemplatePicker';
import {
  askedToClose,
  choose,
  connectStudio,
  couldNotAsk,
  isDirty,
  makeNew,
  playAgain,
  remove,
  save,
  showOrHide,
  type StudioTab,
  tabNotOpened,
  undoDelete,
  useStudio,
} from './studio-store';
import { WordsTab } from './WordsTab';

/*
 * The Lower Thirds studio (Session 55, Part 16): a window of its own. On the left, the library's lower thirds (one
 * up on the screens says so) and New and Templates; in the middle, the live preview of the one open, playing as it
 * will on the screens; on the right, its words, its style and look, how it comes in and goes out, its moving
 * background and how long it stays up, a tab each; along the bottom, Delete, Show (or Hide) and Save. Choosing
 * another, a new one or a template with changes not saved asks first, and so does closing the window.
 */

const TABS: readonly { id: StudioTab; name: string }[] = [
  { id: 'words', name: 'Words' },
  { id: 'style', name: 'Style' },
  { id: 'animation', name: 'Animation' },
  { id: 'background', name: 'Background' },
  { id: 'timing', name: 'Timing' },
];

const changesQuestion = chunk31(() => import('./StudioQuestion'));
/** The tabs after Words, which the window opens on, with the lists and the search they have. */
const laterTabs = chunk31(() => import('./StudioTabs'));

/**
 * Closing the window with changes not saved: the main process keeps it open and says so (it knows from here whether
 * there are any), and this asks first; answered, the window closes. The operator window closing it for the practice
 * show or Simple Mode asks the same way, saying why (review 10).
 */
function useCloseGuard(): void {
  const dirty = useStudio((s) => isDirty(s));
  useEffect(() => {
    void window.drashti.lowerThirds.dirty(dirty);
  }, [dirty]);
  useEffect(
    () =>
      window.drashti.lowerThirds.onAskClose((why) => {
        askedToClose(why);
      }),
    [],
  );
}

/** New, at the top and in the list while it is empty: a blank one, and the keyboard in its first line to type it. */
function startNew(): void {
  makeNew(null, () => {
    // Once the Words tab is drawn, and the question about changes, when it was asked, has given the keyboard back.
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[data-testid="lower-third-line"]')?.focus();
    });
  });
}

function StudioList({ upId }: { upId: string | null }) {
  const list = useStudio((s) => s.list);
  const id = useStudio((s) => s.id);
  const dirty = useStudio((s) => isDirty(s));
  return (
    // Wider from xl (alpha.27, ui-editor12): a name such as "Placeholder Speaker Name" was cut at every size, at
    // 1920 × 1080 too, with the room there; below xl the preview keeps its width, a long name its … and tooltip.
    <aside
      aria-label="Lower thirds"
      data-window-side=""
      className="flex w-52 shrink-0 flex-col border-r border-line xl:w-64"
    >
      {list?.length === 0 ? (
        <CentredPlace data-testid="studio-list">
          <EmptyState
            figure={<LineFigure name="microphone" />}
            title="No lower thirds yet"
            compact
            first
            data-testid="studio-empty"
            // New's own action, named apart from it, so the window never has two buttons of one name. The one lit key
            // while nothing is typed; then Save is the next thing to do, and this one gives it the light.
            action={
              <Button
                variant={dirty ? 'secondary' : 'primary'}
                icon={Plus}
                data-testid="studio-empty-new"
                onClick={startNew}
              >
                New lower third
              </Button>
            }
          >
            Make your first one, or start from Templates.
          </EmptyState>
        </CentredPlace>
      ) : (
        <ul data-testid="studio-list" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
          {list?.map((lt) => {
            const open = lt.id === id;
            const rest = [WHERE_NAMES[lt.where], lt.seconds === undefined ? null : `${String(lt.seconds)} s`]
              .filter((x) => x !== null)
              .join(' · ');
            return (
              <li
                key={lt.id}
                data-testid="studio-row"
                data-id={lt.id}
                data-up={lt.id === upId ? 'true' : undefined}
                data-saved={open && dirty ? 'false' : 'true'}
              >
                <button
                  type="button"
                  aria-current={open ? 'true' : undefined}
                  className={cx(
                    'flex w-full min-w-0 flex-col items-start gap-0.5 rounded-md px-2.5 py-1.5 text-left',
                    open ? 'bg-panel-3 text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
                  )}
                  onClick={() => {
                    choose(lt.id);
                  }}
                >
                  <span className="flex w-full min-w-0 items-center gap-1.5">
                    {lt.id === upId && (
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-live-edge" />
                    )}
                    <Truncate
                      text={lowerThirdName(lt.lines)}
                      className="min-w-0 text-sm font-medium text-fg"
                    />
                  </span>
                  <span className="text-xs">
                    {rest}
                    {lt.id === upId ? ' · Up now' : ''}
                    {open && dirty ? ' · Not saved' : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

/** Why Save and Show cannot be pressed while no line has words. */
const SAVE_WAITS = 'Type a first line to save it.';

/** No picture looks yet (the engine's state not read). */
const NO_LOOKS = {};

/**
 * Behind the preview (alpha.22): Wallpaper, Live, Dark or Light, remembered on this computer; Live's stills are asked
 * of the main process only while it is chosen (studio-live.ts there), and forgotten when another is.
 */
function useBackdrop(): [Backdrop, (b: Backdrop) => void] {
  const [backdrop, setBackdrop] = useState<Backdrop>(rememberedBackdrop);
  useEffect(() => {
    const on = watchesLive(backdrop);
    if (!on) useStudio.setState({ live: undefined });
    void window.drashti.lowerThirds.watchLive(on);
  }, [backdrop]);
  const choose = useCallback((b: Backdrop) => {
    setBackdrop(b);
    rememberBackdrop(b);
  }, []);
  return [backdrop, choose];
}

function TabPanel({ tab }: { tab: StudioTab }): ReactNode {
  const later = laterTabs.useCode(tab !== 'words', tabNotOpened);
  if (tab === 'words') return <WordsTab />;
  if (!later) return null;
  switch (tab) {
    case 'style':
      return <later.StyleTab />;
    case 'animation':
      return <later.AnimationTab />;
    case 'background':
      return <later.BackgroundTab />;
    case 'timing':
      return <later.TimingTab />;
  }
}

export function StudioApp() {
  useEffect(() => {
    connectStudio();
    connectEngine();
    return answerUndo({ undo: () => void undoDelete() });
  }, []);
  useCloseGuard();
  const draft = useStudio((s) => s.draft);
  const saved = useStudio((s) => s.saved);
  const id = useStudio((s) => s.id);
  const tab = useStudio((s) => s.tab);
  const play = useStudio((s) => s.play);
  const saving = useStudio((s) => s.saving);
  const problem = useStudio((s) => s.problem);
  const asking = useStudio((s) => s.asking !== null);
  const question = changesQuestion.useCode(asking, couldNotAsk);
  const deleted = useStudio((s) => s.deleted);
  const upId = useEngine((s) => s.state?.layers.lowerThird?.id ?? null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [backdrop, setBackdrop] = useBackdrop();
  const live = useStudio((s) => s.live);
  const wallpaper = useEngine((s) => s.state?.chosenWallpaper ?? null);
  const pictures = useEngine((s) => s.state?.pictures ?? NO_LOOKS);
  const behind = backdropDraw(backdrop, { wallpaper, pictures }, live);
  // The preview is a picture (hidden from screen readers): what it says over its backdrop is said beside it too.
  const behindWords = behind.kind === 'wallpaper' ? undefined : behind.words;
  const dirty = isDirty({ draft, saved });
  const hasWords = shownLines(draft.lines).length > 0;
  // Every screen moves calmly: Pro and Max play in full only here, except alpha.30's own (authored-lower-third.tsx).
  const { tier, drawing } = resolveLowerThirdTier(draft);
  const fadesOnScreens =
    tier !== 'standard' && drawing === 'tiered' && !isLowerThirdStyle30(draft.look.style);
  const saveWaits = hasWords ? {} : { title: SAVE_WAITS, 'aria-describedby': 'studio-save-waits' };
  const up = id !== null && id === upId;
  const tabIds = TABS.map((t) => t.id);
  return (
    <div data-testid="lt-studio" className="flex h-full min-h-0 min-w-0 flex-col bg-ink text-fg">
      <header data-window-bar="" className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <Captions size={18} aria-hidden="true" className="text-muted" />
        <h1 className="text-sm font-semibold">Lower Thirds</h1>
        <span className="truncate text-xs text-muted">
          {id === null ? 'A new lower third' : lowerThirdName(draft.lines)}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" icon={Plus} data-testid="studio-new" onClick={startNew}>
            New
          </Button>
          <TemplatePicker open={templatesOpen} onOpenChange={setTemplatesOpen} />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <StudioList upId={upId} />
        <main className="flex min-w-0 flex-1 flex-col">
          {/* In the smallest window the 16 px the settings took come from the space around, never from the preview. */}
          {/* Narrower than the window's own least width (enlarged to 200 %): its settings under the picture, all scrolling. */}
          <div className="flex min-h-0 flex-1 gap-4 p-4 max-[1100px]:gap-3 max-[1100px]:px-2.5 max-[760px]:flex-col max-[760px]:overflow-y-auto">
            {/* The preview the screens' shape at any size of the window (alpha.27, ui-editor12: in a wide, short window
                its height ran out first and it was squeezed, 2.15:1 at 1920 × 800, the lower third drawn too high).
                The section is the size it is given; the preview with its row and words under it is as wide as the
                section, or as wide as 16:9 allows in its height less theirs, in the middle (4.75rem: two 0.5rem
                gaps, the 1.75rem row, two 1rem lines of words; it is one line where there is the width for it). */}
            <section
              aria-label="Preview"
              className="min-w-0 flex-1 [container-type:size] max-[760px]:flex-none max-[760px]:[container-type:normal]"
            >
              <div className="mx-auto flex w-[min(100%,calc((100cqh-4.75rem)*16/9))] flex-col gap-2">
                <StudioPreview
                  input={draft}
                  play={play}
                  backdrop={behind}
                  backdropName={backdrop}
                  paused={templatesOpen}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" size="sm" icon={Play} onClick={playAgain}>
                    Play again
                  </Button>
                  {behindWords !== undefined && (
                    <span id="studio-backdrop-said" className="sr-only">
                      {behindWords}
                    </span>
                  )}
                  <div
                    role="radiogroup"
                    aria-label="Behind the preview"
                    aria-describedby={behindWords === undefined ? undefined : 'studio-backdrop-said'}
                    data-targets=""
                    className="ml-auto flex gap-1"
                    onKeyDown={radioKeys(BACKDROPS, backdrop, setBackdrop)}
                  >
                    {BACKDROPS.map((b, i) => (
                      <button
                        key={b}
                        type="button"
                        role="radio"
                        aria-checked={b === backdrop}
                        tabIndex={radioTabIndex(b === backdrop, i, true)}
                        // One choice card (X4): its fill and edge answer the pointer, not only its words.
                        {...choiceCard(
                          b === backdrop,
                          cx('h-7 px-2 text-xs', b === backdrop ? 'text-fg' : 'text-muted hover:text-fg'),
                          'chip',
                        )}
                        onClick={() => {
                          setBackdrop(b);
                        }}
                      >
                        {BACKDROP_NAMES[b]}
                      </button>
                    ))}
                  </div>
                </div>
                {/* text-pretty: never one word alone on the last line (alpha.27 A, ui-editor12). */}
                <p className="text-xs text-pretty text-muted">
                  {fadesOnScreens
                    ? 'On the screens this one just fades in and out.'
                    : 'This is how it plays on the screens.'}{' '}
                  If it is up, Save changes it there too.
                </p>
              </div>
            </section>
            {/* Wide enough for its five words whole in one row: one groove, the chosen one its key, as the Library and Sabha
                flow in the main window. */}
            <section aria-label="Its settings" className="flex w-88 shrink-0 flex-col max-[760px]:w-full">
              <div
                role="tablist"
                data-console-choice-group=""
                data-choice-groove=""
                aria-label="Settings"
                className="flex shrink-0 flex-wrap gap-0.5 rounded-[12px] bg-panel-2 p-[3px] ring-1 ring-line ring-inset"
                onKeyDown={radioKeys(tabIds, tab, (next) => {
                  useStudio.setState({ tab: next });
                  requestAnimationFrame(() => {
                    document.getElementById(`studio-tab-${next}`)?.focus();
                  });
                })}
              >
                <ConsoleChoicePill group="studio-settings" value={tab} />
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    id={`studio-tab-${t.id}`}
                    type="button"
                    role="tab"
                    aria-selected={t.id === tab}
                    aria-controls="studio-tab-panel"
                    tabIndex={t.id === tab ? 0 : -1}
                    className={cx(
                      'h-8 flex-auto rounded-[9px] px-1 text-sm font-medium text-fg',
                      t.id === tab && 'bg-panel-3',
                    )}
                    onClick={() => {
                      useStudio.setState({ tab: t.id });
                    }}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
              <div
                id="studio-tab-panel"
                role="tabpanel"
                aria-labelledby={`studio-tab-${tab}`}
                tabIndex={0}
                // Room for a control's focus ring (4 px out) on every side inside the scroll (alpha.27, ui-editor12:
                // the left 4 px of every field's and choice's ring was cut, and the last one's foot at the scroll's
                // end): its left edge 4 px out and padded back, so the controls stand where they stood.
                className="-ml-1 min-h-0 flex-1 overflow-y-auto pt-3 pr-1 pb-1 pl-1"
              >
                <TabPanel tab={tab} />
              </div>
            </section>
          </div>
          <footer
            data-window-side=""
            className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2 max-[1100px]:px-2.5"
          >
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              data-testid="studio-delete"
              disabled={id === null && !dirty}
              onClick={() => void remove()}
            >
              Delete
            </Button>
            <div className="min-w-0 flex-1">
              {problem ? (
                <Notice tone="danger" compact>
                  {problem}
                </Notice>
              ) : deleted ? (
                <Notice
                  tone={deleted.why ? 'danger' : 'info'}
                  compact
                  data-testid="studio-deleted"
                  actions={
                    <Button
                      variant="ghost"
                      size="sm"
                      data-testid="studio-undo"
                      onClick={() => void undoDelete()}
                    >
                      Undo
                    </Button>
                  }
                >
                  <span className={cx('block', !deleted.why && 'truncate')}>
                    {deleted.why ?? `Deleted “${deleted.name}”`}
                  </span>
                </Notice>
              ) : null}
              {/* Beside the keys it speaks for, in the room that is always there, so nothing moves as it comes and
                  goes. Under a notice, which has that room, the keys' own tips say it. */}
              {!hasWords && (
                <p
                  id="studio-save-waits"
                  data-testid="studio-save-waits"
                  className={problem || deleted ? 'sr-only' : 'text-right text-xs text-muted'}
                >
                  {SAVE_WAITS}
                </p>
              )}
            </div>
            <Button
              variant={up ? 'live' : 'secondary'}
              size="sm"
              instant
              data-testid="studio-show"
              // Hide needs no words: what is up comes off, whatever has been erased here since.
              disabled={(!up && !hasWords) || saving}
              {...(up ? {} : saveWaits)}
              onClick={() => void showOrHide(up)}
            >
              {up ? 'Hide' : dirty || id === null ? 'Save and show' : 'Show'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              data-testid="lower-third-save"
              busy={saving}
              disabled={!hasWords || (!dirty && id !== null)}
              {...saveWaits}
              onClick={() => void save()}
            >
              Save
            </Button>
          </footer>
        </main>
      </div>
      {asking && question && <question.StudioQuestion up={up} />}
    </div>
  );
}
