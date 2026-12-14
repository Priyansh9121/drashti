/** Exact literal projection of the current reviewed catalogue identities, not a tier inventory.
 * Membership alone does not register a schema, gallery entry, animation or renderer.
 * Native validators/renderer binding consume this SAME projection; never accept an lt29 prefix.
 */
const SOURCE = [
  {
    style: 'lt29-open-interval',
    animation: 'lt29-still',
    name: 'Open interval',
  },
  {
    style: 'lt29-brass-corner',
    animation: 'lt29-still',
    name: 'Recessed corner',
  },
  {
    style: 'lt29-broken-canopy',
    animation: 'lt29-still',
    name: 'Broken canopy',
  },
  {
    style: 'lt29-three-axis-fields',
    animation: 'lt29-still',
    name: 'Three-axis fields',
  },
  {
    style: 'lt29-overlapping-planes',
    animation: 'lt29-still',
    name: 'Overlapping planes',
  },
  {
    style: 'lt29-offset-load',
    animation: 'lt29-still',
    name: 'Offset load',
  },
  {
    style: 'lt29-perforated-seam',
    animation: 'lt29-still',
    name: 'Perforated seam',
  },
  {
    style: 'lt29-descending-platforms',
    animation: 'lt29-still',
    name: 'Descending platforms',
  },
  {
    style: 'lt29-twin-compression',
    animation: 'lt29-still',
    name: 'Twin compression',
  },
  {
    style: 'lt29-suspended-lintel',
    animation: 'lt29-still',
    name: 'Suspended lintel',
  },
  {
    style: 'lt29-woven-label',
    animation: 'lt29-still',
    name: 'Interlaced margin',
  },
  {
    style: 'lt29-open-annulus',
    animation: 'lt29-still',
    name: 'Open annulus',
  },
  {
    style: 'lt29-path-marker',
    animation: 'lt29-still',
    name: 'Branched route',
  },
  {
    style: 'lt29-chapter-block',
    animation: 'lt29-still',
    name: 'Cut headline',
  },
  {
    style: 'lt29-railway-signal',
    animation: 'lt29-still',
    name: 'Three pauses',
  },
  {
    style: 'lt29-courtyard',
    animation: 'lt29-still',
    name: 'Offset enclosure',
  },
  {
    style: 'lt29-binding-axis',
    animation: 'lt29-still',
    name: 'Binding axis',
  },
  {
    style: 'lt29-compression-joint',
    animation: 'lt29-still',
    name: 'Compression joint',
  },
  {
    style: 'lt29-arch-caption',
    animation: 'lt29-still',
    name: 'Shallow span',
  },
  {
    style: 'lt29-bridge-name',
    animation: 'lt29-still',
    name: 'Tension bridge',
  },
  {
    style: 'lt29-two-step-callout',
    animation: 'lt29-still',
    name: 'Double elbow',
  },
  {
    style: 'lt29-newspaper-credit',
    animation: 'lt29-still',
    name: 'Column cut',
  },
  {
    style: 'lt29-mountain-base',
    animation: 'lt29-still',
    name: 'Notched footing',
  },
  {
    style: 'lt29-parallel-ligature',
    animation: 'lt29-still',
    name: 'Parallel ligature',
  },
  {
    style: 'lt29-corner-rivet',
    animation: 'lt29-still',
    name: 'Interrupted corners',
  },
  {
    style: 'lt29-point-ruler',
    animation: 'lt29-still',
    name: 'Measured cap',
  },
  {
    style: 'lt29-open-bracket',
    animation: 'lt29-still',
    name: 'Four unequal corners',
  },
  {
    style: 'lt29-quarter-field',
    animation: 'lt29-still',
    name: 'Quarter field',
  },
  {
    style: 'lt29-stanza-stack',
    animation: 'lt29-still',
    name: 'Counter-step stanza',
  },
  {
    style: 'lt29-paper-tab',
    animation: 'lt29-still',
    name: 'Threaded plane',
  },
  {
    style: 'lt29-orthogonal-weave',
    animation: 'lt29-motion-orthogonal-weave',
    name: 'Orthogonal weave',
  },
  {
    style: 'lt29-eccentric-bracket-field',
    animation: 'lt29-motion-eccentric-bracket-field',
    name: 'Eccentric bracket field',
  },
  {
    style: 'lt29-unequal-impressions',
    animation: 'lt29-motion-unequal-impressions',
    name: 'Unequal impressions',
  },
  {
    style: 'lt29-interrupted-edge',
    animation: 'lt29-motion-interrupted-edge',
    name: 'Interrupted edge',
  },
  {
    style: 'lt29-irregular-backplane',
    animation: 'lt29-motion-irregular-backplane',
    name: 'Irregular backplane',
  },
  {
    style: 'lt29-brush-underline',
    animation: 'lt29-motion-brush-underline',
    name: 'Tapered footer',
  },
  {
    style: 'lt29-silk-sash',
    animation: 'lt29-motion-silk-sash',
    name: 'Crossed strips',
  },
  {
    style: 'lt29-brass-inlay',
    animation: 'lt29-motion-brass-inlay',
    name: 'Rectilinear labyrinth',
  },
  {
    style: 'lt29-asymmetric-shutters',
    animation: 'lt29-motion-asymmetric-shutters',
    name: 'Asymmetric shutters',
  },
  {
    style: 'lt29-woven-grid',
    animation: 'lt29-motion-woven-grid',
    name: 'Broken grid',
  },
  {
    style: 'lt29-nested-offset-cut',
    animation: 'lt29-motion-nested-offset-cut',
    name: 'Nested offset cut',
  },
  {
    style: 'lt29-cantilever-cradle',
    animation: 'lt29-motion-cantilever-cradle',
    name: 'Cantilever cradle',
  },
  {
    style: 'lt29-stepped-capture',
    animation: 'lt29-motion-stepped-capture',
    name: 'Stepped capture',
  },
  {
    style: 'lt29-spiral-rectangular-route',
    animation: 'lt29-motion-spiral-rectangular-route',
    name: 'Spiral rectangular route',
  },
  {
    style: 'lt29-archway-panel',
    animation: 'lt29-motion-archway-panel',
    name: 'Nested open portals',
  },
  {
    style: 'lt29-river-ripple',
    animation: 'lt29-motion-river-ripple',
    name: 'Diverging courses',
  },
  {
    style: 'lt29-interrupted-point-rail',
    animation: 'lt29-motion-interrupted-point-rail',
    name: 'Interrupted point rail',
  },
  {
    style: 'lt29-unequal-sectors',
    animation: 'lt29-motion-unequal-sectors',
    name: 'Unequal sectors',
  },
  {
    style: 'lt29-mosaic-step',
    animation: 'lt29-motion-mosaic-step',
    name: 'Offset tiles',
  },
  {
    style: 'lt29-sandalwood-grain',
    animation: 'lt29-motion-sandalwood-grain',
    name: 'Angular strata',
  },
  {
    style: 'lt29-faceted-name',
    animation: 'lt29-motion-faceted-name',
    name: 'Cut backplane',
  },
  {
    style: 'lt29-top-right-fields',
    animation: 'lt29-motion-top-right-fields',
    name: 'Top-right fields',
  },
  {
    style: 'lt29-interlock-bars',
    animation: 'lt29-motion-interlock-bars',
    name: 'Interlocking beams',
  },
  {
    style: 'lt29-counterpoint-dots',
    animation: 'lt29-motion-counterpoint-dots',
    name: 'Unequal point field',
  },
  {
    style: 'lt29-binding-thread',
    animation: 'lt29-motion-binding-thread',
    name: 'Continuous seam',
  },
  {
    style: 'lt29-orbit-notch',
    animation: 'lt29-motion-orbit-notch',
    name: 'Offset curve notch',
  },
  {
    style: 'lt29-light-gap',
    animation: 'lt29-motion-light-gap',
    name: 'Split light well',
  },
  {
    style: 'lt29-hinge-fold',
    animation: 'lt29-motion-hinge-fold',
    name: 'Pinched hinge',
  },
  {
    style: 'lt29-carved-frame',
    animation: 'lt29-motion-carved-frame',
    name: 'Recessed channels',
  },
  {
    style: 'lt29-looped-ribbon',
    animation: 'lt29-motion-looped-ribbon',
    name: 'Open strip loop',
  },
  {
    style: 'lt29-cut-paper-window',
    animation: 'lt29-motion-cut-paper-window',
    name: 'Sliding aperture',
  },
  {
    style: 'lt29-stepped-reservoir',
    animation: 'lt29-motion-stepped-reservoir',
    name: 'Stepped reservoir',
  },
  {
    style: 'lt29-pressed-field',
    animation: 'lt29-motion-pressed-field',
    name: 'Pressed field',
  },
  {
    style: 'lt29-score-bracket',
    animation: 'lt29-motion-score-bracket',
    name: 'Suspended measure',
  },
  {
    style: 'lt29-horizon-stack',
    animation: 'lt29-motion-horizon-stack',
    name: 'Displaced horizons',
  },
  {
    style: 'lt29-prism-rail',
    animation: 'lt29-motion-prism-rail',
    name: 'Split wedge rail',
  },
  {
    style: 'lt29-tile-turn',
    animation: 'lt29-motion-tile-turn',
    name: 'Unequal tile gate',
  },
  {
    style: 'lt29-woven-corner',
    animation: 'lt29-motion-woven-corner',
    name: 'Double corner weave',
  },
  {
    style: 'lt29-spoke-fan',
    animation: 'lt29-motion-spoke-fan',
    name: 'Divergent rails',
  },
  {
    style: 'lt29-contour-paper',
    animation: 'lt29-motion-contour-paper',
    name: 'Contour offset',
  },
  {
    style: 'lt29-brass-sculpture',
    animation: 'lt29-motion-brass-sculpture',
    name: 'Spatial beam knot',
  },
  {
    style: 'lt29-glass-prism',
    animation: 'lt29-motion-glass-prism',
    name: 'Refractive corridor',
  },
  {
    style: 'lt29-folded-monolith',
    animation: 'lt29-motion-folded-monolith',
    name: 'Hollow folded volume',
  },
  {
    style: 'lt29-captured-offset-arcs',
    animation: 'lt29-motion-captured-offset-arcs',
    name: 'Captured offset arcs',
  },
  {
    style: 'lt29-converging-filament-field',
    animation: 'lt29-motion-converging-filament-field',
    name: 'Converging filament field',
  },
  {
    style: 'lt29-silk-canopy',
    animation: 'lt29-motion-silk-canopy',
    name: 'Tensioned surface bridge',
  },
  {
    style: 'lt29-three-plane-perforation',
    animation: 'lt29-motion-three-plane-perforation',
    name: 'Three-plane perforation',
  },
  {
    style: 'lt29-twisted-vane-aperture',
    animation: 'lt29-motion-twisted-vane-aperture',
    name: 'Twisted vane aperture',
  },
  {
    style: 'lt29-stepped-laminae',
    animation: 'lt29-motion-stepped-laminae',
    name: 'Stepped laminae',
  },
  {
    style: 'lt29-crystal-plinth',
    animation: 'lt29-motion-crystal-plinth',
    name: 'Asymmetric crystal footing',
  },
  {
    style: 'lt29-paper-sculpture',
    animation: 'lt29-motion-paper-sculpture',
    name: 'Fold-through chamber',
  },
  {
    style: 'lt29-sand-etch',
    animation: 'lt29-motion-sand-etch',
    name: 'Rectangular trench volume',
  },
  {
    style: 'lt29-water-caustic',
    animation: 'lt29-motion-water-caustic',
    name: 'Refracted channel',
  },
  {
    style: 'lt29-ribbon-helix',
    animation: 'lt29-motion-ribbon-helix',
    name: 'Double helical passage',
  },
  {
    style: 'lt29-bead-lattice',
    animation: 'lt29-motion-bead-lattice',
    name: 'Suspended point lattice',
  },
  {
    style: 'lt29-stepped-offset-frames',
    animation: 'lt29-motion-stepped-offset-frames',
    name: 'Stepped offset frames',
  },
  {
    style: 'lt29-ceramic-wave',
    animation: 'lt29-motion-ceramic-wave',
    name: 'Ribbed tangent surface',
  },
  {
    style: 'lt29-suspended-cut-planes',
    animation: 'lt29-motion-suspended-cut-planes',
    name: 'Suspended cut planes',
  },
  {
    style: 'lt29-copper-wire',
    animation: 'lt29-motion-copper-wire',
    name: 'Bent wire chamber',
  },
  {
    style: 'lt29-arch-extrusion',
    animation: 'lt29-motion-arch-extrusion',
    name: 'Open portal cube',
  },
  {
    style: 'lt29-triangular-void-bridge',
    animation: 'lt29-motion-triangular-void-bridge',
    name: 'Triangular void bridge',
  },
  {
    style: 'lt29-opal-cut',
    animation: 'lt29-motion-opal-cut',
    name: 'Clipped solid channel',
  },
  {
    style: 'lt29-volumetric-page',
    animation: 'lt29-motion-volumetric-page',
    name: 'Cantilever lamina stack',
  },
  {
    style: 'lt29-prism-interlock',
    animation: 'lt29-motion-prism-interlock',
    name: 'Offset crossing solids',
  },
  {
    style: 'lt29-embossed-clasp',
    animation: 'lt29-motion-embossed-clasp',
    name: 'Raised unequal collars',
  },
  {
    style: 'lt29-tension-filament-route',
    animation: 'lt29-motion-tension-filament-route',
    name: 'Tension filament route',
  },
  {
    style: 'lt29-terraced-cut-volume',
    animation: 'lt29-motion-terraced-cut-volume',
    name: 'Terraced cut volume',
  },
  {
    style: 'lt29-bronze-orbit',
    animation: 'lt29-motion-bronze-orbit',
    name: 'Captured spatial loop',
  },
  {
    style: 'lt29-offset-suspended-volume',
    animation: 'lt29-motion-offset-suspended-volume',
    name: 'Offset suspended volume',
  },
  {
    style: 'lt29-pleated-open-planes',
    animation: 'lt29-motion-pleated-open-planes',
    name: 'Pleated open planes',
  },
  {
    style: 'lt29-p-continuous-floor',
    animation: 'lt29-motion-p-continuous-floor',
    name: 'Continuous floor',
  },
  {
    style: 'lt29-p-bottom-caption',
    animation: 'lt29-motion-p-bottom-caption',
    name: 'Bottom caption well',
  },
  {
    style: 'lt29-p-dogleg-join',
    animation: 'lt29-motion-p-dogleg-join',
    name: 'Dogleg join',
  },
  {
    style: 'lt29-p-wide-kicker',
    animation: 'lt29-motion-p-wide-kicker',
    name: 'Wide kicker rail',
  },
  {
    style: 'lt29-p-central-pier',
    animation: 'lt29-motion-p-central-pier',
    name: 'Central pier',
  },
  {
    style: 'lt29-p-returning-baseline',
    animation: 'lt29-motion-p-returning-baseline',
    name: 'Returning baseline',
  },
  {
    style: 'lt29-p-open-centre',
    animation: 'lt29-motion-p-open-centre',
    name: 'Open centre',
  },
  {
    style: 'lt29-p-two-height-floor',
    animation: 'lt29-motion-p-two-height-floor',
    name: 'Two-height floor',
  },
  {
    style: 'lt29-p-corner-caption',
    animation: 'lt29-motion-p-corner-caption',
    name: 'Corner caption field',
  },
  {
    style: 'lt29-p-centred-subscript',
    animation: 'lt29-motion-p-centred-subscript',
    name: 'Centred subscript',
  },
  {
    style: 'lt29-p-horizontal-slot',
    animation: 'lt29-motion-p-horizontal-slot',
    name: 'Horizontal slot',
  },
  {
    style: 'lt29-p-interior-bridge',
    animation: 'lt29-motion-p-interior-bridge',
    name: 'Interior bridge',
  },
  {
    style: 'lt29-p-counterweight-column',
    animation: 'lt29-motion-p-counterweight-column',
    name: 'Counterweight column',
  },
  {
    style: 'lt29-p-suspended-tag',
    animation: 'lt29-motion-p-suspended-tag',
    name: 'Suspended tag',
  },
  {
    style: 'lt29-p-triple-intersection',
    animation: 'lt29-motion-p-triple-intersection',
    name: 'Triple intersection',
  },
  {
    style: 'lt29-p-folded-baseline',
    animation: 'lt29-motion-p-folded-baseline',
    name: 'Folded baseline',
  },
  {
    style: 'lt29-p-offset-fullwidth',
    animation: 'lt29-motion-p-offset-fullwidth',
    name: 'Offset full-width field',
  },
  {
    style: 'lt29-p-tall-inset',
    animation: 'lt29-motion-p-tall-inset',
    name: 'Tall inset field',
  },
  {
    style: 'lt29-p-lower-crossing',
    animation: 'lt29-motion-p-lower-crossing',
    name: 'Lower crossing',
  },
  {
    style: 'lt29-p-top-caption-lane',
    animation: 'lt29-motion-p-top-caption-lane',
    name: 'Top caption lane',
  },
  {
    style: 'lt29-p-depthless-fold',
    animation: 'lt29-motion-p-depthless-fold',
    name: 'Depthless fold',
  },
  {
    style: 'lt29-p-long-short-long',
    animation: 'lt29-motion-p-long-short-long',
    name: 'Long short long',
  },
  {
    style: 'lt29-p-low-central-notch',
    animation: 'lt29-motion-p-low-central-notch',
    name: 'Low central notch',
  },
  {
    style: 'lt29-p-sidecar-above',
    animation: 'lt29-motion-p-sidecar-above',
    name: 'Sidecar above',
  },
  {
    style: 'lt29-p-cross-field-rule',
    animation: 'lt29-motion-p-cross-field-rule',
    name: 'Cross-field rule',
  },
  {
    style: 'lt29-p-recessed-foot',
    animation: 'lt29-motion-p-recessed-foot',
    name: 'Recessed foot',
  },
  {
    style: 'lt29-p-offset-overpass',
    animation: 'lt29-motion-p-offset-overpass',
    name: 'Offset overpass',
  },
  {
    style: 'lt29-p-separated-capitals',
    animation: 'lt29-motion-p-separated-capitals',
    name: 'Separated capitals',
  },
  {
    style: 'lt29-p-three-corner-route',
    animation: 'lt29-motion-p-three-corner-route',
    name: 'Three-corner route',
  },
  {
    style: 'lt29-p-split-wide-footer',
    animation: 'lt29-motion-p-split-wide-footer',
    name: 'Split wide footer',
  },
  {
    style: 'lt29-p-lateral-window',
    animation: 'lt29-motion-p-lateral-window',
    name: 'Lateral window',
  },
  {
    style: 'lt29-p-midline-caption',
    animation: 'lt29-motion-p-midline-caption',
    name: 'Midline caption',
  },
  {
    style: 'lt29-p-offset-twin-tower',
    animation: 'lt29-motion-p-offset-twin-tower',
    name: 'Offset twin tower',
  },
  {
    style: 'lt29-p-long-spine',
    animation: 'lt29-motion-p-long-spine',
    name: 'Long horizontal spine',
  },
  {
    style: 'lt29-p-cantilever-caption',
    animation: 'lt29-motion-p-cantilever-caption',
    name: 'Cantilever caption',
  },
  {
    style: 'lt29-p-vertical-return',
    animation: 'lt29-motion-p-vertical-return',
    name: 'Vertical return',
  },
  {
    style: 'lt29-p-seamed-footer',
    animation: 'lt29-motion-p-seamed-footer',
    name: 'Seamed footer',
  },
  {
    style: 'lt29-p-two-sided-inset',
    animation: 'lt29-motion-p-two-sided-inset',
    name: 'Offset double aperture',
  },
  {
    style: 'lt29-p-top-heavy-divider',
    animation: 'lt29-motion-p-top-heavy-divider',
    name: 'Split-height buttress',
  },
  {
    style: 'lt29-p-low-overhang',
    animation: 'lt29-motion-p-low-overhang',
    name: 'Low overhang',
  },
  {
    style: 'lt29-p-double-recess',
    animation: 'lt29-motion-p-double-recess',
    name: 'Double recess',
  },
  {
    style: 'lt29-p-headline-and-tail',
    animation: 'lt29-motion-p-headline-and-tail',
    name: 'Headline and tail',
  },
  {
    style: 'lt29-p-open-rectangle-trail',
    animation: 'lt29-motion-p-open-rectangle-trail',
    name: 'Open rectangle trail',
  },
  {
    style: 'lt29-p-divided-platform',
    animation: 'lt29-motion-p-divided-platform',
    name: 'Divided platform',
  },
  {
    style: 'lt29-p-receding-margin',
    animation: 'lt29-motion-p-receding-margin',
    name: 'Sliding registration field',
  },
  {
    style: 'lt29-p-isolated-lower-left',
    animation: 'lt29-motion-p-isolated-lower-left',
    name: 'Isolated lower-left credit',
  },
  {
    style: 'lt29-p-horizontal-recess',
    animation: 'lt29-motion-p-horizontal-recess',
    name: 'Horizontal recess',
  },
  {
    style: 'lt29-p-central-stack-crossbar',
    animation: 'lt29-motion-p-central-stack-crossbar',
    name: 'Transverse reading joint',
  },
  {
    style: 'lt29-p-high-low-wide',
    animation: 'lt29-motion-p-high-low-wide',
    name: 'High low wide',
  },
  {
    style: 'lt29-p-asymmetric-sleeve',
    animation: 'lt29-motion-p-asymmetric-sleeve',
    name: 'Asymmetric sleeve',
  },
  {
    style: 'lt29-m-tension-saddle',
    animation: 'lt29-motion-m-tension-saddle',
    name: 'Tension saddle',
  },
  {
    style: 'lt29-m-interrupted-torus',
    animation: 'lt29-motion-m-interrupted-torus',
    name: 'Interrupted toroidal rail',
  },
  {
    style: 'lt29-m-hyperbolic-ribs',
    animation: 'lt29-motion-m-hyperbolic-ribs',
    name: 'Hyperbolic ribs',
  },
  {
    style: 'lt29-m-folded-triangle-channel',
    animation: 'lt29-motion-m-folded-triangle-channel',
    name: 'Folded triangular channel',
  },
  {
    style: 'lt29-m-orthogonal-cavity',
    animation: 'lt29-motion-m-orthogonal-cavity',
    name: 'Orthogonal cavity',
  },
  {
    style: 'lt29-m-suspended-laminar-fan',
    animation: 'lt29-motion-m-suspended-laminar-fan',
    name: 'Suspended laminar fan',
  },
  {
    style: 'lt29-m-braided-channel',
    animation: 'lt29-motion-m-braided-channel',
    name: 'Braided channel',
  },
  {
    style: 'lt29-m-telescopic-offset',
    animation: 'lt29-motion-m-telescopic-offset',
    name: 'Telescopic offset',
  },
  {
    style: 'lt29-m-warped-grid',
    animation: 'lt29-motion-m-warped-grid',
    name: 'Warped grid',
  },
  {
    style: 'lt29-m-two-depth-cantilever',
    animation: 'lt29-motion-m-two-depth-cantilever',
    name: 'Two-depth cantilever',
  },
  {
    style: 'lt29-m-twisted-box-beam',
    animation: 'lt29-motion-m-twisted-box-beam',
    name: 'Twisted box beam',
  },
  {
    style: 'lt29-m-shear-plate-stack',
    animation: 'lt29-motion-m-shear-plate-stack',
    name: 'Shear plate stack',
  },
  {
    style: 'lt29-m-captured-ribbon-socket',
    animation: 'lt29-motion-m-captured-ribbon-socket',
    name: 'Captured ribbon socket',
  },
  {
    style: 'lt29-m-negative-space-shell',
    animation: 'lt29-motion-m-negative-space-shell',
    name: 'Negative space shell',
  },
  {
    style: 'lt29-m-depth-shifted-cells',
    animation: 'lt29-motion-m-depth-shifted-cells',
    name: 'Depth-shifted cells',
  },
  {
    style: 'lt29-m-swept-angle-frame',
    animation: 'lt29-motion-m-swept-angle-frame',
    name: 'Swept angle frame',
  },
  {
    style: 'lt29-m-cut-hypercube',
    animation: 'lt29-motion-m-cut-hypercube',
    name: 'Offset cell cage',
  },
  {
    style: 'lt29-m-compressed-layer-volume',
    animation: 'lt29-motion-m-compressed-layer-volume',
    name: 'Compressed layer volume',
  },
  {
    style: 'lt29-m-open-helicoid',
    animation: 'lt29-motion-m-open-helicoid',
    name: 'Open helicoid',
  },
  {
    style: 'lt29-m-faceted-through-tunnel',
    animation: 'lt29-motion-m-faceted-through-tunnel',
    name: 'Faceted through tunnel',
  },
  {
    style: 'lt29-m-floating-plate-suspension',
    animation: 'lt29-motion-m-floating-plate-suspension',
    name: 'Floating plate suspension',
  },
  {
    style: 'lt29-m-split-elliptic-shell',
    animation: 'lt29-motion-m-split-elliptic-shell',
    name: 'Split elliptic shell',
  },
  {
    style: 'lt29-m-routed-glass-volume',
    animation: 'lt29-motion-m-routed-glass-volume',
    name: 'Routed glass volume',
  },
  {
    style: 'lt29-m-interrupted-louver',
    animation: 'lt29-motion-m-interrupted-louver',
    name: 'Interrupted louver',
  },
  {
    style: 'lt29-m-two-chamber-plinth',
    animation: 'lt29-motion-m-two-chamber-plinth',
    name: 'Two-chamber footing',
  },
  {
    style: 'lt29-m-oblique-strut-network',
    animation: 'lt29-motion-m-oblique-strut-network',
    name: 'Oblique strut network',
  },
  {
    style: 'lt29-m-ruled-light-curtain',
    animation: 'lt29-motion-m-ruled-light-curtain',
    name: 'Ruled light curtain',
  },
  {
    style: 'lt29-m-nonconcentric-arches',
    animation: 'lt29-motion-m-nonconcentric-arches',
    name: 'Nonconcentric open curves',
  },
  {
    style: 'lt29-m-crossed-surface-gaps',
    animation: 'lt29-motion-m-crossed-surface-gaps',
    name: 'Crossed surface gaps',
  },
  {
    style: 'lt29-m-offset-crease-field',
    animation: 'lt29-motion-m-offset-crease-field',
    name: 'Offset crease field',
  },
  {
    style: 'lt29-m-captured-prismatic-rail',
    animation: 'lt29-motion-m-captured-prismatic-rail',
    name: 'Captured prismatic rail',
  },
  {
    style: 'lt29-m-broken-volume-stair',
    animation: 'lt29-motion-m-broken-volume-stair',
    name: 'Broken volume stair',
  },
  {
    style: 'lt29-m-elastic-slit-volume',
    animation: 'lt29-motion-m-elastic-slit-volume',
    name: 'Elastic slit volume',
  },
  {
    style: 'lt29-m-double-catenary',
    animation: 'lt29-motion-m-double-catenary',
    name: 'Double catenary',
  },
  {
    style: 'lt29-m-sheared-hollow-pillar',
    animation: 'lt29-motion-m-sheared-hollow-pillar',
    name: 'Sheared hollow support',
  },
  {
    style: 'lt29-m-offset-bridge-pins',
    animation: 'lt29-motion-m-offset-bridge-pins',
    name: 'Offset bridge pins',
  },
  {
    style: 'lt29-m-displaced-cellular-shell',
    animation: 'lt29-motion-m-displaced-cellular-shell',
    name: 'Spatial tension chain',
  },
  {
    style: 'lt29-m-angled-light-well',
    animation: 'lt29-motion-m-angled-light-well',
    name: 'Angled light well',
  },
  {
    style: 'lt29-m-rotated-section-beam',
    animation: 'lt29-motion-m-rotated-section-beam',
    name: 'Rotated section beam',
  },
  {
    style: 'lt29-m-unbalanced-wire-fold',
    animation: 'lt29-motion-m-unbalanced-wire-fold',
    name: 'Unbalanced wire fold',
  },
  {
    style: 'lt29-m-hollow-terrace-interlock',
    animation: 'lt29-motion-m-hollow-terrace-interlock',
    name: 'Hollow terrace interlock',
  },
  {
    style: 'lt29-m-multilevel-membrane',
    animation: 'lt29-motion-m-multilevel-membrane',
    name: 'Multilevel membrane',
  },
  {
    style: 'lt29-m-clipped-depth-rings',
    animation: 'lt29-motion-m-clipped-depth-rings',
    name: 'Articulated offset rail',
  },
  {
    style: 'lt29-m-depth-scissor',
    animation: 'lt29-motion-m-depth-scissor',
    name: 'Depth scissor',
  },
  {
    style: 'lt29-m-offset-spline-bundle',
    animation: 'lt29-motion-m-offset-spline-bundle',
    name: 'Offset spline bundle',
  },
  {
    style: 'lt29-m-hinged-hollow-volume',
    animation: 'lt29-motion-m-hinged-hollow-volume',
    name: 'Hinged hollow volume',
  },
  {
    style: 'lt29-m-partitioned-cutaway',
    animation: 'lt29-motion-m-partitioned-cutaway',
    name: 'Partitioned cutaway',
  },
  {
    style: 'lt29-m-chamfered-loop-channel',
    animation: 'lt29-motion-m-chamfered-loop-channel',
    name: 'Twin wedge interstice',
  },
  {
    style: 'lt29-m-coupled-skew-sheets',
    animation: 'lt29-motion-m-coupled-skew-sheets',
    name: 'Bifurcated slot beam',
  },
  {
    style: 'lt29-m-last-offset-volume',
    animation: 'lt29-motion-m-last-offset-volume',
    name: 'Skew suspended truss',
  },
] as const;

