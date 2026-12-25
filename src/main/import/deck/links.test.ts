import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type * as FsPromises from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { makeZip, type ZipWriterEntry } from '../testing/zip-writer';
import { iterateZipEntries, readZipEntries, ZipError } from '../files/zip';
import { deadLinks, isRemoteTarget, NO_FILE, withoutOutsideLinks, withoutRemoteLinks } from './links';

/** What a deck's reading holds all told, for the rows that set it lower (embedheld); 256 MB otherwise. */
const reading = vi.hoisted(() => ({ total: 0 }));
vi.mock('../files/zip', async (importOriginal) => {
  const real = await importOriginal<{ MAX_READ_TOTAL: number }>();
  return {
    ...real,
    get MAX_READ_TOTAL() {
      return reading.total > 0 ? reading.total : real.MAX_READ_TOTAL;
    },
  };
});

/** node:fs/promises as it is, but for the embedded documents' own files in the rows that ask (embedheld). */
const files = vi.hoisted(() => ({
  /** How many removals of an embedded document's own file (n.zip) to refuse, as Windows may: EPERM. */
  refuse: 0,
  /** At each read of a cleaned copy (n copy.zip), what its folder held. */
  held: [] as string[][],
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  const embedded = (path: string) => basename(dirname(path)).startsWith('embedded-');
  const rm: typeof real.rm = async (path, options) => {
    if (files.refuse > 0 && embedded(String(path)) && /^\d+\.zip$/u.test(basename(String(path)))) {
      files.refuse--;
      throw Object.assign(new Error('EPERM: operation not permitted, unlink'), { code: 'EPERM' });
    }
    return real.rm(path, options);
  };
  const readFile = (async (...args: Parameters<typeof real.readFile>) => {
    // links.ts reads a cleaned copy by its path, as text.
    const [file] = args;
    const path = typeof file === 'string' ? file : '';
    if (embedded(path) && path.endsWith(' copy.zip')) {
      files.held.push((await real.readdir(dirname(path))).sort());
    }
    return real.readFile(...args);
  }) as typeof real.readFile;
  return { ...real, rm, readFile };
});

/* A deck a phone sent (Session 54, C review): its links to files outside it made dead ends, its hyperlinks too. */

const dir = mkdtempSync(join(tmpdir(), 'drashti-links-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/video" Target="file:///Users/placeholder/Private%20clip.mp4" TargetMode="External"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" TargetMode="External" Target="/Users/placeholder/Private.png"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/placeholder" TargetMode="External"/></Relationships>`;

describe('a deck a phone sent', () => {
  it('has every link to a file outside it made a dead end, a hyperlink too, its parts as they were', () => {
    const { xml, count } = deadLinks(RELS);
    expect(count).toBe(3);
    expect(xml).not.toContain('Private');
    expect(xml.match(new RegExp(`Target="${NO_FILE}"`, 'gu'))).toHaveLength(3);
    expect(xml).toContain('Target="../slideLayouts/slideLayout1.xml"');
    expect(xml).not.toContain('example.com');
  });

  it('is copied with its dead links, every other part as it was', async () => {
    const deck = join(dir, 'Placeholder sent.pptx');
    writeFileSync(
      deck,
      makeZip([
        { name: 'ppt/slides/_rels/slide1.xml.rels', data: RELS, deflate: true },
        { name: 'ppt/slides/slide1.xml', data: '<p:sld/>', deflate: true },
      ]),
    );
    const copy = join(dir, 'Placeholder sent copy.pptx');
    expect(await withoutOutsideLinks(deck, copy)).toBe(3);
    const parts = await readZipEntries(copy, () => true);
    expect(parts.get('ppt/slides/_rels/slide1.xml.rels')?.toString('utf8')).toBe(deadLinks(RELS).xml);
    expect(parts.get('ppt/slides/slide1.xml')?.toString('utf8')).toBe('<p:sld/>');
  });
});

describe('a deck imported on this computer (security PATH-4)', () => {
  it('has only its links to another computer or the web made dead ends', () => {
    for (const remote of [
      '\\\\placeholder-host\\share\\Beacon.png',
      '//placeholder-host/share/Beacon.png',
      'file://placeholder-host/share/Beacon.png',
      'http://placeholder.invalid/beacon.png',
      'https://placeholder.invalid/beacon.png?a=1&amp;b=2',
      'smb://placeholder-host/share/Beacon.png',
    ])
      expect(isRemoteTarget(remote)).toBe(true);
    for (const local of [
      'file:///Users/placeholder/Private%20clip.mp4',
      '/Users/placeholder/Private.png',
      'C:\\Users\\placeholder\\Private.png',
      'Beside%20clip.mp4',
      '../media/clip.mp4',
      'file://localhost/Users/placeholder/Private.png',
      'file:///C:/Users/placeholder/Private.png',
      'file:///C:/Users/placeholder/My%23Pictures/Private.png',
      'C:/Users/placeholder/Private.png',
      '\\Users\\placeholder\\Private.png',
    ])
      expect(isRemoteTarget(local)).toBe(false);
    // Its hyperlink to the web is a dead end too; its links to this computer's files stay.
    const { xml, count } = deadLinks(RELS, isRemoteTarget);
    expect(count).toBe(1);
    expect(xml).toBe(RELS.replace('https://example.com/placeholder', NO_FILE));
  });

  it('is copied only when it has such a link', async () => {
    const deck = join(dir, 'Placeholder desktop.pptx');
    const local = RELS.replace('https://example.com/placeholder', 'file:///Users/placeholder/Notes.html');
    const remote = local.replace('/Users/placeholder/Private.png', 'http://placeholder.invalid/beacon.png');
    writeFileSync(deck, makeZip([{ name: 'ppt/slides/_rels/slide1.xml.rels', data: local, deflate: true }]));
    const copy = join(dir, 'Placeholder desktop copy.pptx');
    expect(await withoutRemoteLinks(deck, copy)).toBe(0);
    expect(existsSync(copy)).toBe(false);
    writeFileSync(deck, makeZip([{ name: 'ppt/slides/_rels/slide1.xml.rels', data: remote, deflate: true }]));
    expect(await withoutRemoteLinks(deck, copy)).toBe(1);
    const rels = (await readZipEntries(copy, () => true))
      .get('ppt/slides/_rels/slide1.xml.rels')
      ?.toString('utf8');
    expect(rels).not.toContain('placeholder.invalid');
    expect(rels).toContain('file:///Users/placeholder/Private%20clip.mp4');
  });
});

/*
 * Links written so that a plain look at the text misses what PowerPoint reads (security PATH-4, review): character
 * references, an apostrophe inside double quotes, a ">" inside a value, a prefixed element, a DTD, a links part
 * named .RELS, in UTF-16, too big to read, compressed another way, or stored twice. Each is a dead end, in a deck a
 * phone sent and in one imported on this computer. Hosts and addresses are made of words here.
 */

const HOST = ['placeholder', 'host'].join('-');
const SITE = ['placeholder', 'invalid'].join('.');
const WEB = ['http:', '', SITE, 'p.png'].join('/');
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const IMAGE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const LAYOUT =
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>';
const relsWith = (links: string, head = ''): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${head}<Relationships xmlns="${PACKAGE}">${LAYOUT}${links}</Relationships>`;
const picture = (attributes: string): string => `<Relationship Id="rId9" Type="${IMAGE}" ${attributes}/>`;
const share = (...path: string[]): string => ['', '', HOST, 'share', ...path].join('\\');
const LINK = picture(`TargetMode="External" Target="${WEB}"`);

const TRICKS: Record<string, string> = {
  'a share written in character references': picture(
    `TargetMode="External" Target="&#92;&#92;${HOST}&#92;share&#92;p.png"`,
  ),
  'an address written with a character reference': picture(
    `TargetMode="External" Target="&#104;${WEB.slice(1)}"`,
  ),
  'a share with an apostrophe in its name': picture(`TargetMode="External" Target="${share("it's.png")}"`),
  'External written with a character reference': picture(`TargetMode="&#69;xternal" Target="${WEB}"`),
  'a ">" inside a value': picture(`Target="${WEB}?a>b" TargetMode="External"`),
  'a prefixed element': `<r:Relationship xmlns:r="${PACKAGE}" Id="rId9" Type="${IMAGE}" TargetMode="External" Target="${WEB}"/>`,
  'a share by the system’s own name for it': picture(
    `TargetMode="External" Target="${['', '??', 'UNC', HOST, 'share', 'p.png'].join('\\')}"`,
  ),
  'an address with a tab in it': picture(`TargetMode="External" Target="h&#9;${WEB.slice(1)}"`),
  // A file URL whose host is cut short at "?" or "#" (review H1b): Windows reads file:\\?\UNC\… as \\?\UNC\….
  'a file URL to a share by its long name': picture(
    `TargetMode="External" Target="file:${['', '', '?', 'UNC', HOST, 'share', 'p.png'].join('\\')}"`,
  ),
  'a file URL to a share by its long name, with slashes': picture(
    `TargetMode="External" Target="file:${['', '', '?', 'UNC', HOST, 'share', 'p.png'].join('/')}"`,
  ),
  'a file URL to a share by its long name, escaped': picture(
    `TargetMode="External" Target="file:${['', '', '?', 'UNC', HOST, 'share', 'p.png'].join('%5c')}"`,
  ),
  'a file URL whose host starts with #': picture(
    `TargetMode="External" Target="file:${['', '', '#', HOST, 'share', 'p.png'].join('/')}"`,
  ),
  'a link after a comment with a quote in it': `<!-- <Relationship a=" -->${LINK}<!-- " -->`,
};

/** Nothing of the outside host or site is left, and every link counted is a dead end. */
function expectDead(what: string, dead: { xml: string; count: number }): void {
  expect(dead.count, what).toBe(1);
  expect(dead.xml, what).not.toContain(HOST);
  expect(dead.xml, what).not.toContain(SITE);
}

describe('a link written so that a plain look misses it (security PATH-4, review)', () => {
  it('is a dead end in a deck a phone sent when its TargetMode is anything but Internal, as written', () => {
    for (const mode of [' Internal', 'internal', 'INTERNAL', 'Externa']) {
      const dead = deadLinks(
        relsWith(picture(`TargetMode="${mode}" Target="/Users/placeholder/Private.png"`)),
      );
      expect(dead.count, mode).toBe(1);
      expect(dead.xml, mode).not.toContain('Private.png');
    }
    expect(deadLinks(relsWith(picture('TargetMode="&#73;nternal" Target="../media/image1.png"'))).count).toBe(
      0,
    );
  });

  it('is a dead end in a deck a phone sent, its part’s other links as they were', () => {
    for (const [what, link] of Object.entries(TRICKS)) {
      const dead = deadLinks(relsWith(link));
      expectDead(what, dead);
      expect(dead.xml.split(NO_FILE).length - 1, what).toBe(dead.count);
      expect(dead.xml, what).toContain(LAYOUT);
    }
  });

  it('is a dead end in a deck imported on this computer, its part’s other links as they were', () => {
    for (const [what, link] of Object.entries(TRICKS)) {
      const dead = deadLinks(relsWith(link), isRemoteTarget);
      expectDead(what, dead);
      expect(dead.xml.split(NO_FILE).length - 1, what).toBe(dead.count);
      expect(dead.xml, what).toContain(LAYOUT);
    }
  });

  it('is a dead end when the part has a DTD, which could name a link or make one outside', () => {
    const target = relsWith(
      picture('TargetMode="External" Target="&t;"'),
      `<!DOCTYPE Relationships [<!ENTITY t "${WEB}">]>\n`,
    );
    const mode = relsWith(
      picture(`Target="${WEB}"`),
      '<!DOCTYPE Relationships [<!ATTLIST Relationship TargetMode CDATA "External">]>\n',
    );
    for (const [what, rels] of Object.entries({ target, mode })) {
      expectDead(`${what}, phone`, deadLinks(rels));
      expectDead(`${what}, this computer`, deadLinks(rels, isRemoteTarget));
    }
  });
});

/** A links part's text, in whichever of UTF-8 or UTF-16 it is written. */
function textOf(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.toString('utf16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return Buffer.from(bytes).swap16().toString('utf16le');
  return bytes.toString('utf8');
}

/** A zip whose first entry is said to be compressed with `method` (9: Deflate64, which Drashti does not read). */
function saidCompressedWith(zip: Buffer, method: number): Buffer {
  const out = Buffer.from(zip);
  out.writeUInt16LE(method, 8);
  out.writeUInt16LE(method, out.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10);
  return out;
}

describe('a deck whose links part is written another way (security PATH-4, review)', () => {
  const part = 'ppt/slides/_rels/slide1.xml.rels';
  const utf16 = relsWith(LINK).replace('UTF-8', 'UTF-16');
  const decks: Record<string, Buffer> = {
    'named .RELS': makeZip([
      { name: 'ppt/slides/_rels/slide1.xml.RELS', data: relsWith(LINK), deflate: true },
    ]),
    'in UTF-16': makeZip([
      {
        name: part,
        data: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(utf16, 'utf16le')]),
        deflate: true,
      },
    ]),
    'in big-endian UTF-16': makeZip([
      {
        name: part,
        data: Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(utf16, 'utf16le').swap16()]),
        deflate: true,
      },
    ]),
    'too big to read': makeZip([
      { name: part, data: relsWith(`${' '.repeat(9 * 1024 * 1024)}${LINK}`), deflate: true },
    ]),
    'compressed in a way Drashti does not read': saidCompressedWith(
      makeZip([{ name: part, data: relsWith(LINK) }]),
      9,
    ),
    'stored twice': makeZip([
      { name: part, data: relsWith(LINK), deflate: true },
      { name: part, data: relsWith(''), deflate: true },
    ] satisfies ZipWriterEntry[]),
  };

  it('has the link made a dead end, in a deck a phone sent and in one imported on this computer', async () => {
    for (const [what, zip] of Object.entries(decks)) {
      const deck = join(dir, 'Placeholder written.pptx');
      writeFileSync(deck, zip);
      for (const [where, copied] of Object.entries({
        phone: withoutOutsideLinks,
        desktop: withoutRemoteLinks,
      })) {
        const copy = join(dir, `Placeholder written ${where}.pptx`);
        rmSync(copy, { force: true });
        expect(await copied(deck, copy), `${what}, ${where}`).toBe(1);
        const parts: Buffer[] = [];
        for await (const [, bytes] of iterateZipEntries(copy, (name) => name.toLowerCase().endsWith('.rels')))
          parts.push(bytes);
        expect(parts.length, `${what}, ${where}`).toBe(what === 'stored twice' ? 2 : 1);
        for (const bytes of parts) {
          const text = textOf(bytes);
          expect(text, `${what}, ${where}`).not.toContain(SITE);
          if (what === 'named .RELS' || what.includes('UTF-16'))
            expect(text, `${what}, ${where}`).toContain('../slideLayouts/slideLayout1.xml');
        }
      }
    }
  }, 60_000);
});

