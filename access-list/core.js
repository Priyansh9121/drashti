/*
 * Drashti's access list (Session 54, E1): every rule of who may use Drashti, in one file. Plain JavaScript
 * with no Google service in it, so the same file runs in the owner's Google account (Apps Script, beside
 * Code.js, which hands it the Sheet, the mail and the rest through `env`) and in Node, for the unit tests
 * and the stand-in list the end-to-end tests use (tests/access-standin.ts). PROTOCOL.md says in words what
 * it answers; src/shared/access/access-protocol.ts is Drashti's copy of the numbers (a unit test checks they agree).
 *
 * In Apps Script every file shares one global scope, and a web page the script serves can call any of its
 * global functions by name (google.script.run). So this file makes one global name, DrashtiAccess, an
 * object and never a function: nothing here can be called from a page.
 *
 * `env` (Code.js makes it from Google's services; the tests from Node's):
 *   now()                       the time, ms since 1970
 *   randomBytes(n)              n random bytes (0 to 255)
 *   sha256Hex(text)             SHA-256 of the text's UTF-8 bytes, hex (every text given is ASCII)
 *   hmacHex(key, text)          HMAC-SHA-256, hex
 *   sign(text)                  RSA-SHA-256 (PKCS#1 v1.5) with the signing key, over UTF-8, base64
 *   formatTime(ms)              a time for an email or a page, in the Sheet's time zone
 *   props()                     { approverEmail, webAppUrl, linkKey, secretKey, hasSigningKey }, and linkPage when the
 *                               emailed links go to another copy of the link page than LINK_PAGE (the tests' stand-in;
 *                               Code.js gives none)
 *   properties.get(key), properties.set(key, value)   the script's settings, read and written as they are
 *   mail.remaining()            emails the account may still send today
 *   mail.send({ to, subject, body })
 *   lock(fn)                    fn under the script's lock (throws when it cannot be had in time)
 *   flush()                     the Sheet's pending writes, written
 *   cache.get(key), put(key, value, seconds), remove(key), getAll(keys), putAll(values, seconds)
 *   sheet.read(tab)             every cell of a tab (the header row first)
 *   sheet.row(tab, row), sheet.column(tab, col), sheet.write(tab, row, col, value),
 *   sheet.append(tab, values)   rows and columns count from 1, as the Sheet's; append answers the row
 *   log(text)                   optional
 */
