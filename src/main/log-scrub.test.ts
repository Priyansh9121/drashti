import { createHash } from 'node:crypto';
import type * as Os from 'node:os';
import { describe, expect, it, vi } from 'vitest';

/*
 * The log's scrub() (./log.ts; the security audit's SEC-4, X09) over every shape a line can carry a home folder, a
 * user's name, a credential or an address in, on a Mac and on Windows: a table of what must go, each row as it must be
 * said, and a table of what must stay as it is (ordinary words, numbers, slide text, the log's own fields). Every
 * scrubbed line is scrubbed again unchanged, as a log line is again in diagnostics. Every made-up value is put
 * together from words when the test runs, so nothing here looks like a key, a token, a real person's folder or an
 * address.
 */

/** This computer's home folder as Node gives it: log.ts reads it once, as it is loaded. */
const os = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof Os>()),
  homedir: () => os.home,
}));

/** scrub() as it is on a computer whose home folder is `home`. */
async function scrubOn(home: string): Promise<(text: string) => string> {
  os.home = home;
  vi.resetModules();
  return (await import('./log')).scrub;
}

type Rows = readonly (readonly [line: string, said: string])[];

/** Each line as scrub() must say it; and what it says, said again unchanged. */
function check(scrub: (text: string) => string, rows: Rows): void {
  for (const [line, said] of rows) {
    expect.soft(scrub(line), line).toBe(said);
    expect.soft(scrub(said), `${said} (again)`).toBe(said);
  }
}

const words = (...w: string[]) => w.join('-');
const win = (...parts: string[]) => parts.join('\\');
const mac = (...parts: string[]) => parts.join('/');
const enc = encodeURIComponent;

const MAC_USER = words('made', 'up', 'owner');
const MAC_HOME = mac('', 'Users', MAC_USER);
const WIN_USER = ['Made', 'Up', 'Owner'].join(' ');
const WIN_HOME = win('C:', 'Users', WIN_USER);
/** Someone else: another computer's user, a node's. */
const OTHER = words('placeholder', 'person');
const OTHER_SPACED = ['Placeholder', 'Person'].join(' ');
const HOST = ['ingest', 'example', 'test'].join('.');
const KEY = [words('made', 'up', 'stream'), words('key', 'placeholder')].join('+');
const TOKEN = words('made', 'up', 'placeholder', 'token', '0042');
const PASSWORD = words('placeholder', 'password');
const CODE = words('made', 'up', 'code', 'placeholder');
const HOOK = ['whsec', words('made', 'up', 'placeholder')].join('_');
const PERSON = ['placeholder', 'person'].join('.');
const DOMAIN = ['example', 'org'].join('.');
/** A media file's name: its picture's sha256, 64 hex digits, and never a secret. */
const SHA = createHash('sha256')
  .update(words('made', 'up', 'picture'))
  .digest('hex');
/** A report's or an error's id: 32 hex digits. */
const ID = SHA.slice(0, 32);

/** Anyone's own folder, this computer's or another's (a node's): /Users, /home or C:\Users, then the name. */
const FOLDERS: Rows = [
  [
    `copied from ${mac('', 'Users', OTHER, 'Movies', 'a.mov')}`,
    `copied from ${mac('', 'Users', '[user]', 'Movies', 'a.mov')}`,
  ],
  [
    `node said ${mac('', 'home', OTHER, 'drashti', 'x.log')}`,
    `node said ${mac('', 'home', '[user]', 'drashti', 'x.log')}`,
  ],
  [`in ${mac('', 'Users', OTHER)}`, `in ${mac('', 'Users', '[user]')}`],
  [
    `(${win('C:', 'Users', OTHER_SPACED, 'Videos', 'a.mp4')})`,
    `(${win('C:', 'Users', '[user]', 'Videos', 'a.mp4')})`,
  ],
  [
    JSON.stringify({ path: win('D:', 'Users', OTHER, 'x') }),
    JSON.stringify({ path: win('D:', 'Users', '[user]', 'x') }),
  ],
  [`next=${enc(mac('', 'Users', OTHER, 'x'))}`, `next=${enc(mac('', 'Users', ''))}[user]${enc('/x')}`],
];

