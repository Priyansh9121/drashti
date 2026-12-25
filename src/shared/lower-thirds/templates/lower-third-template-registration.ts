import type { LowerThirdTier } from '../designs/lower-third-choreographies';

type Row<S extends string = string> = readonly [
  style: S,
  name: string,
  tier: LowerThirdTier,
  inMs?: number,
  outMs?: number,
  previous?: string,
];

/**
 * The 200 reviewed templates (alpha.29), one a line: its style, its name, its tier, how long a motion of its own takes
 * in and out (ms; none, or 0: the still fade they share), and what it was called before its renaming, which an older
 * file may name. Membership alone does not register a schema, gallery entry or renderer; never accept an lt29 prefix.
 */
const SOURCE = [
  ['open-interval', 'Open interval', 'standard', 0, 0, 'jali-window'],
  ['brass-corner', 'Recessed corner', 'standard'],
  ['broken-canopy', 'Broken canopy', 'standard', 0, 0, 'toran-header'],
  ['three-axis-fields', 'Three-axis fields', 'standard', 0, 0, 'ledger-index'],
  ['overlapping-planes', 'Overlapping planes', 'standard', 0, 0, 'folded-letter'],
  ['offset-load', 'Offset load', 'standard', 0, 0, 'diya-plinth'],
  ['perforated-seam', 'Perforated seam', 'standard', 0, 0, 'ticket-notch'],
  ['descending-platforms', 'Descending platforms', 'standard', 0, 0, 'stepped-ghat'],
  ['twin-compression', 'Twin compression', 'standard', 0, 0, 'scroll-clasp'],
  ['suspended-lintel', 'Suspended lintel', 'standard', 0, 0, 'temple-plaque'],
  ['woven-label', 'Interlaced margin', 'standard'],
  ['open-annulus', 'Open annulus', 'standard', 0, 0, 'halo-name'],
  ['path-marker', 'Branched route', 'standard'],
  ['chapter-block', 'Cut headline', 'standard'],
  ['railway-signal', 'Three pauses', 'standard'],
  ['courtyard', 'Offset enclosure', 'standard'],
  ['binding-axis', 'Binding axis', 'standard', 0, 0, 'book-spine'],
  ['compression-joint', 'Compression joint', 'standard', 0, 0, 'seal-stamp'],
  ['arch-caption', 'Shallow span', 'standard'],
  ['bridge-name', 'Tension bridge', 'standard'],
  ['two-step-callout', 'Double elbow', 'standard'],
  ['newspaper-credit', 'Column cut', 'standard'],
  ['mountain-base', 'Notched footing', 'standard'],
  ['parallel-ligature', 'Parallel ligature', 'standard', 0, 0, 'leaf-ligature'],
  ['corner-rivet', 'Interrupted corners', 'standard'],
  ['point-ruler', 'Measured cap', 'standard'],
  ['open-bracket', 'Four unequal corners', 'standard'],
  ['quarter-field', 'Quarter field', 'standard', 0, 0, 'sun-step'],
  ['stanza-stack', 'Counter-step stanza', 'standard'],
  ['paper-tab', 'Threaded plane', 'standard'],
  ['orthogonal-weave', 'Orthogonal weave', 'pro', 760, 460, 'rangoli-cross'],
  ['eccentric-bracket-field', 'Eccentric bracket field', 'pro', 840, 460, 'mandala-orbit'],
  ['unequal-impressions', 'Unequal impressions', 'pro', 900, 520, 'kumkum-mark'],
  ['interrupted-edge', 'Interrupted edge', 'pro', 800, 460, 'haldi-border'],
  ['irregular-backplane', 'Irregular backplane', 'pro', 880, 520, 'ink-wash'],
  ['brush-underline', 'Tapered footer', 'pro', 760, 460],
  ['silk-sash', 'Crossed strips', 'pro', 860, 520],
  ['brass-inlay', 'Rectilinear labyrinth', 'pro', 900, 520],
  ['asymmetric-shutters', 'Asymmetric shutters', 'pro', 800, 460, 'jali-shutter'],
  ['woven-grid', 'Broken grid', 'pro', 780, 460],
  ['nested-offset-cut', 'Nested offset cut', 'pro', 840, 460, 'peacock-eye'],
  ['cantilever-cradle', 'Cantilever cradle', 'pro', 900, 520, 'lotus-cup'],
  ['stepped-capture', 'Stepped capture', 'pro', 800, 460, 'bell-clasp'],
  ['spiral-rectangular-route', 'Spiral rectangular route', 'pro', 880, 520, 'conch-crest'],
  ['archway-panel', 'Nested open portals', 'pro', 860, 520],
  ['river-ripple', 'Diverging courses', 'pro', 880, 520],
  ['interrupted-point-rail', 'Interrupted point rail', 'pro', 760, 460, 'rosary-line'],
  ['unequal-sectors', 'Unequal sectors', 'pro', 780, 460, 'petal-quadrant'],
  ['mosaic-step', 'Offset tiles', 'pro', 820, 460],
  ['sandalwood-grain', 'Angular strata', 'pro', 860, 520],
  ['faceted-name', 'Cut backplane', 'pro', 900, 520],
  ['top-right-fields', 'Top-right fields', 'pro', 760, 460, 'offset-ledger'],
  ['interlock-bars', 'Interlocking beams', 'pro', 800, 460],
  ['counterpoint-dots', 'Unequal point field', 'pro', 820, 460],
  ['binding-thread', 'Continuous seam', 'pro', 860, 520],
  ['orbit-notch', 'Offset curve notch', 'pro', 780, 460],
  ['light-gap', 'Split light well', 'pro', 760, 460],
  ['hinge-fold', 'Pinched hinge', 'pro', 860, 520],
  ['carved-frame', 'Recessed channels', 'pro', 900, 520],
  ['looped-ribbon', 'Open strip loop', 'pro', 880, 520],
  ['cut-paper-window', 'Sliding aperture', 'pro', 800, 460],
  ['stepped-reservoir', 'Stepped reservoir', 'pro', 880, 520, 'inkwell-pour'],
  ['pressed-field', 'Pressed field', 'pro', 780, 460, 'letterpress-block'],
  ['score-bracket', 'Suspended measure', 'pro', 900, 520],
  ['horizon-stack', 'Displaced horizons', 'pro', 860, 520],
  ['prism-rail', 'Split wedge rail', 'pro', 760, 460],
  ['tile-turn', 'Unequal tile gate', 'pro', 820, 460],
  ['woven-corner', 'Double corner weave', 'pro', 760, 460],
  ['spoke-fan', 'Divergent rails', 'pro', 900, 520],
  ['contour-paper', 'Contour offset', 'pro', 860, 520],
  ['brass-sculpture', 'Spatial beam knot', 'max', 900, 520],
  ['glass-prism', 'Refractive corridor', 'max', 780, 460],
  ['folded-monolith', 'Hollow folded volume', 'max', 900, 520],
  ['captured-offset-arcs', 'Captured offset arcs', 'max', 840, 460, 'orbital-diya'],
  ['converging-filament-field', 'Converging filament field', 'max', 760, 460, 'particle-quill'],
  ['silk-canopy', 'Tensioned surface bridge', 'max', 860, 520],
  ['three-plane-perforation', 'Three-plane perforation', 'max', 900, 520, 'illuminated-jali'],
  ['twisted-vane-aperture', 'Twisted vane aperture', 'max', 780, 460, 'petal-vortex'],
  ['stepped-laminae', 'Stepped laminae', 'max', 900, 520, 'gold-leaf-rise'],
  ['crystal-plinth', 'Asymmetric crystal footing', 'max', 760, 460],
  ['paper-sculpture', 'Fold-through chamber', 'max', 860, 520],
  ['sand-etch', 'Rectangular trench volume', 'max', 900, 520],
  ['water-caustic', 'Refracted channel', 'max', 880, 520],
  ['ribbon-helix', 'Double helical passage', 'max', 860, 520],
  ['bead-lattice', 'Suspended point lattice', 'max', 760, 460],
  ['stepped-offset-frames', 'Stepped offset frames', 'max', 900, 520, 'mandala-depth'],
  ['ceramic-wave', 'Ribbed tangent surface', 'max', 840, 460],
  ['suspended-cut-planes', 'Suspended cut planes', 'max', 860, 520, 'floating-toran'],
  ['copper-wire', 'Bent wire chamber', 'max', 800, 460],
  ['arch-extrusion', 'Open portal cube', 'max', 900, 520],
  ['triangular-void-bridge', 'Triangular void bridge', 'max', 780, 460, 'lotus-fold'],
  ['opal-cut', 'Clipped solid channel', 'max', 900, 520],
  ['volumetric-page', 'Cantilever lamina stack', 'max', 860, 520],
  ['prism-interlock', 'Offset crossing solids', 'max', 800, 460],
  ['embossed-clasp', 'Raised unequal collars', 'max', 900, 520],
  ['tension-filament-route', 'Tension filament route', 'max', 880, 520, 'star-thread'],
  ['terraced-cut-volume', 'Terraced cut volume', 'max', 900, 520, 'rangoli-topography'],
  ['bronze-orbit', 'Captured spatial loop', 'max', 840, 460],
  ['offset-suspended-volume', 'Offset suspended volume', 'max', 900, 520, 'lantern-panel'],
  ['pleated-open-planes', 'Pleated open planes', 'max', 860, 520, 'peacock-fold'],
  ['p-continuous-floor', 'Continuous floor', 'pro', 760, 460],
  ['p-bottom-caption', 'Bottom caption well', 'pro', 900, 520],
  ['p-dogleg-join', 'Dogleg join', 'pro', 880, 520],
  ['p-wide-kicker', 'Wide kicker rail', 'pro', 780, 460],
  ['p-central-pier', 'Central pier', 'pro', 800, 460],
  ['p-returning-baseline', 'Returning baseline', 'pro', 860, 520],
  ['p-open-centre', 'Open centre', 'pro', 780, 460],
  ['p-two-height-floor', 'Two-height floor', 'pro', 900, 520],
  ['p-corner-caption', 'Corner caption field', 'pro', 760, 460],
  ['p-centred-subscript', 'Centred subscript', 'pro', 840, 460],
  ['p-horizontal-slot', 'Horizontal slot', 'pro', 780, 460],
  ['p-interior-bridge', 'Interior bridge', 'pro', 760, 460],
  ['p-counterweight-column', 'Counterweight column', 'pro', 900, 520],
  ['p-suspended-tag', 'Suspended tag', 'pro', 820, 460],
  ['p-triple-intersection', 'Triple intersection', 'pro', 800, 460],
  ['p-folded-baseline', 'Folded baseline', 'pro', 860, 520],
  ['p-offset-fullwidth', 'Offset full-width field', 'pro', 780, 460],
  ['p-tall-inset', 'Tall inset field', 'pro', 860, 520],
  ['p-lower-crossing', 'Lower crossing', 'pro', 760, 460],
  ['p-top-caption-lane', 'Top caption lane', 'pro', 800, 460],
  ['p-depthless-fold', 'Depthless fold', 'pro', 860, 520],
  ['p-long-short-long', 'Long short long', 'pro', 840, 460],
  ['p-low-central-notch', 'Low central notch', 'pro', 900, 520],
  ['p-sidecar-above', 'Sidecar above', 'pro', 760, 460],
  ['p-cross-field-rule', 'Cross-field rule', 'pro', 800, 460],
  ['p-recessed-foot', 'Recessed foot', 'pro', 880, 520],
  ['p-offset-overpass', 'Offset overpass', 'pro', 860, 520],
  ['p-separated-capitals', 'Separated capitals', 'pro', 780, 460],
  ['p-three-corner-route', 'Three-corner route', 'pro', 760, 460],
  ['p-split-wide-footer', 'Split wide footer', 'pro', 900, 520],
  ['p-lateral-window', 'Lateral window', 'pro', 800, 460],
  ['p-midline-caption', 'Midline caption', 'pro', 820, 460],
  ['p-offset-twin-tower', 'Offset twin tower', 'pro', 780, 460],
  ['p-long-spine', 'Long horizontal spine', 'pro', 900, 520],
  ['p-cantilever-caption', 'Cantilever caption', 'pro', 760, 460],
  ['p-vertical-return', 'Vertical return', 'pro', 860, 520],
  ['p-seamed-footer', 'Seamed footer', 'pro', 800, 460],
  ['p-two-sided-inset', 'Offset double aperture', 'pro', 760, 460],
  ['p-top-heavy-divider', 'Split-height buttress', 'pro', 780, 460],
  ['p-low-overhang', 'Low overhang', 'pro', 900, 520],
  ['p-double-recess', 'Double recess', 'pro', 800, 460],
  ['p-headline-and-tail', 'Headline and tail', 'pro', 840, 460],
  ['p-open-rectangle-trail', 'Open rectangle trail', 'pro', 860, 520],
  ['p-divided-platform', 'Divided platform', 'pro', 900, 520],
  ['p-receding-margin', 'Sliding registration field', 'pro', 780, 460],
  ['p-isolated-lower-left', 'Isolated lower-left credit', 'pro', 880, 520],
  ['p-horizontal-recess', 'Horizontal recess', 'pro', 900, 520],
  ['p-central-stack-crossbar', 'Transverse reading joint', 'pro', 860, 520],
  ['p-high-low-wide', 'High low wide', 'pro', 800, 460],
  ['p-asymmetric-sleeve', 'Asymmetric sleeve', 'pro', 840, 460],
  ['m-tension-saddle', 'Tension saddle', 'max', 860, 520],
  ['m-interrupted-torus', 'Interrupted toroidal rail', 'max', 900, 520],
  ['m-hyperbolic-ribs', 'Hyperbolic ribs', 'max', 880, 520],
  ['m-folded-triangle-channel', 'Folded triangular channel', 'max', 800, 460],
  ['m-orthogonal-cavity', 'Orthogonal cavity', 'max', 840, 460],
  ['m-suspended-laminar-fan', 'Suspended laminar fan', 'max', 860, 520],
  ['m-braided-channel', 'Braided channel', 'max', 880, 520],
  ['m-telescopic-offset', 'Telescopic offset', 'max', 780, 460],
  ['m-warped-grid', 'Warped grid', 'max', 880, 520],
  ['m-two-depth-cantilever', 'Two-depth cantilever', 'max', 900, 520],
  ['m-twisted-box-beam', 'Twisted box beam', 'max', 780, 460],
  ['m-shear-plate-stack', 'Shear plate stack', 'max', 860, 520],
  ['m-captured-ribbon-socket', 'Captured ribbon socket', 'max', 840, 460],
  ['m-negative-space-shell', 'Negative space shell', 'max', 900, 520],
  ['m-depth-shifted-cells', 'Depth-shifted cells', 'max', 800, 460],
  ['m-swept-angle-frame', 'Swept angle frame', 'max', 760, 460],
  ['m-cut-hypercube', 'Offset cell cage', 'max', 780, 460],
  ['m-compressed-layer-volume', 'Compressed layer volume', 'max', 900, 520],
  ['m-open-helicoid', 'Open helicoid', 'max', 860, 520],
  ['m-faceted-through-tunnel', 'Faceted through tunnel', 'max', 900, 520],
  ['m-floating-plate-suspension', 'Floating plate suspension', 'max', 860, 520],
  ['m-split-elliptic-shell', 'Split elliptic shell', 'max', 840, 460],
  ['m-routed-glass-volume', 'Routed glass volume', 'max', 780, 460],
  ['m-interrupted-louver', 'Interrupted louver', 'max', 800, 460],
  ['m-two-chamber-plinth', 'Two-chamber footing', 'max', 900, 520],
  ['m-oblique-strut-network', 'Oblique strut network', 'max', 760, 460],
  ['m-ruled-light-curtain', 'Ruled light curtain', 'max', 880, 520],
  ['m-nonconcentric-arches', 'Nonconcentric open curves', 'max', 900, 520],
  ['m-crossed-surface-gaps', 'Crossed surface gaps', 'max', 800, 460],
  ['m-offset-crease-field', 'Offset crease field', 'max', 860, 520],
  ['m-captured-prismatic-rail', 'Captured prismatic rail', 'max', 780, 460],
  ['m-broken-volume-stair', 'Broken volume stair', 'max', 900, 520],
  ['m-elastic-slit-volume', 'Elastic slit volume', 'max', 820, 460],
  ['m-double-catenary', 'Double catenary', 'max', 880, 520],
  ['m-sheared-hollow-pillar', 'Sheared hollow support', 'max', 860, 520],
  ['m-offset-bridge-pins', 'Offset bridge pins', 'max', 900, 520],
  ['m-displaced-cellular-shell', 'Spatial tension chain', 'max', 760, 460],
  ['m-angled-light-well', 'Angled light well', 'max', 840, 460],
  ['m-rotated-section-beam', 'Rotated section beam', 'max', 900, 520],
  ['m-unbalanced-wire-fold', 'Unbalanced wire fold', 'max', 860, 520],
  ['m-hollow-terrace-interlock', 'Hollow terrace interlock', 'max', 900, 520],
  ['m-multilevel-membrane', 'Multilevel membrane', 'max', 880, 520],
  ['m-clipped-depth-rings', 'Articulated offset rail', 'max', 800, 460],
  ['m-depth-scissor', 'Depth scissor', 'max', 780, 460],
  ['m-offset-spline-bundle', 'Offset spline bundle', 'max', 880, 520],
  ['m-hinged-hollow-volume', 'Hinged hollow volume', 'max', 860, 520],
  ['m-partitioned-cutaway', 'Partitioned cutaway', 'max', 780, 460],
  ['m-chamfered-loop-channel', 'Twin wedge interstice', 'max', 900, 520],
  ['m-coupled-skew-sheets', 'Bifurcated slot beam', 'max', 800, 460],
  ['m-last-offset-volume', 'Skew suspended truss', 'max', 760, 460],
] as const satisfies readonly Row[];
type Style = (typeof SOURCE)[number][0];
const ROWS: readonly Row<Style>[] = SOURCE;