export type TemplateStyleId29 = (typeof SOURCE)[number]['style'];
export type TemplateAnimationId29 = (typeof SOURCE)[number]['animation'];

export const TEMPLATE_REGISTRATIONS_29 = Object.freeze(SOURCE.map((row) => Object.freeze(row)));
/** A statically nonempty tuple for the strict native enum, preserving exact literal style types. */
export const TEMPLATE_STYLE_KEYS_29 = Object.freeze([
  SOURCE[0].style,
  ...SOURCE.slice(1).map((row) => row.style),
] as const);
export const TEMPLATE_ANIMATION_KEYS_29 = Object.freeze([...new Set(SOURCE.map((row) => row.animation))]);

const STYLES = new Set<string>(TEMPLATE_STYLE_KEYS_29);
const ANIMATIONS = new Set<string>(TEMPLATE_ANIMATION_KEYS_29);
const NAMES = new Map<string, string>(SOURCE.map((row) => [row.style, row.name]));

export function isTemplateStyle29(value: unknown): value is TemplateStyleId29 {
  return typeof value === 'string' && STYLES.has(value);
}
export function isTemplateAnimation29(value: unknown): value is TemplateAnimationId29 {
  return typeof value === 'string' && ANIMATIONS.has(value);
}
export function templateStyleName29(style: unknown): string | undefined {
  return typeof style === 'string' ? NAMES.get(style) : undefined;
}