/** Credential-shaped values: key=, token=, an address's credentials, JSON fields, Authorization, Bearer, a hook's. */
const CREDENTIALS: Rows = [
  [`push failed key=${KEY}`, 'push failed key=[hidden]'],
  [`token=${TOKEN} and more`, 'token=[hidden] and more'],
  [`stream_key=${KEY} access_token=${TOKEN}`, 'stream_key=[hidden] access_token=[hidden]'],
  [`secret=${SHA}`, 'secret=[hidden]'],
  [`https://${HOST}/back?code=${CODE}&state=ok`, `https://${HOST}/back?code=[hidden]&state=ok`],
  [`https://${HOST}/v?k=${CODE}#access_token=${TOKEN}`, `https://${HOST}/v?k=[hidden]#access_token=[hidden]`],
  [`next=${enc(`/back?code=${CODE}&state=ok`)}`, `next=${enc('/back?code=')}[hidden]${enc('&state=ok')}`],
  [JSON.stringify({ token: TOKEN, count: 3 }), '{"token":"[hidden]","count":3}'],
  [
    JSON.stringify({ streamKey: KEY, accessToken: TOKEN, password: 1234 }),
    '{"streamKey":"[hidden]","accessToken":"[hidden]","password":[hidden]}',
  ],
  [
    JSON.stringify(JSON.stringify({ password: PASSWORD })),
    JSON.stringify(JSON.stringify({ password: '[hidden]' })),
  ],
  [
    `headers ${JSON.stringify({ Authorization: `Bearer ${TOKEN}` })}`,
    'headers {"Authorization":"Bearer [hidden]"}',
  ],
  [`Authorization: Basic ${PASSWORD}`, 'Authorization: Basic [hidden]'],
  [`proxy-authorization=${TOKEN}`, 'proxy-authorization=[hidden]'],
  [`the node sent Bearer ${TOKEN} again`, 'the node sent Bearer [hidden] again'],
  [`the hook's secret ${HOOK} was refused`, "the hook's secret [hidden] was refused"],
];

