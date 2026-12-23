import { CONSOLE_LINEAR30 } from './console-motion30';
import { choicePlan30, toggleSquashFrames30 } from './console-choice-motion30';
import './operator-motion.css';
import { animate } from 'motion/mini';
import type { AnimationPlaybackControlsWithThen } from 'motion';
import { sinceShowChanged, onShowChanged } from '../engine/show-changed';
import { isPillNotice31 } from './notice31';
import { pourTool31 } from './pour31';
import { ownOperatorMotion } from './operator-owner';
import { CASCADE31, comingIn31, openList31 } from './cascade31';
import { operatorChannels, type OperatorChannel } from './operator-items';
import {
  operatorSpringProgress,
  OPERATOR_SPRING_DURATION_MS,
  prepareOperatorSpring,
} from './operator-spring';
import { ownToggleKnob, toggleKnobFrames } from './operator-toggle';
import { OPERATOR_NOTICE_SELECTOR, operatorNoticeHost } from './operator-notice';
import { bandSweepLook, choiceCause, sweepOncePerChange } from './operator-band-sweep';
import {
  createOperatorRuntime,
  type OperatorItem,
  type OperatorRequest,
  type OperatorMode,
} from './operator-runtime';
import {
  createOperatorPaint,
  operatorPaintStyle,
  operatorShowPress,
  operatorTargetSafe,
  operatorTargetVisible,
  type OperatorPaintKind,
  type OperatorPaintStyle,
} from './operator-paint';

type M1Item = Exclude<OperatorItem, 'D-01' | 'D-02'>;

/** Read-only, document-local lifecycle evidence. The collector must still observe every other engine/context. */
export const OPERATOR_MOTION_OBSERVATION = Symbol.for('drashti.operator-motion.observation');
interface PaintPlan {
  host: HTMLElement;
  kind: OperatorPaintKind;
  channels: readonly OperatorChannel[];
  surface?: boolean;
  previous?: { transform: string; opacity: string };
  /** Dresses the paint as it is made; the answer, if any, is run as the paint goes. */
  change?: (paint: HTMLElement) => void | (() => void);
  frame?: (paint: HTMLElement, elapsedMs: number) => void;
  frames?: (channel: OperatorChannel) => readonly (string | number)[];
  origin?: string;
  detached?: boolean;
  exitBox?: { rect: DOMRect; colour: string; edge: string; radius: string };
  existingPaint?: HTMLSpanElement;
  /** Played with other plays of one event (playTogether): the batch, and what it read for this plan ahead. */
  batch?: Batch;
  ahead?: { safe: boolean; inputs?: PaintInput[]; style?: OperatorPaintStyle };
}
/** One channel's frames, curve and time, as a paint is animated with them. */
interface PaintInput {
  channel: OperatorChannel;
  frames: (string | number)[];
  ease: [number, number, number, number] | ((progress: number) => number);
  duration: number;
}
interface Batch {
  plans: PaintPlan[];
  read: boolean;
}

/** What the still-pointer rule reads of a pointer event. */
export type PointerPlace = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;

/**
 * Where the pointer last was, and which pointer it was (motionpanels :286, the lead's ruling of 16 Dec): a pointerover or
 * pointerout there, by that pointer, is the page moving under a still pointer (the boundary events Chromium sends after a
 * scroll or a change of layout), never the operator's hand, so it is no hover. Nothing kept yet (the first event after
 * launch, or after the pointer left the window: wirePointerPlaces) and another pointer (a pen's or a touch's next contact is a new pointerId)
 * count as moved, so a real first hover still lifts. A mouse, a pen and a touch alike.
 */
export function pointerPlaces(): {
  moved: (event: PointerPlace) => boolean;
  keep: (event: PointerPlace) => void;
  forget: () => void;
} {
  let last: PointerPlace | null = null;
  return {
    moved: (event) =>
      last?.pointerId !== event.pointerId || last.clientX !== event.clientX || last.clientY !== event.clientY,
    keep: (event) => {
      last = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
    },
    forget: () => {
      last = null;
    },
  };
}

/**
 * `places` on the window (sc-review-2's L1, the lead's ruling of 16 Dec evening): kept across the window's focus
 * changes, and forgotten only when the pointer leaves the window. A focus change moves no pointer: Cmd-Tab, a
 * notification, or an OS focus landing late (as on CI's machines), then a row arriving under the resting pointer, is
 * still no hover. Until 16 Dec evening blur and focus forgot the place, so the next row to arrive under a still pointer
 * lifted (motionpanels :286's stray paint). A pointerout to nothing in this page (no relatedTarget) is the pointer
 * leaving the window; where it comes back is its own move. It is heard on the window as the event bubbles, after the
 * row's own pointerOut (on the document, capturing) has judged that leave by the place still kept. Returns its removal.
 */
export function wirePointerPlaces(win: EventTarget, places: { forget: () => void }): () => void {
  const left = (event: Event) => {
    if ('relatedTarget' in event && event.relatedTarget === null) places.forget();
  };
  win.addEventListener('pointerout', left);
  return () => {
    win.removeEventListener('pointerout', left);
  };
}

