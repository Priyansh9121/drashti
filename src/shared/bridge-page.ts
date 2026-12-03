export type BridgePage =
  | 'index'
  | 'output'
  | 'audio'
  | 'stream'
  | 'stream-sound'
  | 'node'
  | 'pdf'
  | 'pdf-export'
  | 'sharpen'
  | 'display-copy'
  | 'gallery'
  | 'zoom'
  | 'lock'
  | 'access-list'
  | 'lower-thirds'
  | 'slide-editor';

const PAGES: Record<BridgePage, true> = {
  index: true,
  output: true,
  audio: true,
  stream: true,
  'stream-sound': true,
  node: true,
  pdf: true,
  'pdf-export': true,
  sharpen: true,
  'display-copy': true,
  gallery: true,
  zoom: true,
  lock: true,
  'access-list': true,
  'lower-thirds': true,
  'slide-editor': true,
};

/** The page a window shows, from its address (its file's name; Vite's root is the operator's), or null. */
export function pageOf(href: string): BridgePage | null {
  let name: string;
  try {
    name = new URL(href).pathname.split('/').pop() ?? '';
  } catch {
    return null;
  }
  const page = name === '' ? 'index' : name.replace(/\.html$/u, '');
  return Object.hasOwn(PAGES, page) ? (page as BridgePage) : null;
}
