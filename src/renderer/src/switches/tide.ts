import {
  beneath,
  blend,
  bump,
  clamp,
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
  speck,
  type Drawing,
  type Face,
  type Rgb,
} from './kit';

/*
 * Tide: the sea in a window, and a ball of glass on it. Off, low water at night. On, the sea rises, lifts the ball,
 * carries it across on one wave, and is level again under a clear morning.
 */

const tide: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#0e1a2e'), hex('#cfe2f4')],
  paint(f) {
    const { g, w, h, p, large } = f;
    const unit = h / 64;
    const day = glide(part(p, 0.12, 0.95));
    const c = (night: string, light: string): Rgb => blend(hex(night), hex(light), day);
    const r = large ? 19 : 8;
    const inset = (large ? 9 : 2.6) + r;
    const x = mix(inset, w - inset, glide(part(p, 0.06, 0.9)));
    const move = bump(p);
    const level = mix(0.66, 0.5, glide(part(p, 0, 0.7))) * h;
    /** The water's top: tilted by what goes over it, with the wave that carries the ball at its back. */
    const top = (at: number): number => {
      const crest = x - f.way * r * 1.05;
      const from = (at - crest) * f.way;
      const wave = Math.exp(-((from / (from < 0 ? 30 * unit : 13 * unit)) ** 2));
      return (
        level -
        move * wave * 17 * unit +
        (move * 5 * unit * (at - w / 2) * f.way) / (w / 2) +
        move * 1.3 * unit * Math.sin(at / (6 * unit) + p * 14)
      );
    };
    const rim = (night: string, light: string) => css(c(night, light));
    framed(f, [rim('#5c6f8d', '#ffffff'), rim('#33435d', '#dbe7f2'), rim('#1a2436', '#a9bfd4')], () => {
      g.fillStyle = down(g, 0, h * 0.8, [
        [0, rim('#060d1d', '#6db4f2')],
        [1, rim('#1b2c4d', '#eaf6ff')],
      ]);
      g.fillRect(0, 0, w, h);
      if (large)
        for (let i = 0; i < 16; i++) {
          disc(g, 10 + speck(i, 2) * (w - 20), 9 + speck(i, 6) * 22, 0.45 + speck(i, 8) * 0.4);
          g.fillStyle = css([255, 255, 255], 0.6 * (1 - part(p, 0, 0.4)));
          g.fill();
        }
      const sea = () => {
        g.beginPath();
        g.moveTo(0, h);
        for (let at = 0; at <= w; at += 1) g.lineTo(at, top(at));
        g.lineTo(w, h);
        g.closePath();
      };
      sea();
      g.fillStyle = down(g, level - 4 * unit, h, [
        [0, rim('#17407a', '#3f9df2')],
        [0.45, rim('#0f2c59', '#1c74d3')],
        [1, rim('#081730', '#0a4590')],
      ]);
      g.fill();
      g.save();
      g.clip();
      if (large) {
        // The light that falls through it.
        for (let i = 0; i < 4; i++) {
          const at = 22 + i * 34 + move * 9 * f.way;
          g.beginPath();
          g.moveTo(at, level - 20);
          g.lineTo(at + 9, level - 20);
          g.lineTo(at + 2, h);
          g.lineTo(at - 13, h);
          g.closePath();
          g.fillStyle = css([190, 226, 255], mix(0.05, 0.17, day));
          g.fill();
        }
        fish(f, x - 40 * f.way * move + mix(34, -46, glide(part(p, 0.2, 1))), h - 15, day);
      }
      g.restore();
      // Its skin, bright where the light meets it.
      g.beginPath();
      for (let at = 0; at <= w; at += 1) g.lineTo(at, top(at) + 0.4 * unit);
      g.lineWidth = large ? 1.4 : 1;
      g.strokeStyle = css(c('#5f8cc9', '#ffffff'), mix(0.6, 0.95, day));
      g.stroke();
      if (large && move > 0.05)
        for (let i = 0; i < 12; i++) {
          const at = x - f.way * (r + 2 + speck(i, 1) * 26);
          disc(g, at, top(at) + 3 + speck(i, 4) * 22, 0.7 + speck(i, 7) * 1.5);
          g.fillStyle = css([255, 255, 255], 0.5 * move);
          g.fill();
        }
      const y = clamp(
        (top(x - r * 0.5) + top(x + r * 0.5)) / 2 - r * 0.12,
        r + (large ? 7 : 2),
        h - r - (large ? 7 : 2),
      );
      ball(f, x, y, r, day);
    });
  },
};

