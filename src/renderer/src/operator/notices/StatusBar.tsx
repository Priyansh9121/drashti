import { RollNumber30 } from '../../ui/numbers/RollNumber';
import { StreamCompletionNotice30 } from '../../stream/StreamCompletionNotice';
import { useWorkProps30 } from '../start/operator-work';
import { showReport } from '../../help/report-store';
import { type ReactNode, useCallback, useEffect, useReducer, useState } from 'react';
import { createPortal } from 'react-dom';
import { festivalsLine, samvatLine } from '../../../../shared/calendar/calendar';
import { useEngine } from '../../engine/engine-store';
import { openCalendar } from '../../calendar/calendar-store';
import { type AppInfo, describeAppInfo } from '../../../../shared/help/app-info';
import { cancelImport, dismissFinished, useImports } from '../../library/import/import-store';
import { showInMedia } from '../../library/list/library-store';
import { exportMedia } from '../../library/import/export-file';
import { dismissAllImportNotices, useImportNotices } from '../../library/import/import-notices';
import { cancelLinkConversion, connectConversions, useConvert } from '../../library/videos/convert-store';
import { convertingWords, jobBusy } from '../../library/videos/converting';
import { useMode } from '../top-bar/mode-store';
import { ImportNoticeLine } from './ImportNoticeLine';
import { NoticeMore31 } from './NoticeMore';
import { importProgressText } from './import-status-text';
import { Words31 } from '../../ui/movement/Answers31';
import { Button } from '../../ui/buttons/Button';
import { AlertTriangle, CalendarDays, CircleCheck, Info, X } from '../../ui/drawing/icons';
import { Progress } from '../../ui/numbers/Progress';
import { plural } from '../../ui/drawing/text';
import { Tooltip } from '../../ui/panels/Tooltip';
import { Truncate } from '../../ui/lists/Truncate';
import { cx } from '../../ui/drawing/cx';
import { useArrival, useLeaving } from '../../ui/movement/motion';
import { useNoticeArrival31 } from '../../ui/dialogs/notice-arrival';
import { TimeLeft } from '../../ui/numbers/TimeLeft';
import { Waiting } from '../../ui/numbers/Waiting';
import { stackNotices31 } from '../../motion/notices/notice-stack';
import { endedWell31 } from '../../motion/answers/work-light';
import { useNotice, useTaskProgress } from '../actions';
import { useNoticePlace } from './notice-place';
import { SwitchedOffStatus } from '../top-bar/ScreenSwitches';
import { connectNodes, openDashboard, useNodes } from '../../nodes/nodes-store';
import { nodeWarnings } from '../../../../shared/nodes/nodes';
import { useTimeOfDay } from '../../render/timer/useNow';
import { BackupWarning } from '../../backups/BackupWarning';
import { UpdateStatus } from '../../updates/UpdatesDialog';
import { LinkStatus } from '../../links/LinkDialog';
import { showSave, stopSave, useSaves } from '../../markers/save-store';
import {
  combineJobWords,
  isGoing,
  stopCombine,
  useCombines,
  useCombineVideos,
} from '../../library/videos/combine-videos';
import { MutedStatus } from '../../sound/SoundLevels';
import { focusDisplay } from '../../screens/screens-store';
import { ScreensSaidNotice } from '../../screens/ScreensSaid';

/*
 * What the status bar at the window's foot said until alpha.28.1, each in a home of its own (the owner, 14 Dec 2026:
 * "also remove this line from bottom"): the screens' summary in the top bar (Screens), Help in the bottom strip
 * (LayerBar.tsx: Pro's ?, Help and Black-out; Simple's Wallpaper, Help and Black-out), the sound on LIVE's Audio row,
 * the calendar as the top bar's date in Pro Mode (HeaderCalendar.tsx) and in Simple Mode's header, the library's and
 * the Sabha flow's headings, the access line in the top bar's states, the version in Help › About Drashti, and what
 * comes and goes (the screens' news, Audience or Stage off, warnings, an import, a save, a backup) in cards with the
 * notices (NoticeArea), so the bottom strip is the window's last line.
 */

