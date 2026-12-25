import { drawCarved, drawQuiet } from '../others/carved';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import { chance, glow, light, METALS, metalFor, mix, remembered, settle, sheet, smooth, unit } from '../kit';
import { drawFlower, drawMirror, LIFT } from './lotus-flower';

/*
 * The lotus (alpha.31): a bud on dark water that opens petal by petal, a ring of petals with each of the last ten
 * seconds, and stands open in its own light at zero, when that light goes up from its heart and out over the water to
 * every lamp. The flower itself is lotus-flower.ts's.
 */

/** A picture made once for its key. */
const once = remembered<HTMLCanvasElement>(24);

/** The night: sapphire about the far edge of the water, the moon high on the left; to nothing at every side. */
const night = (w: number, h: number, far: number): HTMLCanvasElement =>
  once(`night ${String(w)} ${String(h)}`, () => {
    const [c, ctx] = sheet(w / 2, h / 2);
    if (!ctx) return c;
    ctx.scale(0.5, 0.5);
    const sky = ctx.createLinearGradient(0, 0, 0, far);
    sky.addColorStop(0, 'rgba(10, 20, 48, 0.5)');
    sky.addColorStop(0.7, 'rgba(22, 44, 92, 0.85)');
    sky.addColorStop(1, 'rgba(52, 82, 138, 1)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, far);
    const water = ctx.createLinearGradient(0, far, 0, h);
    water.addColorStop(0, 'rgba(40, 66, 118, 1)');
    water.addColorStop(0.12, 'rgba(20, 38, 80, 1)');
    water.addColorStop(1, 'rgba(6, 13, 34, 1)');
    ctx.fillStyle = water;
    ctx.fillRect(0, far, w, h - far);
    // Low hills, far off, and the mist at their foot.
    for (const [salt, tall, color] of [
      [3, 0.07, 'rgba(24, 42, 84, 0.9)'],
      [5, 0.04, 'rgba(14, 27, 60, 0.95)'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, far);
      for (let i = 0; i <= 60; i++) {
        const x = i / 60;
        const y =
          0.5 + 0.28 * Math.sin(x * 7 + salt) + 0.16 * Math.sin(x * 17 + salt * 2) + 0.06 * Math.sin(x * 41);
        ctx.lineTo(x * w, far - y * tall * h);
      }
      ctx.lineTo(w, far);
      ctx.fill();
    }
    glow(ctx, '#7f9cd6', w / 2, far, w * 0.42, 0.28);
    ctx.globalCompositeOperation = 'destination-in';
    for (const [x, y] of [
      [w, 0],
      [0, h],
    ] as const) {
      const g = ctx.createLinearGradient(0, 0, x, y);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(0.24, '#000');
      g.addColorStop(0.76, '#000');
      g.addColorStop(1, x === 0 ? 'rgba(0, 0, 0, 0.35)' : 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    return c;
  });

/** The full moon, warm white, with its darker seas. */
const moon = (): HTMLCanvasElement =>
  once('moon', () => {
    const [c, ctx] = sheet(256, 256);
    if (!ctx) return c;
    glow(ctx, '#ffe9c0', 128, 128, 128, 0.5);
    ctx.beginPath();
    ctx.arc(128, 128, 60, 0, 7);
    ctx.clip();
    const g = ctx.createRadialGradient(108, 104, 8, 128, 128, 66);
    g.addColorStop(0, '#fff8e6');
    g.addColorStop(0.7, '#f4e2bd');
    g.addColorStop(1, '#c9ad7e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // Its seas, soft at their shores.
    for (let i = 0; i < 26; i++) {
      const [x, y, size] = [86 + 74 * chance(i, 1), 76 + 86 * chance(i, 2), 7 + 17 * chance(i, 3)];
      const sea = ctx.createRadialGradient(x, y, 0, x, y, size);
      sea.addColorStop(0, 'rgba(150, 124, 88, 0.2)');
      sea.addColorStop(0.6, 'rgba(150, 124, 88, 0.13)');
      sea.addColorStop(1, 'rgba(150, 124, 88, 0)');
      ctx.fillStyle = sea;
      ctx.fillRect(x - size, y - size, 2 * size, 2 * size);
    }
    return c;
  });

/** A little clay lamp, and its flame alone. */
const lamp = (): HTMLCanvasElement =>
  once('lamp', () => {
    const [c, ctx] = sheet(128, 72);
    if (!ctx) return c;
    const g = ctx.createLinearGradient(20, 10, 90, 72);
    g.addColorStop(0, '#d98f4a');
    g.addColorStop(0.45, '#8d4a1d');
    g.addColorStop(1, '#2c130a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(6, 16);
    ctx.quadraticCurveTo(18, 66, 62, 68);
    ctx.quadraticCurveTo(106, 66, 122, 14);
    ctx.quadraticCurveTo(64, 34, 6, 16);
    ctx.fill();
    ctx.fillStyle = '#3a1a0b';
    ctx.beginPath();
    ctx.ellipse(64, 16, 58, 10, -0.02, 0, 7);
    ctx.fill();
    ctx.strokeStyle = '#ffce86';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 206, 134, 0.55)';
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(18, 40);
    ctx.quadraticCurveTo(62, 62, 110, 38);
    ctx.stroke();
    return c;
  });
const flame = (): HTMLCanvasElement =>
  once('flame', () => {
    const [c, ctx] = sheet(64, 128);
    if (!ctx) return c;
    for (const [k, color] of [
      [1, 'rgba(255, 132, 24, 0.85)'],
      [0.74, '#ffc04a'],
      [0.44, '#fff6d8'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(32, 124 - 118 * k);
      ctx.bezierCurveTo(32 + 12 * k, 124 - 74 * k, 32 + 30 * k, 124 - 46 * k, 32 + 20 * k, 124 - 14 * k);
      ctx.quadraticCurveTo(32, 124 + 4 * k, 32 - 20 * k, 124 - 14 * k);
      ctx.bezierCurveTo(32 - 30 * k, 124 - 46 * k, 32 - 12 * k, 124 - 74 * k, 32, 124 - 118 * k);
      ctx.fill();
    }
    return c;
  });

/** The light that stands up from the heart at zero: brightest at its foot and in its middle. */
const beam = (): HTMLCanvasElement =>
  once('beam', () => {
    const [c, ctx] = sheet(128, 256);
    if (!ctx) return c;
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    for (let i = 0; i <= 8; i++)
      g.addColorStop(i / 8, `rgba(255, 206, 110, ${String(Math.sin((i / 8) * Math.PI) ** 3 * 0.8)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    ctx.globalCompositeOperation = 'destination-in';
    const up = ctx.createLinearGradient(0, 0, 0, 256);
    up.addColorStop(0, 'rgba(0, 0, 0, 0)');
    up.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
    up.addColorStop(0.86, '#000');
    up.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = up;
    ctx.fillRect(0, 0, 128, 256);
    return c;
  });

/** A soft ring of light, for the water at zero. */
const halo = (): HTMLCanvasElement =>
  once('halo', () => {
    const [c, ctx] = sheet(512, 512);
    if (!ctx) return c;
    const g = ctx.createRadialGradient(256, 256, 120, 256, 256, 256);
    g.addColorStop(0, 'rgba(255, 176, 64, 0)');
    g.addColorStop(0.55, 'rgba(255, 182, 72, 0.22)');
    g.addColorStop(0.8, 'rgba(255, 214, 132, 0.95)');
    g.addColorStop(0.86, 'rgba(255, 190, 84, 0.5)');
    g.addColorStop(1, 'rgba(255, 160, 48, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    return c;
  });

/** Lamps on the water: these from the start, the rest at zero, near ones large. */
const LAMPS = 16;
const ALL_LAMPS = 74;

/** Where its time stands: above the flower. */
export const lotusTime = ({ numbers: n }: ShowFrame): Box => ({ ...n, h: n.h * 0.64 });

export const lotus: DrawShow = (ctx, f) => {
  const { w, h, numbers: box } = f;
  const past = f.past ?? -1;
  const done = f.past !== null;
  const endless = f.left === null;
  const r = Math.min(w * 0.42, h * 0.46);
  const cx = w / 2;
  const cy = Math.min(h - r * 0.5, box.y + box.h);
  const far = cy - r * 0.42;
  const grown = endless ? 1 : 1 - f.share;
  // The seconds in the last ten, each a swell of light; at zero one slow rise.
  const last = f.left !== null && f.left <= 10000 && !done;
  const beat = last && Number.isFinite(f.since) ? Math.exp(-f.since / 420) * unit(f.since / 90) : 0;
  const ten = f.left === null ? 0.5 : 1 - unit(f.left / 10000);
  const end = done ? smooth(unit(past / 1300)) : 0;
  const slow = 0.03 * Math.sin(f.t / 2300);
  const heart = unit(0.34 + 0.18 * grown + 0.28 * ten + 0.16 * beat + 0.2 * end + slow);

  // Behind: the night, the moon and its path on the water, stars.
  ctx.drawImage(night(w, h, far), 0, 0, w, h);
  const mx = cx - Math.min(w * 0.37, h * 0.68);
  const my = h * 0.2;
  const mr = Math.min(w, h) * 0.19;
  ctx.drawImage(moon(), mx - mr, my - mr, 2 * mr, 2 * mr);
  for (let i = 0; i < 46; i++) {
    const x = w * (0.06 + 0.88 * chance(i, 11));
    const y = far * 0.86 * chance(i, 12);
    const size = Math.max(1, h * (0.0012 + 0.0016 * chance(i, 13)));
    ctx.fillStyle = `rgba(226, 234, 255, ${String(0.35 + 0.3 * Math.sin(f.t / (900 + 1300 * chance(i, 14)) + i))})`;
    ctx.fillRect(x, y, size, size);
  }
  // Glints that come and go: the moon's under it, the heart's round the flower.
  const deep = h - far;
  for (const [gx, color, n, wide] of [
    [mx, '#ffe9c0', 60, 0.045],
    [cx, '#ffb545', 70, 0.34],
  ] as const) {
    ctx.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const z = chance(i, gx === mx ? 21 : 22) ** 1.4;
      const y = far + deep * (0.02 + 0.94 * z);
      const long = w * mix(0.005, 0.024, z);
      const x =
        gx + (chance(i, 23) - 0.5) * 2 * w * wide * (0.35 + z) + Math.sin(f.t / 1600 + i) * long * 0.4;
      ctx.globalAlpha =
        (0.12 + 0.34 * (gx === mx ? 1 : heart)) * Math.sin(f.t / (700 + 500 * chance(i, 24)) + i * 2) ** 2;
      ctx.beginPath();
      ctx.ellipse(x, y, long, Math.max(0.5, h * mix(0.0008, 0.0026, z)), 0, 0, 7);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // The heart's light on the air behind the flower and on the water round it.
  glow(ctx, '#ffa53c', cx, cy - r * 0.3, r * 1.75, 0.72 * heart ** 1.5);
  ctx.globalAlpha = 0.6 * heart;
  ctx.drawImage(light('#ff9a30'), cx - r * 1.7, cy - r * 0.42, r * 3.4, r * 1.1);
  ctx.globalAlpha = 1;

  // Rings on the water from the flower, one with each second; at zero rings of light.
  const back = (rx: number): number => (cy - far) * 0.95 * (1 - Math.exp((-rx * LIFT) / (cy - far)));
  const ring = (rx: number, thick: number, color: string, alpha: number): void => {
    ctx.globalAlpha = unit(alpha);
    ctx.strokeStyle = color;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, back(rx), 0, Math.PI, 2 * Math.PI);
    ctx.ellipse(cx, cy, rx, rx * 0.36, 0, 0, Math.PI);
    ctx.stroke();
  };
  const since = Number.isFinite(f.since) ? f.since : endless ? f.t % 1000 : 500;
  for (let k = 0; k < 7; k++) {
    const age = (since + k * 1000) / 7000;
    const rx = r * mix(0.3, 1.75, age ** 0.8);
    const alpha = unit(1 - age) ** 1.3 * unit(age * 9) * (0.34 + 0.2 * ten);
    ring(rx, r * 0.013, 'rgba(4, 10, 28, 0.9)', alpha);
    ring(rx + r * 0.012, Math.max(0.8, r * 0.0052), rgbOf(heart), alpha);
  }
  if (done)
    for (let k = 0; k < 3; k++) {
      const age = (past - 150 - k * 420) / 2300;
      if (age <= 0 || age >= 1) continue;
      const rx = r * mix(0.4, 2.3, settle(age));
      ctx.globalAlpha = (1 - age) ** 1.3;
      ctx.drawImage(halo(), 0, 0, 512, 256, cx - rx, cy - back(rx), 2 * rx, back(rx));
      ctx.drawImage(halo(), 0, 256, 512, 256, cx - rx, cy, 2 * rx, rx * 0.36);
    }
  ctx.globalAlpha = 1;

  // The lamps, near ones after the flower.
  const lamps = Array.from({ length: ALL_LAMPS }, (_, i) => {
    const z = i < LAMPS ? 0.05 + 0.92 * ((i * 0.5698 + 0.3) % 1) : ((i * 0.5698) % 1) ** 1.5 * 0.8;
    const across = ((i * 0.7549 + 0.25) % 1) * 2 - 1;
    const [side, out] = [Math.sign(across), 0.03 + 0.95 * Math.abs(across)];
    // Clear of the flower: at its height on the water, no nearer than its petals.
    const petalsTo =
      r * 1.2 * Math.sqrt(Math.max(0, 1 - ((far + deep * (0.05 + 0.86 * z) - cy) / (r * 0.62)) ** 2));
    const x = cx + side * mix(petalsTo, w * 0.52, out) + Math.sin(f.t / 5200 + i * 1.3) * h * 0.012;
    // One after another as the time goes; at zero the rest, from the flower outwards.
    const when = i < LAMPS ? (grown * 1.35 + 0.35 - (i + 1) / LAMPS) * 14 : (past - 200 - out * 1500) / 500;
    return { i, z, x, on: smooth(unit(Math.max(when, done ? (past - out * 900) / 400 : 0))) };
  });
  const one = ({ i, z, x, on }: (typeof lamps)[number]): void => {
    if (i >= LAMPS && on <= 0) return;
    const y = far + deep * (0.05 + 0.86 * z) + Math.sin(f.t / 1500 + i) * h * 0.002;
    const size = h * mix(0.011, 0.062, z);
    const lick = 1 + 0.07 * Math.sin(f.t / 130 + i * 5) * Math.sin(f.t / 210 + i);
    if (on > 0) {
      glow(ctx, '#ff9a2e', x, y, size * 1.9, 0.62 * on);
      // Its light in the water.
      ctx.save();
      ctx.globalAlpha = 0.5 * on;
      ctx.translate(x, y + size * 0.2);
      // Upside down, so that it is brightest at the lamp and lost towards us.
      ctx.scale(1, -1);
      const long = size * 2.3 * lick;
      ctx.drawImage(beam(), -size * 0.4, -long, size * 0.8, long);
      ctx.restore();
    }
    ctx.drawImage(lamp(), x - size * 0.5, y - size * 0.1, size, size * 0.56);
    if (on > 0) {
      const tall = size * 0.8 * lick * on;
      ctx.drawImage(flame(), x - size * 0.2, y + size * 0.02 - tall, size * 0.4, tall);
    }
  };
  const flowerAt = 0.42;
  for (const l of lamps) if (l.z < flowerAt) one(l);

  // The flower upside down in the water, broken by it into strips, and the flower itself.
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy + r * 0.04));
  drawMirror(ctx, f, r, 0.34);
  ctx.restore();
  ctx.save();
  // It rides the water, a very little.
  ctx.translate(Math.round(cx), Math.round(cy) + Math.sin(f.t / 1900) * r * 0.004);
  drawFlower(ctx, f, r, end, () => {
    glow(ctx, '#ff9e3c', 0, -r * 0.16, r * mix(0.42, 0.62, heart), 0.62 * heart);
  });
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, '#ff9e3c', 0, -r * 0.16, r * mix(0.42, 0.66, heart), 0.3 * heart * heart + 0.2 * beat);
  ctx.restore();

  // Light rising: a few motes all the time, a slow column of them at zero.
  if (done) {
    ctx.globalCompositeOperation = 'lighter';
    const up = settle(past / 1700);
    ctx.globalAlpha = 0.6 * up * mix(1, 0.72, unit((past - 1600) / 1600));
    const tall = cy * 1.02 * up;
    ctx.drawImage(beam(), cx - r * 0.42, cy - r * 0.1 - tall, r * 0.84, tall);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  const motes = done ? 170 : Math.round(12 + 26 * ten);
  // As high as the picture, or as the label that stands above.
  const label = (box.y + box.h / 2) / h > 0.525;
  const high = label ? cy - r * 0.2 - h * 0.165 : cy * 0.9;
  for (let i = 0; i < motes; i++) {
    const life = 3400 + 2600 * chance(i, 41);
    const age = ((f.t + life * chance(i, 42)) % life) / life;
    if (done && past < 100 + i * 9) continue;
    // Two strands winding upwards, and some that go their own way.
    const swirl = (i % 2) * Math.PI + age * 8 + (chance(i, 45) - 0.5) * (i % 5 === 0 ? 6 : 0.9);
    const out = r * (0.1 + 0.16 * age + 0.05 * chance(i, 43));
    const x = cx + Math.cos(swirl) * out;
    const y = cy - r * 0.2 - age * (done ? high : Math.min(high, r * 0.9));
    const size = h * (0.004 + 0.01 * chance(i, 44) ** 2) * (1.2 + 0.4 * Math.sin(swirl));
    glow(ctx, '#ffd070', x, y, size * 1.5, Math.sin(age * Math.PI) ** 0.7);
  }

  if (f.message) {
    // Amber, and more of it on the heart: a black over its yellow would be olive.
    const come = smooth(unit(past / 500));
    glow(ctx, '#b4540a', cx, cy - r * 0.16, r * 0.62, 0.4 * come);
    drawQuiet(ctx, f, '#5a1e06', 0.6 * come);
  }

  // The numbers above it; in the last ten seconds one number, in its heart; at zero they go up with the light.
  const metal = metalFor(f, METALS.gold);
  const arrive = (p: number) => ({
    dy: 0.07 * (1 - settle(p)),
    alpha: smooth(unit(p * 3.2 - 0.3)),
    scale: mix(0.94, 1, settle(p)),
  });
  const leave = (p: number) => ({ dy: -0.12 * p, alpha: 1 - smooth(p), scale: 1 });
  const above = lotusTime(f);
  const within = { ...box, y: box.y - box.h * 0.12, h: box.h * 1.1 };
  const n = Math.ceil((f.left ?? 0) / 1000);
  // The last number goes slowly, or at once when a message comes in its place.
  const away = f.message ? 240 : 560;
  if (last && n === 10) {
    // From the time above the flower to the ten alone in it.
    const gone = smooth(unit(f.since / 110));
    ctx.globalAlpha = 1 - gone;
    if (gone < 1) drawCarved(ctx, { ...f, text: f.was, since: Infinity }, above, metal, arrive, leave);
    ctx.globalAlpha = smooth(unit((f.since - 30) / 95));
    drawCarved(ctx, { ...f, text: '10', since: Infinity }, within, metal, arrive, leave);
  } else if (last)
    drawCarved(ctx, { ...f, text: String(n), was: String(n + 1) }, within, metal, arrive, leave);
  else if (!done) drawCarved(ctx, f, above, metal, arrive, leave);
  else if (past < away) {
    ctx.globalAlpha = 1 - smooth(past / away);
    const up = { ...within, y: within.y - box.h * 0.3 * (past / away) ** 1.6 };
    drawCarved(ctx, { ...f, text: '1', since: Infinity }, up, metal, arrive, leave);
  } else {
    // It stays at 0:00, or counts on past it: the time comes back softly as the end settles.
    const come = smooth(unit((past - END_MS + 600) / 600));
    // Amber behind it first: the dark about the numbers would turn the yellow of the heart olive.
    if (f.text !== '') glow(ctx, '#b4540a', cx, above.y + above.h * 1.02, above.h * 1.15, 0.6 * come);
    ctx.globalAlpha = come;
    drawCarved(ctx, f, above, metal, arrive, leave);
  }
  ctx.globalAlpha = 1;
  for (const l of lamps) if (l.z >= flowerAt) one(l);
};

/** The crest of a ring on the water: moonlight, then the heart's. */
const rgbOf = (warm: number): string =>
  `rgb(${String(Math.round(mix(170, 255, warm)))}, ${String(Math.round(mix(196, 206, warm)))}, ${String(Math.round(mix(240, 120, warm)))})`;
