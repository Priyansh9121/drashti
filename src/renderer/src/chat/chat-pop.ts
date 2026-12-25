import type { ChatMessage } from '../../../shared/phones/chat';
import { cutText } from '../../../shared/words/text';
import { LINE_AFTER_HOLD_MS } from '../library/undo/undo';

export const CHAT_POP_MS = 10_000;
/** Its fade uses the operator transient exit token, read by ChatPop.tsx and its CSS. */
export const CHAT_POP_FADE_TOKEN = 'dur-surface-exit';
export const CHAT_POP_CHARS = 160;

export interface ChatPop {
  message: ChatMessage;
  more: number;
  at: number;
  /** While the pointer rests on it: since when. Its time stands still, as the Undo line's does (alpha.31). */
  held?: number | undefined;
}

export type PopPhase = 'up' | 'leaving' | 'gone';

export function arrivals(
  before: readonly ChatMessage[] | null,
  messages: readonly ChatMessage[],
  meId: string,
): ChatMessage[] {
  if (before === null) return [];
  const seen = new Set(before.map((m) => m.id));
  return messages.filter((m) => !seen.has(m.id) && m.from.id !== meId);
}

/** `fade`: the fade's length in ms (0 with reduced motion or interface motion Off). */
export function popPhase(pop: ChatPop | null, now: number, fade: number): PopPhase {
  if (pop?.held !== undefined) return 'up';
  if (!pop || now >= pop.at + CHAT_POP_MS + fade) return 'gone';
  return now < pop.at + CHAT_POP_MS ? 'up' : 'leaving';
}

export function popChangesAt(pop: ChatPop | null, now: number, fade: number): number | null {
  const phase = popPhase(pop, now, fade);
  if (!pop || phase === 'gone' || pop.held !== undefined) return null;
  return pop.at + CHAT_POP_MS + (phase === 'leaving' ? fade : 0);
}

export function popAfter(
  pop: ChatPop | null,
  came: readonly ChatMessage[],
  now: number,
  fade: number,
): ChatPop | null {
  const message = came.at(-1);
  if (!message) return pop;
  return {
    message,
    more: came.length - 1 + (pop && popPhase(pop, now, fade) !== 'gone' ? pop.more + 1 : 0),
    at: now,
    held: pop?.held === undefined ? undefined : now,
  };
}

/** The pointer on it, or gone from it: it goes on with what it had left then, and at least the Undo line's 2 s. */
export function popHeld(pop: ChatPop | null, on: boolean, now: number): ChatPop | null {
  if (!pop || on === (pop.held !== undefined)) return pop;
  if (on) return { ...pop, held: now };
  const left = pop.at + CHAT_POP_MS - (pop.held ?? now);
  return { ...pop, held: undefined, at: now - CHAT_POP_MS + Math.max(left, LINE_AFTER_HOLD_MS) };
}

/**
 * Bound the words without cutting a letter (cutText: a conjunct whole on an older browser's engine too, and whole
 * letters where there is no Intl.Segmenter); CSS also clamps wrapped text to two lines.
 */
export function popText(text: string): string {
  const lines = text.split('\n');
  const two = lines.slice(0, 2).join('\n');
  if (two.length < CHAT_POP_CHARS && lines.length <= 2) return two;
  return `${cutText(two, CHAT_POP_CHARS - 1).trimEnd()}…`;
}

export function popWords(pop: ChatPop): { from: string; text: string; more: string | null } {
  return {
    from: `Chat from ${pop.message.from.name}:`,
    text: popText(pop.message.text),
    more: pop.more ? `and ${String(pop.more)} more` : null,
  };
}