/*
 * A file URL whose path starts with "?" (security PATH-4, review2 N4). file:/\\?\UNC\host\… folds to an empty host
 * and the path /?/UNC/…: a URL reader takes the "?" as the start of a query, and a reader that keeps the backslashes
 * takes \\?\UNC\…, the long name of a share. No file of this computer's has a first folder named "?", so each is a
 * dead end however it is written; so is \\.\, the other device name, beside it. Hosts are made of words here.
 */
const B = '\\';
const longName = (sep: string, ...path: string[]): string => ['', '', '?', ...path].join(sep);
const STARTS_WITH_QUERY: Record<string, string> = {
  'review2’s own: file:/ then \\\\?\\UNC\\…': `file:/${longName(B, 'UNC', HOST, 'share', 'p.png')}`,
  'with slashes': `file:/${longName('/', 'UNC', HOST, 'share', 'p.png')}`,
  'after one slash': `file:${['', '?', 'UNC', HOST, 'share', 'p.png'].join('/')}`,
  'right after file:': `file:${['?', 'UNC', HOST, 'share', 'p.png'].join(B)}`,
  'slashes and backslashes mixed': `file:${B}/${B}?${B}${['UNC', HOST, 'share', 'p.png'].join('/')}`,
  'after three backslashes': `file:${B}${longName(B, 'UNC', HOST, 'share', 'p.png')}`,
  'unc in lower case': `file:/${longName(B, 'unc', HOST, 'share', 'p.png')}`,
  'escaped as %3F': `file:${['', '', '', '%3F', 'UNC', HOST, 'share', 'p.png'].join('/')}`,
  'escaped throughout': `file:/${['', '', '%3F', 'UNC', HOST, 'share', 'p.png'].join('%5C')}`,
  'in character references': `file:/${['', '', '&#63;', 'UNC', HOST, 'share', 'p.png'].join('&#92;')}`,
  'as a fullwidth question mark': `file:${['', '', '', '\uFF1F', 'UNC', HOST, 'share', 'p.png'].join('/')}`,
  'after localhost': `file://localhost${['', '?', 'UNC', HOST, 'share', 'p.png'].join('/')}`,
  'the long name of a share through the object manager': `file:/${longName(B, 'GLOBALROOT', 'Device', 'Mup', HOST, 'share', 'p.png')}`,
  'the long name of a drive path': `file:/${longName(B, 'C:', 'Users', 'placeholder', 'Private.png')}`,
  'the device name \\\\.\\ beside it': `file:/${['', '', '.', 'UNC', HOST, 'share', 'p.png'].join(B)}`,
};