/** A small one follows. */
function fish(f: Face, x: number, y: number, seen: number): void {
  const { g } = f;
  g.save();
  g.translate(x, y);
  g.scale(f.way < 0 ? -1 : 1, 1);
  g.globalAlpha = mix(0.25, 1, seen);
  g.fillStyle = '#ff9330';
  g.beginPath();
  g.ellipse(0, 0, 4.6, 2.7, 0, 0, Math.PI * 2);
  g.moveTo(-3.6, 0);
  g.lineTo(-8, -3);
  g.lineTo(-7, 0);
  g.lineTo(-8, 3);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff3e0';
  g.fillRect(0.2, -2.3, 1.3, 4.6);
  disc(g, 2.7, -0.6, 0.55);
  g.fillStyle = '#1a1210';
  g.fill();
  g.restore();
}

/** Glass: what is behind it drawn together towards its edge, a dark line, and the light's two marks. */
function ball(f: Face, x: number, y: number, r: number, day: number): void {
  const { g, large } = f;
  const box = { x: x - r - 1, y: y - r - 1, w: 2 * r + 2, h: 2 * r + 2 };
  const seen = beneath(f, box);
  pixels(f, box, (px, py, rgba) => {
    const [u, v] = [(px - x) / r, (py - y) / r];
    const far = Math.hypot(u, v);
    const cover = clamp((1 - far) * r * f.dpr + 0.5);
    if (cover <= 0) return;
    const bend = 0.55 + 0.45 * far * far;
    const [a, b, c] = seen(x + u * r * bend, y + v * r * bend);
    const rim = part(far, 0.72, 1);
    const lift =
      mix(large ? 0.1 : 0.16, large ? 0.22 : 0.42, day) * (1 - far * 0.6) +
      clamp(-0.5 * u - 0.8 * v) * rim * 0.75 +
      clamp(0.5 * u + 0.75 * v) * rim * 0.4;
    const dark = part(far, large ? 0.9 : 0.72, 1) * (large ? 0.3 : 0.5);
    rgba[0] = mix(a, 255, clamp(lift)) * (1 - dark);
    rgba[1] = mix(b, 255, clamp(lift)) * (1 - dark);
    rgba[2] = mix(c, 255, clamp(lift)) * (1 - dark * 0.6);
    rgba[3] = 255 * cover;
  });
  const strong = mix(0.55, 1, day);
  g.lineCap = 'round';
  g.beginPath();
  g.arc(x, y, r * 0.74, Math.PI * 1.08, Math.PI * 1.42);
  g.lineWidth = large ? 3 : 1.7;
  g.strokeStyle = css([255, 255, 255], 0.95 * strong);
  g.stroke();
  disc(g, x + r * 0.42, y + r * 0.5, large ? 1.5 : 0.7);
  g.fillStyle = css([255, 255, 255], 0.7 * strong);
  g.fill();
  disc(g, x, y, r - (large ? 0.6 : 0.45));
  g.lineWidth = large ? 1.2 : 0.9;
  g.strokeStyle = css(blend([120, 160, 220], [255, 255, 255], day), mix(0.65, 0.95, day));
  g.stroke();
  if (large) glow(g, x - r * 0.2, y - r * 0.3, r, [190, 225, 255], 0.18 * day);
}

export default tide;
