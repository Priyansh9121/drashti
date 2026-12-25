import {
  closeSync,
  constants,
  fchmodSync,
  fdatasyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  writeSync,
} from 'node:fs';
import { type FileHandle, mkdir, open } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { CHAT_LOG_MAX, type ChatMessage, type ChatPerson, chatDay } from '../../shared/phones/chat';
import { syncFolderOfLater } from '../files/folder-sync';
import { throughLock, throughLockLater } from '../files/state-file';

/*
 * The chat logs (alpha.27; the owner, 9 Dec 2026: "we can delete chat in the chat option (for both)", then "but save
 * the logs"): every message of the chat kept on the Drashti computer, one plain-text file a day in the data folder's
 * chat/logs ("2026-12-09.txt"), for the operator to open (the Chat section's Chat logs). The chat itself still shows
 * the day only, and a message deleted for everyone or a Clear chat takes it off every screen; the log keeps it, and
 * says when it was deleted or cleared, and by whom, on a line of its own. The phones' page says so too.
 *
 * One line a happening, in this computer's time:
 *   10:03:10  Person 1: Placeholder words
 *             (a message's further lines, indented)
 *   10:04:00  Person 1 deleted their message of 10:03:10 (“Placeholder words”)
 *   10:30:00  The operator cleared the chat (12 messages)
 * Lines are only ever added, at the file's end (security review sec10 S3: never the whole file again): a file already
 * there for the day (Drashti restarted) is kept as it is, and the new lines follow it. A day's file holds at most
 * CHAT_LOG_MAX bytes; past it the day goes on in "2026-12-09-2.txt", then "-3"… (sec10 S2: no message goes
 * unrecorded however busy the chat), and the full one's last line says where. One that cannot be added to (something
 * else in its place) is left alone, and the next name is used.
 *
 * Kept as the chat's own file is (chat-store.ts): in the data folder, never the library (so never a backup, nor the
 * library a Report a Problem sends), in the chat's folder, this user's only (0600, a link in its place never
 * followed); added to a moment after a change, and what waits as Drashti quits. One queue, in order (review11 C1):
 * each addition opens its file off Main's thread (where a Windows scanner can hold it), puts its lines in at once on
 * Main's, then puts them on the disk off the thread again, before the next addition begins; at the quit, an addition
 * still opening is taken over, its lines first, so the log's last lines never land out of order. Drashti's own log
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

/** A busy chat's log is added to at most this often. */
const WRITE_AFTER_MS = 2000;
/** The further lines of a message, under its first one's words. */
const INDENT = ' '.repeat(10);
/** At most this many files for one day (one full, or that cannot be added to, and the next is used). */
const FILES_A_DAY = 20;
/** How much of a deleted message its deletion's line repeats (characters). */
const SNIPPET = 60;

/**
 * How a log is opened to add to it: at its end, made this user's only when it is new, and never through a link in its
 * place (POSIX; on Windows the data folder's own permissions decide, as for every secret).
 */
const APPEND =
  process.platform === 'win32'
    ? 'a'
    : constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW;

interface LogDay {
  day: string;
  /** Which of the day's files: 1 for "2026-12-09.txt", 2 for "2026-12-09-2.txt"… */
  n: number;
  file: string;
  /** Its bytes: on the disk, and waiting to be added. */
  size: number;
  /** The lines not added to the file yet, oldest first. */
  waiting: string;
  /** Made by this run and not added to yet: its folder's entry is put on the disk after its first addition. */
  made: boolean;
}

const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException | null)?.code ?? 'no code';

/**
 * An addition that put only part of its lines in (a disk filling part-way: a write says how much it took, and is not
 * tried again for the rest), said as the disk's own answer for it (review10 A3).
 */
const partWritten = (): Error =>
  Object.assign(new Error('only part of the lines written'), { code: 'ENOSPC' });

/** A name on one line, whatever it holds (a name is cleaned already: this is the log's own guard). */
const oneLine = (words: string): string => words.replace(/[\r\n\u0085\u2028\u2029]+/gu, ' ');

/** The start of a message's words, for its deletion's line: its first line, cut short with "…". */
function snippet(text: string): string {
  const first = text.split('\n')[0] ?? '';
  const chars = Array.from(first);
  const short = chars.length > SNIPPET ? chars.slice(0, SNIPPET).join('') : first;
  return short !== first || text.includes('\n') ? `${short}…` : short;
}

/** A log opened to add to, through a moment's Windows lock (a scanner): only the opening is tried again. */
async function openToAdd(file: string): Promise<FileHandle> {
  const got: { handle?: FileHandle } = {};
  await throughLockLater(async () => {
    got.handle = await open(file, APPEND, 0o600);
  });
  if (!got.handle) throw Object.assign(new Error('not opened'), { code: 'ENOENT' });
  return got.handle;
}

