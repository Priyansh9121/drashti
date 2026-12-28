/*
 * Rangoli (alpha.32): our Blender render of it (rangoli.py), taken apart. `whole` is all of the powder, the ten lamps
 * unlit; `bare` is the stone with only the plan in chalk; `when` says for each point of these when its powder falls;
 * `light` is what the ten flames add, and under it the same for `around`; `around` is the place about the picture, for
 * screens of another shape. Points are shares of the picture, from its top left corner.
 */

/** The part of the picture that `bare` and `when` are of: its corner and its size, in points of 1920 by 1080. */
export const PLAN = [146, 294, 1624, 724] as const;
/** What `around` shows: its corner and its size, in shares of the picture. */
export const AROUND = [-0.53, -1.05, 2.06, 2.9] as const;
/** `light` holds the picture's own above, and from the second on that of `around`: rows of all. */
const [OWN, BESIDE] = [450 / 644, 454 / 644];
/** The camera: how far it is from the middle of the floor, how much it draws near, and where that middle is seen. */
export const EYE = { far: 3.6, near: 1.375, down: Math.sin((25 * Math.PI) / 180), middle: 563.04 / 1080 };
export const LAMPS = 10;
/** Where their flames stand on the floor. */
export const FLAMES_AT = 1.2375;

const F = (v: number): string => v.toFixed(6);

export const RANGOLI_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D uWhole, uBare, uWhen, uLight, uAround;
uniform vec4 uFrom; // the part of the picture that is seen: its corner and its size
uniform vec3 uNow; // how much of the powder lies, how soft its edge is, seconds
uniform vec3 uEnd; // how far the light at zero has run, how strong it is, how much of it stays
uniform float uLamp[${String(LAMPS)}]; // how each lamp burns
out vec4 ink;
const float TURN = 6.2831853, FAR = ${F(EYE.far)}, NEAR = ${F(EYE.near)}, DOWN = ${F(EYE.down)}, ALONG = ${F(Math.sqrt(1 - EYE.down ** 2))};
const vec4 PLAN = vec4(${PLAN.map((v, i) => F(v / (i % 2 === 0 ? 1920 : 1080))).join(', ')}), AROUND = vec4(${AROUND.map(F).join(', ')});
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wave(float x) { float i = floor(x), f = x - i; f *= f * (3.0 - 2.0 * f); return mix(hash(vec2(i, 3.0)), hash(vec2(i + 1.0, 3.0)), f) - 0.5; }
/** How much of the powder of one point of the plan lies there. */
float lies(ivec2 i, ivec2 most) {
  vec2 m = texelFetch(uWhen, clamp(i, ivec2(0), most), 0).rg * 255.0;
  return smoothstep(0.0, uNow.y, uNow.x * (1.0 + uNow.y) - (floor(m.r + 0.5) * 8.0 + floor(m.g / 32.0 + 0.5)) / 2047.0);
}
void main() {
  vec2 p = uFrom.xy + vec2(vUv.x, 1.0 - vUv.y) * uFrom.zw, q = p;
  // The flames behind sway a little: the higher above their lamps, the more.
  float t = uNow.z, up = smoothstep(0.100, 0.035, p.y) * smoothstep(0.0, 0.02, p.y);
  q.x += up * 0.0022 * (wave(p.x * 31.0 + 40.0 + t * 0.9) + 0.6 * wave(p.x * 31.0 + 90.0 - t * 2.1));
  vec3 whole = texture(uWhole, q).rgb;
  // The powder that has not fallen yet is still chalk on the stone.
  // Far off the picture is out of focus: there the edge of what lies is softer too.
  vec2 size = vec2(textureSize(uWhen, 0)), at = (p - PLAN.xy) / PLAN.zw; int s = at.y < 0.12 ? 3 : at.y < 0.35 ? 2 : 1;
  vec2 g = (at * size - 0.5) / float(s), f = fract(g); ivec2 i = ivec2(floor(g)) * s, most = ivec2(size) - 1;
  vec3 bare = texture(uBare, at).rgb;
  float has = mix(mix(lies(i, most), lies(i + ivec2(s, 0), most), f.x), mix(lies(i + ivec2(0, s), most), lies(i + s, most), f.x), f.y);
  vec2 rim = smoothstep(vec2(0), vec2(0.004, 0.008), 0.5 - abs(at - 0.5));
  vec3 c = mix(whole, mix(bare, whole, has), rim.x * rim.y);
  // Beside the picture, and above and below it, the place goes on.
  vec2 far = (p - AROUND.xy) / AROUND.zw, soft = vec2(0.06, 0.05) * clamp((uFrom.zw - 1.0) * 6.0, 0.001, 1.0);
  vec2 edge = smoothstep(vec2(0), soft, 0.5 - abs(p - 0.5));
  float within = edge.x * edge.y;
  vec3 beside = texture(uAround, far).rgb;
  c = mix(beside, c, within);
  // Where on the floor this is: x to the right, y away from us, one is the rim.
  vec2 v = vec2(p.x - 0.5, (${F(EYE.middle)} - p.y) * 0.5625) / NEAR;
  float deep = min(v.y * FAR / max(DOWN - v.y * ALONG, 0.05), 6.0); vec2 ground = vec2(v.x * (FAR + deep * ALONG), deep);
  float r = length(ground);
  // Each lamp has its share of the light of all, by how near its flame is.
  float turn = atan(ground.x, ground.y) / TURN * ${F(LAMPS)} - 0.5, all = 1e-5, lit = 0.0;
  for (int k = -1; k < 3; k++) {
    float n = floor(turn) + float(k), a = (n + 0.5) * TURN / ${F(LAMPS)}; vec2 d = ground - ${F(FLAMES_AT)} * vec2(sin(a), cos(a));
    float own = max(0.0, 1.0 - abs(turn - n) * 0.5) / pow(dot(d, d) + 0.012, 1.5);
    all += own; lit += own * uLamp[int(mod(n, ${F(LAMPS)}))];
  }
  vec3 near = texture(uLight, vec2(p.x, clamp(p.y, 0.0, 0.996) * ${F(OWN)})).rgb, wide = texture(uLight, vec2(far.x * 0.5, mix(${F(BESIDE)}, 1.0, max(far.y, 0.01)))).rgb;
  c += mix(wide, near, within) * lit / all;
  // At zero a light runs out over the powder, and a little of it stays.
  float powder = smoothstep(0.10, 0.34, max(c.r, max(c.g, c.b))) * smoothstep(0.60, 0.65, r) * smoothstep(1.13, 1.08, r);
  float ring = exp(-pow((r - uEnd.x) / 0.13, 2.0)) * uEnd.y + uEnd.z * smoothstep(uEnd.x + 0.05, uEnd.x - 0.2, r);
  c = 1.0 - pow(1.0 - min(c, 0.985), vec3(1) + vec3(1.45, 1.10, 0.68) * ring * (0.12 + powder));
  // The corners are darker, on a screen of any shape.
  vec2 o = vec2(vUv.x * 2.0 - 1.0, (1.0 - 2.0 * vUv.y) * 0.95 + 0.10);
  c *= mix(vec3(1), vec3(0.60, 0.57, 0.56), smoothstep(0.62, 1.45, length(o)));
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;
