import type { LowerThirdStyle30 } from './lower-third-identity-30';

/**
 * The five kinds of lower third, by what each design is (the owner, 25 Dec 2026: "give simple, standard, premium, or
 * something realistic … classify based on the designs"): the templates' headings, the keys that narrow them, and words
 * their search knows. Within a kind the newest and the finest stand first, as the picker shows them. A thing of gold is
 * Premium, a gold edge alone is not; nothing revered is Playful. What a graphics chip may draw is another matter (`tier`).
 */
export interface LowerThirdKind {
  id: 'simple' | 'standard' | 'premium' | 'festive' | 'playful';
  name: string;
  /** What they are, in one short line under the heading. */
  line: string;
  designs: readonly LowerThirdStyle30[];
}

export const LOWER_THIRD_KINDS: readonly LowerThirdKind[] = [
  {
    id: 'simple',
    name: 'Simple',
    line: 'Plain slabs and cards. One short movement, then quite still.',
    designs: [
      'lt30-ST-01', // Black slab, red edge
      'lt30-ST-06', // Gold-rimmed card
      'lt30-ST-05', // Ivory slab, gold top
      'lt30-ST-03', // Black slab, gold edges
      'lt30-ST-02', // White slab, red top
      'lt30-ST-08', // Kirtan block
      'lt30-ST-10', // Two languages
      'lt30-ST-04', // Red tag on a black block
      'lt30-ST-09', // Full-width strip
      'lt30-ST-11', // Notice pill
      'lt30-ST-12', // Website card
    ],
  },
  {
    id: 'standard',
    name: 'Standard',
    line: 'A clear plate with a movement of its own, for every speaker and kirtan.',
    designs: [
      'lt30-NW-10', // Telescope
      'lt30-NW-18', // Column and arms
      'lt30-NW-23', // Tunnel of frames
      'lt30-NW-08', // Opening line
      'lt30-NW-24', // Cube that unrolls
      'lt30-NW-01', // Rolling bar
      'lt30-NW-17', // Full-width wave
      'lt30-NW-07', // Folding screen
      'lt30-NW-06', // Mosaic
      'lt30-NW-05', // Vertical blinds
      'lt30-NW-15', // Music bars
      'lt30-NW-14', // Orbiting cube
      'lt30-NW-02', // Row of cubes
      'lt30-NW-03', // Airport board
      'lt30-NW-09', // Desk calendar
      'lt30-PR-07', // Ivory editorial
      'lt30-MX-07', // Kirtan package
      'lt30-PR-06', // Kirtan doors
      'lt30-PR-12', // Thought card
      'lt30-PR-08', // Language cube
      'lt30-PR-01', // Plate, strip and a turning cube
      'lt30-PR-09', // Date cube
      'lt30-MX-08', // Broadcast stack
      'lt30-PR-04', // Steps in depth
      'lt30-PR-03', // Red pillar
      'lt30-PR-05', // Two-sided card
      'lt30-PR-10', // Two speakers
      'lt30-PR-11', // Notice band
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    line: 'Metal, glass, silk and gold, with depth and light.',
    designs: [
      'lt30-LG-05', // Gold leaf
      'lt30-LG-01', // Liquid chrome
      'lt30-CL-01', // Silk
      'lt30-CL-05', // Carved stone
      'lt30-LG-03', // Circle of light
      'lt30-LG-06', // Brass and steel
      'lt30-LG-02', // Crystal slab
      'lt30-LG-04', // Light drawing
      'lt30-CL-06', // Moving type
      'lt30-CL-02', // Folded paper
      'lt30-CL-03', // Still water
      'lt30-OB-16', // Gold dust
      'lt30-NW-19', // Flying gold letters
      'lt30-NW-12', // Gold frame
      'lt30-NW-13', // Landing ring
      'lt30-OB-08', // Stage curtain
      'lt30-NW-11', // Sheets of glass
      'lt30-RP-01', // Royal blue night
      'lt30-RP-02', // Emerald crest
      'lt30-RP-03', // Maroon and champagne
      'lt30-RP-04', // Ivory, red and gold
      'lt30-RP-05', // Black and rose gold
      'lt30-RP-06', // Purple and gold
      'lt30-RP-07', // White, navy and silver
      'lt30-RP-08', // Teal and copper
      'lt30-CD-01', // Black, gold and red deck
      'lt30-CD-02', // Sapphire deck
      'lt30-CD-03', // Kesari deck
      'lt30-CD-04', // Emerald and ivory deck
      'lt30-CD-05', // Royal and white deck
      'lt30-CD-06', // Black and rose deck
      'lt30-CD-07', // Wine and champagne deck
      'lt30-CD-08', // White, red and navy deck
      'lt30-MX-01', // Royal package
      'lt30-MX-06', // Coin and banner
      'lt30-MX-02', // Gold prism
      'lt30-MX-09', // Event hero
      'lt30-MX-12', // Thought from far away
      'lt30-MX-04', // Gold lines into the distance
      'lt30-MX-05', // Card deck
      'lt30-MX-03', // Red doors
      'lt30-MX-10', // Announcement banner
      'lt30-MX-11', // Two-language duo
      'lt30-PR-02', // Gold cube and a swinging plate
      'lt30-ST-07', // Gold letters with depth
    ],
  },
  {
    id: 'festive',
    name: 'Festive',
    line: 'For utsavs: flowers, lamps, a rangoli, a bell, a kite.',
    designs: [
      'lt30-CL-04', // Petals
      'lt30-OB-02', // Diya
      'lt30-OB-01', // Temple gate
      'lt30-OB-13', // Peacock fan
      'lt30-OB-04', // Rangoli
      'lt30-OB-03', // Flower garland
      'lt30-NW-21', // Opening lotus
      'lt30-OB-10', // Temple bell
      'lt30-OB-15', // Sunrise
      'lt30-OB-05', // Pop-up book: a mandir stands up out of its page
      'lt30-OB-06', // Kite and banner
      'lt30-NW-22', // Unrolling scroll
    ],
  },
  {
    id: 'playful',
    name: 'Playful',
    line: 'For children and for fun: a train, a neon sign, turning gears.',
    designs: [
      'lt30-OB-14', // Little train
      'lt30-OB-11', // Neon sign
      'lt30-OB-12', // Clockwork
      'lt30-OB-17', // Hologram
      'lt30-OB-09', // Rolling ball
      'lt30-OB-18', // Camera shutter
      'lt30-OB-07', // Ring of letters
      'lt30-NW-16', // Twister
      'lt30-NW-20', // Falling letters
      'lt30-NW-04', // Spinning drums
    ],
  },
];

const KIND_OF = new Map<string, LowerThirdKind>(
  LOWER_THIRD_KINDS.flatMap((kind) => kind.designs.map((style) => [style, kind] as const)),
);

/** The kind of the design a lower third is drawn with; the older designs have none. */
export const kindOfStyle = (style: string | undefined): LowerThirdKind | undefined =>
  KIND_OF.get(style ?? '');
