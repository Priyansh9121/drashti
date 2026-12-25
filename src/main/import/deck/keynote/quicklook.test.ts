import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Ran } from '../../decks/deck-converters';
import { QUICK_LOOK_LIMITS, quickLookPage, quickLookPreview } from './quicklook';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): macOS's Quick Look
 * preview of a deck (qlmanage, Apple's OfficeImport), for the pictures Drashti's own reading cannot draw, with no app
 * opened. Its output is another program's, so it is checked before anything reads it: only files of its own folder,
 * of known kinds, within size limits; the page drawn has no scripts and reaches nothing outside its folder.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const folder = () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-quicklook-'));
  roots.push(root);
  return root;
};

const PAGE = `<!DOCTYPE html><html><head><title>Placeholder</title><link rel="stylesheet" href="Attachment3.css"></head><body>
<div class="slide" style="width:960px;height:540px"><img src="Attachment1.png"></div>
<div class="slide" style="width:960px;height:540px"><img src="Attachment2.pdf"><img src="Attachment2.pdf"></div>
</body></html>`;

/** What qlmanage writes for `deck`: its preview's folder in `out`, from `files` (name → contents). */
function writePreview(out: string, deck: string, files: Record<string, string>): string {
  const preview = join(out, `${deck}.qlpreview`);
  mkdirSync(preview, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(preview, name), body);
  return preview;
}

/** A stand-in for qlmanage: what it was asked, and what it does. */
function standIn(does: (args: string[]) => Partial<Ran>) {
  const asked: { command: string; args: string[] }[] = [];
  const run = (command: string, args: string[]): Promise<Ran> => {
    asked.push({ command, args });
    return Promise.resolve({
      code: 0,
      stdout: '',
      stderr: '',
      timedOut: false,
      aborted: false,
      ...does(args),
    });
  };
  return { asked, run };
}

const GOOD = {
  'Preview.html': PAGE,
  'Attachment1.png': 'png',
  'Attachment2.pdf': 'pdf',
  'Attachment3.css': 'p{}',
};

