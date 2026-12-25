import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * alpha.28: each slide of a checked Quick Look page (quicklook.ts) drawn as a picture in a hidden window of its own
 * (main/pictures/quicklook-window.ts), with no script at all, its page's or Drashti's: the slides are laid out and shown
 * one at a time by style sheets alone, and the window's session loads nothing but files of the preview's own folder.
 */

/** The slides' own size, from the page's style sheet (OfficeImport writes `div.slide, div.loading-slide { width: 960; height: 540;}`). */
export function quickLookSlideSize(html: string): { width: number; height: number } | null {
  // The first of its rules that sizes it (an earlier one only places it: `.slide { position: relative; }`).
  for (const [, rule = ''] of html.matchAll(/\.slide\b[^{]*\{([^}]*)\}/gu)) {
    const width = Number(/(?:^|[;\s])width\s*:\s*([\d.]+)(?:px)?\s*(?:;|$)/u.exec(rule)?.[1]);
    const height = Number(/(?:^|[;\s])height\s*:\s*([\d.]+)(?:px)?\s*(?:;|$)/u.exec(rule)?.[1]);
    if (width > 0 && height > 0) return width <= 20_000 && height <= 20_000 ? { width, height } : null;
  }
  return null;
}

/** Every slide at the window's top left, `zoom` times its own size, hidden; the page's placeholders gone. */
export function quickLookLayout(zoom: number): string {
  return [
    'html,body{margin:0!important;padding:0!important;background:#000!important;overflow:hidden!important}',
    'div.loading-slide{display:none!important}',
    `div.slide{position:absolute!important;top:0!important;left:0!important;margin:0!important;box-shadow:none!important;zoom:${String(zoom)};visibility:hidden}`,
  ].join('');
}

/** Slide `index` (from 0) shown alone. */
export function quickLookShow(index: number): string {
  return `div.slide:nth-child(${String(index + 1)} of div.slide){visibility:visible!important}`;
}

/** Whether the window may load `url`: only a file of the preview's own folder (links in it were refused already). */
export function quickLookMayLoad(url: string, folder: string): boolean {
  let path: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'file:' || parsed.host !== '' || /%2f|%5c/iu.test(parsed.pathname)) return false;
    path = fileURLToPath(parsed);
  } catch {
    return false;
  }
  const inside = relative(resolve(folder), resolve(path));
  return inside !== '' && !inside.startsWith('..') && !inside.startsWith(sep) && !/^[A-Za-z]:/u.test(inside);
}

/** The window's own settings: no script, no preload, sandboxed, drawn off screen, in a session of its own. */
export function quickLookWebPreferences(partition: string): Electron.WebPreferences {
  return {
    javascript: false,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    spellcheck: false,
    devTools: false,
    images: true,
    backgroundThrottling: false,
    offscreen: true,
    partition,
  };
}
