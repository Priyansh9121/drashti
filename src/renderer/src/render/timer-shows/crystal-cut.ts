import { FINE, ROOM_AT } from './forms';

/*
 * What Crystal (crystal.ts) is seen by (alpha.31): the velvet and the two panes of fluted glass, the cut block, and the
 * digits cut into it. Two lights are in all of them, a cold one that comes from the left and a warm one from the right.
 * What breaks light does so only at its edges: a warm line at one side of one, a cold line at the other.
 */

/** The faces round the block's edge: one for each of the last ten seconds, from the top right round. */
export const FACES = 10;

const LIGHTS = `
const vec3 COLD = vec3(.6, .81, 1.14), WARM = vec3(1.2, .83, .46), WHITE = vec3(.94, .97, 1.);
float bell(float v) { return exp(-v * v); }
vec3 seenAs(vec3 light) { return pow(1. - exp(-1.4 * max(light, 0.)), vec3(1. / 2.2)); }
// What lies about in a studio, by how far round one looks (0 to 1, and again): two hard lamps, a soft one, and the dark.
float lamps(float a) {
  a = fract(a);
  return smoothstep(0., .02, a) * (1. - smoothstep(.09, .12, a)) + .55 * smoothstep(.33, .345, a) * (1. - smoothstep(.37, .4, a))
    + .22 * smoothstep(.55, .7, a) * (1. - smoothstep(.72, .74, a));
}
float grain(vec2 at) { return fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453) - .5; }
`;

/**
 * uFloor: how far down the block stands, and where it begins and ends across, in shares of the picture. uLights: how far
 * across the cold and the warm light are, how high, and how strong. uSlow: two slow turns.
 */
export const ROOM = `
uniform vec3 uFloor;
uniform vec4 uLights;
uniform vec2 uSlow;
${LIGHTS}
// A pane of upright round rods: each shows what is behind it the other way round, and has a lamp's line of its own. It
// goes over into the dark at both ends.
vec4 pane(vec2 q, float from, float to, float light, vec3 ink) {
  float wide = .0235, k = floor(q.x / wide), on = fract(q.x / wide) * 2. - 1.;
  float within = smoothstep(from - .02, from + .14, q.x) * (1. - smoothstep(to - .14, to + .14, q.x));
  if (within <= 0.) return vec4(0.);
  float behind = (k + .5) * wide - on * (1.6 + 1.2 * on * on) * wide;
  float high = bell((q.y - uLights.z + .1 * sin(uSlow.x + behind * 3.)) / .36);
  float far = (behind - light) / .11;
  vec3 seen = ink * (1.35 * bell(far) + .2 * bell(far * .38)) * high * uLights.w;
  // The rod itself: dark where it meets the next one, a thin line of the room's light on its shoulder.
  float round = sqrt(max(0., 1. - on * on));
  seen *= .35 + .75 * round;
  seen += (ink * .5 + .2) * bell((on + .52) / .09) * (.05 + .22 * bell(far * .5) * high);
  seen += vec3(.012, .013, .017) * round;
  return vec4(seen, 1.) * within;
}
void main() {
  vec2 q = vAt / uView.y;
  float across = uView.x / uView.y, foot = uFloor.x, down = q.y - foot;
  vec3 light = vec3(.004, .0045, .0065);
  if (down < 0.) {
    // More of the velvet hangs behind, in folds that the two lights just reach.
    float x = q.x + .004 * sin(q.y * 9.), fold = .5 + .5 * sin(x * 47. + 1.7 * sin(x * 17.) + .8 * sin(x * 6.1 + 2.));
    vec3 reach = COLD * bell((q.x / across - uLights.x) / .3) + WARM * bell((q.x / across - uLights.y) / .3) + WHITE * .25;
    light += reach * (.002 + .034 * fold * fold * fold) * bell((q.y - uLights.z) / .5) * (.9 + .5 * grain(vAt * .5));
    vec4 left = pane(q, .02 * across, uFloor.y * across + .04, uLights.x * across, COLD);
    vec4 right = pane(vec2(across - q.x, q.y), .02 * across, (1. - uFloor.z) * across + .04, (1. - uLights.y) * across, WARM);
    light = light * (1. - left.a) + left.rgb;
    light = light * (1. - right.a) + right.rgb;
    // They end in the dark overhead.
    light *= smoothstep(-.02, .3, q.y);
    light *= .25 + .75 * smoothstep(0., .02, -down);
  } else {
    // Velvet: dark, but for a sheen where the light falls along it, and what the block lets through on it.
    vec2 at = vec2(q.x - .5 * across, down);
    float wide = (uFloor.z - uFloor.y) * across * .5;
    float cold = at.x - (uLights.x - .5) * across * .6, warm = at.x - (uLights.y - .5) * across * .6;
    vec3 both = COLD * bell(cold / .34) + WARM * bell(warm / .34);
    // What the block's faces throw down on it: light that spreads towards the hall, in uneven rays, and soon ends.
    float fan = at.x / (1. + 3.6 * down), one = .5 + .5 * sin(fan * 33. + 1.6 * sin(fan * 13. + uSlow.x) + uSlow.y), two = .5 + .5 * sin(fan * 71. - 2. * sin(fan * 9. - uSlow.y));
    light += both * (.03 + .5 * one * one * one * (.35 + .65 * two) + .3 * bell(down / .012)) * bell(at.x / (wide * 1.02)) * smoothstep(0., .008, down) * exp(-down * 14.) * uLights.w;
    light += both * .02 * exp(-down * 5.);
    light *= .8 + .4 * (grain(vAt * .5) + .5);
    // Where the block stands it keeps the light off.
    light *= 1. - .85 * bell(down / .008) * step(abs(at.x), wide);
  }
  // It fills the picture, and is gone at its two sides.
  float side = min(vAt.x, uView.x - vAt.x) / uView.x, solid = .97 * smoothstep(0., .13, side);
  color = vec4(seenAs(light) * solid + grain(vAt) / 255. * solid, solid);
}`;

