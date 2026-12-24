import {
  blend,
  bump,
  css,
  disc,
  down,
  framed,
  glide,
  hex,
  knob,
  mix,
  part,
  pill,
  round,
  shade,
  type Drawing,
} from './kit';

/*
 * Sleepy ball: off, it is asleep at the left in the blue of the evening. On, it yawns, stretches, hops across and is wide
 * awake in the morning. Off, it hops back and its eyes fall shut.
 */

const sleepyBall: Drawing = {
  ms: { small: 560, large: 900 },
  room: [hex('#2c3448'), hex('#fbe0c8')],
  paint(f) {
    const { g, w, h, p, large } = f;
    const unit = h / 64;
    const day = glide(part(p, 0.2, 0.9));
    const c = (night: string, light: string) => css(blend(hex(night), hex(light), day));
    framed(f, [c('#8d98b4', '#fff6ec'), c('#5d6884', '#f6d9c0'), c('#343c54', '#d9a883')], () => {
      g.fillStyle = down(g, 0, h, [
        [0, c('#2b3450', '#f7a873')],
        [1, c('#4b587c', '#ffd2a6')],
      ]);
      g.fillRect(0, 0, w, h);
    });

    const k = knob(f, glide(part(p, 0.2, 0.84)), large ? 1.5 : 0.7);
    const hop = bump(part(p, 0.18, 0.86));
    const crouch = bump(part(p, 0, 0.24)) + bump(part(p, 0.8, 1));
    const tall = (1 + (large ? 0.24 : 0.14) * hop - 0.15 * crouch) * mix(0.93, 1, day);
    const wide = 1 / Math.sqrt(tall);
    const ground = k.y + k.r;
    const lift = hop * (large ? 7 : 3) * unit;
    g.save();
    if (!large) {
      pill(g, 1, 1, w - 2, h - 2);
      g.clip();
    }
    shade(g, k.x, ground - 1.5 * unit, k.r * (1.02 - 0.25 * hop) * wide, 5 * unit, 0.5 - 0.2 * hop);
    const middle = ground - lift - k.r * tall;
    g.translate(k.x, middle);
    g.scale(wide, tall);
    const r = k.r;
    if (large && hop > 0.05)
      for (const side of [-1, 1]) {
        // Two small arms, thrown up as it stretches.
        g.save();
        g.translate(side * r * 0.86, -r * 0.1);
        g.rotate(side * 0.5);
        g.beginPath();
        g.ellipse(0, -r * 0.34 * hop, r * 0.15, r * 0.36 * hop, 0, 0, Math.PI * 2);
        g.fillStyle = c('#aeb7ca', '#fff3e9');
        g.fill();
        g.restore();
      }
    disc(g, 0, 0, r);
    g.fillStyle = round(
      g,
      0,
      0,
      0,
      r * 1.05,
      [
        [0, c('#c9d0e0', '#ffffff')],
        [0.55, c('#b0b9ce', '#fffaf5')],
        [0.88, c('#8791ab', '#f3dccb')],
        [1, c('#717b98', '#e6c3ad')],
      ],
      [-r * 0.32, -r * 0.42],
    );
    g.fill();

    const dark = c('#2f3650', '#2a1c1a');
    const awake = part(p, 0.58, 0.72);
    const yawn = part(p, 0.1, 0.24) * (1 - part(p, 0.46, 0.58));
    const look = r * 0.1;
    const line = r * (large ? 0.085 : 0.13);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = line;
    g.strokeStyle = dark;
    g.fillStyle = dark;
    const eyeY = -r * (large ? 0.08 : 0.06);
    const apart = r * (large ? 0.33 : 0.38);
    for (const side of [-1, 1]) {
      const x = look + side * apart;
      if (awake > 0) {
        g.beginPath();
        g.ellipse(
          x,
          eyeY,
          r * (large ? 0.1 : 0.13),
          Math.max(r * 0.03, r * (large ? 0.155 : 0.19) * awake),
          0,
          0,
          Math.PI * 2,
        );
        g.fill();
        if (large && awake > 0.6) {
          disc(g, x + r * 0.035, eyeY - r * 0.06, r * 0.04);
          g.fillStyle = '#ffffff';
          g.fill();
          g.fillStyle = dark;
        }
      } else if (yawn > 0.4) {
        // Pressed shut as it yawns.
        g.beginPath();
        g.moveTo(x + side * r * 0.1, eyeY - r * 0.1);
        g.lineTo(x - side * r * 0.08, eyeY);
        g.lineTo(x + side * r * 0.1, eyeY + r * 0.1);
        g.stroke();
      } else {
        g.beginPath();
        g.arc(x, eyeY - r * 0.04, r * (large ? 0.13 : 0.16), Math.PI * 0.12, Math.PI * 0.88);
        g.stroke();
      }
    }
    const mouthY = r * 0.24;
    if (yawn > 0.05) {
      g.beginPath();
      g.ellipse(look, mouthY + r * 0.12, r * 0.1 * yawn, r * 0.17 * yawn, 0, 0, Math.PI * 2);
      g.fill();
    } else if (large || day > 0.5) {
      g.beginPath();
      if (awake > 0)
        g.arc(
          look,
          mouthY - r * 0.1,
          r * mix(0.06, large ? 0.16 : 0.2, awake),
          Math.PI * 0.15,
          Math.PI * 0.85,
        );
      else {
        g.moveTo(look - r * 0.05, mouthY + r * 0.03);
        g.lineTo(look + r * 0.05, mouthY + r * 0.03);
      }
      g.stroke();
    }
    if (large)
      for (const side of [-1, 1]) {
        const x = look + side * r * 0.56;
        g.fillStyle = round(g, x, r * 0.2, 0, r * 0.2, [
          [0, css([255, 128, 112], mix(0.12, 0.62, awake))],
          [1, css([255, 128, 112], 0)],
        ]);
        g.fillRect(x - r * 0.2, 0, r * 0.4, r * 0.4);
      }
    g.restore();

    // The letters of its sleep.
    const asleep = 1 - part(p, 0, 0.14);
    if (asleep > 0) {
      g.lineJoin = 'round';
      g.lineCap = 'round';
      for (const [x, y, s] of large
        ? ([
            [k.x + r + 9, 34, 5],
            [k.x + r + 19, 25, 6.5],
            [k.x + r + 31, 14, 8],
          ] as const)
        : ([[k.x + r + 5, 7.5, 5]] as const)) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + s, y);
        g.lineTo(x, y + s);
        g.lineTo(x + s, y + s);
        g.lineWidth = large ? 1.7 : 1.2;
        g.strokeStyle = css([214, 224, 246], (large ? 0.62 : 0.7) * asleep);
        g.stroke();
      }
    }
  },
};
export default sleepyBall;
