import { mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { CHAT_LOG_MAX, type ChatMessage, type ChatPerson, chatDay } from '../../shared/chat';
import { syncFolderOfLater } from '../folder-sync';
import { renameThroughLock, writePrivateBeside, writePrivateState } from '../state-file';

/*
 * The chat logs (alpha.27; the owner, 9 Dec 2026: "we can delete chat in the chat option (for both)", then "but save
 * the logs"): every message of the chat kept on the Drashti computer, one plain-text file a day in the data folder's
 * chat/logs ("2026-12-09.txt"), for the operator to open (the Chat section's Open chat logs). The chat itself still
 * shows the day only, and a message deleted for everyone or a Clear chat takes it off every screen; the log keeps it,
 * and says when it was deleted or cleared, and by whom, on a line of its own.
 *
 * One line a happening, in this computer's time:
 *   10:03:10  Person 1: Placeholder words
 *             (a message's further lines, indented)
 *   10:04:00  Person 1 deleted their message of 10:03:10 (“Placeholder words”)
 *   10:30:00  The operator cleared the chat (12 messages)
 * Lines are only ever added: a file already there for the day (Drashti restarted) is kept as it is, and the new lines
 * follow it. One that cannot be read is left alone, and the day's later lines go to "2026-12-09-2.txt" beside it.
 *
 * Kept as the chat's own file is (chat-store.ts): in the data folder, never the library (so never a backup, nor the
 * library a Report a Problem sends), in the chat's folder, this user's only; written a moment after a change, whole or
 * not at all (beside, then moved into place), off Main's thread, and what waits as Drashti quits. Drashti's own log
 * never hears a word or a name of it: only what happened, with an error's code. Nothing here deletes a log: they are
 * the operator's, kept until the operator deletes them.
 */

export interface ChatLogsDeps {
  /** The logs' folder, in the data folder (chat/logs). */
  folder: string;
  now(): number;
  /** Tests: the time zone the day and the times are read in (else this computer's). */
  timeZone?: string;
  /** When to write what changed (a moment later, once for several changes). Left out: 2 seconds later. */
  later?(run: () => void): void;
  log(level: 'info' | 'warn', message: string): void;
}

/** What the chat keeps in its logs (chat-service.ts), each as it happens. */
export interface ChatKeep {
  message(message: ChatMessage): void;
  /** A message deleted for everyone, and who deleted it (its sender, or the operator). */
  deleted(message: ChatMessage, by: ChatPerson): void;
  /** The operator's Clear chat, and how many messages it took off the screens. */
  cleared(count: number): void;
}

/** A busy chat's log is written at most this often. */
const WRITE_AFTER_MS = 2000;
/** The further lines of a message, under its first one's words. */
const INDENT = ' '.repeat(10);
/** At most this many files for one day (one that cannot be read is left alone, and the next is used). */
const FILES_A_DAY = 20;
/** How much of a deleted message its deletion's line repeats (characters). */
const SNIPPET = 60;

interface LogDay {
  day: string;
  file: string;
  /** The day's file as it is to be: what was there at the start, then each line added since. */
  text: string;
  /** How much of `text` is on the disk (it only grows). */
  saved: number;
  /** Past CHAT_LOG_MAX: nothing more is added (the line saying so is). */
  full: boolean;
}

const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException | null)?.code ?? 'no code';

/** A name on one line, whatever it holds (a name is cleaned already: this is the log's own guard). */
const oneLine = (words: string): string => words.replace(/[\r\n\u0085\u2028\u2029]+/gu, ' ');

/** The start of a message's words, for its deletion's line: its first line, cut short with "…". */
function snippet(text: string): string {
  const first = text.split('\n')[0] ?? '';
  const chars = Array.from(first);
  const short = chars.length > SNIPPET ? chars.slice(0, SNIPPET).join('') : first;
  return short !== first || text.includes('\n') ? `${short}…` : short;
}

