import { linear, type FilmDrawing, type FilmFrame, type FilmKit } from './film';

const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

/** What every drawing made of one shader starts with. Light is linear until the last line. */
const HEAD = `#version 300 es
precision highp float;
uniform vec2 uHalf, uAt, uPage;
uniform float uPixels, uOpacity, uSaid;
uniform vec3 uGround, uInk, uLight;
uniform sampler2D uNoise, uWords;
out vec4 shown;

float box(vec2 p, vec2 to, float r) {
  vec2 q = abs(p) - to + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// 1 inside, 0 outside, one pixel soft.
float inside(float d) { return clamp(0.5 - d * uPixels, 0.0, 1.0); }
vec4 noise(vec2 p) { return texture(uNoise, p); }
// The words' ink at p, softened by so many halvings.
float words(vec2 p, float soft) {
  vec2 at = vec2(p.x + uHalf.x, uHalf.y - p.y) / uPage;
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return 0.0;
  return textureLod(uWords, at, soft).a * uSaid;
}
// b laid over a; both already times their opacity.
vec4 over(vec4 a, vec4 b) { return b + a * (1.0 - b.a); }
vec4 film(vec2 p);
void main() {
  vec4 c = film(gl_FragCoord.xy / uPixels - uAt);
  // Light brings cover with it: a mixer that keys it never sees more colour than opacity.
  float a = clamp(max(c.a, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  vec3 light = clamp(c.rgb / max(a, 0.0005), 0.0, 1.0);
  vec3 seen = mix(light * 12.92, 1.055 * pow(light, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
  seen += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  shown = vec4(clamp(seen, 0.0, 1.0) * a, a);
}
`;

type Value = number | readonly number[];

/**
 * A drawing made of one shader: `vec4 film(vec2 p)`, p from the plate's middle, up positive, in units, giving light
 * times opacity. `values` works out, from the moment, every number of its own the shader is told.
 */
export function shaderFilm(
  glsl: string,
  values: (frame: FilmFrame) => Readonly<Record<string, Value>>,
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
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'uNoise'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'uWords'), 1);
    return {
      paint(frame, place) {
        const { box, colours } = frame;
        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, kit.words(frame, place.pixels));
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, kit.noise);
        set('uHalf', [box.w / 2, box.h / 2]);
        set('uAt', [box.x + box.w / 2, place.h - box.y - box.h / 2]);
        set('uPage', [frame.words.w, frame.words.h]);
        set('uSaid', frame.said);
        set('uPixels', place.pixels);
        set('uOpacity', frame.opacity);
        set('uGround', linear(colours.ground));
        set('uInk', linear(colours.ink));
        set('uLight', linear(colours.light));
        for (const [name, value] of Object.entries(values(frame))) set(name, value);
        kit.fill();
      },
    };
  };
}