/** Operator entry only: the audience's Look, Movement and rendering never enter this module. */
export function installOperatorMotion(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win || !doc.body.classList.contains('operator') || doc.body.classList.contains('output'))
    return () => undefined;
  prepareOperatorSpring();
  const root = doc.documentElement;
  const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  const fine = win.matchMedia('(hover: hover) and (pointer: fine)');
  const forced = win.matchMedia('(forced-colors: active)');
  const plans = new WeakMap<OperatorRequest, PaintPlan>();
  const keys = new WeakMap<HTMLElement, Map<string, object>>();
  const paintByKey = new Map<object, HTMLElement>();
  const seen = new WeakSet<HTMLElement>();
  const values = new WeakMap<HTMLElement, string>();
  const toggles = new WeakMap<HTMLElement, boolean>();
  const choiceDots = new Map<HTMLElement, Animation>();
  const toggleFrom = new WeakMap<HTMLElement, DOMRect>();
  const bandSwept = sweepOncePerChange<HTMLElement>(bandSweepLook(root.dataset));
  // D-02's cause (the lead's design B): the choice pressed, matched to the write it starts on <html> however late it
  // lands (operator-band-sweep.ts choiceCause), with the window it was pressed in and that window's notice then.
  const bandCause = choiceCause(root.dataset, () => win.performance.now());
  let gesture: { kind: 'pointer' | 'keyboard'; at: number } = { kind: 'keyboard', at: -Infinity };
  let pressed: HTMLElement | null = null;
  let markerFrom: DOMRect | null = null;
  let pointerX = 0;
  let pointerY = 0;
  // Where the pointer last was, and which: M1-02 answers the pointer's own move only (pointerPlaces).
  const places = pointerPlaces();
  let anchor: DOMRect | null = null;
  let pressedKey: Element | null = null;
  let quietTimer: number | null = null;
  let showPressedAt = -Infinity;
  let disposed = false;
  let animationFactoryStarts = 0;
  let knobAnimationStarts = 0;
  let quietTimerStarts = 0;
  const ms = (name: string, host: Element = root): number => {
    const value = win.getComputedStyle(host).getPropertyValue(name).trim();
    const number = Number.parseFloat(value);
    return Number.isFinite(number) ? number * (value.endsWith('ms') ? 1 : 1000) : 0;
  };
  const paintInputs = (plan: PaintPlan): PaintInput[] =>
    plan.channels.map((channel) => {
      const frames = plan.frames
        ? [...plan.frames(channel)]
        : channel.keyframes.map((key) => {
            const value =
              typeof key.value === 'string'
                ? key.value.replace(/var\((--[\w-]+)\)/gu, (_, token: string) =>
                    win.getComputedStyle(plan.host).getPropertyValue(token).trim(),
                  )
                : key.value;
            return value;
          });
      if (plan.previous) frames[0] = plan.previous[channel.property];
      const rawEase = win.getComputedStyle(plan.host).getPropertyValue(channel.easingToken).trim();
      const curve = /^cubic-bezier\(([^)]+)\)$/u.exec(rawEase);
      const numbers = curve?.[1]?.split(',').map(Number);
      const spring = channel.easingToken === 'spring-snappy';
      const ease = spring
        ? operatorSpringProgress
        : numbers?.length === 4
          ? ([...(numbers as [number, number, number, number])] as [number, number, number, number])
          : ([0.23, 1, 0.32, 1] as [number, number, number, number]);
      const duration = spring ? OPERATOR_SPRING_DURATION_MS : ms(channel.durationToken, plan.host);
      return { channel, frames, ease, duration };
    });
  const mode = (): OperatorMode =>
    root.dataset['interfaceMotion'] === 'off' || reduce.matches
      ? 'off'
      : root.dataset['interfaceMotion'] === 'lively' && root.dataset['chip'] === 'yes'
        ? 'lively'
        : 'calm';
  const recentInput = (): 'pointer' | 'keyboard' | 'none' =>
    win.performance.now() - gesture.at < 500 ? gesture.kind : 'none';
  const cause = (): 'pointer' | 'keyboard' => (recentInput() === 'pointer' ? 'pointer' : 'keyboard');
  const facts = () => ({
    mode: mode(),
    reduced: reduce.matches,
    opened: root.hasAttribute('data-opened'),
    chip: root.dataset['chip'] === 'yes',
    visible: !doc.hidden && !forced.matches,
    sinceShow: Math.min(sinceShowChanged(), win.performance.now() - showPressedAt),
    finePointer: fine.matches,
    recentInput: recentInput(),
  });
  const runtime = createOperatorRuntime({
    facts,
    now: () => win.performance.now(),
    timer: (callback, time) => win.setTimeout(callback, time),
    clearTimer: (id) => win.clearTimeout(id),
    frame: (callback) => win.requestAnimationFrame(callback),
    cancelFrame: (id) => win.cancelAnimationFrame(id),
    create: (request, activeMode, done) => {
      const plan = plans.get(request);
      if (!plan) throw new Error('Missing operator paint plan');
      let host = plan.host;
      if (plan.exitBox) {
        const { rect, colour, edge, radius } = plan.exitBox;
        host = doc.createElement('span');
        host.setAttribute('aria-hidden', 'true');
        host.inert = true;
        host.dataset['operatorMotionPaint'] = 'ghost';
        Object.assign(host.style, {
          position: 'fixed',
          // The surface's own box as it was drawn: a left and a width rounded each alone could move its right edge a
          // pixel off the surface's.
          left: `${String(rect.left)}px`,
          top: `${String(rect.top)}px`,
          width: `${String(rect.width)}px`,
          height: `${String(rect.height)}px`,
          pointerEvents: 'none',
          zIndex: '50',
          backgroundColor: colour,
          // No edge is drawn on the ghost itself: its face paint reads this colour for its edge (operator-paint.ts).
          borderColor: edge,
          borderRadius: radius,
        });
        doc.body.append(host);
      }
      // Every channel's frames, curve and time are read before the paint is made: read after it, each read made the
      // page work out its styles again for the new node (alpha.29 sc-panim). They read only the host's own tokens and
      // box, which the paint does not change. A plan played together with others had them read with the others'.
      const inputs = plan.ahead?.inputs ?? paintInputs(plan);
      const paint = plan.existingPaint
        ? ownToggleKnob(plan.existingPaint)
        : createOperatorPaint(host, plan.kind, plan.ahead?.style);
      // A ghost's face fills the ghost's own box, so the edge it draws lands where the surface's edge was. A face on a
      // surface still there sits 2 px outside it (operator-paint.ts).
      if (plan.exitBox) paint.node.style.inset = '0';
      const animations: AnimationPlaybackControlsWithThen[] = [];
      paintByKey.set(request.key, paint.node);
      const undress = plan.change?.(paint.node);
      let cancelled = false;
      const cancel = () => {
        if (cancelled) return;
        cancelled = true;
        for (const animation of animations) animation.cancel();
        if (paintByKey.get(request.key) === paint.node) paintByKey.delete(request.key);
        paint.remove();
        undress?.();
        if (plan.detached) host.remove();
      };
      try {
        for (const { channel, frames, ease, duration } of inputs) {
          paint.node.style.transformOrigin = plan.origin ?? channel.transformOrigin;
          animationFactoryStarts++;
          if (request.item === 'D-01') knobAnimationStarts++;
          const controls = animate(
            paint.node,
            { [channel.property]: frames },
            {
              duration: duration / 1000,
              delay: (channel.delayMs || 0) / 1000,
              ease,
              times: channel.keyframes.map((key) => key.offset),
              repeat: channel.repeat,
            },
          );
          animations.push(controls);
        }
      } catch (error) {
        cancel();
        throw error;
      }
      if (animations.length) void Promise.all(animations.map((a) => a.finished)).then(done, done);
      return {
        cancel,
        finish: () => {
          for (const animation of animations) animation.complete();
        },
        // The runtime asks this only straight after allowed(), whose safe() has just walked plan.host's visibility
        // (every plan but a leaving ghost, which is its own host): walking it again on every frame doubled the cost
        // (alpha.29 sc-panim). The ghost's own box is still walked here.
        visible: () => paint.node.isConnected && (!plan.exitBox || operatorTargetVisible(host)),
        tick: (elapsed) => {
          if (!cancelled && activeMode === 'lively') plan.frame?.(paint.node, elapsed);
        },
      };
    },
  });
  const keyFor = (host: HTMLElement, part: string) => {
    let held = keys.get(host);
    if (!held) {
      held = new Map();
      keys.set(host, held);
    }
    let key = held.get(part);
    if (!key) {
      key = {};
      held.set(part, key);
    }
    return key;
  };
  /** The plan of every channel group a play makes, read one group at a time as its request is asked for. */
  const prepare = function* (
    item: M1Item,
    host: HTMLElement,
    trigger: string,
    kind: OperatorPaintKind = 'face',
    options: Partial<PaintPlan> & { target?: string; state?: boolean; pointer?: boolean } = {},
  ): Generator<{ request: OperatorRequest; plan: PaintPlan }> {
    const activeMode = mode();
    if (activeMode === 'off') return;
    if (root.dataset['arrangement'] === 'console' && (item === 'M1-01' || item === 'M1-02')) return;
    const all = operatorChannels(item, activeMode, trigger);
    const groups = new Map<string, OperatorChannel[]>();
    for (const channel of all) {
      if (options.target && channel.target !== options.target) continue;
      const group = groups.get(channel.target) ?? [];
      group.push(channel);
      groups.set(channel.target, group);
    }
    for (const [target, channels] of groups) {
      const key = keyFor(host, `${item}:${target}`);
      const previous = paintByKey.get(key);
      const computed = previous ? win.getComputedStyle(previous) : null;
      const plan: PaintPlan = {
        host,
        kind,
        channels,
        ...options,
        previous: computed ? { transform: computed.transform, opacity: computed.opacity } : undefined,
      };
      const request: OperatorRequest = {
        key,
        item,
        durationMs: Math.max(
          ...channels.map((t) =>
            Math.min(
              ms(t.durationToken, host),
              t.settleDeadlineToken ? ms(t.settleDeadlineToken, host) : Infinity,
            ),
          ),
        ),
        delayMs: Math.max(...channels.map((t) => t.delayMs)),
        ambient: item === 'M1-11',
        pointerOnly: item === 'M1-01' || item === 'M1-02' || item === 'M1-12',
        // A roll's second is decided as it turns: skipped in the quiet window after a show change, whole once begun.
        wholeThroughShow: item === 'M1-10',
        // A tooltip the pointer opened is the pointer's, however long the hand then rested (ui/Tooltip.tsx: opened-by).
        cause: options.state ? 'state' : options.pointer ? 'pointer' : cause(),
        safe: () => {
          // While a batch is played, what it read before any of its paints was made (readAhead).
          if (plan.batch && together === plan.batch) return readAhead(plan.batch, plan);
          return !disposed && operatorTargetSafe(host, plan.surface) && operatorTargetVisible(host);
        },
      };
      plans.set(request, plan);
      yield { request, plan };
    }
  };
  const play = (...args: Parameters<typeof prepare>) => {
    for (const { request } of prepare(...args)) runtime.play(request);
  };
  /*
   * Plays of one event, each read before any is painted (sc-panim round 5, A226). Played one by one, the second play's
   * reads of its tokens, box and style came after the first play's paint was made, and each made the page work out its
   * styles or layout again: about five forced passes a Lively row hover. Here every play's plan is made first; then,
   * the first time the runtime asks whether one of them is safe (it has passed every other gate by then), every
   * plan's safety, frames, curve, time and host style are read at once, before any paint is made, and each paint is
   * made from them. Its look is the same: a paint changes nothing these reads see (the host's tokens, box, colours and
   * visibility), and its host's own position is kept apart (operatorPaintStyle).
   */
  let together: Batch | null = null;
  const readAhead = (batch: Batch, plan: PaintPlan): boolean => {
    if (!batch.read) {
      batch.read = true;
      for (const each of batch.plans) {
        const safe =
          !disposed && operatorTargetSafe(each.host, each.surface) && operatorTargetVisible(each.host);
        each.ahead = safe
          ? {
              safe,
              inputs: paintInputs(each),
              style: each.exitBox || each.existingPaint ? undefined : operatorPaintStyle(each.host),
            }
          : { safe };
      }
    }
    return plan.ahead?.safe ?? false;
  };
  const playTogether = (...plays: Parameters<typeof prepare>[]) => {
    const prepared = plays.flatMap((args) => [...prepare(...args)]);
    const batch: Batch = { plans: prepared.map(({ plan }) => plan), read: false };
    for (const plan of batch.plans) plan.batch = batch;
    together = batch;
    try {
      for (const { request } of prepared) runtime.play(request);
    } finally {
      together = null;
    }
  };
  const aura = () => {
    const dot = doc.querySelector<HTMLElement>('[data-testid="live-dot"]');
    if (!dot || dot.parentElement?.dataset['lit'] !== 'true' || mode() !== 'lively') return;
    if (paintByKey.has(keyFor(dot, 'M1-11:live-aura'))) return;
    play('M1-11', dot, 'play', 'ring', { state: true });
  };
  const clearQuiet = () => {
    if (quietTimer !== null) win.clearTimeout(quietTimer);
    quietTimer = null;
  };
  const sync = () => {
    runtime.sync();
    if (root.dataset['consoleMotion30'] !== 'on') {
      choiceDots.forEach((a) => a.cancel());
      choiceDots.clear();
    }
    if (mode() !== 'lively' || doc.hidden || !fine.matches) clearQuiet();
  };
  const unshow = onShowChanged(() => {
    runtime.sync();
    clearQuiet();
    const f = facts();
    if (mode() === 'lively' && f.opened && f.visible && f.finePointer && cause() === 'pointer') {
      quietTimerStarts++;
      quietTimer = win.setTimeout(() => {
        quietTimer = null;
        aura();
      }, 801);
    }
  });
  const surfaceFor = (node: HTMLElement): M1Item | null => {
    if (node.hasAttribute('data-tooltip-instant30')) return null;
    if (node.matches('[role="menu"][data-console-choice-menu]')) return null;
    if (node.id === 'wallpaper-picker' || node.matches('[role="menu"], [role="tooltip"]')) return 'M1-07';
    if (node.matches('[role="dialog"], [role="alertdialog"]')) return 'M1-08';
    // A notice that opens out of its pill (motion/notice31.ts) has its movement already.
    if (operatorNoticeHost(node)) return isPillNotice31(node) ? null : 'M1-09';
    if (node.matches('[data-testid="library-sheet"], [data-testid="sabha-flow"]')) return 'M1-06';
    if (
      node.matches('[data-testid="tool-drawer"], [data-tool-body]') ||
      (node.id.endsWith('-body') && doc.querySelector(`button[aria-controls="${win.CSS.escape(node.id)}"]`))
    )
      return 'M1-05';
    return null;
  };
  const arrive = (node: HTMLElement) => {
    if (seen.has(node)) return;
    seen.add(node);
    const item = surfaceFor(node);
    if (!item) return;
    if (item === 'M1-08' && !operatorTargetSafe(node)) return;
    const box = node.getBoundingClientRect();
    const edge = box.left + box.width / 2 > win.innerWidth / 2 ? 1 : -1;
    const origin =
      item === 'M1-07'
        ? `${String(Math.max(0, Math.min(box.width, (anchor ? anchor.left + anchor.width / 2 : pointerX) - box.left)))}px ${String(Math.max(0, Math.min(box.height, (anchor ? anchor.top + anchor.height / 2 : pointerY) - box.top)))}px`
        : undefined;
    play(item, node, item === 'M1-07' || item === 'M1-08' ? 'open' : 'play', 'face', {
      surface: item === 'M1-05' || item === 'M1-06',
      state: item === 'M1-09',
      pointer: item === 'M1-07' && node.matches('[role="tooltip"]') && node.dataset['openedBy'] === 'pointer',
      target: item === 'M1-08' ? 'popup-face' : undefined,
      origin,
      frames:
        item === 'M1-05' || item === 'M1-06'
          ? (channel) =>
              channel.keyframes.map((key) =>
                typeof key.value === 'string' && edge === 1
                  ? key.value.replace(/translateX\(-([\d.]+)px\)/gu, 'translateX($1px)')
                  : key.value,
              )
          : undefined,
    });
    // Opened by its own button, its rows come in too (alpha.31); there because a mode or a side of the window came, not.
    if (
      (item === 'M1-05' || node.matches('[data-testid="sabha-flow"]')) &&
      !node.matches('[data-testid="tool-drawer"]') &&
      win.performance.now() - gesture.at < CASCADE31.wait &&
      pressedKey?.matches('[data-testid^="tool-rail-"], [aria-expanded], [aria-controls]')
    )
      openList31(node);
    if (node.matches('[data-tool-body]')) pourTool31(node);
    if (item === 'M1-08' && node.getAttribute('aria-modal') === 'true' && node.parentElement) {
      const dim = node.parentElement.querySelector<HTMLElement>(':scope > [data-dim31]');
      play('M1-08', node.parentElement, 'open', 'face', {
        target: 'surface',
        surface: true,
        origin: '50% 50%',
        // The dim itself comes, in the paint's place: over a dim that already stood there it went twice as dark, and
        // back in one frame as the paint was taken away (alpha.31).
        change: dim
          ? (paint) => {
              Object.assign(paint.style, {
                inset: '0',
                border: '0',
                borderRadius: '0',
                backgroundColor: win.getComputedStyle(dim).backgroundColor,
                clipPath: dim.style.clipPath,
              });
              dim.style.visibility = 'hidden';
              return () => (dim.style.visibility = '');
            }
          : undefined,
      });
    }
  };
  // The HTML element a pointer event is on. A press on an icon lands on its svg (or a path in it), and the button it is
  // drawn in is the one pressed: its face, and a show control's quiet window (sc-specs3, 16 Dec: a header button pressed
  // on its icon painted nothing, and a show control pressed on its icon was no show press).
  const htmlOf = (start: Element | null): HTMLElement | null => {
    let node = start;
    while (node && !(node instanceof win.HTMLElement)) node = node.parentElement;
    return node instanceof win.HTMLElement ? node : null;
  };
  const source = (event: Event): HTMLElement | null =>
    htmlOf(event.target instanceof win.Element ? event.target : null);
  // The HTML element a pointer is let go over: the one under its place, never its target alone. A touch's or a pen's
  // pointer is captured by the element it went down on (Chromium's implicit capture), so its pointerup is that
  // element's wherever it is lifted (sc-review-2's L4, the lead's fix, 16 Dec: a finger slid off a card, choosing
  // nothing, still waited for that card's write).
  const letGoOver = (event: Event): HTMLElement | null =>
    event instanceof win.PointerEvent
      ? htmlOf(doc.elementFromPoint(event.clientX, event.clientY))
      : source(event);
  const pointerDown = (event: Event) => {
    gesture = { kind: 'pointer', at: win.performance.now() };
    runtime.cancelAll((request) => request.item === 'M1-03' || request.item === 'M1-12');
    const element = source(event);
    if (!element) return;
    bandCause.pointerDown(element, event instanceof win.MouseEvent ? event.button : 0);
    const show = operatorShowPress(element);
    if (show) {
      // A disabled show control presses nothing, on its words or its icon: no quiet window.
      if (show === 'show') {
        showPressedAt = win.performance.now();
        runtime.sync();
      }
      return;
    }
    pressedKey = element.closest('button');
    anchor = pressedKey?.getBoundingClientRect() ?? null;
    const toggle = element.closest<HTMLElement>('button[role="switch"]');
    const knob = toggle?.querySelector<HTMLSpanElement>('[data-toggle-track] > span');
    if (toggle && knob) toggleFrom.set(toggle, knob.getBoundingClientRect());
    if (event instanceof win.PointerEvent) {
      places.keep(event);
      pointerX = event.clientX;
      pointerY = event.clientY;
    }
    const button = element.closest<HTMLElement>('[data-variant]');
    if (button && !button.closest('[role="switch"]')) {
      pressed = button;
      play('M1-01', button, 'pointer-press');
    }
    const marker = element.closest<HTMLElement>('[role="tab"], [data-testid^="tool-rail-"]');
    if (marker) {
      const parent = marker.closest('[role="tablist"], [data-testid="tool-grid"]');
      markerFrom =
        parent?.querySelector('[aria-selected="true"], [aria-expanded="true"]')?.getBoundingClientRect() ??
        null;
    }
    aura();
  };
  const pointerUp = (event: Event) => {
    gesture = { kind: 'pointer', at: win.performance.now() };
    const cancelled = event.type === 'pointercancel';
    bandCause.pointerUp(cancelled ? null : letGoOver(event), cancelled);
    if (pressed) play('M1-01', pressed, 'pointer-release');
    pressed = null;
  };
  const pointerOver = (event: Event) => {
    // Only the pointer's own move is a hover: Chromium's pointerover after a scroll or a change of layout comes where the
    // pointer already was, and a row arriving under a still pointer lifts nothing (pointerPlaces).
    if (!(event instanceof win.PointerEvent) || !places.moved(event)) return;
    gesture = { kind: 'pointer', at: win.performance.now() };
    places.keep(event);
    const row = source(event)?.closest<HTMLElement>('[data-testid="presentation-row"]');
    if (
      !row ||
      (event instanceof win.MouseEvent &&
        event.relatedTarget instanceof win.Node &&
        row.contains(event.relatedTarget))
    )
      return;
    playTogether(
      ['M1-02', row, 'pointer-enter', 'face', { target: 'card-face' }],
      [
        'M1-02',
        row,
        'pointer-enter',
        'light',
        {
          target: 'card-light',
          frame: (paint) => {
            const box = row.getBoundingClientRect();
            const p = Math.max(0, Math.min(1, (pointerX - box.left) / box.width));
            paint.style.transform = `translateX(${String(-12 + 24 * p)}px)`;
          },
        },
      ],
    );
  };
  const pointerOut = (event: Event) => {
    const row = source(event)?.closest<HTMLElement>('[data-testid="presentation-row"]');
    if (
      !row ||
      (event instanceof win.MouseEvent &&
        event.relatedTarget instanceof win.Node &&
        row.contains(event.relatedTarget))
    )
      return;
    if (event instanceof win.PointerEvent && places.moved(event)) {
      playTogether(['M1-02', row, 'pointer-leave', 'face', { target: 'card-face' }]);
      return;
    }
    // The row moved from under a still pointer (pointerPlaces): no leave plays, and a lift under way on it ends at once,
    // its face at rest.
    const held = keys.get(row);
    if (!held) return;
    const mine = new Set(held.values());
    runtime.cancelAll((request) => request.item === 'M1-02' && mine.has(request.key));
  };
  const pointerMove = (event: Event) => {
    if (!(event instanceof win.PointerEvent)) return;
    if (event.clientX !== pointerX || event.clientY !== pointerY)
      gesture = { kind: 'pointer', at: win.performance.now() };
    places.keep(event);
    pointerX = event.clientX;
    pointerY = event.clientY;
  };
  const keyboard = (event: Event) => {
    gesture = { kind: 'keyboard', at: win.performance.now() };
    const element = source(event);
    if (element && event instanceof win.KeyboardEvent) bandCause.key(element, event.key);
    pressed = null;
    clearQuiet();
    runtime.cancelAll();
  };
  const drop = (event: Event) => {
    const row = source(event)?.closest<HTMLElement>(
      '[data-testid="presentation-row"], [data-testid="playlist-node"]',
    );
    if (!row) return;
    gesture = { kind: 'pointer', at: win.performance.now() };
    play('M1-12', row, 'pointer-drop', 'face', { target: 'settle-face' });
    play('M1-12', row, 'pointer-drop', 'line', { target: 'drop-line' });
  };
  const scroll = () => {
    gesture = { kind: 'keyboard', at: win.performance.now() };
    clearQuiet();
    runtime.cancelAll();
  };
  const focused = () => {
    runtime.cancelAll((request) => request.item === 'M1-03' || request.item === 'M1-12');
  };
  const selector = `[role="dialog"], [role="alertdialog"], [role="menu"], [role="tooltip"], ${OPERATOR_NOTICE_SELECTOR}, [data-testid="library-sheet"], [data-testid="sabha-flow"], [data-testid="tool-drawer"], [data-tool-body], [id$="-body"]`;
  const recordValue = (node: HTMLElement) => {
    values.set(node, node.textContent);
  };
  /** `byPointer`: this write is the one a pointer's press on a choice started, landing (bandCause): its one sweep. */
  const sweep = (byPointer: boolean) => {
    // Apply the existing 3-target/345ms budget before constructing each paint-only band face.
    const activeMode = mode();
    if (activeMode === 'off' || !byPointer) {
      bandSwept.passed();
      return;
    }
    let index = 0;
    for (const host of doc.querySelectorAll<HTMLElement>('[data-band] > *')) {
      if (!operatorTargetVisible(host)) continue;
      // Once a change: one change writes the attributes heard here two or three times (operator-band-sweep.ts).
      if (!bandSwept.due(host)) {
        index++;
        continue;
      }
      const key = keyFor(host, 'D-02:band-face');
      const channel: OperatorChannel = {
        target: 'band-face',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          { offset: 0, value: 0 },
          { offset: 1, value: 1 },
        ],
        durationToken: activeMode === 'lively' ? '--dur-sweep' : '--dur-crossfade',
        easingToken: '--ease-out',
        delayMs: activeMode === 'lively' ? Math.min(index, 4) * ms('--stagger-sweep', host) : 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: activeMode === 'lively' ? '--dur-sweep' : '--dur-crossfade',
        hardStopAtDeadline: true,
      };
      const request: OperatorRequest = {
        key,
        item: 'D-02',
        durationMs: ms(channel.durationToken, host),
        delayMs: channel.delayMs,
        cause: 'pointer',
        safe: () => !disposed && operatorTargetSafe(host, true) && operatorTargetVisible(host),
      };
      const move: OperatorChannel = {
        ...channel,
        property: 'transform',
        keyframes: [
          { offset: 0, value: 'translateX(-12px)' },
          { offset: 1, value: 'translateX(0)' },
        ],
      };
      plans.set(request, {
        host,
        kind: 'face',
        channels: activeMode === 'lively' ? [channel, move] : [channel],
        surface: true,
      });
      if (runtime.play(request)) bandSwept.swept(host);
      index++;
    }
  };
  const rememberToggles = (node: HTMLElement) => {
    for (const toggle of [node, ...node.querySelectorAll<HTMLElement>('[role="switch"]')])
      if (toggle.getAttribute('role') === 'switch')
        toggles.set(toggle, toggle.getAttribute('aria-checked') === 'true');
  };
  const morphToggle = (button: HTMLElement) => {
    if (root.dataset['arrangement'] === 'console') {
      // Native Toggle owns its knob. Header screen switches have a dot, not an invented sliding control.
      if (button.hasAttribute('data-console-choice-toggle')) return;
      const dot = button.matches('[data-testid^="switch-"]')
        ? button.querySelector<HTMLElement>('span[aria-hidden="true"].rounded-full')
        : null;
      const plan = choicePlan30(
        'toggle',
        root.dataset['consoleMotion30'] === 'on' &&
          root.dataset['consolePointer30'] === 'yes' &&
          !button.hasAttribute('disabled'),
      );
      if (dot && plan) {
        choiceDots.get(dot)?.cancel();
        const animation = dot.animate(toggleSquashFrames30(), { ...plan, easing: CONSOLE_LINEAR30 });
        choiceDots.set(dot, animation);
        animation.onfinish = () => {
          if (choiceDots.get(dot) === animation) choiceDots.delete(dot);
        };
      }
      return;
    }
    const activeMode = mode();
    if (activeMode === 'off' || cause() !== 'pointer' || !operatorTargetSafe(button)) return;
    const knob = button.querySelector<HTMLSpanElement>('[data-toggle-track] > span');
    const before = toggleFrom.get(button);
    toggleFrom.delete(button);
    if (!knob || !before) return;
    const transform = win.getComputedStyle(knob).transform;
    const animatedX = transform === 'none' ? 0 : new win.DOMMatrixReadOnly(transform).m41;
    const finalLeft = knob.getBoundingClientRect().left - animatedX;
    const channel: OperatorChannel = {
      target: 'knob',
      trigger: 'play',
      property: 'transform',
      keyframes: [
        { offset: 0, value: 'none' },
        { offset: 1, value: 'none' },
      ],
      durationToken: activeMode === 'lively' ? '--dur-move' : '--dur-hover',
      easingToken: activeMode === 'lively' ? 'spring-snappy' : '--ease-out',
      delayMs: 0,
      transformOrigin: '50% 50%',
      repeat: 0,
      interrupt: 'retarget-current',
      finish: 'restore-static',
      settleDeadlineToken: activeMode === 'lively' ? '--dur-move' : '--dur-hover',
      hardStopAtDeadline: true,
    };
    const request: OperatorRequest = {
      key: keyFor(button, 'D-01:knob'),
      item: 'D-01',
      durationMs: ms(channel.durationToken, knob),
      cause: 'pointer',
      pointerOnly: true,
      safe: () =>
        !disposed &&
        operatorTargetSafe(button) &&
        operatorTargetVisible(button) &&
        operatorTargetVisible(knob),
    };
    plans.set(request, {
      host: knob,
      kind: 'face',
      existingPaint: knob,
      channels: [channel],
      frames: () => toggleKnobFrames(before.left, finalLeft),
    });
    runtime.play(request);
  };
  const roll = (node: HTMLElement) => {
    const next = node.textContent,
      previous = values.get(node);
    values.set(node, next);
    if (!previous || previous === next || previous.length !== next.length || mode() === 'off') return;
    const parts = ['old-digit-copy', 'new-digit-copy'];
    const already = parts.filter((part) => paintByKey.has(keyFor(node, `M1-10:${part}`))).length;
    if (3 - runtime.observation().activeTransient + already < 2) return;
    let ground: string | null = null;
    for (let around: HTMLElement | null = node; around; around = around.parentElement) {
      const colour = win.getComputedStyle(around).backgroundColor;
      if (colour !== 'transparent' && !/^rgba\([^)]*,\s*0\)$/u.test(colour)) {
        ground = colour;
        break;
      }
    }
    if (!ground) return;
    const background = ground;
    for (const part of parts)
      play('M1-10', node, 'play', 'digit', {
        target: part,
        state: true,
        change: (paint) => {
          paint.dataset['operatorNumber'] = part === 'old-digit-copy' ? previous : next;
          paint.style.backgroundColor = background;
        },
      });
  };
  /**
   * A time bar put in the page: a new one is read as it comes; one it knew, put back by a move (React's of it or of its
   * row), rolls from the words it knew. Its tick can follow the move in the batch (React writes a node's own words
   * after moving it, and a later commit in the same task comes after), and read here first, that second was lost
   * (sc-review-2's nit on de7c40cd8d). Rolled here or at its tick's record, whichever comes first: the other sees no
   * change.
   */
  const barCame = (node: HTMLElement) => {
    if (values.has(node)) roll(node);
    else recordValue(node);
  };
  doc.querySelectorAll<HTMLElement>('[data-testid$="-elapsed"]').forEach(recordValue);
  /** A script moves it, or the page it comes with, already (Console's own): never two motions on one row (alpha.31). */
  const alreadyMoved = (row: HTMLElement): boolean => {
    for (let node: HTMLElement | null = row; node; node = node.parentElement)
      if (
        node.getAnimations().some((a) => !(a instanceof win.CSSTransition || a instanceof win.CSSAnimation))
      )
        return true;
    return false;
  };
  const observer = new win.MutationObserver((records) => {
    sync();
    bandCause.changed();
    const addedRows = new Set<HTMLElement>();
    // A commit's records mostly share a few targets (a list's rows under one parent): each target's ancestors are
    // looked up once per batch, not once per record (alpha.29 sc-panim: this callback ran 10-26 ms a commit at 4x CPU).
    const owned = new Map<HTMLElement, boolean>();
    const elapsedOf = new Map<HTMLElement, HTMLElement | null>();
    for (const record of records) {
      const target = record.target instanceof win.HTMLElement ? record.target : record.target.parentElement;
      if (!target) continue;
      let paintOwned = owned.get(target);
      if (paintOwned === undefined) {
        paintOwned = target.closest('[data-operator-motion-paint]') !== null;
        owned.set(target, paintOwned);
      }
      if (paintOwned) continue;
      if (record.type === 'attributes') {
        if (record.attributeName === 'data-band-sweep' || record.attributeName === 'data-arrangement') {
          const look = bandSweepLook(root.dataset);
          bandSwept.drawn(look);
          sweep(bandCause.drawn(look));
        }
        if (record.attributeName === 'aria-checked' && target.getAttribute('role') === 'switch') {
          const checked = target.getAttribute('aria-checked') === 'true';
          const before = toggles.get(target);
          toggles.set(target, checked);
          if (before !== undefined && before !== checked) morphToggle(target);
        }
        if (
          !target.closest('[data-console-choice-group]') &&
          cause() === 'pointer' &&
          target.matches('[role="tab"], [data-testid^="tool-rail-"]') &&
          (target.getAttribute('aria-selected') === 'true' || target.getAttribute('aria-expanded') === 'true')
        ) {
          const from = markerFrom;
          markerFrom = null;
          if (mode() !== 'lively' || from)
            play('M1-04', target, 'play', 'line', {
              origin: '0% 50%',
              frames: (channel) => {
                if (!from || mode() !== 'lively') return channel.keyframes.map((key) => key.value);
                const box = target.getBoundingClientRect();
                return [
                  `translate(${String(from.left - box.left)}px, ${String(from.top - box.top)}px) scaleX(${String(from.width / box.width)})`,
                  'translate(0px, 0px) scaleX(1)',
                ];
              },
            });
        }
      }
      for (const node of record.addedNodes) {
        if (!(node instanceof win.HTMLElement) || node.hasAttribute('data-operator-motion-paint')) continue;
        rememberToggles(node);
        // A time bar made after the owner began (a clip gone live, a row made anew) is read as it comes, as one there
        // at the start is: roll needs the words it turns from, so without this its first second never rolled (j4w).
        if (node.matches('[data-testid$="-elapsed"]')) barCame(node);
        node.querySelectorAll<HTMLElement>('[data-testid$="-elapsed"]').forEach(barCame);
        if (node.matches(selector)) arrive(node);
        node.querySelectorAll<HTMLElement>(selector).forEach(arrive);
        for (const row of [
          node,
          ...node.querySelectorAll<HTMLElement>(
            '[data-testid="presentation-row"], [data-testid="playlist-node"]',
          ),
        ])
          if (row.matches('[data-testid="presentation-row"], [data-testid="playlist-node"]'))
            addedRows.add(row);
      }
      let elapsed = elapsedOf.get(target);
      if (elapsed === undefined) {
        elapsed = target.closest<HTMLElement>('[data-testid$="-elapsed"]');
        elapsedOf.set(target, elapsed);
      }
      if (elapsed) roll(elapsed);
    }
    // The cascade's first three rows that are safe and seen, in the order they came; no row past them (an opened
    // Library brings every row at once) is measured, and nothing is measured with motion Off.
    if (cause() === 'pointer' && mode() !== 'off') {
      const rows: HTMLElement[] = [];
      for (const row of addedRows) {
        if (rows.length === 3) break;
        if (operatorTargetSafe(row) && operatorTargetVisible(row) && !comingIn31(row) && !alreadyMoved(row))
          rows.push(row);
      }
      rows.forEach((row, i) => play('M1-03', row, 'play', 'face', { target: `row-face-${String(i)}` }));
    }
    // Mutations made by our own paint are consumed here; no virtual-row/observer replay.
    observer.takeRecords();
  });
  const releaseOwner = ownOperatorMotion({
    leave: (node, kind) => {
      if (node.hasAttribute('data-console-choice-menu')) return;
      // A page (the Library, Sabha flow) holds pictures and is no show control itself: its ghost has none of them.
      if (!operatorTargetSafe(node, kind === 'page') || mode() === 'off') return;
      const item =
        kind === 'notice' || operatorNoticeHost(node)
          ? 'M1-09'
          : kind === 'dialog' || kind === 'sheet' || kind === 'page'
            ? 'M1-08'
            : 'M1-07';
      // The native UI has already acted; this ghost contains only paint, never a copied word or control.
      const channels = operatorChannels(item, mode(), 'close');
      if (!channels.length || cause() !== 'pointer') return;
      const panel =
        item === 'M1-08'
          ? (node.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]') ?? node)
          : node;
      const rect = panel.getBoundingClientRect();
      if (!operatorTargetVisible(panel)) return;
      const style = win.getComputedStyle(panel);
      // Native words/actions disappear immediately; construction is inside the runtime's factory gate.
      const key = keyFor(node, 'exit');
      const first = channels[0];
      if (!first) return;
      const request: OperatorRequest = {
        key,
        item,
        durationMs: ms(first.durationToken),
        cause: 'pointer',
        safe: () => !disposed && !doc.hidden && !doc.body.classList.contains('output'),
      };
      plans.set(request, {
        host: node,
        kind: 'face',
        channels,
        detached: true,
        exitBox: {
          rect,
          colour: style.backgroundColor,
          edge: style.borderTopColor,
          radius: style.borderRadius,
        },
      });
      runtime.play(request);
    },
  });
  root.dataset['operatorMotionLayer'] = '';
  const observation = () => {
    const current = runtime.observation();
    return {
      ...current,
      mode: mode(),
      savedMode: root.dataset['interfaceMotion'] ?? null,
      chip: root.dataset['chip'] ?? null,
      finePointer: fine.matches,
      recentInput: recentInput(),
      opened: root.hasAttribute('data-opened'),
      sinceShow: facts().sinceShow,
      systemReduced: reduce.matches,
      animationFactoryStarts,
      knobAnimationStarts,
      timerStarts: current.timerStarts + quietTimerStarts,
      activeTimers: current.activeTimers + (quietTimer === null ? 0 : 1),
      paintNodes: doc.querySelectorAll('[data-operator-motion-paint]').length,
    };
  };
  Reflect.set(root, OPERATOR_MOTION_OBSERVATION, observation);
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      'data-interface-motion',
      'data-console-motion30',
      'data-chip',
      'data-lit',
      'aria-selected',
      'aria-expanded',
      'aria-checked',
      'data-band-sweep',
      'data-arrangement',
      'hidden',
      'inert',
    ],
  });
  const listeners: [string, EventListener][] = [
    ['pointerdown', pointerDown],
    ['pointerup', pointerUp],
    ['pointercancel', pointerUp],
    ['pointerover', pointerOver],
    ['pointerout', pointerOut],
    ['pointermove', pointerMove],
    ['focusin', focused],
    ['drop', drop],
    ['scroll', scroll],
    ['dragstart', scroll],
    ['visibilitychange', sync],
  ];
  for (const [name, listener] of listeners) doc.addEventListener(name, listener, true);
  // Keys are heard on the window, before anything the page adds there: an open menu takes its Esc on the window and
  // stops it (Menu.tsx), and the key must still end the pointer's claim, so a close by a key leaves no ghost.
  win.addEventListener('keydown', keyboard, true);
  // The pointer's place kept across focus changes, forgotten when it leaves the window (wirePointerPlaces).
  const unwirePlaces = wirePointerPlaces(win, places);
  reduce.addEventListener('change', sync);
  fine.addEventListener('change', sync);
  forced.addEventListener('change', sync);
  return () => {
    disposed = true;
    choiceDots.forEach((a) => a.cancel());
    choiceDots.clear();
    clearQuiet();
    observer.disconnect();
    runtime.destroy();
    unshow();
    releaseOwner();
    for (const [name, listener] of listeners) doc.removeEventListener(name, listener, true);
    win.removeEventListener('keydown', keyboard, true);
    unwirePlaces();
    reduce.removeEventListener('change', sync);
    fine.removeEventListener('change', sync);
    forced.removeEventListener('change', sync);
    delete root.dataset['operatorMotionLayer'];
    if (Reflect.get(root, OPERATOR_MOTION_OBSERVATION) === observation)
      Reflect.deleteProperty(root, OPERATOR_MOTION_OBSERVATION);
  };
}
