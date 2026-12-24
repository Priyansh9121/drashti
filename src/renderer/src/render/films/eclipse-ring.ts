import {
  blend,
  easeIn,
  easeInOut,
  easeOut,
  mix,
  part,
  smooth,
  type Film,
  type FilmColours,
  type FilmFrame,
} from './film';
import { shaderFilm } from './shader-film';

/*
 * Eclipse ring: a thread of light opens into a ring round a dark disc, with one bright bead on it. The bead runs out
 * along the edge and draws the plate and its words from the dark; the ring stays beside the name. Going, the light
 * wanes round the ring to one last bead, and the plate goes dark with it.
 */

const LEAD = 138;
const REST_R = 42;

function moment(f: FilmFrame) {
  const { ms, phase } = f;
  if (phase === 'rest') {
    return {
      r: REST_R,
      ring: 1,
      corona: 0.5,
      bead: 0.62,
      front: 1.3,
      run: 0,
      wane: 0,
      plate: 1,
    };
  }
  if (phase === 'in') {
    const open = easeOut(part(ms, 0, 560), 4);
    const small = easeInOut(part(ms, 620, 1180));
    const run = easeInOut(part(ms, 640, 1440));
    return {
      r: mix(mix(6, 96, open), REST_R, small),
      ring: smooth(part(ms, 0, 200)),
      corona: mix(1.25 * smooth(part(ms, 60, 480)), 0.5, smooth(part(ms, 640, 1500))),
      bead: smooth(part(ms, 330, 560)) * mix(1.5, 0.62, smooth(part(ms, 700, 1300))),
      front: run * 1.3,
      run: smooth(part(ms, 600, 700)) * (1 - smooth(part(ms, 1330, f.inMs - 20))),
      wane: 0,
      plate: 1,
    };
  }
  return {
    r: REST_R + 5 * smooth(part(ms, 200, 640)),
    ring: 1,
    corona: 0.5 + 0.5 * smooth(part(ms, 60, 300)) - 0.9 * smooth(part(ms, 330, 640)),
    bead: 0.62 + 1.1 * smooth(part(ms, 330, 560)) - 1.72 * smooth(part(ms, 600, f.outMs)),
    front: 1.3 * (1 - easeIn(part(ms, 40, 460), 1.7)),
    run: 0,
    wane: easeInOut(part(ms, 180, 620)),
    plate: 1 - smooth(part(ms, 200, 500)),
  };
}