describe('a file URL whose path starts with "?" (security PATH-4, review2 N4)', () => {
  it.each(Object.entries(STARTS_WITH_QUERY))(
    'is a dead end in a deck imported on this computer: %s',
    (_, target) => {
      expect(isRemoteTarget(target)).toBe(true);
      const dead = deadLinks(relsWith(picture(`TargetMode="External" Target="${target}"`)), isRemoteTarget);
      expect(dead.count).toBe(1);
      expect(dead.xml).not.toContain(HOST);
      expect(dead.xml).toContain(`Target="${NO_FILE}"`);
      expect(dead.xml).toContain(LAYOUT);
    },
  );

  it('leaves this computer’s own file URLs and paths as they were, a "?" or a dot folder inside them too', () => {
    for (const local of [
      'file:///Users/placeholder/Private%20clip.mp4',
      'file:///Users/placeholder/Why%3F/Private.png',
      'file:///Users/placeholder/.hidden/Private.png',
      'file://localhost/Users/placeholder/Private.png',
      'file:///C:/Users/placeholder/Private.png',
      'file://localhost/C:/Users/placeholder/Private.png',
      'C:\\Users\\placeholder\\Private.png',
      'C:/Users/placeholder/Private.png',
      '/Users/placeholder/Private.png',
      '/Volumes/USB/Private.png',
      '../media/clip.mp4',
      './media/clip.mp4',
      '.\\media\\clip.mp4',
    ])
      expect(isRemoteTarget(local), local).toBe(false);
  });
});