/**
 * uBlock: its middle and half its height in the picture's pixels, and how much of the light it catches at the end.
 * uFaces: the lines round it (which way they look, how far they are from the middle, in half heights) and how far each is
 * lit. uLights: how far across the cold and the warm light stand in it, how strong they are, and how dark its middle is.
 */
export const BLOCK = `
uniform vec4 uBlock, uLights, uFaces[${String(FACES)}];
uniform vec3 uSlow;
${LIGHTS}
void main() {
  vec2 p = (vAt - uBlock.xy) / uBlock.z;
  float far = -1e3, next = -1e3;
  vec4 own = uFaces[0];
  for (int i = 0; i < ${String(FACES)}; i++) {
    float d = dot(uFaces[i].xy, p) - uFaces[i].z;
    if (d > far) { next = far; far = d; own = uFaces[i]; }
    else next = max(next, d);
  }
  float deep = -far, px = 1. / uBlock.z, solid = clamp(deep / px + .5, 0., 1.);
  if (solid <= 0.) { color = vec4(0.); return; }
  // Three steps down from its edge to the flat of it, each less steep.
  float step1 = .05, step2 = .12, step3 = .21;
  float tier = deep < step1 ? 0. : deep < step2 ? 1. : deep < step3 ? 2. : 3.;
  float down = tier < 1. ? deep / step1 : tier < 2. ? (deep - step1) / (step2 - step1) : tier < 3. ? (deep - step2) / (step3 - step2) : 0.;
  float along = dot(p, vec2(-own.y, own.x)), round = dot(own.xy, vec2(.37, .61));
  // What light there is behind it, bent by the face that is looked through; behind the flat, by the cut of its back.
  float bent = tier < 1. ? -.7 : tier < 2. ? -.35 : tier < 3. ? -.15 : .22;
  float at = p.x + own.x * bent + .12 * p.y;
  float cold = bell((at - uLights.x) / .55), warm = bell((at - uLights.y) / .55);
  vec3 light = (COLD * cold + WARM * warm) * uLights.z;
  float turn = uSlow.x * .159, turn2 = uSlow.y * .159;
  vec3 seen;
  if (tier < 3.) {
    float one = lamps(round + tier * .29 + along * .17 + down * .12 + turn), two = lamps(1.7 * round - tier * .37 - along * .29 + down * .2 - turn2);
    float over = smoothstep(.2, 1., dot(own.xy, vec2(-.3, -.95)));
    seen = vec3(.004, .0045, .006);
    seen += WHITE * one * (.22 + 1.05 * over) * (tier < 1. ? 1. : tier < 2. ? .55 : .8);
    seen += light * (.03 + 1.25 * two + .3 * one);
    seen += (WHITE * .3 + light) * .07 * (1. - down);
    seen *= uSlow.z;
    // Lit, as one of the last seconds comes: from its foot to its edge.
    float lit = own.w * smoothstep(0., .3, own.w * 1.3 - deep);
    seen += lit * mix(vec3(1.7, 1.5, 1.15), vec3(.75, .58, .36), .5 * tier) * (.35 + .5 * one + .5 * two + .3 * down);
  } else {
    // Clear down to its back, which is cut in steps too: they show each other again and again, darker each time.
    float rest = 1. - uLights.w, inner = (deep - step3) * 5.2, row = floor(inner), in1 = fract(inner);
    float one = lamps(1.3 * round + row * .31 + along * .11 + in1 * .1 - turn - .2 * uBlock.w), two = lamps(-.9 * round + row * .43 - along * .15 + turn2 + .15 * uBlock.w);
    float less = exp(-.45 * row);
    seen = vec3(.0025, .003, .0045) + WHITE * .045 * one * less * rest;
    seen += light * (.01 + .2 * two * less + .06 * one) * rest;
    seen += (WHITE * .2 + light) * .07 * bell(min(in1, 1. - in1) / (5.2 * 1.3 * px)) * less * rest;
    // The lamp overhead again, faint, across its upper part.
    seen += vec3(.009, .0098, .012) * smoothstep(.02, -.02, p.y + .05 * p.x + .3) * rest;
    // The full light at the end: every face throws it back at once, some all of it.
    seen += uBlock.w * rest * (vec3(1.15, 1.02, .82) * one + vec3(.86, .97, 1.12) * two * .8 + .1) * (1. - .12 * row);
  }
  if (tier < 3.) seen += uBlock.w * vec3(1.5, 1.34, 1.08) * (.25 + .75 * lamps(3. * round + tier * .4 + along * .2));
  // Its edges: a bright line, and beside it what of the light goes further aside, warm on one hand and cold on the other.
  float lines = 0., warmer = 0., colder = 0.;
  for (int i = 0; i < 4; i++) {
    float e = i == 0 ? deep - 1.2 * px : i == 1 ? deep - step1 : i == 2 ? deep - step2 : deep - step3;
    float much = i == 0 ? .9 : i == 1 ? .75 : i == 2 ? .3 : .5, thin = max(1.1 * px, .0042);
    lines += much * bell(e / thin);
    warmer += much * bell((e - 1.8 * thin) / (1.5 * thin));
    colder += much * bell((e + 1.8 * thin) / (1.5 * thin));
  }
  float side = own.x * .7 - own.y * .7, bright = .2 + 1.1 * max(cold, warm) * uLights.z + .5 * own.w;
  seen += WHITE * lines * bright * .7;
  seen += (mix(COLD, WARM, step(0., side)) * warmer + mix(WARM, COLD, step(0., side)) * colder) * bright * .3;
  // Where two faces meet.
  if (tier < 3.) seen += WHITE * bell((far - next) / (1.3 * px)) * bright * .5;
  float clearness = tier < 3. ? .97 : .93;
  color = vec4(seenAs(seen) * solid, clearness * solid);
}`;