const GLSL = `
uniform vec4 uRing;    // middle x, radius, how lit, crown of light
uniform vec4 uRun;     // how far the light has run (0 to 1.3 of the plate), the running bead, wane, plate
uniform vec2 uBead;     // the ring's own bead, the shadow under the words
const float TAU = 6.2831853;

vec4 film(vec2 p) {
  vec4 c = vec4(0.0);
  vec2 half_ = uHalf;
  float left = uRing.x;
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
    float from = length((p - vec2(left, 0.0)) * vec2(1.0, 1.35));
    vec3 glass = uGround * (0.75 + 0.55 * smoothstep(-half_.y, half_.y, p.y));
    glass += uLight * (0.085 * exp(-from / 150.0) + 0.018 * exp(-from / 520.0)) * (0.6 + 0.6 * uRing.w);
    glass += uLight * 0.010 * smoothstep(0.35, 0.8, noise(p * vec2(0.0007, 0.0040) + 0.3).y);
    // Edges: a hair of light above, less below.
    float edge = smoothstep(2.0, 0.4, abs(d + 1.1));
    float high = smoothstep(-0.2, 1.0, p.y / half_.y);
    glass += uLight * edge * (0.24 + 0.50 * high * mix(1.0, 0.45, smoothstep(0.0, 1.0, across)));
    // Deeper than it is thick: a second, dim edge within.
    glass += uLight * 0.05 * smoothstep(1.4, 0.2, abs(d + 7.0)) * (1.0 - high);
    // The front of the light, soft, as it passes.
    float front = (across - uRun.x + 0.10) / 0.085;
    glass += uLight * 0.20 * exp(-front * front) * uRun.y;
    // The words stand a little off it: their own faint glow and shadow.
    glass *= 1.0 - 0.55 * words(p + vec2(-1.6, 2.4), 2.2) * uBead.y;
    c = over(c, vec4(glass, 1.0) * cover * mix(0.93, 1.0, uOpacity) * uOpacity);
  }
  // The bead on its way along the upper edge.
  if (uRun.y > 0.001) {
    // It leaves the ring where it sat, comes up to the edge and runs along it to the far corner.
    vec2 from = vec2(left, 0.0) + uRing.y * vec2(cos(0.86), sin(0.86));
    vec2 at = vec2(clamp((uRun.x / 1.3 * 1.04 - 0.02) * 2.0 * half_.x - half_.x, from.x, half_.x - 12.0), 0.0);
    at.y = mix(from.y, half_.y - 1.0, smoothstep(0.0, 90.0, at.x - from.x));
    vec2 q = p - at;
    float tail = smoothstep(0.0, 1.0, 1.0 + q.x / 230.0) * step(q.x, 0.0) * exp(-abs(q.y) / 1.3);
    float glow = exp(-dot(q, q) / 14.0) * 2.4 + 5.0 / (9.0 + dot(q * vec2(0.55, 1.0), q * vec2(0.55, 1.0))) + 0.10 * exp(-length(q) / 34.0);
    vec3 light = mix(uLight, vec3(1.0), 0.55) * (glow + tail * 0.8) * uRun.y;
    c = over(c, vec4(light, clamp(max(light.r, light.g), 0.0, 1.0)));
  }
  // The dark disc and its ring.
  vec2 q = p - vec2(left, 0.0);
  float r = length(q);
  float turn = atan(q.y, q.x);
  if (r < uRing.y + 190.0 && uRing.z > 0.001) {
    float off = r - uRing.y;
    vec4 disc = vec4(uGround * 0.22, 1.0) * inside(off) * smoothstep(0.0, 14.0, uRing.y) * uRing.z;
    c = over(c, disc * mix(1.0, uRun.w, min(uRun.z * 1.7, 1.0)));
    // Waning: the light leaves from the far side round to where the bead sits.
    float beadAt = 0.86;
    float from = abs(mod(turn - beadAt + TAU * 0.5, TAU) - TAU * 0.5) / (TAU * 0.5);
    float lit = 1.0 - smoothstep(1.0 - uRun.z * 1.06 - 0.10, 1.0 - uRun.z * 1.06 + 0.04, from) * step(0.001, uRun.z);
    float thin = mix(1.5, 1.05, smoothstep(40.0, 96.0, uRing.y));
    float line = exp(-off * off / (thin * thin)) * 1.5;
    float streams = noise(vec2(turn / TAU * 2.0, r * 0.0014 - uRing.y * 0.0014)).x * 0.65 + noise(vec2(turn / TAU * 5.0 + 0.4, 0.2)).z * 0.55;
    float out_ = max(off, 0.0);
    float crown = exp(-out_ / (uRing.y * 0.16)) * 0.42 + exp(-out_ / (uRing.y * (0.25 + 0.55 * streams))) * 0.26 * streams;
    crown *= step(0.0, off) + exp(off / 1.8) * step(off, 0.0);
    float inner = exp(min(off, 0.0) / 5.0) * 0.10 * step(off, 0.0);
    vec3 light = uLight * (line + (crown + inner) * uRing.w) * lit * uRing.z;
    light += vec3(1.0) * line * 0.35 * lit * uRing.z;
    // The bead: the one place the light comes straight through.
    vec2 b = q - uRing.y * vec2(cos(beadAt), sin(beadAt));
    float near_ = dot(b, b);
    float big = uRing.y / 42.0;
    float shine = exp(-near_ / (9.0 * big)) * 2.6 + 6.0 * big / (12.0 * big + near_) + 0.16 * exp(-sqrt(near_) / (15.0 * big));
    light += mix(uLight, vec3(1.0), 0.6) * shine * uBead.x * uRing.z;
    c = over(c, vec4(light, clamp(max(light.r, light.g), 0.0, 1.0)));
  }
  return c;
}
`;

const inks = ({ ink, light }: FilmColours) => [ink, blend(ink, light, 0.5)];

export const eclipseRing: Film = {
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
        uRing: [-f.box.w / 2 + 12 + LEAD / 2, m.r, m.ring, m.corona],
        uRun: [m.front, m.run, m.wane, m.plate],
        uBead: [
          m.bead * (1 - 0.75 * m.run),
          f.phase === 'rest' ? 1 : f.phase === 'in' ? smooth(part(f.ms, 1150, 1700)) : 1 - part(f.ms, 0, 160),
        ],
      };
    },
    inks,
  ),
};