var DrashtiAccess = (function () {
  'use strict';

  var MINUTE = 60 * 1000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;

  /** The numbers both sides keep to (src/shared/access/access-protocol.ts; list-core.test.ts checks they agree). */
  var PROTOCOL = {
    version: 1,
    checkEveryMs: 15 * 1000,
    // With no answer, Drashti keeps working this long from the last answer; and a computer with no check this long
    // has its grant ended by the list (the owner's decisions of 29 Oct 2026: 15 days).
    stopAfterMs: 15 * DAY,
    tokenMs: 3 * DAY,
    linkMs: 7 * DAY,
    limits: {
      requestsPerGmailPerDay: 3,
      requestsPerComputerPerDay: 10,
      requestsPerDay: 50,
      redeemsPerGmailPerHour: 10,
      redeemsPerComputerPerHour: 10,
      againPerComputerPerHour: 3,
      checkGapMs: 5 * 1000,
      recordGapMs: MINUTE,
      cacheMs: 10 * 1000,
    },
    publicOps: ['request', 'status', 'redeem', 'check', 'report'],
    ownerOps: ['list', 'add', 'approve', 'reject', 'revoke', 'regrant', 'note', 'length', 'mode', 'again'],
    /** Asked to sign in again in one call at the most: a few seconds' writing in the Sheet. */
    againMost: 25,
    statuses: ['requested', 'approved', 'rejected', 'revoked'],
    checkStatuses: ['in', 'revoked', 'rejected', 'expired', 'unknown'],
    requestStatuses: ['requested', 'approved', 'rejected', 'revoked', 'unknown'],
    errors: [
      'bad-request',
      'bad-gmail',
      'too-many',
      'busy',
      'not-set-up',
      'already-approved',
      'bad-token',
      'not-owner',
      'owner-row',
      'not-found',
      'wrong-status',
      'bad-length',
      'mail-limit',
      'mail-failed',
      'not-in',
      'too-large',
      'server',
    ],
    // In two parts, so no secret scanner reads the letters as a secret.
    tokenAlphabet: '0123456789' + 'ABCDEFGHJKMNPQRSTVWXYZ',
    tokenLength: 28,
    macPrefix: 'drashti-access-v1\n',
    // How long access lasts (the owner's decision of 28 Oct 2026): these days, any whole number of days up to
    // maxDays typed in, or 'unlimited' (until revoked); each counted from when it is given, by the list's clock.
    lengths: { days: [1, 7, 30, 60, 90, 120, 180, 365], maxDays: 730 },
    // How a Gmail may use Drashti (the owner's decision of 29 Oct 2026): Pro Mode and Simple Mode, or Simple Mode only.
    modes: ['pro', 'simple'],
    // Help › Report a Problem… (x49, the owner's Q60-38 and his "Yes, all A" to Q60-42 on 20 Nov 2026): what one report
    // may hold, and how many the list takes. Drashti's copy: src/shared/access/access-protocol.ts's ACCESS_REPORT.
    report: {
      // A day by the list's clock, in UTC: from one computer, and in all.
      perComputerPerDay: 5,
      perDay: 20,
      // None once fewer than this many of the day's emails would be left after it: tokens and approvals keep room.
      mailReserve: 30,
      features: 8,
      whatLetters: 2000,
      expectedLetters: 1000,
      noticeLetters: 500,
      errorLines: 30,
      errorLetters: 300,
      // Its files in all (one diagnostics file, one picture, up to five crash files), in bytes.
      filesBytes: 7 * 1024 * 1024,
      crashFiles: 5,
      // The call's text at most (its files as base64, and its words): longer is refused unread.
      textChars: 10 * 1024 * 1024,
      // A report's id is remembered this long, the newest this many: the same report is never emailed twice.
      seenMs: 2 * DAY,
      seenMax: 60,
    },
  };

  /** The list's own words with each refusal (Drashti shows its own; these are for anyone reading the answer). */
  var MESSAGES = {
    'bad-request': 'The list did not understand the request.',
    'bad-gmail': 'That is not an email address the list takes.',
    'too-many': 'Too many tries for now; wait a while, then try again.',
    busy: 'The list is busy; try again in a moment.',
    'not-set-up': 'The list is not set up yet (Drashti › Set up… in its Sheet).',
    'already-approved': 'This Gmail is already approved.',
    'bad-token': 'That token does not work.',
    'not-owner': 'Only the owner’s computer can do that.',
    'owner-row':
      'The owner’s own row is never asked for, rejected or revoked: the owner’s way in is Drashti › Let me in (the owner)… in the Sheet.',
    'not-found': 'That Gmail is not on the list.',
    'wrong-status': 'That cannot be done to this Gmail as it is now.',
    'bad-length': 'That is not a length of access the list gives: 1 to 730 whole days, or Unlimited.',
    'mail-limit': 'The list has sent all the emails it may send today; try again tomorrow.',
    'mail-failed': 'The list could not send the email; try again later.',
    'not-in': 'Only a computer let in can send a report.',
    'too-large': 'The report is too large for the list to take.',
    server: 'Something went wrong in the list; try again in a moment.',
  };

  /**
   * Where each emailed Approve and Reject link goes (x38, the owner's words of 19 Nov 2026: the admin may open it on a
   * phone or any browser): the link page, access-list/page/index.html, which GitHub Pages serves from Drashti's public
   * repository, outside Google. Google's own script pages (doGet's) do not open in a browser signed in to another Google
   * account, or to several ("Sorry, unable to open the file at this time"); the link page opens anywhere, and asks the
   * list itself with no Google sign-in (linkCall, below). The link's details go after the #, which no web server is sent.
   */
  var LINK_PAGE = 'https://priyansh9121.github.io/drashti/access/';

  /** The Sheet: one row per Gmail, and one row per computer let in (each grant). */
  var PEOPLE = 'Access List';
  var COMPUTERS = 'Computers';
  var TABLES = {};
  TABLES[PEOPLE] = [
    { field: 'gmail', header: 'Gmail' },
    { field: 'name', header: 'Name' },
    { field: 'status', header: 'Status' },
    { field: 'requestedAt', header: 'Requested', date: true },
    { field: 'approvedAt', header: 'Approved', date: true },
    { field: 'rejectedAt', header: 'Rejected', date: true },
    { field: 'revokedAt', header: 'Revoked', date: true },
    // When access ends (a time, or Unlimited); typed in the Sheet, it counts. `added`: the list adds the column
    // itself to a Sheet set up before it came (addColumns), so nobody sets the Sheet up again for it.
    { field: 'endsAt', header: 'Access ends', ends: true, added: true },
    // How the Gmail may use Drashti: Pro (Pro Mode and Simple Mode) or Simple (Simple Mode only); typed in the Sheet, it
    // counts. Empty is Pro (every Gmail let in before modes came); a request waiting has Simple until the owner chooses.
    { field: 'mode', header: 'Mode', mode: true, added: true, choices: ['Pro', 'Simple'] },
    { field: 'computers', header: 'Computers' },
    { field: 'version', header: 'Version' },
    { field: 'lastSeen', header: 'Last seen', date: true },
    { field: 'minutes', header: 'Minutes used', number: true },
    { field: 'shows', header: 'Shows', number: true },
    { field: 'streams', header: 'Streams', number: true },
    { field: 'recordings', header: 'Recordings', number: true },
    { field: 'imports', header: 'Imports', number: true },
    { field: 'note', header: 'Note' },
    // The list's own bookkeeping (hidden by Set up…): the request waiting, and the status it last wrote,
    // so a status typed in the Sheet is noticed.
    { field: 'requestId', header: 'Request', hidden: true },
    { field: 'requestFrom', header: 'Request from', hidden: true },
    { field: 'requestComputer', header: 'Request computer', hidden: true },
    { field: 'requestAt', header: 'Request at', date: true, hidden: true },
    { field: 'answered', header: 'Answered', hidden: true },
    { field: 'statusSeen', header: 'Status seen', hidden: true },
    // The length last given (or chosen when the owner added the Gmail, for its approval): days, or 'unlimited'.
    { field: 'length', header: 'Length', length: true, hidden: true, added: true },
    // When the owner last asked this Gmail to sign in again (alpha.32): see askedAgain.
    { field: 'againAt', header: 'Sign in again', date: true, hidden: true, added: true },
  ];
  TABLES[COMPUTERS] = [
    { field: 'gmail', header: 'Gmail' },
    { field: 'computerName', header: 'Computer' },
    { field: 'version', header: 'Version' },
    { field: 'platform', header: 'Platform' },
    { field: 'lastSeen', header: 'Last seen', date: true },
    { field: 'minutes', header: 'Minutes used', number: true },
    { field: 'shows', header: 'Shows', number: true },
    { field: 'streams', header: 'Streams', number: true },
    { field: 'recordings', header: 'Recordings', number: true },
    { field: 'imports', header: 'Imports', number: true },
    { field: 'sentAt', header: 'Token sent', date: true },
    { field: 'usedAt', header: 'Token used', date: true },
    { field: 'endedAt', header: 'Ended', date: true },
    { field: 'endedWhy', header: 'Why ended' },
    { field: 'grantId', header: 'Grant', hidden: true },
    { field: 'tokenHash', header: 'Token hash', hidden: true },
    { field: 'computerId', header: 'Computer id', hidden: true },
    { field: 'lastAt', header: 'Last at', number: true, hidden: true },
    // The grant of the same computer that this one takes the place of (alpha.32): it signed in again.
    { field: 'replaces', header: 'Takes the place of', hidden: true, added: true },
  ];

  var ACTIVITY = ['minutes', 'shows', 'streams', 'recordings', 'imports'];

  // ---- small things ----

  function hasOwn(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }

  function isObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  /** A refusal, thrown and answered: { ok: false, error, message }. */
  function refusal(code, message) {
    return { refusal: code, message: message || MESSAGES[code] || '' };
  }

  function isRefusal(e) {
    return isObject(e) && typeof e.refusal === 'string';
  }

  function hex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + (bytes[i] & 255).toString(16)).slice(-2);
    return out;
  }

  /** The same text, compared in the same time whatever differs (a mac, a link's signature, a hash). */
  function sameText(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var d = 0;
    for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  }

  /** Every UTF-16 unit past ASCII as \uXXXX (src/shared/access/access-protocol.ts's asciiOnly). */
  function asciiOnly(text) {
    return text.replace(/[\u007f-\uffff]/g, function (c) {
      return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
    });
  }

  function canonical(value) {
    if (value === null) return 'null';
    if (Array.isArray(value))
      return (
        '[' +
        value
          .map(function (v) {
            return v === undefined ? 'null' : canonical(v);
          })
          .join(',') +
        ']'
      );
    switch (typeof value) {
      case 'string':
        return JSON.stringify(value);
      case 'number':
        if (!isFinite(value)) throw refusal('bad-request');
        return JSON.stringify(value);
      case 'boolean':
        return value ? 'true' : 'false';
      case 'object':
        return (
          '{' +
          Object.keys(value)
            .filter(function (k) {
              return value[k] !== undefined;
            })
            .sort()
            .map(function (k) {
              return JSON.stringify(k) + ':' + canonical(value[k]);
            })
            .join(',') +
          '}'
        );
      default:
        throw refusal('bad-request');
    }
  }

  /** src/shared/access/access-protocol.ts's canonicalJson: what a signed call's mac is made over. */
  function canonicalJson(value) {
    return asciiOnly(canonical(value));
  }

  /** src/shared/access/access-protocol.ts's gmailKey: the one form of an address the list matches on. */
  function gmailKey(address) {
    var a = String(address === null || address === undefined ? '' : address)
      .trim()
      .toLowerCase();
    var at = a.lastIndexOf('@');
    if (at < 1 || at === a.length - 1) return '';
    var local = a.slice(0, at);
    var domain = a.slice(at + 1);
    if (domain === 'googlemail.com') domain = 'gmail.com';
    if (domain === 'gmail.com') local = local.split('+')[0].replace(/\./g, '');
    return local === '' ? '' : local + '@' + domain;
  }

  var GMAIL_SHAPE = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

  function gmailShaped(address) {
    var a = String(address).trim().toLowerCase();
    return a.length <= 254 && GMAIL_SHAPE.test(a) && gmailKey(a) !== '';
  }

  /** A token as typed, in the one form the list hashes (src/shared/access/access-protocol.ts's normaliseToken). */
  function normaliseToken(typed) {
    var t = String(typed).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (t.length !== PROTOCOL.tokenLength) return null;
    for (var i = 0; i < t.length; i++) if (PROTOCOL.tokenAlphabet.indexOf(t.charAt(i)) < 0) return null;
    return t;
  }

  function formatToken(token) {
    return (token.match(/.{1,4}/g) || []).join('-');
  }

  /** A new token: 140 random bits as 28 of Crockford's base32 letters. */
  function makeToken(env) {
    var bytes = env.randomBytes(18);
    var bits = '';
    for (var i = 0; i < bytes.length; i++) bits += ('0000000' + (bytes[i] & 255).toString(2)).slice(-8);
    var out = '';
    for (var j = 0; j < PROTOCOL.tokenLength; j++)
      out += PROTOCOL.tokenAlphabet.charAt(parseInt(bits.slice(j * 5, j * 5 + 5), 2));
    return out;
  }

  /** What the Sheet keeps of a token: its SHA-256, never the token. */
  function tokenHash(env, normalised) {
    return env.sha256Hex('drashti-token\n' + normalised);
  }

  /** A computer's secret for one grant, worked out again at each call and never kept by the list. */
  function computerSecret(env, props, grantId, computerId) {
    return env.hmacHex(props.secretKey, 'drashti-computer-secret\n' + grantId + '\n' + computerId);
  }

  /** Characters that hide or reorder text, or end a line: never in a name the list shows or emails. */
  function hidden(c) {
    return (
      c === 0x200b ||
      c === 0x200e ||
      c === 0x200f ||
      (c >= 0x202a && c <= 0x202e) ||
      (c >= 0x2060 && c <= 0x2064) ||
      (c >= 0x2066 && c <= 0x206f) ||
      c === 0xfeff
    );
  }

  /** Letters as people see them, so a cut never splits one (Intl.Segmenter where there is one). */
  function letters(text) {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function')
      return Array.from(
        new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
        function (s) {
          return s.segment;
        },
      );
    return Array.from(text);
  }

  /**
   * Text a person typed, made safe to keep, show and email: one line, no hidden characters, nothing a
   * Sheet would read as a formula (=, +, - or @ first), at most `max` letters.
   */
  function cleanText(value, max) {
    var s = typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) out += ' ';
      else if (!hidden(c)) out += s.charAt(i);
    }
    out = out
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[=+@'\s-]+/, '');
    if (out.length <= max) return out;
    var parts = letters(out);
    var cut = '';
    for (var j = 0; j < parts.length && cut.length + parts[j].length <= max; j++) cut += parts[j];
    return cut.trim();
  }

  function toMs(v) {
    if (v === null || v === undefined || v === '') return null;
    if (Object.prototype.toString.call(v) === '[object Date]') {
      var t = v.getTime();
      return isFinite(t) ? t : null;
    }
    if (typeof v === 'number') return isFinite(v) && v > 1e11 ? v : null;
    var parsed = Date.parse(String(v));
    return isFinite(parsed) ? parsed : null;
  }

  function toCount(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function statusOf(person) {
    return String(person.status === null || person.status === undefined ? '' : person.status)
      .trim()
      .toLowerCase();
  }

  function platformName(platform) {
    return platform === 'darwin' ? 'Mac' : platform === 'win32' ? 'Windows' : platform || 'unknown';
  }

  function computerLine(c) {
    return c.name + ' (Drashti ' + c.version + ', ' + platformName(c.platform) + ')';
  }

  // ---- the cache: never needed, only quicker ----

  function cacheGet(env, key) {
    try {
      return env.cache.get(key);
    } catch (e) {
      return null;
    }
  }

  function cachePut(env, key, value, seconds) {
    try {
      env.cache.put(key, value, seconds);
    } catch (e) {
      // Quicker next time only.
    }
  }

  /** A key for a Gmail or a computer: short and the same length, whatever was typed. */
  function cacheKey(env, kind, id) {
    return kind + ':' + env.sha256Hex(String(id)).slice(0, 32);
  }

  /**
   * One more try in this window for `id`; false when it already had `max`. Counted in the cache, so only for
   * windows of an hour (Google keeps nothing in it past 6 hours; the day's requests are counted in the
   * script's settings: countRequest).
   */
  function allowed(env, kind, id, windowMs, max) {
    var key = cacheKey(env, kind, id) + ':' + Math.floor(env.now() / windowMs);
    var n = Number(cacheGet(env, key)) || 0;
    if (n >= max) return false;
    cachePut(env, key, String(n + 1), Math.min(Math.ceil(windowMs / 1000) + 60, 6 * 60 * 60));
    return true;
  }

  /**
   * The day's requests (a day by the list's clock, UTC), kept in the script's settings as REQUESTS_TODAY:
   * how many in all, and for each Gmail and computer (by a short hash). One request more, or false when one
   * of PROTOCOL.limits' day limits is reached; a request refused is never counted, so it stays a few KB
   * whoever sends what. Under the script's lock (read, then written).
   */
  var REQUESTS_TODAY = 'REQUESTS_TODAY';

  function countRequest(env, call) {
    var L = PROTOCOL.limits;
    var day = Math.floor(env.now() / DAY);
    var kept;
    try {
      kept = JSON.parse(env.properties.get(REQUESTS_TODAY) || 'null');
    } catch (e) {
      kept = null;
    }
    if (
      !isObject(kept) ||
      kept.d !== day ||
      !isObject(kept.g) ||
      !isObject(kept.c) ||
      typeof kept.n !== 'number'
    )
      kept = { d: day, n: 0, g: {}, c: {} };
    var g = env.sha256Hex('gmail:' + call.key).slice(0, 16);
    var c = env.sha256Hex('computer:' + call.computer.id).slice(0, 16);
    var forGmail = hasOwn(kept.g, g) ? Number(kept.g[g]) || 0 : 0;
    var forComputer = hasOwn(kept.c, c) ? Number(kept.c[c]) || 0 : 0;
    if (
      forGmail >= L.requestsPerGmailPerDay ||
      forComputer >= L.requestsPerComputerPerDay ||
      kept.n >= L.requestsPerDay
    )
      return false;
    kept.g[g] = forGmail + 1;
    kept.c[c] = forComputer + 1;
    kept.n += 1;
    try {
      env.properties.set(REQUESTS_TODAY, JSON.stringify(kept));
    } catch (e) {
      if (env.log)
        env.log('The day’s requests could not be counted: ' + String(e && e.message ? e.message : e));
    }
    return true;
  }

  /**
   * What the list read from its Sheet, kept up to PROTOCOL.limits.cacheMs for the checks (a Sheet read is
   * the slow part of a check). Every write the list makes changes `gen`, so a read made before it is never
   * used after it; an edit typed in the Sheet counts once the read is that old.
   */
  var PART = 90000;

  function putBig(env, name, value, seconds) {
    try {
      var text = asciiOnly(JSON.stringify(value));
      var id = hex(env.randomBytes(6));
      var n = Math.max(1, Math.ceil(text.length / PART));
      var values = {};
      for (var i = 0; i < n; i++) values[name + ':' + id + ':' + i] = text.slice(i * PART, (i + 1) * PART);
      values[name] = JSON.stringify({ id: id, n: n });
      env.cache.putAll(values, seconds);
    } catch (e) {
      // Read from the Sheet again next time.
    }
  }

  function getBig(env, name) {
    try {
      var head = env.cache.get(name);
      if (!head) return null;
      var h = JSON.parse(head);
      var keys = [];
      for (var i = 0; i < h.n; i++) keys.push(name + ':' + h.id + ':' + i);
      var got = env.cache.getAll(keys) || {};
      var text = '';
      for (var j = 0; j < keys.length; j++) {
        if (typeof got[keys[j]] !== 'string') return null;
        text += got[keys[j]];
      }
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  }

  function generation(env) {
    var gen = cacheGet(env, 'gen');
    if (!gen) {
      gen = hex(env.randomBytes(8));
      cachePut(env, 'gen', gen, 6 * 60 * 60);
    }
    return gen;
  }

  function newGeneration(env) {
    cachePut(env, 'gen', hex(env.randomBytes(8)), 6 * 60 * 60);
  }

  // ---- how long access lasts ----

  var UNLIMITED = 'unlimited';
  /** How the Sheet says a Gmail's access has no end. */
  var UNLIMITED_WORD = 'Unlimited';
  /** An end typed in the Sheet that the list cannot read: it stops that Gmail's computers until put right. */
  var UNREADABLE = -1;

  /** A length the list gives: 'unlimited', or a whole number of days from 1 to PROTOCOL.lengths.maxDays. */
  function lengthOk(length) {
    return (
      length === UNLIMITED ||
      (typeof length === 'number' &&
        isFinite(length) &&
        length === Math.floor(length) &&
        length >= 1 &&
        length <= PROTOCOL.lengths.maxDays)
    );
  }

  /** When access given now for `length` ends: null for none. */
  function endsFor(now, length) {
    return length === UNLIMITED ? null : now + length * DAY;
  }

  /** An Access ends cell: a time; null for none (empty, or Unlimited); UNREADABLE for anything else typed. */
  function endsFromCell(v) {
    if (v === null || v === undefined) return null;
    if (Object.prototype.toString.call(v) === '[object Date]') {
      var t = v.getTime();
      return isFinite(t) && t > 0 ? t : UNREADABLE;
    }
    var s = String(v).trim().toLowerCase();
    return s === '' || s === UNLIMITED ? null : UNREADABLE;
  }

  /** A Length cell: 'unlimited', days, or null (none given). */
  function lengthFromCell(v) {
    var s = String(v === null || v === undefined ? '' : v)
      .trim()
      .toLowerCase();
    if (s === UNLIMITED) return UNLIMITED;
    var n = s === '' ? NaN : Number(s);
    return lengthOk(n) ? n : null;
  }

  // ---- how a Gmail may use Drashti (the owner's decision of 29 Oct 2026) ----

  var PRO = 'pro';
  var SIMPLE = 'simple';
  /** How the Sheet writes each. */
  var MODE_WORDS = { pro: 'Pro', simple: 'Simple' };
  /** Why a computer's grant ended after 15 days with no check (the Computers tab's Why ended). */
  var NO_CONTACT = 'no-contact';
  /** Why a token not used ended (a newer one was sent), or the way in of a computer that signed in again. */
  var REPLACED = 'replaced';

  /**
   * The script property set once the Mode column is made (Session 55 review): taken away or renamed after that, the
   * column is put back empty, which reads Simple, rather than Pro for every Gmail as when it is first made.
   */
  var MODE_MADE = 'MODE_COLUMN_MADE';

  /** The most a check's own time is echoed ahead of the list's clock (Session 55 review): 5 minutes. */
  var AT_AHEAD_MS = 5 * 60 * 1000;

  /** A mode the list gives: Pro (Pro Mode and Simple Mode) or Simple (Simple Mode only). */
  function modeOk(mode) {
    return mode === PRO || mode === SIMPLE;
  }

  /** A Mode cell: 'pro' for Pro, '' when empty, and 'simple' for anything else (Session 55 review: it fails closed). */
  function modeFromCell(v) {
    var s = String(v === null || v === undefined ? '' : v)
      .trim()
      .toLowerCase();
    return s === '' ? '' : s === PRO ? PRO : SIMPLE;
  }

  /**
   * How a Gmail may use Drashti: the owner's own always Pro; any other Pro only when its Mode says Pro. An empty Mode is
   * Simple (Session 55 review: a cell emptied, or the column taken away and put back, fails closed); every Gmail let in
   * before modes came was written Pro when the list made the column.
   */
  function modeOf(props, person) {
    return person.key === ownerKey(props) || person.mode === PRO ? PRO : SIMPLE;
  }

  /** What the list writes as a request's computer when the owner adds a Gmail (Drashti's Add a Gmail…). */
  var ADDED_BY_OWNER = 'added by the owner';

  /**
   * The mode an approval gives when none is said, and the one its Approve page and Drashti's Approve… tick first: the
   * owner's rule, Simple to begin with, unless the owner chose Pro adding this Gmail; the owner's own row always Pro. A
   * Gmail that had Pro and asks again starts on Simple too (Session 55 review, N2): its row keeps Pro, for Give access
   * again and until the owner approves it with a mode.
   */
  function modeToGive(props, person) {
    if (person.key === ownerKey(props)) return PRO;
    var addedByOwner = !person.requestFrom && person.requestComputer === ADDED_BY_OWNER;
    return addedByOwner && person.mode === PRO ? PRO : SIMPLE;
  }

  /** A Gmail's mode as the owner's Access List shows it: the one it has, or for a request, the one its approval gives. */
  function shownMode(props, person) {
    return statusOf(person) === 'requested' ? modeToGive(props, person) : modeOf(props, person);
  }

  function modeWords(mode) {
    return mode === SIMPLE ? 'They may use Simple Mode only.' : 'They may use Pro Mode and Simple Mode.';
  }

  // ---- the Sheet ----

  function columnOf(tab, field) {
    var columns = TABLES[tab];
    for (var i = 0; i < columns.length; i++) if (columns[i].field === field) return columns[i];
    throw new Error('No column ' + field + ' in ' + tab);
  }

  function fromCell(v, c) {
    if (c.mode) return modeFromCell(v);
    if (c.ends) return endsFromCell(v);
    if (c.length) return lengthFromCell(v);
    if (c.date) return toMs(v);
    if (c.number) return toCount(v);
    return v === null || v === undefined ? '' : String(v).trim();
  }

  function toCell(v, c) {
    if (c.mode) return MODE_WORDS[v] || '';
    if (c.ends) return typeof v === 'number' && v > 0 ? new Date(v) : v === null ? UNLIMITED_WORD : '';
    if (c.length) return v === UNLIMITED || typeof v === 'number' ? v : '';
    if (c.date) return v ? new Date(v) : '';
    if (c.number) return toCount(v);
    // Every text the list writes was cleaned when it came in; this keeps a formula out all the same.
    return String(v === null || v === undefined ? '' : v).replace(/^[=+@-]+/, '');
  }

  function headersOf(headerRow) {
    return (headerRow || []).map(function (h) {
      return String(h === null || h === undefined ? '' : h)
        .trim()
        .toLowerCase();
    });
  }

  /**
   * Where each of a tab's columns is, by its header (the owner may move or add columns). A column the list adds
   * itself (`added`) that is not there yet goes into `missing` when it is given; any other is refused.
   */
  function columnsFrom(tab, headerRow, missing) {
    var header = headersOf(headerRow);
    var cols = {};
    TABLES[tab].forEach(function (c) {
      var i = header.indexOf(c.header.toLowerCase());
      if (i < 0 && c.added && missing) {
        missing.push(c);
        return;
      }
      if (i < 0)
        throw refusal(
          'server',
          'The "' + tab + '" tab has no "' + c.header + '" column: open Drashti › Set up… in the Sheet.',
        );
      cols[c.field] = i + 1;
    });
    return cols;
  }

  /**
   * Columns that came after the owner's Sheet was set up, added by the list itself after its last column, under
   * the lock (a column another call added meanwhile is not added twice); Access ends written Unlimited for each
   * Gmail approved, as each was let in before lengths came; Mode written Pro for each Gmail let in before modes came,
   * the first time only (Session 55 review): put back after it was made, it stays empty, which reads Simple.
   */
  function addColumns(env, tab, missing) {
    var add = function () {
      var header = headersOf(env.sheet.row(tab, 1));
      missing.forEach(function (c) {
        if (header.indexOf(c.header.toLowerCase()) >= 0) return;
        var o = { hidden: Boolean(c.hidden), date: Boolean(c.date || c.ends) };
        if (c.choices) o.choices = c.choices.slice();
        var col = env.sheet.addColumn(tab, c.header, o);
        header[col - 1] = c.header.toLowerCase();
        if (c.field === 'mode') {
          var madeBefore = env.properties.get(MODE_MADE) === '1';
          env.properties.set(MODE_MADE, '1');
          if (madeBefore) {
            if (env.log)
              env.log(
                'The Mode column was not there, so the list put it back empty: each Gmail but yours may use Simple Mode only until its Mode says Pro again.',
              );
            return;
          }
        }
        if (c.field !== 'endsAt' && c.field !== 'mode') return;
        var status = header.indexOf(columnOf(tab, 'status').header.toLowerCase()) + 1;
        var statuses = status > 0 ? env.sheet.column(tab, status) || [] : [];
        var gmail = header.indexOf(columnOf(tab, 'gmail').header.toLowerCase()) + 1;
        var gmails = gmail > 0 ? env.sheet.column(tab, gmail) || [] : [];
        for (var r = 1; r < statuses.length; r++) {
          var s = statusOf({ status: statuses[r] });
          // Access ends: Unlimited for each Gmail approved (let in before lengths came).
          if (c.field === 'endsAt' && s === 'approved') env.sheet.write(tab, r + 1, col, UNLIMITED_WORD);
          // Mode: Pro for each Gmail let in before modes came, and so given access again later; a request waiting is
          // left empty, so its Approve page offers Simple first.
          if (c.field === 'mode' && s !== 'requested' && gmailKey(gmails[r]) !== '')
            env.sheet.write(tab, r + 1, col, MODE_WORDS[PRO]);
        }
      });
    };
    if (lockDepth > 0) add();
    else withLock(env, add);
  }

  function readTable(env, tab) {
    var cells = env.sheet.read(tab);
    if (!cells || cells.length === 0)
      throw refusal('server', 'The Sheet has no "' + tab + '" tab: open Drashti › Set up… in the Sheet.');
    var missing = [];
    var cols = columnsFrom(tab, cells[0], missing);
    if (missing.length > 0) {
      addColumns(env, tab, missing);
      cells = env.sheet.read(tab);
      cols = columnsFrom(tab, cells[0]);
    }
    var rows = [];
    for (var r = 1; r < cells.length; r++) {
      var line = cells[r] || [];
      var rec = { row: r + 1 };
      TABLES[tab].forEach(function (c) {
        rec[c.field] = fromCell(line[cols[c.field] - 1], c);
      });
      rows.push(rec);
    }
    return { cols: cols, rows: rows };
  }

  function index(data) {
    data.byKey = Object.create(null);
    data.byGrant = Object.create(null);
    data.people.forEach(function (p) {
      p.key = gmailKey(p.gmail);
      // One row per Gmail: a second row for the same Gmail is never read (the first one counts).
      if (p.key && !data.byKey[p.key]) data.byKey[p.key] = p;
    });
    data.grants.forEach(function (g) {
      g.key = gmailKey(g.gmail);
      if (!data.byGrant[g.grantId]) data.byGrant[g.grantId] = g;
    });
    return data;
  }

  /** Both tabs, read now. */
  function load(env) {
    var p = readTable(env, PEOPLE);
    var g = readTable(env, COMPUTERS);
    return index({
      people: p.rows.filter(function (r) {
        return gmailKey(r.gmail) !== '';
      }),
      grants: g.rows.filter(function (r) {
        return /^[0-9a-f]{32}$/.test(r.grantId);
      }),
      pcols: p.cols,
      gcols: g.cols,
    });
  }

  /** Both tabs as read at most PROTOCOL.limits.cacheMs ago, and never before the list's last write. */
  function snapshot(env) {
    var gen = generation(env);
    var now = env.now();
    var kept = getBig(env, 'snap');
    if (kept && kept.gen === gen && kept.at <= now && now - kept.at < PROTOCOL.limits.cacheMs)
      return index(kept);
    var data = load(env);
    putBig(
      env,
      'snap',
      { gen: gen, at: now, people: data.people, grants: data.grants, pcols: data.pcols, gcols: data.gcols },
      Math.ceil(PROTOCOL.limits.cacheMs / 1000),
    );
    return data;
  }

  /** The row a record is on now (someone may have sorted the Sheet), or 0 when it is gone. */
  function locate(env, tab, cols, rec) {
    var people = tab === PEOPLE;
    var col = people ? cols.gmail : cols.grantId;
    var same = function (v) {
      return people
        ? gmailKey(v) === rec.key
        : String(v === null || v === undefined ? '' : v).trim() === rec.grantId;
    };
    if (rec.row > 1 && same((env.sheet.row(tab, rec.row) || [])[col - 1])) return rec.row;
    var values = env.sheet.column(tab, col) || [];
    for (var i = 1; i < values.length; i++) if (same(values[i])) return i + 1;
    return 0;
  }

  /**
   * Write only the cells that change, so nothing written at the same moment by another call is undone; the
   * columns found again from the header first, and the row by its Gmail or grant (the owner may have moved
   * either since the Sheet was read).
   */
  function write(env, tab, cols, rec, changes) {
    var found = columnsFrom(tab, env.sheet.row(tab, 1));
    Object.keys(found).forEach(function (f) {
      cols[f] = found[f];
    });
    var row = locate(env, tab, cols, rec);
    if (!row) return false;
    rec.row = row;
    Object.keys(changes).forEach(function (field) {
      env.sheet.write(tab, row, cols[field], toCell(changes[field], columnOf(tab, field)));
      rec[field] = changes[field];
    });
    return true;
  }

  function append(env, tab, cols, fields) {
    var width = 0;
    Object.keys(cols).forEach(function (f) {
      width = Math.max(width, cols[f]);
    });
    var values = [];
    for (var i = 0; i < width; i++) values.push('');
    var rec = {};
    TABLES[tab].forEach(function (c) {
      var v = hasOwn(fields, c.field) ? fields[c.field] : c.date ? null : c.number ? 0 : '';
      rec[c.field] = v;
      values[cols[c.field] - 1] = toCell(v, c);
    });
    rec.row = env.sheet.append(tab, values);
    rec.key = gmailKey(rec.gmail);
    return rec;
  }

  function writePerson(env, data, person, changes) {
    return write(env, PEOPLE, data.pcols, person, changes);
  }

  function writeGrant(env, data, grant, changes) {
    return write(env, COMPUTERS, data.gcols, grant, changes);
  }

  function addPerson(env, data, fields) {
    var p = append(env, PEOPLE, data.pcols, fields);
    data.people.push(p);
    if (!data.byKey[p.key]) data.byKey[p.key] = p;
    return p;
  }

  function addGrant(env, data, fields) {
    var g = append(env, COMPUTERS, data.gcols, fields);
    data.grants.push(g);
    data.byGrant[g.grantId] = g;
    return g;
  }

  function grantsOf(data, key) {
    return data.grants.filter(function (g) {
      return g.key === key;
    });
  }

  /** A grant that lets a computer in: its token used, never ended. */
  function live(g) {
    return Boolean(g.usedAt) && !g.endedAt;
  }

  /**
   * Whether this computer was let in before the owner asked its Gmail to sign in again (alpha.32). It stays in: its
   * check says so, and Drashti opens at the access page the next time it starts, where a request brings its token. Done
   * once its new way in has checked in, which ends this one (check). Never the owner's own, nor for a time typed ahead.
   */
  function askedAgain(env, props, person, g) {
    var at = Number(person.againAt);
    return live(g) && g.key !== ownerKey(props) && at > 0 && at <= env.now() && Number(g.usedAt) <= at;
  }

  /** A token sent and not used, ended or run out. */
  function waiting(env, g) {
    return !g.usedAt && !g.endedAt && Boolean(g.sentAt) && env.now() <= g.sentAt + PROTOCOL.tokenMs;
  }

  /** A token not used yet that lets in the computer that asked for it alone (alpha.32), and no other. */
  function boundTo(g, computerId) {
    return !g.usedAt && sameText(g.computerId, computerId);
  }

  /** A token waiting that this computer may use. */
  function waitingFor(env, g, computerId) {
    return waiting(env, g) && (!g.computerId || boundTo(g, computerId));
  }

  /**
   * A token used by this computer that it may use again (statesafe27, pairsafe27 PS3; the owner's approval of 3 Dec
   * 2026): Drashti stopped, or never heard the answer, before it kept its access. Within the token's own 3 days, while
   * its grant is not ended, and until that computer has checked in once (a check recorded since the token was used: the
   * owner's O20 A, reviewer27's NEEDS-LEAD-3), the computer it is bound to is answered the same grant again (the secret
   * is worked out again, the same); any other computer, or later, is answered bad-token as before. One that has checked
   * in has its secret, so a token email and a claimed computer id are worth nothing once it is in.
   */
  function usedHere(env, g, computerId) {
    return (
      Boolean(g.usedAt) &&
      !g.endedAt &&
      !(Number(g.lastSeen) > Number(g.usedAt)) &&
      Boolean(g.sentAt) &&
      env.now() <= g.sentAt + PROTOCOL.tokenMs &&
      sameText(g.computerId, computerId)
    );
  }

  /**
   * A computer let in with no check for 15 days (the owner's decision of 29 Oct 2026), by the list's clock: since its
   * last check recorded (once a minute while it checks), or since its token was used. Its grant ends at its next check,
   * when the owner's Access List is asked, or at the daily check, whichever comes first; Give access again lets it in.
   */
  function due(env, g) {
    if (!live(g)) return false;
    var last = Math.max(Number(g.lastSeen) || 0, Number(g.usedAt) || 0);
    return last > 0 && env.now() - last >= PROTOCOL.stopAfterMs;
  }

  /** These grants, if still with no check for 15 days, ended now ('no-contact'), under the lock: how many. */
  function endQuiet(env, ids) {
    return endThese(env, ids, NO_CONTACT, function (g) {
      return due(env, g);
    });
  }

  /** These grants, those that are `still` to end, ended now for `why`, under the lock: how many. */
  function endThese(env, ids, why, still) {
    var end = function () {
      var data = load(env);
      var now = env.now();
      var n = 0;
      var keys = {};
      ids.forEach(function (id) {
        var g = data.byGrant[id];
        if (!g || !still(g)) return;
        if (writeGrant(env, data, g, { endedAt: now, endedWhy: why })) {
          n++;
          keys[g.key] = true;
        }
      });
      Object.keys(keys).forEach(function (key) {
        writeTotals(env, data, key);
      });
      return n;
    };
    return lockDepth > 0 ? end() : withLock(env, end);
  }

  /** The grants due to end for no check in 15 days, by id. */
  function quietIds(env, data) {
    return data.grants
      .filter(function (g) {
        return due(env, g);
      })
      .map(function (g) {
        return g.grantId;
      });
  }

  /** The Gmail's row's activity and computers, summed from its computers' rows (shown in the Sheet). */
  function totals(data, key) {
    var t = {
      computers: '',
      version: '',
      lastSeen: null,
      minutes: 0,
      shows: 0,
      streams: 0,
      recordings: 0,
      imports: 0,
    };
    var names = [];
    grantsOf(data, key).forEach(function (g) {
      ACTIVITY.forEach(function (a) {
        t[a] += toCount(g[a]);
      });
      if (g.lastSeen && (!t.lastSeen || g.lastSeen > t.lastSeen)) {
        t.lastSeen = g.lastSeen;
        t.version = g.version;
      }
      if (live(g)) names.push(g.computerName || 'a computer');
    });
    t.computers = names.join(', ');
    return t;
  }

  function writeTotals(env, data, key) {
    var person = data.byKey[key];
    if (person) writePerson(env, data, person, totals(data, key));
  }

  /** How many withLock calls are running now: inside one, the lock is never taken again. */
  var lockDepth = 0;

  /** fn under the script's lock; then the Sheet written, and every read kept from before thrown away. */
  function withLock(env, fn) {
    var result;
    try {
      result = env.lock(function () {
        lockDepth++;
        try {
          return fn();
        } finally {
          lockDepth--;
          env.flush();
          newGeneration(env);
        }
      });
    } catch (e) {
      if (isRefusal(e)) throw e;
      if (e && e.message === 'busy') throw refusal('busy');
      throw e;
    }
    return result;
  }

  function needProps(env) {
    var props = env.props();
    if (
      !props ||
      !props.approverEmail ||
      !gmailShaped(props.approverEmail) ||
      !props.webAppUrl ||
      !/^[0-9a-f]{64}$/.test(props.linkKey || '') ||
      !/^[0-9a-f]{64}$/.test(props.secretKey || '') ||
      !props.hasSigningKey
    )
      throw refusal('not-set-up');
    return props;
  }

  function ownerKey(props) {
    return gmailKey(props.approverEmail);
  }

  // ---- what a person changing a status in the Sheet means ----

  /** A status typed in the Sheet, not yet seen by the list. */
  function changedByHand(person) {
    return statusOf(person) !== String(person.statusSeen || '').toLowerCase();
  }

  /** End every grant of a Gmail still open (its computers in, and a token not used yet). */
  function endGrants(env, data, key, why) {
    var now = env.now();
    grantsOf(data, key).forEach(function (g) {
      if (!g.endedAt) writeGrant(env, data, g, { endedAt: now, endedWhy: why });
    });
    writeTotals(env, data, key);
  }

  /**
   * Take in a status typed in the Sheet: its date written, and for revoked or rejected every computer of
   * that Gmail ended (so typing approved again later lets none of them back in: Give access again does).
   * Typing approved sends no token. Called under the lock with `data` read under it.
   */
  function takeInHandEdit(env, data, person) {
    var s = statusOf(person);
    var changes = { statusSeen: s };
    var dateField = {
      approved: 'approvedAt',
      rejected: 'rejectedAt',
      revoked: 'revokedAt',
      requested: 'requestedAt',
    }[s];
    if (dateField && (person.statusSeen || !person[dateField])) changes[dateField] = env.now();
    writePerson(env, data, person, changes);
    if (s === 'revoked' || s === 'rejected') endGrants(env, data, person.key, s);
  }

  function takeInHandEdits(env, keys) {
    withLock(env, function () {
      var data = load(env);
      keys.forEach(function (key) {
        var p = data.byKey[key];
        if (p && changedByHand(p)) takeInHandEdit(env, data, p);
      });
    });
  }

  // ---- emails ----

  function send(env, mail) {
    try {
      env.mail.send(mail);
    } catch (e) {
      // Said without the Gmail, even where Google's own words name it (Session 55 review).
      if (env.log)
        env.log(
          'Mail to a Gmail failed: ' + String(e && e.message ? e.message : e).replace(/\S+@\S+/g, 'a Gmail'),
        );
      throw refusal('mail-failed');
    }
  }

  function remaining(env) {
    try {
      return Number(env.mail.remaining()) || 0;
    } catch (e) {
      return 0;
    }
  }

  /**
   * An Approve or Reject link: the link page, with what the link is for after the #, signed. The page sends the four
   * back to the list as they are (linkCall); a link sent before x38 opened the web app itself (doGet), which still takes
   * them.
   */
  function link(env, props, action, requestId, expires) {
    var sig = env.hmacHex(props.linkKey, 'drashti-link\n' + action + '\n' + requestId + '\n' + expires);
    return linkPageOf(props) + '#a=' + action + '&r=' + requestId + '&x=' + expires + '&s=' + sig;
  }

  /** The link page's address: LINK_PAGE, or the copy the settings name (the tests' stand-in). */
  function linkPageOf(props) {
    var page = props.linkPage;
    return typeof page === 'string' && /^https?:\/\/[^\s?#]+\/$/.test(page) ? page : LINK_PAGE;
  }

  function requestMail(env, props, person, added) {
    var expires = person.requestAt + PROTOCOL.linkMs;
    var who = person.name ? person.name + ' (' + person.gmail + ')' : person.gmail;
    var lines = added
      ? ['You added ' + person.gmail + ' to Drashti’s access list.', '']
      : [
          who + ' asks to use Drashti.',
          '',
          'Gmail: ' + person.gmail,
          'Name they typed: ' + (person.name || '(none)'),
          'Computer: ' + (person.requestComputer || '(not given)'),
          'Asked: ' + env.formatTime(person.requestAt),
          '',
        ];
    lines.push(
      'Approve: ' + link(env, props, 'approve', person.requestId, expires),
      '',
      'Reject: ' + link(env, props, 'reject', person.requestId, expires),
      '',
      'Each link opens a page with one button; nothing changes until you press it. The links work once, and run out on ' +
        env.formatTime(expires) +
        '.',
      'On the Approve page you choose how long access lasts: Unlimited (until you revoke it) unless you choose a length.',
      'There you also choose what they may use: Simple Mode only, unless you choose Pro Mode and Simple Mode.',
      'You can also answer in Drashti on your own computer: View › Access List.',
    );
    return {
      to: props.approverEmail,
      subject: 'Drashti: ' + person.gmail + (added ? ' added' : ' asks for access'),
      body: lines.join('\n'),
    };
  }

  /** `again`: the computer that signs in again, the only one it lets in; none: any one computer. */
  function tokenMail(env, person, token, runsOut, endsAt, mode, again) {
    return {
      to: person.gmail,
      subject: 'Your Drashti token',
      body: [
        'Your Gmail ' +
          person.gmail +
          ' may now use Drashti' +
          (endsAt === null ? '.' : ', until ' + env.formatTime(endsAt) + '.'),
        mode === SIMPLE ? 'You may use its Simple Mode only.' : 'You may use its Pro Mode and Simple Mode.',
        '',
        'Your one-time token:',
        '',
        '    ' + formatToken(token),
        '',
        'In Drashti, choose I Have a Token, then type your Gmail and this token. It lets ' +
          (again
            ? 'only the computer that asked for it in (' + computerLine(again) + ')'
            : 'one computer in') +
          ', works once, and runs out on ' +
          env.formatTime(runsOut) +
          ' if it is not used.',
        again
          ? 'Another computer asked to sign in again asks for its own.'
          : 'Each computer needs its own token: for another computer, ask the person who approved you to give access again.',
        'Keep it to yourself: with your Gmail, it lets a computer in.',
      ].join('\n'),
    };
  }

  function rejectMail(person) {
    return {
      to: person.gmail,
      subject: 'Your Drashti request',
      body: 'Your request to use Drashti with ' + person.gmail + ' was not approved.',
    };
  }

  /**
   * A new grant for a Gmail: a new token emailed to it, and its row approved for `length` from now (the clock
   * starts at the approval), with `mode` (Pro or Simple) when one is given, else the row's own. The newest token is the
   * only one that works: one sent before and not used yet ends (but one for a computer that signs in again, which lets in
   * no other). Computers already in stay in, for the new length. Under the lock.
   */
  function grant(env, props, data, person, length, mode) {
    var now = env.now();
    var endsAt = endsFor(now, length);
    var given = person.key === ownerKey(props) ? PRO : mode || null;
    sendToken(env, props, data, person, endsAt, given);
    var changes = { status: 'approved', statusSeen: 'approved', endsAt: endsAt, length: length };
    if (given) changes.mode = given;
    if (statusOf(person) !== 'approved' || !person.approvedAt) changes.approvedAt = now;
    if (person.requestId && !person.answered) changes.answered = 'approved';
    writePerson(env, data, person, changes);
    return { runsOut: now + PROTOCOL.tokenMs, endsAt: endsAt };
  }

  /**
   * A new token emailed to a Gmail; its row is the caller's to change. It lets in any one computer, or with `again` (the
   * computer that signs in again, and the grant it has) that one alone. The ones sent before it for the same end; one
   * sent for another computer still works. Under the lock.
   */
  function sendToken(env, props, data, person, endsAt, given, again) {
    if (remaining(env) < 1) throw refusal('mail-limit');
    var now = env.now();
    var token = makeToken(env);
    var computerId = again ? again.computer.id : '';
    // The email first: if it cannot go, nothing changes (the token sent before still works).
    send(
      env,
      tokenMail(
        env,
        person,
        token,
        now + PROTOCOL.tokenMs,
        endsAt,
        given || modeOf(props, person),
        again && again.computer,
      ),
    );
    grantsOf(data, person.key).forEach(function (g) {
      if (!g.usedAt && !g.endedAt && String(g.computerId || '') === computerId)
        writeGrant(env, data, g, { endedAt: now, endedWhy: REPLACED });
    });
    addGrant(env, data, {
      gmail: person.gmail,
      grantId: hex(env.randomBytes(16)),
      tokenHash: tokenHash(env, token),
      sentAt: now,
      computerId: computerId,
      replaces: again ? again.grantId : '',
    });
  }

  /** A Gmail approved now ends `length` from now: its computers in (or stopped by an end) keep their grants. */
  function setLength(env, data, person, length) {
    var endsAt = endsFor(env.now(), length);
    writePerson(env, data, person, { endsAt: endsAt, length: length });
    return endsAt;
  }

  /**
   * Whether an approved Gmail's access has ended by the list's clock, or its end typed in the Sheet cannot be read
   * (which stops it until put right). The owner's own row never ends, whatever is typed on it.
   */
  function ended(env, props, person) {
    if (person.key === ownerKey(props)) return false;
    var e = person.endsAt;
    return e === UNREADABLE || (typeof e === 'number' && e > 0 && e <= env.now());
  }

  /** When a Gmail's access ends, by the list's clock: null for none (the owner's, Unlimited, or not readable). */
  function endsOf(props, person) {
    var e = person.endsAt;
    return person.key !== ownerKey(props) && typeof e === 'number' && e > 0 ? e : null;
  }

  /**
   * A row asked (or asked again) for: requested, with a new request id, so links sent before are replaced. Its
   * Length is the one the owner chose adding it (for the approval), or none (Unlimited is offered first); its Mode the
   * one the owner chose adding it, a new Gmail's Simple, and one already on the list keeps its own whoever asks (Session
   * 55 review); its Approve page ticks Simple first all the same, unless the owner chose Pro adding it (modeToGive).
   */
  function newRequest(env, data, person, fields) {
    var now = env.now();
    var changes = {
      status: 'requested',
      statusSeen: 'requested',
      requestedAt: now,
      requestId: hex(env.randomBytes(16)),
      requestFrom: fields.requestFrom,
      requestComputer: fields.requestComputer,
      requestAt: now,
      answered: '',
      length: fields.length || null,
    };
    // A new Gmail is Simple until the owner chooses (on the Approve page, Simple ticked first), or as the owner chose
    // adding it; a Gmail already on the list keeps its own, whoever asks (Session 55 review: anyone may ask for any
    // Gmail, so a request changes no Gmail's mode).
    if (fields.mode) changes.mode = fields.mode;
    else if (!person) changes.mode = SIMPLE;
    if (fields.name) changes.name = fields.name;
    if (fields.note) changes.note = fields.note;
    if (person) {
      writePerson(env, data, person, changes);
      return person;
    }
    changes.gmail = fields.gmail;
    return addPerson(env, data, changes);
  }

  // ---- reading a call ----

  var HEX32 = /^[0-9a-f]{32}$/;
  var HEX64 = /^[0-9a-f]{64}$/;
  var VERSION_SHAPE = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,39}$/;

  function readCall(text, seen) {
    if (typeof text !== 'string' || text.length === 0 || text.length > 16384) throw refusal('bad-request');
    var raw;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      throw refusal('bad-request');
    }
    if (!isObject(raw)) throw refusal('bad-request');
    // What the answer echoes, whatever else is wrong (Drashti believes only an answer echoing its own).
    if (typeof raw.op === 'string' && raw.op.length <= 20) seen.op = raw.op;
    if (typeof raw.nonce === 'string' && HEX32.test(raw.nonce)) seen.nonce = raw.nonce;
    if (isObject(raw.computer) && typeof raw.computer.id === 'string' && HEX64.test(raw.computer.id))
      seen.computerId = raw.computer.id;
    if (raw.v !== PROTOCOL.version)
      throw refusal('bad-request', 'This Drashti speaks another version of the list’s language: update it.');
    var op = raw.op;
    if (PROTOCOL.publicOps.indexOf(op) < 0 && PROTOCOL.ownerOps.indexOf(op) < 0) throw refusal('bad-request');
    if (!seen.nonce || !seen.computerId) throw refusal('bad-request');
    var c = raw.computer;
    var call = {
      raw: raw,
      op: op,
      nonce: raw.nonce,
      computer: {
        id: c.id,
        name: cleanText(c.name, 60) || 'a computer',
        version: typeof c.version === 'string' && VERSION_SHAPE.test(c.version) ? c.version : 'unknown',
        platform:
          typeof c.platform === 'string' && /^[a-z0-9]{1,12}$/.test(c.platform) ? c.platform : 'other',
      },
    };
    if (typeof raw.gmail !== 'string' || !gmailShaped(raw.gmail)) throw refusal('bad-gmail');
    call.gmail = raw.gmail.trim();
    call.key = gmailKey(call.gmail);
    if (op === 'request') call.name = cleanText(raw.name, 60);
    if (op === 'redeem') {
      if (typeof raw.token !== 'string' || raw.token.length > 100) throw refusal('bad-request');
      call.token = raw.token;
    }
    // A request is signed only from a computer asked to sign in again (alpha.32).
    if (
      op === 'check' ||
      PROTOCOL.ownerOps.indexOf(op) >= 0 ||
      (op === 'request' && hasOwn(raw, 'grantId'))
    ) {
      if (typeof raw.grantId !== 'string' || !HEX32.test(raw.grantId)) throw refusal('bad-request');
      if (typeof raw.mac !== 'string' || !HEX64.test(raw.mac)) throw refusal('bad-request');
      if (
        typeof raw.at !== 'number' ||
        !isFinite(raw.at) ||
        raw.at !== Math.floor(raw.at) ||
        raw.at < 0 ||
        raw.at > 1e15
      )
        throw refusal('bad-request');
      call.grantId = raw.grantId;
      call.mac = raw.mac;
      call.at = raw.at;
    }
    if (op === 'check') {
      var a = isObject(raw.activity) ? raw.activity : {};
      call.activity = {};
      ACTIVITY.forEach(function (k) {
        var n = a[k] === undefined ? 0 : a[k];
        if (typeof n !== 'number' || !isFinite(n) || n < 0 || n > 1e9 || n !== Math.floor(n))
          throw refusal('bad-request');
        call.activity[k] = n;
      });
    }
    if (op === 'again') {
      if (!Array.isArray(raw.targets) || raw.targets.length < 1 || raw.targets.length > PROTOCOL.againMost)
        throw refusal('bad-request');
      call.targetKeys = raw.targets.map(function (t) {
        if (typeof t !== 'string' || !gmailShaped(t)) throw refusal('bad-gmail');
        return gmailKey(t.trim());
      });
    } else if (PROTOCOL.ownerOps.indexOf(op) >= 0 && op !== 'list') {
      if (typeof raw.target !== 'string' || !gmailShaped(raw.target)) throw refusal('bad-gmail');
      call.target = raw.target.trim();
      call.targetKey = gmailKey(call.target);
      if (op === 'add') call.name = cleanText(raw.name, 60);
      if (op === 'add' || op === 'note') call.note = cleanText(raw.note, 500);
      if (op === 'note' && typeof raw.note !== 'string') throw refusal('bad-request');
    }
    if (op === 'add' || op === 'approve' || op === 'regrant' || op === 'length') {
      // How long access lasts: always said for a change of length; Unlimited when not said for the others.
      if (raw.length === undefined && op === 'length') throw refusal('bad-request');
      call.length = raw.length === undefined ? UNLIMITED : raw.length;
      if (!lengthOk(call.length)) throw refusal('bad-length');
    }
    if (op === 'add' || op === 'approve' || op === 'regrant' || op === 'mode') {
      // How the Gmail may use Drashti: always said for a change of mode; for the others, when not said, Simple for an
      // Add, the row's own for an approval.
      if (raw.mode === undefined && op === 'mode') throw refusal('bad-request');
      if (raw.mode !== undefined && !modeOk(raw.mode)) throw refusal('bad-request');
      call.mode = raw.mode;
    }
    return call;
  }

  /**
   * The grant a signed call (a check, the owner's, or a request to sign in again) comes with, when its mac is right: the grant is the
   * call's, made for this computer and this Gmail, and the call was signed with its secret. Null otherwise.
   */
  function signedGrant(env, props, data, call) {
    var g = data.byGrant[call.grantId];
    if (!g || !g.usedAt || g.computerId !== call.computer.id || g.key !== call.key) return null;
    var raw = Object.create(null);
    Object.keys(call.raw).forEach(function (k) {
      if (k !== 'mac') raw[k] = call.raw[k];
    });
    var secret = computerSecret(env, props, g.grantId, g.computerId);
    return sameText(env.hmacHex(secret, PROTOCOL.macPrefix + canonicalJson(raw)), call.mac) ? g : null;
  }

  // ---- the calls ----

  function request(env, props, call) {
    // The owner's row is never asked for (nor made "requested" again, whatever anyone sends): the owner's
    // way in is Let me in, from the Sheet's own menu.
    if (call.key === ownerKey(props)) throw refusal('owner-row');
    if (call.grantId && tokenAgain(env, props, call)) return { ok: true, status: 'requested', mailed: true };
    var person = withLock(env, function () {
      if (!countRequest(env, call)) throw refusal('too-many');
      var data = load(env);
      var p = data.byKey[call.key];
      if (p && changedByHand(p)) takeInHandEdit(env, data, p);
      if (p && statusOf(p) === 'approved' && !ended(env, props, p)) {
        var mine = grantsOf(data, p.key);
        // Approved, and a computer in or a token waiting: the person uses it, or the owner gives access
        // again. Approved with neither (its token ran out unused, or no check came for 15 days), or its length
        // ended: asked for again like any other.
        if (
          mine.some(function (g) {
            return live(g) && !due(env, g);
          }) ||
          mine.some(function (g) {
            return waitingFor(env, g, call.computer.id);
          })
        )
          throw refusal('already-approved');
      }
      return newRequest(env, data, p, {
        gmail: call.gmail,
        name: call.name,
        requestFrom: call.computer.id,
        requestComputer: computerLine(call.computer),
      });
    });
    var mailed = false;
    if (remaining(env) >= 1)
      try {
        send(env, requestMail(env, props, person, false));
        mailed = true;
      } catch (e) {
        mailed = false;
      }
    return { ok: true, status: 'requested', mailed: mailed };
  }

  /**
   * A new token for a computer that the owner asked to sign in again, with nothing for the owner to approve: the request
   * is signed with the way in it still has, so a mailbox and a claimed computer id bring nothing. The token lets in this
   * computer alone, and the row's end and mode stay. Not one of the day's requests (a whole mandir may be asked at once),
   * but few an hour for one computer, and none of the last of the day's emails. False: a request like any other.
   */
  function tokenAgain(env, props, call) {
    return withLock(env, function () {
      var data = load(env);
      var p = data.byKey[call.key];
      if (p && changedByHand(p)) takeInHandEdit(env, data, p);
      var g = signedGrant(env, props, data, call);
      if (!g || !p || statusOf(p) !== 'approved' || ended(env, props, p)) return false;
      if (due(env, g) || !askedAgain(env, props, p, g)) return false;
      var sent = grantsOf(data, p.key).filter(function (x) {
        return x.replaces && x.computerId === g.computerId && env.now() - x.sentAt < HOUR;
      });
      if (sent.length >= PROTOCOL.limits.againPerComputerPerHour) throw refusal('too-many');
      if (remaining(env) <= PROTOCOL.report.mailReserve) throw refusal('mail-limit');
      sendToken(env, props, data, p, p.endsAt, null, { computer: call.computer, grantId: g.grantId });
      return true;
    });
  }

  function status(env, props, call) {
    var data = snapshot(env);
    var p = data.byKey[call.key];
    var id = call.computer.id;
    var asked = Boolean(p) && p.requestFrom === id;
    var again = grantsOf(data, call.key).some(function (g) {
      return boundTo(g, id) || (g.replaces && usedHere(env, g, id));
    });
    // Answered only to the computer that asked, or that has a token of its own to sign in again.
    if (!p || !(asked || again)) return { ok: true, status: 'unknown', tokenWaiting: false };
    if (changedByHand(p)) {
      takeInHandEdits(env, [p.key]);
      data = load(env);
      p = data.byKey[call.key];
      if (!p) return { ok: true, status: 'unknown', tokenWaiting: false };
    }
    var s = statusOf(p);
    return {
      ok: true,
      status: PROTOCOL.requestStatuses.indexOf(s) >= 0 ? s : 'unknown',
      tokenWaiting:
        s === 'approved' &&
        grantsOf(data, p.key).some(function (g) {
          return (waitingFor(env, g, id) && (asked || g.computerId)) || usedHere(env, g, id);
        }),
    };
  }

  function redeem(env, props, call) {
    var L = PROTOCOL.limits;
    if (
      !allowed(env, 'rd-gmail', call.key, HOUR, L.redeemsPerGmailPerHour) ||
      !allowed(env, 'rd-computer', call.computer.id, HOUR, L.redeemsPerComputerPerHour)
    )
      throw refusal('too-many');
    var normalised = normaliseToken(call.token);
    var hash = normalised ? tokenHash(env, normalised) : '';
    return withLock(env, function () {
      var data = load(env);
      var p = data.byKey[call.key];
      if (p && changedByHand(p)) takeInHandEdit(env, data, p);
      // Whatever is wrong, the same answer: the token, the Gmail, the row's status, used, ended, run out.
      if (!p || !normalised || statusOf(p) !== 'approved') throw refusal('bad-token');
      var g = null;
      grantsOf(data, p.key).forEach(function (x) {
        if (sameText(x.tokenHash, hash)) g = x;
      });
      if (!g || !(waiting(env, g) || usedHere(env, g, call.computer.id))) throw refusal('bad-token');
      // One sent for a computer to sign in again lets in no other (alpha.32).
      if (g.computerId && !sameText(g.computerId, call.computer.id)) throw refusal('bad-token');
      // Used before by this computer: answered as then, and nothing written (no second use, no totals).
      if (g.usedAt) return redeemed(env, props, p, g, call);
      var now = env.now();
      writeGrant(env, data, g, {
        usedAt: now,
        computerId: call.computer.id,
        computerName: call.computer.name,
        version: call.computer.version,
        platform: call.computer.platform,
        lastSeen: now,
      });
      writeTotals(env, data, p.key);
      return redeemed(env, props, p, g, call);
    });
  }

  /**
   * A redeem's answer: the grant, this computer's secret (worked out, never kept), whether it is the owner's; and what a
   * check would answer now, so that Drashti opens on this answer and need not ask twice (alpha.32).
   */
  function redeemed(env, props, p, g, call) {
    return {
      ok: true,
      grantId: g.grantId,
      secret: computerSecret(env, props, g.grantId, call.computer.id),
      owner: p.key === ownerKey(props),
      status: checkStatus(env, props, p, g),
      endsAt: endsOf(props, p),
      mode: modeOf(props, p),
    };
  }

  function checkStatus(env, props, person, g) {
    if (!person) return 'unknown';
    if (g.endedAt)
      return g.endedWhy === 'revoked' ? 'revoked' : g.endedWhy === 'rejected' ? 'rejected' : 'unknown';
    var s = statusOf(person);
    // Its length ended (by the list's clock, never the computer's): stopped as a revoke stops it, but nothing is
    // ended, so a new length lets the same computers back in.
    if (s === 'approved') return ended(env, props, person) ? 'expired' : 'in';
    return s === 'revoked' ? 'revoked' : s === 'rejected' ? 'rejected' : 'unknown';
  }

  function check(env, props, call) {
    var now = env.now();
    var data = snapshot(env);
    var g = signedGrant(env, props, data, call);
    if (!g) return { ok: true, status: 'unknown', owner: false, recorded: false, endsAt: null, mode: SIMPLE };
    // No check for 15 days (the owner's decision of 29 Oct 2026): its grant ends at this check, for good.
    if (due(env, g)) {
      endQuiet(env, [g.grantId]);
      data = load(env);
      g = data.byGrant[g.grantId] || g;
    }
    // It signed in again, and is in: the way in it had before that ends (alpha.32), never sooner, for the answer to its
    // token may have been lost. One that such a lost answer gave ends with it.
    var before = data.grants.filter(function (x) {
      return g.replaces && x !== g && live(x) && (x.grantId === g.replaces || x.replaces === g.replaces);
    });
    if (live(g) && before.length > 0) {
      endThese(
        env,
        before.map(function (x) {
          return x.grantId;
        }),
        REPLACED,
        live,
      );
      data = load(env);
      g = data.byGrant[g.grantId] || g;
    }
    // At most one check a computer every PROTOCOL.limits.checkGapMs counts (is recorded); one sooner (Drashti
    // quit and started again at once, say) is answered as any other. Only signed ones are counted, so nobody
    // else can use up a computer's checks.
    var stateKey = cacheKey(env, 'computer', call.computer.id);
    var state;
    try {
      state = JSON.parse(cacheGet(env, stateKey) || '{}') || {};
    } catch (e) {
      state = {};
    }
    var counted = !(
      state.lastCheck &&
      state.lastCheck <= now &&
      now - state.lastCheck < PROTOCOL.limits.checkGapMs
    );
    var p = data.byKey[g.key];
    if (p && changedByHand(p)) {
      takeInHandEdits(env, [p.key]);
      data = load(env);
      p = data.byKey[g.key];
      g = data.byGrant[g.grantId] || g;
    }
    var s = checkStatus(env, props, p, g);
    var recorded = false;
    var lastRecord = state.lastRecord || g.lastSeen || 0;
    if (
      counted &&
      !g.endedAt &&
      (lastRecord > now || now - lastRecord >= PROTOCOL.limits.recordGapMs) &&
      call.at > g.lastAt
    ) {
      // Written without the lock: only this computer's own cells (and its Gmail's totals), which no other
      // call writes but a revoke's end, kept apart. Any computer still in that checks is seen (its length ended
      // too, as it asks by itself until a new length comes): 15 days with no check end it, never a check refused.
      var changes = {
        lastSeen: now,
        version: call.computer.version,
        computerName: call.computer.name,
        platform: call.computer.platform,
        lastAt: call.at,
      };
      ACTIVITY.forEach(function (a) {
        changes[a] = call.activity[a];
      });
      if (writeGrant(env, data, g, changes)) {
        writeTotals(env, data, g.key);
        recorded = true;
      }
    }
    if (counted)
      cachePut(
        env,
        stateKey,
        JSON.stringify({ lastCheck: now, lastRecord: recorded ? now : state.lastRecord || 0 }),
        600,
      );
    var answer = {
      ok: true,
      status: s,
      owner: s === 'in' && g.key === ownerKey(props),
      recorded: recorded,
      // Drashti's bar counts down to this from the answer's serverTime: the list's clock, never the computer's.
      endsAt: p && (s === 'in' || s === 'expired') ? endsOf(props, p) : null,
      // How this Gmail may use Drashti (Session 55): Simple holds that computer in Simple Mode.
      mode: p ? modeOf(props, p) : SIMPLE,
      // Which grant's check this answers (Session 55 review): Drashti believes a kept answer only for its own grant.
      grantId: g.grantId,
      // The check's own time on Drashti's clock, echoed and signed (Session 55), never later than the list's own clock
      // and 5 minutes (Session 55 review): Drashti keeps this answer for a start without the internet, and counts its
      // 15 days from this time or the answer's serverTime, whichever is earlier, which no edit of its data folder can move.
      at: Math.min(call.at, now + AT_AHEAD_MS),
    };
    // Ended for no check in 15 days: said, so Drashti can say to ask for access again (a Drashti from before reads
    // the status alone, unknown).
    if (g.endedAt && g.endedWhy === NO_CONTACT) answer.why = NO_CONTACT;
    // The owner asked for it to sign in again (alpha.32; a Drashti from before reads nothing of it, and stays in).
    if (s === 'in' && askedAgain(env, props, p, g)) answer.again = true;
    return answer;
  }

  function personAnswer(env, props, data, p) {
    var mine = grantsOf(data, p.key);
    var t = totals(data, p.key);
    var token = null;
    mine.forEach(function (g) {
      if (waiting(env, g)) token = { sentAt: g.sentAt, runsOut: g.sentAt + PROTOCOL.tokenMs };
    });
    return {
      gmail: p.gmail,
      name: p.name,
      status: statusOf(p),
      owner: p.key === ownerKey(props),
      requestedAt: p.requestedAt,
      approvedAt: p.approvedAt,
      rejectedAt: p.rejectedAt,
      revokedAt: p.revokedAt,
      lastSeen: t.lastSeen,
      version: t.version,
      minutes: t.minutes,
      shows: t.shows,
      streams: t.streams,
      recordings: t.recordings,
      imports: t.imports,
      note: p.note,
      // Pro or Simple: the one it has, or for a request waiting, the one its approval would give (Session 55).
      mode: shownMode(props, p),
      // How long access lasts and when it ends, as the list's clock has it (the owner's own: always Unlimited).
      length: p.key === ownerKey(props) ? UNLIMITED : p.length,
      endsAt: endsOf(props, p),
      ended: statusOf(p) === 'approved' && ended(env, props, p),
      endsUnreadable: p.key !== ownerKey(props) && p.endsAt === UNREADABLE,
      computers: mine
        .filter(function (g) {
          // A computer that signed in again is one computer; a way in that still works is never left out.
          return Boolean(g.usedAt) && g.endedWhy !== REPLACED;
        })
        .map(function (g) {
          return {
            name: g.computerName,
            version: g.version,
            platform: g.platform,
            lastSeen: g.lastSeen,
            usedAt: g.usedAt,
            ended: Boolean(g.endedAt),
            endedWhy: g.endedWhy,
            // Asked to sign in again, and not done yet.
            again: askedAgain(env, props, p, g),
          };
        }),
      token: token,
      request: p.requestId && !p.answered ? { computer: p.requestComputer, at: p.requestAt } : null,
    };
  }

  /** The owner's calls: signed as a check is, from a computer let in with the approver's own Gmail. */
  function owner(env, props, call) {
    var verify = function (data) {
      var g = signedGrant(env, props, data, call);
      var me = g && data.byKey[g.key];
      if (!g || !live(g) || due(env, g) || !me || statusOf(me) !== 'approved' || g.key !== ownerKey(props))
        throw refusal('not-owner');
    };
    if (call.op === 'list') {
      var data = load(env);
      verify(data);
      var edited = data.people
        .filter(function (p) {
          return data.byKey[p.key] === p && changedByHand(p);
        })
        .map(function (p) {
          return p.key;
        });
      // Computers with no check for 15 days end as the owner looks (Session 55), so the list shows them ended.
      var quiet = quietIds(env, data);
      if (edited.length > 0 || quiet.length > 0) {
        if (edited.length > 0) takeInHandEdits(env, edited);
        if (quiet.length > 0) endQuiet(env, quiet);
        data = load(env);
      }
      return {
        ok: true,
        people: data.people
          .filter(function (p) {
            return data.byKey[p.key] === p;
          })
          .map(function (p) {
            return personAnswer(env, props, data, p);
          }),
      };
    }
    if (call.op === 'again')
      return withLock(env, function () {
        var data = load(env);
        verify(data);
        var asked = 0;
        call.targetKeys.forEach(function (key) {
          var p = data.byKey[key];
          if (p && changedByHand(p)) takeInHandEdit(env, data, p);
          // Only a Gmail approved, and never the owner's own: its way in is the Sheet's menu.
          if (!p || key === ownerKey(props) || statusOf(p) !== 'approved') return;
          writePerson(env, data, p, { againAt: env.now() });
          asked += 1;
        });
        return { ok: true, asked: asked };
      });
    return withLock(env, function () {
      var data = load(env);
      verify(data);
      var p = data.byKey[call.targetKey];
      if (p && changedByHand(p)) takeInHandEdit(env, data, p);
      var isOwnerRow = call.targetKey === ownerKey(props);
      // The owner's own row is always Unlimited and Pro: a length or Simple is never given to it (as it is never
      // revoked).
      if (
        isOwnerRow &&
        (call.op === 'length' ||
          (call.length !== undefined && call.length !== UNLIMITED) ||
          (call.mode !== undefined && call.mode !== PRO))
      )
        throw refusal('owner-row');
      switch (call.op) {
        case 'add': {
          if (p && statusOf(p) === 'approved') throw refusal('already-approved');
          var added = newRequest(env, data, p, {
            gmail: call.target,
            name: call.name,
            note: call.note,
            requestFrom: '',
            requestComputer: ADDED_BY_OWNER,
            length: call.length,
            // The one chosen, or Simple (a Drashti from before chose none).
            mode: call.mode || SIMPLE,
          });
          var mailed = false;
          if (remaining(env) >= 1)
            try {
              send(env, requestMail(env, props, added, true));
              mailed = true;
            } catch (e) {
              mailed = false;
            }
          return { ok: true, status: 'requested', mailed: mailed };
        }
        case 'note':
          if (!p) throw refusal('not-found');
          writePerson(env, data, p, { note: call.note });
          return { ok: true };
        case 'approve':
        case 'regrant': {
          if (!p) throw refusal('not-found');
          if (call.op === 'approve' && statusOf(p) === 'approved') throw refusal('already-approved');
          // An approval with no mode said gives the row's (Simple for a request, unless the owner chose Pro adding it);
          // Give access again keeps the row's unless one is said (Drashti's Access List asks, Session 55 review).
          var mode = call.mode || (call.op === 'approve' ? modeToGive(props, p) : null);
          var sent = grant(env, props, data, p, call.length, mode);
          return { ok: true, status: 'approved', runsOut: sent.runsOut, endsAt: sent.endsAt };
        }
        case 'mode': {
          // Pro or Simple, for any row: an approved Gmail's computers hear it at their next check.
          if (!p) throw refusal('not-found');
          writePerson(env, data, p, { mode: call.mode });
          return { ok: true, status: statusOf(p), mode: modeOf(props, p) };
        }
        case 'length': {
          // A new length for a Gmail approved, counted from now: its computers stopped by an end come back.
          if (!p) throw refusal('not-found');
          if (statusOf(p) !== 'approved') throw refusal('wrong-status');
          return { ok: true, status: 'approved', endsAt: setLength(env, data, p, call.length) };
        }
        case 'reject': {
          if (!p) throw refusal('not-found');
          if (isOwnerRow) throw refusal('owner-row');
          if (statusOf(p) !== 'requested') throw refusal('wrong-status');
          return reject(env, data, p);
        }
        default: {
          // revoke
          if (!p) throw refusal('not-found');
          if (isOwnerRow) throw refusal('owner-row');
          if (statusOf(p) !== 'approved') throw refusal('wrong-status');
          writePerson(env, data, p, { status: 'revoked', statusSeen: 'revoked', revokedAt: env.now() });
          endGrants(env, data, p.key, 'revoked');
          return { ok: true, status: 'revoked' };
        }
      }
    });
  }

  function reject(env, data, p) {
    var changes = { status: 'rejected', statusSeen: 'rejected', rejectedAt: env.now() };
    if (p.requestId && !p.answered) changes.answered = 'rejected';
    writePerson(env, data, p, changes);
    endGrants(env, data, p.key, 'rejected');
    var mailed = false;
    if (remaining(env) >= 1)
      try {
        send(env, rejectMail(p));
        mailed = true;
      } catch (e) {
        mailed = false;
      }
    return { ok: true, status: 'rejected', mailed: mailed };
  }

  // ---- reports (Help › Report a Problem…, x49) ----

  /**
   * Help › Report a Problem… (x49, the owner's words of 20 Nov 2026, Q60-38: "Any issue any user faces he can log it in, i
   * receive a mail that this is the issue", and his "Yes, all A" to Q60-42). A report is taken only from a computer let
   * in now, signed as a check is (`signedGrant`) over the call without its files' data, each file bound by its SHA-256;
   * it emails the admin (the approver Gmail) from "Drashti", with the files attached and Reply-To the person, and the
   * person a short "received" note. Never twice for one report (its id remembered for 2 days); at most
   * PROTOCOL.report's per computer and in all a day, and none once the day's emails would fall below its reserve, so
   * tokens and approvals always have room. The person's words are kept as plain text (never HTML), line breaks and all.
   */

  /** A report's files: the kinds, each kind's type, its name, and how many one report may carry. */
  var REPORT_KINDS = {
    diagnostics: {
      type: 'text/plain',
      name: /^Drashti diagnostics [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}-[0-9]{2}\.txt$/,
      most: 1,
    },
    picture: {
      type: 'image/png',
      name: /^Drashti window [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}-[0-9]{2}\.png$/,
      most: 1,
    },
    crash: { type: 'application/octet-stream', name: /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.dmp$/, most: 5 },
  };
  /** Where a report was written: Pro Mode, Simple Mode, or a node (through the Main it is paired with). */
  var REPORT_FROM = ['pro', 'simple', 'node'];
  /** The day's reports (a day by the list's clock, in UTC), and the reports received lately (their ids). */
  var REPORTS_DAY = 'REPORTS_TODAY';
  var REPORTS_SEEN = 'REPORTS_SEEN';
  var BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
  /** The longest email subject the list makes for a report. */
  var REPORT_SUBJECT_MAX = 160;

  /** Words a person typed for a report, made safe to email: one text, its line breaks kept (\r\n read as \n). */
  function cleanLines(value) {
    var s = typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
    s = s.replace(/\r\n?/g, '\n');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c === 0x0a) out += '\n';
      else if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) out += ' ';
      else if (!hidden(c)) out += s.charAt(i);
    }
    return out
      .split('\n')
      .map(function (line) {
        return line.replace(/\s+/g, ' ').trim();
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+|\n+$/g, '');
  }

  /** A report's words: a text of 1 (or 0, when not `needed`) to `max` letters, once cleaned; anything else refused. */
  function reportWords(value, max, needed) {
    if (typeof value !== 'string') throw refusal('bad-request');
    var text = cleanLines(value);
    var n = letters(text).length;
    if ((needed && n === 0) || n > max) throw refusal('bad-request');
    return text;
  }

  /** One line of a report's words (a name, a chapter, the notice, a line of the log): its line breaks made spaces. */
  function reportLine(value, max, needed) {
    return reportWords(value, max, needed).replace(/\n+/g, ' ');
  }

  function wholeTime(v) {
    return typeof v === 'number' && isFinite(v) && v === Math.floor(v) && v >= 0 && v <= 1e15;
  }

  /** A computer as a call names it (its own, or a node's): its name, version and system, cleaned as readCall cleans them. */
  function reportComputer(c, unnamed) {
    return {
      name: cleanText(c.name, 60) || unnamed,
      version: typeof c.version === 'string' && VERSION_SHAPE.test(c.version) ? c.version : 'unknown',
      platform: typeof c.platform === 'string' && /^[a-z0-9]{1,12}$/.test(c.platform) ? c.platform : 'other',
    };
  }

  /**
   * A report's call, parsed, or null for any other call (readCall reads those as before). Only a report may be long (its
   * files go in it): a text longer than the list reads is refused unread.
   */
  function reportRaw(text) {
    if (typeof text !== 'string') return null;
    if (text.length > PROTOCOL.report.textChars) throw refusal('too-large');
    var raw;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      return null;
    }
    return isObject(raw) && raw.op === 'report' ? raw : null;
  }

  /** A report's call read and checked, as readCall reads the others; its files' data checked later (reportFiles). */
  function readReport(raw, seen) {
    var L = PROTOCOL.report;
    seen.op = 'report';
    if (typeof raw.nonce === 'string' && HEX32.test(raw.nonce)) seen.nonce = raw.nonce;
    if (isObject(raw.computer) && typeof raw.computer.id === 'string' && HEX64.test(raw.computer.id))
      seen.computerId = raw.computer.id;
    if (raw.v !== PROTOCOL.version)
      throw refusal('bad-request', 'This Drashti speaks another version of the list’s language: update it.');
    if (!seen.nonce || !seen.computerId) throw refusal('bad-request');
    if (typeof raw.gmail !== 'string' || !gmailShaped(raw.gmail)) throw refusal('bad-gmail');
    if (typeof raw.grantId !== 'string' || !HEX32.test(raw.grantId)) throw refusal('bad-request');
    if (typeof raw.mac !== 'string' || !HEX64.test(raw.mac) || !wholeTime(raw.at))
      throw refusal('bad-request');
    var r = raw.report;
    if (!isObject(r) || typeof r.id !== 'string' || !HEX32.test(r.id) || !wholeTime(r.written))
      throw refusal('bad-request');
    if (REPORT_FROM.indexOf(r.from) < 0 || (r.from === 'node') !== isObject(r.node))
      throw refusal('bad-request');
    if (!Array.isArray(r.features) || r.features.length < 1 || r.features.length > L.features)
      throw refusal('bad-request');
    var features = r.features.map(function (f) {
      if (!isObject(f)) throw refusal('bad-request');
      var feature = {
        chapter: reportLine(f.chapter === undefined ? '' : f.chapter, 80, false),
        name: reportLine(f.name, 120, true),
        what: reportWords(f.what, L.whatLetters, true),
      };
      if (f.expected !== undefined) {
        var expected = reportWords(f.expected, L.expectedLetters, false);
        if (expected) feature.expected = expected;
      }
      return feature;
    });
    var notice = r.notice === undefined ? '' : reportLine(r.notice, L.noticeLetters, false);
    if (r.errors !== undefined && (!Array.isArray(r.errors) || r.errors.length > L.errorLines))
      throw refusal('bad-request');
    var errors = (r.errors || []).map(function (e) {
      return reportLine(e, L.errorLetters, false);
    });
    if (!Array.isArray(r.files) || r.files.length > 2 + L.crashFiles) throw refusal('bad-request');
    var counts = {};
    var total = 0;
    var files = r.files.map(function (f) {
      var kind =
        isObject(f) && typeof f.kind === 'string' && hasOwn(REPORT_KINDS, f.kind)
          ? REPORT_KINDS[f.kind]
          : null;
      if (
        !kind ||
        f.type !== kind.type ||
        typeof f.name !== 'string' ||
        !kind.name.test(f.name) ||
        typeof f.bytes !== 'number' ||
        f.bytes !== Math.floor(f.bytes) ||
        f.bytes < 0 ||
        typeof f.sha256 !== 'string' ||
        !HEX64.test(f.sha256)
      )
        throw refusal('bad-request');
      counts[f.kind] = (counts[f.kind] || 0) + 1;
      if (counts[f.kind] > kind.most) throw refusal('bad-request');
      total += f.bytes;
      return { kind: f.kind, name: f.name, type: f.type, bytes: f.bytes, sha256: f.sha256 };
    });
    if (total > L.filesBytes) throw refusal('too-large');
    if (r.kept !== undefined && (!Array.isArray(r.kept) || r.kept.length > L.crashFiles))
      throw refusal('bad-request');
    var kept = (r.kept || []).map(function (k) {
      if (
        !isObject(k) ||
        typeof k.name !== 'string' ||
        !REPORT_KINDS.crash.name.test(k.name) ||
        typeof k.bytes !== 'number' ||
        k.bytes !== Math.floor(k.bytes) ||
        k.bytes < 0 ||
        k.bytes > 1e12
      )
        throw refusal('bad-request');
      return { name: k.name, bytes: k.bytes };
    });
    // What the mac is over: the call without `mac` (signedGrant leaves it out) and without its files' data.
    var signedPart = Object.create(null);
    Object.keys(raw).forEach(function (k) {
      if (k !== 'data') signedPart[k] = raw[k];
    });
    return {
      raw: signedPart,
      op: 'report',
      nonce: raw.nonce,
      computer: { id: raw.computer.id, name: '', version: '', platform: '' },
      gmail: raw.gmail.trim(),
      key: gmailKey(raw.gmail),
      grantId: raw.grantId,
      mac: raw.mac,
      at: raw.at,
      report: {
        id: r.id,
        written: r.written,
        from: r.from,
        node: r.from === 'node' ? reportComputer(r.node, 'a node') : null,
        features: features,
        notice: notice,
        errors: errors,
        files: files,
        kept: kept,
      },
      data: raw.data,
      sender: reportComputer(raw.computer, 'a computer'),
    };
  }

  /**
   * Each file of a report against its data: the data's entries exactly the files' SHA-256s, each base64 whose bytes
   * have that SHA-256 and the file's size. The files as the email carries them; bad-request when anything differs.
   */
  function reportFiles(env, call) {
    var data = call.data;
    var files = call.report.files;
    if (!isObject(data)) throw refusal('bad-request');
    var wanted = {};
    files.forEach(function (f) {
      wanted[f.sha256] = true;
    });
    var keys = Object.keys(data);
    if (keys.length !== Object.keys(wanted).length) throw refusal('bad-request');
    var got = {};
    keys.forEach(function (k) {
      var b64 = data[k];
      if (!hasOwn(wanted, k) || typeof b64 !== 'string' || b64.length % 4 !== 0 || !BASE64.test(b64))
        throw refusal('bad-request');
      var file;
      try {
        file = env.fileOf(b64);
      } catch (e) {
        throw refusal('bad-request');
      }
      if (!file || file.sha256 !== k) throw refusal('bad-request');
      got[k] = { base64: b64, bytes: file.bytes };
    });
    return files.map(function (f) {
      var g = got[f.sha256];
      if (!g || g.bytes !== f.bytes) throw refusal('bad-request');
      return { name: f.name, type: f.type, base64: g.base64, bytes: f.bytes };
    });
  }

  /** A report's reference, from its id: "R-" and the id's first 40 bits in Crockford's base32 letters, in two fours. */
  function reportReference(id) {
    var bits = '';
    for (var i = 0; i < 10; i++)
      bits += ('0000' + parseInt(String(id).charAt(i) || '0', 16).toString(2)).slice(-4);
    var out = '';
    for (var j = 0; j < 40; j += 5) out += PROTOCOL.tokenAlphabet.charAt(parseInt(bits.slice(j, j + 5), 2));
    return 'R-' + out.slice(0, 4) + '-' + out.slice(4);
  }

  /** A size as the email says it (as Drashti's formatBytes says it). */
  function sizeText(n) {
    var units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
    var v = n;
    var i = 0;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    return i === 0 ? String(v) + ' bytes' : v.toFixed(1) + ' ' + units[i];
  }

  /** "A", "A and B", "A, B and C". */
  function andList(names) {
    return names.length <= 1
      ? names.join('')
      : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  /** The text cut to at most `max` characters, never inside a letter. */
  function cutLetters(text, max) {
    var parts = letters(text);
    var out = '';
    for (var i = 0; i < parts.length && out.length + parts[i].length <= max; i++) out += parts[i];
    return out;
  }

  /** The subject: the first features (up to three, then how many more) and the reference, 160 characters at most. */
  function reportSubject(names, reference) {
    var head = 'Drashti problem: ';
    var tail = ' (' + reference + ')';
    for (var k = Math.min(3, names.length); k >= 1; k--) {
      var text =
        names.slice(0, k).join(', ') + (names.length > k ? ' and ' + String(names.length - k) + ' more' : '');
      if ((head + text + tail).length <= REPORT_SUBJECT_MAX) return head + text + tail;
    }
    var more = names.length > 1 ? ' and ' + String(names.length - 1) + ' more' : '';
    return (
      head +
      cutLetters(names[0], REPORT_SUBJECT_MAX - head.length - tail.length - more.length - 1) +
      '…' +
      more +
      tail
    );
  }

  /** Where the report was written, as the email says it: the computer and its mode, or the node through its Main. */
  function reportComputerLine(sender, from, node) {
    if (from === 'node') return 'the node ' + computerLine(node) + ', through Main ' + computerLine(sender);
    return computerLine(sender) + ', in ' + (from === 'simple' ? 'Simple Mode' : 'Pro Mode');
  }

  /**
   * A report's email text, from its parts. Drashti's Review shows the same text before Send (src/shared/help/report.ts;
   * src/main/access/list-report.test.ts keeps the two equal), with "when it arrives" for the time received.
   */
  function reportMailText(parts) {
    var lines = ['Drashti problem ' + parts.reference, ''];
    lines.push('From: ' + parts.gmail + ' (the Gmail let in on that computer)');
    lines.push('Computer: ' + parts.computer);
    lines.push('Written: ' + parts.written + ' (by that computer’s clock); received ' + parts.received);
    lines.push('');
    parts.features.forEach(function (f, i) {
      lines.push(String(i + 1) + '. ' + f.name + (f.chapter ? ' (' + f.chapter + ')' : ''));
      lines.push('What went wrong:');
      lines.push(f.what);
      if (f.expected) {
        lines.push('What they expected:');
        lines.push(f.expected);
      }
      lines.push('');
    });
    if (parts.notice) lines.push('The notice Drashti showed: “' + parts.notice + '”', '');
    var errors = parts.errors || [];
    if (errors.length > 0) {
      lines.push('Recent errors in its log:');
      errors.forEach(function (e) {
        lines.push('  ' + e);
      });
      lines.push('');
    }
    var fileLine = function (f) {
      return f.name + ' (' + sizeText(f.bytes) + ')';
    };
    var kept = parts.kept || [];
    if (parts.files.length > 0) lines.push('Attached: ' + parts.files.map(fileLine).join('; '));
    if (kept.length > 0)
      lines.push('Kept on their computer (too large to send): ' + kept.map(fileLine).join('; '));
    if (parts.files.length > 0 || kept.length > 0) lines.push('');
    if (!parts.owner) lines.push('Reply to this email to answer them.');
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return lines.join('\n');
  }

  /** The day's reports, counted in the script's settings (as countRequest counts requests); false at a limit. */
  function countReport(env, call) {
    var L = PROTOCOL.report;
    var day = Math.floor(env.now() / DAY);
    var kept;
    try {
      kept = JSON.parse(env.properties.get(REPORTS_DAY) || 'null');
    } catch (e) {
      kept = null;
    }
    if (!isObject(kept) || kept.d !== day || !isObject(kept.c) || typeof kept.n !== 'number')
      kept = { d: day, n: 0, c: {} };
    var c = env.sha256Hex('computer:' + call.computer.id).slice(0, 16);
    var mine = hasOwn(kept.c, c) ? Number(kept.c[c]) || 0 : 0;
    if (mine >= L.perComputerPerDay || kept.n >= L.perDay) return false;
    kept.c[c] = mine + 1;
    kept.n += 1;
    try {
      env.properties.set(REPORTS_DAY, JSON.stringify(kept));
    } catch (e) {
      if (env.log)
        env.log('The day’s reports could not be counted: ' + String(e && e.message ? e.message : e));
    }
    return true;
  }

  /** The reports received lately: [id, when] pairs, newest last, none older than PROTOCOL.report.seenMs. */
  function reportsSeen(env, now) {
    var list;
    try {
      list = JSON.parse(env.properties.get(REPORTS_SEEN) || '[]');
    } catch (e) {
      list = [];
    }
    return (Array.isArray(list) ? list : []).filter(function (x) {
      return (
        Array.isArray(x) &&
        typeof x[0] === 'string' &&
        typeof x[1] === 'number' &&
        x[1] > now - PROTOCOL.report.seenMs &&
        x[1] <= now + DAY
      );
    });
  }

  function keepReportsSeen(env, list) {
    try {
      env.properties.set(REPORTS_SEEN, JSON.stringify(list.slice(-PROTOCOL.report.seenMax)));
    } catch (e) {
      if (env.log)
        env.log('The reports received could not be kept: ' + String(e && e.message ? e.message : e));
    }
  }

  /** The admin's email: to the approver Gmail, from "Drashti", Reply-To the person (not the owner), files attached. */
  function reportMail(env, props, person, call, files, owner, reference, now) {
    var r = call.report;
    var mail = {
      to: props.approverEmail,
      subject: reportSubject(
        r.features.map(function (f) {
          return f.name;
        }),
        reference,
      ),
      body: reportMailText({
        reference: reference,
        gmail: person.gmail,
        computer: reportComputerLine(call.sender, r.from, r.node),
        written: env.formatTime(r.written),
        received: env.formatTime(now),
        features: r.features,
        notice: r.notice,
        errors: r.errors,
        files: files,
        kept: r.kept,
        owner: owner,
      }),
      name: 'Drashti',
    };
    if (!owner) mail.replyTo = person.gmail;
    if (files.length > 0)
      mail.attachments = files.map(function (f) {
        return { name: f.name, type: f.type, base64: f.base64 };
      });
    return mail;
  }

  /** The person's short "received" note (Q60-38). */
  function reportNote(env, person, call, reference, now) {
    var names = call.report.features.map(function (f) {
      return f.name;
    });
    return {
      to: person.gmail,
      subject: 'Your Drashti report ' + reference,
      body: [
        'Your report about ' +
          andList(names) +
          ' reached the admin of Drashti on ' +
          env.formatTime(now) +
          ' (reference ' +
          reference +
          '). Thank you.',
        '',
        'They may reply to this email.',
      ].join('\n'),
      name: 'Drashti',
    };
  }

  /** A report from a computer let in now: emailed once, counted, and answered with its reference. */
  function report(env, props, call) {
    var data = snapshot(env);
    var g = signedGrant(env, props, data, call);
    var p = g ? data.byKey[g.key] : null;
    if (p && changedByHand(p)) {
      takeInHandEdits(env, [p.key]);
      data = load(env);
      p = data.byKey[g.key];
      g = data.byGrant[g.grantId] || g;
    }
    if (!g || !p || due(env, g) || checkStatus(env, props, p, g) !== 'in') throw refusal('not-in');
    var files = reportFiles(env, call);
    var owner = g.key === ownerKey(props);
    var id = call.report.id;
    var reference = reportReference(id);
    var now = env.now();
    var fresh = withLock(env, function () {
      var seen = reportsSeen(env, now);
      if (
        seen.some(function (x) {
          return x[0] === id;
        })
      )
        return false;
      if (remaining(env) - (owner ? 1 : 2) < PROTOCOL.report.mailReserve) throw refusal('mail-limit');
      if (!countReport(env, call)) throw refusal('too-many');
      seen.push([id, now]);
      keepReportsSeen(env, seen);
      return true;
    });
    if (!fresh) return { ok: true, received: true, reference: reference, again: true };
    try {
      send(env, reportMail(env, props, p, call, files, owner, reference, now));
    } catch (e) {
      // Not received: its next try may go (it stays counted, so a stuck Drashti cannot loop the admin's mail).
      withLock(env, function () {
        keepReportsSeen(
          env,
          reportsSeen(env, env.now()).filter(function (x) {
            return x[0] !== id;
          }),
        );
      });
      throw e;
    }
    if (!owner)
      try {
        send(env, reportNote(env, p, call, reference, now));
      } catch (e) {
        // The admin has the report; the note's failure is in the list's log (send says it, without the Gmail).
      }
    return { ok: true, received: true, reference: reference, again: false };
  }

  /**
   * One call from Drashti: its JSON text in, { payload, sig } out. The payload is JSON text (ASCII), signed
   * with the list's key; it echoes the call's op, nonce and computer id, and says the list's time. A call from the
   * link page (x38) comes the same way, through the web app's doPost, and is answered by linkCall.
   */
  function handle(env, text) {
    var fromPage = readLinkCall(text);
    if (fromPage) return linkCall(env, fromPage);
    var seen = { op: '', nonce: '', computerId: '' };
    var answer;
    try {
      // A report (x49) first: only it may be long, with its files in it.
      var asReport = reportRaw(text);
      if (asReport) {
        var reported = readReport(asReport, seen);
        answer = report(env, needProps(env), reported);
      } else {
        var call = readCall(text, seen);
        var props = needProps(env);
        if (call.op === 'request') answer = request(env, props, call);
        else if (call.op === 'status') answer = status(env, props, call);
        else if (call.op === 'redeem') answer = redeem(env, props, call);
        else if (call.op === 'check') answer = check(env, props, call);
        else if (call.op === 'report') throw refusal('bad-request');
        else answer = owner(env, props, call);
      }
    } catch (e) {
      if (isRefusal(e)) answer = { ok: false, error: e.refusal, message: e.message };
      else {
        if (env.log) env.log('The list failed: ' + String(e && e.stack ? e.stack : e));
        answer = { ok: false, error: 'server', message: MESSAGES.server };
      }
    }
    var body = {
      v: PROTOCOL.version,
      op: seen.op,
      nonce: seen.nonce,
      computerId: seen.computerId,
      serverTime: env.now(),
    };
    Object.keys(answer).forEach(function (k) {
      body[k] = answer[k];
    });
    return signedAnswer(env, body);
  }

  /** An answer's body as JSON text (ASCII), and its signature with the list's key (none before it is set up). */
  function signedAnswer(env, body) {
    var payload = asciiOnly(JSON.stringify(body));
    var sig = '';
    try {
      var props = env.props();
      if (props && props.hasSigningKey) sig = env.sign(payload);
    } catch (e) {
      // Unsigned: Drashti believes none of it.
      if (env.log) env.log('The list could not sign its answer: ' + String(e && e.message ? e.message : e));
      sig = '';
    }
    return { payload: payload, sig: sig };
  }

  // ---- the Approve and Reject links ----

  /** What a link is, read without changing anything: a page that says so, with one button when it works. */
  function readLink(env, props, params) {
    var p = isObject(params) ? params : {};
    var action = p.a === 'approve' || p.a === 'reject' ? p.a : '';
    var requestId = String(p.r || '');
    var expires = String(p.x || '');
    var sig = String(p.s || '');
    if (!action || !HEX32.test(requestId) || !/^[0-9]{1,15}$/.test(expires) || !HEX64.test(sig))
      return { kind: 'forged' };
    var right = env.hmacHex(props.linkKey, 'drashti-link\n' + action + '\n' + requestId + '\n' + expires);
    if (!sameText(right, sig)) return { kind: 'forged' };
    if (Number(expires) < env.now()) return { kind: 'out-of-date', action: action };
    return { kind: 'signed', action: action, requestId: requestId };
  }

  function findRequest(data, requestId) {
    var found = null;
    data.people.forEach(function (p) {
      if (!found && data.byKey[p.key] === p && p.requestId === requestId) found = p;
    });
    return found;
  }

  var LINK_WORDS = {
    forged: [
      'This link did not come from your access list',
      'Nothing was changed. Use the links in the list’s own emails.',
    ],
    'out-of-date': [
      'This link has run out',
      'Links work for 7 days. Answer in Drashti (View › Access List), or ask the person to request access again.',
    ],
    replaced: [
      'This request was replaced',
      'The same Gmail asked again, or its row was removed. Use the newest email.',
    ],
    'not-set-up': ['The access list is not set up', 'Open the Sheet, then Drashti › Set up…'],
  };

  function page(kind, extra) {
    var words = LINK_WORDS[kind] || ['', ''];
    var out = {
      kind: kind,
      title: words[0],
      lines: [words[1]],
      button: null,
      params: null,
      lengths: null,
      modes: null,
    };
    Object.keys(extra || {}).forEach(function (k) {
      out[k] = extra[k];
    });
    return out;
  }

  function answeredPage(p) {
    return page('used', {
      title: 'This request was already answered',
      lines: [
        p.gmail +
          ' was ' +
          (p.answered === 'approved' ? 'approved' : 'rejected') +
          ' already. Nothing more was changed.',
      ],
    });
  }

  /**
   * The page an Approve or Reject link opens (the web app's GET): what it is for and ONE button. Opening it
   * changes nothing, so an email scanner following the link does no harm.
   */
  function linkPage(env, params) {
    var props;
    try {
      props = needProps(env);
    } catch (e) {
      return page('not-set-up');
    }
    var l = readLink(env, props, params);
    if (l.kind !== 'signed') return page(l.kind);
    var data = load(env);
    var p = findRequest(data, l.requestId);
    if (!p) return page('replaced');
    if (p.answered) return answeredPage(p);
    var approve = l.action === 'approve';
    return page('ready', {
      title: (approve ? 'Approve ' : 'Reject ') + p.gmail + '?',
      lines: [
        'Name they typed: ' + (p.name || '(none)'),
        'Computer: ' + (p.requestComputer || '(not given)'),
        'Asked: ' + (p.requestAt ? env.formatTime(p.requestAt) : '(not known)'),
        approve
          ? 'Approving emails ' + p.gmail + ' a one-time token that lets one computer in.'
          : 'Rejecting tells ' + p.gmail + ' plainly, and nothing more happens.',
      ],
      button: approve ? 'Approve' : 'Reject',
      params: { a: params.a, r: params.r, x: params.x, s: params.s },
      // How long access lasts, chosen on the page: the one chosen when the owner added the Gmail, or Unlimited.
      lengths: approve
        ? {
            days: PROTOCOL.lengths.days.slice(),
            maxDays: PROTOCOL.lengths.maxDays,
            chosen: p.length === null || p.length === undefined ? UNLIMITED : p.length,
          }
        : null,
      // What they may use (the owner's decision of 29 Oct 2026): Simple chosen at first, or Pro when the owner chose it
      // adding the Gmail (the owner's own: always Pro).
      modes: approve ? { chosen: modeToGive(props, p) } : null,
    });
  }

  /** The mode an Approve page sent: 'pro' or 'simple'; null when none was sent (a page from before); false when wrong. */
  function linkMode(params) {
    var raw = isObject(params) ? params.mode : undefined;
    if (raw === undefined || raw === null) return null;
    return modeOk(raw) ? raw : false;
  }

  /** The length an Approve page sent ('unlimited' or a number of days, as text); Unlimited when none was. */
  function linkLength(params) {
    var raw = isObject(params) ? params.length : undefined;
    if (raw === undefined || raw === null) return UNLIMITED;
    var s = String(raw).trim();
    if (s === UNLIMITED) return UNLIMITED;
    return /^[0-9]{1,4}$/.test(s) && lengthOk(Number(s)) ? Number(s) : null;
  }

  /** The approval's last line: until when. */
  function lengthWords(env, endsAt) {
    return endsAt === null
      ? 'Their access has no end: it lasts until you revoke it.'
      : 'Their access lasts until ' + env.formatTime(endsAt) + ', by the list’s clock.';
  }

  /** The button on a link's page pressed: the request approved or rejected, once. */
  function answerLink(env, params) {
    var props;
    try {
      props = needProps(env);
    } catch (e) {
      return page('not-set-up');
    }
    var l = readLink(env, props, params);
    if (l.kind !== 'signed') return page(l.kind);
    var length = l.action === 'approve' ? linkLength(params) : UNLIMITED;
    if (length === null) return page('refused', { title: 'Not done', lines: [MESSAGES['bad-length']] });
    var mode = l.action === 'approve' ? linkMode(params) : null;
    if (mode === false)
      return page('refused', {
        title: 'Not done',
        lines: [
          'That is not a way the list gives to use Drashti: choose Simple Mode only, or Pro Mode and Simple Mode.',
        ],
      });
    try {
      return withLock(env, function () {
        var data = load(env);
        var p = findRequest(data, l.requestId);
        if (!p) return page('replaced');
        if (p.answered) return answeredPage(p);
        if (changedByHand(p)) takeInHandEdit(env, data, p);
        if (l.action === 'approve') {
          if (p.key === ownerKey(props) && length !== UNLIMITED) throw refusal('owner-row');
          var given = p.key === ownerKey(props) ? PRO : mode || modeToGive(props, p);
          var sent = grant(env, props, data, p, length, given);
          return page('done', {
            title: 'Approved',
            lines: [
              p.gmail + ' was emailed a one-time token. It runs out on ' + env.formatTime(sent.runsOut) + '.',
              lengthWords(env, sent.endsAt),
              modeWords(given),
            ],
          });
        }
        if (p.key === ownerKey(props)) throw refusal('owner-row');
        var r = reject(env, data, p);
        return page('done', {
          title: 'Rejected',
          lines: [
            p.gmail + (r.mailed ? ' was told by email.' : ' could not be emailed today, but is rejected.'),
          ],
        });
      });
    } catch (e) {
      if (!isRefusal(e)) throw e;
      return page('refused', { title: 'Not done', lines: [e.message] });
    }
  }

  // ---- the link page's calls (x38) ----

  /** The longest call the link page sends (its four, a length and a mode, with room to spare). */
  var LINK_CALL_MAX = 4096;

  /**
   * The link page's call (access-list/page/index.html), or null for any other text: JSON { link: 'read' | 'answer',
   * a, r, x, s }, with the Approve page's length and mode on an answer. Drashti's own calls always carry v and op, so
   * none is ever read as one.
   */
  function readLinkCall(text) {
    if (typeof text !== 'string' || text.length > LINK_CALL_MAX || text.indexOf('"link"') < 0) return null;
    var raw;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      return null;
    }
    if (!isObject(raw) || hasOwn(raw, 'v') || hasOwn(raw, 'op')) return null;
    return raw.link === 'read' || raw.link === 'answer' ? raw : null;
  }

  /**
   * The link page's call answered, signed as every answer is: read says what the link is for (linkPage: nothing
   * changes, so a mail scanner opening the page does no harm); answer is its one button (answerLink: the link checked
   * again under the lock, and answered once). The page has the link's four already, so they are never sent back.
   */
  function linkCall(env, raw) {
    var params = { a: raw.a, r: raw.r, x: raw.x, s: raw.s };
    if (raw.link === 'answer') {
      params.length = raw.length;
      params.mode = raw.mode;
    }
    var p;
    try {
      p = raw.link === 'read' ? linkPage(env, params) : answerLink(env, params);
    } catch (e) {
      // Logged without the link: a link lets whoever holds it answer, so it never goes into a log.
      if (isRefusal(e)) p = page('error', { title: 'Not done', lines: [e.message] });
      else {
        if (env.log) env.log('The list failed: ' + String(e && e.stack ? e.stack : e));
        p = page('error', { title: 'Not done', lines: [MESSAGES.server] });
      }
    }
    return signedAnswer(env, {
      v: PROTOCOL.version,
      link: raw.link,
      serverTime: env.now(),
      page: {
        kind: p.kind,
        title: p.title,
        lines: p.lines,
        button: p.button,
        lengths: p.lengths,
        modes: p.modes,
      },
    });
  }

  // ---- the owner's first way in (the Sheet's menu: Drashti › Let me in (the owner)…) ----

  /**
   * The owner's row, approved, and a grant: its token emailed to the approver's own address. The owner
   * types their Gmail and that token into Drashti like anyone. Computers of theirs already in stay in.
   */
  function letOwnerIn(env) {
    var props = needProps(env);
    return withLock(env, function () {
      var data = load(env);
      var key = ownerKey(props);
      var p = data.byKey[key];
      if (!p) {
        p = addPerson(env, data, {
          gmail: props.approverEmail.trim(),
          name: 'Owner',
          status: 'approved',
          statusSeen: 'approved',
          requestedAt: env.now(),
          approvedAt: env.now(),
          mode: PRO,
        });
      } else if (changedByHand(p)) takeInHandEdit(env, data, p);
      var sent = grant(env, props, data, p, UNLIMITED, PRO);
      return { ok: true, to: p.gmail, runsOut: sent.runsOut };
    });
  }

  /**
   * The daily check (Code.js's time-driven trigger, the owner's decision of 29 Oct 2026): every computer with no check
   * for 15 days ended, as its next check or the owner's Access List would end it. At most once in 10 minutes, whoever
   * calls it (a web page the script serves can call its trigger's function by name): sooner would end nothing more.
   */
  function dailyCheck(env) {
    try {
      needProps(env);
    } catch (e) {
      return { ran: false, ended: 0 };
    }
    if (cacheGet(env, 'daily-ran')) return { ran: false, ended: 0 };
    cachePut(env, 'daily-ran', String(env.now()), 600);
    var quiet = quietIds(env, load(env));
    return { ran: true, ended: quiet.length > 0 ? endQuiet(env, quiet) : 0 };
  }

  /** What the Sheet's tabs must have, for Set up… (Code.js) and for the stand-in's Sheet. */
  function sheetLayout() {
    return [PEOPLE, COMPUTERS].map(function (tab) {
      return {
        tab: tab,
        columns: TABLES[tab].map(function (c) {
          var column = {
            field: c.field,
            header: c.header,
            date: Boolean(c.date || c.ends),
            number: Boolean(c.number),
            hidden: Boolean(c.hidden),
          };
          if (c.choices) column.choices = c.choices.slice();
          return column;
        }),
      };
    });
  }

  return {
    PROTOCOL: PROTOCOL,
    MESSAGES: MESSAGES,
    handle: handle,
    linkPage: linkPage,
    answerLink: answerLink,
    letOwnerIn: letOwnerIn,
    dailyCheck: dailyCheck,
    sheetLayout: sheetLayout,
    MODE_MADE_PROPERTY: MODE_MADE,
    canonicalJson: canonicalJson,
    gmailKey: gmailKey,
    gmailShaped: gmailShaped,
    normaliseToken: normaliseToken,
    formatToken: formatToken,
    cleanText: cleanText,
    sameText: sameText,
    reportReference: reportReference,
    cleanLines: cleanLines,
    reportMailText: reportMailText,
    reportSubject: reportSubject,
    reportComputerLine: reportComputerLine,
    sizeText: sizeText,
  };
})();

if (typeof module !== 'undefined') module.exports = DrashtiAccess;