describe('Quick Look’s preview of a deck', () => {
  it('is looked through at once whatever a slide’s words are (alpha.31)', async () => {
    const out = folder();
    // A slide that says "url(" thousands of times: each was read to the page's end, and Main heard no Next meanwhile.
    for (const [words, answer] of [
      ['url('.repeat(20_000), { ok: true }],
      [`${'url('.repeat(20_000)})`, { why: 'unsafe' }],
      [`url(${' '.repeat(20_000)}x`, { ok: true }],
    ] as const) {
      const page = PAGE.replace('</body>', `${words}</body>`);
      const { run } = standIn((args) => {
        writePreview(args.at(-2) ?? '', 'Placeholder deck.pptx', { ...GOOD, 'Preview.html': page });
        return {};
      });
      const from = performance.now();
      const seen = await quickLookPreview('/placeholder/Placeholder deck.pptx', out, { run });
      expect(seen).toMatchObject(answer);
      expect(performance.now() - from).toBeLessThan(1000);
    }
  });

  it('asks qlmanage, at a low priority, for the deck’s preview in a folder of Drashti’s own', async () => {
    const out = folder();
    const qlmanage = standIn((args) => {
      writePreview(args.at(-2) ?? '', 'Placeholder deck.pptx', GOOD);
      return {};
    });
    const preview = await quickLookPreview('/placeholder/Placeholder deck.pptx', out, { run: qlmanage.run });
    expect(qlmanage.asked).toEqual([
      {
        command: '/usr/bin/nice',
        args: ['-n', '10', '/usr/bin/qlmanage', '-p', '-o', out, '/placeholder/Placeholder deck.pptx'],
      },
    ]);
    expect(preview).toMatchObject({ ok: true, slides: 2, vectors: ['Attachment2.pdf'] });
    // As qlmanage writes a page's character set (a .key's, 10 Dec 2026): read as it is.
    const typed = PAGE.replace(
      '<head>',
      '<head><meta http-equiv="Content-type" content="text/html; charset=UTF-8">',
    );
    const again = standIn((args) => {
      writePreview(args.at(-2) ?? '', 'Placeholder deck.key', { ...GOOD, 'Preview.html': typed });
      return {};
    });
    expect(await quickLookPreview('/p/Placeholder deck.key', folder(), { run: again.run })).toMatchObject({
      ok: true,
    });
    if (preview.ok) expect(readFileSync(preview.page, 'utf8')).toBe(PAGE);
  });

  it('says why there is none: cancelled, too slow, or nothing written', async () => {
    const out = folder();
    const limits = { ...QUICK_LOOK_LIMITS, timeoutMs: 5 };
    const cancelled = standIn(() => ({ code: null, aborted: true }));
    expect(await quickLookPreview('/p/d.pptx', out, { run: cancelled.run })).toMatchObject({
      ok: false,
      why: 'cancelled',
    });
    const slow = standIn(() => ({ code: null, timedOut: true }));
    expect(await quickLookPreview('/p/d.pptx', out, { run: slow.run, limits })).toMatchObject({
      ok: false,
      why: 'too-slow',
    });
    const nothing = standIn(() => ({}));
    expect(await quickLookPreview('/p/d.pptx', out, { run: nothing.run })).toMatchObject({
      ok: false,
      why: 'nothing',
    });
  });

  it('reads nothing that reaches outside its folder, or is not a picture, a PDF or a style sheet', async () => {
    const outside = (page: string, files: Record<string, string> = {}) => {
      const out = folder();
      const qlmanage = standIn((args) => {
        writePreview(args.at(-2) ?? '', 'd.pptx', { ...GOOD, ...files, 'Preview.html': page });
        return {};
      });
      return quickLookPreview('/p/d.pptx', out, { run: qlmanage.run });
    };
    for (const page of [
      PAGE.replace('Attachment1.png', '../Attachment1.png'),
      PAGE.replace('Attachment1.png', '/etc/hosts'),
      PAGE.replace('Attachment1.png', 'https://example.invalid/a.png'),
      PAGE.replace('Attachment1.png', 'file:///etc/hosts'),
      PAGE.replace('Attachment1.png', 'Attachment9.png'),
      PAGE.replace('<body>', '<body><script src="Attachment4.js"></script>'),
      PAGE.replace('<body>', '<body><script>1</script>'),
      PAGE.replace('<head>', '<head><meta http-equiv="refresh" content="0; url=Attachment1.png">'),
      PAGE.replace('<body>', '<body><iframe src="Attachment1.png"></iframe>'),
      PAGE.replace('<body>', '<body style="background:url(https://example.invalid/b.png)">'),
      PAGE.replace('<body>', '<body style="background:url(Attachment1.png url(Attachment1.png)">'),
    ])
      expect(await outside(page), page).toMatchObject({ ok: false, why: 'unsafe' });
    // A file of another kind beside them is refused by itself, whatever the page says (and nothing else is).
    expect(await outside(PAGE, { 'Attachment4.js': 'x' })).toMatchObject({ ok: false, why: 'unsafe' });
    expect(await outside(PAGE)).toMatchObject({ ok: true });
  });

  // The built app's check (wehi34, 10 Dec): a slide's words link to a web page. A link is never loaded (no script, no
  // network, no navigation), so the deck is read; the page Drashti draws keeps no link's address all the same.
  it('reads a deck whose words link to the web, and draws its page with no link’s address', async () => {
    const linked = PAGE.replace(
      '<img src="Attachment1.png">',
      '<img src="Attachment1.png"><p><a href="https://example.invalid/journal" class="x">Placeholder journal</a> <A HREF=\'mailto:x@example.invalid\'>mail</A></p>',
    );
    const qlmanage = standIn((args) => {
      writePreview(args.at(-2) ?? '', 'd.pptx', { ...GOOD, 'Preview.html': linked });
      return {};
    });
    expect(await quickLookPreview('/p/d.pptx', folder(), { run: qlmanage.run })).toMatchObject({
      ok: true,
      slides: 2,
    });
    const page = quickLookPage(linked, new Map());
    expect(page).not.toMatch(/example\.invalid/u);
    expect(page).toContain('Placeholder journal');
    expect(page).toContain('href="Attachment3.css"');
  });

  // Windows makes no link without an administrator's rights; Quick Look is a Mac's.
  it.skipIf(process.platform === 'win32')('reads no link, even to a file of its own kinds', async () => {
    const qlmanage = standIn((args) => {
      const preview = writePreview(args.at(-2) ?? '', 'd.pptx', GOOD);
      symlinkSync('/etc/hosts', join(preview, 'Attachment5.png'));
      return {};
    });
    expect(await quickLookPreview('/p/d.pptx', folder(), { run: qlmanage.run })).toMatchObject({
      ok: false,
      why: 'unsafe',
    });
  });

  it('reads nothing too big, and no more files than a deck has', async () => {
    const big = folder();
    const roomy = standIn((args) => {
      writePreview(args.at(-2) ?? '', 'd.pptx', GOOD);
      return {};
    });
    const tight = { ...QUICK_LOOK_LIMITS, maxBytes: 10 };
    expect(await quickLookPreview('/p/d.pptx', big, { run: roomy.run, limits: tight })).toMatchObject({
      ok: false,
      why: 'too-big',
    });
    const few = { ...QUICK_LOOK_LIMITS, maxFiles: 2 };
    expect(await quickLookPreview('/p/d.pptx', folder(), { run: roomy.run, limits: few })).toMatchObject({
      ok: false,
      why: 'too-big',
    });
  });
});

describe('the page Drashti draws from it', () => {
  it('runs no script and reaches only its own folder (a strict CSP), with the vector pictures drawn first', () => {
    const page = quickLookPage(PAGE, new Map([['Attachment2.pdf', 'Attachment2.pdf.png']]));
    expect(page).toContain(
      `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src file: 'unsafe-inline'; font-src file:">`,
    );
    expect(page).not.toContain('src="Attachment2.pdf"');
    expect(page.match(/src="Attachment2\.pdf\.png"/gu)).toHaveLength(2);
    expect(page).toContain('src="Attachment1.png"');
  });
});
