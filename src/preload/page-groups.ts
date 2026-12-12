import type { BridgePage } from '../shared/bridge-page';
export { pageOf } from '../shared/bridge-page';
export type { BridgePage } from '../shared/bridge-page';
import type { DrashtiBridge } from '../shared/bridge';
import { bridgeMethodAllowed } from '../shared/ipc-policy';

/*
 * Which of the bridge's groups each window's page gets (Sessions 31–36, ARCH-7): only those its own code
 * uses. src/main/release-checks/page-groups.test.ts walks each page's code from its entry and checks this
 * table against what it uses, both ways. The main process still checks every request as before: this is
 * defence in depth, so a page that something got into reaches no more than its own.
 */

export type BridgeGroup = keyof DrashtiBridge;

export const PAGE_GROUPS: Record<BridgePage, readonly BridgeGroup[]> = {
  // The operator window: everything but the node's window, the PDF window and the sharpening window.
  index: [
    // The stop and the countdown (Session 54), over either mode.
    'access',
    'app',
    'appearance',
    'audio',
    'backups',
    'calendar',
    'captions',
    // The chat with paired phones (alpha.23): its section under LIVE, and the Chat QR in Phones.
    'chat',
    // Caption words (alpha.22, cap-glossary): File › Live Captions… › Caption Words…, Pro Mode.
    'captionWords',
    // Words left out of captions (alpha.24, QA24-CAPCLEAN-1): File › Live Captions… › Words Left Out…, Pro Mode.
    'captionClean',
    'videoCaptions',
    'drop',
    'engine',
    'events',
    'files',
    // The Sabha flow panel (alpha.23, QA23-FLOW-1): the running order's PDF, read, and Now.
    'flow',
    'guides',
    'kirtans',
    'library',
    'links',
    'lowerThirds',
    // The Drashti Manual (x37, Session 60).
    'manual',
    // Help › Report a Problem… (x49).
    'report',
    'media',
    'messages',
    'midi',
    // Help › Caption and Translation Models… (alpha.22, cap-pack).
    'modelPacks',
    'music',
    'network',
    'wifiJoin',
    'nodes',
    // The opening as Drashti starts, and File › Opening… (Session 55).
    'opening',
    'osc',
    'output',
    'pip',
    'playlists',
    // Ready? and the quick bar (Session 55, Part 8).
    'quickBar',
    'ready',
    'screens',
    // Audience and Stage (Session 50).
    'screenSwitches',
    'setup',
    'shastra',
    // The slide editor's window (Session 55, Part 17a): opened from here, its saves come back here for Undo.
    'slideEditor',
    // Audio's Music steps aside, a file's Even loudness, Trim black and silence (Session 55, Part 7).
    'sound',
    'stageLayouts',
    'stream',
    'timers',
    'tools',
    'updates',
    'videoInputs',
    'wirelessCameras',
    // The wallpapers (Session 55, Part 6).
    'wallpapers',
    // Scheduling on YouTube (x31): Stream settings and the Stream panel.
    'youtube',
    'zoom',
  ],
  // The hall's screens (a video input up now, Session 50: whether this computer has it, and how it stands).
  output: ['app', 'engine', 'media', 'output', 'videoInputs', 'wirelessCameras'],
  // The audio player.
  audio: ['audio', 'engine', 'media'],
  // The stream's picture.
  stream: ['app', 'engine', 'media', 'output', 'stream', 'videoInputs', 'wirelessCameras'],
  // The stream's sound (alpha.22, Codex x86): its input, mix, captions' tap and the encoder's sound; the show's state
  // and its own sounds' files, a cue's readiness, the test clock and its page's context and reports; its own
  // faults for the log (app.renderError only, N11).
  'stream-sound': ['app', 'engine', 'media', 'output', 'stream'],
  // A node's own window, including its explicitly enabled shared show view. Main-only changes have no node handlers.
  // Its code reaches the panels' "What is this?" (ui/Panel's SectionTitle beside it), whose Open the manual asks the
  // manual (x37; the guides until then), though no panel of its own has a "?".
  node: ['app', 'engine', 'manual', 'media', 'node', 'output', 'report', 'videoInputs', 'wirelessCameras'],
  // A deck's PDF made into pictures.
  pdf: ['pictures'],
  'pdf-export': ['engine', 'media', 'output', 'pdfExport'],
  // Pictures' sharpened copies.
  sharpen: ['sharpen'],
  // Pictures' display copies (alpha.22): a hidden worker of their own, with its own page (QA22-L8-2).
  'display-copy': ['displayCopies'],
  // The component gallery (Diagnostics).
  // Its panels' "What is this?" asks the manual (x37; the guides until then).
  gallery: ['app', 'manual'],
  // The window for Zoom (Session 48): the stream's picture only.
  zoom: ['app', 'zoom'],
  // The lock screen (Session 54), before this computer is let in: nothing of the show.
  lock: ['access', 'app'],
  // The Access List (Session 54, E4): the owner's window onto the access list.
  'access-list': ['accessList', 'app'],
  // The small window a message or a timer is written in (alpha.28 P11): the messages and timers, what is up, and its
  // own scoped commands (tools). Its forms' code reaches the operator's actions and the library's looks (library,
  // media, playlists, screenSwitches, screens); the main process refuses their changes from here. No calendar, quick
  // bar, manual or stream since its tool moved to the side.
  tools: [
    'app',
    'engine',
    'library',
    'media',
    'messages',
    'playlists',
    'screenSwitches',
    'screens',
    'timers',
    'tools',
  ],
  // The Lower Thirds studio (Session 55, Part 16): the lower thirds, and what is up (the engine's state, read only).
  // Since alpha.22 its preview draws the hall's wallpaper as the screens do (render/WallpaperView.tsx), whose pictures'
  // code reaches the library's looks (media) and a picture's file arriving again (output), as the slide editor's
  // does; the main process refuses their changes from here (only the operator window's).
  'lower-thirds': ['app', 'engine', 'lowerThirds', 'media', 'output'],
  // Picture in Picture's own window (alpha.28 P8, from the top bar): the show (what is up), the cameras and Media's
  // pictures and videos to choose from (read only), the remembered place of the next box, and the box's four engine
  // commands through tools.command (shared/tool-windows.ts). Nothing of Messages, Timers or the quick bar.
  pip: ['app', 'engine', 'library', 'pip', 'tools', 'videoInputs'],
  // The slide editor's window (Session 55, Part 17a): a presentation's slides read and saved, the library's pictures,
  // videos and sounds to put on them (and their looks), the screens (their safe areas), video inputs, timers, and what
  // is up; a picture's file arriving again (output, as every page drawing slides). The video inputs' store reaches the
  // operator's actions (playlists, screenSwitches): the main process refuses their changes from here.
  'slide-editor': [
    'app',
    'engine',
    'files',
    'library',
    'media',
    'output',
    'playlists',
    'screenSwitches',
    'screens',
    'slideEditor',
    'timers',
    'videoInputs',
    'wirelessCameras',
  ],
};

/** The page's own groups of the bridge: nothing for a page that is not one of Drashti's. */
export function bridgeFor<T extends object>(bridge: T, page: BridgePage | null): Partial<T> {
  if (page === null) return {};
  const groups = new Set<string>(PAGE_GROUPS[page]);
  const narrow = (value: unknown, path: string): unknown => {
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).flatMap(([name, method]) => {
        const key = `${path}.${name}`;
        if (method !== null && typeof method === 'object') return [[name, narrow(method, key)]];
        return bridgeMethodAllowed(page, key) ? [[name, method]] : [];
      }),
    );
  };
  return Object.fromEntries(
    Object.entries(bridge)
      .filter(([group]) => groups.has(group))
      .map(([group, value]) => [group, narrow(value, group)]),
  ) as Partial<T>;
}