const styleOf = <S extends string>(name: S) => `lt29-${name}` as const;
const motionOf = <S extends string>(name: S) => `lt29-motion-${name}` as const;

export type TemplateStyleId29 = `lt29-${Style}`;
export type TemplateAnimationId29 = 'lt29-still' | `lt29-motion-${Style}`;

export interface ReviewedTemplate29 {
  readonly style: TemplateStyleId29;
  readonly animation: TemplateAnimationId29;
  readonly name: string;
  readonly tier: LowerThirdTier;
  /** Its own motion's in and out (ms); null: the still fade. */
  readonly motion: { readonly inMs: number; readonly outMs: number } | null;
  /** What its style and its animation were called before, if anything else. */
  readonly previous: readonly string[];
}

export const REVIEWED_TEMPLATES_29: readonly ReviewedTemplate29[] = ROWS.map(
  ([style, name, tier, inMs = 0, outMs = 0, previous]): ReviewedTemplate29 => ({
    style: styleOf(style),
    animation: inMs > 0 ? motionOf(style) : 'lt29-still',
    name,
    tier,
    motion: inMs > 0 ? { inMs, outMs } : null,
    previous: previous === undefined ? [] : [styleOf(previous), ...(inMs > 0 ? [motionOf(previous)] : [])],
  }),
);
export const TEMPLATE_REGISTRATIONS_29 = Object.freeze(
  REVIEWED_TEMPLATES_29.map(({ style, animation, name }) => Object.freeze({ style, animation, name })),
);
/** A statically nonempty tuple for the strict native enum, preserving exact literal style types. */
export const TEMPLATE_STYLE_KEYS_29 = Object.freeze([
  styleOf(SOURCE[0][0]),
  ...REVIEWED_TEMPLATES_29.slice(1).map((row) => row.style),
] as const);
export const TEMPLATE_ANIMATION_KEYS_29 = Object.freeze([
  ...new Set(REVIEWED_TEMPLATES_29.map((row) => row.animation)),
]);

const STYLES = new Set<string>(TEMPLATE_STYLE_KEYS_29);
const ANIMATIONS = new Set<string>(TEMPLATE_ANIMATION_KEYS_29);
const NAMES = new Map<string, string>(REVIEWED_TEMPLATES_29.map((row) => [row.style, row.name]));

export function isTemplateStyle29(value: unknown): value is TemplateStyleId29 {
  return typeof value === 'string' && STYLES.has(value);
}
export function isTemplateAnimation29(value: unknown): value is TemplateAnimationId29 {
  return typeof value === 'string' && ANIMATIONS.has(value);
}
export function templateStyleName29(style: unknown): string | undefined {
  return typeof style === 'string' ? NAMES.get(style) : undefined;
}
