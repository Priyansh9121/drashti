import type { ArrangementId } from '../../../../shared/appearance/arrangements/arrangements';
import type { ApprovedArrangementId } from '../../../../shared/appearance/arrangements/arrangement-registration';
import type { PlaylistLayout } from '../../playlists/panel/playlist-layout-geometry';

export type ArrangementToolPlacement = 'topbar' | 'rail' | 'grid';
export type ArrangementSlidePresentation = 'cards' | 'filmstrip' | 'cues';
export type ArrangementColumn = number | '1fr';
export type ArrangementRow = number | '1fr' | 'auto';

export interface ArrangementGridGeometry {
  readonly id: ArrangementId;
  readonly name: string;
  readonly letter: string;
  readonly words: string;
  readonly columns: readonly ArrangementColumn[];
  readonly rows: readonly ArrangementRow[];
  readonly areas: readonly string[];
  readonly topHeight: number;
  readonly wallHeight: number;
  readonly barHeight: number;
  readonly firstColumn: number;
  readonly listColumn: number;
  readonly liveArea: 'right' | 'studio' | 'big';
  readonly wallZone: 'left' | 'right' | 'middle' | 'side';
  readonly soundArea: 'right' | 'side' | 'desk';
  readonly tools: ArrangementToolPlacement;
  readonly slides: ArrangementSlidePresentation;
  readonly side: boolean;
  readonly previewMax: number | null;
  readonly playlistLayout: PlaylistLayout;
  readonly playlistPreviewWidth: number;
  readonly filmstripLabels: 'labelled' | 'compact';
  readonly livePresentation: 'column' | 'compact' | 'studio' | 'big';
  readonly listIndex: number;
  readonly liveIndex: number;
  readonly sideIndex: number | null;
  readonly railIndex: number | null;
  /** The legacy 400px budget stays exact for A–H; I–P use their explicitly approved narrow grid. */
  readonly flexMinimum: number;
}

interface ArrangementDefinition {
  readonly name: string;
  readonly letter: string;
  readonly words: string;
  readonly columns: readonly ('1fr' | readonly [number, number])[];
  readonly rows?: readonly ArrangementRow[];
  readonly areas: readonly string[];
  readonly tools: ArrangementToolPlacement;
  readonly slides: ArrangementSlidePresentation;
  readonly liveArea?: 'studio' | 'big';
  readonly preview?: readonly [number, number];
  readonly approvedNarrowBudget?: boolean;
  readonly playlistLayout?: PlaylistLayout;
  readonly playlistPreviewWidth?: number;
  readonly filmstripLabels?: 'labelled' | 'compact';
  readonly livePresentation?: 'column' | 'compact' | 'studio' | 'big';
  readonly soundArea?: 'right' | 'side' | 'desk';
}

const STANDARD_AREAS = ['top top top', 'left middle right', 'wall middle right', 'bar bar bar'];

