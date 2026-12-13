import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react';
import type { PanelHelpId } from '../../../shared/panel-help';
import { useWhatIsThis } from '../help/WhatIsThis';
import type { DataAttributes } from './cx';
import { cx } from './cx';
import type { FoldMove } from './fold';
import { pressFold, whenArrived } from './fold';
import type { Icon } from './icons';
import { ChevronRight } from './icons';
import { openAsks } from './open-asks';
import type { Keep } from './persist';
import { usePersistentState } from './persist';
import type { ToolBodyPermit, ToolDisclosure, ToolRootRegistration } from './tool-disclosure';
import { useToolDisclosure, useToolFoldOwner } from './tool-disclosure';

/*
 * Headings are drawn in capitals (text-transform), and Chromium names a thing by the words as drawn: a screen reader
 * was given "AUDIO", "STAGE SCREEN" (lead 2's item 38, alpha.24; the joined tree's hands-on, access row 32). So each
 * heading, its fold button and its section are named in the heading's own words (aria-label), its badge's words still
 * part of the name (aria-labelledby: the thing itself, then the badge). Playwright's names never apply text-transform:
 * tests/e2e/live-sections.spec.ts reads Chromium's own tree.
 */

/**
 * A panel's heading and a section title, one class for both (alpha.28 UI pass, ui29 audit TL3: Audio's group heading was
 * bigger and darker than every other tool's). Every one also carries `data-section-title`, the hook each Layout styles
 * (data-layout; audit X3): the tools' headings are h2, the columns' h3 and Appearance's h4, so no tag can name them all.
 */
export const PANEL_HEADING = 'text-2xs font-bold tracking-wider text-heading uppercase';

/**
 * The open tool's own header in the drawer (alpha.28 UI pass, ui29 audit TL1): its button in the Tools grid already says
 * its name, with the gold bar, so the header is an action strip: the fold button as its chevron alone (its name kept for a
 * screen reader), then its ? and actions at the end, on one line (TL2: nothing wraps under a title).
 */
const TOOL_STRIP = 'flex min-h-8 shrink-0 items-center gap-1 py-0.5 pr-3 pl-2';
/**
 * The strip's heading holds only its fold button, so it never gives way: where the strip is short (CI Windows' 10 px
 * scrollbars, LIVE's kept gutter, live-rest's and the drawer's own, beside a live column at its least: rehearsal 2's
 * operator-fit:293, Timers' fold button left 10.5 px under its ?), its actions give way instead (STRIP_ACTIONS).
 */
const STRIP_HEADING = 'mr-auto shrink-0';
/**
 * A panel's actions in the strip: on its one line while they fit, and narrower than all of them, onto a second line at
 * the strip's end, every word kept (TL2's strip still never wraps: nothing goes under a title, and it shows none).
 */
const STRIP_ACTIONS = 'flex min-w-0 flex-wrap items-center justify-end gap-1';
/** The strip's fold button: the chevron, 24 px square at least (WCAG 2.5.8), answering the pointer as a ghost button. */
const STRIP_TOGGLE =
  'flex h-6 min-w-6 items-center justify-center gap-1 rounded-sm px-0.5 tracking-wider text-muted uppercase transition-colors hover:bg-(--d-hover) hover:text-fg';

// A small heading over a part of a panel, in a file of its own so that the slide editor's window draws it without
// Panel's help (help/WhatIsThis reaches the bridge's manual, which the editor's page has no grant for: page-groups).
export { SectionTitle } from './SectionTitle';

/** Insides not there to watch (never while opening): nothing arrives, so how they arrived is forgotten at once. */
const NOTHING_ARRIVING = { getAnimations: () => [] };

/**
 * A section under LIVE (alpha.22; the owner: "by default it should be collapsed, we can uncollapse it when we want"):
 * folded at each start, and kept as the operator leaves it while Drashti runs.
 */
export const LIVE_SECTION = { collapsible: true, defaultOpen: false, keep: 'run' } as const;

