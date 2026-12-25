import {
  appendFileSync,
  close,
  closeSync,
  constants,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  write as writeAt,
  writeSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { dayOf, nextDayStart } from '../../shared/help/log-period';
import { redact } from '../stream/redact';

/*
 * The main process's log: to the console, and to files in the data folder once startLogFile() has run (alpha.21, the
 * owner's "for all users there should be a log of everythiing as we expect more than 100, if someone has issue, i
 * should identify and troubleshoot based in logs", and his "Yes, that plan"): one file a day, by this computer's own
 * days. Today's lines go to logs/drashti.log; at the day's end (or at a start on a later day) it becomes
 * drashti-YYYY-MM-DD.log, its day's. A day fuller than a part goes on in a new part (drashti-YYYY-MM-DD.2.log, .3...).
 * The files are kept 30 days, and all of them together within a total size: past it, the oldest go first, never the
 * file being written. Each new file begins with a header saying who wrote it (setLogHeader). Log lines carry counts and
 * ids, never library content: the home folder is written as ~ and file URLs are left out, as a safety net for a path
 * in an error message. Tests can have every line written to one more file as well (startLogCopy).
 *
 * Drashti's own log is written in the background (B016, 16 Dec 2026): each line is in the file a turn or so after it
 * was said, never with the main process waiting on the disk for it. A computer short of memory moves memory to its
 * disk, and a busy disk held each line's write for up to a second; the main process, which carries every slide
 * change and lower third, stood still meanwhile (the Performance check: 1.1 s in one write). Lines still go in the
 * order said, each to the file's end as appendFileSync put them: a second Drashti started on the same data folder (a
 * second double-click, before it learns it is the second and quits) puts its lines between this one's, never over
 * them (sc-secrev's F1). At the process's end whatever is left is written at once (flushLog). startLogFile writes each
 * line at once unless asked (the end-to-end tests read the log as Drashti runs).
 */

type Level = 'info' | 'warn' | 'error';

interface Sink {
  dir: string;
  partBytes: number;
  totalBytes: number;
  days: number;
  now: () => number;
  /** The day drashti.log holds, and when the next one begins (ms). */
  day: string;
  dayEnds: number;
  size: number;
  /** A move of drashti.log that failed, said in the log with the next line (once). */
  unmoved: string | null;
  /** A full part's move failed: the day goes on in drashti.log, not tried again until the next day. */
  holdParts: boolean;
  /** Its lines written in the background (B016), not at once. */
  background: boolean;
  /** drashti.log as the background writer holds it, opened at its first line. */
  held: Held | null;
}

/**
 * A file the background writer writes (B016): opened once, for appending, so each write goes to its end whoever else
 * wrote there meanwhile (another Drashti on the same data folder: F1), never at a place this process counted for itself.
 */
interface Held {
  fd: number;
  /** Its chunks not yet written. */
  left: number;
  /** Let go (its file moved to its day, or a new log begun): closed once its last chunk is written. */
  retired: boolean;
  closed: boolean;
}

/** Text for a file the background writer holds. */
interface Chunk {
  held: Held;
  /** Where this process counts it in the file: only for putting chunks that follow each other in one write. */
  at: number;
  bytes: Buffer;
  /** Written, or given up on. */
  done: boolean;
}

/** The background writer's chunks in the order said, from the one being written on. */
let chunks: Chunk[] = [];
/** The file a write is going to, while one is. */
let writing: Held | null = null;
/** A write asked for, to come once this turn's lines are in (one write for them all). */
let soon = false;
/** Waiting for every chunk to be written (logSettled). */
let settled: (() => void)[] = [];
/** flushLog runs at the process's end, once whichever log asked for it first. */
let flushAtExit = false;
/** One write's most (bytes): a long backlog goes in pieces. */
const WRITE_MAX = 1024 * 1024;

let sink: Sink | null = null;
/** Tests only (index.ts: never a packaged Drashti): one more file every line goes to, never rotated. */
let copy: string | null = null;
/** Who writes the log, for each new file's first line. */
let header: (() => string) | null = null;
const daysListeners = new Set<() => void>();
const HOME = homedir();
const FILE = 'drashti.log';
/** A day's file (its first part), or a later part of it. */
const DATED = /^drashti-(\d{4}-\d{2}-\d{2})(?:\.(\d+))?\.log$/u;
/** An earlier Drashti's numbered files (up to alpha.20: drashti.1.log to drashti.4.log, oldest last). */
const NUMBERED = /^drashti\.(\d+)\.log$/u;

/** At most this much in one file of a day: about 10 MB. */
export const LOG_PART_BYTES = 10 * 1024 * 1024;
/** All the log's files together at most: about 100 MB. */
export const LOG_TOTAL_BYTES = 100 * 1024 * 1024;
/** The days kept: today and the 29 before it. */
export const LOG_DAYS = 30;

/**
 * One character of an address's first part: any letter (accented, or with a combining mark), digit or . _ % + -
 * (D21).
 */
const EMAIL_CH = String.raw`[\p{L}\p{M}\p{N}._%+-]`;
/** A picture's own kinds of file. */
const PICTURES = 'png jpe?g gif webp svg heic avif tiff? bmp ico'
  .split(' ')
  .flatMap((p) => [p, p.toUpperCase()]);
/** A picture's scale suffix (logo@2x.png, icon@3x.webp): a file's name, never an address (D21). */
const SCALED = String.raw`[1-9]x\.(?:${PICTURES.join('|')})(?!\.?[\p{L}\p{N}-])`;
/**
 * One character of an address's domain: any letter (accented, or with a combining mark), digit or -, so an
 * internationalised name is an address too (logidn); punycode (xn--…) is plain letters, digits and -.
 */
const DOMAIN_CH = String.raw`[\p{L}\p{M}\p{N}-]`;
/** Between a domain's names: a dot, or an ideographic or full-width one (U+3002, U+FF0E, U+FF61; logdots). */
const DOMAIN_DOT = String.raw`[.\u3002\uFF0E\uFF61]`;
/**
 * An e-mail address (a Gmail let in, say): never in a log or a diagnostics file (alpha.21, logs (b)); its @ also
 * full-width or URL-encoded (SEC-4). Its last part is letters, of any script (logidn).
 */
const EMAIL_BODY = String.raw`${EMAIL_CH}+(?:@|\uFF20|%40)(?!${SCALED})${DOMAIN_CH}+(?:${DOMAIN_DOT}${DOMAIN_CH}+)*${DOMAIN_DOT}[\p{L}\p{M}]{2,}`;
/**
 * Found only where its run of letters starts, so a long run is read once, not once from each of its characters
 * (X09 S1, log-scrub-speed.test.ts).
 */
const EMAIL = new RegExp(String.raw`(?<!${EMAIL_CH})${EMAIL_BODY}`, 'gu');
/** An address glued to the one before it (…org%2Cquinn@…, …org_quinn@…): tried once, where that one ended. */
const EMAIL_GLUED = new RegExp(EMAIL_BODY, 'uy');

/**
 * Every e-mail address hidden, as a plain replace of EMAIL_BODY hides them, and in one pass (review3's M1 on X09 S1).
 * The scan starts an address only where a run starts. Right after an address, the next one is tried once where it
 * ended, as a plain replace would; if none starts there, none starts later in that run either.
 */
function hideEmails(text: string): string {
  let out = '';
  let from = 0;
  EMAIL.lastIndex = 0;
  for (let found = EMAIL.exec(text); found; found = EMAIL.exec(text)) {
    out += `${text.slice(from, found.index)}[email]`;
    let end = found.index + found[0].length;
    for (EMAIL_GLUED.lastIndex = end; EMAIL_GLUED.test(text); EMAIL_GLUED.lastIndex = end) {
      out += '[email]';
      end = EMAIL_GLUED.lastIndex;
    }
    from = end;
    EMAIL.lastIndex = end;
  }
  return out + text.slice(from);
}

/*
 * The rest of what scrub() takes out (the security audit's SEC-4, X09): a path, a user's name, a credential or an
 * address's user in any form a line can carry it: with \ doubled (or more) as JSON writes it, with / for \,
 * URL-encoded, in a file address, in any case. Only those shapes: ordinary words, numbers, slide text and the log's
 * own fields (id=, fps=, code=1, a media file's sha256 name) stay as they are (log-scrub.test.ts holds both sides).
 */

/** A path's separator as a line may carry it: / or \, or either URL-encoded. */
const SEP = String.raw`(?:[\\/]|%2[Ff]|%5[Cc])`;
const escapeText = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** One part of a path as a line may carry it: as it is, or URL-encoded. */
const pathPart = (p: string) => `(?:${[...new Set([p, encodeURIComponent(p)])].map(escapeText).join('|')})`;
const homeParts = (home: string) => home.split(/[\\/]+/u).filter((p) => p !== '');
const DRIVE = /^[A-Za-z]:$/u;

/** This computer's home folder in any of those forms, or null when it has none worth the name ("/", "C:\"). */
function homeIn(home: string): RegExp | null {
  const parts = homeParts(home);
  if (!parts.some((p) => !DRIVE.test(p))) return null;
  const lead = /^[\\/]/u.test(home) ? SEP : '';
  return new RegExp(`${lead}${parts.map(pathPart).join(`${SEP}+`)}(?![\\p{L}\\p{N}_-])`, 'giu');
}

/**
 * Everyday words a folder is often called (D20, accepted 3 Dec): an account so named would hide that word in every
 * path the log has, so it is not looked for elsewhere. Its home folder is still ~, and anyone's own folder [user].
 */
const NO_ONE_NAMED = new Set([
  'media',
  'stream',
  'church',
  'user',
  'admin',
  'administrator',
  'owner',
  'guest',
  'drashti',
]);

/**
 * This computer's user's name (its home folder's last part) as a whole folder anywhere else; null if too short or an
 * everyday word.
 */
function nameIn(home: string): RegExp | null {
  const name = homeParts(home).at(-1) ?? '';
  if (name.length < 3 || DRIVE.test(name) || NO_ONE_NAMED.has(name.toLowerCase())) return null;
  return new RegExp(`(?<=${SEP})${pathPart(name)}(?=${SEP}|$|[\\s"',;)\\]}])`, 'giu');
}

const HOME_AT = homeIn(HOME);
const NAME_AT = nameIn(HOME);

/** One letter of a user's name in a path: not a separator, a space, a quote or a character no file name holds. */
const NAME_CH = String.raw`(?:[^\\/\s"'<>|:*?%]|%(?!2[Ff]|5[Cc])[0-9A-Fa-f]{2})`;
/**
 * Anyone's own folder, this computer's or another's (a node's, an old path): /Users, /home or C:\Users, then the name
 * (with spaces in it when the path goes on). Never Shared, Public or Default; never a web address's /home/ (the path
 * must start the word).
 */
const USER_FOLDER = new RegExp(
  String.raw`(?<=^|[\s"'=(:\[,;{<>|]|%3[Aa]|%22|%3[Dd]|%20)(${SEP}+(?:Users|home)${SEP}+)` +
    String.raw`(?!(?:Shared|Public|Default)(?:${SEP}|$|[\s"']))` +
    String.raw`(?:${NAME_CH}+(?: +${NAME_CH}+)*(?=${SEP})|${NAME_CH}+)`,
  'giu',
);

/** A name, as it is, Capitalised or in capitals. */
const anyCase = (w: string) => `${w}|${w.charAt(0).toUpperCase()}${w.slice(1)}|${w.toUpperCase()}`;
/**
 * A credential's name, alone or after words (access_token, stream-key, streamKey, myStreamKey, API_KEY,
 * googleAccessToken: X09 N1). The words before it are bounded, each at most 32 characters and at most 8 of them: a
 * word can be read as one hump or as two, and with no bound "aB_aB_…" or goLive_slideId_… is tried every way it
 * splits, twice as long for each more piece (X09 S1, log-scrub-speed.test.ts). Keep both bounds.
 */
const SECRET_NAME = (names: readonly string[]) =>
  String.raw`(?:[A-Za-z0-9]{1,32}[_-]|[A-Za-z0-9][a-z0-9]{0,31}(?=[A-Z])){0,8}(?:${names.map(anyCase).join('|')})`;
/** Named so in a line or a JSON field: never code= or k= there (an exit code, a count). */
const TEXT_SECRETS = 'token secret password passwd pwd passphrase signature key hmac'.split(' ');
/** Named so in an address's query or fragment, where code= and k= are credentials as well. */
const URL_SECRETS = [...TEXT_SECRETS, 'sig', 'auth', 'code', 'k', 'streamid', 'apikey', 'streamkey'];
/** A credential's name in a line or a JSON field. */
const FIELD_SECRET = SECRET_NAME([...TEXT_SECRETS, 'apikey', 'streamkey', 'streamid']);

/** ?code=…, &k=…, #access_token=…, plain or URL-encoded (%3Fcode%3D…). */
const URL_PARAM = new RegExp(
  String.raw`((?:[?&#]|%3[Ff]|%26|%23)${SECRET_NAME(URL_SECRETS)}(?:=|%3[Dd]))(?:(?!%26|%23)[^&#\s"'<>])+`,
  'gu',
);
/** key=…, token=…, stream_key=… in a line. */
const TEXT_PARAM = new RegExp(
  String.raw`(?<![\p{L}\p{N}_.-])(${FIELD_SECRET}=)(?!\[hidden\])[^\s"'&,;)}\]]+`,
  'gu',
);
/**
 * "token":"…", \"password\":\"…\" (JSON in JSON), "password":1234. It starts only at the first \ before its ", so
 * a long run of \ is read once (X09 S1).
 */
const JSON_FIELD = new RegExp(
  String.raw`((?<!\\)\\*"${FIELD_SECRET}\\*"\s*:\s*)(?:(\\*")(?:(?!\2)[^\r\n])*\2|(?!\[hidden\])[^\s,}\]"\\]+)`,
  'gu',
);
/** Authorization: Bearer …, "Authorization":"Basic …", proxy-authorization=…: the scheme stays, the value goes. */
const AUTHORIZATION =
  /(\bauthorization\\*"?\s*[:=]\s*\\*"?\s*)((?:bearer|basic|digest|token|negotiate)\s+)?[^\s"',;}\\]+/giu;
/** A bearer token anywhere: 16 or more of a token's characters, with a digit or a mark among them (not a word). */
const BEARER = /\b(bearer\s+)(?=[A-Za-z0-9._~+/-]*[0-9._~+/-])[A-Za-z0-9._~+/-]{16,}=*/giu;
/** A webhook's signing secret. */
const HOOK_SECRET = /\bwhsec_[A-Za-z0-9+/=_-]+/gu;
/** An address's user (and password): scheme://user:password@host. A scheme is at most 32 characters (X09 S1). */
const USER_INFO = /\b([a-z][a-z0-9+.-]{0,31}:\/\/)[^\s/?#@"'<>]+@/giu;
/** The same, URL-encoded: %3A%2F%2Fuser%3Apassword%40host. */
const USER_INFO_ENCODED = /(%3A%2F%2F)(?:(?!%2F|%40)[^\s&"'/@<>])+%40/giu;
/** The key part of an rtmp(s) address, URL-encoded (redact() has it as it is). */
const RTMP_ENCODED =
  /(rtmps?%3A%2F%2F(?:(?!%2F)[^\s&"'/<>])+%2F(?:(?!%2F)[^\s&"'/<>])*)%2F(?!\[stream key\])(?:(?!%26|%23)[^\s&#"'<>])+/giu;

/**
 * No paths in the log: the home folder becomes ~, anyone's own folder [user], and file URLs go; nor any credential,
 * an address's user, an e-mail address or a stream key, in any form a line carries them (SEC-4).
 */
export function scrub(text: string): string {
  let out = HOME_AT ? text.replace(HOME_AT, '~') : text;
  out = out.replace(USER_FOLDER, '$1[user]');
  if (NAME_AT) out = out.replace(NAME_AT, '[user]');
  out = out.replace(/file:\/\/[^\s"')]+/gu, 'file://…');
  out = out.replace(/file%3A%2F%2F[^\s"')&]+/giu, 'file://…');
  out = out.replace(USER_INFO, '$1[hidden]@').replace(USER_INFO_ENCODED, '$1[hidden]%40');
  out = out.replace(
    AUTHORIZATION,
    (_all: string, head: string, scheme: string | undefined) => `${head}${scheme ?? ''}[hidden]`,
  );
  out = out.replace(BEARER, '$1[hidden]').replace(HOOK_SECRET, '[hidden]');
  out = out.replace(URL_PARAM, '$1[hidden]').replace(TEXT_PARAM, '$1[hidden]');
  out = out.replace(JSON_FIELD, (_all: string, head: string, quote: string | undefined) =>
    quote === undefined ? `${head}[hidden]` : `${head}${quote}[hidden]${quote}`,
  );
  out = hideEmails(out);
  // The key part of any RTMP address, whatever wrote the line (Session 28; the skills review's MED-4).
  return redact(out).replace(RTMP_ENCODED, '$1%2F[stream key]');
}

function detailText(detail: unknown): string {
  if (detail === undefined) return '';
  if (detail instanceof Error)
    return ` ${detail.name}: ${detail.message}${detail.stack ? `\n${detail.stack}` : ''}`;
  try {
    return ` ${JSON.stringify(detail)}`;
  } catch {
    return ' (a value that cannot be written)';
  }
}

const datedName = (day: string, part: number) =>
  part <= 1 ? `drashti-${day}.log` : `drashti-${day}.${String(part)}.log`;

/** A kept file of an earlier day: its day and part, or null for any other file. */
function datedOf(name: string): { day: string; part: number } | null {
  const m = DATED.exec(name);
  return m?.[1] ? { day: m[1], part: Number(m[2] ?? 1) } : null;
}

/** The earlier days' files in the folder, oldest first (by day, then part). */
function datedFiles(dir: string): { name: string; day: string; part: number }[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .flatMap((name) => {
      const d = datedOf(name);
      return d ? [{ name, ...d }] : [];
    })
    .sort((a, b) => (a.day === b.day ? a.part - b.part : a.day < b.day ? -1 : 1));
}

/** Move a finished file to its day's next part (after any part of that day already kept). */
function moveToDay(dir: string, from: string, day: string): void {
  const last = datedFiles(dir)
    .filter((f) => f.day === day)
    .reduce((n, f) => Math.max(n, f.part), 0);
  renameSync(join(dir, from), join(dir, datedName(day, last + 1)));
}

/** Each file's first line names its day (headerLine). */
const HEADER_DAY = /^\S+ \[info\] Drashti’s log of (\d{4}-\d{2}-\d{2}) /u;

/** The day a file holds: as its first line names it, else (an earlier Drashti's) by when it was last written. */
function fileDay(file: string): string {
  try {
    const fd = openSync(file, 'r');
    try {
      const head = Buffer.alloc(200);
      const n = readSync(fd, head, 0, head.length, 0);
      const named = HEADER_DAY.exec(head.subarray(0, n).toString('utf8'))?.[1];
      if (named) return named;
    } finally {
      closeSync(fd);
    }
  } catch {
    // Unreadable: by its time.
  }
  return dayOf(statSync(file).mtimeMs);
}

/** Days before the first kept: today and the days - 1 before it stay. */
function firstKeptDay(s: Sink): string {
  const today = new Date(s.now());
  return dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (s.days - 1)).getTime());
}

/** Old days removed, then the oldest files while all of them weigh more than the total. Never drashti.log. */
function prune(s: Sink): void {
  const first = firstKeptDay(s);
  let files = datedFiles(s.dir).map((f) => {
    let bytes = 0;
    try {
      bytes = statSync(join(s.dir, f.name)).size;
    } catch {
      // Gone meanwhile.
    }
    return { ...f, bytes };
  });
  for (const f of files.filter((x) => x.day < first)) rmSync(join(s.dir, f.name), { force: true });
  files = files.filter((x) => x.day >= first);
  let total = s.size + files.reduce((sum, f) => sum + f.bytes, 0);
  for (const f of files) {
    if (total <= s.totalBytes) break;
    rmSync(join(s.dir, f.name), { force: true });
    total -= f.bytes;
  }
}

function daysChanged(): void {
  for (const listener of daysListeners) {
    try {
      listener();
    } catch {
      // A listener's fault is never the log's.
    }
  }
}

/** The line that begins a new file: its day, and who writes it. */
function headerLine(s: Sink): string {
  let who: string;
  try {
    who = header ? `: ${header()}` : '';
  } catch {
    who = ': (who writes it could not be said)';
  }
  return scrub(
    `${new Date(s.now()).toISOString()} [info] Drashti’s log of ${s.day} (this computer’s day; each line’s time is UTC)${who}`,
  );
}

/** Why a move failed, by its code only (EBUSY, EPERM…). */
function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : 'an error';
}

/** The line that says drashti.log could not be moved (on Windows, a scanner or a viewer holding it). */
const unmovedLine = (day: string, error: unknown) =>
  `Log: drashti.log could not be moved to its day, ${day} (${codeOf(error)}): its lines and the next go on in it until it can be`;

/**
 * drashti.log moved to its day's part, and a new one begun for `day`. A move that fails (Windows: a file another
 * program holds) loses nothing: the lines go on in drashti.log, the new day is taken anyway (so the move is not tried
 * for every line), and the log says so once; the next new day, or the next start, moves it.
 */
function nextFile(s: Sink, day: string): void {
  const current = join(s.dir, FILE);
  letGo(s);
  let moved = true;
  if (existsSync(current))
    try {
      moveToDay(s.dir, FILE, s.day);
    } catch (error) {
      moved = false;
      s.unmoved = unmovedLine(s.day, error);
    }
  // A full part not moved waits for the next day (or start); a new day tries again.
  s.holdParts = !moved && day === s.day;
  s.day = day;
  s.dayEnds = nextDayStart(s.now());
  if (moved) s.size = 0;
  try {
    prune(s);
  } catch {
    // Never in the way.
  }
  daysChanged();
}

/** Text to the end of drashti.log: at once, or in the background. */
function put(s: Sink, text: string): void {
  if (!s.background) {
    appendFileSync(join(s.dir, FILE), text);
    s.size += Buffer.byteLength(text);
    return;
  }
  const held = (s.held ??= {
    fd: openSync(join(s.dir, FILE), constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND),
    left: 0,
    retired: false,
    closed: false,
  });
  const bytes = Buffer.from(text);
  chunks.push({ held, at: s.size, bytes, done: false });
  held.left++;
  s.size += bytes.length;
  if (writing === null && !soon) {
    soon = true;
    setImmediate(writeNext);
  }
}

/** A chunk written (or given up on); its file closed once let go with nothing left for it. */
function finish(c: Chunk): void {
  if (c.done) return;
  c.done = true;
  c.held.left--;
}

function closeIfDone(held: Held): void {
  if (!held.retired || held.left > 0 || held.closed || writing === held) return;
  held.closed = true;
  close(held.fd, () => undefined);
}

/** The background writer: the next chunks (one after another in one file) in one write, then the next. */
function writeNext(): void {
  soon = false;
  if (writing !== null) return;
  let from = 0;
  while (from < chunks.length && chunks[from]?.done) from++;
  chunks = chunks.slice(from);
  const first = chunks[0];
  if (!first) {
    const waiting = settled;
    settled = [];
    for (const resolve of waiting) resolve();
    return;
  }
  const batch = [first];
  let end = first.at + first.bytes.length;
  for (let i = 1; i < chunks.length; i++) {
    const c = chunks[i];
    if (!c || c.done || c.held !== first.held || c.at !== end || end - first.at + c.bytes.length > WRITE_MAX)
      break;
    batch.push(c);
    end += c.bytes.length;
  }
  const bytes = batch.length === 1 ? first.bytes : Buffer.concat(batch.map((c) => c.bytes));
  const held = first.held;
  const done = () => {
    // Written or not, as a line written at once: the log never gets in the show's way.
    writing = null;
    for (const c of batch) finish(c);
    closeIfDone(held);
    writeNext();
  };
  writing = held;
  try {
    writeAt(held.fd, bytes, 0, bytes.length, null, done);
  } catch {
    done();
  }
}

/** The background writer lets go of drashti.log (before it moves): closed now, or once its last chunk is written. */
function letGo(s: Sink): void {
  const held = s.held;
  if (!held) return;
  s.held = null;
  held.retired = true;
  if (held.left > 0 || writing === held) return;
  held.closed = true;
  try {
    closeSync(held.fd);
  } catch {
    // Never in the way.
  }
}

/**
 * Every line said so far in the file now (the process's end: process 'exit', after Drashti's last line), in order.
 * The lines of a write still going are written again (whether it reached the disk is not known yet): they may then be
 * in the file twice, never missing (sc-secrev's choice for F1: a line twice harms nothing; a line lost may be the one
 * needed).
 */
export function flushLog(): void {
  for (const c of chunks) {
    if (c.done) continue;
    try {
      writeSync(c.held.fd, c.bytes, 0, c.bytes.length, null);
    } catch {
      // Never in the way, at the end either.
    }
    finish(c);
  }
}

/** Once every line said so far is in the file (tests; the background writer's). */
export function logSettled(): Promise<void> {
  if (writing === null && !soon && chunks.every((c) => c.done)) return Promise.resolve();
  return new Promise((resolve) => settled.push(resolve));
}

function toFile(line: string): void {
  const s = sink;
  if (!s) return;
  try {
    const now = s.now();
    const bytes = Buffer.byteLength(line) + 1;
    if (now >= s.dayEnds) nextFile(s, dayOf(now));
    else if (!s.holdParts && s.size > 0 && s.size + bytes > s.partBytes) nextFile(s, s.day);
    if (s.size === 0) {
      const head = headerLine(s);
      put(s, `${head}\n`);
    }
    if (s.unmoved !== null) {
      const said = `${scrub(`${new Date(now).toISOString()} [warn] ${s.unmoved}`)}\n`;
      s.unmoved = null;
      put(s, said);
    }
    put(s, `${line}\n`);
  } catch {
    // The log must never get in the way of the show.
  }
}

function toCopy(line: string): void {
  if (copy === null) return;
  try {
    appendFileSync(copy, `${line}\n`);
  } catch {
    // Nor may a test's copy.
  }
}

function write(level: Level, message: string, detail?: unknown): void {
  const line = scrub(`${new Date().toISOString()} [${level}] ${message}${detailText(detail)}`);
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  out(line);
  toFile(line);
  toCopy(line);
}

/** An earlier Drashti's numbered files, oldest first (the highest number), each moved to its day's next part. */
function moveNumbered(dir: string): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  const numbered = names
    .flatMap((name) => {
      const m = NUMBERED.exec(name);
      return m?.[1] ? [{ name, n: Number(m[1]) }] : [];
    })
    .sort((a, b) => b.n - a.n);
  for (const f of numbered) {
    try {
      moveToDay(dir, f.name, fileDay(join(dir, f.name)));
    } catch {
      // Left as it was: never in the way.
    }
  }
}

/**
 * Keep the log in files too, in `dir` (made if needed): one a day, LOG_PART_BYTES each at most, LOG_DAYS days and
 * LOG_TOTAL_BYTES in all (those options: tests only). A file from an earlier day (by when it was last written) is
 * moved to its day first; so are an earlier Drashti's numbered files. With `background`, each line is written in the
 * background (B016; index.ts), else at once.
 */
export function startLogFile(
  dir: string,
  options: {
    partBytes?: number;
    totalBytes?: number;
    days?: number;
    now?: () => number;
    background?: boolean;
  } = {},
): void {
  if (sink) letGo(sink);
  mkdirSync(dir, { recursive: true });
  const now = options.now ?? Date.now;
  const current = join(dir, FILE);
  // Lines from before (an earlier Drashti's numbered files, then the last file) go first, in their order.
  moveNumbered(dir);
  const today = dayOf(now());
  let size = 0;
  let unmoved: string | null = null;
  // Never in the way of the start (this runs before anything else): a file that cannot be moved (Windows: a scanner
  // or a viewer holding it) stays drashti.log, today's lines go on in it, and the log says so once.
  try {
    if (existsSync(current)) {
      const was = fileDay(current);
      if (was === today) size = statSync(current).size;
      else
        try {
          moveToDay(dir, FILE, was);
        } catch (error) {
          unmoved = unmovedLine(was, error);
          size = statSync(current).size;
        }
    }
  } catch {
    // Unreadable: written to as it is.
  }
  sink = {
    dir,
    partBytes: options.partBytes ?? LOG_PART_BYTES,
    totalBytes: options.totalBytes ?? LOG_TOTAL_BYTES,
    days: Math.max(1, options.days ?? LOG_DAYS),
    now,
    day: today,
    dayEnds: nextDayStart(now()),
    size,
    unmoved,
    holdParts: false,
    background: options.background === true,
    held: null,
  };
  if (sink.background && !flushAtExit) {
    flushAtExit = true;
    process.on('exit', flushLog);
  }
  try {
    prune(sink);
  } catch {
    // Never in the way.
  }
  daysChanged();
}

/** Each new file's first line says who writes the log (index.ts: the version, the system, this computer). */
export function setLogHeader(who: (() => string) | null): void {
  header = who;
}

/** Told whenever the days kept change (a new day, a day removed): Help's menu lists them. */
export function onLogDaysChanged(listener: () => void): () => void {
  daysListeners.add(listener);
  return () => {
    daysListeners.delete(listener);
  };
}

/**
 * Tests only: every line from now on written to `file` too (its folder made if needed), as the log file has it
 * (alpha.21, the owner's Q60-57: the test's own folder, kept only when the test fails, so a failed test keeps its
 * Drashti's log).
 */
export function startLogCopy(file: string): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    copy = file;
  } catch {
    copy = null;
  }
}

/** The days the log holds (YYYY-MM-DD, this computer's days), newest first. */
export function logDays(): string[] {
  const s = sink;
  if (!s) return [];
  const days = new Set(datedFiles(s.dir).map((f) => f.day));
  if (existsSync(join(s.dir, FILE))) days.add(s.day);
  return [...days].sort().reverse();
}

/** The files of these days, oldest first (each day's parts in the order written; today's drashti.log last). */
export function logFilesOf(days: readonly string[]): string[] {
  const s = sink;
  if (!s) return [];
  const wanted = new Set(days);
  const files = datedFiles(s.dir)
    .filter((f) => wanted.has(f.day))
    .map((f) => join(s.dir, f.name));
  const current = join(s.dir, FILE);
  if (wanted.has(s.day) && existsSync(current)) files.push(current);
  return files;
}

/** Every file the log holds, newest first. */
export function logFiles(): string[] {
  return logFilesOf(logDays()).reverse();
}

export const log = {
  info: (message: string, detail?: unknown) => {
    write('info', message, detail);
  },
  warn: (message: string, detail?: unknown) => {
    write('warn', message, detail);
  },
  error: (message: string, detail?: unknown) => {
    write('error', message, detail);
  },
};