export function describeRun(run: {
  status: string;
  totals: {
    presentations: number;
    media: number;
    imported: number;
    replaced: number;
    keptBoth: number;
    skipped: number;
    conflicts: number;
    failed: number;
    unsupported: number;
  };
}): string {
  const t = run.totals;
  const parts: string[] = [];
  if (t.presentations > 0) parts.push(`Imported ${plural(t.presentations, 'presentation')}`);
  if (t.media > 0) parts.push(plural(t.media, 'media file'));
  const imported = t.imported + t.replaced + t.keptBoth;
  if (parts.length === 0 && imported > 0) parts.push(`Imported ${plural(imported, 'file')}`);
  if (t.skipped > 0) parts.push(`${t.skipped.toLocaleString('en')} already in the library`);
  if (t.conflicts > 0) parts.push(`${plural(t.conflicts, 'changed file')} left out`);
  if (t.failed > 0) parts.push(plural(t.failed, 'problem'));
  if (t.unsupported > 0) parts.push(`${plural(t.unsupported, 'item')} not imported`);
  if (run.status === 'cancelled') parts.push('cancelled');
  return parts.length > 0 ? parts.join(' · ') : 'Nothing to import';
}

/**
 * A failed import's or save's icon and words on the warning's own wash, as the other warning cards draw theirs
 * (NodeWarnings, CaptionsWarning, BackupWarning). A warning's words (warning-fg) are made for that wash: in a colour set
 * they are the window's words and the wash is the window's surface. The cards stand in LIVE's column since alpha.29,
 * and drawn straight on its surface they fell under 4.5:1 in 974 of the 2,000 sets (White's #14171c on its #000000 LIVE
 * column, 1.16:1: operator-ui.spec.ts:175 on Windows). The card's buttons stay on the card, in its own words.
 */
function WarningWords({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span
      data-warning-words=""
      className="flex min-w-0 items-center gap-1.5 rounded-sm bg-warning-bg px-1.5 py-0.5 text-warning-fg"
    >
      <AlertTriangle size={13} aria-label={label} className="shrink-0" />
      {children}
    </span>
  );
}

/** How far a card's work is, the time left over its bar once that can be told: the room is the words'. */
function HowFar({ value, label, left = false }: { value: number; label: string; left?: boolean }) {
  return (
    <div className="flex min-w-16 shrink-0 flex-col">
      {left && <TimeLeft done={value} className="text-2xs" />}
      <Progress value={value} label={label} />
    </div>
  );
}

/** An import under way with Cancel, or a brief summary of the latest import. */
function ImportStatus() {
  const runs = useImports((s) => s.runs);
  const finished = useImports((s) => s.finished);
  const list = Object.values(runs);
  const active = list.find((r) => r.phase !== 'queued') ?? list[0];
  const waiting = list.length - (active ? 1 : 0);
  if (active) {
    const text = importProgressText(active);
    return (
      <div data-testid="import-progress" className="flex min-w-0 items-center gap-2">
        {active.phase !== 'queued' && active.waitingFor !== 'transitions' && (
          <Waiting
            kind={active.phase === 'scanning' ? 'searching' : 'files'}
            done={active.phase !== 'scanning' && active.total > 0 ? active.done / active.total : undefined}
          />
        )}
        {active.waitingFor !== 'transitions' && active.phase !== 'queued' && active.phase !== 'scanning' ? (
          <Tooltip
            content={`${text}${waiting > 0 ? ` · ${plural(waiting, 'more import')} waiting` : ''}`}
            describes={false}
            className="min-w-0"
          >
            {/* Read out as one line, never its changed figures alone (the cards' place is a live region). */}
            <span aria-atomic="true" className="block min-w-0 truncate leading-normal">
              <Words31 working>Importing</Words31> <RollNumber30 value={active.done} /> of{' '}
              <RollNumber30 value={active.total} />
              {active.current ? ` · ${active.current}` : ''}
              {waiting > 0 ? ` · ${plural(waiting, 'more import')} waiting` : ''}
            </span>
          </Tooltip>
        ) : (
          <Truncate text={`${text}${waiting > 0 ? ` · ${plural(waiting, 'more import')} waiting` : ''}`} />
        )}
        <HowFar value={active.total > 0 ? active.done / active.total : 0} label="Import" />
        <Button variant="ghost" size="sm" className="h-6!" onClick={() => void cancelImport(active.runId)}>
          Cancel
        </Button>
      </div>
    );
  }
  if (finished)
    return (
      <div data-testid="import-result" className="flex min-w-0 items-center gap-1.5">
        {finished.totals.failed > 0 ? (
          <WarningWords label="Problems">
            <Truncate text={describeRun(finished)} />
          </WarningWords>
        ) : (
          <Truncate text={describeRun(finished)} />
        )}
        <Button variant="ghost" size="sm" className="h-6!" onClick={dismissFinished}>
          Dismiss
        </Button>
      </div>
    );
  return null;
}