/*
 * A folder macOS mounts from another computer when it is opened (security PATH-4, review2 N05): /net/<host>/… is
 * automount's -hosts map, which an administrator may turn on, and /Network/… is its -fstab servers'. Its first folder
 * is read as a reader resolves it: in any case, with either slash, "." and ".." resolved. A relative link that climbs
 * out to it is one from a folder of any depth, since a deck's links part cannot know its deck's folder (rmaudit NIT-1,
 * by decision); so is \net\… on Windows, the current drive's folder there. A folder of that name anywhere else is this
 * computer's.
 */

const AUTOMOUNTED: Record<string, string> = {
  'the -hosts map': `/net/${HOST}/share/p.png`,
  'the -hosts map’s own folder': '/net',
  'the -hosts map’s own folder, with a trailing slash': '/net/',
  'the -fstab servers’ top folder': '/Network',
  'the -fstab servers’ top folder, with a trailing slash': '/Network/',
  'with a doubled slash': `/network//Servers/${HOST}/p.png`,
  'climbing one folder out to it': `../net/${HOST}/p.png`,
  'the -hosts map in capitals': `/NET/${HOST}/share/p.png`,
  'the -fstab servers': `/Network/Servers/${HOST}/p.png`,
  '/Network in lower case': `/network/${HOST}/p.png`,
  'through a dot folder': `/./net/${HOST}/p.png`,
  'through ".." from the top': `/../net/${HOST}/p.png`,
  'through ".." from a folder': `/Users/../net/${HOST}/p.png`,
  'with backslashes': ['', 'net', HOST, 'p.png'].join('\\'),
  'climbing to it from the deck’s folder': `${'../'.repeat(12)}net/${HOST}/p.png`,
  'climbing to it with backslashes': `${'..\\'.repeat(12)}net\\${HOST}\\p.png`,
  'a file URL': `file:///net/${HOST}/p.png`,
  'a file URL with one slash': `file:/net/${HOST}/p.png`,
  'a file URL with no slash': `file:net/${HOST}/p.png`,
  'a file URL after localhost': `file://localhost/net/${HOST}/p.png`,
  'a file URL to the -fstab servers': `file:///Network/Servers/${HOST}/p.png`,
  'a file URL with its first folder escaped': `file:///%6Eet/${HOST}/p.png`,
  'its first folder escaped twice': `/%256Eet/${HOST}/p.png`,
  'its first slash in a character reference': `&#47;net/${HOST}/p.png`,
  'with fullwidth slashes': ['', 'net', HOST, 'p.png'].join('\uFF0F'),
};

