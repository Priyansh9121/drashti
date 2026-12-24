import {
  blend,
  easeIn,
  easeInOut,
  mix,
  part,
  smooth,
  type Film,
  type FilmColours,
  type FilmFrame,
} from './film';
import { shaderFilm } from './shader-film';

/*
 * Circle of light: a spark draws a ring round, once, and leaves it to run out along the edge; where it has passed, the
 * dark glass and its words are there, and the ring stays lit beside the name. Going, the spark runs round once more and
 * takes the light with it to one last point.
 */

const LEAD = 138;
const REST_R = 42;

function moment(f: FilmFrame) {
  const { ms, phase } = f;
  if (phase === 'rest')
    return { r: REST_R, glow: 0.5, from: 0, to: 1, spark: 0.62, hot: 0, front: 1.3, run: 0, plate: 1 };
  if (phase === 'in') {
    const drawn = easeInOut(part(ms, 40, 700));
    return {
      r: mix(64, REST_R, easeInOut(part(ms, 560, 1180))),
      glow: mix(1.15, 0.5, smooth(part(ms, 700, 1500))),
      from: 0,
      to: drawn,
      spark: smooth(part(ms, 0, 90)) * mix(1.9, 0.62, smooth(part(ms, 680, 1300))),
      hot: 1 - smooth(part(ms, 640, 1300)),
      front: easeInOut(part(ms, 660, 1440)) * 1.3,
      run: smooth(part(ms, 640, 740)) * (1 - smooth(part(ms, 1330, f.inMs - 20))),
      // Nothing of it before the ring has closed.
      plate: smooth(part(ms, 650, 800)),
    };
  }
  return {
    r: REST_R + 6 * smooth(part(ms, 120, 600)),
    glow: 0.5 + 0.5 * smooth(part(ms, 60, 300)),
    from: easeInOut(part(ms, 60, 590)),
    to: 1,
    spark: (0.62 + 1.1 * smooth(part(ms, 40, 200))) * (1 - smooth(part(ms, 560, f.outMs - 20))),
    hot: 0,
    front: 1.3 * (1 - easeIn(part(ms, 40, 460), 1.7)),
    run: 0,
    plate: 1 - smooth(part(ms, 200, 500)),
  };
}

const GLSL = `
uniform vec4 uRing;    // middle x, radius, glow, the spark's brightness
uniform vec4 uDrawn;   // the ring is lit from here to here (0 to 1 round it), how hot where just drawn, the spark's place
uniform vec4 uRun;     // how far the light has run (0 to 1.3 of the plate), the running spark, the words' shadow, plate
const float TAU = 6.2831853, START = 0.86;
vec2 onRing(float along) { float a = START - TAU * along; return uRing.y * vec2(cos(a), sin(a)); }

vec4 film(vec2 p) {
  vec4 c = vec4(0.0);
  vec2 half_ = uHalf;
  vec2 q = p - vec2(uRing.x, 0.0);
  float r = length(q), off = r - uRing.y;
  // The plate: black glass, there only as far as the light has reached.
  float across = (p.x + half_.x) / (2.0 * half_.x);
  float grain = noise(p * 0.0021).x - 0.5;
  float seen = smoothstep(uRun.x + 0.02, uRun.x - 0.26, across + grain * 0.10) * uRun.w;
  float d = box(p, half_, 16.0);
  float shade = 0.42 * smoothstep(30.0, -26.0, box(p + vec2(-5.0, 13.0), half_, 24.0)) * seen;
  c = vec4(0.0, 0.0, 0.0, shade);
  float cover = inside(d) * seen;
  if (cover > 0.0) {
    // Lit by the ring: brightest beside it, falling away along the plate, and from above left.
    float from = length(q * vec2(1.0, 1.35));
    vec3 glass = uGround * (0.75 + 0.55 * smoothstep(-half_.y, half_.y, p.y));
    glass += uLight * (0.085 * exp(-from / 150.0) + 0.018 * exp(-from / 520.0)) * (0.6 + 0.6 * uRing.z);
    glass += uLight * 0.010 * smoothstep(0.35, 0.8, noise(p * vec2(0.0007, 0.0040) + 0.3).y);
    // Within the ring the glass is deeper.
    glass = mix(glass, uGround * (0.42 + 0.30 * smoothstep(-uRing.y, uRing.y, q.y - q.x)), smoothstep(1.0, -3.0, off) * 0.86);
    // Edges: a hair of light above, less below.
    float edge = smoothstep(2.0, 0.4, abs(d + 1.1) * fine(1.7));
    float high = smoothstep(-0.2, 1.0, p.y / half_.y);
    glass += uLight * edge * (0.24 + 0.50 * high * mix(1.0, 0.45, smoothstep(0.0, 1.0, across)));
    // Deeper than it is thick: a second, dim edge within.
    glass += uLight * 0.05 * smoothstep(1.4, 0.2, abs(d + 7.0)) * (1.0 - high);
    // The front of the light, soft, as it passes.
    float front = (across - uRun.x + 0.10) / 0.085;
    glass += uLight * 0.20 * exp(-front * front) * uRun.y;
    // The words stand a little off it: their own faint shadow.
    glass *= 1.0 - 0.55 * words(p + vec2(-1.6, 2.4), 2.2) * uRun.z;
    c = over(c, vec4(glass, 1.0) * cover * mix(0.93, 1.0, uOpacity) * uOpacity);
  }
  // The spark on its way along the upper edge.
  if (uRun.y > 0.001) {
    // It leaves the ring where it closed, comes up to the edge and runs along it to the far corner.
    vec2 from = vec2(uRing.x, 0.0) + onRing(0.0);
    vec2 at = vec2(clamp((uRun.x / 1.3 * 1.04 - 0.02) * 2.0 * half_.x - half_.x, from.x, half_.x - 12.0), 0.0);
    at.y = mix(from.y, half_.y - 1.0, smoothstep(0.0, 90.0, at.x - from.x));
    vec2 b = p - at;
    float tail = smoothstep(from.x - 2.0, from.x + 40.0, p.x) * smoothstep(0.0, 1.0, 1.0 + b.x / 230.0) * step(b.x, 0.0) * exp(-abs(b.y) / 1.3);
    float glow = exp(-dot(b, b) / 14.0) * 2.4 + 5.0 / (9.0 + dot(b * vec2(0.55, 1.0), b * vec2(0.55, 1.0))) + 0.10 * exp(-length(b) / 34.0);
    vec3 light = mix(uLight, vec3(1.0), 0.55) * (glow + tail * 0.8) * uRun.y;
    c = over(c, vec4(light, clamp(max(light.r, light.g), 0.0, 1.0)));
  }
  // The ring, as much of it as is drawn: how far p is from it, or from its nearer end.
  if (r < uRing.y + 190.0) {
    float along = fract((START - atan(q.y, q.x)) / TAU), away = abs(off);
    if ((uDrawn.x > 0.0 || uDrawn.y < 1.0) && (along < uDrawn.x || along > uDrawn.y)) {
      float first = length(q - onRing(uDrawn.x)), last = length(q - onRing(uDrawn.y));
      along = first < last ? uDrawn.x : uDrawn.y;
      away = min(first, last);
    }
    float big = uRing.y / 42.0;
    float there = smoothstep(0.0, 0.012, uDrawn.y - uDrawn.x);
    float fresh = 1.0 + 0.9 * uDrawn.z * exp(-max(uDrawn.y - along, 0.0) * 4.0);
    float core = away * fine(1.7), line = exp(-core * core / 1.5) * 1.5;
    // Over a bright picture it has a little shadow of its own to be seen by.
    c = over(c, vec4(0.0, 0.0, 0.0, 0.34 * exp(-away / 9.0) * there * (1.0 - cover)));
    // It shines alike to both sides, a little less within.
    float halo = (exp(-away / (6.5 * big)) * 0.40 + exp(-away / (21.0 * big)) * 0.15) * mix(1.0, 0.62, smoothstep(2.0, -6.0, off));
    line *= fresh;
    vec3 light = (uLight * (line + halo * uRing.z * (1.0 + 0.3 * uDrawn.z)) + vec3(1.0) * line * 0.35) * there;
    // The spark: where the ring is being drawn, and at rest where it closed.
    vec2 b = q - onRing(uDrawn.w);
    float near_ = dot(b, b);
    float shine = exp(-near_ / (9.0 * big)) * 2.6 + 6.0 * big / (12.0 * big + near_) + 0.16 * exp(-sqrt(near_) / (15.0 * big));
    light += mix(uLight, vec3(1.0), 0.6) * shine * uRing.w;
    c = over(c, vec4(light, clamp(max(light.r, light.g), 0.0, 1.0)));
  }
  return c;
}
`;