/**
 * Save as MP4… (Session 26e): the save going, or waiting (on air, or for a conversion), with Stop; and the
 * last one ended, until dismissed.
 */
function SaveStatus({ platform }: { platform: string }) {
  const jobs = useSaves((s) => s.jobs);
  const going = jobs.find((j) => j.state === 'saving') ?? jobs.find((j) => j.state === 'waiting');
  if (going)
    return (
      <WorkGoing
        name="save"
        state={going.state}
        text={
          going.state === 'waiting'
            ? `Waiting to save “${going.name}”${going.note ? `: ${going.note}` : ''}`
            : `Saving “${going.name}”`
        }
        progress={going.state === 'saving' ? (going.progress ?? 0) : null}
        label="Saving as MP4"
        onStop={() => void stopSave(going.id)}
      />
    );
  const last = jobs.at(-1);
  if (!last) return null;
  return (
    <WorkEnded
      name="save"
      last={last}
      text={
        last.state === 'done'
          ? `Saved “${last.name}”${last.added ? ', and added to the library' : ''}`
          : last.state === 'stopped'
            ? `Stopped saving “${last.name}”: nothing was kept`
            : `Could not save “${last.name}”: ${last.message ?? ''}`
      }
    >
      <Button variant="secondary" size="sm" className="h-6!" onClick={() => void showSave(last.id)}>
        {platform === 'darwin' ? 'Show in Finder' : 'Show in Explorer'}
      </Button>
    </WorkEnded>
  );
}

/** Combine videos… with its window closed (alpha.31): the one going, with Stop; then that it is ready, or why not. */
function CombineStatus() {
  const jobs = useCombines((s) => s.jobs) ?? [];
  const seen = useCombines((s) => s.seen);
  const open = useCombineVideos((s) => s.videos !== null);
  const going = jobs.find((j) => j.state === 'preparing') ?? jobs.find(isGoing);
  const job = going ?? jobs.at(-1);
  if (open || !job || seen.has(job.id)) return null;
  const text = combineJobWords(job)[0] ?? '';
  return going ? (
    <WorkGoing
      name="combine"
      state={going.state}
      text={text}
      progress={going.state === 'preparing' ? (going.progress ?? 0) : null}
      label="Combining videos"
      // Once it is in Media (its copy being saved to a file), there is nothing left to stop.
      onStop={going.mediaId === null ? () => void stopCombine(going.id) : null}
    />
  ) : (
    <WorkEnded name="combine" last={job} text={text}>
      <Button
        variant="secondary"
        size="sm"
        className="h-6!"
        onClick={() => void showInMedia(job.mediaId ?? '')}
      >
        Show in Media
      </Button>
    </WorkEnded>
  );
}

/** A piece of work with a video going or waiting: its words, how far it is, and Stop. */
function WorkGoing({
  name,
  state,
  text,
  progress,
  label,
  onStop,
}: {
  name: string;
  state: string;
  text: string;
  progress: number | null;
  label: string;
  onStop: (() => void) | null;
}) {
  return (
    <div data-testid={`${name}-progress`} data-state={state} className="flex min-w-0 items-center gap-2">
      {progress !== null && <Waiting kind="making" />}
      <Truncate text={text} />
      {/* How much time is left a combine's own words say already. */}
      {progress !== null && <HowFar value={progress} label={label} left={name === 'save'} />}
      {onStop && (
        <Button variant="ghost" size="sm" className="h-6!" data-testid={`${name}-stop`} onClick={onStop}>
          Stop
        </Button>
      )}
    </div>
  );
}

/** The last piece of work ended, until dismissed: its words, where to see it when it is done (`children`), Dismiss. */
function WorkEnded({
  name,
  last,
  text,
  children,
}: {
  name: string;
  last: { id: string; state: string };
  text: string;
  children: ReactNode;
}) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  if (dismissed.has(last.id)) return null;
  const words = <Truncate text={text} />;
  return (
    <div data-testid={`${name}-result`} data-state={last.state} className="flex min-w-0 items-center gap-1.5">
      {last.state === 'failed' ? <WarningWords label="Problem">{words}</WarningWords> : words}
      {last.state === 'done' && children}
      <Button
        variant="ghost"
        size="sm"
        className="h-6!"
        onClick={() => {
          dismissed.add(last.id);
          redraw();
        }}
      >
        Dismiss
      </Button>
    </div>
  );
}

