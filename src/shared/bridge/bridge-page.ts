/**
 * Every page a window shows, listed once (U24, from ui1's pages review): BridgePage, pageOf, the preload's PAGE_GROUPS
 * (a Record over BridgePage) and the main process's RendererPage all come from it.
 */
export const PAGES = [
  'index',
  'output',
  'audio',
  'stream',
  'stream-sound',
  'node',
  'pdf',
  'pdf-export',
  'sharpen',
  'display-copy',
  'gallery',
  'zoom',
  'lock',
  'access-list',
  'lower-thirds',
  'tools',
  'slide-editor',
  // Picture in Picture's own window (alpha.28 P8): opened from the top bar.
  'pip',
] as const;

export type BridgePage = (typeof PAGES)[number];

const KNOWN: ReadonlySet<string> = new Set(PAGES);

/** The page a window shows, from its address (its file's name; Vite's root is the operator's), or null. */
export function pageOf(href: string): BridgePage | null {
  let name: string;
  try {
    name = new URL(href).pathname.split('/').pop() ?? '';
  } catch {
    return null;
  }
  const page = name === '' ? 'index' : name.replace(/\.html$/u, '');
  return KNOWN.has(page) ? (page as BridgePage) : null;
}
