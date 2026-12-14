import type { ArrangementId } from '../../../shared/appearance/arrangements';

export type ArrangementToolPlacement = 'topbar' | 'rail' | 'grid';
export type ArrangementSlidePresentation = 'cards' | 'filmstrip' | 'cues';
export type ArrangementColumn = number | '1fr';

export interface ArrangementGridGeometry {
  readonly id: ArrangementId;
  readonly name: string;
  readonly letter: string;
  readonly words: string;
  readonly columns: readonly ArrangementColumn[];
  readonly areas: readonly string[];
  readonly topHeight: number;
  readonly wallHeight: number;
  readonly barHeight: number;
  readonly firstColumn: number;
  readonly listColumn: number;
  readonly liveArea: 'right' | 'studio' | 'big';
  readonly wallZone: 'left' | 'right';
  readonly tools: ArrangementToolPlacement;
  readonly slides: ArrangementSlidePresentation;
  readonly side: boolean;
  readonly previewMax: number | null;
}

interface ArrangementDefinition {
  readonly name: string;
  readonly letter: string;
  readonly words: string;
  readonly columns: readonly ('1fr' | readonly [number, number])[];
  readonly areas: readonly string[];
  readonly tools: ArrangementToolPlacement;
  readonly slides: ArrangementSlidePresentation;
  readonly liveArea?: 'studio' | 'big';
  readonly preview?: readonly [number, number];
}

const STANDARD_AREAS = ['top top top', 'left middle right', 'wall middle right', 'bar bar bar'];

/** Placement fixtures from BUILD-SPEC 2; these are neither palette nor saved-setting definitions. */
const DEFINITIONS = {
  console: {
    name: 'Console and paper',
    letter: 'A',
    words: 'Tools above the playlists, slides and LIVE.',
    columns: [[224, 258], '1fr', [300, 340]],
    areas: STANDARD_AREAS,
    tools: 'topbar',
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
} satisfies Record<ArrangementId, ArrangementDefinition>;

/** Pure geometry only; shared setting ids and all colour/persistence policy belong to appearance. */
export function arrangementGrid(arrangement: ArrangementId, width: number): ArrangementGridGeometry {
  const definition: ArrangementDefinition = DEFINITIONS[arrangement];
  const fraction = Math.min(1, Math.max(0, ((Number.isFinite(width) ? width : 1024) - 1024) / 256));
  const interpolate = ([narrow, wide]: readonly [number, number]) => narrow + (wide - narrow) * fraction;
  const columns = definition.columns.map((column) => (column === '1fr' ? column : interpolate(column)));
  const firstColumn = columns[0];
  const listColumn = columns[arrangement === 'mirror' ? 2 : 0];
  if (typeof firstColumn !== 'number' || typeof listColumn !== 'number')
    throw new Error('An arrangement needs fixed first and list columns.');
  return {
    id: arrangement,
    name: definition.name,
    letter: definition.letter,
    words: definition.words,
    columns,
    areas: [...definition.areas],
    topHeight: 54,
    wallHeight: 36,
    barHeight: 42,
    firstColumn,
    listColumn,
    liveArea: definition.liveArea ?? 'right',
    wallZone: arrangement === 'mirror' ? 'right' : 'left',
    tools: definition.tools,
    slides: definition.slides,
    side: definition.liveArea !== undefined,
    previewMax: definition.preview ? interpolate(definition.preview) : null,
  };
}

export function arrangementChoices(): readonly ArrangementGridGeometry[] {
  return (Object.keys(DEFINITIONS) as ArrangementId[]).map((id) => arrangementGrid(id, 1024));
}