/** Whether something is at a name (a file, a folder, a link…): anything but "not there" counts. */
function taken(file: string): boolean {
  try {
    lstatSync(file);
    return true;
  } catch (error) {
    return codeOf(error) !== 'ENOENT';
  }
}

/** Whether a file's last byte is a line's end (or it is empty): a power cut can leave a line half added. */
function endsWithLine(file: string, size: number): boolean {
  if (size === 0) return true;
  const fd = openSync(file, 'r');
  try {
    const last = Buffer.alloc(1);
    readSync(fd, last, 0, 1, size - 1);
    return last[0] === 0x0a;
  } finally {
    closeSync(fd);
  }
}

export class ChatLogs implements ChatKeep {
  private readonly time: Intl.DateTimeFormat;
  private readonly date: Intl.DateTimeFormat;
  /** The file being added to now. */
  private current: LogDay | null = null;
  /** Files with lines still to add: the current one, and one before it (the day before, or a full one) meanwhile. */
  private readonly unwritten = new Set<LogDay>();
  private writeWaiting = false;
  private writing: Promise<void> = Promise.resolve();
  /** The addition under way whose lines are not in its file yet (its file still opening): the quit takes it over. */
  private opening: { day: LogDay; text: string } | null = null;
  private closed = false;
  /** The day nothing more could be kept for (every file of it full or refused): said once. */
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

  /** Where the logs are (the Chat section's Chat logs opens it, made if need be). */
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

  /**
   * Add what waits now, on Main's thread (Drashti quitting); nothing is taken after it. After the addition under way,
   * in one queue (review11 C1): one whose lines are in its file already is before these; one still opening its file is
   * taken over, its lines first (it stands down once open). Its own addition, failed before its lines are in, is tried
   * once more (its file held a moment on Windows is waited through first); nothing waits when nothing fails.
   */
  flush(): void {
    this.writeWaiting = false;
    this.closed = true;
    const opening = this.opening;
    this.opening = null;
    if (opening) {
      opening.day.waiting = opening.text + opening.day.waiting;
      this.unwritten.add(opening.day);
    }
    for (const day of this.unwritten) {
      if (day.waiting === '') continue;
      // The day's last lines have no later chance (review11 C1): an addition that failed before they were in is tried
      // once more. Once in, never again (they would be added twice), though its sync fails or only part went in (said).
      const put = { in: false };
      let failed = this.addNow(day, put);
      if (failed !== null && !put.in) failed = this.addNow(day, put);
      if (put.in) day.waiting = '';
      if (failed !== null)
        this.deps.log('warn', `Chat: the day’s chat log could not be kept on disk (${codeOf(failed.error)})`);
    }
  }

  /**
   * A day's waiting lines added at its file's end now, on Main's thread (the quit): what failed, or null. Its file's
   * opening waits through a moment's Windows lock (a scanner), as every addition's does (openToAdd), and only then.
   */
  private addNow(day: LogDay, put: { in: boolean }): { error: unknown } | null {
    try {
      mkdirSync(this.deps.folder, { recursive: true, mode: 0o700 });
      let fd = -1;
      throughLock(() => {
        fd = openSync(day.file, APPEND, 0o600);
      });
      try {
        if (process.platform !== 'win32') fchmodSync(fd, 0o600);
        const wrote = writeSync(fd, day.waiting);
        put.in = true;
        if (wrote < Buffer.byteLength(day.waiting)) throw partWritten();
        fdatasyncSync(fd);
      } finally {
        closeSync(fd);
      }
      return null;
    } catch (error) {
      return { error };
    }
  }

  /** The additions under way, done (tests; one that failed has said so in Drashti's log). */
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

  /** Lines added to today's log: a new day's file begun at the day's first line, the next file once one is full. */
  private add(lines: readonly string[]): void {
    if (this.closed) return;
    let day = this.today();
    if (!day) return;
    const text = `${lines.join('\n')}\n`;
    const bytes = Buffer.byteLength(text);
    if (day.size + bytes > CHAT_LOG_MAX) {
      const next = this.open(day.day, this.deps.now(), day.n + 1);
      if (!next) {
        this.lost(day.day);
        return;
      }
      // The full one says where the day goes on (one line past its most, so a reader follows).
      this.put(day, `${this.clock(this.deps.now())}  Continued in ${basename(next.file)}\n`);
      this.current = next;
      day = next;
    }
    this.put(day, text);
    this.changed();
  }

  private put(day: LogDay, text: string): void {
    day.waiting += text;
    day.size += Buffer.byteLength(text);
    this.unwritten.add(day);
  }