const NOT_AUTOMOUNTED = [
  '/Users/placeholder/net/p.png',
  '/Users/placeholder/Network/p.png',
  '/network-music/p.png',
  '/nets/p.png',
  '/Volumes/net/p.png',
  'net/p.png',
  '../media/net/p.png',
  'C:\\net\\p.png',
  'C:/Network/p.png',
  'file:///C:/net/p.png',
  'file://C:/net/p.png',
  'file:///Users/placeholder/net/p.png',
];

describe('a link to a folder macOS mounts from another computer (security PATH-4, review2 N05)', () => {
  it.each(Object.entries(AUTOMOUNTED))('is another computer’s: %s', (_what, target) => {
    expect(isRemoteTarget(target)).toBe(true);
  });

  it.each(Object.entries(AUTOMOUNTED))(
    'is a dead end in a deck imported on this computer: %s',
    (what, target) => {
      expectDead(
        what,
        deadLinks(relsWith(picture(`TargetMode="External" Target="${target}"`)), isRemoteTarget),
      );
    },
  );

  it('is a dead end in the copy PowerPoint and Keynote open, the deck’s own links as they were', async () => {
    const deck = join(dir, 'Placeholder automount.pptx');
    const rels = relsWith(picture(`TargetMode="External" Target="${AUTOMOUNTED['the -hosts map'] ?? ''}"`));
    writeFileSync(deck, makeZip([{ name: 'ppt/slides/_rels/slide1.xml.rels', data: rels, deflate: true }]));
    const copy = join(dir, 'Placeholder automount copy.pptx');
    expect(await withoutRemoteLinks(deck, copy)).toBe(1);
    const written = (await readZipEntries(copy, () => true))
      .get('ppt/slides/_rels/slide1.xml.rels')
      ?.toString('utf8');
    expect(written).not.toContain(HOST);
    expect(written).toContain('Target="../slideLayouts/slideLayout1.xml"');
  });

  it('leaves a folder of that name anywhere else as this computer’s', () => {
    for (const target of NOT_AUTOMOUNTED) expect(isRemoteTarget(target), target).toBe(false);
    for (const target of NOT_AUTOMOUNTED)
      expect(
        deadLinks(relsWith(picture(`TargetMode="External" Target="${target}"`)), isRemoteTarget).count,
        target,
      ).toBe(0);
  });
});

/*
 * A link inside a deck a phone sent names one of the deck's own parts (security PATH-4, review2 N07): OPC writes it
 * as a relative reference (../media/image1.png, or /ppt/media/image1.png from the package's top). One that names a
 * place on this computer instead (a drive path, a path from a drive's top, a file URL), however it is written, is a
 * dead end in the phone's copy. A deck imported on this computer keeps its own links to this computer's files.
 */

const OUTSIDE_THE_PACKAGE: Record<string, string> = {
  'a drive path': 'C:\\Users\\placeholder\\p.png',
  'a drive path with slashes': 'C:/Users/placeholder/p.png',
  'a path on a drive’s current folder': 'c:p.png',
  'a path from the drive’s top': '\\Users\\placeholder\\p.png',
  'a file URL': 'file:///Users/placeholder/p.png',
  'a file URL with one slash': 'file:/Users/placeholder/p.png',
  'a file URL to a drive': 'file:///C:/Users/placeholder/p.png',
  'a drive written as a URL path': '/C:/Users/placeholder/p.png',
  'a drive whose colon is escaped': 'C%3A/Users/placeholder/p.png',
  'a drive whose colon is a character reference': 'C&#58;\\Users\\placeholder\\p.png',
  'a drive with a fullwidth colon': 'C\uFF1A\\Users\\placeholder\\p.png',
};

