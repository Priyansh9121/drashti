import {
  blend,
  clamp,
  cloud,
  css,
  disc,
  down,
  framed,
  glide,
  glow,
  hex,
  knob,
  mix,
  part,
  pixels,
  round,
  shade,
  speck,
  type Drawing,
  type Rgb,
} from './kit';

/*
 * Eclipse: off, the moon stands before the sun and the stars are out. On, the sun comes out from behind it, first a bead
 * of light, then a sickle, and shines at the other end of a clear sky; the moon stays where it was.
 */

const GOLD: Rgb = [255, 186, 60];

const eclipse: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#07090f'), hex('#34406b')],
  around(f) {
    const at = knob(f, glide(part(f.p, 0.04, 0.96)), 1);
    glow(f.g, at.x, at.y, f.h * 1.6, GOLD, 0.42 * part(f.p, 0.1, 0.9));
  },
  paint(f) {
    const { g, w, h, p, large } = f;
    const moon = knob(f, 0, large ? 2 : 0.8);
    const sun = knob(f, glide(part(p, 0.04, 0.96)), large ? 2 : 0.8);
    const free = clamp((sun.x - moon.x) / (2 * sun.r));
    const day = glide(clamp(free * 0.9 + part(p, 0.6, 1) * 0.1));
    framed(f, ['#7b85a6', '#444c68', '#20253a'], () => {
      g.fillStyle = down(g, 0, h, [
        [0, css(blend(hex('#04050c'), hex('#2f63c9'), day))],
        [0.6, css(blend(hex('#0c1024'), hex('#8fb3f0'), day))],
        [1, css(blend(hex('#1b1c36'), hex('#ffd9a0'), day))],
      ]);
      g.fillRect(0, 0, w, h);
      const stars = large ? 34 : 7;
      for (let i = 0; i < stars; i++) {
        disc(
          g,
          5 + speck(i, 11) * (w - 10),
          5 + speck(i, 13) * (h - 10),
          (large ? 0.35 : 0.4) + speck(i, 17) * 0.45,
        );
        g.fillStyle = css([255, 255, 255], (0.35 + 0.6 * speck(i, 19)) * (1 - part(day, 0, 0.55)));
        g.fill();
      }
      // The sun's crown: soft rays, faint while the moon stands before it.
      // Covered, it is silver and close; free, gold and wide.
      const hidden = 1 - part(p, 0, 0.3);
      glow(g, sun.x, sun.y, sun.r * 2.6, GOLD, mix(0.08, 0.85, day));
      glow(g, sun.x, sun.y, sun.r * 1.95, [150, 186, 255], hidden);
      glow(g, sun.x, sun.y, sun.r * 1.35, [226, 238, 255], 0.9 * hidden);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(sun.x, sun.y);
      const rays = large ? 22 : 0;
      for (let i = 0; i < rays; i++) {
        const at = (i / rays) * Math.PI * 2 + p * 0.5;
        const far = sun.r * (1.35 + 0.75 * speck(i, 23)) * mix(0.86, 1.15, day);
        const wide = 0.05 + 0.06 * speck(i, 29);
        g.beginPath();
        g.moveTo(Math.cos(at - wide) * sun.r * 0.9, Math.sin(at - wide) * sun.r * 0.9);
        g.lineTo(Math.cos(at) * far, Math.sin(at) * far);
        g.lineTo(Math.cos(at + wide) * sun.r * 0.9, Math.sin(at + wide) * sun.r * 0.9);
        g.fillStyle = css(blend([200, 214, 255], [255, 220, 150], day), mix(0.16, 0.2, day));
        g.fill();
      }
      g.restore();
      disc(g, sun.x, sun.y, sun.r + (large ? 0.9 : 0.8) * hidden);
      const disk = (paint: string) => css(blend(hex(paint), [222, 234, 255], hidden));
      g.fillStyle = round(g, sun.x, sun.y, 0, sun.r * 1.03, [
        [0, disk('#fffbe6')],
        [0.5, disk('#ffe37a')],
        [0.85, disk('#ffb52e')],
        [1, disk('#ff9a1a')],
      ]);
      g.fill();
      if (large) shade(g, moon.x + 2, moon.y + 3, moon.r * 1.12, moon.r * 1.1, 0.35 * day);
      const light = part(p, 0.12, 0.9);
      pixels(
        f,
        { x: moon.x - moon.r - 1, y: moon.y - moon.r - 1, w: 2 * moon.r + 2, h: 2 * moon.r + 2 },
        (px, py, rgba) => {
          const [u, v] = [(px - moon.x) / moon.r, (py - moon.y) / moon.r];
          const far = Math.hypot(u, v);
          const cover = clamp((1 - far) * moon.r * f.dpr + 0.5);
          if (cover <= 0) return;
          const nz = Math.sqrt(Math.max(0, 1 - far * far));
          let ground = 0.82 + 0.3 * cloud(u * 3.4 + 7, v * 3.4 + 2);
          let slope = 0;
          for (const [cx, cy, size] of CRATERS) {
            const away = Math.hypot(u - cx, v - cy) / size;
            if (away > 1.25) continue;
            const wall = Math.exp(-(((away - 0.95) / 0.17) ** 2));
            slope += (wall * ((u - cx) * 0.8 + (v - cy) * 0.6)) / size;
            if (away < 0.95) ground *= 0.8;
          }
          // Lit by the sun as it goes off to the right; before it, only the crown's faint light on its edge.
          const full = clamp(0.62 * u + 0.1 * v + 0.62 * nz - slope * 0.5) * light;
          const edge = part(far, 0.8, 1) * mix(0.1, 0.16, light);
          const shine = ground * (0.035 + 0.6 * full) + edge * 0.35;
          rgba[0] = 255 * shine * 0.9;
          rgba[1] = 255 * shine * 0.95;
          rgba[2] = 255 * shine * 1.12;
          // Small, it goes: two discs in one switch would be two knobs.
          rgba[3] = 255 * cover * (large ? 1 : 1 - part(p, 0.4, 0.95));
        },
      );
      // The bead: the last and the first of the sun beside the moon.
      const bead = part(p, 0.05, 0.14) * (1 - part(p, 0.24, 0.42));
      glow(g, moon.x + moon.r, moon.y - 1, moon.r * 0.95, [255, 244, 214], bead);
    });
  },
};
/** Where the moon's craters are and how large, its own half width being 1. */
const CRATERS = [
  [-0.36, -0.4, 0.27],
  [0.3, -0.12, 0.2],
  [-0.3, 0.32, 0.18],
  [0.2, 0.5, 0.24],
  [0.42, -0.58, 0.13],
  [-0.68, 0.02, 0.12],
  [0.66, 0.24, 0.12],
] as const;

export default eclipse;