/** A rail selection prepares one matched root before exposing its body or any body-owned portal. */
function usePreparedToolRoot(
  remember: string | undefined,
  kind: ToolDisclosure['rootKind'],
  sectionRef: RefObject<HTMLElement | null>,
  bodyId: string,
  setOpening: Dispatch<SetStateAction<FoldMove | null>>,
  setTurnedTo: Dispatch<SetStateAction<boolean | null>>,
) {
  const disclosure = useToolDisclosure(remember, kind);
  const registerRoot = disclosure?.registerRoot;
  const [registration, setRegistration] = useState<ToolRootRegistration | null>(null);
  const [permit, setPermit] = useState<ToolBodyPermit | null>(null);
  const pressed = useRef<{ owner: ToolRootRegistration; sequence: number } | null>(null);
  const attached = useRef<ToolRootRegistration | null>(null);
  const bindSection = useCallback(
    (node: HTMLElement | null) => {
      sectionRef.current = node;
      if (!registerRoot || !node) return;
      const owner = registerRoot(node);
      attached.current = owner;
      setRegistration(owner);
      return () => {
        if (attached.current === owner) {
          attached.current = null;
          sectionRef.current = null;
        }
        owner.dispose();
      };
    },
    [registerRoot, sectionRef],
  );
  const open = disclosure?.open;
  const intent = disclosure?.intent;
  useLayoutEffect(() => {
    if (!registration || open === undefined) return;
    const prepared = open ? registration.prepare(intent ?? null) : null;
    if (
      prepared &&
      intent?.cause === 'rail' &&
      (pressed.current?.owner !== registration || pressed.current.sequence !== intent.sequence)
    ) {
      const root = sectionRef.current;
      const button = root?.querySelector<HTMLButtonElement>(`[data-testid="group-${remember}-toggle"]`);
      if (button?.closest('section') !== root)
        throw new Error('An admitted tool must prepare its own mounted header before its body.');
      pressed.current = { owner: registration, sequence: intent.sequence };
      const move = pressFold(button, true, bodyId, registration.motion);
      if (!registration.current()) return;
      setOpening(move);
      setTurnedTo(move === null ? null : true);
    }
    setPermit(prepared);
  }, [registration, open, intent, sectionRef, bodyId, remember, setOpening, setTurnedTo]);
  return {
    disclosure,
    registration,
    bindSection,
    prepared: disclosure !== null && disclosure.open && registration?.owns(permit) === true,
  };
}

/**
 * A panel with a header: its title (a heading, which also names the region),
 * an icon, "What is this?" (its words in shared/panel-help.ts) and actions on
 * the right. A collapsible panel folds away to its header, and remembers that
 * when `remember` names it: on this computer, or while Drashti runs (`keep`).
 */
