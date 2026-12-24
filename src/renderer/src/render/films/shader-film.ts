import {
  linear,
  luminance,
  part,
  smooth,
  type FilmColours,
  type FilmDrawing,
  type FilmFrame,
  type FilmKit,
  type FilmWords,
} from './film';

const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

/** What every drawing made of one shader starts with. Light is linear until the last line. */
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uHalf, uAt, uPage, uRoom;
uniform float uPixels, uOpacity, uSaid;
uniform vec3 uGround, uInk, uLight;
uniform vec2 uRead;
uniform vec4 uBlock;   // the words' own block: its middle, and half of its size
uniform sampler2D uNoise, uWords;
out vec4 shown;

float box(vec2 p, vec2 to, float r) {
  vec2 q = abs(p) - to + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// 1 inside, 0 outside, one pixel soft.
float inside(float d) { return clamp(0.5 - d * uPixels, 0.0, 1.0); }
// Below 1 in a small picture (a gallery's tile), where a thin line is drawn wider: it would break up into dots.
float fine(float much) { return min(1.0, uPixels * much); }
vec4 noise(vec2 p) { return texture(uNoise, p); }
// The words' ink at p, softened by so many halvings.
float words(vec2 p, float soft) {
  vec2 at = vec2(p.x + uHalf.x, uHalf.y - p.y) / uPage;
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return 0.0;
  return textureLod(uWords, at, soft).a * uSaid;
}
// 1 where the words are dark on a lighter plate, and 0 where they are light: only dark ones are lit from below.
float engraved() { return step(dot(uInk, vec3(0.2126, 0.7152, 0.0722)), 0.18); }
// b laid over a; both already times their opacity.
vec4 over(vec4 a, vec4 b) { return b + a * (1.0 - b.a); }
vec4 film(vec2 p);
void main() {
  vec2 at = gl_FragCoord.xy / uPixels;
  // Whatever flies or shines past the room it is drawn in fades out there: never a cut edge.
  vec2 rim = min(at, uRoom - at);
  vec4 c = film(at - uAt) * smoothstep(0.0, 30.0, min(rim.x, rim.y));
  // Light brings cover with it: a mixer that keys it never sees more colour than opacity.
  float a = clamp(max(c.a, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  vec3 light = clamp(c.rgb / max(a, 0.0005), 0.0, 1.0);
  vec3 seen = mix(light * 12.92, 1.055 * pow(light, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
  // Round the words the plate keeps to the side of this brightness that leaves them 7 to 1, over any picture behind it.
  float near = a > 0.0 ? smoothstep(34.0, 2.0, box(at - uAt - uBlock.xy, uBlock.zw, 12.0)) * uRead.y : 0.0;
  if (near > 0.0) {
    float solid = min(a / max(uOpacity, 0.001), 1.0);
    float now = pow(dot(pow(clamp(seen, 0.0, 1.0), vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)), 1.0 / 2.2);
    if (uRead.x < 0.0) seen *= mix(1.0, min(1.0, max(1.0 - (1.0 + uRead.x) / solid, 0.0) / max(now, 0.001)), near);
    else {
      // Brighter in its own colour as far as that goes, and paler only for the rest.
      float up = min(max(uRead.x / solid / max(now, 0.001), 1.0), max(1.0 / max(seen.r, max(seen.g, seen.b)), 1.0));
      now *= up;
      seen = mix(seen, mix(seen * up, vec3(1.0), clamp((uRead.x / solid - now) / max(1.0 - now, 0.001), 0.0, 1.0)), near);
    }
  }
  seen += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  shown = vec4(clamp(seen, 0.0, 1.0) * a, a);
}
`;

type Value = number | readonly number[];

/** The words' block on its plate, from the plate's middle, up positive: middle and half size. */
function block({ rows, w, h }: FilmWords): number[] {
  const left = Math.min(...rows.map((row) => row.x));
  const right = Math.max(...rows.map((row) => row.x + row.width));
  const top = Math.min(...rows.map((row) => row.baseline - row.size * 0.8));
  const foot = Math.max(...rows.map((row) => row.baseline + row.size * 0.3));
  return [(left + right - w) / 2, (h - top - foot) / 2, (right - left) / 2, (foot - top) / 2];
}

/** How bright a plate may be round words of these colours: at most (below 0) or at least, as the screen counts it. */
function readable(inks: readonly string[]): number {
  const [light = 0] = inks.map(luminance);
  const all = inks.map(luminance);
  const limit =
    light > 0.18
      ? (Math.min(...all) + 0.05) / 7.8 - 0.05
      : Math.min(1, (Math.max(...all) + 0.05) * 7.8 - 0.05);
  return Math.max(0.0001, limit) ** (1 / 2.2) * (light > 0.18 ? -1 : 1);
}

/**
 * A drawing made of one shader: `vec4 film(vec2 p)`, p from the plate's middle, up positive, in units, giving light
 * times opacity. `values` works out, from the moment, every number of its own the shader is told; `inks` are the words'
 * colours, round which the plate is kept dark or light enough to read them.
 */
export function shaderFilm(
  glsl: string,
  values: (frame: FilmFrame) => Readonly<Record<string, Value>>,
  inks: (colours: FilmColours) => readonly string[],
): (gl: WebGL2RenderingContext, kit: FilmKit) => FilmDrawing {
  return (gl, kit) => {
    const program = kit.program(VERTEX, HEAD + glsl);
    const places = new Map<string, WebGLUniformLocation | null>();
    const set = (name: string, value: Value) => {
      let at = places.get(name);
      if (at === undefined) places.set(name, (at = gl.getUniformLocation(program, name)));
      if (at === null) return;
      if (typeof value === 'number') gl.uniform1f(at, value);
      else if (value.length === 2) gl.uniform2fv(at, value);
      else if (value.length === 3) gl.uniform3fv(at, value);
      else gl.uniform4fv(at, value);
    };
    return {
      paint(frame, place) {
        const { box, colours, phase, ms, inMs } = frame;
        const there =
          phase === 'rest' ? 1 : phase === 'in' ? smooth(part(ms / inMs, 0.6, 1)) : 1 - part(ms, 0, 200);
        gl.useProgram(program);
        if (places.size === 0) {
          gl.uniform1i(gl.getUniformLocation(program, 'uNoise'), 0);
          gl.uniform1i(gl.getUniformLocation(program, 'uWords'), 1);
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, kit.words(frame, place.pixels));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, kit.noise);
        set('uHalf', [box.w / 2, box.h / 2]);
        set('uAt', [box.x + box.w / 2, place.h - box.y - box.h / 2]);
        set('uRoom', [place.w, place.h]);
        set('uPage', [frame.words.w, frame.words.h]);
        set('uSaid', frame.said);
        set('uPixels', place.pixels);
        set('uOpacity', frame.opacity);
        set('uGround', linear(colours.ground));
        set('uInk', linear(colours.ink));
        set('uLight', linear(colours.light));
        if (frame.words.rows.length) set('uBlock', block(frame.words));
        set('uRead', [readable(inks(colours)), there]);
        for (const [name, value] of Object.entries(values(frame))) set(name, value);
        kit.fill();
      },
    };
  };
}
