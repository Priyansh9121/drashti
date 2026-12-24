import { easeIn, easeInOut, easeOut, mix, part, smooth, type Film, type FilmFrame } from './film';
import { shaderFilm } from './shader-film';

/*
 * Crystal slab: a thick slab of clear dark glass turns in from the side in true perspective and comes to rest square
 * to the hall; one light runs through it from end to end, and the words are lit where it passes. Going, it turns away
 * on its own middle until only its bright edge is left, and that closes.
 */

const SETTLE = 5600;
/** Half as thick as it is. */
const THICK = 15;

function moment(f: FilmFrame) {
  const { ms, phase } = f;
  const w = f.box.w / 2;
  if (phase === 'rest') return { yaw: 0, x: 0, z: 0, tall: 1, run: 1.6, there: 1, lit: 1 };
  if (phase === 'in') {
    const come = easeOut(part(ms, 0, 1080), 3.4);
    return {
      yaw: mix(-1.48, 0, come),
      x: mix(Math.min(520, w * 1.1), 0, easeOut(part(ms, 0, 1000), 3)),
      z: mix(-260, 0, come),
      tall: 1,
      run: mix(-1.35, 1.6, easeInOut(part(ms, 760, 1640))),
      there: smooth(part(ms, 0, 160)),
      lit: smooth(part(ms, 1000, 1600)),
    };
  }
  const turn = easeIn(part(ms, 60, 500), 2);
  return {
    yaw: mix(0, Math.PI / 2, turn),
    x: 0,
    z: 0,
    tall: 1 - easeIn(part(ms, 470, f.outMs), 2.2),
    run: 1.6,
    there: 1 - smooth(part(ms, f.outMs - 60, f.outMs)),
    lit: 1 - smooth(part(ms, 0, 160)),
  };
}

const GLSL = `
uniform vec4 uTurn;    // cos, sin of its turn, its middle x and depth
uniform vec4 uGlass;   // how tall, where the light runs (-1 to 1 of its length), how much is there, how lit the words
uniform float uBreath;
const float EYE = 1500.0;
const float T = ${THICK.toFixed(1)};

vec3 toSlab(vec3 v) { return vec3(uTurn.x * v.x - uTurn.y * v.z, v.y, uTurn.y * v.x + uTurn.x * v.z); }
float slab(vec3 q, vec3 h) { vec3 a = abs(q) - h + 6.0; return length(max(a, 0.0)) + min(max(a.x, max(a.y, a.z)), 0.0) - 6.0; }
// The room: one long soft lamp above left, a window far right, dark else.
vec3 room(vec3 r) {
  float lamp = smoothstep(0.30, 0.48, r.y) * smoothstep(0.86, 0.62, r.y) * smoothstep(0.75, 0.1, abs(r.x + 0.22));
  float window_ = smoothstep(0.30, 0.10, abs(r.x - 0.62)) * smoothstep(0.55, 0.2, abs(r.y));
  return vec3(1.0, 0.97, 0.92) * lamp * 1.7 + vec3(0.62, 0.74, 1.0) * window_ * 0.5 + vec3(0.05, 0.06, 0.08) * (0.7 + 0.6 * r.y);
}
vec4 film(vec2 p) {
  vec3 h = vec3(uHalf.x, uHalf.y * uGlass.x, T);
  vec4 c = vec4(0.0);
  if (uGlass.x <= 0.002) return c;
  // Its shadow on the picture, as wide as it stands to us.
  vec2 stands = vec2(h.x * abs(uTurn.x) + T * abs(uTurn.y), h.y);
  float shade = 0.40 * smoothstep(34.0, -28.0, box(p - vec2(uTurn.z, 0.0) + vec2(-7.0, 15.0), stands, 22.0)) * uGlass.z;
  c = vec4(0.0, 0.0, 0.0, shade * uOpacity);
  // The front face at rest lies in the picture itself, so that the words on it are exactly their own size.
  vec3 from = toSlab(vec3(-uTurn.z, 0.0, EYE - uTurn.w) + vec3(0.0, 0.0, T));
  vec3 to = toSlab(normalize(vec3(p, -EYE)));
  // Straight to the box round it, then the last steps to its rounded skin.
  vec3 inv = 1.0 / (to + vec3(1e-6));
  vec3 t0 = (-h - from) * inv, t1 = (h - from) * inv;
  vec3 near_ = min(t0, t1), far_ = max(t0, t1);
  float t = max(near_.x, max(near_.y, near_.z)), last = min(far_.x, min(far_.y, far_.z));
  if (t > last + 1.5) return c;
  float d = 0.0, least = 1e3;
  for (int i = 0; i < 9; i++) {
    d = slab(from + to * t, h);
    least = min(least, d);
    if (d < 0.05 || t > last) break;
    t += d;
  }
  float cover = clamp(0.5 - (least - 0.35) * uPixels, 0.0, 1.0) * uGlass.z;
  if (cover <= 0.0) return c;
  vec3 at = from + to * t;
  vec2 e = vec2(0.4, 0.0);
  vec3 n = normalize(vec3(slab(at + e.xyy, h) - slab(at - e.xyy, h), slab(at + e.yxy, h) - slab(at - e.yxy, h), slab(at + e.yyx, h) - slab(at - e.yyx, h)));
  float facing = clamp(-dot(to, n), 0.0, 1.0);
  float glint = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  vec3 away = reflect(to, n);
  vec3 back = vec3(uTurn.x * away.x + uTurn.y * away.z, away.y, -uTurn.y * away.x + uTurn.x * away.z);
  vec3 light = room(back) * (glint + 0.05);
  // Into it: where does the bent ray leave? By a side it was turned back, and that side glows.
  vec3 in_ = refract(to, n, 1.0 / 1.52);
  vec3 inside_ = 1.0 / (in_ + vec3(1e-6));
  vec3 leave = max((-h - at) * inside_, (h - at) * inside_);
  float way = min(leave.x, min(leave.y, leave.z));
  vec3 out_ = at + in_ * way;
  vec3 rim = smoothstep(vec3(7.0), vec3(0.0), h - abs(out_));
  float sides = max(rim.x, rim.y) * step(0.5, rim.z + step(leave.z, way + 0.01)) + step(min(leave.x, leave.y), leave.z - 0.01);
  sides = clamp(sides, 0.0, 1.0);
  float high = smoothstep(-h.y, h.y, out_.y);
  // Clear, dark and a little blue-grey with depth; paler towards the edges where the light gathers.
  vec3 body = uGround * (0.55 + 0.35 * high) * (0.8 + way / 90.0);
  vec3 gathered = uLight * (0.16 + 0.60 * high * high + 0.10 * noise(out_.xy * 0.004).x);
  body = mix(body, gathered, sides * 0.72);
  // A hair of light where two faces meet.
  float turned = 1.0 - max(abs(n.x), max(abs(n.y), abs(n.z)));
  light += uLight * smoothstep(0.03, 0.26, turned) * (0.16 + 0.75 * smoothstep(-0.3, 0.8, n.y) + 0.35 * smoothstep(0.2, 0.9, -n.x));
  // The light that runs through it once.
  float s = (at.x + at.y * 0.35) / h.x - uGlass.y;
  float beam = exp(-s * s * 26.0);
  float trail = exp(-max(-s, 0.0) * 3.0) * step(s, 0.0);
  light += uLight * beam * (0.20 + 1.1 * sides + 0.3 * turned) + uLight * trail * 0.05 * smoothstep(1.6, 1.0, uGlass.y);
  // The words are cut into the back of it: a soft light round them, their shadow deeper in.
  float round_ = words(p, 3.4);
  light += uLight * round_ * round_ * (0.10 * uGlass.w + 0.55 * beam + 0.10 * uBreath);
  body *= 1.0 - 0.55 * words(p + vec2(-2.6, 3.4), 1.8) * uGlass.w;
  light += uLight * uBreath * (0.10 * sides + 0.012);
  // Darker than clear where the words stand, so that they read over anything behind.
  float solid = mix(0.80, 0.93, sides) * uOpacity;
  vec3 seen = body * solid + light * uOpacity;
  return over(c, vec4(seen, max(solid, clamp(max(light.r, light.b), 0.0, 1.0) * uOpacity)) * cover);
}
`;