/**
 * uCell: where the place of a digit begins and its height. uLine: how far down the line of light is that cuts the new
 * digit (over it the new one is there, under it the old one), how strong it is, and how much old and new count at all.
 * uLights: how far across the two lights are, in heights from the digit's place, and how strong. uInk: what of the light
 * its colour throws back. uTurn: which way the light falls into the cut.
 */
export const CUT = `
uniform sampler2D uPicture1, uPicture2;
uniform vec3 uCell, uLine, uInk;
uniform vec4 uLights;
uniform vec2 uTurn, uSlow;
${LIGHTS}
float deepAt(sampler2D form, vec2 p) {
  vec2 at = p * ${FINE.toFixed(1)} + ${(ROOM_AT - 0.5).toFixed(1)}, i = floor(at), f = at - i, a = 1. - f;
  vec2 w0 = a * a * a / 6., w3 = f * f * f / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w2 = 1. - w0 - w1 - w3;
  vec2 low = w0 + w1, high = w2 + w3, size = vec2(textureSize(form, 0));
  vec2 from = (i - .5 + w1 / low) / size, to = (i + 1.5 + w3 / high) / size;
  return low.y * (low.x * texture(form, from).w + high.x * texture(form, vec2(to.x, from.y)).w)
    + high.y * (low.x * texture(form, vec2(from.x, to.y)).w + high.x * texture(form, to).w);
}
vec4 cutOf(sampler2D form, vec2 p) {
  float px = 1. / uCell.z, d = deepAt(form, p);
  if (d < -.03) return vec4(0.);
  float inside = clamp(d / px + .5, 0., 1.), thin = max(1.2 * px, .0042), e = .012;
  vec2 way = vec2(deepAt(form, p + vec2(e, 0.)) - deepAt(form, p - vec2(e, 0.)), deepAt(form, p + vec2(0., e)) - deepAt(form, p - vec2(0., e))) / (2. * e);
  float firm = min(1., length(way));
  way /= max(length(way), .2);
  // Two walls run down to a sharp foot. The light comes from above: it falls on the lower one, all the way up to the
  // edge, and the upper one hangs over in its own shade.
  float low = -dot(way, uTurn), edge = 1. - clamp(d / .085, 0., 1.), lit = smoothstep(-.12, .42, low);
  // Beside the cut the block's face is whole: only its sharp edge takes the light below it, and is dark above it.
  vec3 beside = WHITE * .3 * max(low, 0.) * bell((d + 1.3 * thin) / thin);
  float hollow = .75 * max(-low, 0.) * exp(min(d, 0.) / .008);
  // What stands behind the block is seen through both, bent aside: the lamps as strips, and the two lights.
  vec2 bent = p + uCell.xy / uCell.z + way * (.3 + .25 * edge);
  float strips = lamps(.41 * bent.x + .3 * bent.y + uSlow.x * .159), more = lamps(.3 * bent.x - .47 * bent.y - uSlow.y * .159);
  float cold = bell((p.x + .5 * way.x - uLights.x) / .9), warm = bell((p.x + .5 * way.x - uLights.y) / .9);
  vec3 light = mix(WHITE, WARM, .1 + .14 * way.x) * (mix(.5, 1.75, edge * edge) + .55 * strips) * (.6 + .5 * max(low, 0.));
  vec3 dark = mix(COLD, WHITE, .4) * (.007 + .045 * (1. - edge) + .24 * strips * (1. - .85 * edge) + .05 * more)
    + (COLD * cold + WARM * warm) * .09 * (1. - .8 * edge);
  vec3 seen = mix(dark, light, lit) * (.9 + .25 * max(cold, warm) * uLights.z);
  // The foot of the cut is a line of light, and so is its lower edge.
  seen += WHITE * smoothstep(.9, .5, firm) * .22 * smoothstep(.02, .05, d);
  seen += WHITE * bell((d - .8 * thin) / thin) * mix(.1, 1., lit);
  seen += mix(COLD, WARM, step(0., way.x)) * bell((d - 3.2 * thin) / (1.4 * thin)) * .2;
  seen = seenAs(seen);
  seen *= mix(uInk, vec3(1.), .1 + .6 * smoothstep(.7, 1., seen.g));
  return vec4(seen * inside + seenAs(beside) * (1. - inside), max(inside * mix(.72, .92, lit), hollow * (1. - inside)));
}
void main() {
  vec2 p = (vAt - uCell.xy) / uCell.z;
  float px = 1. / uCell.z, fresher = uLine.z >= 1. ? 1. : clamp((uLine.x - p.y) / px + .5, 0., 1.);
  color = vec4(0.);
  if (fresher > 0.) color = cutOf(uPicture1, p) * fresher;
  if (fresher < 1.) color += cutOf(uPicture2, p) * (1. - fresher);
  if (uLine.y > 0.) {
    // The line itself, and what it has just cut is still bright.
    float off = p.y - uLine.x, wide = bell((p.x - .31) / .3);
    float fresh = off < 0. ? exp(off * 9.) : 0.;
    color.rgb += uLine.y * (vec3(1., .95, .86) * bell(off / (1.4 * px)) * wide * 1.2 + vec3(.55, .42, .26) * exp(-abs(off) * 26.) * wide * .6 + color.rgb * fresh * .5);
  }
  color.rgb *= uLights.w;
  color.a *= uLights.w;
}`;
