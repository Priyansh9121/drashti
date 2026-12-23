/*
 * Whirlwind's drawing (whirlwind31.ts). Colours are the canvas's own display values, premultiplied, as every native
 * slide picture here is. uView: the slide's width in heights, the viewer's distance, one pixel. uLight: how far the
 * crack has run, how much of the next ground, the whirlwind's glow, the burst's flash, where the last glint is, the
 * shade behind it all.
 */
const HEAD = `#version 300 es
precision highp float;
uniform vec3 uView;
uniform float uLight[7];
const vec3 GOLD = vec3(1., .75, .32);
const vec3 PALE = vec3(1., .93, .76);
// In flight a pure red is an ember: saturated red coming and going is a flash of its own kind (W3C's 2.3.1: 80% red or
// more, in linear light), as light as the red it was: a brighter one would flash as it left. Only what is over 76% is
// touched, so every other colour, and red at rest, is as it was.
vec3 ember(vec3 c) {
  const vec3 SEEN = vec3(.2126, .7152, .0722);
  vec3 light = pow(max(c, 0.), vec3(2.2)), was = light;
  light.gb += vec2(.75, .25) * max(0., .32 * light.r - light.g - light.b);
  return pow(light * dot(was, SEEN) / max(dot(light, SEEN), 1e-5), vec3(1. / 2.2));
}
`;
const PROJECT = `
vec4 seen(vec3 at) {
  float far = uView.y - at.z;
  return vec4(at.x * 2. * uView.y / uView.x, at.y * 2. * uView.y, 1.0513 * far - .2051, far);
}
`;