const PARTS = [
  '../media/image1.png',
  'media/image1.png',
  '/ppt/media/image1.png',
  'slide2.xml',
  '../media/image%201.png',
  '..\\media\\image1.png',
  'NULL',
];

describe('a link inside a deck a phone sent (security PATH-4, review2 N07)', () => {
  it.each(Object.entries(OUTSIDE_THE_PACKAGE))(
    'is a dead end when it names a place on this computer: %s',
    (what, target) => {
      for (const mode of ['', 'TargetMode="Internal" ']) {
        const dead = deadLinks(relsWith(picture(`${mode}Target="${target}"`)));
        expect(dead.count, `${what} ${mode}`).toBe(1);
        expect(dead.xml, `${what} ${mode}`).not.toContain('placeholder');
        expect(dead.xml, `${what} ${mode}`).toContain('Target="../slideLayouts/slideLayout1.xml"');
      }
    },
  );

  it.each(Object.entries(OUTSIDE_THE_PACKAGE))(
    'stays in a deck imported on this computer, which keeps its links to this computer’s files: %s',
    (_what, target) => {
      expect(deadLinks(relsWith(picture(`Target="${target}"`)), isRemoteTarget).count).toBe(0);
    },
  );

  it.each(PARTS)('stays when it names one of the deck’s parts: %s', (target) => {
    expect(deadLinks(relsWith(picture(`Target="${target}"`))).count).toBe(0);
    expect(deadLinks(relsWith(picture(`TargetMode="Internal" Target="${target}"`))).count).toBe(0);
  });

  it('is a dead end in the phone’s copy, the package’s own parts and its top links as they were', async () => {
    const top = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${PACKAGE}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="/docProps/core.xml"/></Relationships>`;
    const slide = relsWith(
      [
        picture(`Target="${OUTSIDE_THE_PACKAGE['a drive path'] ?? ''}"`).replace('rId9', 'rId2'),
        picture(`TargetMode="Internal" Target="${OUTSIDE_THE_PACKAGE['a file URL'] ?? ''}"`).replace(
          'rId9',
          'rId3',
        ),
        picture('Target="/ppt/media/image1.png"').replace('rId9', 'rId4'),
      ].join(''),
    );
    const deck = join(dir, 'Placeholder phone parts.pptx');
    writeFileSync(
      deck,
      makeZip([
        { name: '_rels/.rels', data: top, deflate: true },
        { name: 'ppt/slides/_rels/slide1.xml.rels', data: slide, deflate: true },
        { name: 'ppt/media/image1.png', data: 'placeholder picture', deflate: false },
      ]),
    );
    const copy = join(dir, 'Placeholder phone parts copy.pptx');
    expect(await withoutOutsideLinks(deck, copy)).toBe(2);
    const parts = await readZipEntries(copy, () => true);
    expect(parts.get('_rels/.rels')?.toString('utf8')).toBe(top);
    const written = parts.get('ppt/slides/_rels/slide1.xml.rels')?.toString('utf8') ?? '';
    expect(written).not.toContain('placeholder');
    expect(written.match(new RegExp(`Target="${NO_FILE}"`, 'gu'))).toHaveLength(2);
    expect(written).toContain('Target="/ppt/media/image1.png"');
    expect(written).toContain('Target="../slideLayouts/slideLayout1.xml"');
    expect(parts.get('ppt/media/image1.png')?.toString('utf8')).toBe('placeholder picture');
    // The same deck imported on this computer is opened as it is.
    const here = join(dir, 'Placeholder phone parts here.pptx');
    expect(await withoutRemoteLinks(deck, here)).toBe(0);
    expect(existsSync(here)).toBe(false);
  });
});

describe('a deck whose links parts would come to more than a deck’s reading holds (U21 SHOULD-1, hardening X06b)', () => {
  /** `count` links parts, each one's central record saying it holds 8 MB (stored: read as it is). */
  const saying8MB = (count: number) => {
    const zip = makeZip(
      Array.from({ length: count }, (_, n) => ({
        name: `customXml/_rels/item${String(n + 1)}.xml.rels`,
        data: RELS,
      })),
    );
    let at = -1;
    for (let n = 0; n < count; n++) {
      at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), at + 1);
      zip.writeUInt32LE(8 * 1024 ** 2, at + 24);
    }
    const deck = join(dir, `Placeholder ${String(count)} links parts.pptx`);
    writeFileSync(deck, zip);
    return deck;
  };

  it('is refused when its links parts say they come to more than 256 MB, as its reading is', async () => {
    const deck = saying8MB(33);
    await expect(readZipEntries(deck, (name) => name.endsWith('.rels'))).rejects.toThrow(
      new ZipError('The ZIP file is too big.'),
    );
    await expect(withoutOutsideLinks(deck, join(dir, 'Placeholder 33 sent.pptx'))).rejects.toThrow(
      new ZipError('The ZIP file is too big.'),
    );
    await expect(withoutRemoteLinks(deck, join(dir, 'Placeholder 33 here.pptx'))).rejects.toThrow(
      new ZipError('The ZIP file is too big.'),
    );
  });

  it('has its links made dead ends when they come to 256 MB exactly', async () => {
    const deck = saying8MB(32);
    await expect(withoutOutsideLinks(deck, join(dir, 'Placeholder 32 sent.pptx'))).resolves.toBe(32 * 3);
    await expect(withoutRemoteLinks(deck, join(dir, 'Placeholder 32 here.pptx'))).resolves.toBe(32);
  });
});

describe('a deck whose embedded deck’s links parts, with its own, come to more than a deck’s reading holds (U21 INFO-1, X06b)', () => {
  const MB8 = 8 * 1024 ** 2;
  const EMBEDDED =
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/Placeholder_Inner.pptx"/>';
  /** Where a deck of this test is written. */
  const named = (name: string) => join(dir, `Placeholder ${name}.pptx`);
  /** An embedded deck of `count` links parts, each saying it holds 8 MB (stored: read as it is). */
  const inner = (count: number) => {
    const zip = makeZip(
      Array.from({ length: count }, (_, n) => ({
        name: `customXml/_rels/item${String(n + 1)}.xml.rels`,
        data: RELS,
      })),
    );
    let at = -1;
    for (let n = 0; n < count; n++) {
      at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), at + 1);
      zip.writeUInt32LE(MB8, at + 24);
    }
    return zip;
  };
  /** A links part of 8 MB exactly, read and kept as it is: its links, then spaces before its end. */
  const eightMB = (links: string) => {
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const head = `${xml}<Relationships xmlns="${PACKAGE}">${links}`;
    const tail = '</Relationships>';
    return head + ' '.repeat(MB8 - Buffer.byteLength(head) - tail.length) + tail;
  };
  /** A deck with 16 MB of links parts of its own, one linking to an embedded deck of `count` links parts. */
  const embedding = (count: number) => {
    const deck = named(`deck embedding ${String(count)}`);
    writeFileSync(
      deck,
      makeZip([
        { name: 'ppt/slides/_rels/slide1.xml.rels', data: eightMB(LAYOUT + EMBEDDED), deflate: true },
        { name: 'ppt/slides/_rels/slide2.xml.rels', data: eightMB(LAYOUT), deflate: true },
        { name: 'ppt/embeddings/Placeholder_Inner.pptx', data: inner(count) },
      ]),
    );
    return deck;
  };

  it('is refused when they come to more than 256 MB all told, though each deck’s own come to less', async () => {
    // Its own: 16 MB, read. Its embedded deck's: 248 MB, read on their own. Together: 264 MB.
    const deck = embedding(31);
    const own = readZipEntries(deck, (name) => name.endsWith('.rels'));
    const sizes = own.then((parts) => [...parts.values()].map((bytes) => bytes.length));
    await expect(sizes).resolves.toEqual([MB8, MB8]);
    const alone = named('31 alone');
    writeFileSync(alone, inner(31));
    await expect(withoutOutsideLinks(alone, named('31 alone sent'))).resolves.toBe(31 * 3);
    const sent = named('31 inside sent');
    await expect(withoutOutsideLinks(deck, sent)).rejects.toThrow(new ZipError('The ZIP file is too big.'));
    await expect(withoutRemoteLinks(deck, named('31 inside here'))).rejects.toThrow(
      new ZipError('The ZIP file is too big.'),
    );
    expect(existsSync(sent)).toBe(false);
  });

  it('has its links and its embedded deck’s made dead ends when they come to 256 MB exactly', async () => {
    const deck = embedding(30);
    await expect(withoutOutsideLinks(deck, named('30 inside sent'))).resolves.toBe(30 * 3);
    await expect(withoutRemoteLinks(deck, named('30 inside here'))).resolves.toBe(30);
  });
});

describe('a deck whose embedded documents’ cleaned copies come to more than a deck’s reading holds (embedheld, U21 INFO-2)', () => {
  afterEach(() => {
    reading.total = 0;
    files.refuse = 0;
    files.held.length = 0;
  });
  const OBJECT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/package';
  /** Where a deck of this test is written. */
  const named = (name: string) => join(dir, `Placeholder held ${name}.pptx`);
  /** An Office document with links outside it, and 256 KB of zeros stored: its copy is as big on disk. */
  const outsider = () =>
    makeZip([
      { name: 'ppt/slides/_rels/slide1.xml.rels', data: RELS, deflate: true },
      { name: 'ppt/media/placeholder.bin', data: Buffer.alloc(256 * 1024) },
    ]);
  /** A document embedding `documents`, deflated in it: a few KB for all their zeros. */
  const embedding = (documents: Buffer[]) => {
    const objects = documents.map((_, n) => `../embeddings/Placeholder_${String(n + 1)}.pptx`);
    const links = objects.map(
      (target, n) => `<Relationship Id="rId${String(n + 2)}" Type="${OBJECT}" Target="${target}"/>`,
    );
    return makeZip([
      { name: 'ppt/slides/_rels/slide1.xml.rels', data: relsWith(links.join('')), deflate: true },
      ...documents.map((data, n) => ({
        name: `ppt/embeddings/Placeholder_${String(n + 1)}.pptx`,
        data,
        deflate: true,
      })),
    ]);
  };
  /** What reading `document`'s links parts holds: the part of the budget they take. */
  const linksOf = async (document: Buffer, name: string) => {
    const path = named(name);
    writeFileSync(path, document);
    const parts = await readZipEntries(path, (part) => part.toLowerCase().endsWith('.rels'));
    return [...parts.values()].reduce((sum, bytes) => sum + bytes.length, 0);
  };
  /** How big an outsider's cleaned copy is, one way or the other: the same copy, of it alone. */
  const copyOf = async (route: typeof withoutOutsideLinks, name: string) => {
    const alone = named(`${name} alone`);
    writeFileSync(alone, outsider());
    await route(alone, named(`${name} alone copy`));
    return statSync(named(`${name} alone copy`)).size;
  };
  const tooBig = new ZipError('The ZIP file is too big.');

  it('is refused when its embedded documents’ copies come to more than what is left, each less; no copy is left', async () => {
    const deck = embedding([outsider(), outsider(), outsider()]);
    const own = await linksOf(deck, 'three');
    const sent = await copyOf(withoutOutsideLinks, 'sent');
    const here = await copyOf(withoutRemoteLinks, 'here');
    expect(sent).toBeGreaterThan(256 * 1024);
    reading.total = own + 3 * sent - 1;
    await expect(withoutOutsideLinks(named('three'), named('three sent'))).rejects.toThrow(tooBig);
    expect(existsSync(named('three sent'))).toBe(false);
    reading.total = own + 3 * here - 1;
    await expect(withoutRemoteLinks(named('three'), named('three here'))).rejects.toThrow(tooBig);
    expect(existsSync(named('three here'))).toBe(false);
  });

  it('has its embedded documents’ links made dead ends when their copies come to what is left exactly', async () => {
    const deck = embedding([outsider(), outsider(), outsider()]);
    const own = await linksOf(deck, 'three exactly');
    reading.total = own + 3 * (await copyOf(withoutOutsideLinks, 'exactly sent'));
    const sent = withoutOutsideLinks(named('three exactly'), named('three exactly sent'));
    await expect(sent).resolves.toBe(3 * 3);
    reading.total = own + 3 * (await copyOf(withoutRemoteLinks, 'exactly here'));
    const here = withoutRemoteLinks(named('three exactly'), named('three exactly here'));
    await expect(here).resolves.toBe(3);
  });

  it('counts the copies one level down, in an embedded deck, against what the deck has left', async () => {
    const middle = embedding([outsider(), outsider(), outsider()]);
    const deck = embedding([middle]);
    const own = await linksOf(deck, 'nested');
    const its = await linksOf(middle, 'middle');
    const sent = await copyOf(withoutOutsideLinks, 'nested');
    reading.total = own + its + 3 * sent - 1;
    await expect(withoutOutsideLinks(named('nested'), named('nested sent'))).rejects.toThrow(tooBig);
    expect(existsSync(named('nested sent'))).toBe(false);
    reading.total = own + its + 3 * sent;
    await expect(withoutOutsideLinks(named('nested'), named('nested sent'))).resolves.toBe(3 * 3);
  });

  it('counts a deck embedded after another document within what that one’s copy left', async () => {
    const middle = embedding([outsider(), outsider()]);
    const deck = embedding([outsider(), middle]);
    const own = await linksOf(deck, 'after one');
    const its = await linksOf(middle, 'after one middle');
    const sent = await copyOf(withoutOutsideLinks, 'after one');
    // The first copy leaves the embedded deck its links and one copy and a byte short of another.
    reading.total = own + sent + its + 2 * sent - 1;
    await expect(withoutOutsideLinks(named('after one'), named('after one sent'))).rejects.toThrow(tooBig);
    expect(existsSync(named('after one sent'))).toBe(false);
  });

  it('holds one embedded document’s two files at a time, each gone once its copy is read', async () => {
    writeFileSync(named('one at a time'), embedding([outsider(), outsider(), outsider()]));
    const sent = withoutOutsideLinks(named('one at a time'), named('one at a time sent'));
    await expect(sent).resolves.toBe(3 * 3);
    expect(files.held).toEqual([1, 2, 3].map((n) => [`${String(n)} copy.zip`, `${String(n)}.zip`]));
  });

  it('still copies a deck when an embedded document’s file cannot be removed at once', async () => {
    const chart = makeZip([
      { name: 'xl/_rels/workbook.xml.rels', data: relsWith(''), deflate: true },
      { name: 'xl/workbook.xml', data: '<workbook/>', deflate: true },
    ]);
    writeFileSync(named('chart'), embedding([chart, outsider()]));
    files.refuse = 2;
    await expect(withoutRemoteLinks(named('chart'), named('chart here'))).resolves.toBe(1);
    expect(files.refuse).toBe(0);
    expect(existsSync(named('chart here'))).toBe(true);
  });
});
