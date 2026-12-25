import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { beforeChosenChange, useSimpleFeatures } from '../../simple/simple-features-store';
import { dialogModalBoundary } from '../../ui/dialogs/Dialog';
import type {
  ToolDisclosure,
  ToolNavigationBoundary,
  ToolRootRegistration,
} from '../../ui/panels/tool-disclosure';
import {
  createToolNavigationRegistry,
  createToolRootRegistration,
  ToolDisclosureContext,
} from '../../ui/panels/tool-disclosure';
import { isKeyboardFocused } from '../layout/focus-origin';
import { useLiveStanding } from '../live/live-standing';
import { TOOL_BY_ID } from '../live/live-tools';
import { beforeModeChange } from '../top-bar/mode-store';
import { foldTool31 } from '../../motion/showpieces/pour';
import type { ToolDockStatus as Status } from './tool-dock-status';
import { eligibleToolIds, toolNeedingFocusRecovery } from './tool-dock-state';
import type { ToolDockMode, ToolFocusOwner, ToolId } from './tool-dock-state';
import type { ToolDockSnapshot, ToolDockStore } from './tool-dock-store';
import { toolDockStore } from './tool-dock-store';
import { ToolStatusRegion } from './ToolDockStatus';
import { ToolRail } from './ToolRail';
import { ArrangementNotices } from '../layout/ArrangementNotices';
import '../layout/columns/arrangement-live.css';
import type { ToolDockNavigation, ToolDockNavigationProps } from './tool-dock-navigation';
import type { ToolDockLayout, ToolDockLayoutParts } from './tool-dock-layout';
import {
  followOpenTool,
  holdOpenTool31,
  revealFocusedField,
  revealOpenTool,
  revealToolUse31,
  revealWholePart,
  seesToolUse31,
  TOOL_DRAWER_INSET,
  TOOL_PANEL_ROW,
} from './tool-accordion';
// The tools' own drawing (alpha.28, ui29 P5), never their boxes.
import '../../tools/layout-tools.css';
import { OnScreenList } from '../live/OnScreenList';

type NavigationListener = (reason: ToolNavigationBoundary) => void;

export interface ToolModalBoundary {
  hasModal(): boolean;
  /** Notify only after normal modal focus-trap cleanup, never merely on removal of the dialog DOM. */
  afterModalFocusReturn(listener: () => void): () => void;
}

/**
 * The empty drawer's line, under the labelled tools since alpha.28's UI (Direction A; it was level with the icon rail's
 * first row). A least height, never a fixed one: in larger text the words still wrap below.
 */
export const EMPTY_LINE = 'mt-1 flex min-h-8 items-center px-3 text-xs text-muted';

/**
 * The tool drawer's name as a Tab stop of its own, while LIVE stands (it is the box that scrolls then): the open
 * tool's, or "No tool open" with its line alone in it; null, not standing (it does not scroll), it is no stop.
 */
export function drawerStopName(standing: boolean, selected: ToolId | null): string | null {
  if (!standing) return null;
  return selected === null ? 'No tool open' : TOOL_BY_ID[selected].name;
}

/**
 * Once what an opened tool holds is in the page, in the same task and before any frame: Panel brings it in a render of
 * its own, right after this one. Measured before that, the page was styled and laid out twice for each opening.
 */
function onceInside(measure: () => () => void): () => void {
  let stop: (() => void) | null = null;
  let wanted = true;
  queueMicrotask(() => {
    if (wanted) stop = measure();
  });
  return () => {
    wanted = false;
    stop?.();
  };
}

/**
 * Foundation host only. App/Simple/Panel wiring and canonical-store facts have separate release gates.
 * Supplied roots stay keyed/mounted; the matched-root protocol gates their actual bodies and portals.
 */
