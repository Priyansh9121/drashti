/** Ported from the owner-approved frozen p2-three.js (07e7700c4682c9a3802e11a043fb481801a6ebd4f5a595a71552f70f8546326a).
 * Shader strings only: the app owns construction, textures, seeked frames and disposal. */
export const OUTPUT_EFFECT_VERTEX =
  'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = `precision highp float; uniform sampler2D tA; uniform sampler2D tB; uniform float p; uniform float turn; uniform vec2 res; varying vec2 vUv;
float hash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 q){ vec2 i = floor(q), f = fract(q); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
const vec3 GOLD = vec3(0.761, 0.635, 0.424);
`;
export const OUTPUT_EFFECT_FRAGMENTS = {
  ripple: `void main(){ vec2 c = vUv - 0.5; c.x *= res.x / res.y; float d = length(c); float front = p * 1.25;
    vec2 dir = d > 0.0 ? c / d : vec2(0.0); float near = 1.0 - smoothstep(0.0, 0.22, abs(d - front));
    vec2 off = dir * sin(d * 48.0 - p * 30.0) * 0.018 * near * (1.0 - p); off.x /= res.x / res.y;
    vec4 a = texture2D(tA, vUv + off), b = texture2D(tB, vUv + off);
    float m = smoothstep(front - 0.06, front + 0.02, d); gl_FragColor = mix(b, a, m); }`,
  noise: `void main(){ float n = noise(vUv * vec2(res.x / res.y, 1.0) * 7.0) * 0.7 + noise(vUv * 31.0) * 0.3;
    float th = p * 1.24 - 0.12; float m = smoothstep(th - 0.05, th + 0.05, n);
    vec4 a = texture2D(tA, vUv), b = texture2D(tB, vUv); float e = (1.0 - smoothstep(0.0, 0.05, abs(n - th))) * step(0.001, p) * step(p, 0.999);
    gl_FragColor = mix(b, a, m) + vec4(GOLD * e * 0.9, 0.0); }`,
  curtain: `void main(){ float strips = 12.0; float i = floor(vUv.x * strips); float delay = hash(vec2(i, 3.0)) * 0.4;
    float q = clamp((p - delay) / 0.6, 0.0, 1.0); q = q * q; float y = vUv.y + q * 1.05;
    if (y > 1.0) { gl_FragColor = texture2D(tB, vUv); return; }
    vec4 a = texture2D(tA, vec2(vUv.x, y)); a.rgb *= 1.0 - q * 0.35; gl_FragColor = a; }`,
  page: `void main(){ vec2 uv = vUv; float x0 = 1.35 - p * 1.75; float d = (uv.x + uv.y * 0.35) - x0;
    if (d > 0.0) { vec4 b = texture2D(tB, uv); b.rgb *= mix(0.55, 1.0, smoothstep(0.0, 0.1, d)); gl_FragColor = b; return; }
    float w = 0.14; if (d > -w) { vec2 m = uv - vec2(1.0, 0.35) * (2.0 * d) / 1.1225; vec4 c = texture2D(tA, clamp(m, 0.0, 1.0));
      c.rgb = mix(c.rgb, vec3(0.93, 0.9, 0.84), 0.6) * mix(1.0, 0.72, -d / w); gl_FragColor = c; return; }
    gl_FragColor = texture2D(tA, uv); }`,
  // The words blow away as fine grains and the next ones gather out of them, grain by grain: a grain
  // takes the fullest of its four corners, so thin letters give as many as thick ones.
  particles: `vec4 fullest(sampler2D t, vec2 at, vec2 e){ vec4 a = texture2D(t, at + e), b = texture2D(t, at - e);
    vec4 c = texture2D(t, at + vec2(e.x, -e.y)), d = texture2D(t, at + vec2(-e.x, e.y)); a = a.a > b.a ? a : b; c = c.a > d.a ? c : d; return a.a > c.a ? a : c; }
    void main(){ vec2 g = vec2(floor(180.0 * res.x / res.y), 180.0); vec2 cell = floor(vUv * g); vec2 f = fract(vUv * g) - 0.5;
    vec2 at = (cell + 0.5) / g; float k = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0; k = k * k * (3.0 - 2.0 * k);
    float next = step(hash(cell + 4.2), smoothstep(0.36, 0.64, p));
    vec2 drift = vec2(sin(at.y * 9.0 + at.x * 4.0 + 1.3) + sin(at.x * 13.0 - at.y * 6.0), cos(at.x * 11.0 + at.y * 5.0) + sin(at.y * 15.0 + 2.1));
    vec2 off = (drift * 0.035 + vec2(0.05, 0.03) * (1.0 - 2.0 * next) + (vec2(hash(cell + 1.7), hash(cell + 9.1)) - 0.5) * (0.03 + 0.13 * k)) * k;
    float grain = smoothstep(0.0, 0.16, k); vec2 src = mix(vUv, at, grain) - off;
    vec2 e = 0.3 * grain / g; vec4 col = mix(fullest(tA, src, e), fullest(tB, src, e), next);
    float dotm = 1.0 - smoothstep(0.30, 0.5, length(f)); float fill = mix(1.0, dotm, grain);
    gl_FragColor = vec4(col.rgb * fill + GOLD * dotm * k * 0.25 * col.a, col.a * fill); }`,
  swirl: `void main(){ vec2 c = vUv - 0.5; c.x *= res.x / res.y; float r = length(c); float k = sin(p * 3.14159);
    float ang = k * 5.0 * (1.0 - smoothstep(0.0, 0.75, r)); float s = sin(ang), co = cos(ang);
    vec2 q = vec2(c.x * co - c.y * s, c.x * s + c.y * co); q.x /= res.x / res.y; q += 0.5;
    gl_FragColor = mix(texture2D(tA, q), texture2D(tB, q), smoothstep(0.35, 0.65, p)); }`,
  pixel: `void main(){ float k = sin(p * 3.14159); float cells = mix(270.0, 18.0, k); vec2 g = vec2(cells * res.x / res.y, cells);
    vec2 uv = (floor(vUv * g) + 0.5) / g; gl_FragColor = mix(texture2D(tA, uv), texture2D(tB, uv), smoothstep(0.4, 0.6, p)); }`,
  // Lower-third flares: drawn on a clear canvas over the plate (premultiplied: colour × alpha).
  'lt-beam': `void main(){ float x = vUv.x + (vUv.y - 0.5) * 0.35; float pos = mix(-0.35, 1.35, p);
    float a = exp(-pow((x - pos) / 0.06, 2.0)) * 0.85 * step(0.001, p) * step(p, 0.999); vec3 c = mix(vec3(1.0), GOLD, 0.35);
    gl_FragColor = vec4(c * a, a); }`,
  'lt-ribbon': `void main(){ float y = 0.5 + 0.16 * sin(vUv.x * 7.0 + 1.2) * (0.6 + 0.4 * sin(vUv.x * 2.3));
    float reveal = smoothstep(vUv.x - 0.08, vUv.x, p * 1.15); float core = exp(-pow((vUv.y - y) / 0.035, 2.0));
    float glow = exp(-pow((vUv.y - y) / 0.12, 2.0)) * 0.35; float a = (core + glow) * reveal;
    if (turn >= 0.0 && turn < 0.15) { float px = turn / 0.15 * 1.2 - 0.1; a += exp(-pow((vUv.x - px) / 0.05, 2.0)) * core * 1.5; }
    a = clamp(a, 0.0, 1.0); gl_FragColor = vec4(GOLD * a, a); }`,
  'lt-particles': `void main(){ float a = 0.0; vec2 asp = vec2(res.x / res.y, 1.0);
    for (int i = 0; i < 64; i++) { float fi = float(i); vec2 st = vec2(hash(vec2(fi, 1.0)), hash(vec2(fi, 2.0)));
      vec2 en = vec2(0.08 + 0.84 * (fi + 0.5) / 64.0, 0.5); float q = clamp((p - hash(vec2(fi, 3.0)) * 0.3) / 0.7, 0.0, 1.0); q = q * q * (3.0 - 2.0 * q);
      vec2 pos = mix(st, en, q); float d = length((vUv - pos) * asp); a += (1.0 - smoothstep(0.004, 0.012, d)) * (0.4 + 0.6 * q); }
    a = clamp(a, 0.0, 1.0) * step(0.001, p); gl_FragColor = vec4(GOLD * a, a); }`,
} as const;
export type OutputEffectShader = keyof typeof OUTPUT_EFFECT_FRAGMENTS;
export function outputEffectFragment(key: string): string | undefined {
  if (!Object.hasOwn(OUTPUT_EFFECT_FRAGMENTS, key)) return undefined;
  const body = OUTPUT_EFFECT_FRAGMENTS[key as OutputEffectShader];
  const endpoints = key.startsWith('lt-')
    ? 'if (p <= 0.0) { gl_FragColor = vec4(0.0); return; } '
    : 'if (p <= 0.0) { gl_FragColor = texture2D(tA, vUv); return; } if (p >= 1.0) { gl_FragColor = texture2D(tB, vUv); return; } ';
  return HEAD + body.replace('void main(){', 'void main(){ ' + endpoints);
}