// Exact owner-preapproved layouts-2/ARRANGEMENTS-Q-T.json parent partitions.
const QT_DEFINITIONS = {
  'cross-desk': {
    name: 'Cross desk',
    letter: 'Q',
    words: 'A central reading column between slide/tool and LIVE/Sound bays.',
    columns: [[300, 340], [264, 300], '1fr'],
    rows: [54, '1fr', 148, 80, 36, 42],
    areas: [
      'top top top',
      'middle left right',
      'side left right',
      'side left desk',
      'wall left desk',
      'bar bar bar',
    ],
    tools: 'topbar',
    slides: 'cards',
    soundArea: 'desk',
    preview: [216, 280],
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    approvedNarrowBudget: true,
  },
  'inner-spine': {
    name: 'Inner spine',
    letter: 'R',
    words: 'An internal tool rail separates lists from slides, LIVE and tools.',
    columns: [[224, 258], [58, 58], '1fr', [300, 340], [250, 290]],
    rows: [54, '1fr', 36, 42],
    areas: [
      'top top top top top',
      'left rail middle right side',
      'wall rail middle right side',
      'bar bar bar bar bar',
    ],
    tools: 'rail',
    slides: 'cards',
    soundArea: 'side',
    preview: [268, 308],
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    approvedNarrowBudget: true,
  },
  'broadcast-bridge': {
    name: 'Broadcast bridge',
    letter: 'S',
    words: 'Compact LIVE above a slide/tool workbench and shared Sound foot.',
    columns: [[224, 258], '1fr', [250, 290]],
    rows: [54, 264, '1fr', 80, 36, 42],
    areas: [
      'top top top',
      'left right right',
      'left middle side',
      'left desk desk',
      'wall desk desk',
      'bar bar bar',
    ],
    tools: 'topbar',
    slides: 'cards',
    soundArea: 'desk',
    preview: [176, 176],
    livePresentation: 'compact',
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    approvedNarrowBudget: true,
  },
  'paired-bays': {
    name: 'Paired bays',
    letter: 'T',
    words: 'Slides and reading beside an internal rail and paired LIVE/tool bays.',
    columns: [[224, 258], [250, 288], [58, 58], '1fr', [250, 290]],
    rows: [54, '1fr', 80, 36, 42],
    areas: [
      'top top top top top',
      'middle left rail right side',
      'middle left rail desk desk',
      'wall left rail desk desk',
      'bar bar bar bar bar',
    ],
    tools: 'rail',
    slides: 'cards',
    soundArea: 'desk',
    preview: [216, 280],
    playlistLayout: 'list',
    approvedNarrowBudget: true,
  },
} satisfies Record<string, ArrangementDefinition>;

// Exact approved layouts-2/ARRANGEMENTS-I-P.json geometry; setting IDs/schema stay appearance-owned.
const IP_DEFINITIONS = {
  'companion-desk': {
    playlistLayout: 'grid',
    livePresentation: 'compact',
    name: 'Companion desk',
    letter: 'I',
    words: 'Slides above a compact LIVE preview, with tools beside them.',
    columns: [[236, 270], '1fr', [250, 290], [58, 58]],
    rows: [54, '1fr', 216, 36, 42],
    areas: [
      'top top top top',
      'left middle side rail',
      'left right side rail',
      'wall right side rail',
      'bar bar bar bar',
    ],
    tools: 'rail',
    slides: 'cards',
    preview: [236, 236],
    approvedNarrowBudget: true,
  },
  'reading-desk': {
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    livePresentation: 'compact',
    name: 'Reading desk',
    letter: 'J',
    words: 'A broad reading column beside slides and a compact LIVE preview.',
    columns: [[384, 432], '1fr', [288, 340]],
    rows: [54, '1fr', 36, 42],
    areas: STANDARD_AREAS,
    tools: 'grid',
    slides: 'cards',
    preview: [228, 260],
    approvedNarrowBudget: true,
  },
  'media-workbench': {
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    name: 'Media workbench',
    letter: 'K',
    words: 'Tools and Sound between the slides and the far-right LIVE preview.',
    columns: [[236, 270], '1fr', [250, 290], [300, 340]],
    rows: [54, '1fr', 36, 42],
    areas: ['top top top top', 'left middle side right', 'wall middle side right', 'bar bar bar bar'],
    tools: 'topbar',
    slides: 'cards',
    preview: [268, 308],
    approvedNarrowBudget: true,
  },
  'laptop-deck': {
    playlistLayout: 'grid',
    livePresentation: 'compact',
    name: 'Laptop deck',
    letter: 'L',
    words: 'Wide slides above a compact LIVE and tool deck.',
    columns: [[224, 258], '1fr', [250, 290]],
    rows: [54, '1fr', 200, 36, 42],
    areas: ['top top top', 'left middle middle', 'left right side', 'wall right side', 'bar bar bar'],
    tools: 'topbar',
    slides: 'cards',
    preview: [216, 216],
    approvedNarrowBudget: true,
  },
  'lyrics-desk': {
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    livePresentation: 'compact',
    name: 'Lyrics desk',
    letter: 'M',
    words: 'Two columns of word-first slides beside the LIVE preview.',
    columns: [[236, 270], '1fr', [284, 318], [58, 58]],
    rows: [54, '1fr', 36, 42],
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
    tools: 'rail',
    slides: 'cards',
    preview: [236, 268],
    approvedNarrowBudget: true,
  },
  'video-watch': {
    filmstripLabels: 'compact',
    playlistLayout: 'grid',
    playlistPreviewWidth: 160,
    livePresentation: 'big',
    name: 'Video watch',
    letter: 'N',
    words: 'A slide strip above a large LIVE preview, with tools beside it.',
    columns: [[224, 258], '1fr', [250, 290], [58, 58]],
    rows: [54, 116, '1fr', 36, 42],
    areas: [
      'top top top top',
      'left middle side rail',
      'left right side rail',
      'wall right side rail',
      'bar bar bar bar',
    ],
    tools: 'rail',
    slides: 'filmstrip',
    preview: [460, 600],
    approvedNarrowBudget: true,
  },
  'stage-cues': {
    name: 'Stage cues',
    letter: 'O',
    words: 'LIVE on the left, the reading column in the centre and slide cues on the right.',
    columns: [[300, 340], [280, 320], '1fr', [58, 58]],
    rows: [54, '1fr', 36, 42],
    areas: ['top top top top', 'right left middle rail', 'wall left middle rail', 'bar bar bar bar'],
    tools: 'rail',
    slides: 'cues',
    preview: [268, 308],
    approvedNarrowBudget: true,
  },
  'room-to-read': {
    playlistLayout: 'cards',
    playlistPreviewWidth: 256,
    name: 'Room to read',
    letter: 'P',
    words: 'Wide lists and one column of large slide cards beside LIVE.',
    columns: [[288, 320], '1fr', [312, 360], [58, 58]],
    rows: [54, '1fr', 36, 42],
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
    tools: 'rail',
    slides: 'cards',
    preview: [280, 328],
    approvedNarrowBudget: true,
  },
} satisfies Record<string, ArrangementDefinition>;