  private lost(day: string): void {
    if (this.lostDay === day) return;
    this.lostDay = day;
    this.deps.log('warn', 'Chat: no more of today’s chat could be kept in a chat log');
  }

  /** The day's log as it is now, begun (or found) at its first line; null when no file of it can be kept. */
  private today(): LogDay | null {
    const now = this.deps.now();
    const day = chatDay(now, this.deps.timeZone);
    if (this.current?.day === day) return this.current;
    if (this.lostDay === day) return null;
    const opened = this.open(day, now, 1);
    if (!opened) {
      this.lost(day);
      return null;
    }
    // The day before keeps its waiting lines (unwritten) until they are added, or Drashti quits.
    this.current = opened;
    return opened;
  }

  /**
   * The day's file from the `from`th on: one already there with room (kept as it is, the new lines after it), or a new
   * one with its heading. A full one, or something else in its place, is passed by.
   */
  private open(day: string, now: number, from: number): LogDay | null {
    const name = (n: number) => join(this.deps.folder, n === 1 ? `${day}.txt` : `${day}-${String(n)}.txt`);
    // The day goes on in its last file (Drashti restarted after one was full): never back in an earlier one.
    let start = from;
    for (let n = FILES_A_DAY; n > from; n--) {
      if (taken(name(n))) {
        start = n;
        break;
      }
    }
    for (let n = start; n <= FILES_A_DAY; n++) {
      const file = name(n);
      try {
        // A link in its place is never followed: passed by, as anything else not a plain file.
        const info = lstatSync(file);
        if (!info.isFile() || info.size >= CHAT_LOG_MAX) continue;
        // A line a power cut left half added ends before the next begins.
        const waiting = endsWithLine(file, info.size) ? '' : '\n';
        return { day, n, file, size: info.size + waiting.length, waiting, made: false };
      } catch (error) {
        if (codeOf(error) !== 'ENOENT') {
          this.deps.log('warn', `Chat: a chat log could not be read (${codeOf(error)}); a new one is begun`);
          continue;
        }
      }
      const part = n === 1 ? '' : `, part ${String(n)}`;
      const heading = `Drashti chat log, ${this.dayWords(now)} (this computer’s time)${part}\n\n`;
      return { day, n, file, size: Buffer.byteLength(heading), waiting: heading, made: true };
    }
    return null;
  }

  private changed(): void {
    if (this.writeWaiting) return;
    this.writeWaiting = true;
    const run = () => {
      if (!this.writeWaiting) return;
      this.writeWaiting = false;
      this.writing = this.writing.then(() => this.writeAll());
    };
    if (this.deps.later) this.deps.later(run);
    else setTimeout(run, WRITE_AFTER_MS).unref();
  }

  /** Each file's waiting lines added at its end, off Main's thread, one file after another, oldest first. */
  private async writeAll(): Promise<void> {
    for (const day of [...this.unwritten]) await this.write(day);
  }

  private async write(day: LogDay): Promise<void> {
    if (this.closed) return;
    const text = day.waiting;
    if (text === '') {
      if (day !== this.current) this.unwritten.delete(day);
      return;
    }
    // Taken now: lines added meanwhile wait for the next addition (never added twice). Until they are in the file, the
    // quit can take them over (flush).
    day.waiting = '';
    const mine = { day, text };
    this.opening = mine;
    let put = false;
    try {
      await mkdir(this.deps.folder, { recursive: true, mode: 0o700 });
      const opened = await openToAdd(day.file);
      try {
        if (process.platform !== 'win32') await opened.chmod(0o600);
        // Drashti quit meanwhile: its flush added these lines, in their place, before its own.
        if (this.opening !== mine) return;
        // In at once, on Main's thread, so nothing can come before them (review11 C1); tried once here, never twice
        // (it would add the lines twice).
        const wrote = writeSync(opened.fd, text);
        put = true;
        this.opening = null;
        if (wrote < Buffer.byteLength(text)) throw partWritten();
        await opened.datasync();
      } finally {
        await opened.close();
      }
      if (day.made) {
        day.made = false;
        // The new file's place in its folder on the disk too (privfiles27 F9); it never fails.
        await syncFolderOfLater(day.file);
      }
    } catch (error) {
      // The quit took these lines over (flush): what it could not do, it says itself.
      if (!put && this.opening !== mine) return;
      this.opening = null;
      // Not in the file: tried again with the next change, or as Drashti quits.
      if (!put) day.waiting = text + day.waiting;
      this.deps.log('warn', `Chat: the day’s chat log could not be kept on disk (${codeOf(error)})`);
      return;
    }
    if (day.waiting === '' && day !== this.current) this.unwritten.delete(day);
  }
}
