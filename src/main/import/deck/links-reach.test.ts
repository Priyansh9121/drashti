import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { compoundFile } from '../testing/compound-file';
import { makeZip } from '../testing/zip-writer';
import { readZipEntries } from '../zip';
import { deadLinks, isRemoteTarget, NO_FILE, withoutOutsideLinks, withoutRemoteLinks } from './links';

/*
 * What a deck could still reach once its links were dead ends (security PATH-4, hardening's residual RISKS, for
 * alpha.27): a hyperlink; a web add-in or an ActiveX control, which run code from elsewhere; and the insides of an
 * embedded object, an OLE storage (whose link monikers OLE follows) or an Office document inside the deck with links
 * of its own. Each is a dead end too, in a deck a phone sent and in one imported on this computer. Hosts and
 * addresses are made of words here.
 */

const dir = mkdtempSync(join(tmpdir(), 'drashti-links-reach-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const HOST = ['placeholder', 'host'].join('-');
const SITE = ['placeholder', 'invalid'].join('.');
const WEB = ['https:', '', SITE, 'page'].join('/');
const SHARE = ['', '', HOST, 'share'].join('\\');
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const STRICT = 'http://purl.oclc.org/ooxml/officeDocument/relationships';
const MS = 'http://schemas.microsoft.com/office';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const SLIDE_RELS = 'ppt/slides/_rels/slide1.xml.rels';
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

const rels = (...links: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="${PACKAGE}">${links.join('')}</Relationships>`;
const link = (id: string, type: string, target: string, external = false): string =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`;
const LAYOUT = link('rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml');

const ROUTES = { phone: withoutOutsideLinks, desktop: withoutRemoteLinks } as const;
type Route = keyof typeof ROUTES;

let made = 0;
/** A deck of these parts copied by a route: how many dead ends, and the copy's parts (none when no copy is made). */
async function copied(route: Route, parts: Record<string, string | Buffer>) {
  made++;
  const deck = join(dir, `Placeholder deck ${String(made)}.pptx`);
  writeFileSync(deck, makeZip(Object.entries(parts).map(([name, data]) => ({ name, data, deflate: true }))));
  const copy = join(dir, `Placeholder copy ${String(made)}.pptx`);
  const count = await ROUTES[route](deck, copy);
  const out = existsSync(copy)
    ? await readZipEntries(copy, () => true, 64 * 1024 * 1024)
    : new Map<string, Buffer>();
  return { count, parts: out, text: (name: string) => out.get(name)?.toString('utf8') ?? '' };
}

/** The names a compound file's directory holds (one directory sector, as both here are written). */
function storageNames(file: Buffer): string[] {
  const sector = 1 << file.readUInt16LE(0x1e);
  const at = (file.readUInt32LE(0x30) + 1) * sector;
  const names: string[] = [];
  for (let entry = at; entry + 128 <= at + sector && entry + 128 <= file.length; entry += 128) {
    if (file.readUInt8(entry + 66) === 0) continue;
    names.push(file.toString('utf16le', entry, entry + file.readUInt16LE(entry + 64) - 2));
  }
  return names;
}

describe('a hyperlink (residual risk 1)', () => {
  const web = link('rId2', `${REL}/hyperlink`, WEB, true);
  const strict = link('rId3', `${STRICT}/hyperlink`, `${SHARE}\\page.html`, true);
  const local = link('rId4', `${REL}/hyperlink`, 'file:///Users/placeholder/Notes.html', true);

  it('is a dead end like any other link: every one in a deck a phone sent, one to another computer or the web here', () => {
    const phone = deadLinks(rels(LAYOUT, web, strict, local));
    expect(phone.count).toBe(3);
    expect(phone.xml).not.toContain(SITE);
    expect(phone.xml).not.toContain(HOST);
    expect(phone.xml).not.toContain('Notes.html');
    expect(phone.xml).toContain('../slideLayouts/slideLayout1.xml');
    const here = deadLinks(rels(LAYOUT, web, strict, local), isRemoteTarget);
    expect(here.count).toBe(2);
    expect(here.xml).not.toContain(SITE);
    expect(here.xml).not.toContain(HOST);
    expect(here.xml).toContain('Target="file:///Users/placeholder/Notes.html"');
  });

  it('is a dead end in the copy PowerPoint and Keynote open', async () => {
    for (const route of ['phone', 'desktop'] as const) {
      const out = await copied(route, {
        [SLIDE_RELS]: rels(LAYOUT, web),
        'ppt/slides/slide1.xml': '<p:sld/>',
      });
      expect(out.count, route).toBe(1);
      expect(out.text(SLIDE_RELS), route).not.toContain(SITE);
      expect(out.text(SLIDE_RELS), route).toContain(`Target="${NO_FILE}"`);
    }
  });
});

describe('a web add-in or an ActiveX control (residual risk 2)', () => {
  const addIn = (store: string, storeType: string) =>
    `<we:webextension xmlns:we="${MS}/webextensions/webextension/2010/11" id="{placeholder}"><we:reference id="placeholder-add-in" version="1.0.0.0" store="${store}" storeType="${storeType}"/><we:alternateReferences/><we:properties/><we:bindings/><we:snapshot/></we:webextension>`;
  const parts = {
    '_rels/.rels': rels(
      link('rId1', `${REL}/officeDocument`, 'ppt/presentation.xml'),
      link('rId2', `${MS}/2011/relationships/webextensiontaskpanes`, 'ppt/webextensions/taskpanes.xml'),
    ),
    'ppt/presentation.xml': '<p:presentation/>',
    'ppt/webextensions/taskpanes.xml': `<wetp:taskpanes xmlns:wetp="${MS}/webextensions/taskpanes/2010/11"><wetp:taskpane dockstate="right" visibility="1"><wetp:webextensionref xmlns:r="${REL}" r:id="rId1"/></wetp:taskpane></wetp:taskpanes>`,
    'ppt/webextensions/_rels/taskpanes.xml.rels': rels(
      link('rId1', `${MS}/2011/relationships/webextension`, 'webextension1.xml'),
    ),
    // A task pane's add-in from a folder on a share; a slide's from the Office store.
    'ppt/webextensions/webextension1.xml': addIn(SHARE, 'FileSystem'),
    'ppt/webextensions/webextension2.xml': addIn('en-US', 'OMEX'),
    [SLIDE_RELS]: rels(
      LAYOUT,
      link('rId2', `${MS}/2011/relationships/webextension`, '../webextensions/webextension2.xml'),
      link('rId3', `${REL}/control`, '../activeX/activeX1.xml'),
      // Its type as a reader might take it: another case, a character reference.
      link(
        'rId4',
        `HTTP://SCHEMAS.MICROSOFT.COM/office/2011/relationships/WebExtension`,
        '../webextensions/webextension1.xml',
      ),
      link('rId5', `${MS}/2011/relationships/webext&#101;nsion`, '../webextensions/webextension2.xml'),
    ),
    'ppt/slides/slide1.xml': '<p:sld/>',
    'ppt/activeX/activeX1.xml': `<ax:ocx xmlns:ax="${MS}/2006/activeX" xmlns:r="${REL}" ax:persistence="persistStorage" r:id="rId1"><ax:ocxPr ax:name="URL" ax:value="${SHARE}\\clip.wmv"/></ax:ocx>`,
    'ppt/activeX/_rels/activeX1.xml.rels': rels(
      link('rId1', `${MS}/2006/relationships/activeXControlBinary`, 'activeX1.bin'),
    ),
    'ppt/activeX/activeX1.bin': compoundFile('Contents'),
  };

  it('is never reached, whatever it names, in a deck a phone sent and in one imported on this computer', async () => {
    for (const route of ['phone', 'desktop'] as const) {
      const out = await copied(route, parts);
      // The task pane, its add-in, the slide's add-in and control (named three ways), the control's storage.
      expect(out.count, route).toBe(7);
      for (const name of [
        '_rels/.rels',
        'ppt/webextensions/_rels/taskpanes.xml.rels',
        SLIDE_RELS,
        'ppt/activeX/_rels/activeX1.xml.rels',
      ]) {
        const text = out.text(name);
        expect(text, `${route}: ${name}`).not.toMatch(/Target="[^"]*(?:webextension|taskpanes|activeX)/iu);
      }
      expect(out.text('_rels/.rels'), route).toContain('Target="ppt/presentation.xml"');
      expect(out.text(SLIDE_RELS), route).toContain('Target="../slideLayouts/slideLayout1.xml"');
    }
  });
});

describe('an embedded object’s insides (residual risk 2)', () => {
  const preview = link('rId9', `${REL}/image`, '../media/image1.png');
  const ole = (target: string, type = `${REL}/oleObject`) => link('rId2', type, target);
  const storage = compoundFile('\u0001Ole');

  it('an OLE storage is emptied, its object and picture kept, in a deck a phone sent and in one imported here', async () => {
    for (const route of ['phone', 'desktop'] as const)
      for (const [what, target, type] of [
        ['as it is written', '../embeddings/oleObject1.bin', `${REL}/oleObject`],
        ['Strict', '../embeddings/oleObject1.bin', `${STRICT}/oleObject`],
        ['named from the top, in another case', '/PPT/Embeddings/OLEOBJECT1.BIN', `${REL}/oleObject`],
      ] as const) {
        const out = await copied(route, {
          [SLIDE_RELS]: rels(LAYOUT, ole(target, type), preview),
          'ppt/slides/slide1.xml': '<p:sld/>',
          'ppt/embeddings/oleObject1.bin': storage,
          'ppt/media/image1.png': 'placeholder picture',
        });
        const said = `${route}, ${what}`;
        expect(out.count, said).toBe(1);
        expect(out.text(SLIDE_RELS), said).toContain(`Target="${target}"`);
        const emptied = out.parts.get('ppt/embeddings/oleObject1.bin') ?? Buffer.alloc(0);
        expect(emptied.subarray(0, 8).equals(OLE_SIGNATURE), said).toBe(true);
        expect(storageNames(emptied), said).toEqual(['Root Entry']);
        expect(out.text('ppt/media/image1.png'), said).toBe('placeholder picture');
      }
  });

  it('an OLE storage too big to read is emptied all the same', async () => {
    const big = Buffer.concat([storage, Buffer.alloc(9 * 1024 * 1024)]);
    for (const route of ['phone', 'desktop'] as const) {
      const out = await copied(route, {
        [SLIDE_RELS]: rels(LAYOUT, ole('../embeddings/oleObject1.bin')),
        'ppt/embeddings/oleObject1.bin': big,
      });
      expect(out.count, route).toBe(1);
      expect(storageNames(out.parts.get('ppt/embeddings/oleObject1.bin') ?? Buffer.alloc(0)), route).toEqual([
        'Root Entry',
      ]);
    }
  });

  it('an object Drashti cannot find as PowerPoint would has its link made a dead end instead', async () => {
    for (const route of ['phone', 'desktop'] as const)
      for (const [what, extra] of [
        ['no such part', {}],
        ['two parts that differ only in case', { 'ppt/embeddings/OLEOBJECT1.bin': storage }],
      ] as const) {
        const out = await copied(route, {
          [SLIDE_RELS]: rels(
            LAYOUT,
            ole(what === 'no such part' ? '../embeddings/missing.bin' : '../embeddings/oleObject1.bin'),
          ),
          'ppt/embeddings/oleObject1.bin': storage,
          ...extra,
        });
        expect(out.count, `${route}, ${what}`).toBe(1);
        expect(out.text(SLIDE_RELS), `${route}, ${what}`).not.toContain('embeddings');
        expect(out.text(SLIDE_RELS), `${route}, ${what}`).toContain('../slideLayouts/slideLayout1.xml');
      }
  });

  /** An Office document with these parts, as a deck embeds one. */
  const document = (parts: Record<string, string | Buffer>): Buffer =>
    makeZip(Object.entries(parts).map(([name, data]) => ({ name, data, deflate: true })));
  const STYLES = link('rId1', `${REL}/styles`, 'styles.xml');
  const linked = document({
    'word/_rels/document.xml.rels': rels(
      STYLES,
      link('rId2', `${REL}/image`, `${SHARE}\\p.png`, true),
      link('rId3', `${REL}/hyperlink`, WEB, true),
    ),
    'word/document.xml': '<w:document/>',
  });

  it('an embedded document has its own links made dead ends, the rest of it as it was', async () => {
    for (const route of ['phone', 'desktop'] as const)
      for (const type of [`${REL}/package`, `${STRICT}/package`]) {
        const out = await copied(route, {
          [SLIDE_RELS]: rels(LAYOUT, ole('../embeddings/Placeholder_Document.docx', type), preview),
          'ppt/embeddings/Placeholder_Document.docx': linked,
        });
        expect(out.count, `${route}, ${type}`).toBe(2);
        expect(out.text(SLIDE_RELS)).toContain('Target="../embeddings/Placeholder_Document.docx"');
        const inner = join(dir, `inner-${String(made)}.docx`);
        writeFileSync(inner, out.parts.get('ppt/embeddings/Placeholder_Document.docx') ?? Buffer.alloc(0));
        const parts = await readZipEntries(inner, () => true);
        const text = parts.get('word/_rels/document.xml.rels')?.toString('utf8') ?? '';
        expect(text, route).not.toContain(HOST);
        expect(text, route).not.toContain(SITE);
        expect(text, route).toContain('Target="styles.xml"');
        expect(parts.get('word/document.xml')?.toString('utf8'), route).toBe('<w:document/>');
      }
  });

  it('a document embedded in a document embedded in the deck, and so on, is followed the same way', async () => {
    let nested = linked;
    for (let depth = 0; depth < 3; depth++)
      nested = document({
        'word/_rels/document.xml.rels': rels(
          STYLES,
          link('rId2', `${REL}/package`, '../embeddings/Inner.docx'),
        ),
        'word/embeddings/Inner.docx': nested,
      });
    for (const route of ['phone', 'desktop'] as const) {
      const out = await copied(route, {
        [SLIDE_RELS]: rels(LAYOUT, ole('../embeddings/Placeholder_Document.docx', `${REL}/package`)),
        'ppt/embeddings/Placeholder_Document.docx': nested,
      });
      expect(out.count, route).toBe(2);
      let bytes = out.parts.get('ppt/embeddings/Placeholder_Document.docx') ?? Buffer.alloc(0);
      for (let depth = 0; depth < 3; depth++) {
        const file = join(dir, `nested-${String(made)}-${String(depth)}.docx`);
        writeFileSync(file, bytes);
        bytes = (await readZipEntries(file, () => true)).get('word/embeddings/Inner.docx') ?? Buffer.alloc(0);
      }
      const file = join(dir, `nested-${String(made)}-last.docx`);
      writeFileSync(file, bytes);
      const text = (await readZipEntries(file, () => true))
        .get('word/_rels/document.xml.rels')
        ?.toString('utf8');
      expect(text, route).not.toContain(HOST);
      expect(text, route).not.toContain(SITE);
    }
  });

  it('an embedded document Drashti cannot read plainly, or nested too deep to follow, is emptied', async () => {
    let deep = linked;
    for (let depth = 0; depth < 8; depth++)
      deep = document({
        'word/_rels/document.xml.rels': rels(
          STYLES,
          link('rId2', `${REL}/package`, '../embeddings/Inner.docx'),
        ),
        'word/embeddings/Inner.docx': deep,
      });
    const broken = Buffer.concat([Buffer.from('PK\u0003\u0004', 'latin1'), Buffer.from('placeholder words')]);
    for (const route of ['phone', 'desktop'] as const)
      for (const [what, bytes] of [
        ['nested too deep', deep],
        ['broken', broken],
      ] as const) {
        const out = await copied(route, {
          [SLIDE_RELS]: rels(LAYOUT, ole('../embeddings/Placeholder_Document.docx', `${REL}/package`)),
          'ppt/embeddings/Placeholder_Document.docx': bytes,
        });
        const said = `${route}, ${what}`;
        expect(out.count, said).toBe(1);
        // Down through the documents still there, none with a link; at the bottom, an emptied storage.
        let walked = out.parts.get('ppt/embeddings/Placeholder_Document.docx') ?? Buffer.alloc(0);
        let levels = 0;
        while (walked.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004') {
          levels++;
          const file = join(dir, `walked-${String(made)}-${String(levels)}.docx`);
          writeFileSync(file, walked);
          const parts = await readZipEntries(file, () => true);
          const text = parts.get('word/_rels/document.xml.rels')?.toString('utf8') ?? '';
          expect(text, said).not.toContain(HOST);
          expect(text, said).not.toContain(SITE);
          walked = parts.get('word/embeddings/Inner.docx') ?? Buffer.alloc(0);
        }
        // Four documents deep are followed (the deck's own, and three inside it); the fifth is emptied.
        expect(levels, said).toBe(what === 'broken' ? 0 : 4);
        expect(walked.subarray(0, 8).equals(OLE_SIGNATURE), said).toBe(true);
        expect(storageNames(walked), said).toEqual(['Root Entry']);
      }
  });

  it('an embedded document with no such link is left as it is: no copy at all for a deck imported here', async () => {
    const plain = document({
      'word/_rels/document.xml.rels': rels(STYLES),
      'word/document.xml': '<w:document/>',
    });
    const parts = {
      [SLIDE_RELS]: rels(LAYOUT, ole('../embeddings/Placeholder_Document.docx', `${REL}/package`)),
      'ppt/embeddings/Placeholder_Document.docx': plain,
    };
    const here = await copied('desktop', parts);
    expect(here.count).toBe(0);
    expect(here.parts.size).toBe(0);
    const phone = await copied('phone', parts);
    expect(phone.count).toBe(0);
    expect(phone.parts.get('ppt/embeddings/Placeholder_Document.docx')?.equals(plain)).toBe(true);
  });
});