/** Placement fixtures from BUILD-SPEC 2; these are neither palette nor saved-setting definitions. */
const DEFINITIONS = {
  console: {
    name: 'Console',
    letter: 'A',
    words: 'Library, workspace and LIVE, with tools down the right.',
    columns: [[232, 280], '1fr', [304, 372], [72, 84]],
    rows: [56, '1fr', 48, 54],
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
    tools: 'rail',
    slides: 'cards',
  },
  night: {
    name: 'Night studio',
    letter: 'B',
    words: 'Tools down the side, beside LIVE.',
    columns: [[224, 258], '1fr', [300, 340], [58, 58]],
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
    tools: 'rail',
    slides: 'cards',
  },
  daylight: {
    name: 'Daylight bands',
    letter: 'C',
    words: 'Tools above LIVE in a compact grid.',
    columns: [[224, 258], '1fr', [300, 340]],
    areas: STANDARD_AREAS,
    tools: 'grid',
    slides: 'cards',
  },
  mirror: {
    name: 'Mirror',
    letter: 'D',
    words: 'LIVE on the left and playlists on the right.',
    columns: [[300, 340], '1fr', [224, 258]],
    areas: ['top top top', 'right middle left', 'wall middle left', 'bar bar bar'],
    tools: 'topbar',
    slides: 'cards',
  },
  'slides-first': {
    livePresentation: 'compact',
    name: 'Slides first',
    letter: 'E',
    words: 'More room for slides, with a compact LIVE preview.',
    columns: [[190, 226], '1fr', [258, 270]],
    areas: STANDARD_AREAS,
    tools: 'topbar',
    slides: 'cards',
    preview: [238, 250],
  },
  studio: {
    name: 'Studio',
    letter: 'F',
    words: 'Preview and LIVE side by side, with tools beside them.',
    columns: [[206, 236], '1fr', [250, 290], [58, 58]],
    areas: [
      'top top top top',
      'left studio side rail',
      'left middle side rail',
      'wall middle side rail',
      'bar bar bar bar',
    ],
    tools: 'rail',
    slides: 'cards',
    liveArea: 'studio',
  },
  'big-live': {
    // Its strip takes N's approved fixed 123×69 cards (BASICS points 4 and 10): the labelled strip had no card box of
    // its own, so its 208×193.75 grid cards scrolled up and down in a 118 px strip under its scrollbar.
    filmstripLabels: 'compact',
    playlistLayout: 'grid',
    name: 'Big LIVE',
    letter: 'G',
    words: 'A large LIVE preview above a strip of slides.',
    columns: [[206, 236], '1fr', [260, 300]],
    areas: ['top top top', 'left big side', 'left middle side', 'wall middle side', 'bar bar bar'],
    tools: 'topbar',
    slides: 'filmstrip',
    liveArea: 'big',
    preview: [470, 600],
  },
  'cue-list': {
    name: 'Cue list',
    letter: 'H',
    words: 'Slides in a list, with their groups and words.',
    columns: [[236, 270], '1fr', [300, 340]],
    areas: STANDARD_AREAS,
    tools: 'topbar',
    slides: 'cues',
  },
  ...IP_DEFINITIONS,
  ...QT_DEFINITIONS,
} satisfies Record<ApprovedArrangementId, ArrangementDefinition>;