export class ChatLogs implements ChatKeep {
  private readonly time: Intl.DateTimeFormat;
  private readonly date: Intl.DateTimeFormat;
  /** The day being written, and the one before it while its last write may still be under way. */
  private current: LogDay | null = null;
  private previous: LogDay | null = null;
  private readonly waiting = new Set<LogDay>();
  private writeWaiting = false;
  private writing: Promise<void> = Promise.resolve();
  /** Each file's newest write: an older one still waiting is never written. */
  private readonly generations = new Map<string, number>();
  private closed = false;
  /** The day nothing could be kept for (every file refused): said once. */
  private lostDay: string | null = null;

  constructor(private readonly deps: ChatLogsDeps) {
    const timeZone = deps.timeZone;
    this.time = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    this.date = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  /** Where the logs are (the Chat section's Open chat logs opens it, made if need be). */
  folder(): string {
    return this.deps.folder;
  }

  /** The logs' folder, made (this user's only) when it is not there yet. */
  makeFolder(): string {
    mkdirSync(this.deps.folder, { recursive: true, mode: 0o700 });
    return this.deps.folder;
  }

  message(message: ChatMessage): void {
    const [first = '', ...rest] = message.text.split('\n');
    const lines = [`${this.clock(message.at)}  ${oneLine(message.from.name)}: ${first}`];
    for (const line of rest) lines.push(line === '' ? '' : `${INDENT}${line}`);
    this.add(lines);
  }

  deleted(message: ChatMessage, by: ChatPerson): void {
    const what = `message of ${this.clock(message.at)} (“${snippet(message.text)}”)`;
    const line =
      by.id === message.from.id
        ? `${oneLine(by.name)} deleted their ${what}`
        : `${oneLine(by.name)} deleted ${oneLine(message.from.name)}’s ${what}`;
    this.add([`${this.clock(this.deps.now())}  ${line}`]);
  }

  cleared(count: number): void {
    const messages = count === 1 ? '1 message' : `${String(count)} messages`;
    this.add([`${this.clock(this.deps.now())}  The operator cleared the chat (${messages})`]);
  }

  /** Write what waits now, on Main's thread (Drashti quitting): no write under way after it lands over it. */
  flush(): void {
    this.writeWaiting = false;
    this.closed = true;
    this.waiting.clear();
    for (const day of [this.previous, this.current]) {
      if (!day || day.saved === day.text.length) continue;
      this.generations.set(day.file, (this.generations.get(day.file) ?? 0) + 1);
      this.writeNow(day);
    }
  }

  /** The writes under way, done (tests; a write that failed has said so in Drashti's log). */
  settled(): Promise<void> {
    return this.writing;
  }

  /** "Wednesday 25 November 2026", the same on every computer (a locale's own commas left out). */
  private dayWords(now: number): string {
    const parts = this.date.formatToParts(new Date(now));
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
    return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
  }

  private clock(at: string | number): string {
    const d = new Date(at);
    return Number.isNaN(d.getTime()) ? '--:--:--' : this.time.format(d);
  }

  /** Lines added to today's log (a new day's file begun first, at the day's first line). */
  private add(lines: readonly string[]): void {
    if (this.closed) return;
    const day = this.today();
    if (!day || day.full) return;
    const text = `${lines.join('\n')}\n`;
    if (day.text.length + text.length > CHAT_LOG_MAX) {
      day.full = true;
      day.text += `${this.clock(this.deps.now())}  This day’s chat log is full: later messages are not kept in it\n`;
      this.deps.log('warn', 'Chat: the day’s chat log is full; later messages are not kept in it');
    } else day.text += text;
    this.changed(day);
  }

  /** The day's log as it is now, begun (or found) at its first line; null when no file of it can be kept. */
  private today(): LogDay | null {
    const now = this.deps.now();
    const day = chatDay(now, this.deps.timeZone);
    if (this.current?.day === day) return this.current;
    if (this.lostDay === day) return null;
    const opened = this.open(day, now);
    if (!opened) {
      this.lostDay = day;
      this.deps.log('warn', 'Chat: no chat log could be kept for today');
      return null;
    }
    // The day before stays until its last write is in (a quit's flush writes it too, if it is not).
    if (this.current && this.current.saved !== this.current.text.length) this.previous = this.current;
    else this.previous = null;
    this.current = opened;
    return opened;
  }

  /** The day's file: one already there (kept as it is, the new lines after it), or a new one with its heading. */
  private open(day: string, now: number): LogDay | null {
    for (let n = 1; n <= FILES_A_DAY; n++) {
      const file = join(this.deps.folder, n === 1 ? `${day}.txt` : `${day}-${String(n)}.txt`);
      let text: string;
      try {
        const info = statSync(file);
        // Something else in its place, or more than a day's log can be: left alone, the next name tried.
        if (!info.isFile() || info.size > CHAT_LOG_MAX * 4) continue;
        text = readFileSync(file, 'utf8');
      } catch (error) {
        if (codeOf(error) === 'ENOENT') {
          const heading = `Drashti chat log, ${this.dayWords(now)} (this computer’s time)\n\n`;
          return { day, file, text: heading, saved: 0, full: false };
        }
        this.deps.log(
          'warn',
          `Chat: the day’s chat log could not be read (${codeOf(error)}); a new one is begun`,
        );
        continue;
      }
      if (text !== '' && !text.endsWith('\n')) text += '\n';
      return { day, file, text, saved: text.length, full: text.length >= CHAT_LOG_MAX };
    }
    return null;
  }

  private changed(day: LogDay): void {
    this.waiting.add(day);
    if (this.writeWaiting) return;
    this.writeWaiting = true;
    const run = () => {
      if (!this.writeWaiting) return;
      this.writeWaiting = false;
      for (const d of this.waiting) this.writeLater(d);
      this.waiting.clear();
    };
    if (this.deps.later) this.deps.later(run);
    else setTimeout(run, WRITE_AFTER_MS).unref();
  }

  /** The day's log as it is now, written off Main's thread, one write at a time; an older one never lands last. */
  private writeLater(day: LogDay): void {
    const generation = (this.generations.get(day.file) ?? 0) + 1;
    this.generations.set(day.file, generation);
    const text = day.text;
    this.writing = this.writing.then(() => this.write(day, text, generation));
  }

  private async write(day: LogDay, text: string, generation: number): Promise<void> {
    const stale = () => this.closed || this.generations.get(day.file) !== generation;
    if (stale()) return;
    const temp = `${day.file}.writing`;
    try {
      await mkdir(this.deps.folder, { recursive: true, mode: 0o700 });
      await writePrivateBeside(temp, text);
      if (stale()) {
        await rm(temp, { force: true });
        return;
      }
      // Moved into place on Main's thread at once after the check, as the chat's own file is (chat-store.ts).
      renameThroughLock(temp, day.file);
      day.saved = Math.max(day.saved, text.length);
      if (this.previous === day && day.saved === day.text.length) this.previous = null;
      await syncFolderOfLater(day.file);
    } catch (error) {
      this.deps.log('warn', `Chat: the day’s chat log could not be kept on disk (${codeOf(error)})`);
      try {
        await rm(temp, { force: true });
      } catch {
        // Nothing more to do.
      }
    }
  }

  private writeNow(day: LogDay): void {
    // Its own name: a write under way off the thread has its own.
    const temp = `${day.file}.quitting`;
    try {
      mkdirSync(this.deps.folder, { recursive: true, mode: 0o700 });
      writePrivateState(day.file, day.text, { beside: temp });
      day.saved = day.text.length;
    } catch (error) {
      this.deps.log('warn', `Chat: the day’s chat log could not be kept on disk (${codeOf(error)})`);
      try {
        rmSync(temp, { force: true });
      } catch {
        // Nothing more to do.
      }
    }
  }
}