/** A stream key in any rtmp(s) or srt address, and the address's user and password. */
const STREAM_KEYS: Rows = [
  [`push to rtmps://${HOST}/live2/${KEY} failed`, `push to rtmps://${HOST}/live2/[stream key] failed`],
  [`rtmps://${OTHER}:${PASSWORD}@${HOST}/live2/${KEY}`, `rtmps://[hidden]@${HOST}/live2/[stream key]`],
  [`rtmp://${HOST}/live?key=${KEY}`, `rtmp://${HOST}/live?key=[hidden]`],
  [`srt://${HOST}:9000?streamid=${KEY}`, `srt://${HOST}:9000?streamid=[hidden]`],
  [`url=${enc(`rtmps://${HOST}/live2/${KEY}`)}`, `url=${enc(`rtmps://${HOST}/live2/`)}[stream key]`],
];

/** @-addresses: the user:password@ of any address, plain or URL-encoded; an e-mail with a full-width or encoded @. */
const AT_ADDRESSES: Rows = [
  [`https://${OTHER}:${PASSWORD}@${HOST}/x`, `https://[hidden]@${HOST}/x`],
  [`ftp://${OTHER}@${HOST}/x`, `ftp://[hidden]@${HOST}/x`],
  [
    `next=${enc(`https://${OTHER}:${PASSWORD}@${HOST}/x`)}`,
    `next=${enc('https://')}[hidden]${enc(`@${HOST}/x`)}`,
  ],
  [`let in ${PERSON}@${DOMAIN}`, 'let in [email]'],
  [`let in ${PERSON}\uFF20${DOMAIN}`, 'let in [email]'],
  [`?email=${enc(`${PERSON}@${DOMAIN}`)}`, '?email=[email]'],
];

/** A name with no dot, so a glue that a domain may hold (- or a digit) cannot carry the domain on past it. */
const NAME = ['placeholder', 'name'].join('');

/**
 * E-mail addresses glued one to the next, by an encoded comma or by a character an address's first part may hold
 * (review3's M1 on the X09 fix): each is hidden, as alpha.26 and 65d6d82ea hide them.
 */
const GLUED: Rows = [
  [`to=${PERSON}@${DOMAIN}${enc(',')}${PERSON}@${DOMAIN}`, 'to=[email][email]'],
  [`${PERSON}@${DOMAIN}_${PERSON}@${DOMAIN}`, '[email][email]'],
  [`${PERSON}@${DOMAIN}+${PERSON}@${DOMAIN}`, '[email][email]'],
  [`${PERSON}@${DOMAIN}-${NAME}@${DOMAIN}`, '[email][email]'],
  [`${PERSON}@${DOMAIN}1${NAME}@${DOMAIN}`, '[email][email]'],
  [
    `cc=${NAME}@${DOMAIN}${enc(',')}${NAME}${enc('@')}${DOMAIN}${enc(',')}${NAME}\uFF20${DOMAIN} done`,
    'cc=[email][email] done',
  ],
];

/** What must stay as it is: ordinary words, numbers, slide text, the log's own fields, hashes and ids. */
const STAYS: Rows = [
  'Show: goLive slideId=s-12 layer=front: done (revision 42)',
  'Stall watch: place 1 stage=dial looks=net fps=30 speed=1.02x keyframe=1200ms',
  'FFmpeg ended code=1 after 3.5 s; restore not done (code=ENOENT)',
  'keyframes=4 hotkey=F5 monkey=3',
  'Slide 3: Key of G, a token of thanks, the bearer of good news, Basic chords, Password: grace',
  'took 1234 ms, 64 items, 3.14, -7, 0x1F at 2026-12-02T12:44:50Z',
  `report ${ID} saved; media ~/media/${SHA}.mp4 ready`,
  `Users/Admins can sign in; ${mac('', 'Users', 'Shared', 'Drashti', 'x')}; ${win('C:', 'Users', 'Public', 'Videos')}`,
  `https://${HOST}/home/start and https://${HOST}/v?state=ok&page=2`,
  'rtmp://127.0.0.1:1935/live and user@host',
  'the authorization failed; WWW-Authenticate: Bearer realm="drashti"',
  `${MAC_USER} and ${WIN_USER} as words, not folders; ${mac('', 'Volumes', `${MAC_USER}-old`, 'x')}`,
  `${mac('~', 'Library', 'x')} and ${win('~', 'AppData')}`,
  'meet @ 5, @drashti, a@b',
  'keyint=250 key_frame=1 frameCount=3 slideIndex=2 sortKeyName=x',
].map((line) => [line, line] as const);

/** A name put together from its humps: myStreamKey. */
const camel = (...humps: string[]) => humps.join('');

/**
 * A credential named in camelCase of two humps or more before its name (X09 N1): myStreamKey=, youtubeStreamKey=,
 * "googleAccessToken":. Before, only one hump was taken (streamKey=, apiKey=), so these went out as they were.
 */
const MANY_HUMPS: Rows = [
  [`${camel('my', 'Stream', 'Key')}=${KEY}`, `${camel('my', 'Stream', 'Key')}=[hidden]`],
  [
    `${camel('youtube', 'Stream', 'Key')}=${KEY} and more`,
    `${camel('youtube', 'Stream', 'Key')}=[hidden] and more`,
  ],
  [
    JSON.stringify({ [camel('google', 'Access', 'Token')]: TOKEN }),
    JSON.stringify({ [camel('google', 'Access', 'Token')]: '[hidden]' }),
  ],
  [
    JSON.stringify(JSON.stringify({ [camel('my', 'Client', 'Secret')]: PASSWORD })),
    JSON.stringify(JSON.stringify({ [camel('my', 'Client', 'Secret')]: '[hidden]' })),
  ],
  [
    `https://${HOST}/v?${camel('my', 'Stream', 'Key')}=${KEY}&state=ok`,
    `https://${HOST}/v?${camel('my', 'Stream', 'Key')}=[hidden]&state=ok`,
  ],
];

/**
 * Lines scrub() says the same before and after its patterns were made quick (X09 S1: an address, a JSON field and an
 * address's user start only where their run starts; a scheme is 32 characters at most): the 26 the change was proven
 * on, on a Mac. Row 14 is how scrub() says an address glued to a word today (its user is not taken there); it is kept
 * here only to show the change leaves it as it was.
 */
const UNCHANGED: Rows = [
  [`a ${mac(MAC_HOME, 'x')} y`, 'a ~/x y'],
  [win('C:', '', 'Users', '', OTHER, '', 'x'), win('C:', '', 'Users', '', '[user]', '', 'x')],
  [`${enc('/')}Users${enc('/')}${OTHER}${enc('/')}x`, `${enc('/')}Users${enc('/')}[user]${enc('/')}x`],
  [`${PERSON}@${DOMAIN} ${PERSON}\uFF20${DOMAIN} ${PERSON}${enc('@')}${DOMAIN}`, '[email] [email] [email]'],
  [`token=${TOKEN} code=1 fps=30`, 'token=[hidden] code=1 fps=30'],
  [
    `streamKey=${KEY} access_token=${TOKEN} client_secret=${PASSWORD}`,
    'streamKey=[hidden] access_token=[hidden] client_secret=[hidden]',
  ],
  [JSON.stringify({ password: PASSWORD, n: 1 }), '{"password":"[hidden]","n":1}'],
  [
    JSON.stringify(JSON.stringify({ password: PASSWORD })).slice(1, -1),
    JSON.stringify(JSON.stringify({ password: '[hidden]' })).slice(1, -1),
  ],
  [
    JSON.stringify(JSON.stringify(JSON.stringify({ token: TOKEN }))).slice(1, -1),
    JSON.stringify(JSON.stringify(JSON.stringify({ token: '[hidden]' }))).slice(1, -1),
  ],
  [`Authorization: Bearer ${TOKEN}`, 'Authorization: Bearer [hidden]'],
  [`rtmps://${HOST}/live2/${KEY}`, `rtmps://${HOST}/live2/[stream key]`],
  [`https://${OTHER}:${PASSWORD}@${HOST}/x`, `https://[hidden]@${HOST}/x`],
  [`1.https://${OTHER}:${PASSWORD}@${HOST}/x`, `1.https://[hidden]@${HOST}/x`],
  [`x_https://${OTHER}:${PASSWORD}@${HOST}/x`, `x_https://${OTHER}:[email]/x`],
  [`git+ssh://${OTHER}@${HOST}/r`, `git+ssh://[hidden]@${HOST}/r`],
  [
    `see https://${HOST}/a?code=${CODE}&k=1#access_token=${TOKEN}`,
    `see https://${HOST}/a?code=[hidden]&k=[hidden]#access_token=[hidden]`,
  ],
  [enc(`rtmps://${HOST}/live2/${KEY}`), `${enc(`rtmps://${HOST}/live2/`)}[stream key]`],
  [
    `file://${mac('', 'Users', OTHER, 'x.mp4')} and ${enc(`file://${mac('', 'Users', OTHER)}`)}`,
    'file://… and file://…',
  ],
  [`${words('made', 'up')}${enc('@')}${DOMAIN}`, '[email]'],
  [`${PERSON}.x@mail.${DOMAIN}.uk`, '[email]'],
  [`the hook said ${HOOK}`, 'the hook said [hidden]'],
  [`GET ${mac('', 'home', OTHER, 'notes')}`, `GET ${mac('', 'home', '[user]', 'notes')}`],
  [`GET ${mac('', 'Users', 'Shared', 'x')}`, `GET ${mac('', 'Users', 'Shared', 'x')}`],
  [
    `"${mac('', 'Users', OTHER_SPACED, 'Documents', 'a.mp4')}"`,
    `"${mac('', 'Users', '[user]', 'Documents', 'a.mp4')}"`,
  ],
  ['id=42 sha=ab12 code=1 exit code 1', 'id=42 sha=ab12 code=1 exit code 1'],
  [`proxy-authorization=Basic ${PASSWORD}`, 'proxy-authorization=Basic [hidden]'],
];

/**
 * D19 (a pin): a credential's name may have at most 8 words before it, each at most 32 characters, as words joined by
 * _ or - or as camelCase humps (log.ts SECRET_NAME; the bound keeps a long name from being tried every way it
 * splits). One word more, or one character more in a word, and it is not read as a credential's name.
 */
const VALUE = words('placeholder', 'value');
/** `count` words of `length` letters, joined by _: aaa…_bbb…_… */
const joined = (count: number, length: number) =>
  Array.from({ length: count }, (_, i) => String.fromCharCode(97 + i).repeat(length)).join('_');
/** `count` camelCase humps of `length` characters: aaa…Bbb…Bbb… */
const humps = (count: number, length: number) =>
  Array.from({ length: count }, (_, i) => `${i === 0 ? 'a' : 'B'}${'b'.repeat(length - 1)}`).join('');
const BOUND: Rows = [
  [`${joined(8, 32)}_key=${VALUE}`, `${joined(8, 32)}_key=[hidden]`],
  [`${joined(9, 32)}_key=${VALUE}`, `${joined(9, 32)}_key=${VALUE}`],
  [`${joined(1, 33)}_key=${VALUE}`, `${joined(1, 33)}_key=${VALUE}`],
  [`${humps(8, 32)}Key=${VALUE}`, `${humps(8, 32)}Key=[hidden]`],
  [`${humps(9, 32)}Key=${VALUE}`, `${humps(9, 32)}Key=${VALUE}`],
  [`${humps(1, 33)}Key=${VALUE}`, `${humps(1, 33)}Key=${VALUE}`],
];

/**
 * D20: an account named with an everyday word a folder is often called (the lead's list, accepted 3 Dec) would hide
 * that word in every path it logs (/Volumes/Show/Media/a.mp4). Such a name is not looked for elsewhere; the home
 * folder itself is still ~, and anyone's own folder still [user].
 */
const EVERYDAY = ['media', 'stream', 'church', 'user', 'admin', 'administrator', 'owner', 'guest', 'drashti'];
const casesOf = (w: string) => [w, `${w.charAt(0).toUpperCase()}${w.slice(1)}`, w.toUpperCase()];

/**
 * D21 (Part L A): a picture's scale suffix (logo@2x.png) is a file's name, not an e-mail address; an address whose
 * first part has letters outside A–Z (accented, or with a combining mark) is hidden whole; a bare key= stays hidden.
 */
const accented = ['jos\u00E9', 'p\u00E9rez'].join('.');
const combining = ['jose\u0301', 'perez'].join('.');
const ADDRESSES_D21: Rows = [
  ['loaded logo@2x.png and icon@3x.webp', 'loaded logo@2x.png and icon@3x.webp'],
  ['loaded LOGO@2x.PNG.', 'loaded LOGO@2x.PNG.'],
  [`loaded ${enc('logo@2x.png')} and logo\uFF202x.png`, `loaded ${enc('logo@2x.png')} and logo\uFF202x.png`],
  [`let in ${PERSON}@2x.${DOMAIN}`, 'let in [email]'],
  // Only a picture's own kinds of file follow a scale: a real address at 3x.test is still hidden.
  [`let in ${PERSON}@3x.test`, 'let in [email]'],
  [`let in ${PERSON}@2x.png.${DOMAIN}`, 'let in [email]'],
  [`let in ${accented}@${DOMAIN}`, 'let in [email]'],
  [`let in ${combining}@${DOMAIN}`, 'let in [email]'],
  [`let in ${['\u00FC', 'ber'].join('')}${enc('@')}${DOMAIN}`, 'let in [email]'],
  [`started key=${VALUE}`, 'started key=[hidden]'],
  ['caf\u00E9 at 9, slide 4', 'caf\u00E9 at 9, slide 4'],
];

/**
 * logidn (reviewer27's INFO on log): an address's domain may have letters outside A–Z too (an
 * internationalised name), in any of its parts and in its last, and is hidden whole; one written as punycode
 * (xn--…) is still hidden, and a picture's scale is still a file's name.
 */
const IDN_FIRST = ['ex\u00E1mple', 'org'].join('.');
const IDN_LATER = ['mail', 'ex\u00E1mple', 'org'].join('.');
const IDN_MARK = ['exa\u0301mple', 'org'].join('.');
const IDN_LAST = ['\u4F8B\u3048', '\u30C6\u30B9\u30C8'].join('.');
const PUNYCODE = ['xn--exmple-cua', 'org'].join('.');
const ADDRESSES_IDN: Rows = [
  [`let in ${PERSON}@${IDN_FIRST}`, 'let in [email]'],
  [`let in ${PERSON}@${IDN_LATER}`, 'let in [email]'],
  [`let in ${PERSON}@${IDN_MARK}`, 'let in [email]'],
  [`let in ${PERSON}@${IDN_LAST}`, 'let in [email]'],
  [`let in ${accented}\uFF20${IDN_FIRST} and ${PERSON}${enc('@')}${IDN_LATER}`, 'let in [email] and [email]'],
  [`let in ${PERSON}@${PUNYCODE}`, 'let in [email]'],
  ['loaded logo@2x.png and icon@3x.webp', 'loaded logo@2x.png and icon@3x.webp'],
  ['caf\u00E9 \u00E0 9 h, diapo 4', 'caf\u00E9 \u00E0 9 h, diapo 4'],
];

/**
 * logdots (reviewer27's INFO-1 on logidn): a domain's parts may be parted by an ideographic or full-width dot
 * (U+3002, U+FF0E or U+FF61), as such a name is often typed; the address is hidden whole.
 */
const DOTTED = (dot: string, ...parts: string[]) => parts.join(dot);
const ADDRESSES_DOTS: Rows = [
  [`let in ${PERSON}@${DOTTED('\u3002', 'example', 'org')}`, 'let in [email]'],
  [`let in ${PERSON}@${DOTTED('\uFF0E', 'example', 'org')}`, 'let in [email]'],
  [`let in ${PERSON}@${DOTTED('\uFF61', 'example', 'org')}`, 'let in [email]'],
  [`let in ${PERSON}@${DOTTED('\u3002', 'mail', 'example')}.org`, 'let in [email]'],
  [`let in ${PERSON}\uFF20${DOTTED('\u3002', '\u4F8B\u3048', '\u30C6\u30B9\u30C8')}`, 'let in [email]'],
  ['said \u3002 at 9\uFF0E slide 4\uFF61', 'said \u3002 at 9\uFF0E slide 4\uFF61'],
];

describe('scrub() takes out what must go, and leaves what must stay (SEC-4, X09)', () => {
  it('on a Mac: this computer’s home folder in every form a line can carry it, and its user’s name as a folder elsewhere', async () => {
    const scrub = await scrubOn(MAC_HOME);
    check(scrub, [
      [`opened ${mac(MAC_HOME, 'Library', 'x.sqlite')}`, `opened ${mac('~', 'Library', 'x.sqlite')}`],
      [
        JSON.stringify({ path: mac(MAC_HOME, 'Movies', 'a.mov') }),
        JSON.stringify({ path: mac('~', 'Movies', 'a.mov') }),
      ],
      [`path=${enc(mac(MAC_HOME, 'Movies'))}`, `path=~${enc('/Movies')}`],
      [`src=${enc(`file://${mac(MAC_HOME, 'Movies', 'a.mov')}`)}`, 'src=file://…'],
      [`at ${mac(MAC_HOME, 'Library').toUpperCase()}`, `at ${mac('~', 'LIBRARY')}`],
      [mac('', 'Volumes', 'Backup', MAC_USER, 'Songs'), mac('', 'Volumes', 'Backup', '[user]', 'Songs')],
    ]);
  });

  it('on Windows: this computer’s home folder backslash-doubled, JSON in JSON, with forward slashes, URL-encoded, in a file address and in any case, and its user’s name as a folder elsewhere', async () => {
    const scrub = await scrubOn(WIN_HOME);
    const slashed = WIN_HOME.replaceAll('\\', '/');
    check(scrub, [
      [`opened ${win(WIN_HOME, 'AppData', 'x.db')}`, `opened ${win('~', 'AppData', 'x.db')}`],
      [JSON.stringify({ path: win(WIN_HOME, 'AppData') }), JSON.stringify({ path: win('~', 'AppData') })],
      [
        JSON.stringify(JSON.stringify({ path: win(WIN_HOME, 'AppData') })),
        JSON.stringify(JSON.stringify({ path: win('~', 'AppData') })),
      ],
      [mac(slashed, 'Videos', 'a.mp4'), mac('~', 'Videos', 'a.mp4')],
      [`path=${enc(win(WIN_HOME, 'Videos'))}`, `path=~${enc('\\Videos')}`],
      [`file:///${mac(slashed, 'Videos', 'a.mp4')} failed`, 'file://… failed'],
      [`file:///${mac(slashed.replaceAll(' ', '%20'), 'Videos', 'a.mp4')} failed`, 'file://… failed'],
      [win(WIN_HOME, 'AppData').toLowerCase(), win('~', 'appdata')],
      [win('D:', WIN_USER, 'Songs'), win('D:', '[user]', 'Songs')],
    ]);
  });

  it('anyone’s own folder, on either computer: /Users, /home or C:\\Users, then the name, in any of those forms', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), FOLDERS);
  });

  it('credential-shaped values: key=, token=, an address’s ?code= or #access_token=, JSON fields, Authorization and Bearer values, a hook’s secret', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), CREDENTIALS);
  });

  it('a stream key in any rtmp(s) or srt address: in its path, in its query and URL-encoded, and the address’s user and password', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), STREAM_KEYS);
  });

  it('@-addresses: the user:password@ of any address, plain or URL-encoded, and an e-mail address with a full-width or encoded @', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), AT_ADDRESSES);
  });

  it('an e-mail address glued to the one before it: by an encoded comma, _, +, - or a digit (review3 M1)', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), GLUED);
  });

  it('leaves ordinary words, numbers, slide text, the log’s own fields, hashes and ids as they are', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), STAYS);
  });

  it('a credential named in camelCase of two humps or more: myStreamKey=, "googleAccessToken":, ?myStreamKey= (X09 N1)', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), MANY_HUMPS);
  });

  it('says the 26 lines its quicker patterns were proven on exactly as before (X09 S1)', async () => {
    expect(UNCHANGED).toHaveLength(26);
    check(await scrubOn(MAC_HOME), UNCHANGED);
  });

  it('a credential’s name: at most 8 words before it, each at most 32 characters, joined or in camelCase (D19)', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), BOUND);
  });

  it('an account named Media, Stream, Church, User, Admin, Administrator, Owner, Guest or Drashti, in any case, does not hide that word in other paths (D20)', async () => {
    for (const word of EVERYDAY)
      for (const name of casesOf(word)) {
        check(await scrubOn(mac('', 'Users', name)), [
          [
            `opened ${mac('', 'Volumes', 'Show', name, 'a.mp4')}`,
            `opened ${mac('', 'Volumes', 'Show', name, 'a.mp4')}`,
          ],
          [`opened ${mac('', 'Users', name, 'Movies', 'a.mp4')}`, `opened ${mac('~', 'Movies', 'a.mp4')}`],
        ]);
        check(await scrubOn(win('C:', 'Users', name)), [
          [`opened ${win('D:', 'Show', name, 'a.mp4')}`, `opened ${win('D:', 'Show', name, 'a.mp4')}`],
          [`opened ${win('C:', 'Users', name, 'Videos', 'a.mp4')}`, `opened ${win('~', 'Videos', 'a.mp4')}`],
        ]);
      }
  });

  it('e-mail addresses: a picture’s @2x or @3x is not one; one with letters outside A–Z is hidden whole; a bare key= stays hidden (D21)', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), ADDRESSES_D21);
  });

  it('e-mail addresses whose domain has letters outside A–Z, in any part, are hidden whole; punycode ones still are (logidn)', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), ADDRESSES_IDN);
  });

  it('e-mail addresses whose domain is parted by an ideographic or full-width dot are hidden whole (logdots)', async () => {
    for (const home of [MAC_HOME, WIN_HOME]) check(await scrubOn(home), ADDRESSES_DOTS);
  });
});