/** What the operator dismissed of these (this window only). */
const dismissed = new Set<string>();

/** A long task such as a backup copying the media. */
function TaskStatus() {
  const progress = useTaskProgress((s) => s.progress);
  if (!progress) return null;
  return (
    <div role="status" data-testid="task-progress" className="flex min-w-0 items-center gap-2">
      <Waiting kind="long" done={progress.fraction} />
      <Truncate text={progress.label} />
      {progress.fraction !== undefined && <HowFar value={progress.fraction} label={progress.label} left />}
    </div>
  );
}

/**
 * Today's date and festivals (alpha.28.1: the status bar went): in Pro Mode the top bar's date (HeaderCalendar.tsx,
 * `label`: the day beside its icon, the icon alone below 1100 px, header-arrangement.css), and elsewhere its icon
 * alone: Simple Mode's header, the library's and the Sabha flow's headings (sabha-flow/), and the end of the space
 * buttons' row where that row shows it (LibrarySheet.tsx). In the warning colour on a festival; its words are its name
 * and tooltip. In Pro Mode it opens the Calendar; in Simple Mode it only says the day.
 */
export function TodayCalendar({ label, fullLabel }: { label?: ReactNode; fullLabel?: string } = {}) {
  const day = useEngine((s) => s.state?.calendar ?? null);
  const pro = useMode((s) => s.mode === 'pro');
  // Its room held before the calendar gives the day, so nothing beside it moves when it comes.
  if (!day && label === undefined)
    return <span aria-hidden="true" className="h-6 w-6 shrink-0" data-testid="today-calendar-room" />;
  const festivals = day ? festivalsLine(day, 'en') : '';
  const calendarWords = day ? `${samvatLine(day, 'en')}${festivals ? ` · ${festivals}` : ''}` : 'Calendar';
  const words =
    label === undefined
      ? calendarWords
      : `Calendar${fullLabel ? `. ${fullLabel}` : typeof label === 'string' ? `. ${label}` : ''}${day ? ` · ${calendarWords}` : ''}`;
  const onOpen = pro
    ? () => {
        openCalendar();
      }
    : null;
  return (
    <Tooltip content={`${words}${onOpen ? ' · The calendar' : ''}`} describes={false}>
      <button
        type="button"
        onClick={onOpen ?? undefined}
        disabled={!onOpen}
        aria-label={words}
        data-testid="today-calendar"
        data-festival={festivals ? 'true' : undefined}
        data-bar-answer="quiet"
        className={cx(
          label === undefined
            ? 'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm'
            : 'arrangement-header-calendar inline-flex h-6 shrink-0 items-center justify-center gap-1 rounded-sm',
          festivals ? 'text-warning-fg' : 'text-muted',
        )}
      >
        <CalendarDays size={14} aria-hidden="true" className="shrink-0" />
        <span className="sr-only">{words}</span>
        {label !== undefined && (
          <span aria-hidden="true" className="arrangement-header-day">
            {label}
          </span>
        )}
      </button>
    </Tooltip>
  );
}

/** A node offline, behind on media or out of step (Session 13): the first, and how many more; opens the dashboard. */
function NodeWarnings() {
  const status = useNodes((s) => s.status);
  const now = useTimeOfDay(2000);
  useEffect(() => {
    connectNodes();
  }, []);
  const warnings = status ? nodeWarnings(status.nodes, now) : [];
  const first = warnings[0];
  if (!first) return null;
  const words = `${first.text}${warnings.length > 1 ? ` (and ${warnings.length - 1} more)` : ''}`;
  return (
    // Its words whole and what it opens in the window's own tooltip, not the system's (alpha.28 UI pass, P1: audit
    // topbar S3): cut with "…" in a narrow bar, they are read whole there. What it opens is still its description; its
    // wrapper shrinks as the warning did before it had one; it answers the pointer and a press (S4, S5).
    <Tooltip content={`${words} · Open the screens dashboard`} describes={false} className="flex min-w-0">
      <button
        type="button"
        onClick={openDashboard}
        aria-description="Open the screens dashboard"
        data-testid="node-warning"
        data-bar-answer="warning"
        className="flex min-h-6 min-w-0 items-center gap-1.5 rounded-sm bg-warning-bg px-1.5 text-warning-fg"
      >
        <AlertTriangle size={13} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{words}</span>
      </button>
    </Tooltip>
  );
}