export function ToolDock({
  renderTool,
  renderSlots,
  mode,
  statuses,
  openWindow,
  controller = toolDockStore,
  modalBoundary = dialogModalBoundary,
  navigation: renderNavigation,
  layout: renderLayout,
}: {
  /** One optional navigation renderer/portal, using this dock's canonical controller callbacks. */
  navigation?: ToolDockNavigation;
  /** Place this dock's original parts in the controlled arrangement grid. */
  layout?: ToolDockLayout;
  renderTool?: (id: ToolId) => ReactNode;
  renderSlots?: (slot: (id: ToolId, child: ReactNode) => ReactNode) => ReactNode;
  mode?: ToolDockMode;
  statuses?: readonly Status[];
  /** Application-owned native tool activation; true means the dock drawer must close. */
  openWindow?: (id: ToolId) => boolean;
  controller?: ToolDockStore;
  /** The dialog lifecycle owner must supply this before shared production wiring can be released. */
  modalBoundary?: ToolModalBoundary;
}) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const { state } = snapshot;
  const wantedMode = mode ?? state.mode;
  const eligible = eligibleToolIds(state);
  const selected = state.selected[state.mode];
  const root = useRef<HTMLDivElement>(null);
  const panelScroller = useRef<HTMLDivElement>(null);
  const arranged = renderNavigation !== undefined || renderLayout !== undefined;
  const slots = useRef(new Map<ToolId, HTMLDivElement>());
  const triggers = useRef(new Map<ToolId, HTMLButtonElement>());
  const ownedPortalFocus = useRef(new Map<ToolId, HTMLElement>());
  const modalOwner = useRef(modalBoundary);
  const [navigation] = useState(createToolNavigationRegistry);
  const lastHeaderClosedRoot = useRef<ToolId | null>(null);
  // LiveColumn's verdict, in the render that makes it, so the dock never lays out for the other one (live-standing.ts).
  const standing = useLiveStanding();
  // Standing, the drawer is the box that scrolls, and always a Tab stop of its own, named, from the render that makes
  // it so: what it holds may have no stop of its own (no tool open, its line alone, or a part with none), and a box
  // that scrolls with nothing to focus is one no key can reach (axe's scrollable-region-focusable, B's gate and A's
  // trials on the Mac at 1024 × 645). Measuring whether it scrolls and what it holds lost a race on CI's Mac (alpha.27,
  // a-drawerfocus): this asks nothing of the page, so the stop is there whenever it can scroll.
  const drawerName = drawerStopName(arranged || standing, selected);
  const chosen = useSimpleFeatures((s) => s.chosen);
  // The open tool stays where it is drawn as LIVE over it takes or gives back room (tool-accordion.ts holdOpenTool31).
  // Before the follow below, which brings the tool into view from where this has it.
  const held = useRef<ReturnType<typeof holdOpenTool31> | null>(null);
  useLayoutEffect(() => {
    const box = panelScroller.current;
    const panel = selected === null ? null : slots.current.get(selected);
    const drawer = panel?.parentElement;
    if (!arranged || !box || !panel || !drawer) return;
    return onceInside(() => {
      const hold = holdOpenTool31(box, drawer, panel);
      held.current = hold;
      return () => {
        held.current = null;
        hold.stop();
      };
    });
  }, [arranged, selected, state.mode]);
  // A tool opened in this mode comes into view with its button, its panel right under it (the owner, 11 Dec 2026:
  // "Right under its button"; tool-accordion.ts): now, in the next frame (LIVE may stand or give way as it opens, and
  // what scrolls with it), and once its opening motion ends. A mode's change opens nothing to bring into view.
  const shown = useRef({ mode: state.mode, selected });
  useLayoutEffect(() => {
    const last = shown.current;
    shown.current = { mode: state.mode, selected };
    if (selected === null || last.mode !== state.mode || last.selected === selected) return;
    const button = triggers.current.get(selected);
    const panel = slots.current.get(selected);
    if (!button || !panel) return;
    return onceInside(() => {
      let live = true;
      // Until the operator acts: after it, none of this opening's reveals comes (tool-accordion.ts followOpenTool).
      let acted = false;
      const reveal = () => {
        const now = controller.getSnapshot().state;
        if (live && !acted && now.selected[now.mode] === selected && button.isConnected && !panel.hidden) {
          if (arranged) {
            // LIVE over it took or gave back room, and it was held where it is drawn: nothing in it moves.
            if (held.current?.stands() && seesToolUse31(panel)) return;
            // Navigation may live in a different zone; only the tool body scrolls.
            held.current?.toTop();
          } else revealOpenTool(button, panel);
          // In a short window under a standing LIVE, then the part LIVE measures whole (Chat's newest messages).
          revealWholePart(panel);
          if (arranged) revealToolUse31(panel);
        }
      };
      reveal();
      const frame = requestAnimationFrame(reveal);
      const motions = panel
        .getAnimations({ subtree: true })
        .filter((motion) => motion.effect?.getComputedTiming().iterations !== Infinity);
      if (motions.length > 0) void Promise.allSettled(motions.map((motion) => motion.finished)).then(reveal);
      // And as it settles: what it holds can arrive after it opens (OSC's state, Chat's messages), until the operator
      // acts (tool-accordion.ts followOpenTool).
      const stop = followOpenTool(panel, reveal, window, () => {
        acted = true;
      });
      return () => {
        live = false;
        cancelAnimationFrame(frame);
        stop();
      };
    });
  }, [arranged, controller, selected, state.mode]);
  const prefix = useId();
  const bodyId = (id: ToolId) => `${prefix}-${id}`;
  const registerNavigation = useCallback(
    (id: ToolId, listener: NavigationListener) => navigation.register(id, listener),
    [navigation],
  );
  const registerSlot = useCallback((id: ToolId, node: HTMLDivElement | null) => {
    if (node) slots.current.set(id, node);
    else {
      slots.current.delete(id);
      ownedPortalFocus.current.delete(id);
    }
  }, []);
  const rememberPortal = useCallback((id: ToolId, node: HTMLElement) => {
    ownedPortalFocus.current.set(id, node);
  }, []);
  const finishModeFocus = useCallback(() => {
    const target = controller.resolveModeFocus();
    if (!target || modalOwner.current.hasModal()) return;
    const trigger = triggers.current.get(target.id);
    if (!trigger?.isConnected) return;
    trigger.focus({ preventScroll: true });
    if (trigger.ownerDocument.activeElement === trigger) controller.finishModeFocus(target.handoff);
  }, [controller]);

  useLayoutEffect(() => {
    const doc = root.current?.ownerDocument;
    if (!doc) return;
    const detach = controller.attach({
      hasModal: () => modalOwner.current.hasModal(),
      afterModalFocusReturn: (listener) => modalOwner.current.afterModalFocusReturn(listener),
      afterModalSettled: finishModeFocus,
      beforeChange: ({ previous, next, cause, willUnmount }) => {
        const old = previous.selected[previous.mode];
        const focused = doc.activeElement;
        const disappears =
          old !== null &&
          (next.mode !== previous.mode ||
            next.selected[next.mode] !== old ||
            !eligibleToolIds(next).includes(old));
        let focusedOwner: ToolFocusOwner | null = null;
        if (focused instanceof HTMLElement) {
          for (const id of eligibleToolIds(previous)) {
            if (slots.current.get(id)?.contains(focused)) focusedOwner = { id, kind: 'root' };
            else if (ownedPortalFocus.current.get(id) === focused) focusedOwner = { id, kind: 'portal' };
            else if (triggers.current.get(id) === focused) focusedOwner = { id, kind: 'trigger' };
            if (focusedOwner) break;
          }
        }
        const losingFocus = toolNeedingFocusRecovery(previous, next, focusedOwner);
        if (losingFocus) {
          const fallback = eligibleToolIds(next).includes(losingFocus) ? losingFocus : 'audio';
          if (willUnmount) controller.stageModeFocus(next.mode, fallback);
          const trigger = triggers.current.get(fallback);
          if (!trigger?.isConnected)
            throw new Error('The disappearing tool has no stable focus return target.');
          // An on-top trap keeps its normal focus owner until cleanup. The incoming dock receives this handoff.
          if (!willUnmount || !modalOwner.current.hasModal()) trigger.focus({ preventScroll: true });
          if ((!willUnmount || !modalOwner.current.hasModal()) && doc.activeElement !== trigger)
            throw new Error('The tool focus return target could not receive focus.');
        }
        if (cause === 'header' && old && next.selected[next.mode] === null)
          lastHeaderClosedRoot.current = old;
        const navigating = cause === 'rail' || cause === 'external' || cause === 'mode' || disappears;
        if (cause !== 'header' && navigating) {
          // Even when old is null: a prior header close may still own a fixed fold copy.
          // Only that outgoing root is addressed; another root/pop/dialog copy remains untouched.
          navigation.beforeNavigation(old ?? lastHeaderClosedRoot.current, cause);
          lastHeaderClosedRoot.current = null;
        }
        // Removed/mode-obsolete registrations lose their work before any matching DOM is hidden or replaced.
        for (const id of eligibleToolIds(previous)) {
          if (next.mode !== previous.mode || !eligibleToolIds(next).includes(id))
            navigation.beforeNavigation(id, cause === 'mode' ? 'mode' : 'availability');
        }
      },
    });
    return () => {
      navigation.dispose();
      lastHeaderClosedRoot.current = null;
      detach();
    };
  }, [controller, navigation, finishModeFocus]);

  useLayoutEffect(() => {
    if (controller === toolDockStore) controller.setChosen(useSimpleFeatures.getState().chosen);
    controller.setMode(wantedMode);
    return controller === toolDockStore
      ? beforeChosenChange((next) => controller.setChosen(next))
      : undefined;
  }, [controller, wantedMode]);

  useLayoutEffect(() => {
    if (controller !== toolDockStore) return;
    return beforeModeChange((next) => controller.prepareMode(next));
  }, [controller]);

  useLayoutEffect(() => {
    finishModeFocus();
  }, [finishModeFocus, snapshot.modeEpoch, wantedMode]);

  useLayoutEffect(() => {
    // Reconcile a value that arrived before this mount's synchronous pre-publication subscription.
    if (controller === toolDockStore) controller.setChosen(chosen);
  }, [controller, chosen]);

  useLayoutEffect(() => {
    if (modalOwner.current === modalBoundary) return;
    // The controller owns the real subscription and guards captured callbacks by its binding generation.
    // Changing only that subscription must not detach the dock or reset root/ask mount epochs.
    modalOwner.current = modalBoundary;
    controller.rebindModalBoundary();
  }, [controller, modalBoundary]);

  const navigationProps: ToolDockNavigationProps = {
    eligible,
    selected,
    statuses,
    roving: state.roving[state.mode],
    bodyId,
    onFocusTool: controller.focus,
    onSelect: (id) => {
      foldTool31();
      if (openWindow?.(id)) controller.request(null, 'rail');
      else controller.request(id, 'rail', true);
    },
    registerTrigger: (id, node) => {
      if (node) triggers.current.set(id, node);
      else triggers.current.delete(id);
    },
  };
  const drawer = (
    <div
      data-testid="tool-drawer"
      className={arranged ? 'min-w-0' : `${TOOL_DRAWER_INSET} min-w-0 ${TOOL_PANEL_ROW}`}
    >
      {(renderSlots ?? ((slot) => eligible.map((id) => slot(id, renderTool?.(id)))))((id, child) =>
        eligible.includes(id) ? (
          <ToolSlot
            key={id}
            id={id}
            bodyId={bodyId(id)}
            snapshot={snapshot}
            controller={controller}
            registerNavigation={registerNavigation}
            registerSlot={registerSlot}
            rememberPortal={rememberPortal}
          >
            {child}
          </ToolSlot>
        ) : null,
      )}
      {/* With no tool open, a line saying where the tools are, not an empty panel (alpha.27, the owner's review
                    of 8 Dec, item 1). No tool opens by itself: Pro Mode starts with none, and pressing an open tool closes
                    it. Just under the tools (alpha.28, a27-drawer-line): the grid's row after the last. */}
      {selected === null &&
        (arranged ? (
          <OnScreenList />
        ) : (
          <p className={EMPTY_LINE} data-testid="tool-drawer-empty">
            Choose a tool above.
          </p>
        ))}
    </div>
  );
  const panel = (
    <div
      ref={panelScroller}
      data-testid="tool-drawer-scroll"
      data-live-whole-box=""
      // Scrolling itself, it cuts the wider targets of its small keys at its own edge (ui/buttons/hit-areas.css).
      data-targets-box={arranged || standing ? 'tool' : undefined}
      // While it scrolls it is a named Tab stop of its own (alpha.27's a-drawerfocus), its ring inside its edge.
      role={drawerName === null ? undefined : 'group'}
      aria-label={drawerName ?? undefined}
      tabIndex={drawerName === null ? undefined : 0}
      // It keeps a scrollbar's room whether its panel overflows or not (scrollbar-gutter: stable, as LIVE's scroller,
      // LiveColumn.tsx): where the system draws a bar that takes room (Windows), a taller panel opening would narrow
      // the tools' box under 21rem and move every button from two a row to one (GA28 rehearsal 2, a25-rail-drawer :330).
      // Positioned, it keeps what a panel holds for screen readers alone (.sr-only, positioned) in the box it scrolls
      // in: MIDI's and OSC's reached 31 px past LIVE's room at 1024 × 645, which scrolled and drew a bar (GA28b).
      // A field to type in that the keyboard focused here, seen whole with its ring (tool-accordion.ts
      // revealFocusedField): not the box itself, nor what a tool's portal holds outside it.
      onFocus={
        arranged
          ? (e) => {
              const box = e.currentTarget;
              if (e.target !== box && box.contains(e.target) && isKeyboardFocused(e.target))
                revealFocusedField(box, e.target);
            }
          : undefined
      }
      className={
        arranged
          ? 'arrangement-tool-body relative min-h-0 flex-1 focus-visible:-outline-offset-2'
          : `relative flex min-w-0 flex-col gap-1 ${standing ? 'min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable] focus-visible:-outline-offset-2 [@media(max-height:740px)]:[container-type:size]' : ''}`
      }
    >
      {/* The tools' box (alpha.28, a28-e2e-base): two a row only where every name keeps its words beside its status
          mark, as ToolRail.tsx says; its grid holds the drawer too (tool-accordion.ts). */}
      {arranged ? (
        drawer
      ) : (
        <div className="@container/tools shrink-0">
          <ToolRail {...navigationProps} drawer={drawer} />
        </div>
      )}
    </div>
  );
  const notices = arranged ? <ArrangementNotices /> : null;
  return (
    <div
      ref={root}
      data-testid="tool-dock"
      className={`group/dock flex min-w-0 flex-col ${arranged || standing ? 'h-full min-h-0' : ''}`}
    >
      <ToolStatusRegion eligible={eligible} statuses={statuses} />
      {renderLayout ? (
        <DockLayout render={renderLayout} value={{ navigation: navigationProps, body: panel, notices }} />
      ) : (
        <>
          {renderNavigation && <DockNavigation render={renderNavigation} value={navigationProps} />}
          {panel}
          {notices}
        </>
      )}
    </div>
  );
}

