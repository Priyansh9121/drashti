import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { type Ran, run as runHelper } from '../../decks/deck-converters';
import { cutText } from '../../../../shared/words/text';
import { SYSTEM_HELPERS } from '../../../system/helper-paths';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): macOS's Quick Look
 * preview of a deck. qlmanage hands the deck to Apple's OfficeImport (.pptx, .ppt) or macOS's own Keynote reader (.key)
 * and writes a page of HTML with its pictures, in a folder of Drashti's own: no app opens, no window shows. It draws
 * what Drashti's own reading cannot (EMF and WMF pictures, decks it cannot read), measured on 10 Dec 2026 at 0.1–2.6 s a
 * deck (reports/import28/import28-plan.md, B). Its output is another program's, so it is checked before anything reads
 * it, and the page drawn from it runs no script and reaches nothing outside its folder.
 */

export interface QuickLookLimits {
  /** How long qlmanage may take. */
  timeoutMs: number;
  /** The most files a preview may hold (Hindi's 7 slides wrote 470). */
  maxFiles: number;
  /** The most bytes all its files may take together. */
  maxBytes: number;
}

export const QUICK_LOOK_LIMITS: QuickLookLimits = {
  timeoutMs: 120_000,
  maxFiles: 10_000,
  maxBytes: 2 * 1024 ** 3,
};

export type QuickLookPreview =
  | {
      ok: true;
      /** The preview's own folder. */
      folder: string;
      /** Its page (Preview.html). */
      page: string;
      /** The slides on the page (each a div of class "slide"); none for a .key's, which is one PDF. */
      slides: number;
      /** The PDFs the page shows as pictures (vector pictures), each once: Chromium draws none, so they are drawn first. */
      vectors: string[];
    }
  | {
      ok: false;
      why: 'cancelled' | 'too-slow' | 'nothing' | 'unsafe' | 'too-big';
      /** For the log only. */
      detail: string;
    };

/** The kinds of file a preview's page may show, by extension. */
const KINDS = new Set(['png', 'jpeg', 'jpg', 'gif', 'tiff', 'pdf', 'css']);
/** The other files qlmanage writes beside them (never read). */
const BESIDE = new Set(['Preview.html', 'PreviewProperties.plist']);
/** A file's name in its own folder: no path, no scheme. */
const OWN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u;

/**
 * The page with no link's address (a slide's words may link to the web: wehi34, 10 Dec 2026). A link is never loaded in
 * the window that draws it (no script, no network, no navigation), and keeps none there all the same.
 */
const withoutLinks = (html: string) => html.replace(/<(a|area)\b[^>]*>/giu, '<$1>');