/** Pure geometry only; shared setting ids and all colour/persistence policy belong to appearance. */
export function arrangementGrid(arrangement: ArrangementId, width: number): ArrangementGridGeometry {
  const definition: ArrangementDefinition = DEFINITIONS[arrangement];
  const fraction = Math.min(1, Math.max(0, ((Number.isFinite(width) ? width : 1024) - 1024) / 256));
  const interpolate = ([narrow, wide]: readonly [number, number]) => narrow + (wide - narrow) * fraction;
  const columns = definition.columns.map((column) => (column === '1fr' ? column : interpolate(column)));
  const indexOf = (area: string) => {
    for (const row of definition.areas) {
      const index = row.split(' ').indexOf(area);
      if (index >= 0) return index;
    }
    return null;
  };
  const listIndex = indexOf('left');
  const liveIndex = indexOf(definition.liveArea ?? 'right');
  const sideIndex = indexOf('side');
  const railIndex = indexOf('rail');
  const wallRow = definition.areas.findIndex((row) => row.split(' ').includes('wall'));
  const wallIndex = definition.areas[wallRow]?.split(' ').indexOf('wall') ?? -1;
  const wallZone = definition.areas[wallRow - 1]?.split(' ')[wallIndex];
  if (wallZone !== 'left' && wallZone !== 'right' && wallZone !== 'middle' && wallZone !== 'side')
    throw new Error('Wallpaper needs its actual adjoining region ground.');
  if (listIndex === null || liveIndex === null) throw new Error('An arrangement needs list and LIVE areas.');
  const firstColumn = columns[0];
  const listColumn = columns[listIndex];
  if (typeof firstColumn !== 'number' || typeof listColumn !== 'number')
    throw new Error('An arrangement needs fixed first and list columns.');
  return {
    id: arrangement,
    name: definition.name,
    letter: definition.letter,
    words: definition.words,
    columns,
    rows: definition.rows ?? [54, ...(sideIndex === null ? [] : ['auto' as const]), '1fr', 36, 42],
    areas: [...definition.areas],
    topHeight: arrangement === 'console' ? 56 : 54,
    wallHeight: arrangement === 'console' ? 48 : 36,
    barHeight: arrangement === 'console' ? 54 : 42,
    firstColumn,
    listColumn,
    liveArea: definition.liveArea ?? 'right',
    wallZone,
    soundArea: definition.soundArea ?? (sideIndex === null ? 'right' : 'side'),
    tools: definition.tools,
    slides: definition.slides,
    side: sideIndex !== null,
    previewMax: definition.preview ? interpolate(definition.preview) : null,
    playlistLayout: definition.playlistLayout ?? 'list',
    playlistPreviewWidth: definition.playlistPreviewWidth ?? 208,
    filmstripLabels: definition.filmstripLabels ?? 'labelled',
    livePresentation: definition.livePresentation ?? definition.liveArea ?? 'column',
    listIndex,
    liveIndex,
    sideIndex,
    railIndex,
    flexMinimum: definition.approvedNarrowBudget
      ? 1024 - definition.columns.reduce<number>((sum, column) => sum + (column === '1fr' ? 0 : column[0]), 0)
      : 400,
  };
}

export function arrangementChoices(): readonly ArrangementGridGeometry[] {
  return (Object.keys(DEFINITIONS) as ArrangementId[]).map((id) => arrangementGrid(id, 1024));
}