/** A stable React boundary keeps the same keyed body while its owner places the original parts. */
function DockLayout({ render, value }: { render: ToolDockLayout; value: ToolDockLayoutParts }) {
  return render(value);
}

/** A stable React boundary: navigation receives ref-registration callbacks, never render-time ref reads. */
function DockNavigation({ render, value }: { render: ToolDockNavigation; value: ToolDockNavigationProps }) {
  return render(value);
}

function ToolSlot({
  id,
  bodyId,
  snapshot,
  controller,
  registerNavigation,
  registerSlot,
  rememberPortal,
  children,
}: {
  id: ToolId;
  bodyId: string;
  snapshot: ToolDockSnapshot;
  controller: ToolDockStore;
  registerNavigation: (id: ToolId, listener: NavigationListener) => () => void;
  registerSlot: (id: ToolId, node: HTMLDivElement | null) => void;
  rememberPortal: (id: ToolId, node: HTMLElement) => void;
  children: ReactNode;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const matchedRoot = useRef<{ node: HTMLElement; registration: ToolRootRegistration } | null>(null);
  const active = snapshot.state.selected[snapshot.state.mode] === id;
  const setSlot = useCallback(
    (node: HTMLDivElement | null) => {
      slot.current = node;
      registerSlot(id, node);
    },
    [id, registerSlot],
  );
  const registerRoot = useCallback(
    (node: HTMLElement) => {
      // Child layout effects can register before the parent's ref callback has attached.
      // Validate the already-committed DOM ancestry rather than depending on parent ref timing.
      if (
        matchedRoot.current ||
        node.tagName !== 'SECTION' ||
        node.closest('[data-tool-slot]')?.id !== bodyId
      )
        throw new Error('A tool slot must register exactly its one contained disclosure root.');
      const epoch = snapshot.modeEpoch;
      const owner = createToolRootRegistration(
        epoch,
        () => matchedRoot.current === entry,
        () => {
          const now = controller.getSnapshot();
          return {
            modeEpoch: now.modeEpoch,
            active: now.state.selected[now.state.mode] === id,
            intent: now.intent,
          };
        },
      );
      const unregister = registerNavigation(id, () => owner.invalidate());
      let alive = true;
      const registration: ToolRootRegistration = {
        ...owner,
        dispose() {
          if (!alive) return;
          alive = false;
          if (matchedRoot.current === entry) matchedRoot.current = null;
          try {
            owner.dispose();
          } finally {
            unregister();
          }
        },
      };
      const entry = { node, registration };
      matchedRoot.current = entry;
      return registration;
    },
    [bodyId, controller, id, registerNavigation, snapshot.modeEpoch],
  );
  const motionOwnerFor = useCallback<ToolDisclosure['motionOwnerFor']>(
    (button) => {
      if (controller.getSnapshot().modeEpoch !== snapshot.modeEpoch) return null;
      const owner = matchedRoot.current;
      if (!owner?.registration.current() || !owner.node.isConnected || !button.isConnected) return null;
      // A portal outside the actual root keeps its independent legacy fold behavior.
      return owner.node.contains(button) ? owner.registration.motion : undefined;
    },
    [controller, snapshot.modeEpoch],
  );
  const tool = TOOL_BY_ID[id];
  // Mount-lifetime registration functions must not change as active/intent changes: an effect cleanup would
  // otherwise cancel an ordinary header-close animation or reset Chat's counted-ask baseline.
  const requestOpen = useCallback<ToolDisclosure['requestOpen']>(
    (open, cause = 'header', owner) => {
      if (
        controller.getSnapshot().modeEpoch !== snapshot.modeEpoch ||
        matchedRoot.current?.registration !== owner ||
        !owner.current()
      )
        return;
      const current = controller.getSnapshot().state;
      if (!open && current.selected[current.mode] !== id) return;
      controller.request(open ? id : null, cause);
    },
    [controller, id, snapshot.modeEpoch],
  );
  const createOpenAskSource = useCallback<ToolDisclosure['createOpenAskSource']>(
    (atMount, owner) => {
      if (
        controller.getSnapshot().modeEpoch !== snapshot.modeEpoch ||
        matchedRoot.current?.registration !== owner ||
        !owner.current()
      )
        return { take: () => 'ignored', dispose: () => undefined };
      const source = controller.createAskSource(id, atMount);
      return {
        take(count) {
          return matchedRoot.current?.registration === owner && owner.current()
            ? source.take(count)
            : 'ignored';
        },
        dispose: () => source.dispose(),
      };
    },
    [id, controller, snapshot.modeEpoch],
  );
  const context = useMemo<ToolDisclosure>(
    () => ({
      remember: tool.remember,
      rootKind: tool.rootKind,
      modeEpoch: snapshot.modeEpoch,
      active,
      open: active,
      intent: snapshot.intent?.toolId === id ? snapshot.intent : null,
      requestOpen,
      registerRoot,
      motionOwnerFor,
      createOpenAskSource,
    }),
    [
      tool,
      active,
      snapshot.intent,
      snapshot.modeEpoch,
      id,
      requestOpen,
      registerRoot,
      motionOwnerFor,
      createOpenAskSource,
    ],
  );
  return (
    <div
      id={bodyId}
      hidden={!active}
      inert={!active}
      data-tool-slot={id}
      data-testid={`tool-slot-${id}`}
      ref={setSlot}
      onFocusCapture={(event) => {
        const target = event.target;
        // React capture follows an owned portal even when its DOM lives beside the app in document.body.
        if (target instanceof HTMLElement && !slot.current?.contains(target)) rememberPortal(id, target);
      }}
    >
      <ToolDisclosureContext.Provider value={context}>{children}</ToolDisclosureContext.Provider>
    </div>
  );
}