/**
 * What the status bar said that comes and goes (alpha.28.1, the owner's "also remove this line from bottom"): the
 * screens' and nodes' news, Audience or Stage off with Turn on, the backup's and the update's warnings, a download,
 * what is muted, the captions' warning, then an import, a save, a conversion or a long task under way. Each is its own
 * card over the bottom of the window with the notices (NoticeArea), in the order the bar had them; a card with nothing
 * to say draws nothing. The screens' summary and the calendar went to the top bar, Help to the bottom strip, the sound
 * to LIVE's Audio row, the access line to the top bar's states and the version to Help › About Drashti.
 */
function StatusCards({
  platform,
  onOpenScreens,
}: {
  platform: string;
  onOpenScreens: (() => void) | null;
  pro: boolean;
}) {
  return (
    <div
      // Its words are no text to mark: a double click beside them marked "Stage" in grey (alpha.31, the owner's walk).
      className="flex w-full flex-col items-end select-none"
      data-testid="status-cards"
      // A double click's second click does nothing: its first dismissed a message, and the lowest card comes down to
      // the same spot (notice-place.ts), so it would turn Stage on, or stop a save (ui/buttons/RowDelete.tsx has the same rule).
      onClickCapture={(e) => {
        if (e.detail > 1) e.stopPropagation();
      }}
    >
      <StatusCard>
        <SwitchedOffStatus />
      </StatusCard>
      <ScreensSaidNotice
        onChange={
          onOpenScreens
            ? (displayId) => {
                focusDisplay(displayId);
                onOpenScreens();
              }
            : null
        }
      />
      <StatusCard hall>
        <NodeWarnings />
      </StatusCard>
      <StatusCard>
        <BackupWarning />
      </StatusCard>
      <StatusCard>
        <UpdateStatus />
      </StatusCard>
      <StatusCard>
        <LinkStatus platform={platform} />
      </StatusCard>
      <MutedStatus />
      <div aria-live="polite" className="flex w-full flex-col items-end">
        <StatusCard>
          <LinkConversionStatus />
        </StatusCard>
        <StatusCard>
          <ImportStatus />
        </StatusCard>
        <StatusCard>
          <SaveStatus platform={platform} />
        </StatusCard>
        <StatusCard>
          <CombineStatus />
        </StatusCard>
        <StatusCard>
          <TaskStatus />
        </StatusCard>
      </div>
    </div>
  );
}

/**
 * One card's ground: the notices' own, so its words read over what is under it, 4 px above it as theirs (no gap in the
 * stack: the places that are always there to be read out, empty, would take it); nothing drawn when it is empty.
 * A card of several items (Audience off and Stage off, each with Turn on: 330 px in one row) wraps them onto lines of
 * their own, at the cards' right edge, rather than running past the LIVE column: alpha.29's arrangements make LIVE
 * 250-340 px wide (BUILD-SPEC), so Console's cards had 274 px at 1024 and 314 px from 1280. One item never wraps.
 */
function StatusCard({ children, hall }: { children: ReactNode; hall?: boolean }) {
  return (
    <div
      data-notice-card=""
      // About the hall itself, and said nowhere else in the window: no message ever covers it (notice-place.ts).
      data-hall31={hall ? '' : undefined}
      className="pointer-events-auto mt-1 flex max-w-full min-w-0 flex-wrap items-center justify-end gap-1.5 rounded-md border border-line/60 bg-panel-3/90 p-0.5 text-xs text-fg empty:hidden"
    >
      {children}
    </div>
  );
}

function LinkConversionStatus() {
  useEffect(connectConversions, []);
  const job = useConvert((state) =>
    state.jobs.find((entry) => entry.maxHeight !== undefined && jobBusy(entry)),
  );
  if (!job) return null;
  const text = `${job.name} · ${job.note ?? convertingWords(job)}`;
  return (
    <div data-testid="link-conversion-status" className="flex min-w-0 items-center gap-1.5">
      <Truncate text={text} />
      <Button
        size="sm"
        className="h-6! shrink-0"
        aria-label={`Stop converting ${job.name}`}
        onClick={() => void cancelLinkConversion(job.id)}
      >
        Stop
      </Button>
    </div>
  );
}

