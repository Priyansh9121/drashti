import type { SimpleFeature } from '../../../shared/simple-features';
import { readSimpleFeatures } from '../../../shared/simple-features';

/** Run-only disclosure identities; neither a show command nor a persisted feature setting. */
export const TOOL_IDS = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'picture-in-picture',
  'qr-code',
  'midi',
  'osc',
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

/**
 * Pro Mode's tools: every one but Picture in Picture, which is the top bar's alone there (the owner, 11 Dec 2026 ~18:27:
 * "remove picture in picture from right side. only keep on top."; it replaced his "Keep both for 28"). Its own window
 * (pip/PipWindow.tsx) does all its panel did. Simple Mode's chosen Picture in Picture keeps its section.
 */
export const PRO_TOOL_IDS: readonly ToolId[] = TOOL_IDS.filter((id) => id !== 'picture-in-picture');
export type ToolDockMode = 'pro' | 'simple';
export type RovingToolKey = 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

export const isToolId = (id: unknown): id is ToolId =>
  typeof id === 'string' && (TOOL_IDS as readonly string[]).includes(id);

export interface ToolDockState {
  readonly mode: ToolDockMode;
  readonly chosen: readonly SimpleFeature[];
  readonly selected: Readonly<Record<ToolDockMode, ToolId | null>>;
  readonly roving: Readonly<Record<ToolDockMode, ToolId>>;
}

export type ToolDockEvent =
  | { type: 'select'; id: ToolId | null; toggle?: boolean }
  | { type: 'focus'; id: ToolId }
  | { type: 'mode'; mode: ToolDockMode }
  | { type: 'features'; chosen: readonly SimpleFeature[] };

export interface ToolFocusOwner {
  readonly id: ToolId;
  readonly kind: 'root' | 'portal' | 'trigger';
}

/** Extracted pre-hide decision, kept separate from DOM focus and service state. */
export function toolNeedingFocusRecovery(
  previous: ToolDockState,
  next: ToolDockState,
  focused: ToolFocusOwner | null,
): ToolId | null {
  if (focused === null || !eligibleToolIds(previous).includes(focused.id)) return null;
  const removed = next.mode !== previous.mode || !eligibleToolIds(next).includes(focused.id);
  if (focused.kind === 'trigger') return removed ? focused.id : null;
  const hidden = previous.selected[previous.mode] === focused.id && next.selected[next.mode] !== focused.id;
  return removed || hidden ? focused.id : null;
}

export function initialToolDockState(
  mode: ToolDockMode = 'pro',
  chosen: readonly SimpleFeature[] = [],
): ToolDockState {
  return {
    mode,
    chosen: readSimpleFeatures(chosen),
    selected: { pro: null, simple: 'audio' },
    roving: { pro: 'audio', simple: 'audio' },
  };
}

/** Reuse saved-choice normalization, including Sabha flow's share of the existing three-feature limit. */
export function eligibleToolIds(state: ToolDockState, mode = state.mode): readonly ToolId[] {
  if (mode === 'pro') return PRO_TOOL_IDS;
  return TOOL_IDS.filter((id) => id === 'audio' || state.chosen.some((feature) => feature === id));
}

export function reduceToolDock(state: ToolDockState, event: ToolDockEvent): ToolDockState {
  const mode = state.mode;
  if (event.type === 'mode') return event.mode === mode ? state : { ...state, mode: event.mode };
  if (event.type === 'features') {
    const chosen = readSimpleFeatures(event.chosen);
    if (chosen.length === state.chosen.length && chosen.every((id, i) => id === state.chosen[i]))
      return state;
    const next = { ...state, chosen };
    const eligible = eligibleToolIds(next, 'simple');
    const selected = state.selected.simple;
    return {
      ...next,
      selected: {
        ...state.selected,
        simple: selected === null || eligible.includes(selected) ? selected : 'audio',
      },
      roving: {
        ...state.roving,
        simple: eligible.includes(state.roving.simple) ? state.roving.simple : 'audio',
      },
    };
  }
  if (event.type === 'focus') {
    if (!eligibleToolIds(state).includes(event.id) || state.roving[mode] === event.id) return state;
    return { ...state, roving: { ...state.roving, [mode]: event.id } };
  }
  if (event.id !== null && !eligibleToolIds(state).includes(event.id)) return state;
  const selected = event.toggle && event.id === state.selected[mode] ? null : event.id;
  if (selected === state.selected[mode]) return state;
  return {
    ...state,
    selected: { ...state.selected, [mode]: selected },
    roving: selected === null ? state.roving : { ...state.roving, [mode]: selected },
  };
}

/** Only local, unmodified toolbar navigation calls this; it never selects a tool. */
export function nextRovingTool(eligible: readonly ToolId[], from: ToolId, key: RovingToolKey): ToolId | null {
  if (eligible.length === 0) return null;
  const first = eligible[0] ?? null;
  const last = eligible.at(-1) ?? null;
  if (key === 'Home') return first;
  if (key === 'End') return last;
  const index = eligible.indexOf(from);
  if (index < 0) return key === 'ArrowUp' ? last : first;
  return eligible[(index + (key === 'ArrowUp' ? -1 : 1) + eligible.length) % eligible.length] ?? null;
}