export const WHIRLWIND_SHADERS31 = {
  full: `${HEAD}
out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(vAt, 0., 1.);
}`,

  /** The two slides' own soft grounds, a little darker behind the whirlwind, with its light. */
  ground: `${HEAD}
uniform sampler2D uOldGround, uNextGround;
uniform float uTurn;
in vec2 vAt;
out vec4 color;
void main() {
  vec2 uv = vec2(vAt.x, -vAt.y) * .5 + .5;
  vec4 ground = mix(texture(uOldGround, uv), texture(uNextGround, uv), uLight[1]);
  vec2 at = vAt * vec2(uView.x, 1.) * .5;
  // A dark ground needs little shade for the gold to show; a pale one more.
  float shade = uLight[5] * mix(.16, .26, max(ground.r, ground.g)) * mix(1., 1.5, smoothstep(.1, 1., length(at)));
  ground = vec4(ground.rgb * (1. - shade * vec3(.8, 1., 1.22)), ground.a + (1. - ground.a) * shade);
  ground.rgb = ember(ground.rgb);
  // The whirlwind's own light, seen as its tiles are, from above: a bright heart and three arms turning with them.
  vec2 lean = vec2(at.x - .09 * at.y, (at.y + .09 * at.x + .1) * 1.75);
  float reach = length(lean), open = uLight[6];
  float arms = .5 + .5 * cos(3. * (atan(lean.x, -lean.y) - uTurn) + 9.5 * sqrt(reach / open));
  float heart = exp(-reach * reach * 9. / (open * open)), veil = exp(-reach * reach * 1.9 / (open * open));
  vec3 light = (GOLD * vec3(1., .88, .62) * veil * (.10 + .42 * arms * arms * arms) + mix(GOLD, PALE, .5) * heart * .5) * uLight[2];
  light += mix(GOLD, PALE, .4) * exp(-dot(at, at) * 7.) * uLight[3] * .85;
  color = vec4(ground.rgb + light * (1. - ground.rgb), max(ground.a, max(light.r, light.g)));
}`,

  pieceVertex: `${HEAD}${PROJECT}
layout(location = 0) in vec3 aHome;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aWhich;
uniform highp sampler2D uPose;
out vec3 vHome, vWorld, vNormal;
out float vEdge;
flat out vec4 vState;
flat out vec4 vHold;
vec3 turn(vec4 q, vec3 v) { return 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  int i = int(aWhich.y);
  vec4 move = texelFetch(uPose, ivec2(0, i), 0), q = texelFetch(uPose, ivec2(1, i), 0);
  vState = texelFetch(uPose, ivec2(2, i), 0);
  vHold = vec4(texelFetch(uPose, ivec2(3, i), 0).xy, move.w, aWhich.z);
  // At rest both turns are exactly nothing: neighbours keep the very same corners.
  vWorld = aHome + turn(q, vec3(aHome.xy - vHold.xy, aHome.z)) + move.xyz;
  vNormal = aNormal + turn(q, aNormal);
  vHome = aHome;
  vEdge = aWhich.x;
  gl_Position = seen(vWorld);
}`,

  /** A gilded tile: the old slide on its front, the next on its back, gold round every edge. */
  piece: `${HEAD}
uniform sampler2D uOld, uNext, uOldGround, uNextGround;
in vec3 vHome, vWorld, vNormal;
in float vEdge;
flat in vec4 vState, vHold;
out vec4 color;
vec3 metal(vec3 n, vec3 eye) {
  vec3 r = reflect(-eye, n);
  float up = r.y * .5 + .5;
  vec3 c = mix(vec3(.16, .08, .02), vec3(.82, .58, .20), smoothstep(.05, .7, up));
  float strip = smoothstep(.60, .70, up) * (1. - smoothstep(.76, .92, up)) * .5;
  return mix(c, PALE, min(1., strip + pow(max(dot(r, normalize(vec3(-.45, .55, .7))), 0.), 16.)));
}
void main() {
  float away = vHold.z, side = vHold.w, px = uView.z;
  vec3 eye = normalize(vec3(0., 0., uView.y) - vWorld), n = normalize(vNormal);
  vec2 at = vHome.xy;
  if (side > .5) at.x = 2. * vHold.x - at.x;
  vec2 uv = vec2(at.x / uView.x + .5, .5 - at.y);
  float soft = away * vState.w * 2.6;
  vec4 old = texture(uOld, uv, soft), next = texture(uNext, uv, soft);
  vec4 face = side > .5 ? next : mix(old, next, vState.x);
  // A slide with no ground of its own flies as smoked glass, so its pieces still read as pieces.
  face += (1. - face.a) * away * vec4(.10, .075, .05, .55);
  // The hall's light on a turning tile: a key from above, the whirlwind's own light, and a sheen that slides across it.
  vec3 heart = normalize(vec3(-vWorld.x, .1, -.2 - vWorld.z));
  float lit = .52 + .70 * max(dot(n, normalize(vec3(-.35, .5, .8))), 0.) + .45 * max(dot(n, heart), 0.) * uLight[2];
  // The tile as a whole, its words and grain left out. A white one stays white paper whichever way it is turned, or it
  // would flash at the hall as it turns.
  float lod = -log2(px * 6.);
  vec3 mean = (side > .5 ? texture(uNext, uv, lod) : mix(texture(uOld, uv, lod), texture(uNext, uv, lod), vState.x)).rgb;
  float pale = smoothstep(.55, .95, dot(mean, vec3(.3, .5, .2))) * .7;
  lit = mix(lit, .82, pale);
  vec3 bent = normalize(n + vec3(vHome.xy - vHold.xy, 0.) * 3.2);
  vec3 back = reflect(-eye, bent);
  float sheen = pow(max(dot(back, normalize(vec3(-.4, .5, .75))), 0.), 46.) * .42;
  sheen += (smoothstep(.0, .55, back.y) * (1. - smoothstep(.55, .95, back.y)) + smoothstep(.1, .9, -back.y) * .4) * .13;
  float deep = 1. - smoothstep(-1.25, .15, vWorld.z);
  vec3 flying = face.rgb * lit * mix(vec3(1., .88, .74), vec3(1.), smoothstep(.45, 1., lit)) * mix(vec3(1.), vec3(.60, .47, .38), deep * (1. - pale)) + mix(GOLD, PALE, .45) * sheen * (1. - .6 * deep) * face.a;
  // A tile far brighter or darker than the ground it goes past lets some of it through: it never goes by as a flash.
  vec2 here = vWorld.xy * uView.y / (uView.y - vWorld.z) / vec2(uView.x, -1.) + .5;
  vec4 behind = mix(texture(uOldGround, here), texture(uNextGround, here), uLight[1]) * vec4(vec3(.85), 1.);
  float apart = abs(dot(mean * lit - behind.rgb, vec3(.3, .5, .2)));
  flying = ember(mix(flying, behind.rgb, .5 * smoothstep(.1, .4, apart) * behind.a));
  vec3 paint = mix(face.rgb, flying, away);
  // Gold round the edge: a bevel in flight, a line of light as it cracks and as it closes.
  float line = 1. - smoothstep(px * .5, px * 1.9, vEdge), small = min(1., sqrt(uView.x / 1.78));
  float glow = exp(-vEdge / (.0055 * small)), wide = exp(-vEdge / (.02 * small));
  vec3 bevel = metal(normalize(bent + vec3(.0, .35, .1)), eye);
  float rim = (1. - smoothstep(.0017, .0028, vEdge)) * away;
  paint = mix(paint, bevel * (1. - .45 * deep), rim);
  float run = uLight[0] - length(vHome.xy) / length(vec2(uView.x, 1.) * .5);
  float cracked = smoothstep(0., .05, run) * (1. - vState.x), fresh = cracked * exp(-run * 5.);
  float across = (vHome.x + vHome.y * .55) / (uView.x * .5 + .275) - uLight[4];
  float glint = exp(-across * across * 150.) * vState.x * (1. - away);
  float seam = cracked * (1. - away) * (.75 * line + .25 * glow) + fresh * (glow * .7 + wide * .16);
  seam += vState.y * away * (glow * .7 + wide * .12);
  seam += vState.z * (1. - away * .75) * (line * .55 + glow * .3) + glint * (line * 1.1 + glow * .7 + .05);
  vec3 hot = mix(GOLD, PALE, clamp(fresh + glint * .55 + vState.y * .4, 0., 1.));
  // On a pale slide a pale line would vanish: there the gold is deeper.
  hot = mix(hot, vec3(.80, .50, .09), smoothstep(.55, .95, dot(face.rgb, vec3(.3, .5, .2))) * .8);
  if (side > 1.5) {
    paint = metal(bent, eye) * (1. - .5 * deep) + hot * vState.y * .5;
    face.a = 1.;
    seam = 0.;
    if (away <= 0.) discard;
  }
  seam = min(seam, 1.);
  color = vec4(mix(paint, hot, seam * (.35 + .65 * seam)) + hot * seam * .12, max(face.a, seam));
  color.rgb = min(color.rgb, vec3(1.));
}`,

  sparkVertex: `${HEAD}${PROJECT}
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
out vec2 vAt;
flat out float vBright, vLong;
void main() {
  int k = gl_VertexID < 3 ? gl_VertexID : gl_VertexID == 3 ? 2 : gl_VertexID == 4 ? 1 : 3;
  vec2 corner = vec2(k & 1, (k >> 1) * 2 - 1);
  vec4 a = seen(aFrom.xyz), b = seen(aTo.xyz);
  vec2 shape = vec2(uView.x, 1.) * .5;
  vec2 from = a.xy / a.w * shape, to = b.xy / b.w * shape, along = to - from;
  float size = max(aFrom.w * uView.y / b.w, uView.z * .8), bright = aTo.w;
  if (b.w < .25 || a.w < .25 || bright <= 0.) bright = 0.;
  float far = length(along);
  along = far > 1e-6 ? along / far : vec2(0., 1.);
  vec2 at = mix(from, to + along * size * 3., corner.x) + vec2(-along.y, along.x) * corner.y * size * 3.;
  vLong = max(far / size, .5);
  vAt = vec2(corner.x * (far / size + 3.), corner.y * 3.);
  vBright = bright;
  gl_Position = vec4(bright > 0. ? at / shape : vec2(3.), b.z / b.w, 1.);
}`,

  /** A spark and its trail: white-gold at its head, gone at its tail. */
  spark: `${HEAD}
in vec2 vAt;
flat in float vBright, vLong;
out vec4 color;
void main() {
  // vAt is in its own widths: a thin tail, a round glowing head.
  float tail = clamp(vAt.x / vLong, 0., 1.), beyond = max(vAt.x - vLong, 0.);
  float off2 = vAt.y * vAt.y + beyond * beyond;
  float head = vAt.x - vLong;
  float light = vBright * (exp(-off2 * 1.1) * tail * tail * .55 + exp(-(head * head + vAt.y * vAt.y) * .55) + .14 * tail * (1. - smoothstep(0., 9., off2)));
  light = min(1., light);
  color = vec4(mix(GOLD, PALE, .25 + .75 * light) * light, light * .4);
}`,
};