/**
 * Things to tell the operator (a restore, saved diagnostics, a command that failed, a file played at the even
 * loudness): small and see-through, in the window's bottom-right corner, just above the bars at its foot (the owner,
 * 11 Nov 2026; until then a card in the window's flow, Sessions 31–36, A9). Nothing moves as one comes and goes, and
 * it is never in the way: it stands in a place of its own under LIVE (notice-place.ts), taking its room from what
 * scrolls under the LIVE block, so no control is ever under it (floating over the column, a long one had covered the
 * levels' Sound on and Audio's buttons): Pro Mode's arranged LIVE column below its fixed LIVE, outside the tools'
 * scroller (ArrangementNotices.tsx, since alpha.29), Simple Mode's live column at its foot (LiveColumn.tsx, since
 * alpha.21). A click on its card reaches what is under it, only its buttons take one. With no place (the practice
 * show), it floats in the corner over the window as before, a control the keyboard is on staying in sight through it
 * (WCAG 2.4.11).
 */
/**
 * The area's 8 px under its last card in the live column's foot, only while a card shows: with none it takes no height,
 * so the column's room is as it was when the area drew nothing (LiveColumn.tsx measures the foot).
 */
const SPACED = '[&:has([data-notice-card]:not(:empty))]:pb-2';

export function NoticeArea({
  platform,
  onOpenScreens,
}: {
  platform: string;
  /** Null in Simple Mode, where the screens cannot be set up. */
  onOpenScreens: (() => void) | null;
}) {
  const notice = useNotice((s) => s.text);
  const imports = useImportNotices((s) => s.notices);
  const canFindMissing = useMode((s) => s.mode === 'pro');
  const place = useNoticePlace((s) => s.place);
  const shown = imports.slice(0, 4);
  const more = imports.length - shown.length;
  const [waiting, setWaiting] = useState(0);
  const stack = useCallback(
    (area: HTMLElement | null) => (area ? stackNotices31(area, setWaiting) : undefined),
    [],
  );
  // The status cards last, at the place's end, which it keeps in sight as it scrolls (LiveColumn.tsx, and
  // ArrangementNotices.tsx's reversed column): what they say was always in sight in the status bar, and a long notice
  // over them (a backup's folder) never hides a warning's OK (scheduled-backups :210); as a notice comes and goes over
  // them, they stay where they are.
  const cards = (
    <>
      {shown.length > 0 && (
        // No box of its own: each line is a card of the notices' one stack (motion/notices/notice-stack.ts).
        <div data-testid="import-notice-stack" className="contents">
          {more > 0 && (
            <div
              data-notice-card=""
              data-more31={more}
              className="mt-1 flex items-center gap-2 rounded-md bg-panel-3/75 px-2 py-1 text-xs text-fg"
            >
              <span>{plural(more, 'more import notice')}</span>
              <Button size="sm" className="pointer-events-auto h-6!" onClick={dismissAllImportNotices}>
                Dismiss all
              </Button>
            </div>
          )}
          {shown.map((item) => (
            <ImportNoticeLine key={item.id} item={item} canFindMissing={canFindMissing} />
          ))}
        </div>
      )}
      {notice && <NoticeCard key={notice} notice={notice} canShowMedia={canFindMissing} />}
      <StreamCompletionNotice30 />
      {waiting > 0 && <NoticeMore31 waiting={waiting} />}
      <StatusCards platform={platform} onOpenScreens={onOpenScreens} pro={canFindMissing} />
    </>
  );
  if (place)
    return createPortal(
      <div
        ref={stack}
        className={cx('pointer-events-none flex flex-col items-end px-3', SPACED)}
        data-testid="notice-area"
      >
        {cards}
      </div>,
      place,
    );
  return (
    // An anchor with no height on the bars' top edge: the notices stand over the bottom of the window.
    <div className="relative z-30 h-0 shrink-0">
      <div
        ref={stack}
        className="pointer-events-none absolute right-3 bottom-2 flex w-[min(38rem,calc(100vw-1.5rem))] flex-col items-end"
        data-testid="notice-area"
      >
        {cards}
      </div>
    </div>
  );
}