const inks = ({ ink, light }: FilmColours) => [ink, blend(ink, light, 0.5)];

export const circleOfLight: Film = {
  font: 'Noto Serif',
  type: [
    [52, 700, 0],
    [28, 400, 0.02],
    [25, 400, 0.02],
  ],
  pad: [24, 60, 26, 12],
  lead: LEAD,
  bleed: [96, 60, 96, 110],
  colours: { ground: '#10131c', ink: '#fffaf0', light: '#ffd99a' },
  line: (colours, line) => ({ color: inks(colours)[line] ?? inks(colours).at(-1) }),
  words({ phase, ms, box, inMs }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      // Uncovered by the light as it passes, never ahead of it.
      const front = easeInOut(part(ms, 700, 1500 + line * 40)) * 1.3 * box.w - LEAD;
      return {
        opacity: 0.35 + 0.65 * smooth(part(ms, 900, inMs)),
        to: Math.min(1, Math.max(0, front / (box.w - LEAD - 60))),
      };
    }
    return { opacity: 1 - smooth(part(ms, 0, 300 + line * 30)), to: 1 };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 16)',
    background: `radial-gradient(circle at calc(var(--film) * 81) 50%, ${ground} 0 calc(var(--film) * 40), ${light} calc(var(--film) * 41) calc(var(--film) * 43), color-mix(in srgb, ${light} 34%, ${ground}) calc(var(--film) * 45), ${ground} calc(var(--film) * 120))`,
    boxShadow: `inset 0 1px 0 color-mix(in srgb, ${light} 60%, transparent), 0 calc(var(--film) * 12) calc(var(--film) * 28) rgba(0, 0, 0, 0.42)`,
  }),
  make: shaderFilm(
    GLSL,
    (f) => {
      const m = moment(f);
      return {
        uRing: [-f.box.w / 2 + 12 + LEAD / 2, m.r, m.glow, m.spark * (1 - 0.75 * m.run)],
        uDrawn: [m.from, m.to, m.hot, f.phase === 'out' ? 1 + m.from : m.to],
        uRun: [
          m.front,
          m.run,
          f.phase === 'rest' ? 1 : f.phase === 'in' ? smooth(part(f.ms, 1150, 1700)) : 1 - part(f.ms, 0, 160),
          m.plate,
        ],
      };
    },
    inks,
  ),
};