export const crystalSlab: Film = {
  font: 'Montserrat',
  type: [
    [52, 700, 0],
    [28, 400, 0.02],
    [25, 400, 0.02],
  ],
  pad: [28, 60, 30, 60],
  bleed: [64, 330, 84, 90],
  colours: { ground: '#1b2536', ink: '#ffffff', light: '#dfeaff' },
  settleMs: SETTLE,
  line: ({ ink, light }, line) => ({ color: line === 0 ? ink : `color-mix(in srgb, ${ink} 55%, ${light})` }),
  words({ phase, ms, box }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      // Lit as the light passes.
      const run = mix(-1.35, 1.6, easeInOut(part(ms, 760, 1640)));
      const reach = ((run + 1) / 2) * box.w - 60 + 20 * line;
      return { opacity: smooth(part(ms, 900, 1150)), to: Math.max(0, Math.min(1, reach / (box.w - 120))) };
    }
    return { opacity: 1 - smooth(part(ms, 0, 170)) };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 7)',
    background: `linear-gradient(180deg, color-mix(in srgb, ${light} 16%, ${ground}) 0%, ${ground} 22%, ${ground} 80%, color-mix(in srgb, ${light} 8%, ${ground}) 100%)`,
    boxShadow: `inset 0 0 0 max(1px, calc(var(--film) * 1.2)) color-mix(in srgb, ${light} 55%, transparent), inset 0 0 calc(var(--film) * 16) color-mix(in srgb, ${light} 30%, transparent), 0 calc(var(--film) * 14) calc(var(--film) * 30) rgba(0, 0, 0, 0.4)`,
  }),
  make: shaderFilm(GLSL, (f) => {
    const m = moment(f);
    return {
      uTurn: [Math.cos(m.yaw), Math.sin(m.yaw), m.x, m.z],
      uGlass: [m.tall, m.run, m.there, m.lit],
      uBreath: f.phase === 'rest' ? Math.sin(Math.PI * part(f.ms, 500, SETTLE)) ** 2 : 0,
    };
  }),
};
