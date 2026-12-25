import { expansionRegistration, type ExpansionArrangementId } from '../arrangements/arrangement-registration';

interface ExpansionTopology {
  readonly main: readonly (readonly [string, string])[];
  readonly top: readonly string[];
  readonly bottom: readonly string[];
}

/** Actual approved grid contacts, with the 116px desk partitioned inside its own host. */
const CONTACTS = {
  'companion-desk': {
    main: [
      ['left', 'middle'],
      ['left', 'right'],
      ['middle', 'right'],
      ['middle', 'side'],
      ['right', 'side'],
      ['right', 'desk'],
      ['side', 'desk'],
      ['side', 'top'],
      ['desk', 'top'],
    ],
    top: ['left', 'middle', 'side'],
    bottom: ['left', 'right', 'desk'],
  },
  'reading-desk': {
    main: [
      ['left', 'middle'],
      ['middle', 'right'],
      ['middle', 'desk'],
      ['right', 'desk'],
    ],
    top: ['left', 'middle', 'right'],
    bottom: ['left', 'middle', 'desk'],
  },
  'media-workbench': {
    main: [
      ['left', 'middle'],
      ['middle', 'side'],
      ['middle', 'desk'],
      ['side', 'right'],
      ['desk', 'right'],
      ['side', 'desk'],
    ],
    top: ['left', 'middle', 'side', 'right'],
    bottom: ['left', 'middle', 'desk', 'right'],
  },
  'laptop-deck': {
    main: [
      ['left', 'middle'],
      ['left', 'right'],
      ['middle', 'right'],
      ['middle', 'side'],
      ['right', 'side'],
      ['right', 'desk'],
      ['side', 'desk'],
    ],
    top: ['left', 'middle'],
    bottom: ['left', 'right', 'desk'],
  },
  'lyrics-desk': {
    main: [
      ['left', 'middle'],
      ['middle', 'right'],
      ['middle', 'desk'],
      ['right', 'desk'],
      ['right', 'top'],
      ['desk', 'top'],
    ],
    top: ['left', 'middle', 'right'],
    bottom: ['left', 'middle', 'desk'],
  },
  'video-watch': {
    main: [
      ['left', 'middle'],
      ['left', 'right'],
      ['middle', 'right'],
      ['middle', 'side'],
      ['right', 'side'],
      ['right', 'desk'],
      ['side', 'desk'],
      ['side', 'top'],
      ['desk', 'top'],
    ],
    top: ['left', 'middle', 'side'],
    bottom: ['left', 'right', 'desk'],
  },
  'stage-cues': {
    main: [
      ['right', 'left'],
      ['desk', 'left'],
      ['right', 'desk'],
      ['left', 'middle'],
      ['middle', 'top'],
    ],
    top: ['right', 'left', 'middle'],
    bottom: ['right', 'left', 'middle'],
  },
  'room-to-read': {
    main: [
      ['left', 'middle'],
      ['middle', 'right'],
      ['middle', 'desk'],
      ['right', 'desk'],
      ['right', 'top'],
      ['desk', 'top'],
    ],
    top: ['left', 'middle', 'right'],
    bottom: ['left', 'middle', 'desk'],
  },
  'cross-desk': {
    main: [
      ['middle', 'left'],
      ['left', 'right'],
      ['left', 'side'],
      ['left', 'desk'],
      ['middle', 'side'],
      ['right', 'desk'],
    ],
    top: ['middle', 'left', 'right'],
    bottom: ['side', 'left', 'desk'],
  },
  'inner-spine': {
    main: [
      ['left', 'top'],
      ['middle', 'top'],
      ['middle', 'right'],
      ['right', 'side'],
      ['right', 'desk'],
      ['side', 'desk'],
    ],
    top: ['left', 'middle', 'right', 'side'],
    bottom: ['left', 'middle', 'right', 'desk'],
  },
  'broadcast-bridge': {
    main: [
      ['left', 'right'],
      ['left', 'middle'],
      ['left', 'desk'],
      ['middle', 'right'],
      ['right', 'side'],
      ['middle', 'side'],
      ['middle', 'desk'],
      ['side', 'desk'],
    ],
    top: ['left', 'right'],
    bottom: ['left', 'desk'],
  },
  'paired-bays': {
    main: [
      ['middle', 'left'],
      ['left', 'top'],
      ['top', 'right'],
      ['top', 'desk'],
      ['right', 'side'],
      ['right', 'desk'],
      ['side', 'desk'],
    ],
    top: ['middle', 'left', 'right', 'side'],
    bottom: ['middle', 'left', 'desk'],
  },
} as const satisfies Record<ExpansionArrangementId, ExpansionTopology>;

/** Only literal top/bottom contacts allow the unchanged two-sided divider; every body/rail pair is strict. */
export function expansionColourTopology(id: unknown): ExpansionTopology {
  const own = CONTACTS[expansionRegistration(id).id];
  return Object.freeze({
    main: Object.freeze(own.main.map((pair) => Object.freeze([...pair] as [string, string]))),
    top: Object.freeze([...own.top]),
    bottom: Object.freeze([...own.bottom]),
  });
}