/** Every file a page loads: in src and href (a link's left out), and in its styles' url(). */
function named(html: string): string[] {
  const out: string[] = [];
  for (const m of withoutLinks(html).matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu))
    out.push(m[1] ?? m[2] ?? m[3] ?? '');
  // Cut at each "url(", never looked for to the page's end from every one: a slide's words may say it thousands of times.
  const styled = html.slice(0, html.lastIndexOf(')') + 1).split(/url\(/iu);
  for (const rest of styled.slice(1)) {
    const end = rest.indexOf(')');
    // One "url(" inside another's brackets names no file of the page's own.
    const name = end < 0 ? 'url(' : rest.slice(0, end).trim();
    out.push(/^(["'])(.*)\1$/su.exec(name)?.[2]?.trim() ?? name);
  }
  return out;
}

const extOf = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

/**
 * Quick Look's preview of `file`, written into `out` (a folder of Drashti's own, empty): asked at a low priority, within
 * a time limit, stopped with `signal`; its files then checked.
 */
export async function quickLookPreview(
  file: string,
  out: string,
  options: {
    signal?: AbortSignal;
    limits?: QuickLookLimits;
    /** Tests: a stand-in for qlmanage. */
    run?: (command: string, args: string[], timeoutMs: number, signal?: AbortSignal) => Promise<Ran>;
  } = {},
): Promise<QuickLookPreview> {
  const limits = options.limits ?? QUICK_LOOK_LIMITS;
  const ran = await (options.run ?? runHelper)(
    SYSTEM_HELPERS.nice,
    ['-n', '10', SYSTEM_HELPERS.qlmanage, '-p', '-o', out, file],
    limits.timeoutMs,
    options.signal,
  );
  if (ran.aborted || options.signal?.aborted) return { ok: false, why: 'cancelled', detail: 'cancelled' };
  if (ran.timedOut)
    return { ok: false, why: 'too-slow', detail: `no preview within ${String(limits.timeoutMs / 1000)} s` };

  const made = (await readdir(out).catch(() => [])).filter((name) => name.endsWith('.qlpreview'));
  if (made.length !== 1 || made[0] === undefined)
    return {
      ok: false,
      why: 'nothing',
      detail: `qlmanage wrote ${String(made.length)} previews (exit ${String(ran.code)})`,
    };
  const folder = join(out, made[0]);
  const where = await realpath(folder).catch(() => null);
  const home = await realpath(out).catch(() => null);
  if (!where || !home || where !== join(home, made[0]) || !(await lstat(folder)).isDirectory())
    return { ok: false, why: 'unsafe', detail: 'the preview is not a folder of its own' };

  // Only plain files of the kinds a page shows, within the limits: no links, no folders.
  const names = await readdir(folder);
  if (names.length > limits.maxFiles)
    return { ok: false, why: 'too-big', detail: `${String(names.length)} files` };
  let bytes = 0;
  for (const name of names) {
    const info = await lstat(join(folder, name));
    if (!info.isFile() || !OWN_NAME.test(name) || (!BESIDE.has(name) && !KINDS.has(extOf(name))))
      return { ok: false, why: 'unsafe', detail: `not a picture, PDF or style sheet: ${name}` };
    bytes += info.size;
    if (bytes > limits.maxBytes)
      return { ok: false, why: 'too-big', detail: `over ${String(limits.maxBytes)} bytes` };
  }
  if (!names.includes('Preview.html')) return { ok: false, why: 'nothing', detail: 'no Preview.html' };
  const page = join(folder, 'Preview.html');
  const html = await readFile(page, 'utf8');

  // Everything the page names is a file of its own folder, of a kind it may show; a script is not.
  const own = new Set(names);
  for (const name of named(html))
    if (!OWN_NAME.test(name) || !own.has(name) || !KINDS.has(extOf(name)))
      return { ok: false, why: 'unsafe', detail: `the page names ${cutText(name, 80)}` };
  // A page's own content policy only narrows Drashti's; a refresh would take it elsewhere.
  if (
    /<\s*(script|iframe|frame|object|embed|base)\b|<\s*meta\b[^>]*http-equiv\s*=\s*["']?\s*refresh/iu.test(
      html,
    )
  )
    return { ok: false, why: 'unsafe', detail: 'the page has a script, frame or redirect' };

  const vectors = [...new Set(named(html).filter((name) => extOf(name) === 'pdf'))];
  const slides = html.match(/<div\s+class="slide"/gu)?.length ?? 0;
  return { ok: true, folder, page, slides, vectors };
}

/** The page's own content policy: pictures, styles and fonts of its folder only, and no script at all. */
const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src file: 'unsafe-inline'; font-src file:">`;

/**
 * The page Drashti draws from a checked preview's (`html`): its content policy first, and each vector picture named as
 * the picture drawn of it (`drawn`: PDF → PNG, in the same folder).
 */
export function quickLookPage(html: string, drawn: ReadonlyMap<string, string>): string {
  const unlinked = withoutLinks(html);
  let page = unlinked.replace(/<head(\s[^>]*)?>/iu, (head) => `${head}${POLICY}`);
  if (page === unlinked) page = `${POLICY}${unlinked}`;
  return page.replace(/\bsrc\s*=\s*"([^"]*)"/giu, (whole, name: string) => {
    const png = drawn.get(name);
    return png === undefined ? whole : `src="${png}"`;
  });
}