function NoticeCard({ notice, canShowMedia }: { notice: string; canShowMedia: boolean }) {
  const work = useWorkProps30('notice-export');
  const ref = useLeaving<HTMLDivElement>('notice');
  const arriving = useArrival('notice');
  useNoticeArrival31(ref);
  // Work that ended well has its tick (motion/answers/answers.ts), in the notice's own mark.
  const Mark = endedWell31(notice) ? CircleCheck : Info;
  // A new video in Media (alpha.22: a row's trimmed video): Show in Media, in Pro Mode, whose library has Media.
  const media = useNotice((s) => (s.media?.text === notice ? s.media.mediaId : null));
  const own = useNotice((s) => (s.undo?.text === notice ? s.undo : null));
  const undo = own?.run;
  // Its words on the whole text-xs line, 16 px, never leading-snug: 1.375 times the font size gave 16.5 px lines (P4,
  // 13 Dec: operator-fit's notices at their most, a Dismiss cut by Windows' whole-pixel scrolling; GA28b: a25-ui3-followups
  // :699 on CI's Mac VM and Windows, which draw a device pixel to a CSS pixel and scroll in whole pixels: a long
  // notice's lines sat on half pixels in LIVE's notices, so its first words could never be scrolled whole into sight).
  return (
    <div
      ref={ref}
      role="alert"
      data-testid="operator-notice"
      data-motion={arriving}
      data-notice-card=""
      className="pointer-events-none mt-1 flex max-w-[min(22rem,100%)] items-start gap-1.5 rounded-md border border-line/60 border-l-2 border-l-accent bg-panel-3/75 px-2 py-1.5 text-xs leading-(--text-xs--line-height) text-fg"
    >
      <Mark size={13} aria-hidden="true" className="mt-px shrink-0 text-accent" />
      <p className="min-w-0 flex-1 break-words">{notice}</p>
      {media !== null && canShowMedia && (
        <button
          type="button"
          onClick={() => {
            void showInMedia(media);
          }}
          className="pointer-events-auto -my-1 inline-flex min-h-6 shrink-0 items-center rounded-sm px-1 text-xs text-fg underline hover:bg-panel-3"
        >
          Show in Media
        </button>
      )}
      {/* Its file copied where the operator chooses (the owner's "export button as well to download"). */}
      {media !== null && (
        <Button
          {...work}
          variant="ghost"
          size="xs"
          onClick={() => {
            void exportMedia(media, 'notice-export');
          }}
          className="pointer-events-auto -my-1 inline-flex min-h-6 shrink-0 items-center rounded-sm px-1 text-xs text-fg underline hover:bg-panel-3"
        >
          Export…
        </Button>
      )}
      {undo && (
        <button
          type="button"
          onClick={() => {
            useNotice.setState({ text: null, undo: null });
            undo();
          }}
          className="pointer-events-auto -my-1 inline-flex min-h-6 shrink-0 items-center rounded-sm px-1 text-xs text-fg underline hover:bg-panel-3"
        >
          Undo
        </button>
      )}
      {/* Report a Problem with this notice's words and the feature they name (x49, Q60-38). */}
      {!own && (
        <button
          type="button"
          onClick={() => {
            void showReport({ notice });
          }}
          // 24 px tall, as every target, and no wider, so the card's words wrap as before (alpha.21: the 16 px link failed
          // the target-size check once the live column's Audio buttons came under the notice; 4 px wider, the words
          // wrapped a line more on a Mac and the card covered the levels' Sound on).
          className="pointer-events-auto -my-1 inline-flex min-h-6 shrink-0 items-center rounded-sm px-1 text-xs text-muted underline hover:bg-panel-3 hover:text-fg"
        >
          Report this…
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          useNotice.setState({ text: null });
        }}
        data-key31="quiet"
        className="pointer-events-auto -my-1 -mr-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm hover:bg-panel-3"
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * The version is in About alone since alpha.28.1 (help/AboutDialog.tsx; the owner's "also remove this line from bottom").
 * Here, never seen nor read out (hidden), is the line the main process told this window, so its self-test
 * (main/app/selftest/selftest.ts) and the end-to-end tests (operatorReady) still know the window is up and listening.
 */
export function AppInfoMark({ info }: { info: AppInfo | null }) {
  return (
    <span hidden data-testid="app-info">
      {info ? describeAppInfo(info) : ''}
    </span>
  );
}