export function Panel({
  title,
  icon: IconShape,
  help: topic,
  actions,
  badge,
  openAsked = 0,
  collapsible = false,
  remember,
  defaultOpen = true,
  keep = 'computer',
  className,
  bodyClassName,
  children,
  nested = false,
  ...data
}: {
  title: string;
  icon?: Icon;
  /** "What is this?": which words of shared/panel-help.ts it opens (every operator panel has some). */
  help?: PanelHelpId;
  actions?: ReactNode;
  /**
   * A small count beside the title, folded or not (alpha.23: the chat's new messages), part of its name for a screen
   * reader (the toggle's, when it folds).
   */
  badge?: ReactNode;
  /**
   * Asks to unfold it, without moving the keyboard's focus (a chat popup's click), counted: only one made after it
   * mounted unfolds it, once (open-asks.ts).
   */
  openAsked?: number;
  collapsible?: boolean;
  /** A name to remember whether it is folded (per computer, or while Drashti runs: `keep`). */
  remember?: string;
  defaultOpen?: boolean;
  /** How long whether it is folded is remembered. */
  keep?: Keep;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
  /** Inside a PanelGroup (Session 26a): a sub-heading, set in under the group's. */
  nested?: boolean;
} & DataAttributes) {
  const id = useId();
  const section = useRef<HTMLElement>(null);
  // Opened by its button, its insides arrive: Calm's fade or Lively's unroll (alpha.24, ui/fold.ts; data-fold).
  const [opening, setOpening] = useState<FoldMove | null>(null);
  // The chevron turns only into the state its button's press set moving (the release lead's review, S3).
  const [turnedTo, setTurnedTo] = useState<boolean | null>(null);
  const { disclosure, prepared, registration, bindSection } = usePreparedToolRoot(
    remember,
    'panel',
    section,
    `${id}-body`,
    setOpening,
    setTurnedTo,
  );
  const foldOwnerFor = useToolFoldOwner();
  // Once the insides have arrived, how they arrived is forgotten: a change of motion later never plays it again
  // (lead 2's hands-on pass, problem 4: Off, then Calm, faded an open section's insides in with no press); since lead
  // 2's item 8 as soon as their arrival ends or is stopped, not only 0.45 s on (ui/fold.ts, whenArrived).
  const insides = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (opening === null || (disclosure !== null && !prepared)) return;
    return whenArrived(insides.current ?? NOTHING_ARRIVING, () => {
      setOpening(null);
    });
  }, [opening, disclosure, prepared]);
  const [open, setOpen] = usePersistentState<boolean>(
    remember ? `panel.${remember}.open` : null,
    defaultOpen,
    (v): v is boolean => typeof v === 'boolean',
    keep,
  );
  // The asks standing as it mounts are old: mounted again, it stays as the operator left it.
  const [asks] = useState(() => openAsks(openAsked));
  const askSource = useRef<ReturnType<ToolDisclosure['createOpenAskSource']> | null>(null);
  const createAskSource = disclosure?.createOpenAskSource;
  useLayoutEffect(() => {
    if (!createAskSource || !registration) return;
    const source = createAskSource(openAsked, registration);
    askSource.current = source;
    return () => {
      if (askSource.current === source) askSource.current = null;
      source.dispose();
    };
    // A mode/root mount renews the high-water baseline; ordinary requests do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createAskSource, registration]);
  useEffect(() => {
    if (disclosure) {
      askSource.current?.take(openAsked);
      return;
    }
    if (!asks.take(openAsked)) return;
    setOpen(true);
    const frame = requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [asks, openAsked, setOpen, disclosure]);
  const expanded = disclosure ? disclosure.open : open;
  const shown = disclosure ? prepared : !collapsible || open;
  // In the drawer (a tool's own panel), the header is an action strip: its name is the open button's above (TL1).
  const strip = disclosure !== null && collapsible;
  // The ?'s room held with Help off, so its heading never wraps differently as Help comes and goes (help/WhatIsThis).
  const help = useWhatIsThis(topic ?? null, { keepRoom: true, active: disclosure ? shown : true });
  // Named in the heading's own words, never its capitals; a badge's words after them (lead 2's item 38).
  const badged = badge !== undefined && badge !== null && badge !== false && badge !== '';
  const named = collapsible ? `${id}-toggle` : `${id}-title`;
  const badgeShown = badged && (
    <span id={`${id}-badge`} className="flex shrink-0 items-center">
      {badge}
    </span>
  );
  const heading = strip ? (
    // Its name is the fold button's own (its aria-label, below), never a hidden span's words: unseen, they are still laid
    // out, a line from the chevron's middle across the ? and the actions beside it (GA28c's small-window :75: Chat's,
    // Timers' and Lower Thirds' strips, whose actions leave the ? next to the chevron, as the tools' box scrolls them in
    // its frame). A badge still seen (Chat's new messages, Picture in Picture's On).
    badgeShown
  ) : (
    <span className="flex min-w-0 items-center gap-1.5">
      {IconShape && <IconShape size={14} aria-hidden="true" className="shrink-0 text-heading" />}
      <span className="truncate">{title}</span>
      {badgeShown}
    </span>
  );
  return (
    <section
      ref={bindSection}
      aria-labelledby={badged ? `${id}-title ${id}-badge` : `${id}-title`}
      className={cx('flex min-h-0 flex-col', className)}
      {...data}
    >
      {/* A title strip (Session 44: the appearance's, data-strip), but not a panel's set in under a group's. */}
      <header
        className={
          strip
            ? TOOL_STRIP
            : cx('flex min-h-9 shrink-0 flex-wrap items-center gap-1 py-1 pr-3', nested ? 'pl-6' : 'pl-3')
        }
        data-strip={nested ? undefined : ''}
        data-tool-strip={strip ? '' : undefined}
      >
        <Heading
          level={nested ? 3 : 2}
          id={`${id}-title`}
          label={collapsible ? undefined : title}
          labelledBy={!collapsible && badged ? `${named} ${id}-badge` : undefined}
          className={cx(strip ? STRIP_HEADING : 'min-w-0 flex-1 basis-40', PANEL_HEADING)}
        >
          {collapsible ? (
            <button
              type="button"
              id={named}
              aria-label={title}
              aria-labelledby={badged ? `${named} ${id}-badge` : undefined}
              aria-expanded={expanded}
              // Only while the body is there to point at (axe: aria-controls must name an element).
              aria-controls={shown ? `${id}-body` : undefined}
              data-testid={remember ? `group-${remember}-toggle` : undefined}
              onClick={(e) => {
                const owner = foldOwnerFor?.(e.currentTarget);
                if (owner === null || (disclosure && (!owner || !registration?.current()))) return;
                const move = owner
                  ? pressFold(e.currentTarget, !expanded, `${id}-body`, owner)
                  : pressFold(e.currentTarget, !expanded, `${id}-body`);
                setOpening(expanded ? null : move);
                setTurnedTo(move === null ? null : !expanded);
                if (disclosure && registration) disclosure.requestOpen(!expanded, 'header', registration);
                else setOpen(!expanded);
              }}
              // 24 px tall at least (WCAG 2.5.8): What is this? sits beside it.
              className={
                strip
                  ? STRIP_TOGGLE
                  : '-ml-1 flex min-h-6 max-w-full min-w-0 items-center gap-0.5 rounded-sm px-1 py-0.5 tracking-wider uppercase hover:text-fg'
              }
            >
              {/* It turns as the section folds and unfolds (ui/motion.css). */}
              <FoldChevron open={expanded} turning={turnedTo === expanded} />
              {heading}
            </button>
          ) : (
            heading
          )}
        </Heading>
        {help.button}
        {shown && actions && (
          <div className={strip ? STRIP_ACTIONS : 'ml-auto flex shrink-0 items-center gap-1'}>{actions}</div>
        )}
      </header>
      {shown && (
        <div
          ref={insides}
          id={`${id}-body`}
          data-tool-body={disclosure ? remember : undefined}
          data-fold={opening ?? undefined}
          data-lively={opening === 'lively' ? 'open' : undefined}
          className={cx('min-h-0 flex-1', bodyClassName)}
        >
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * A fold's chevron: pointing right while folded, turned down while open; `turning` while it turns into the state its
 * button's press set moving (ui/motion.css), otherwise it turns at once.
 */
function FoldChevron({ open, turning }: { open: boolean; turning: boolean }) {
  return (
    <ChevronRight
      size={14}
      aria-hidden="true"
      data-fold-chevron=""
      data-turning={turning ? '' : undefined}
      className={open ? 'rotate-90' : undefined}
    />
  );
}

/**
 * A heading of the level given (panels in a group are a level down), named `label` when it is given (a panel that does
 * not fold: its own words, lead 2's item 38) and then by `labelledBy`.
 */
function Heading({
  level,
  id,
  label,
  labelledBy,
  className,
  children,
}: {
  level: 2 | 3;
  id: string;
  label?: string;
  labelledBy?: string;
  className: string;
  children: ReactNode;
}) {
  return level === 2 ? (
    <h2
      id={id}
      aria-label={label}
      aria-labelledby={labelledBy}
      data-section-title=""
      data-panel-heading=""
      className={className}
    >
      {children}
    </h2>
  ) : (
    <h3
      id={id}
      aria-label={label}
      aria-labelledby={labelledBy}
      data-section-title=""
      data-panel-heading=""
      className={className}
    >
      {children}
    </h3>
  );
}

/**
 * Panels together under one heading (Session 26a: Audio holds Music, and its lists since Session 55). It folds as a
 * panel does, and remembers it.
 */
export function PanelGroup({
  title,
  icon: IconShape,
  remember,
  defaultOpen = true,
  keep = 'computer',
  help: topic,
  actions,
  children,
  ...data
}: {
  title: string;
  icon?: Icon;
  /** A name to remember whether it is folded (per computer, or while Drashti runs: `keep`). */
  remember: string;
  defaultOpen?: boolean;
  /** How long whether it is folded is remembered. */
  keep?: Keep;
  /** Its "What is this?" words (Sessions 31–36), as a panel's: shared/panel-help.ts. */
  help?: PanelHelpId;
  /** Buttons at the end of its heading (Session 44: Audio's +). */
  actions?: ReactNode;
  children: ReactNode;
} & DataAttributes) {
  const id = useId();
  const section = useRef<HTMLElement>(null);
  // The ?'s room held with Help off, so its heading never wraps differently as Help comes and goes (help/WhatIsThis).
  // Opened by its button, its insides arrive: Calm's fade or Lively's unroll (alpha.24, ui/fold.ts; data-fold).
  const [opening, setOpening] = useState<FoldMove | null>(null);
  // The chevron turns only into the state its button's press set moving (the release lead's review, S3).
  const [turnedTo, setTurnedTo] = useState<boolean | null>(null);
  const { disclosure, prepared, registration, bindSection } = usePreparedToolRoot(
    remember,
    'group',
    section,
    `${id}-body`,
    setOpening,
    setTurnedTo,
  );
  const foldOwnerFor = useToolFoldOwner();
  // Once the insides have arrived, how they arrived is forgotten: a change of motion later never plays it again
  // (lead 2's hands-on pass, problem 4: Off, then Calm, faded an open section's insides in with no press); since lead
  // 2's item 8 as soon as their arrival ends or is stopped, not only 0.45 s on (ui/fold.ts, whenArrived).
  const insides = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (opening === null || (disclosure !== null && !prepared)) return;
    return whenArrived(insides.current ?? NOTHING_ARRIVING, () => {
      setOpening(null);
    });
  }, [opening, disclosure, prepared]);
  const [open, setOpen] = usePersistentState<boolean>(
    `group.${remember}.open`,
    defaultOpen,
    (v): v is boolean => typeof v === 'boolean',
    keep,
  );
  const expanded = disclosure ? disclosure.open : open;
  const shown = disclosure ? prepared : open;
  // In the drawer (Audio, a tool), the header is an action strip, as a panel's (TL1).
  const strip = disclosure !== null;
  const help = useWhatIsThis(topic ?? null, { keepRoom: true, active: disclosure ? shown : true });
  return (
    <section ref={bindSection} aria-labelledby={`${id}-title`} className="flex min-h-0 flex-col" {...data}>
      <header
        className={strip ? TOOL_STRIP : 'flex min-h-9 shrink-0 flex-wrap items-center gap-1 px-3 py-1'}
        data-strip=""
        data-tool-strip={strip ? '' : undefined}
      >
        <h2
          id={`${id}-title`}
          data-section-title=""
          data-panel-heading=""
          className={cx(strip ? STRIP_HEADING : 'min-w-0 flex-1 basis-40', PANEL_HEADING)}
        >
          <button
            type="button"
            // Named in its own words, never the capitals it is drawn in (lead 2's item 38).
            aria-label={title}
            aria-expanded={expanded}
            aria-controls={shown ? `${id}-body` : undefined}
            data-testid={`group-${remember}-toggle`}
            onClick={(e) => {
              const owner = foldOwnerFor?.(e.currentTarget);
              if (owner === null || (disclosure && (!owner || !registration?.current()))) return;
              const move = owner
                ? pressFold(e.currentTarget, !expanded, `${id}-body`, owner)
                : pressFold(e.currentTarget, !expanded, `${id}-body`);
              setOpening(expanded ? null : move);
              setTurnedTo(move === null ? null : !expanded);
              if (disclosure && registration) disclosure.requestOpen(!expanded, 'header', registration);
              else setOpen(!expanded);
            }}
            className={
              strip
                ? STRIP_TOGGLE
                : '-ml-1 flex min-h-6 max-w-full min-w-0 items-center gap-0.5 rounded-sm px-1 py-0.5 tracking-wider uppercase hover:text-fg'
            }
          >
            <FoldChevron open={expanded} turning={turnedTo === expanded} />
            {/* In the strip, its name is its aria-label alone (the open button above says it, TL1), never a hidden span's
                words laid out across the ? and the actions beside it (Panel's strip above). */}
            {!strip && (
              <span className="flex min-w-0 items-center gap-1.5">
                {IconShape && <IconShape size={14} aria-hidden="true" className="shrink-0 text-heading" />}
                <span className="truncate">{title}</span>
              </span>
            )}
          </button>
        </h2>
        {help.button}
        {(!disclosure || shown) && actions}
      </header>
      {shown && (
        <div
          ref={insides}
          id={`${id}-body`}
          data-tool-body={disclosure ? remember : undefined}
          data-fold={opening ?? undefined}
          data-lively={opening === 'lively' ? 'open' : undefined}
          className="divide-y divide-line"
        >
          {children}
        </div>
      )}
    </section>
  );
}
