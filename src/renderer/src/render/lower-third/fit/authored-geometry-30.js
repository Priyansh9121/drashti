// Authored approved geometry, generated from the owner's local design source.
// User strings are escaped before entering these trusted markup builders.
import { joinConjuncts, readsRightToLeft } from '../../../../../shared/words/text';

/** A name's letters, each moving by itself; a name in Hebrew or Arabic is one: its letters join, from the right. */
export const nameUnits30 = (name) =>
  readsRightToLeft(name)
    ? [name]
    : joinConjuncts(new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(name)).map(
        ({ segment }) => segment,
      );
/** The step from letter to letter: quicker for a long name, so that its last letter lands within the time left. */
const step30 = (step, letters, left) => Math.min(step, left / Math.max(1, letters - 1));
const textUnits30 = (value) => {
  const raw = value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
  return nameUnits30(raw).map((unit) =>
    unit.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  );
};
const ACC = {
  own: ['Own colours', 'linear-gradient(135deg,#d7192a 0 50%,#1c2f6b 50%)'],
  red: ['Red', '#d7192a'],
  royal: ['Royal blue', '#2350d8'],
  navy: ['Navy', '#1c2f6b'],
  sapphire: ['Sapphire', '#0f52ba'],
  emerald: ['Emerald', '#0b7a4b'],
  teal: ['Teal', '#0b7480'],
  purple: ['Purple', '#5e2b97'],
  maroon: ['Maroon', '#8a1530'],
  kesari: ['Kesari', '#e46a12'],
  terracotta: ['Terracotta', '#b04a28'],
  charcoal: ['Charcoal', '#2b2b2b'],
};
const MET = {
  own: ['Own colours', 'linear-gradient(135deg,#d4af37 0 50%,#bfc3c8 50%)'],
  gold: ['Gold', '#d4af37'],
  silver: ['Silver', '#bfc3c8'],
  champagne: ['Champagne', '#d9c08c'],
  copper: ['Copper', '#c27a46'],
  rosegold: ['Rose gold', '#c9897a'],
  bronze: ['Bronze', '#b0823f'],
};
// the drafts, exactly as on the canvas: one set of drawings for a main colour and a metal
export const buildAuthored30 = (s, names) => {
  const grownWidth = (key, base, max) => {
    const requested = s.fitWidths?.[key];
    return Math.max(base, Math.min(max, Number.isFinite(requested) ? requested : base));
  };
  const third = names[0].s || '';
  const now = new Date(s.now ?? Date.now());
  const local = (options) => new Intl.DateTimeFormat('en-AU', options).format(now);
  const day = local({ day: 'numeric' });
  const monthYear = local({ month: 'long', year: 'numeric' });
  // Retain the authored 7:45 face format; only its values come from the computer clock.
  const time = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true })
    .formatToParts(now)
    .filter(({ type }) => type === 'hour' || type === 'minute')
    .map(({ value }) => value)
    .join(':');
  const K = '#0a0a0a',
    W = '#ffffff',
    MU = '#c4c4c4';
  const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const toH = (c) =>
    '#' +
    c
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  const mixc = (a, b, t) => {
    const x = hx(a),
      y = hx(b);
    return toH(x.map((v, i) => v + (y[i] - v) * t));
  };
  const lumc = (h) => {
    const c = hx(h).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const crc = (a, b) => {
    const x = lumc(a),
      y = lumc(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const R = ((s.acc !== 'own' && ACC[s.acc]) || ACC.red)[1],
    G = ((s.met !== 'own' && MET[s.met]) || MET.gold)[1];
  const AT = crc(W, mixc(R, W, 0.08)) >= 4.5 ? W : K,
    AW = crc(R, W) >= 4.5 ? R : K;
  const RD = `linear-gradient(180deg,${mixc(R, W, 0.08)},${mixc(R, '#000000', 0.04)})`;
  const RT = mixc(R, W, 0.16),
    RR = mixc(R, '#000000', 0.1),
    RL = mixc(R, '#000000', 0.05);
  const RG = (o) => `rgba(${hx(R).join(',')},${o})`;
  const GL = mixc(G, W, 0.45),
    GT = mixc(G, W, 0.6),
    GLL = mixc(G, W, 0.2);
  const GG = `linear-gradient(135deg,${GT} 0%,${G} 42%,${mixc(G, W, 0.5)} 68%,${G} 100%)`;
  const BK = 'linear-gradient(180deg,#202020,#0b0b0b)';
  const IVG = 'linear-gradient(180deg,#fbf7ef,#efe5d2)';
  const E = {
    out: 'cubic-bezier(.2,.7,.2,1)',
    wipe: 'cubic-bezier(.7,0,.2,1)',
    soft: 'cubic-bezier(.4,0,.2,1)',
    lin: 'linear',
  };
  const gu = "font-family:'Noto Sans Gujarati',Inter,sans-serif;";
  const T = (sz, c, w, x) =>
    `font-size:${sz}cqw;color:${c};font-weight:${w || 700};line-height:1.15;white-space:nowrap;${x || ''};`;
  const CAPS = (sz, c, x) => T(sz, c, 700, `text-transform:uppercase;letter-spacing:.16em;${x || ''}`);
  const COL = 'display:flex;flex-direction:column;justify-content:center;';
  const ROW = 'display:flex;flex-direction:row;align-items:center;';
  const MID = 'padding:0;align-items:center;justify-content:center;';
  const ext = (cols, n, st, sh) => {
    const L = [];
    for (let k = 1; k <= n; k++)
      L.push(
        `${(k * st * 0.45).toFixed(3)}cqw ${(k * st).toFixed(3)}cqw 0 ${cols[Math.min(cols.length - 1, Math.floor(((k - 1) * cols.length) / n))]}`,
      );
    L.push(
      `${(n * st * 0.45 + 0.2).toFixed(2)}cqw ${(n * st + 0.5).toFixed(2)}cqw ${sh || '1.2cqw'} rgba(0,0,0,.65)`,
    );
    return `text-shadow:${L.join(',')};`;
  };
  const XG = ext([GLL, G], 7, 0.07);
  const XGB = ext([GLL, G], 10, 0.1, '2cqw');

  const SH = 'text-shadow:.12cqw .25cqw 1.2cqw rgba(0,0,0,.75);';
  const C = {
    blk: { front: BK, top: '#3b3b3b', right: '#171717', bottom: '#050505', left: '#262626' },
    blkX: {
      front: BK,
      top: '#3b3b3b',
      right: '#171717',
      bottom: '#050505',
      left: '#262626',
      back: '#121212',
    },
    wht: {
      front: 'linear-gradient(180deg,#ffffff,#ececec)',
      top: '#ffffff',
      right: '#cfcfcf',
      bottom: '#8f8f8f',
      left: '#e2e2e2',
    },
    ivy: { front: IVG, top: '#fffbf2', right: '#dccfb6', bottom: '#b8aa8f', left: '#e9dfcb' },
    red: { front: RD, top: RT, right: RR, bottom: '#0b0b0b', left: RL },
    redX: { front: RD, top: RT, right: RR, bottom: '#0b0b0b', left: RL, back: R },
    gold: { front: GG, top: GT, right: G, bottom: '#0b0b0b', left: GLL },
    goldX: { front: GG, top: GT, right: G, bottom: '#0b0b0b', left: GLL, back: G },
    bkg: { front: BK, top: GL, right: G, bottom: '#050505', left: GLL },
    bkr: { front: BK, top: '#3b3b3b', right: '#171717', bottom: '#050505', left: R },
  };
  const PER = 'perspective:42cqw;perspective-origin:50% 18%;';
  const NAME = (c, x) => T(3.3, c || W, 800, x);
  const ROLE = (c, x) => T(1.75, c || MU, 500, 'margin-top:.45cqw;' + (x || ''));
  const mk = (on) => {
    const a = (k, d, t, e, n) =>
      on ? `animation:${k} ${d}s ${E[e || 'out']} ${t || 0}s ${n || 1} both;` : '';
    const F = (f, i, t, m) =>
      Object.assign({ f, i: i || '', t: t || '', i2: '', t2: '', words: [] }, m || {});
    const box = (x, b, w, h) => `left:${x}cqw;bottom:${b}cqw;width:${w}cqw;height:${h}cqw;`;
    const pose = (p) =>
      `--from:${p.from || 'none'};--end:${p.end || 'none'};--mid:${p.mid || p.end || 'none'};--m1:${p.m1 || 'none'};transform:${p.end || 'none'};`;
    const at = (ox, oy, l, t, w, h) =>
      `left:${(ox + l).toFixed(3)}cqw;top:${(oy + t).toFixed(3)}cqw;width:${w}cqw;height:${h}cqw;`;
    const slab = (w, h, d, c, ct, fx, ox, oy) => {
      ox = ox || 0;
      oy = oy || 0;
      ct = ct || {};
      const z = d / 2,
        L = [];
      if (c.back)
        L.push(
          F(at(ox, oy, 0, 0, w, h) + `background:${c.back};transform:rotateY(180deg) translateZ(${z}cqw);`),
        );
      if (c.bottom)
        L.push(
          F(
            at(ox, oy, 0, (h - d) / 2, w, d) +
              `background:${c.bottom};transform:rotateX(-90deg) translateZ(${h / 2}cqw);`,
          ),
        );
      if (c.left)
        L.push(
          F(
            at(ox, oy, (w - d) / 2, 0, d, h) +
              `background:${c.left};transform:rotateY(-90deg) translateZ(${w / 2}cqw);`,
          ),
        );
      if (c.right)
        L.push(
          F(
            at(ox, oy, (w - d) / 2, 0, d, h) +
              `background:${c.right};transform:rotateY(90deg) translateZ(${w / 2}cqw);`,
          ),
        );
      if (c.top)
        L.push(
          F(
            at(ox, oy, 0, (h - d) / 2, w, d) +
              `background:${c.top};transform:rotateX(90deg) translateZ(${h / 2}cqw);`,
          ),
        );
      L.push(
        F(
          at(ox, oy, 0, 0, w, h) +
            `background:${c.front};transform:translateZ(${z}cqw);${COL}padding:0 2.6cqw;${fx || ''}`,
          ct.i,
          ct.t,
          { i2: ct.i2 || '', t2: ct.t2 || '', words: ct.words || [] },
        ),
      );
      return L;
    };
    const sweepF = (w, h, tf, t, rad) =>
      F(
        `left:0;top:0;width:${w}cqw;height:${h}cqw;transform:${tf};overflow:hidden;pointer-events:none;${rad ? 'border-radius:' + rad + ';' : ''}`,
        'position:absolute;top:0;bottom:0;left:0;width:32%;background:linear-gradient(100deg,transparent,rgba(255,246,220,.32),transparent);transform:translateX(-120%);' +
          a('sweep', 1.1, t, 'soft'),
      );
    const obj = (p) => ({
      o: PER + (p.o || ''),
      r:
        'transform-style:preserve-3d;' +
        box(p.x, p.b, p.w, p.h) +
        `transform-origin:${p.org || '50% 100%'};` +
        pose(p) +
        (p.rs || '') +
        (p.an || ''),
      faces: p.faces,
      fit: p.fit,
    });
    const plate = (p) =>
      p.optional && !third
        ? null
        : obj(
            Object.assign({}, p, {
              faces: [
                ...slab(p.w, p.h, p.d, p.c, p.ct, p.fx),
                ...(p.sweep != null ? [sweepF(p.w, p.h, `translateZ(${p.d / 2 + 0.04}cqw)`, p.sweep)] : []),
                ...(p.more || []),
              ],
            }),
          );
    const stack = (w, h, n, gap, edge, front, shape, ct, fx) => {
      const L = [],
        z0 = ((n - 1) * gap) / 2;
      for (let k = n - 1; k >= 1; k--)
        L.push(
          F(
            `left:0;top:0;width:${w}cqw;height:${h}cqw;${shape}background:${Array.isArray(edge) ? edge[k % edge.length] : edge};transform:translateZ(${(z0 - k * gap).toFixed(3)}cqw);backface-visibility:visible;`,
          ),
        );
      L.push(
        F(
          `left:0;top:0;width:${w}cqw;height:${h}cqw;${shape}background:${front};transform:translateZ(${z0.toFixed(3)}cqw);${COL}padding:0 2.4cqw;${fx || ''}`,
          ct.i,
          ct.t,
          { i2: ct.i2 || '', t2: ct.t2 || '' },
        ),
      );
      return L;
    };
    const coin = (dia, n, gap, ct) => {
      const L = stack(
        dia,
        dia,
        n,
        gap,
        [G, GLL],
        `radial-gradient(circle at 35% 30%,${mixc(G, W, 0.75)},${GLL} 45%,${G} 75%,${mixc(G, W, 0.35)})`,
        'border-radius:50%;',
        ct,
        MID + `box-shadow:inset 0 0 0 .35cqw ${GL},inset 0 0 0 .7cqw ${G};`,
      );
      L.push(
        F(
          `left:0;top:0;width:${dia}cqw;height:${dia}cqw;border-radius:50%;background:${GG};transform:rotateY(180deg) translateZ(${(((n - 1) * gap) / 2).toFixed(3)}cqw);`,
        ),
      );
      return L;
    };
    const prism = (w, h, cts, bg, cap) => {
      const r = h / (2 * Math.sqrt(3)),
        L = cts.map((ct, k) =>
          F(
            `left:0;top:0;width:${w}cqw;height:${h}cqw;background:${bg};transform:rotateX(${-120 * k}deg) translateZ(${r.toFixed(3)}cqw);${COL}padding:0 2.6cqw;box-shadow:inset 0 0 0 .12cqw rgba(255,255,255,.5);`,
            ct.i,
            ct.t,
            { i2: ct.i2 || '', t2: ct.t2 || '' },
          ),
        );
      if (cap)
        L.push(
          F(
            `left:${(w / 2 - 2 * r).toFixed(3)}cqw;top:0;width:${(4 * r).toFixed(3)}cqw;height:${h}cqw;background:${cap};clip-path:polygon(25% 0,25% 100%,100% 50%);transform:rotateY(90deg) translateZ(${w / 2}cqw);`,
          ),
        );
      return { L, r };
    };
    const cube4 = (w, h, cts, bgs, cap) => {
      const L = cts.map((ct, k) =>
        F(
          `left:0;top:0;width:${w}cqw;height:${h}cqw;background:${bgs[k % bgs.length]};transform:rotateX(${-90 * k}deg) translateZ(${h / 2}cqw);${COL}padding:0 2.6cqw;`,
          ct.i,
          ct.t,
          { i2: ct.i2 || '', t2: ct.t2 || '' },
        ),
      );
      if (cap)
        L.push(
          F(
            `left:${(w - h) / 2}cqw;top:0;width:${h}cqw;height:${h}cqw;background:${cap};transform:rotateY(90deg) translateZ(${w / 2}cqw);`,
          ),
        );
      return L;
    };
    const txt = (x, b, w, h, i, t, m, fx) =>
      obj({
        x,
        b,
        w,
        h,
        faces: [
          F(
            `left:0;top:0;width:${w}cqw;height:${h}cqw;display:flex;align-items:flex-end;${fx || ''}`,
            i,
            t,
            m,
          ),
        ],
      });
    const shade = (h) =>
      obj({
        x: 0,
        b: 0,
        w: 100,
        h,
        o: a('fade', 0.5),
        faces: [
          F(
            `left:0;top:0;width:100cqw;height:${h}cqw;background:linear-gradient(0deg,rgba(0,0,0,.82),transparent);`,
          ),
        ],
      });
    const words = (k, t0, step, d, x) =>
      (readsRightToLeft(names[0].n) ? [names[0].n] : names[0].n.split(/(?<=\s)/u)).map((w, i) => ({
        t: w,
        s: (x || '') + a(k, d || 0.55, t0 + i * step),
      }));
    const door = (x, b, w, h, left, t0) =>
      obj({
        x,
        b,
        w,
        h,
        org: left ? '0% 50%' : '100% 50%',
        rs: 'opacity:0;',
        from: `translateZ(1.4cqw) rotateY(${left ? -100 : 100}deg)`,
        mid: 'translateZ(1.4cqw) rotateY(0deg)',
        end: `translateZ(1.4cqw) rotateY(${left ? 80 : -80}deg)`,
        an: a('doorK', 1.5, t0 || 0, 'lin'),
        faces: [
          F(
            `left:0;top:0;width:${w}cqw;height:${h}cqw;background:${RD};backface-visibility:visible;box-shadow:inset ${left ? '-' : ''}.16cqw 0 0 ${GL},inset 0 0 0 .1cqw rgba(255,255,255,.25);`,
          ),
        ],
      });
    const rail = (x, b, t0) =>
      plate({
        x,
        b,
        w: 0.35,
        h: 0.35,
        d: 60,
        fx: 'padding:0;',
        org: '50% 50% 30cqw',
        c: {
          front: GL,
          top: `linear-gradient(180deg,transparent,${G})`,
          bottom: `linear-gradient(180deg,${G},transparent)`,
          left: `linear-gradient(90deg,transparent,${GL})`,
          right: `linear-gradient(90deg,${G},transparent)`,
        },
        from: 'translateZ(-30cqw) scaleZ(0)',
        end: 'translateZ(-30cqw) scaleZ(1)',
        an: a('t3', 0.7, t0, 'wipe'),
      });
    const EN = { i: T(3, W, 800), t: names[0].n, i2: T(1.6, MU, 500, 'margin-top:.3cqw'), t2: names[0].r };
    const GU = {
      i: gu + T(3, K, 800, 'line-height:1.3'),
      t: names[0].n,
      i2: gu + T(1.6, '#4a4a4a', 600, 'line-height:1.3'),
      t2: names[0].r,
    };
    const P2 = prism(
      40,
      7,
      [
        { i: CAPS(1.6, K, 'letter-spacing:.22em'), t: on ? third : '' },
        { i: T(3.4, K, 800), t: names[0].n },
        { i: CAPS(1.6, K, 'letter-spacing:.22em'), t: names[0].n },
      ],
      GG,
      G,
    );
    return {
      std: [
        [
          'ST-01',
          'Black slab, red edge',
          'A black plate with real thickness and a red edge. It stands up from its bottom edge, like a sign.',
          [
            plate({
              x: 5,
              b: 7,
              w: 36,
              h: 9.2,
              d: 2,
              c: C.bkr,
              fx: `box-shadow:inset .6cqw 0 0 ${R};padding-left:3.2cqw;`,
              ct: { i: NAME(), t: names[0].n, i2: ROLE(), t2: names[0].r },
              org: '0% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.6),
            }),
          ],
        ],
        [
          'ST-02',
          'White slab, red top',
          'A thick white plate with a red top edge. It swings in from the left like a door closing.',
          [
            plate({
              fit: { key: 'ST-02-main', width: grownWidth('ST-02-main', 36, 90), max: 90 },
              x: 5,
              b: 7,
              w: grownWidth('ST-02-main', 36, 90),
              h: 9.2,
              d: 2.2,
              c: Object.assign({}, C.wht, { top: RT }),
              ct: { i: NAME(K), t: names[0].n, i2: ROLE('#454545'), t2: names[0].r },
              org: '0% 50%',
              from: 'rotateY(-100deg)',
              end: 'rotateY(0deg)',
              an: a('t3', 0.6),
            }),
          ],
        ],
        [
          'ST-03',
          'Black slab, gold edges',
          'Black with gold edges all round. It comes forward from far away and settles.',
          [
            plate({
              x: 5,
              b: 7,
              w: 36,
              h: 9.2,
              d: 2,
              c: C.bkg,
              fx: `box-shadow:inset 0 0 0 .16cqw ${G};`,
              ct: { i: NAME(), t: names[0].n, i2: ROLE(GL), t2: names[0].r },
              org: '50% 50%',
              from: 'translateZ(-34cqw) rotateX(28deg)',
              end: 'translateZ(0cqw) rotateX(0deg)',
              an: a('t3', 0.65),
              o: a('fade', 0.35),
            }),
          ],
        ],
        [
          'ST-04',
          'Red tag on a black block',
          'A red tag sits on a black block; together they drop down from the top edge, like a hanging sign.',
          [
            obj({
              x: 5,
              b: 7,
              w: 34,
              h: 12.2,
              org: '50% 0%',
              from: 'rotateX(96deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.6),
              faces: [
                ...(third
                  ? slab(13, 3.2, 1.6, C.red, { i: CAPS(1.3, AT), t: third }, 'padding:0 1.4cqw;', 0, 0)
                  : []),
                ...slab(
                  34,
                  9,
                  1.6,
                  C.blk,
                  { i: NAME(W, 'font-size:3.2cqw;'), t: names[0].n, i2: ROLE(), t2: names[0].r },
                  '',
                  0,
                  3.2,
                ),
              ],
            }),
          ],
        ],
        [
          'ST-05',
          'Ivory slab, gold top',
          'Warm white with a gold top and side. It turns in from an angle and lands straight.',
          [
            plate({
              x: 5,
              b: 7,
              w: 36,
              h: 9.2,
              d: 2.2,
              c: Object.assign({}, C.ivy, { top: GL, right: G }),
              ct: { i: NAME(K), t: names[0].n, i2: ROLE('#454545'), t2: names[0].r },
              org: '0% 50%',
              from: 'translateZ(-10cqw) rotateY(-38deg) rotateX(16deg)',
              end: 'translateZ(0cqw) rotateY(0deg) rotateX(0deg)',
              an: a('t3', 0.7),
              o: a('fade', 0.3),
            }),
          ],
        ],
        [
          'ST-06',
          'Gold-rimmed card',
          'A thin black card with a gold rim that swings open from its left edge and stops straight.',
          [
            plate({
              x: 5,
              b: 7,
              w: 34,
              h: 9.8,
              d: 0.8,
              c: { front: BK, top: GL, right: G, left: GLL, bottom: '#050505' },
              fx: `box-shadow:inset 0 0 0 .18cqw ${G},.63cqw 1.4cqw 3cqw rgba(0,0,0,.45);`,
              ct: { i: NAME(), t: names[0].n, i2: ROLE(GL), t2: names[0].r },
              org: '0% 50%',
              from: 'rotateY(75deg) rotateX(6deg)',
              end: 'rotateY(0deg) rotateX(0deg)',
              an: a('t3', 0.7),
            }),
          ],
        ],
        [
          'ST-07',
          'Gold letters with depth',
          'No box: the name is cast in gold letters you can see the depth of. It stands up into place.',
          [
            obj({
              fit: { key: 'ST-07-main', width: grownWidth('ST-07-main', 40, 90), max: 90 },
              x: 5,
              b: 6.2,
              w: grownWidth('ST-07-main', 40, 90),
              h: 11,
              org: '50% 100%',
              from: 'rotateX(-90deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.6),
              faces: [
                F(
                  `left:0;top:0;width:${grownWidth('ST-07-main', 40, 90)}cqw;height:7cqw;display:flex;align-items:flex-end;`,
                  T(5, GL, 800, 'letter-spacing:-.01em;' + XG),
                  names[0].n,
                ),
                F(
                  `left:.3cqw;top:7.8cqw;width:${Math.min(89.7, grownWidth('ST-07-main', 40, 90))}cqw;height:3cqw;`,
                  T(1.9, W, 600, SH),
                  names[0].r,
                ),
              ],
            }),
          ],
        ],
        [
          'ST-08',
          'Kirtan block',
          'For kirtans: a black block with gold edges swings in from the right, the Gujarati title on its face.',
          [
            plate({
              fit: { key: 'ST-08-main', width: grownWidth('ST-08-main', 34, 90), max: 90 },
              x: 5,
              b: 7,
              w: grownWidth('ST-08-main', 34, 90),
              h: 10,
              d: 2,
              c: C.bkg,
              fx: 'padding-left:2.8cqw;',
              ct: {
                i: CAPS(1.25, G, 'margin-bottom:.3cqw'),
                t: names[0].n,
                i2: gu + T(3.2, W, 800, 'line-height:1.35'),
                t2: names[0].r,
              },
              org: '100% 50%',
              from: 'rotateY(100deg)',
              end: 'rotateY(0deg)',
              an: a('t3', 0.6),
            }),
          ],
        ],
        [
          'ST-09',
          'Full-width strip',
          'A thick strip across the screen with a gold top and a red TODAY block. It stands up from the bottom.',
          [
            plate({
              fit: { key: 'ST-09-main', width: grownWidth('ST-09-main', 100, 100), max: 100 },
              x: 0,
              b: 6,
              w: 100,
              h: 5.6,
              d: 2.2,
              c: Object.assign({}, C.blk, { top: GL }),
              fx: `${ROW}padding:0 5cqw 0 0;`,
              ct: {
                i: CAPS(
                  1.5,
                  AT,
                  `height:100%;display:flex;align-items:center;padding:0 2.4cqw 0 5cqw;max-width:65%;flex-shrink:0;min-width:0;background:${R};`,
                ),
                t: `<div data-lt-fit-viewport="" style="width:100%;">${names[0].n}</div>`,
                i2: T(2.2, W, 600, 'margin-left:2.4cqw;flex:1;min-width:0;'),
                t2: `<div data-lt-fit-viewport="" style="width:100%;">${names[0].r}</div>`,
              },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.55),
            }),
          ],
        ],
        [
          'ST-10',
          'Two languages',
          'English name with the Gujarati under it on a slab with a gold top. It comes forward from far away.',
          [
            plate({
              x: 5,
              b: 7,
              w: 34,
              h: 11,
              d: 2,
              c: Object.assign({}, C.blk, { top: GL }),
              ct: {
                i: NAME(W, 'font-size:3.1cqw;'),
                t: names[0].n,
                i2: gu + T(2.3, GL, 700, 'margin-top:.3cqw;line-height:1.35'),
                t2: names[0].r,
              },
              org: '50% 50%',
              from: 'translateZ(-30cqw) rotateX(-30deg)',
              end: 'translateZ(0cqw) rotateX(0deg)',
              an: a('t3', 0.65),
              o: a('fade', 0.35),
            }),
          ],
        ],
        [
          'ST-11',
          'Notice pill',
          'A thick rounded notice built in layers, with a red label. It springs forward from far away.',
          [
            obj({
              fit: { key: 'ST-11-main', width: grownWidth('ST-11-main', 42, 90), max: 90 },
              x: 5,
              b: 7,
              w: grownWidth('ST-11-main', 42, 90),
              h: 5.4,
              org: '50% 50%',
              from: 'translateZ(-24cqw) rotateX(-20deg)',
              mid: 'translateZ(2cqw) rotateX(4deg)',
              end: 'translateZ(0cqw) rotateX(0deg)',
              an: a('t3o', 0.7),
              o: a('fade', 0.3),
              faces: stack(
                grownWidth('ST-11-main', 42, 90),
                5.4,
                8,
                0.22,
                ['#1b1b1b', '#262626'],
                BK,
                'border-radius:2.7cqw;',
                {
                  i: CAPS(
                    1.3,
                    AT,
                    `background:${R};padding:.7cqw 1.4cqw;border-radius:2cqw;max-width:65%;flex-shrink:0;min-width:0;`,
                  ),
                  t: `<div data-lt-fit-viewport="" style="width:100%;">${names[0].n}</div>`,
                  i2: T(1.9, W, 600, 'margin-left:1.6cqw;flex:1;min-width:0;'),
                  t2: `<div data-lt-fit-viewport="" style="width:100%;">${names[0].r}</div>`,
                },
                `${ROW}padding:0 .8cqw;box-shadow:inset 0 0 0 .14cqw ${G};`,
              ),
            }),
          ],
        ],
        [
          'ST-12',
          'Website card',
          'A white slab with a gold cube that stands out from it, for a link people should visit. Swings in from the right.',
          [
            obj({
              fit: { key: 'ST-12-main', width: grownWidth('ST-12-main', 38, 89.8), max: 89.8 },
              x: 5,
              b: 7,
              w: grownWidth('ST-12-main', 38, 89.8),
              h: 8.4,
              org: '100% 50%',
              from: 'rotateY(95deg)',
              end: 'rotateY(0deg)',
              an: a('t3', 0.6),
              faces: [
                ...slab(
                  grownWidth('ST-12-main', 38, 89.8) - 7,
                  8.4,
                  2,
                  C.wht,
                  {
                    i: CAPS(1.15, AW),
                    t: names[0].n,
                    i2: T(2.1, K, 700, 'margin-top:.35cqw'),
                    t2: names[0].r,
                  },
                  '',
                ),
                ...slab(
                  6.4,
                  6.4,
                  6.4,
                  C.goldX,
                  { i: T(3, K, 800), t: '↗' },
                  MID,
                  grownWidth('ST-12-main', 38, 89.8) - 6.2,
                  1,
                ),
              ],
            }),
          ],
        ],
      ],
      pro: [
        [
          'PR-01',
          'Plate, strip and a turning cube',
          'A red cube spins in, the black plate stands up, the name rises, a white strip drops below, light sweeps.',
          [
            plate({
              fit: { key: 'PR-01-main', width: grownWidth('PR-01-main', 30, 81.6), max: 81.6 },
              x: 13.4,
              b: 9.6,
              w: grownWidth('PR-01-main', 30, 81.6),
              h: 6.6,
              d: 1.8,
              c: C.blk,
              fx: 'overflow:hidden;padding-left:3.4cqw;',
              ct: { i: NAME() + a('mask', 0.5, 0.55), t: names[0].n },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.5, 0.25),
              sweep: 1.15,
            }),
            plate({
              fit: { key: 'PR-01-main', width: grownWidth('PR-01-main', 30, 81.6), max: 81.6 },
              x: 13.4,
              b: 6.2,
              w: grownWidth('PR-01-main', 30, 81.6),
              h: 3.2,
              d: 1.2,
              c: C.wht,
              ct: { i: CAPS(1.15, K, 'letter-spacing:.12em'), t: names[0].r },
              org: '50% 0%',
              from: 'rotateX(95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.45, 0.65),
            }),
            plate({
              x: 5,
              b: 7.6,
              w: 7.6,
              h: 7.6,
              d: 5.6,
              c: C.redX,
              fx: MID,
              ct: { i: T(2.8, AT, 800, 'letter-spacing:-.02em'), t: names[0].i },
              org: '50% 50%',
              from: 'rotateY(-200deg) scale(.4)',
              mid: 'rotateY(12deg) scale(1.05)',
              end: 'rotateY(0deg) scale(1)',
              an: a('t3o', 0.7),
            }),
          ],
        ],
        [
          'PR-02',
          'Gold cube and a swinging plate',
          'A gold cube rolls in, a black plate with gold edges swings open from it, the name tracks in, light sweeps.',
          [
            plate({
              fit: { key: 'PR-02-main', width: grownWidth('PR-02-main', 30, 81), max: 81 },
              x: 14,
              b: 7,
              w: grownWidth('PR-02-main', 30, 81),
              h: 9,
              d: 1.8,
              c: C.bkg,
              fx: `box-shadow:inset 0 0 0 .16cqw ${G};padding-left:5cqw;`,
              ct: {
                i: NAME() + a('track', 0.7, 0.6),
                t: names[0].n,
                i2: ROLE(GL) + a('fade', 0.4, 0.85),
                t2: names[0].r,
              },
              org: '0% 50%',
              from: 'rotateY(-105deg)',
              end: 'rotateY(0deg)',
              an: a('t3', 0.6, 0.3),
              sweep: 1.25,
            }),
            plate({
              x: 5,
              b: 7,
              w: 9,
              h: 9,
              d: 6,
              c: C.goldX,
              fx: MID,
              ct: { i: T(3.2, K, 800, 'letter-spacing:-.02em'), t: names[0].i },
              org: '50% 50%',
              from: 'rotateX(-180deg) rotateY(-90deg)',
              end: 'rotateX(0deg) rotateY(0deg)',
              an: a('t3', 0.6),
            }),
          ],
        ],
        [
          'PR-03',
          'Red pillar',
          'A square red pillar grows up from the floor, the black plate slides out from behind it, the words rise.',
          [
            plate({
              fit: { key: 'PR-03-main', width: grownWidth('PR-03-main', 30, 85.6), max: 85.6 },
              x: 9.4,
              b: 7.4,
              w: grownWidth('PR-03-main', 30, 85.6),
              h: 8.4,
              d: 1.8,
              c: C.blk,
              ct: {
                i: NAME() + a('up', 0.45, 0.65),
                t: names[0].n,
                i2: ROLE() + a('up', 0.45, 0.8),
                t2: names[0].r,
              },
              org: '0% 50%',
              from: 'translateX(-8cqw) translateZ(-6cqw)',
              end: 'translateX(0cqw) translateZ(0cqw)',
              an: a('t3', 0.6, 0.35),
              o: a('fade', 0.3, 0.35),
            }),
            plate({
              x: 5,
              b: 6.6,
              w: 3.6,
              h: 11,
              d: 3.6,
              c: C.red,
              org: '50% 100%',
              from: 'scaleY(0)',
              end: 'scaleY(1)',
              an: a('t3', 0.45, 0, 'wipe'),
            }),
          ],
        ],
        [
          'PR-04',
          'Steps in depth',
          'Black name slab, a white role slab standing in front of it, and a red cube that drops onto the end.',
          [
            plate({
              x: 5,
              b: 9,
              w: 32,
              h: 7,
              d: 2,
              c: C.blk,
              ct: { i: NAME(), t: names[0].n },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.5),
            }),
            plate({
              x: 8,
              b: 6,
              w: 28,
              h: 3.4,
              d: 1.4,
              c: C.wht,
              ct: { i: CAPS(1.15, K, 'letter-spacing:.1em'), t: names[0].r },
              org: '50% 0%',
              from: 'translateZ(2.6cqw) rotateX(95deg)',
              end: 'translateZ(2.6cqw) rotateX(0deg)',
              an: a('t3', 0.45, 0.3),
            }),
            plate({
              x: 37.4,
              b: 9,
              w: 7,
              h: 7,
              d: 7,
              c: C.redX,
              org: '50% 100%',
              from: 'translateY(-16cqw) rotateX(-70deg)',
              mid: 'translateY(.6cqw) rotateX(4deg)',
              end: 'translateY(0cqw) rotateX(0deg)',
              an: a('t3o', 0.6, 0.55),
              o: a('fade', 0.2, 0.55),
            }),
          ],
        ],
        [
          'PR-05',
          'Two-sided card',
          'A gold SPEAKER card rises, holds, then turns over to show the name on its black back.',
          [
            obj({
              fit: { key: 'PR-05-main', width: grownWidth('PR-05-main', 34, 90), max: 90 },
              x: 5,
              b: 7,
              w: grownWidth('PR-05-main', 34, 90),
              h: 9.4,
              org: '50% 50%',
              from: 'rotateY(0deg)',
              end: 'rotateY(-180deg)',
              an: a('t3h', 1.5, 0.1, 'lin'),
              o: a('up', 0.45),
              faces: [
                ...(third
                  ? slab(
                      grownWidth('PR-05-main', 34, 90),
                      9.4,
                      1.6,
                      { front: GG, top: GT, right: G, left: G, bottom: '#050505' },
                      { i: CAPS(2.2, K, 'letter-spacing:.3em'), t: third },
                      MID,
                    )
                  : []),
                F(
                  `left:0;top:0;width:${grownWidth('PR-05-main', 34, 90)}cqw;height:9.4cqw;background:` +
                    BK +
                    `;transform:rotateY(180deg) translateZ(.8cqw);${COL}padding:0 2.8cqw ${third ? 2.4 : 0}cqw;box-shadow:inset 0 0 0 .16cqw ${G};`,
                  NAME(),
                  names[0].n,
                  { i2: ROLE(GL), t2: names[0].r },
                ),
                ...(third
                  ? [
                      F(
                        `left:0;top:7cqw;width:${grownWidth('PR-05-main', 34, 90)}cqw;height:2cqw;transform:rotateY(180deg) translateZ(.82cqw);${COL}padding:0 2.8cqw;`,
                        CAPS(1.2, GL),
                        third,
                      ),
                    ]
                  : []),
                sweepF(grownWidth('PR-05-main', 34, 90), 9.4, 'rotateY(180deg) translateZ(.84cqw)', 1.75),
              ],
            }),
          ],
        ],
        [
          'PR-06',
          'Kirtan doors',
          'Red doors come forward closed, then open into the screen to show the panel; the Gujarati title rises word by word.',
          [
            plate({
              fit: { key: 'PR-06-main', width: grownWidth('PR-06-main', 36, 90), max: 90 },
              x: 5,
              b: 6.6,
              w: grownWidth('PR-06-main', 36, 90),
              h: 12,
              d: 2,
              c: C.bkg,
              fx: `justify-content:flex-end;padding:${third ? 4 : 0}cqw 2.8cqw 1.6cqw;`,
              ct: {
                i: gu + T(3.4, W, 800, 'line-height:1.35;overflow:hidden;'),
                t: '',
                words: words('mask', 1.05, 0.1),
                i2: T(1.5, MU, 500, 'margin-top:.2cqw') + a('fade', 0.4, 1.5),
                t2: names[0].r,
              },
              org: '50% 50%',
              from: 'translateZ(-26cqw)',
              end: 'translateZ(0cqw)',
              an: a('t3', 0.5),
              o: a('fade', 0.3),
              more: [
                ...(third
                  ? [
                      F(
                        `left:2.8cqw;top:1.4cqw;width:${grownWidth('PR-06-main', 36, 90) - 6}cqw;height:2cqw;transform:translateZ(1.04cqw);`,
                        CAPS(1.25, G) + a('track', 0.6, 0.9),
                        third,
                      ),
                    ]
                  : []),
              ],
            }),
            door(5, 6.6, grownWidth('PR-06-main', 36, 90) / 2, 12, true),
            door(
              5 + grownWidth('PR-06-main', 36, 90) / 2,
              6.6,
              grownWidth('PR-06-main', 36, 90) / 2,
              12,
              false,
            ),
          ],
        ],
        [
          'PR-07',
          'Ivory editorial',
          'An ivory slab turns in from far away, a red rule grows out under it, a gold corner finishes it.',
          [
            plate({
              x: 5,
              b: 7,
              w: 36,
              h: 10,
              d: 2.2,
              c: Object.assign({}, C.ivy, { top: GL }),
              fx: 'padding-left:3.2cqw;',
              ct: {
                i: NAME(K) + a('up', 0.5, 0.4),
                t: names[0].n,
                i2: ROLE('#4a4a4a') + a('fade', 0.4, 0.65),
                t2: names[0].r,
              },
              org: '0% 50%',
              from: 'translateZ(-16cqw) rotateY(-30deg)',
              end: 'translateZ(0cqw) rotateY(0deg)',
              an: a('t3', 0.65),
              o: a('fade', 0.3),
              more: [
                F(
                  `left:31.4cqw;top:1cqw;width:3.6cqw;height:3.6cqw;border-top:.35cqw solid ${G};border-right:.35cqw solid ${G};transform:translateZ(1.14cqw);` +
                    a('fade', 0.4, 0.95),
                ),
              ],
            }),
            plate({
              x: 5,
              b: 5.6,
              w: 36,
              h: 0.8,
              d: 0.8,
              c: C.red,
              fx: 'padding:0;',
              org: '0% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.6, 0.45, 'wipe'),
            }),
          ],
        ],
        [
          'PR-08',
          'Language cube',
          'A long cube turns between English and Gujarati every few seconds, on a red fin.',
          [
            plate({
              x: 5,
              b: 7,
              w: 1.2,
              h: 7,
              d: 7,
              c: C.red,
              fx: 'padding:0;',
              org: '50% 100%',
              from: 'scaleY(0)',
              end: 'scaleY(1)',
              an: a('t3', 0.4, 0, 'wipe'),
            }),
            obj({
              x: 6.6,
              b: 7,
              w: 30,
              h: 7,
              org: '50% 50%',
              from: 'rotateX(0deg)',
              end: 'rotateX(0deg)',
              an: a('cube4', 8, 1.4, 'lin', 'infinite'),
              o: a('up', 0.5, 0.15),
              faces: cube4(30, 7, [EN, Object.assign({}, GU), EN, GU], [BK, IVG], G),
            }),
          ],
        ],
        [
          'PR-09',
          'Date cube',
          'A red date cube tumbles in and lands, then the event plate swings open from its side.',
          [
            plate({
              fit: { key: 'PR-09-main', width: grownWidth('PR-09-main', 30, 80.4), max: 80.4 },
              x: 14.6,
              b: 7,
              w: grownWidth('PR-09-main', 30, 80.4),
              h: 9.6,
              d: 1.8,
              c: C.blk,
              fx: 'padding-left:5cqw;',
              ct: {
                i: NAME(W, 'font-size:3.1cqw;'),
                t: names[0].n,
                i2: ROLE(GL),
                t2: names[0].r,
              },
              org: '0% 50%',
              from: 'rotateY(-100deg)',
              end: 'rotateY(0deg)',
              an: a('t3', 0.6, 0.55),
              sweep: 1.2,
            }),
            plate({
              x: 5,
              b: 7,
              w: 9.6,
              h: 9.6,
              d: 6.4,
              c: C.redX,
              fx: MID,
              ct: {
                i: T(4, AT, 800, 'line-height:1'),
                t: day,
                i2: CAPS(1.1, AT, 'margin-top:.4cqw'),
                t2: monthYear,
              },
              org: '50% 50%',
              from: 'translateY(-10cqw) rotateX(180deg) rotateY(-90deg)',
              mid: 'translateY(.5cqw) rotateX(-6deg) rotateY(4deg)',
              end: 'translateY(0cqw) rotateX(0deg) rotateY(0deg)',
              an: a('t3o', 0.75),
              o: a('fade', 0.2),
            }),
          ],
        ],
        [
          'PR-10',
          'Two speakers',
          'A red tag stands up, then two black slabs one after the other, with a gold bar rising between them.',
          [
            plate({
              x: 5,
              b: 7,
              w: 53.2,
              h: 8.4,
              d: 1.8,
              c: C.blk,
              ct: { i: NAME(W, 'font-size:3cqw;'), t: names[0].n, i2: ROLE(), t2: names[0].r },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.5, 0.2),
            }),
            plate({
              optional: true,
              x: 5,
              b: 15.4,
              w: 14,
              h: 3,
              d: 1.6,
              c: C.red,
              fx: 'padding:0 1.4cqw;',
              ct: { i: CAPS(1.2, AT), t: third },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.4),
            }),
          ],
        ],
        [
          'PR-11',
          'Notice band',
          'A thick band with a gold top stands up across the screen, a red NOTICE block drops onto it, the words rise.',
          [
            plate({
              fit: { key: 'PR-11-main', width: grownWidth('PR-11-main', 100, 100), max: 100 },
              x: 0,
              b: 5.6,
              w: 100,
              h: 9,
              d: 2.4,
              c: Object.assign({}, C.blk, { top: GL }),
              fx: `padding:0 5cqw 0 ${8 + grownWidth('PR-11-label', 14, 30)}cqw;`,
              ct: {
                i: T(2.6, W, 800) + a('up', 0.45, 0.6),
                t: names[0].n,
                i2: T(1.6, GL, 500, 'margin-top:.35cqw') + a('up', 0.45, 0.75),
                t2: names[0].r,
              },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.55),
            }),
            plate({
              optional: true,
              fit: { key: 'PR-11-label', width: grownWidth('PR-11-label', 14, 30), max: 30 },
              x: 5,
              b: 5.6,
              w: grownWidth('PR-11-label', 14, 30),
              h: 9,
              d: 5,
              c: C.redX,
              fx: 'padding:0 1.6cqw;',
              ct: { i: CAPS(1.1, AT), t: third },
              org: '50% 100%',
              from: 'translateY(-14cqw) rotateX(-80deg)',
              mid: 'translateY(.5cqw) rotateX(5deg)',
              end: 'translateY(0cqw) rotateX(0deg)',
              an: a('t3o', 0.6, 0.3),
              o: a('fade', 0.2, 0.3),
            }),
          ],
        ],
        [
          'PR-12',
          'Thought card',
          'A black card with a gold top comes forward from far away, a gold quote mark with depth turns in, the words rise.',
          [
            plate({
              fit: { key: 'PR-12-main', width: grownWidth('PR-12-main', 46, 90), max: 90 },
              x: 50 - grownWidth('PR-12-main', 46, 90) / 2,
              b: 6,
              w: grownWidth('PR-12-main', 46, 90),
              h: 13,
              d: 2,
              c: Object.assign({}, C.blk, { top: GL }),
              fx: 'align-items:center;padding:0 2cqw;',
              ct: {
                i: gu + T(3.3, W, 800, 'line-height:1.35;overflow:hidden;'),
                t: '',
                words: words('mask', 0.6, 0.1),
                i2: CAPS(1.2, GL, 'margin-top:.5cqw') + a('track', 0.7, 1.15),
                t2: names[0].r,
              },
              org: '50% 50%',
              from: 'translateZ(-30cqw) rotateX(20deg)',
              end: 'translateZ(0cqw) rotateX(0deg)',
              an: a('t3', 0.7),
              o: a('fade', 0.3),
            }),
            obj({
              x: 50 - grownWidth('PR-12-main', 46, 90) / 2 - 2.8,
              b: 14.6,
              w: 7,
              h: 7,
              org: '50% 50%',
              from: 'rotateY(-180deg) scale(.5)',
              end: 'rotateY(0deg) scale(1)',
              an: a('t3', 0.6, 0.35),
              o: a('fade', 0.2, 0.35),
              faces: [
                F(
                  'left:0;top:0;width:7cqw;height:7cqw;backface-visibility:visible;display:flex;justify-content:center;',
                  T(8, GL, 800, 'line-height:1;' + XG),
                  '“',
                ),
              ],
            }),
          ],
        ],
      ],
      max: [
        [
          'MX-01',
          'Royal package',
          'A gold coin spins in from far away, a gold-edged slab flies in and lands straight, the name rises, a white strip drops, a red cube pops, light sweeps.',
          [
            plate({
              fit: { key: 'MX-01-main', width: grownWidth('MX-01-main', 34, 74.6), max: 74.6 },
              x: 15,
              b: 8,
              w: grownWidth('MX-01-main', 34, 74.6),
              h: 8,
              d: 2,
              c: C.bkg,
              fx: `box-shadow:inset 0 0 0 .14cqw ${G};padding-left:4.6cqw;`,
              ct: {
                i: NAME(W, 'overflow:hidden;'),
                t: '',
                words: words('mask', 0.95, 0.12),
              },
              org: '0% 50%',
              from: 'translateZ(-40cqw) rotateY(35deg)',
              mid: 'translateZ(1cqw) rotateY(-5deg)',
              end: 'translateZ(0cqw) rotateY(0deg)',
              an: a('t3o', 0.9, 0.35),
              o: a('fade', 0.3, 0.35),
              sweep: 1.7,
            }),
            plate({
              fit: { key: 'MX-01-main', width: grownWidth('MX-01-main', 34, 74.6), max: 74.6 },
              x: 15,
              b: 4.9,
              w: grownWidth('MX-01-main', 34, 74.6) - 4,
              h: 3.1,
              d: 1.2,
              c: C.wht,
              fx: 'padding-left:4.6cqw;',
              ct: { i: CAPS(1.1, K, 'letter-spacing:.12em'), t: names[0].r },
              org: '0% 0%',
              from: 'rotateX(95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.45, 1.1),
            }),
            plate({
              x: 15.6 + grownWidth('MX-01-main', 34, 74.6),
              b: 9.6,
              w: 4.8,
              h: 4.8,
              d: 4.8,
              c: C.redX,
              fx: `box-shadow:0 0 2cqw ${RG(0.6)};`,
              org: '50% 50%',
              from: 'scale(0) rotateX(-180deg)',
              mid: 'scale(1.15) rotateX(8deg)',
              end: 'scale(1) rotateX(0deg)',
              an: a('t3o', 0.55, 1.3),
            }),
            obj({
              x: 5,
              b: 6.5,
              w: 11,
              h: 11,
              org: '50% 50%',
              from: 'translateZ(-20cqw) rotateY(-540deg)',
              end: 'translateZ(0cqw) rotateY(0deg)',
              an: a('t3', 1.1),
              o: a('fade', 0.25),
              faces: [
                ...coin(11, 12, 0.12, { i: T(3.6, K, 800, 'letter-spacing:-.02em'), t: names[0].i }),
                sweepF(11, 11, 'translateZ(.7cqw)', 1.9, '50%'),
              ],
            }),
          ],
        ],
        [
          'MX-02',
          'Gold prism',
          'A red base grows out, a three-sided gold prism rolls up showing the Sabha, holds, then turns to the name, light sweeps.',
          [
            plate({
              fit: { key: 'MX-02-role', width: grownWidth('MX-02-role', 40, 90), max: 90 },
              x: 5,
              b: third ? 4.6 : names[0].r.includes('\n') ? 5.4 : 6,
              w: grownWidth('MX-02-role', 40, 90),
              h: third ? 4.4 : names[0].r.includes('\n') ? 4 : 3.4,
              d: 2,
              c: C.red,
              fx: 'padding:0 2.6cqw;',
              ct: {
                i: CAPS(1.15, AT, 'letter-spacing:.12em') + a('track', 0.7, 1.7),
                t: names[0].r,
                i2: CAPS(1.15, AT, 'letter-spacing:.12em;margin-top:.25cqw'),
                t2: third,
              },
              org: '0% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.55, 0, 'wipe'),
            }),
            obj({
              x: 5,
              b: 9.4,
              w: 40,
              h: 7,
              org: '50% 50%',
              from: 'rotateX(-120deg)',
              m1: 'rotateX(0deg)',
              end: 'rotateX(120deg)',
              an: a('t3p', 2.2, 0.3, 'lin'),
              o: a('fade', 0.25, 0.3),
              faces: [
                ...P2.L.filter((_, index) => third || index !== 0),
                sweepF(40, 7, `rotateX(-120deg) translateZ(${(P2.r + 0.04).toFixed(3)}cqw)`, 2.45),
              ],
            }),
          ],
        ],
        [
          'MX-03',
          'Red doors',
          'Red doors swing shut toward you, then open into the screen; the slab behind comes forward, gold rails grow, the name rises.',
          [
            plate({
              fit: { key: 'MX-03-main', width: grownWidth('MX-03-main', 36, 90), max: 90 },
              x: 5,
              b: 7,
              w: grownWidth('MX-03-main', 36, 90),
              h: 9.6,
              d: 2,
              c: C.bkg,
              fx: `box-shadow:inset 0 0 0 .14cqw ${G};`,
              ct: {
                i: NAME(W, 'overflow:hidden;'),
                t: '',
                words: words('mask', 1.2, 0.12),
                i2: ROLE(GL) + a('track', 0.7, 1.45),
                t2: names[0].r,
              },
              org: '50% 50%',
              from: 'translateZ(-6cqw)',
              end: 'translateZ(0cqw)',
              an: a('t3', 0.6, 0.9),
              sweep: 1.9,
            }),
            plate({
              x: 5,
              b: 16.9,
              w: grownWidth('MX-03-main', 36, 90),
              h: 0.4,
              d: 1.8,
              c: C.gold,
              fx: 'padding:0;',
              org: '0% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.5, 1.2, 'wipe'),
            }),
            plate({
              x: 5,
              b: 6.3,
              w: grownWidth('MX-03-main', 36, 90),
              h: 0.4,
              d: 1.8,
              c: C.gold,
              fx: 'padding:0;',
              org: '100% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.5, 1.3, 'wipe'),
            }),
            door(5, 7, grownWidth('MX-03-main', 36, 90) / 2, 9.6, true),
            door(
              5 + grownWidth('MX-03-main', 36, 90) / 2,
              7,
              grownWidth('MX-03-main', 36, 90) / 2,
              9.6,
              false,
            ),
          ],
        ],
        [
          'MX-04',
          'Gold lines into the distance',
          'Four gold lines run back into the screen from the corners, the name slab travels down them from far away, a red cube lights up, light sweeps.',
          [
            rail(5, 6.9, 0),
            rail(42.65, 6.9, 0.08),
            rail(5, 14.95, 0.16),
            rail(42.65, 14.95, 0.24),
            plate({
              x: 5,
              b: 6.9,
              w: 38,
              h: 8.4,
              d: 1.6,
              c: C.blk,
              ct: {
                i: NAME() + a('track', 0.8, 0.95),
                t: names[0].n,
                i2: ROLE(GL) + a('fade', 0.4, 1.25),
                t2: names[0].r,
              },
              org: '50% 50%',
              from: 'translateZ(-60cqw)',
              end: 'translateZ(-.6cqw)',
              an: a('t3', 0.9, 0.35),
              o: a('fade', 0.3, 0.35),
              sweep: 1.7,
            }),
            plate({
              x: 45.6,
              b: 9.4,
              w: 3.4,
              h: 3.4,
              d: 3.4,
              c: C.redX,
              fx: `box-shadow:0 0 1.8cqw ${RG(0.65)};`,
              org: '50% 50%',
              from: 'scale(0) rotateY(-180deg)',
              mid: 'scale(1.2) rotateY(10deg)',
              end: 'scale(1) rotateY(0deg)',
              an: a('t3o', 0.5, 1.35),
            }),
          ],
        ],
        [
          'MX-05',
          'Card deck',
          'Red, gold and black cards are dealt in from far away and land in a straight stack; light sweeps the top card.',
          [
            plate({
              x: 5,
              b: 7,
              w: grownWidth('MX-05-main', 36, 87),
              h: 10,
              d: 0.5,
              c: Object.assign({}, C.redX, { bottom: K }),
              org: '50% 50%',
              from: 'translate3d(-20cqw,14cqw,-30cqw) rotateZ(-25deg) rotateY(-60deg)',
              end: 'translate3d(1.8cqw,-1.8cqw,-3cqw) rotateZ(0deg) rotateY(0deg)',
              an: a('t3', 0.6),
              o: a('fade', 0.2),
            }),
            plate({
              x: 5,
              b: 7,
              w: grownWidth('MX-05-main', 36, 87),
              h: 10,
              d: 0.5,
              c: C.goldX,
              org: '50% 50%',
              from: 'translate3d(-20cqw,14cqw,-30cqw) rotateZ(-25deg) rotateY(-60deg)',
              end: 'translate3d(.9cqw,-.9cqw,-1.5cqw) rotateZ(0deg) rotateY(0deg)',
              an: a('t3', 0.6, 0.15),
              o: a('fade', 0.2, 0.15),
            }),
            plate({
              x: 5,
              b: 7,
              w: grownWidth('MX-05-main', 36, 87),
              h: 10,
              d: 0.5,
              c: C.blkX,
              fit: { key: 'MX-05-main', width: grownWidth('MX-05-main', 36, 87), max: 87 },
              fx: `box-shadow:inset 0 0 0 .14cqw ${G};`,
              ct: {
                i: NAME() + a('up', 0.45, 0.85),
                t: names[0].n,
                i2: ROLE(GL) + a('fade', 0.4, 1.05),
                t2: names[0].r,
              },
              org: '50% 50%',
              from: 'translate3d(-20cqw,14cqw,-30cqw) rotateZ(-25deg) rotateY(-60deg)',
              end: 'translate3d(0cqw,0cqw,0cqw) rotateZ(0deg) rotateY(0deg)',
              an: a('t3', 0.6, 0.3),
              o: a('fade', 0.2, 0.3),
              sweep: 1.35,
            }),
          ],
        ],
        [
          'MX-06',
          'Coin and banner',
          'A thick gold coin spins in, a black banner swings out from behind it, the name rises, light sweeps the banner and the coin.',
          [
            plate({
              fit: { key: 'MX-06-main', width: grownWidth('MX-06-main', 34, 83), max: 83 },
              x: 12,
              b: 8,
              w: grownWidth('MX-06-main', 34, 83),
              h: 8.6,
              d: 1.6,
              c: C.blk,
              fx: 'padding-left:8cqw;',
              ct: {
                i: NAME(W, 'overflow:hidden;'),
                t: '',
                words: words('mask', 1.3, 0.12),
                i2: ROLE(GL) + a('track', 0.7, 1.5),
                t2: names[0].r,
              },
              org: '0% 50%',
              from: 'rotateY(-110deg)',
              end: 'rotateY(0deg)',
              an: a('t3', 0.7, 0.95),
              sweep: 1.9,
            }),
            obj({
              x: 5,
              b: 6.2,
              w: 13,
              h: 13,
              org: '50% 50%',
              from: 'translateY(-4cqw) rotateY(-720deg)',
              mid: 'translateY(.3cqw) rotateY(8deg)',
              end: 'translateY(0cqw) rotateY(0deg)',
              an: a('t3o', 1.2),
              o: a('fade', 0.2),
              faces: [
                ...coin(13, 14, 0.12, { i: gu + T(4.6, K, 800, 'line-height:1'), t: names[0].i }),
                sweepF(13, 13, 'translateZ(.82cqw)', 2.2, '50%'),
              ],
            }),
          ],
        ],
        [
          'MX-07',
          'Kirtan package',
          'The panel stands up, a red edge grows, a gold line draws, the Gujarati title flies in word by word from far away.',
          [
            plate({
              x: 5,
              b: 5.6,
              w: 40,
              h: 14,
              d: 2.2,
              c: C.bkg,
              fx: 'justify-content:flex-end;padding:0 3cqw 1.8cqw 4.2cqw;transform-style:preserve-3d;',
              ct: {
                i: gu + T(3.6, W, 800, 'line-height:1.35;transform-style:preserve-3d;'),
                t: '',
                words: words('zin', 0.8, 0.12, 0.6),
                i2: T(1.5, MU, 500, 'margin-top:.3cqw') + a('fade', 0.5, 1.55),
                t2: names[0].r,
              },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.6),
              sweep: 1.8,
              more: [
                ...(third
                  ? [
                      F(
                        'left:3.6cqw;top:1.6cqw;width:32cqw;height:2cqw;transform:translateZ(1.14cqw);',
                        CAPS(1.25, G) + a('track', 0.6, 0.5),
                        third,
                      ),
                    ]
                  : []),
                F(
                  'left:3.6cqw;top:4.1cqw;width:30cqw;height:.3cqw;transform:translateZ(1.14cqw);',
                  `width:100%;height:100%;background:repeating-linear-gradient(90deg,${G} 0 1.4cqw,transparent 1.4cqw 2.2cqw);transform-origin:left;` +
                    a('growX', 0.8, 0.6),
                ),
              ],
            }),
            plate({
              x: 5,
              b: 5.6,
              w: 0.9,
              h: 14,
              d: 3.2,
              c: C.red,
              fx: 'padding:0;',
              org: '50% 100%',
              from: 'scaleY(0)',
              end: 'scaleY(1)',
              an: a('t3', 0.5, 0.45, 'wipe'),
            }),
          ],
        ],
        [
          'MX-08',
          'Broadcast stack',
          'A gold tab rolls in, the black plate stands up, the name flips up word by word, a red time cube spins down and lands.',
          [
            plate({
              fit: { key: 'MX-08-main', width: grownWidth('MX-08-main', 42, 70), max: 70 },
              x: 5,
              b: 6.5,
              w: grownWidth('MX-08-main', 42, 70),
              h: 9.5,
              d: 2,
              c: C.blk,
              fx: 'padding-left:3cqw;padding-right:3.4cqw;transform-style:preserve-3d;',
              ct: {
                i: T(3.6, W, 800, 'transform-style:preserve-3d;'),
                t: '',
                words: words('flipW', 0.6, 0.14, 0.55, 'transform-origin:50% 100%;'),
                i2: ROLE() + a('fade', 0.4, 0.95),
                t2: names[0].r,
              },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.5, 0.2),
              sweep: 1.5,
            }),
            plate({
              optional: true,
              x: 5,
              b: 16,
              w: 20,
              h: 3,
              d: 3,
              c: C.goldX,
              fx: 'padding:0 1.6cqw;',
              ct: { i: CAPS(1.15, K, 'letter-spacing:.12em'), t: third },
              org: '50% 50%',
              from: 'rotateX(-180deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.55),
            }),
            plate({
              x: 5 + grownWidth('MX-08-main', 42, 70),
              b: 6.5,
              w: 9.5,
              h: 9.5,
              d: 9.5,
              c: C.redX,
              fx: MID,
              ct: {
                i: T(2.6, AT, 800, 'line-height:1'),
                t: time,
                i2: CAPS(1.05, AT, 'margin-top:.4cqw'),
                t2: monthYear,
              },
              org: '50% 50%',
              from: 'translateY(-12cqw) rotateY(-180deg)',
              mid: 'translateY(.4cqw) rotateY(8deg)',
              end: 'translateY(0cqw) rotateY(0deg)',
              an: a('t3o', 0.7, 0.85),
              o: a('fade', 0.2, 0.85),
            }),
          ],
        ],
        [
          'MX-09',
          'Event hero',
          'A big gold date with real depth swings in, a gold bar grows, the month tracks in, the event rises, a red rule runs out.',
          [
            shade(24),
            obj({
              x: 5,
              b: 5.4,
              w: 15,
              h: 13,
              org: '0% 50%',
              from: 'rotateY(-100deg)',
              mid: 'rotateY(8deg)',
              end: 'rotateY(0deg)',
              an: a('t3o', 0.8, 0.1),
              faces: [
                F(
                  'left:0;top:0;width:15cqw;height:13cqw;backface-visibility:visible;display:flex;align-items:center;',
                  T(12, GL, 800, 'line-height:1;letter-spacing:-.04em;' + XGB),
                  day,
                ),
              ],
            }),
            plate({
              x: 21.4,
              b: 7,
              w: 0.3,
              h: 11,
              d: 1.6,
              c: C.gold,
              fx: 'padding:0;',
              org: '50% 100%',
              from: 'scaleY(0)',
              end: 'scaleY(1)',
              an: a('t3', 0.5, 0.5, 'wipe'),
            }),
            txt(24, 14.6, 40, 2.4, CAPS(1.5, GL, SH) + a('track', 0.8, 0.6), monthYear),
            txt(24, 9.4, 40, 5, T(3.8, W, 800, 'overflow:hidden;' + SH), '', {
              words: words('mask', 0.8, 0.12),
            }),
            txt(24, 6.8, 40, 2.4, T(1.7, '#f6f1e7', 500, SH) + a('fade', 0.5, 1.05), names[0].r),
            plate({
              x: 5,
              b: 4.6,
              w: 56,
              h: 0.5,
              d: 1.4,
              c: C.red,
              fx: 'padding:0;',
              org: '0% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.8, 1.05, 'wipe'),
            }),
          ],
        ],
        [
          'MX-10',
          'Announcement banner',
          'A thick band stands up, gold rails run out along it, a red cube tumbles in, two lines rise, light sweeps.',
          [
            plate({
              fit: { key: 'MX-10-main', width: grownWidth('MX-10-main', 100, 100), max: 100 },
              x: 0,
              b: 5.5,
              w: 100,
              h: 10,
              d: 2.6,
              c: Object.assign({}, C.blk, { top: GL }),
              fx: `padding:.65cqw 5cqw .65cqw ${6.5 + grownWidth('MX-10-label', 14.5, 30)}cqw;`,
              ct: {
                i: T(2.8, W, 800) + a('up', 0.5, 0.8),
                t: names[0].n,
                i2: T(1.7, GL, 500, 'margin-top:.35cqw') + a('up', 0.5, 0.95),
                t2: names[0].r,
              },
              org: '50% 100%',
              from: 'rotateX(-95deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.55),
              sweep: 1.55,
            }),
            plate({
              x: 0,
              b: 15.5,
              w: 100,
              h: 0.3,
              d: 2.8,
              c: C.gold,
              fx: 'padding:0;',
              org: '0% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.7, 0.3, 'wipe'),
            }),
            plate({
              x: 0,
              b: 5.2,
              w: 100,
              h: 0.3,
              d: 2.8,
              c: C.gold,
              fx: 'padding:0;',
              org: '100% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.7, 0.4, 'wipe'),
            }),
            plate({
              optional: true,
              fit: { key: 'MX-10-label', width: grownWidth('MX-10-label', 14.5, 30), max: 30 },
              x: 4,
              b: 5.5,
              w: grownWidth('MX-10-label', 14.5, 30),
              h: 10,
              d: 6,
              c: C.redX,
              fx: 'padding:0 1.8cqw;',
              ct: {
                i: CAPS(1.15, AT),
                t: third,
              },
              org: '50% 50%',
              from: 'translateY(-16cqw) rotateY(-90deg) rotateX(-30deg)',
              mid: 'translateY(.5cqw) rotateY(6deg) rotateX(3deg)',
              end: 'translateY(0cqw) rotateY(0deg) rotateX(0deg)',
              an: a('t3o', 0.7, 0.45),
              o: a('fade', 0.2, 0.45),
            }),
          ],
        ],
        [
          'MX-11',
          'Two-language duo',
          'A gold cube spins in, a red bar grows, the English and Gujarati bars roll over into place one after the other.',
          [
            plate({
              fit: { key: 'MX-11-main', width: grownWidth('MX-11-main', 28, 73.6), max: 73.6 },
              x: 21.4,
              b: 12,
              w: grownWidth('MX-11-main', 28, 73.6),
              h: names[0].r.includes('\n') ? 8.2 : 6,
              d: 3,
              c: C.blkX,
              fx: 'padding:0 2.4cqw;',
              ct: { i: NAME(W, 'font-size:3.1cqw;'), t: names[0].n, i2: ROLE(), t2: names[0].r },
              org: '50% 50%',
              from: 'rotateX(-180deg)',
              end: 'rotateX(0deg)',
              an: a('t3', 0.6, 0.55),
              sweep: 1.35,
            }),
            plate({
              x: 20.2,
              b: 6,
              w: 0.5,
              h: 12,
              d: 2,
              c: C.red,
              fx: 'padding:0;',
              org: '50% 0%',
              from: 'scaleY(0)',
              end: 'scaleY(1)',
              an: a('t3', 0.45, 0.45, 'wipe'),
            }),
            plate({
              x: 5,
              b: 6.5,
              w: 11,
              h: 11,
              d: 7,
              c: C.goldX,
              fx: MID,
              ct: { i: gu + T(4.6, K, 800, 'line-height:1'), t: names[0].i },
              org: '50% 50%',
              from: 'rotateY(-270deg) rotateX(-20deg)',
              mid: 'rotateY(10deg) rotateX(2deg)',
              end: 'rotateY(0deg) rotateX(0deg)',
              an: a('t3o', 0.9),
            }),
          ],
        ],
        [
          'MX-12',
          'Thought from far away',
          'A gold quote mark turns in from far away, each Gujarati word flies forward into place, a gold bar grows out from the middle.',
          [
            shade(27),
            obj({
              x: 46.5,
              b: 16.5,
              w: 7,
              h: 7,
              org: '50% 50%',
              from: 'translateZ(-30cqw) rotateY(-180deg)',
              end: 'translateZ(0cqw) rotateY(0deg)',
              an: a('t3', 0.8, 0.1),
              o: a('fade', 0.3, 0.1),
              faces: [
                F(
                  'left:0;top:0;width:7cqw;height:7cqw;backface-visibility:visible;display:flex;justify-content:center;',
                  T(8, GL, 800, 'line-height:1;' + XG),
                  '“',
                ),
              ],
            }),
            obj({
              fit: { key: 'MX-12-main', width: grownWidth('MX-12-main', 100, 100), max: 100 },
              x: 0,
              b: 10.2,
              w: 100,
              h: 6,
              faces: [
                F(
                  'left:5cqw;top:0;width:90cqw;height:6cqw;transform-style:preserve-3d;display:flex;justify-content:center;align-items:center;',
                  gu + T(3.8, W, 800, 'line-height:1.35;transform-style:preserve-3d;' + SH),
                  '',
                  { words: words('zin', 0.5, 0.14, 0.7) },
                ),
              ],
            }),
            plate({
              x: 38,
              b: 9,
              w: 24,
              h: 0.35,
              d: 1.4,
              c: C.gold,
              fx: 'padding:0;',
              org: '50% 50%',
              from: 'scaleX(0)',
              end: 'scaleX(1)',
              an: a('t3', 0.7, 1.25, 'wipe'),
            }),
            txt(
              5,
              names[0].r.includes('\n') ? 4.2 : 5.6,
              90,
              names[0].r.includes('\n') ? 4 : 2.6,
              CAPS(1.4, GL, SH) + a('track', 0.8, 1.35),
              names[0].r,
              null,
              'justify-content:center;',
            ),
          ],
        ],
      ],
    };
  };
  // More like MX-01 (royal package) and MX-05 (card deck): straight at rest, each with its own colours,
  // and three movements each: in, next name, take off.
  const NM = names;
  const tp = (x, y, z, rx, ry, rz, sx, sy) =>
    `translate3d(${x || 0}cqw,${y || 0}cqw,${z || 0}cqw) rotateX(${rx || 0}deg) rotateY(${ry || 0}deg) rotateZ(${rz || 0}deg) scale(${sx == null ? 1 : sx},${sy == null ? (sx == null ? 1 : sx) : sy})`;
  const TP0 = tp();
  const tpo = (o) => tp(o.x, o.y, o.z, o.rx, o.ry, o.rz, o.sx, o.sy);
  const ok2 = (c, a, b) => crc(c, a) >= 4.5 && crc(c, b) >= 4.5;
  const pick = (list, a, b) =>
    list.find((c) => ok2(c, a, b)) || (crc(W, a) + crc(W, b) > crc(K, a) + crc(K, b) ? W : K);
  const fitG = (c, up, down) => {
    for (let k = 0; k < 9; k++) {
      const b = mixc(c, '#000000', k * 0.06),
        g = [mixc(b, W, up), mixc(b, K, down)];
      if (ok2(W, g[0], g[1]) || ok2(K, g[0], g[1])) return g;
    }
    return [c, c];
  };
  const ACCo = s.acc !== 'own' && ACC[s.acc] ? ACC[s.acc][1] : null,
    METo = s.met !== 'own' && MET[s.met] ? MET[s.met][1] : null;
  const pal2 = (p) => {
    const A = ACCo || p.acc,
      M = METo || p.met,
      P = ACCo && lumc(p.plate) < 0.5 ? mixc(ACCo, '#000000', 0.62) : p.plate,
      S = p.strip;
    const pl = fitG(P, 0.1, 0.22),
      st = fitG(S, 0.08, 0.08),
      ac = fitG(A, 0.1, 0.05);
    const nameC = pick([W, K], pl[0], pl[1]);
    const ML = mixc(M, W, 0.45);
    return {
      A,
      M,
      P,
      S,
      ML,
      nameC,
      roleC: pick([ML, mixc(nameC, P, 0.22), nameC], pl[0], pl[1]),
      stripC: pick([W, K], st[0], st[1]),
      accC: pick([W, K], ac[0], ac[1]),
      metC: pick([K, W], mixc(M, W, 0.6), M),
      GGm: `linear-gradient(135deg,${mixc(M, W, 0.6)} 0%,${M} 42%,${mixc(M, W, 0.5)} 68%,${M} 100%)`,
      plate: {
        front: `linear-gradient(180deg,${pl[0]},${pl[1]})`,
        top: M,
        right: mixc(P, K, 0.35),
        left: mixc(P, W, 0.12),
        bottom: mixc(P, K, 0.6),
      },
      strip: {
        front: `linear-gradient(180deg,${st[0]},${st[1]})`,
        top: mixc(S, W, 0.3),
        right: mixc(S, K, 0.25),
        left: mixc(S, W, 0.1),
        bottom: mixc(S, K, 0.5),
      },
      acc: {
        front: `linear-gradient(180deg,${ac[0]},${ac[1]})`,
        top: mixc(A, W, 0.22),
        right: mixc(A, K, 0.15),
        left: mixc(A, K, 0.05),
        bottom: mixc(A, K, 0.6),
        back: A,
      },
    };
  };
  const mk2 = (on, spec, st) => {
    const a = (k, d, t, e, n) =>
      on ? `animation:${k} ${d}s ${E[e || 'out']} ${t || 0}s ${n || 1} both;` : '';
    const F = (f, i, t, m) =>
      Object.assign({ f, i: i || '', t: t || '', i2: '', t2: '', words: [] }, m || {});
    const at = (ox, oy, l, t, w, h) =>
      `left:${(ox + l).toFixed(3)}cqw;top:${(oy + t).toFixed(3)}cqw;width:${w}cqw;height:${h}cqw;`;
    const ph = st.ph,
      cur = NM[st.cur % 2],
      nxt = ph === 'next' ? NM[(st.cur + 1) % 2] : cur;
    // a slab whose back can carry words, turned over on X (split-flap)
    const slab2 = (w, h, d, c, front, back, fx) => {
      const z = d / 2,
        L = [];
      L.push(
        F(
          at(0, 0, 0, (h - d) / 2, w, d) +
            `background:${c.bottom};transform:rotateX(-90deg) translateZ(${h / 2}cqw);`,
        ),
      );
      L.push(
        F(
          at(0, 0, (w - d) / 2, 0, d, h) +
            `background:${c.left};transform:rotateY(-90deg) translateZ(${w / 2}cqw);`,
        ),
      );
      L.push(
        F(
          at(0, 0, (w - d) / 2, 0, d, h) +
            `background:${c.right};transform:rotateY(90deg) translateZ(${w / 2}cqw);`,
        ),
      );
      L.push(
        F(
          at(0, 0, 0, (h - d) / 2, w, d) +
            `background:${c.top};transform:rotateX(90deg) translateZ(${h / 2}cqw);`,
        ),
      );
      L.push(
        F(
          at(0, 0, 0, 0, w, h) +
            `background:${c.front};transform:translateZ(${z}cqw);${COL}padding:0 2.6cqw;${fx || ''}`,
          front.i,
          front.t,
          { i2: front.i2 || '', t2: front.t2 || '' },
        ),
      );
      L.push(
        F(
          at(0, 0, 0, 0, w, h) +
            `background:${c.front};transform:rotateX(180deg) translateZ(${z}cqw);${COL}padding:0 2.6cqw;${fx || ''}`,
          back.i,
          back.t,
          { i2: back.i2 || '', t2: back.t2 || '' },
        ),
      );
      return L;
    };
    const sweep = (w, h, z, t) =>
      F(
        `left:0;top:0;width:${w}cqw;height:${h}cqw;transform:translateZ(${z}cqw);overflow:hidden;pointer-events:none;`,
        'position:absolute;top:0;bottom:0;left:0;width:32%;background:linear-gradient(100deg,transparent,rgba(255,246,220,.32),transparent);transform:translateX(-120%);' +
          a('sweep', 1.1, t, 'soft'),
      );
    // Turned over to the next name, a slab's lower edge is its upper one: it takes that one's light as it comes up.
    const turnedOver = ({ faces, upper, fd = 0.7, ft = 0 }) => {
      if (ph !== 'next' || !upper) return faces;
      const [lower, ...others] = faces;
      const light = `position:absolute;inset:0;background:${upper};` + a('fade', fd / 2, ft + fd / 2, 'lin');
      return [{ ...lower, i: light, t: ' ' }, ...others];
    };
    // one piece through the three movements
    const piece = (p) => {
      let from = TP0,
        mid = null,
        end,
        an = '',
        o = PER,
        org = p.org || '50% 50%';
      if (ph === 'in') {
        end = p.inEnd || TP0;
        if (on) {
          from = p.H;
          mid = p.M;
          an = a(p.M ? 't3o' : 't3', p.d, p.t, p.e);
          o = PER + a('fade', 0.22, p.t);
        }
      } else if (ph === 'next') {
        org = p.fo || '50% 50%';
        end = p.flip;
        mid = p.fm;
        if (on)
          an = p.fm ? a('turn', p.fd || 0.7, p.ft || 0, 'lin') : a('t3n', p.fd || 0.7, p.ft || 0, 'soft');
      } else if (ph === 'rest') {
        end = TP0;
      } else {
        end = p.X;
        org = p.Xo || org;
        o = PER + 'opacity:0;';
        if (on) {
          from = TP0;
          an = a('t3x', p.xd || 0.45, p.xt || 0, 'soft');
          o = PER + 'opacity:0;' + a('fadeOut', (p.xd || 0.45) * 0.6, (p.xt || 0) + (p.xd || 0.45) * 0.4);
        }
      }
      return {
        o,
        r:
          'transform-style:preserve-3d;' +
          `left:${p.x}cqw;bottom:${p.b}cqw;width:${p.w}cqw;height:${p.h}cqw;transform-origin:${org};--from:${from};--mid:${mid || end};--end:${end};transform:${end};` +
          an,
        faces: turnedOver(p),
        fit: p.fit,
      };
    };
    const NAMEc = (c, x) => T(3.3, c, 800, x);
    const ROLEc = (c, x) => T(1.75, c, 500, 'margin-top:.45cqw;' + (x || ''));
    if (spec.kind === 'royal') {
      const P = pal2(spec.pal),
        v = spec.v;
      const coinF = (() => {
        const dia = 11,
          n = 12,
          gap = 0.12,
          z0 = ((n - 1) * gap) / 2,
          L = [];
        for (let k = n - 1; k >= 1; k--)
          L.push(
            F(
              `left:0;top:0;width:${dia}cqw;height:${dia}cqw;border-radius:50%;background:${k % 2 ? P.M : mixc(P.M, W, 0.2)};transform:translateZ(${(z0 - k * gap).toFixed(3)}cqw);backface-visibility:visible;`,
            ),
          );
        const face = `left:0;top:0;width:${dia}cqw;height:${dia}cqw;border-radius:50%;background:radial-gradient(circle at 35% 30%,${mixc(P.M, W, 0.75)},${mixc(P.M, W, 0.2)} 45%,${P.M} 75%,${mixc(P.M, W, 0.35)});${MID}display:flex;box-shadow:inset 0 0 0 .35cqw ${P.ML},inset 0 0 0 .7cqw ${P.M};`;
        L.push(
          F(
            face + `transform:translateZ(${z0.toFixed(3)}cqw);`,
            T(3.6, P.metC, 800, 'letter-spacing:-.02em'),
            cur.i,
          ),
        );
        L.push(
          F(
            face + `transform:rotateY(180deg) translateZ(${z0.toFixed(3)}cqw);`,
            T(3.6, P.metC, 800, 'letter-spacing:-.02em'),
            nxt.i,
          ),
        );
        return L;
      })();
      const ct = (who) => ({ i: NAMEc(P.nameC), t: who.n, i2: ROLEc(P.roleC), t2: who.r });
      const stc = (who) => ({ i: CAPS(1.1, P.stripC, 'letter-spacing:.12em'), t: who.s });
      const R0 = spec.R;
      const pieces = [];
      // A long name widens the plate itself, so that it stays joined to its coin.
      const key = MORE.find((entry) => entry[3].v === v)[0],
        plateWidth = grownWidth(key, 34, 77.8),
        fit = { key, width: plateWidth, max: 77.8 };
      const capP = {
        x: 15 + plateWidth,
        b: 8,
        w: 2.2,
        h: 8,
        org: '50% 100%',
        faces: [...slab2(2.2, 8, 3, P.acc, {}, {}, 'padding:0;')],
        ...R0.cap,
        flip: tp(0, 0, 0, 360),
        ft: 0.35,
        X: tp(0, 0, 0, 0, 0, 0, 1, 0),
        xd: 0.25,
      };
      const stripP = {
        fit,
        x: 15,
        b: 3.9,
        w: plateWidth - 4,
        h: 3.1,
        upper: P.strip.top,
        faces: slab2(plateWidth - 4, 3.1, 0.8, P.strip, stc(cur), stc(nxt), 'padding:0 2.6cqw 0 4.6cqw;'),
        ...R0.strip,
        flip: tp(0, 0, 0, 180),
        ft: 0.25,
        fd: 0.6,
        X: tp(0, 0, 0, 95),
        xd: 0.3,
      };
      if (v === 'slices') {
        const h3 = 8 / 3;
        [2, 1, 0].forEach((k) => {
          const off = (who) => ({
            i: '',
            t: `<div data-lt-fit-viewport="" style="position:absolute;left:4.6cqw;right:5cqw;top:${(0.875 - k * h3).toFixed(3)}cqw;height:3.8cqw;${NAMEc(P.nameC)}">${who.n}</div>`,
            i2: '',
            t2: `<div data-lt-fit-viewport="" style="position:absolute;left:4.6cqw;right:5cqw;top:${(5.125 - k * h3).toFixed(3)}cqw;height:2.2cqw;${T(1.75, P.roleC, 500)}">${who.r}</div>`,
          });
          pieces.push({
            x: 15,
            b: 8 + (2 - k) * h3,
            w: plateWidth,
            fit,
            h: h3,
            upper: k === 0 ? P.plate.top : P.plate.right,
            faces: slab2(
              plateWidth,
              h3,
              2,
              k === 0 ? P.plate : { ...P.plate, top: P.plate.right },
              off(cur),
              off(nxt),
              `padding:0;overflow:hidden;background-size:100% 300%;background-position:0 ${k * 50}%;` +
                (k === 0 ? `box-shadow:inset 0 .16cqw 0 ${P.M};` : ''),
            ),
            H: tp(k === 1 ? 30 : -30, 0, -35),
            d: 0.6,
            t: k * 0.12,
            flip: tp(0, 0, 0, k === 1 ? -180 : 180),
            ft: 0.1 + k * 0.1,
            X: tp(k === 1 ? 30 : -30, 0, -35),
            xd: 0.45,
            xt: 0.1 + k * 0.05,
          });
        });
      } else {
        pieces.push({
          x: 15,
          b: 8,
          w: plateWidth,
          fit,
          h: 8,
          upper: P.plate.top,
          faces: [
            ...slab2(
              plateWidth,
              8,
              2,
              P.plate,
              ct(cur),
              ct(nxt),
              `padding-left:4.6cqw;padding-right:5cqw;box-shadow:inset 0 0 0 .14cqw ${P.M};`,
            ),
            ...(on && ph === 'in' ? [sweep(plateWidth, 8, 1.04, R0.sw)] : []),
          ],
          ...R0.plate,
          flip: tp(0, 0, 0, 180),
          ft: 0.1,
          X: tp(0, 0, -30, 0, 30),
          xd: 0.5,
          xt: 0.12,
          ...R0.plate2,
        });
      }
      if (cur.s || nxt.s) pieces.push(stripP);
      pieces.push(capP);
      pieces.push({
        x: 5,
        b: 6.5,
        w: 11,
        h: 11,
        faces: coinF,
        ...R0.coin,
        flip: tp(0, 0, 0, 0, 180),
        ft: 0,
        X: tp(0, 0, -20, 0, 360),
        xd: 0.55,
        xt: 0.25,
        ...R0.coin2,
      });
      return pieces.map(piece);
    }
    // card deck: each card is its own 3D space, stacked by z-index, so no card cuts through another
    const M = METo || spec.rim,
      cards = spec.cards.map((c, i) => (i === 0 && ACCo ? ACCo : c));
    const PS = [{}, { x: 1.8, y: -1.8, z: -1.5 }, { x: 3.6, y: -3.6, z: -3 }];
    const n = 3,
      t0 = st.t || 0,
      D = spec.D;
    const cardOf = (bg) => {
      const g = fitG(bg, 0.1, 0.12),
        tc = pick([W, K], g[0], g[1]);
      return {
        tc,
        rc: pick([mixc(M, W, 0.45), mixc(tc, bg, 0.22), tc], g[0], g[1]),
        front: `background:linear-gradient(180deg,${g[0]},${g[1]});box-shadow:inset 0 0 0 .16cqw ${M},.12cqw .25cqw 0 ${mixc(bg, K, 0.45)}`,
        back: `background:repeating-linear-gradient(135deg,${bg} 0 1cqw,${mixc(bg, M, 0.4)} 1cqw 1.3cqw);box-shadow:inset 0 0 0 .16cqw ${M};`,
      };
    };
    return cards.map((bg, i) => {
      const pos = (((i - t0) % n) + n) % n,
        P0 = PS[pos];
      const who = pos === 1 ? nxt : cur;
      // only the front card carries words; the next one fades its words in as it comes forward
      const tx =
        pos === 0
          ? ph === 'next'
            ? 'opacity:0;' + a('fadeOut', 0.3, 0.5)
            : ''
          : pos === 1 && ph === 'next'
            ? a('fade', 0.25, 0.4)
            : 'opacity:0;';
      let from = P0,
        mid = null,
        end = P0,
        an = '',
        o = PER + `z-index:${3 - pos};`,
        org = '50% 50%';
      if (ph === 'in') {
        const H = D.H(pos, P0);
        from = H.from;
        mid = H.mid;
        org = H.org || org;
        an = a(H.kf || 't3a', H.d, H.t, H.e);
        o += a('fade', 0.2, H.t);
      } else if (ph === 'next') {
        end = PS[(pos + n - 1) % n];
        if (pos === 0) {
          mid = spec.X || { x: 33, y: -9, z: 2, ry: 35, rz: 3 };
          an = a('cyc', 1.2, 0);
          o = PER + 'z-index:0;' + a('zi', 1.2, 0, 'lin');
        } else an = a('t3n', 0.55, 0.18 + (pos - 1) * 0.1);
      } else if (ph === 'out') {
        end = spec.Q ? spec.Q(pos, P0) : { x: (P0.x || 0) + 30, y: (P0.y || 0) - 8, z: 1, ry: 38 };
        an = a('t3x', 0.5, pos * 0.09, 'soft');
        o += 'opacity:0;' + a('fadeOut', 0.3, pos * 0.09 + 0.2);
      }
      const size = 'left:0;top:0;width:36cqw;height:10cqw;border-radius:.5cqw;';
      const words = (card) => [NAMEc(card.tc, tx), who.n, { i2: ROLEc(card.rc, tx), t2: who.r }];
      const own = cardOf(bg);
      const comes = pos === 1 && ph === 'next';
      const faces = [
        F(
          `${size}${own.front},.54cqw 1.2cqw 2.6cqw rgba(0,0,0,.45);${COL}padding:0 3cqw;`,
          ...(comes ? [] : words(own)),
        ),
        F(`${size}transform:rotateY(180deg);${own.back}`),
      ];
      if (ph === 'next') {
        // The deck rests in its own order of colours after every name: each card takes the colour of the place it goes
        // to, the one that comes forward while it is still covered, the front one on its way round the back.
        const rests = cardOf(cards[(pos + n - 1 + t0) % n]),
          light = pos ? a('fade', 0.1, 0, 'lin') : a('fade', 0.2, 0.6, 'lin');
        faces.push(
          F(
            `${size}transform:translateZ(.02cqw);${rests.front};${COL}padding:0 3cqw;${light}`,
            ...(comes ? words(rests) : []),
          ),
          F(`${size}transform:rotateY(180deg) translateZ(.02cqw);${rests.back}${light}`),
        );
      }
      if (on && ph === 'in' && pos === 0) faces.push(sweep(36, 10, 0.05, D.sw));
      return {
        o,
        r:
          `transform-style:preserve-3d;left:5cqw;bottom:7cqw;width:36cqw;height:10cqw;transform-origin:${org};--from:${tpo(from)};--mid:${tpo(mid || end)};--end:${tpo(end)};transform:${tpo(end)};` +
          an,
        faces,
      };
    });
  };
  const RV = {
    fly: {
      coin: { H: tp(0, 0, -20, 0, -540), d: 1.1, t: 0 },
      plate: { H: tp(0, 0, -40, 0, 35), M: tp(0, 0, 1, 0, -5), d: 0.9, t: 0.35, org: '0% 50%' },
      strip: { H: tp(0, 0, 0, 95), d: 0.45, t: 1.1, org: '0% 0%' },
      cap: { H: tp(0, 0, 0, 0, 0, 0, 1, 0), d: 0.4, t: 1.25 },
      sw: 1.7,
    },
    drop: {
      coin: { H: tp(0, -26), M: tp(0, 0.8), d: 0.8, t: 0 },
      plate: { H: tp(-22, 0, -3), d: 0.7, t: 0.55 },
      strip: { H: tp(-18, 0, -3), d: 0.6, t: 0.75 },
      cap: { H: tp(0, -10), M: tp(0, 0.5), d: 0.5, t: 1.05 },
      sw: 1.5,
      plate2: { flip: tp(0, 0, 0, -180), fm: tp(0, 0, 7, -90), fd: 0.8, X: tp(0, 18), xd: 0.4, xt: 0.1 },
      coin2: {
        flip: tp(0, 0, 0, 0, -180),
        fm: tp(0, -7, 0, 0, -90),
        fd: 0.8,
        X: tp(0, 20),
        xd: 0.4,
        xt: 0.2,
      },
    },
    roll: {
      coin: { H: tp(-30, 0, 0, 0, 0, -720), d: 0.9, t: 0 },
      plate: { H: tp(0, 0, 0, 0, -105), d: 0.7, t: 0.8, org: '0% 50%' },
      strip: { H: tp(0, 0, 0, 95), d: 0.45, t: 1.2, org: '0% 0%' },
      cap: { H: tp(0, 0, 0, 0, 0, 0, 1, 0), d: 0.4, t: 1.35 },
      sw: 1.8,
      // One half-turn to the next name: three in a second flashed over a bright slide.
      plate2: { flip: tp(0, 0, 0, 180), fd: 1, X: tp(0, 0, 0, 0, -100), Xo: '0% 50%', xd: 0.45, xt: 0.1 },
      coin2: { flip: tp(0, 0, 0, 0, 900), fd: 1.1, X: tp(-24, 0, 0, 0, 0, -540), xd: 0.55, xt: 0.35 },
    },
    toss: {
      coin: {
        H: tp(0, 6, 0, 0, 0, 0, 0.6),
        M: tp(0, -12, 0, -540, 0, 0, 1),
        inEnd: tp(0, 0, 0, -1080),
        d: 1,
        t: 0,
        e: 'soft',
      },
      plate: { H: tp(0, 0, 0, -95), d: 0.55, t: 0.85, org: '50% 100%' },
      strip: { H: tp(30), d: 0.5, t: 1.1 },
      cap: { H: tp(0, 0, 0, 0, 0, 0, 1, 0), d: 0.4, t: 1.3 },
      sw: 1.7,
      plate2: { flip: tp(0, 0, 0, 180), ft: 0.35, X: tp(0, 0, 0, -95), Xo: '50% 100%', xd: 0.4, xt: 0.1 },
      coin2: {
        flip: tp(0, 0, 0, 0, 900),
        fm: tp(0, -15, 0, 0, 450, 0, 1.15),
        fd: 1.1,
        X: tp(0, -32, 0, 0, 720),
        xd: 0.55,
        xt: 0.25,
      },
    },
    slices: {
      coin: { H: tp(0, 0, 0, 0, -180, 0, 0), M: tp(0, 0, 0, 0, 10, 0, 1.15), d: 0.6, t: 0.75 },
      strip: { H: tp(0, 0, 0, 95), d: 0.45, t: 1, org: '0% 0%' },
      cap: { H: tp(0, 0, 0, 0, 0, 0, 1, 0), d: 0.4, t: 1.2 },
      sw: 1.6,
    },
    rise: {
      coin: { H: tp(0, 0, 0, -95, -360), d: 0.8, t: 0, org: '50% 100%' },
      plate: { H: tp(0, 0, 0, -95), d: 0.6, t: 0.15, org: '50% 100%' },
      strip: { H: tp(0, 0, 0, -95), d: 0.5, t: 0.35, org: '50% 100%' },
      cap: { H: tp(0, 0, 0, -95), d: 0.4, t: 0.5, org: '50% 100%' },
      sw: 1.3,
      plate2: {
        flip: tp(0, 0, 0, 180),
        fm: tp(0, 0, -12, 90),
        ft: 0,
        fd: 0.85,
        X: tp(0, 0, 0, -95),
        Xo: '50% 100%',
        xd: 0.45,
        xt: 0.12,
      },
      coin2: {
        flip: tp(0, 0, 0, 0, 180),
        fm: tp(0, 0, 8, 0, 90),
        fd: 0.85,
        X: tp(0, 0, 0, -95, 0),
        Xo: '50% 100%',
        xd: 0.45,
        xt: 0.25,
      },
    },
    grow: {
      coin: { H: tp(0, 0, 0, 0, -180, 0, 0), M: tp(0, 0, 0, 0, 10, 0, 1.12), d: 0.6, t: 0 },
      plate: { H: tp(0, 0, 0, 0, 0, 0, 0, 1), d: 0.6, t: 0.45, org: '0% 50%', e: 'wipe' },
      strip: { H: tp(0, 0, 0, 0, 0, 0, 0, 1), d: 0.5, t: 0.7, org: '0% 50%', e: 'wipe' },
      cap: { H: tp(0, 0, 0, 0, 0, 0, 0), M: tp(0, 0, 0, 0, 0, 0, 1.2), d: 0.45, t: 1 },
      sw: 1.4,
      plate2: {
        flip: tp(0, 0, 0, 180),
        fm: tp(0, 0, 0, 90, 0, 0, 0, 1),
        fo: '0% 50%',
        fd: 1,
        X: tp(0, 0, 0, 0, 0, 0, 0, 1),
        Xo: '0% 50%',
        xd: 0.4,
        xt: 0.05,
      },
      coin2: { flip: tp(0, 0, 0, 0, 540), fd: 1, X: tp(0, 0, 0, 0, 360, 0, 0), xd: 0.5, xt: 0.35 },
    },
    arc: {
      coin: { H: tp(40, -30, -20, 0, -720), M: tp(-1, 0.6, 1, 0, 10), d: 1, t: 0 },
      plate: { H: tp(0, 0, 0, 0, 100), d: 0.65, t: 0.75, org: '100% 50%' },
      strip: { H: tp(0, 0, 0, 95), d: 0.45, t: 1.1, org: '0% 0%' },
      cap: { H: tp(0, 0, 0, 0, 0, 0, 1, 0), d: 0.4, t: 1.25 },
      sw: 1.7,
      // One half-turn, as in roll.
      plate2: { flip: tp(0, 0, 0, -180), fd: 1, X: tp(0, 0, 0, 0, 100), Xo: '100% 50%', xd: 0.45, xt: 0.1 },
      coin2: {
        flip: tp(0, 0, 0, 0, -540),
        fm: tp(9, -9, 4, 0, -270),
        fd: 1.05,
        X: tp(40, -30, -20, 0, 540),
        xd: 0.6,
        xt: 0.25,
      },
    },
  };
  const back = (pos) => 2 - pos;
  const DV = {
    deal: {
      sw: 1.3,
      H: (pos) => ({ from: { x: -20, y: 14, z: -30, rz: -25, ry: -60 }, d: 0.6, t: back(pos) * 0.15 }),
    },
    fall: {
      sw: 1.4,
      H: (pos, P0) => ({
        from: { x: P0.x, y: -30, z: P0.z, rx: -30 },
        mid: { x: P0.x, y: (P0.y || 0) + 0.6, z: P0.z },
        kf: 't3oa',
        d: 0.7,
        t: back(pos) * 0.18,
      }),
    },
    flip: {
      sw: 1.6,
      H: (pos, P0) => ({
        from: { x: 38, ry: 180 },
        mid: { x: 19 + (P0.x || 0) / 2, y: (P0.y || 0) / 2, z: -12, ry: 90 },
        kf: 'turn',
        e: 'lin',
        d: 0.95,
        t: pos * 0.2,
      }),
    },
    shuffle: {
      sw: 1.2,
      H: (pos, P0) => ({ from: { x: 45, y: P0.y, z: (P0.z || 0) - 6 }, d: 0.55, t: back(pos) * 0.12 }),
    },
    rise: { sw: 1.4, H: (pos, P0) => ({ from: { x: P0.x, y: P0.y, z: -50 }, d: 0.7, t: back(pos) * 0.16 }) },
    spread: {
      sw: 1.3,
      H: (pos) =>
        pos === 0
          ? { from: { y: 6 }, d: 0.45, t: 0 }
          : { from: { z: -0.2 * pos }, d: 0.5, t: 0.35 + (pos - 1) * 0.1 },
    },
    hinge: {
      sw: 1.3,
      H: (pos, P0) => ({
        from: Object.assign({}, P0, { rx: 96 }),
        d: 0.55,
        t: back(pos) * 0.14,
        org: '50% 0%',
      }),
    },
    spin: {
      sw: 1.5,
      H: (pos, P0) => ({
        from: { x: [0, -34, 40][pos], y: pos ? P0.y : -26, z: -20, ry: -360 },
        d: 0.9,
        t: back(pos) * 0.2,
      }),
    },
  };
  const MORE = [
    [
      'RP-01',
      'Royal blue night',
      'Like MX-01: the gold coin spins in from far away, the slab flies in and lands straight, the strip drops, light sweeps.',
      {
        kind: 'royal',
        v: 'fly',
        R: RV.fly,
        pal: { plate: '#0d1b3f', acc: '#2350d8', met: '#d4af37', strip: '#f6f1e7' },
      },
    ],
    [
      'RP-02',
      'Emerald crest',
      'The coin drops in and bounces, the slab and strip slide out from behind it, the end cap bounces on.',
      {
        kind: 'royal',
        v: 'drop',
        R: RV.drop,
        pal: { plate: '#06291c', acc: '#0b7a4b', met: '#d4af37', strip: '#ffffff' },
      },
    ],
    [
      'RP-03',
      'Maroon and champagne',
      'The coin rolls in like a wheel, the slab swings open from it like a door, the strip flips down.',
      {
        kind: 'royal',
        v: 'roll',
        R: RV.roll,
        pal: { plate: '#2a0a12', acc: '#8a1530', met: '#d9c08c', strip: '#f6f1e7' },
      },
    ],
    [
      'RP-04',
      'Ivory, red and gold',
      'The coin is tossed up, spins and lands, the ivory slab stands up from its base, the black strip slides in.',
      {
        kind: 'royal',
        v: 'toss',
        R: RV.toss,
        pal: { plate: '#f6f1e7', acc: '#d7192a', met: '#d4af37', strip: '#141414' },
      },
    ],
    [
      'RP-05',
      'Black and rose gold',
      'The slab builds itself from three slices that fly in from far away, then the rose-gold coin pops on.',
      {
        kind: 'royal',
        v: 'slices',
        R: RV.slices,
        pal: { plate: '#121212', acc: '#7a1f3d', met: '#c9897a', strip: '#f7ece8' },
      },
    ],
    [
      'RP-06',
      'Purple and gold',
      'The whole package stands up from the floor together, the coin turning as it rises.',
      {
        kind: 'royal',
        v: 'rise',
        R: RV.rise,
        pal: { plate: '#1d0f33', acc: '#5e2b97', met: '#d4af37', strip: '#ffffff' },
      },
    ],
    [
      'RP-07',
      'White, navy and silver',
      'The silver coin turns in, the white slab grows out of it, the navy strip grows after it.',
      {
        kind: 'royal',
        v: 'grow',
        R: RV.grow,
        pal: { plate: '#ffffff', acc: '#1c2f6b', met: '#bfc3c8', strip: '#1c2f6b' },
      },
    ],
    [
      'RP-08',
      'Teal and copper',
      'The copper coin flies in on a curve from the top right, the slab swings in from the right.',
      {
        kind: 'royal',
        v: 'arc',
        R: RV.arc,
        pal: { plate: '#062a2e', acc: '#0b7480', met: '#c27a46', strip: '#f6f1e7' },
      },
    ],
    [
      'CD-01',
      'Black, gold and red deck',
      'Like MX-05: the cards are dealt in from far away and land in a straight stack.',
      { kind: 'deck', D: DV.deal, rim: '#d4af37', cards: ['#141414', '#d4af37', '#d7192a'] },
    ],
    [
      'CD-02',
      'Sapphire deck',
      'The cards fall in from above one by one and bounce into a straight stack.',
      {
        kind: 'deck',
        X: { y: -18, rx: -30 },
        Q: (pos, P0) => ({ x: P0.x, y: 20, rx: 50 }),
        D: DV.fall,
        rim: '#bfc3c8',
        cards: ['#0f2a5c', '#0f52ba', '#e9edf5'],
      },
    ],
    [
      'CD-03',
      'Kesari deck',
      'A face-down pile on the right turns over card by card, each landing behind the last.',
      {
        kind: 'deck',
        X: { x: 38, y: -3, ry: 180 },
        Q: () => ({ x: 38, ry: 180 }),
        D: DV.flip,
        rim: '#d4af37',
        cards: ['#ffffff', '#e46a12', '#1a1a1a'],
      },
    ],
    [
      'CD-04',
      'Emerald and ivory deck',
      'The cards are shuffled in from the right, the back one first.',
      {
        kind: 'deck',
        X: { x: -44, ry: -30 },
        Q: (pos, P0) => ({ x: -46, y: P0.y }),
        D: DV.shuffle,
        rim: '#d4af37',
        cards: ['#062d1f', '#f4efe3', '#096b42'],
      },
    ],
    [
      'CD-05',
      'Royal and white deck',
      'The cards come forward from far behind, one after the other.',
      {
        kind: 'deck',
        X: { x: 26, y: -17, z: -26 },
        Q: (pos, P0) => ({ x: P0.x, y: P0.y, z: -60 }),
        D: DV.rise,
        rim: '#bfc3c8',
        cards: ['#1c2f6b', '#ffffff', '#2350d8'],
      },
    ],
    [
      'CD-06',
      'Black and rose deck',
      'The top card rises in, then the others spread out from behind it.',
      {
        kind: 'deck',
        X: { y: 19, rx: 30 },
        Q: (pos) => ({ y: 0, z: -0.2 * pos, sx: pos ? 1 : 0.2 }),
        D: DV.spread,
        rim: '#c9897a',
        cards: ['#141414', '#f3e1dc', '#c9897a'],
      },
    ],
    [
      'CD-07',
      'Wine and champagne deck',
      'Each card drops down from its top edge like a hanging sign.',
      {
        kind: 'deck',
        X: { y: -19, rx: 180 },
        Q: (pos, P0) => Object.assign({}, P0, { rx: 100, y: (P0.y || 0) - 4 }),
        D: DV.hinge,
        rim: '#d9c08c',
        cards: ['#3a0d18', '#d9c08c', '#8a1530'],
      },
    ],
    [
      'CD-08',
      'White, red and navy deck',
      'The cards spin in from three sides and settle straight.',
      {
        kind: 'deck',
        X: { x: 39, y: -8, rz: 24 },
        Q: (pos, P0) => ({ x: [0, -34, 40][pos], y: pos ? P0.y : -26, z: -20, ry: 300 }),
        D: DV.spin,
        rim: '#bfc3c8',
        cards: ['#ffffff', '#d7192a', '#1c2f6b'],
      },
    ],
  ];
  // 24 more, each built a different way. Every one has three movements: in, next name, off; straight at rest.
  E.pop = 'cubic-bezier(.3,1.45,.5,1)';
  E.go = 'cubic-bezier(.6,0,.9,.5)';
  const mk3 = (on, spec, st) => {
    const a = (k, d, t, e, n) =>
      on ? `animation:${k} ${d}s ${E[e || 'out']} ${(+(t || 0)).toFixed(3)}s ${n || 1} both;` : '';
    const F = (f, t, i) => ({ f, i: i || '', t: t || '', i2: '', t2: '', words: [] });
    const ph = st.ph,
      cur = NM[st.cur % 2],
      nxt = ph === 'next' ? NM[(st.cur + 1) % 2] : cur,
      P = pal2(spec.pal),
      ink = P.nameC;
    const abs = (l, t, w, h) =>
      `position:absolute;left:${(+l).toFixed(3)}cqw;top:${(+t).toFixed(3)}cqw;width:${(+w).toFixed(3)}cqw;height:${(+h).toFixed(3)}cqw;`;
    const fill = 'position:absolute;inset:0;';
    const hair = (w, c) => `box-shadow:inset 0 0 0 ${w || 0.14}cqw ${c || P.M};`;
    // words: name over role
    const wd = (w, o = {}) =>
      `<div style="${fill}${COL}padding:0 ${o.p == null ? 2.4 : o.p}cqw;${o.x || ''}"><div style="${T(o.n || 3.3, o.c || ink, 800)}">${w.n}</div>${o.one ? '' : `<div style="${T(o.r || 1.7, o.rc || P.roleC, 500, 'margin-top:.4cqw')}">${w.r}</div>`}</div>`;
    const one = (txt, sz, c, x, w) =>
      `<div style="${fill}${MID}display:flex;${x || ''}"><div style="${T(sz, c, w || 800)}">${txt}</div></div>`;
    const left = (txt, sz, c, pad, caps) =>
      `<div style="${fill}${COL}padding:0 ${pad}cqw;"><div style="${caps ? CAPS(sz, c, 'letter-spacing:.12em') : T(sz, c, 700)}">${txt}</div></div>`;
    const lay = (h, x) => `<div style="${fill}${x || ''}">${h}</div>`;
    // words that change while the piece stays: the old ones leave, the new ones arrive
    const sw = (mk, kind, t = 0, d = 0.42) =>
      ph === 'next'
        ? lay(mk(cur), 'opacity:0;' + a(kind + 'Out', d, t, 'soft')) +
          lay(mk(nxt), a(kind + 'In', d + 0.08, t + d * 0.55))
        : lay(mk(cur), ph === 'in' && spec.lead != null ? a(kind + 'In', 0.5, spec.lead) : '');
    // words that change while the piece is shut
    const half = (mk, d, t = 0) =>
      ph === 'next'
        ? lay(mk(cur), 'opacity:0;' + a('hideH', d, t, 'lin')) + lay(mk(nxt), a('showH', d, t, 'lin'))
        : lay(mk(cur));
    const gone = (h, t, d = 0.25) => (ph === 'next' ? lay(h, 'opacity:0;' + a('fadeOut', d, t, 'lin')) : h);
    const cut = (h, l, t, w, hh) => `<div data-lt-fit-viewport="" style="${abs(-l, -t, w, hh)}">${h}</div>`;
    // a solid box; q holds what is written on each side, q.bg other colours, q.by which way the back reads
    const box = (w, h, d, c, q = {}, fx = '') =>
      [
        ['bottom', w, d, 0, (h - d) / 2, `rotateX(-90deg) translateZ(${h / 2}cqw)`],
        ['left', d, h, (w - d) / 2, 0, `rotateY(-90deg) translateZ(${w / 2}cqw)`],
        ['right', d, h, (w - d) / 2, 0, `rotateY(90deg) translateZ(${w / 2}cqw)`],
        ['top', w, d, 0, (h - d) / 2, `rotateX(90deg) translateZ(${h / 2}cqw)`],
        [
          'back',
          w,
          h,
          0,
          0,
          `${q.by === 'x' ? 'rotateX(180deg)' : 'rotateY(180deg)'} translateZ(${d / 2}cqw)`,
        ],
        ['front', w, h, 0, 0, `translateZ(${d / 2}cqw)`],
      ].map(([k, fw, fh, l, t, tf]) =>
        F(
          abs(l, t, fw, fh) +
            `overflow:hidden;background:${(q.bg && q.bg[k]) || (k === 'back' ? c.front : c[k])};transform:${tf};${k === 'front' || k === 'back' || (q.all && q[k] != null) ? fx : ''}`,
          q[k] || '',
        ),
      );
    // a holder that keeps its children in the same 3D space
    const hold = (h, x) =>
      F(
        fill + 'width:100%;height:100%;transform-style:preserve-3d;backface-visibility:visible;' + (x || ''),
        h,
        'transform-style:preserve-3d;',
      );
    const vars = (f, m, e) => `--from:${f};--mid:${m || e};--end:${e};transform:${e};`;
    // one piece through in, next, rest and off. i/n/o = [pose, seconds, delay, options]
    const pc = (p) => {
      const bz = p.bz ? `translateZ(${p.bz}cqw) ` : '',
        // at rest it stands at no depth: a movement starts and ends there, so nothing jumps
        stands = bz && 'translateZ(0cqw) ',
        q0 = { in: p.i, next: p.n, out: p.o }[ph],
        S = ph === 'out' ? q0 || [tp(0, 0, -30, 0, 30), 0.45, 0] : q0,
        q = (S && S[3]) || {};
      let from = stands + TP0,
        mid = null,
        end = 'none',
        an = '',
        o = PER + (p.pv ? `perspective-origin:${p.pv};` : '') + (p.z != null ? `z-index:${p.z};` : '');
      if (S && ph === 'in') {
        from = bz + S[0];
        mid = q.mid && bz + q.mid;
        an = a(q.kf || (mid ? 't3o' : 't3'), S[1], S[2], q.e);
        o += q.wr || (q.solid ? '' : a('fade', 0.18, S[2]));
      }
      if (S && ph === 'next') {
        end = stands + S[0];
        if (q.from) from = bz + q.from;
        mid = q.mid && bz + q.mid;
        an = a(q.kf || (mid ? 'turn' : 't3'), S[1], S[2], q.e || (mid ? 'lin' : 'soft'));
        if (q.gone) o += 'opacity:0;' + a('fadeOut', 0.25, S[2] + S[1] - 0.25);
        if (q.come) o += a('fade', 0.25, S[2]);
        if (q.wr) o += q.wr;
      }
      if (ph === 'out') {
        end = bz + S[0];
        mid = q.mid && bz + q.mid;
        an = a(q.kf || (mid ? 'turn' : 't3'), S[1], S[2], q.e || (mid ? 'lin' : 'go'));
        o += 'opacity:0;' + (q.wr || a('fadeOut', S[1] * 0.4, S[2] + S[1] * 0.6));
      }
      return {
        o,
        r:
          `transform-style:preserve-3d;left:${p.x}cqw;bottom:${p.b}cqw;width:${p.w}cqw;height:${p.h}cqw;transform-origin:${q.org || p.org || '50% 50%'};${vars(from, mid, end)}` +
          an,
        faces: p.faces,
        fit: p.fit,
      };
    };
    const flat = (c) => ({
      front: c,
      top: mixc(c, W, 0.25),
      right: mixc(c, K, 0.25),
      left: mixc(c, W, 0.1),
      bottom: mixc(c, K, 0.4),
    });
    const metal = {
      front: P.GGm,
      top: mixc(P.M, W, 0.5),
      right: mixc(P.M, K, 0.15),
      left: P.ML,
      bottom: mixc(P.M, K, 0.35),
    };
    const edge = { ...P.plate, bottom: P.M };
    const range = (n) => [...Array(n).keys()];
    // plain div, drawing, and a hinged or moving part inside a holder (b = where it sits, r = its resting pose)
    const dv = (l, t, w, h, x, html = '') => `<div style="${abs(l, t, w, h)}${x}">${html}</div>`;
    const sv = (w, h, body) =>
      `<svg viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">${body}</svg>`;
    const nd = (l, t, w, h, m, html) => {
      const bz = m.b ? m.b + ' ' : '',
        rest = m.r || TP0,
        S = { in: m.i, next: m.n, out: m.o }[ph],
        q = (S && S[3]) || {};
      let from = rest,
        mid = q.mid,
        end = rest,
        an = '';
      if (S && ph === 'in') {
        from = S[0];
        an = a(q.kf || (mid ? 't3o' : 't3'), S[1], S[2], q.e);
      }
      if (S && ph !== 'in') {
        end = S[0];
        an = a(
          q.kf || (mid ? 'turn' : 't3'),
          S[1],
          S[2],
          q.e || (mid ? 'lin' : ph === 'out' ? 'go' : 'soft'),
        );
      }
      return `<div style="${abs(l, t, w, h)}transform-style:preserve-3d;transform-origin:${m.org || '50% 50%'};${vars(bz + from, mid && bz + mid, bz + end)}${an}">${html}</div>`;
    };
    const solid = (w, h, d, c, html, fx = '') =>
      [
        ['bottom', w, d, 0, (h - d) / 2, `rotateX(-90deg) translateZ(${h / 2}cqw)`],
        ['left', d, h, (w - d) / 2, 0, `rotateY(-90deg) translateZ(${w / 2}cqw)`],
        ['right', d, h, (w - d) / 2, 0, `rotateY(90deg) translateZ(${w / 2}cqw)`],
        ['top', w, d, 0, (h - d) / 2, `rotateX(90deg) translateZ(${h / 2}cqw)`],
        ['front', w, h, 0, 0, `translateZ(${d / 2}cqw)`],
      ]
        .map(([k, fw, fh, l, t, tf]) =>
          dv(
            l,
            t,
            fw,
            fh,
            `overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:${c[k]};transform:${tf};${k === 'front' ? fx : ''}`,
            k === 'front' ? html : '',
          ),
        )
        .join('');
    // the same drawing stacked in depth (ext3), or stacked round so it reads as turned on a wheel (lathe)
    const ext3 = (m, gap, l, t, w, h, draw) =>
      range(m)
        .map((j) =>
          dv(l, t, w, h, `transform:translateZ(${((j - m + 1) * gap).toFixed(2)}cqw);`, draw(j === m - 1, j)),
        )
        .join('');
    const lathe = (m, R, l, t, w, h, draw) =>
      range(2 * m + 1)
        .map((j) => {
          const q = (j - m) / m;
          return dv(
            l,
            t,
            w,
            h,
            `transform:translateZ(${(R * Math.sin(q * 1.3)).toFixed(2)}cqw) scaleX(${Math.cos(q * 1.3).toFixed(3)});`,
            draw(q),
          );
        })
        .join('');
    const clk = 0,
      loop = (k, d, e) =>
        on ? `animation:${k} ${d.toFixed(2)}s ${E[e || 'lin']} ${(-(clk % d)).toFixed(3)}s infinite;` : '';
    const disc3 = (cx, cb, D, z, o) => {
      const face = (who, tf) =>
        F(
          abs(0, 0, D, D) +
            `border-radius:50%;background:${P.acc.front};box-shadow:inset 0 0 0 .5cqw ${P.M},inset 0 0 0 .7cqw ${P.ML};transform:${tf};`,
          one(who.i, D * 0.3, P.accC),
        );
      return pc({
        x: cx - D / 2,
        b: cb - D / 2,
        w: D,
        h: D,
        z,
        faces: [
          ...range(7).map((k) =>
            F(
              abs(0, 0, D, D) +
                `border-radius:50%;background:${k % 2 ? P.M : mixc(P.M, K, 0.25)};backface-visibility:visible;transform:translateZ(${((k - 3) * 0.2).toFixed(2)}cqw);`,
            ),
          ),
          face(cur, 'translateZ(.65cqw)'),
          face(nxt, 'rotateY(180deg) translateZ(.65cqw)'),
        ],
        ...o,
      });
    };
    // panels hinged one to the next
    const chain = (n, pw, h, shut, front, backC, anim) => {
      let inner = '';
      for (let k = n - 1; k >= 0; k--) {
        const c = k ? `rotateY(${shut(k)}deg)` : 'rotateY(0deg)',
          z = 'rotateY(0deg)',
          m = anim(k);
        const pose =
          ph === 'in'
            ? vars(c, null, z) + m
            : ph === 'next'
              ? vars(z, c, z) + m
              : ph === 'out'
                ? vars(z, null, c) + m
                : vars(z, null, z);
        inner = `<div style="${abs(k ? pw : 0, 0, pw, h)}transform-style:preserve-3d;transform-origin:0 50%;${pose}"><div style="${fill}overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;${front(k)}</div><div style="${fill}transform:rotateY(180deg);backface-visibility:hidden;-webkit-backface-visibility:hidden;background:${backC};"></div>${inner}</div>`;
      }
      return inner;
    };
    return spec.f({
      a,
      F,
      ph,
      cur,
      nxt,
      P,
      ink,
      abs,
      fill,
      hair,
      wd,
      one,
      left,
      lay,
      sw,
      half,
      gone,
      cut,
      box,
      hold,
      vars,
      pc,
      flat,
      metal,
      edge,
      range,
      chain,
      n: ph === 'next',
      dv,
      sv,
      nd,
      solid,
      ext3,
      lathe,
      loop,
      disc3,
    });
  };

  const NEW3 = [
    [
      'NW-01',
      'Rolling bar',
      'A long bar rolls in from far away and stops on the name. Next name: it rolls a quarter turn to its next side.',
      {
        pal: { plate: '#12204a', acc: '#2350d8', met: '#bfc3c8', strip: '#ffffff' },
        nd: 1000,
        f: (g) => {
          const { P, box, wd, cur, nxt, pc, hair, metal, flat, gone } = g,
            p = P.plate.front;
          return [
            pc({
              x: 5,
              b: 5.2,
              w: 38,
              h: 0.9,
              faces: box(38, 0.9, 3, metal),
              org: '50% 50%',
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.6, 0.75, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0],
            }),
            pc({
              x: 5,
              b: 6.4,
              w: 38,
              h: 6.8,
              bz: -2.6,
              faces: box(
                38,
                6.8,
                6.8,
                P.plate,
                {
                  all: 1,
                  front: gone(wd(cur), 0.35, 0.3),
                  bottom: wd(nxt),
                  top: ' ',
                  back: ' ',
                  bg: { top: p, bottom: p, right: flat(P.A).front, left: flat(P.A).front },
                },
                hair(),
              ),
              i: [tp(0, 0, -70, 630), 1.1, 0],
              n: [tp(0, 0, 0, 90), 0.75, 0.05, { mid: tp(0, 0, -5, 45) }],
              o: [tp(0, 0, -70, -450), 0.7, 0.15],
            }),
          ];
        },
      },
    ],
    [
      'NW-02',
      'Row of cubes',
      'Five cubes drop in one after the other and make the name. Next name: each cube turns to its next side in a wave.',
      {
        pal: { plate: '#a63c08', acc: '#e46a12', met: '#d4af37', strip: '#141414' },
        nd: 1300,
        f: (g) => {
          const { P, box, wd, cur, nxt, pc, cut, range, ph } = g,
            W5 = grownWidth('NW-02', 36, 88),
            w = W5 / 5,
            // a wider cube is a deeper one, or its next side would not fill its place; its front stays where it is
            back = (7.2 - w) / 2;
          return range(5).map((k) =>
            pc({
              x: 5 + k * w,
              b: 6.4,
              w,
              h: 7.6,
              fit: { key: 'NW-02', width: W5, max: 88 },
              bz: -2.8,
              // the cube nearer the middle is in front, so no side stands over a letter
              z: 5 + (k + 0.5) * w < 50 ? k : 9 - k,
              ...(back && { org: `50% 50% ${back}cqw` }),
              faces: box(
                w,
                7.6,
                w,
                { ...P.plate, top: mixc(P.P, W, 0.22) },
                {
                  // the side that turns into the front brings its gold lines
                  all: ph === 'next',
                  front: cut(wd(cur), k * w, 0, W5, 7.6),
                  right: ph === 'rest' ? '' : cut(wd(nxt), k * w, 0, W5, 7.6),
                  bg: { right: P.plate.front, left: P.plate.front },
                },
                `box-shadow:inset 0 .16cqw 0 ${P.M},inset 0 -.16cqw 0 ${P.M};`,
              )
                .filter(
                  (_, face) =>
                    ph !== 'rest' ||
                    (face !== 1 && face !== 2) ||
                    (face === 1 && k === 0) ||
                    (face === 2 && k === 4),
                )
                .map((side) =>
                  back
                    ? { ...side, f: side.f.replace('transform:', `transform:translateZ(${back}cqw) `) }
                    : side,
                ),
              i: [tp(0, -34, 0, -90, 0, 0), 0.6, k * 0.1, { mid: tp(0, 0.7, 0, 0) }],
              n: [tp(0, 0, 0, 0, -90), 0.65, k * 0.1, { mid: tp(0, -1.4, -3, 0, -45) }],
              o: [tp(0, 14, 0, 60), 0.4, (4 - k) * 0.06],
            }),
          );
        },
      },
    ],
    [
      'NW-03',
      'Airport board',
      'Letters flap over like a departures board until the name is spelled. Next name: every letter flaps again.',
      {
        pal: { plate: '#161616', acc: '#d7192a', met: '#d4af37', strip: '#f6f1e7' },
        nd: 1550,
        f: (g) => {
          const { P, box, cur, nxt, pc, range, sw, left, ink, ph } = g,
            n = Math.max(s.nameSlots ?? 0, ...NM.map((x) => textUnits30(x.n).length)),
            w = Math.min(2.95, 88 / Math.max(1, n)),
            widths = Array.from({ length: n }, (_, k) => s.tileWidths?.[k] ?? w),
            total = widths.reduce((sum, width) => sum + width, 0),
            seam = `box-shadow:inset 0 0 0 .07cqw ${P.M};`;
          const ch = (who, k) => {
            const glyph = textUnits30(who.n)[k] || '';
            return (
              `<div data-lt-fit-viewport="" data-lt-fit-group="NW-03-glyphs" data-lt-fit-tile="${k}" style="position:absolute;inset:0;z-index:1;display:flex;align-items:center;justify-content:center;padding:0 .04cqw;"><div style="${T(3.3, ink, 800)}">${glyph === ' ' ? '' : glyph}</div></div>` +
              `<div style="position:absolute;left:0;right:0;top:50%;z-index:0;height:.12cqw;background:rgba(0,0,0,.55)"></div>`
            );
          };
          return [
            pc({
              x: 5,
              b: 4.6,
              w: total,
              h: 3,
              faces: box(total, 3, 1, P.strip, {
                front: sw((x) => left(x.r, 1.25, P.stripC, 1.2, 1), 'wUp', 0.5),
              }),
              org: '50% 0%',
              i: [tp(0, 0, 0, 95), 0.45, 0.95],
              o: [tp(0, 0, 0, 95), 0.3, 0],
            }),
            ...range(n).map((k) => {
              const x = 5 + widths.slice(0, k).reduce((sum, width) => sum + width, 0);
              return pc({
                x,
                // while they turn, the one nearer the middle is in front: no letter hides behind its neighbour's side
                ...(ph !== 'rest' && { z: x + widths[k] / 2 < 50 ? k : n - k }),
                b: 8,
                w: widths[k] - 0.06,
                h: 5.4,
                faces: box(
                  widths[k] - 0.06,
                  5.4,
                  0.7,
                  { ...P.plate, bottom: P.plate.top },
                  { by: 'x', front: ch(cur, k), back: ph === 'rest' ? '' : ch(nxt, k) },
                  seam,
                ).filter(
                  (_, face) =>
                    ph !== 'rest' ||
                    (face !== 1 && face !== 2) ||
                    (face === 1 && k === 0) ||
                    (face === 2 && k === n - 1),
                ),
                i: [tp(0, 0, 0, -540), 0.75, k * step30(0.05, n, 0.65)],
                n: [tp(0, 0, 0, 540), 0.85, k * step30(0.05, n, 0.55)],
                o: [tp(0, 5, 0, -100), 0.35, k * step30(0.03, n, 0.33)],
              });
            }),
          ];
        },
      },
    ],
    [
      'NW-04',
      'Spinning drums',
      'Two six-sided drums spin like a slot machine, one for the name and one for the role, and stop together.',
      {
        pal: { plate: '#3a0d18', acc: '#8a1530', met: '#d9c08c', strip: '#f6f1e7' },
        nd: 1600,
        f: (g) => {
          const { P, F, abs, wd, left, cur, nxt, pc, range, gone } = g;
          const drum = (w, h, bg, rim, c0, c1) => {
            const r = +(h * 0.866).toFixed(3);
            return {
              r,
              faces: [
                F(
                  abs(w - h, -h / 2, 2 * h, 2 * h) +
                    `background:${P.A};clip-path:polygon(25% 6.7%,75% 6.7%,100% 50%,75% 93.3%,25% 93.3%,0 50%);transform:translateZ(${-r}cqw) rotateY(90deg) translateZ(0cqw);`,
                ),
                ...range(6).map((k) =>
                  F(
                    abs(0, 0, w, h) +
                      `overflow:hidden;background:${bg};box-shadow:inset 0 0 0 .12cqw ${rim};transform:translateZ(${-r}cqw) rotateX(${-60 * k}deg) translateZ(${r}cqw);`,
                    k === 0 ? c0 : k === 1 ? c1 : '',
                  ),
                ),
              ],
            };
          };
          const nameWidth = grownWidth('NW-04-name', 37, 90),
            roleWidth = grownWidth('NW-04-role', 30, 90);
          const A = drum(
              nameWidth,
              5.6,
              P.plate.front,
              P.M,
              gone(wd(cur, { one: 1, n: 3.5 }), 0.4),
              wd(nxt, { one: 1, n: 3.5 }),
            ),
            B = drum(
              roleWidth,
              2.5,
              P.strip.front,
              P.M,
              gone(left(cur.r, 1.25, P.stripC, 2.4, 1), 0.4),
              left(nxt.r, 1.25, P.stripC, 2.4, 1),
            );
          return [
            pc({
              x: 5,
              b: 10.4,
              fit: { key: 'NW-04-name', width: nameWidth, max: 90 },
              w: nameWidth,
              h: 5.6,
              org: `50% 50% ${-A.r}cqw`,
              faces: A.faces,
              i: [tp(0, 0, -20, -900), 1.2, 0],
              n: [tp(0, 0, 0, 780), 1.35, 0],
              o: [tp(0, 0, -40, 400), 0.55, 0.1],
            }),
            pc({
              x: 5,
              b: 4.2,
              fit: { key: 'NW-04-role', width: roleWidth, max: 90 },
              w: roleWidth,
              h: 2.5,
              org: `50% 50% ${-B.r}cqw`,
              faces: B.faces,
              i: [tp(0, 0, -20, 900), 1.2, 0.2],
              n: [tp(0, 0, 0, 1140), 1.35, 0.15],
              o: [tp(0, 0, -40, -400), 0.55, 0],
            }),
          ];
        },
      },
    ],
    [
      'NW-05',
      'Vertical blinds',
      'Nine slats swing open to show the name, like window blinds. Next name: they turn over from the middle outwards.',
      {
        pal: { plate: '#f6f1e7', acc: '#1c2f6b', met: '#d4af37', strip: '#1c2f6b' },
        nd: 1250,
        f: (g) => {
          const { P, box, wd, cur, nxt, pc, cut, range, metal, ph } = g,
            w = 4.1,
            WW = w * 9,
            rail = (b, t) =>
              pc({
                x: 4.5,
                b,
                w: WW + 1,
                h: 0.7,
                z: 12,
                faces: box(WW + 1, 0.7, 2.2, metal),
                org: '0% 50%',
                i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.5, t, { e: 'wipe' }],
                o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0.35],
              });
          return [
            ...range(9).map((k) =>
              pc({
                x: 5 + k * w,
                b: 6.7,
                w,
                h: 8.2,
                z: k,
                faces: box(
                  w + 0.02,
                  8.2,
                  0.12,
                  { ...P.plate, right: P.plate.front, left: P.plate.front },
                  {
                    front: cut(wd(cur, { x: 'padding-top:.6cqw;padding-bottom:.9cqw;' }), k * w, 0, WW, 8.2),
                    back:
                      ph === 'rest'
                        ? ''
                        : cut(wd(nxt, { x: 'padding-top:.6cqw;padding-bottom:.9cqw;' }), k * w, 0, WW, 8.2),
                  },
                ),
                i: [tp(0, 0, 0, 0, -100), 0.55, 0.3 + k * 0.06],
                n: [tp(0, 0, 0, 0, 180), 0.6, Math.abs(k - 4) * 0.11],
                o: [tp(0, 0, 0, 0, 95), 0.35, k * 0.04],
              }),
            ),
            rail(14.9, 0),
            rail(6, 0.08),
          ];
        },
      },
    ],
    [
      'NW-06',
      'Mosaic',
      'Twelve tiles fly in from all over the stage and lock together. Next name: they turn over in a diagonal wave.',
      {
        pal: { plate: '#1d0f33', acc: '#5e2b97', met: '#d4af37', strip: '#ffffff' },
        nd: 1350,
        f: (g) => {
          const { P, box, wd, cur, nxt, pc, cut, range } = g,
            w = 6.2,
            h = 4.2,
            WW = w * 6,
            go = (k) =>
              tp(
                [-18, 30, -8, 44, 16, 60][k % 6],
                [-26, -14, -34, -8, -22, -30][(k * 5 + 1) % 6],
                -30 + (k % 4) * 8,
                200 + k * 20,
                k % 2 ? 160 : -160,
              );
          return range(12).map((k) => {
            const c = k % 6,
              r = Math.floor(k / 6);
            return pc({
              x: 5 + c * w,
              b: 6.4 + (1 - r) * h,
              w,
              h,
              z: 12 - r * 6 + c,
              faces: box(
                w,
                h,
                0.9,
                r
                  ? { ...P.plate, top: P.plate.right, bottom: P.plate.right }
                  : { ...P.plate, bottom: P.plate.top },
                {
                  by: 'x',
                  front: cut(wd(cur), c * w, r * h, WW, h * 2),
                  back: cut(wd(nxt), c * w, r * h, WW, h * 2),
                },
                `background-size:100% 200%;background-position:0 ${r * 100}%;box-shadow:inset 0 0 0 .04cqw ${P.M};`,
              ),
              i: [go(k), 0.85, k * 0.04],
              n: [tp(0, 0, 0, 180), 0.55, (c + r) * 0.09, { mid: tp(0, 0, 4, 90) }],
              o: [go((k + 5) % 12), 0.55, k * 0.02],
            });
          });
        },
      },
    ],
    [
      'NW-07',
      'Folding screen',
      'Three panels unfold from the left like a folding screen. Next name: it folds shut and opens again on the new name.',
      {
        pal: { plate: '#06291c', acc: '#0b7a4b', met: '#d9c08c', strip: '#f6f1e7' },
        nd: 1500,
        f: (g) => {
          const { P, a, wd, half, pc, cut, hold, chain, ph } = g,
            w = 12.6,
            h = 8.8;
          return [
            pc({
              x: 5,
              b: 6.2,
              w: w * 3,
              h,
              i: [tp(0, 0, 0, 0, -95), 0.45, 0, { org: '0% 50%' }],
              n: null,
              o: [tp(0, 0, 0, 0, -95), 0.35, 0.4, { org: '0% 50%' }],
              faces: [
                hold(
                  chain(
                    3,
                    w,
                    h,
                    (k) => (k % 2 ? 172 : -172),
                    (k) =>
                      `background:${P.plate.front};box-shadow:inset 0 .2cqw 0 ${P.M},inset 0 -.2cqw 0 ${P.M}${k ? `,inset .1cqw 0 0 ${P.M}` : `,inset .9cqw 0 0 ${P.A}`};">${cut(
                        half((x) => wd(x, { p: 2.9 }), 1.3),
                        k * w,
                        0,
                        w * 3,
                        h,
                      )}`,
                    P.GGm,
                    (k) =>
                      ph === 'in'
                        ? a('t3', 0.6, 0.25 + k * 0.22)
                        : ph === 'next'
                          ? a('fold', 1.3, 0, 'lin')
                          : a('t3', 0.35, (2 - k) * 0.15, 'soft'),
                  ),
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'NW-08',
      'Opening line',
      'A thin bright line draws itself, then the name opens upwards from it and the role opens downwards.',
      {
        pal: { plate: '#141414', acc: '#d7192a', met: '#c9897a', strip: '#f3e1dc' },
        nd: 1400,
        f: (g) => {
          const { P, box, wd, half, left, pc, metal } = g,
            f = (x, t) => [TP0, 1.2, t, { kf: 'fold', e: 'lin', mid: tp(0, 0, 0, x) }];
          return [
            pc({
              x: 5,
              b: 5,
              w: 38,
              h: 3.5,
              org: '50% 0%',
              faces: box(38, 3.5, 1, P.strip, {
                front: half((x) => left(x.r, 1.6, P.stripC, 2.4), 1.2, 0.1),
              }),
              i: [tp(0, 0, 0, 95), 0.5, 0.65],
              n: f(95, 0.1),
              o: [tp(0, 0, 0, 95), 0.3, 0.05],
            }),
            pc({
              x: 5,
              b: 8.5,
              w: 38,
              h: 0.55,
              faces: box(38, 0.55, 1.2, metal),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.5, 0, { e: 'wipe', solid: 1 }],
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0.3],
            }),
            pc({
              x: 5,
              b: 9,
              w: 38,
              h: 5.8,
              org: '50% 100%',
              faces: box(38, 5.8, 1, P.plate, { front: half((x) => wd(x, { one: 1, n: 3.6 }), 1.2) }),
              i: [tp(0, 0, 0, -95), 0.55, 0.45],
              n: f(-95, 0),
              o: [tp(0, 0, 0, -95), 0.3, 0],
            }),
          ];
        },
      },
    ],
    [
      'NW-09',
      'Desk calendar',
      'Pages drop down one after another on gold rings. Next name: the top page flips up and over.',
      {
        pal: { plate: '#ffffff', acc: '#8a1530', met: '#d4af37', strip: '#8a1530' },
        nd: 1050,
        f: (g) => {
          const { P, box, wd, cur, nxt, pc, metal, flat, n, range, hair } = g,
            pg = (who, z, o) =>
              pc({
                x: 5,
                b: 5.6,
                w: 35,
                h: 8.8,
                z,
                org: '50% 0%',
                faces: box(
                  35,
                  8.8,
                  0.5,
                  P.plate,
                  { front: who ? wd(who) : '', bg: { back: P.S } },
                  hair(0.12),
                ),
                ...o,
              }),
            off = [tp(0, 0, 0, 175), 0.5, 0];
          return [
            pc({
              x: 5.8,
              b: 4.9,
              w: 35,
              h: 8.8,
              z: 0,
              org: '50% 0%',
              faces: box(35, 8.8, 1.2, flat(P.S)),
              i: [tp(0, 0, 0, -95), 0.4, 0],
              o: [tp(0, 0, 0, -95), 0.35, 0.3],
            }),
            ...(g.ph === 'in'
              ? [0, 1].map((k) => pg(null, 1 + k, { i: [tp(0, 0, 0, 176), 0.5, 0.2 + k * 0.16] }))
              : []),
            ...(n
              ? [pg(nxt, 3, { n: null }), pg(cur, 4, { n: [tp(0, 0, 0, 178), 0.8, 0.05, { gone: 1 }] })]
              : [pg(cur, 4, { i: [tp(0, 0, 0, 176), 0.6, 0.55], o: off })]),
            ...range(6).map((k) =>
              pc({
                x: 8 + k * 5.6,
                b: 13.5,
                w: 0.7,
                h: 2,
                z: 6,
                faces: box(0.7, 2, 0.7, metal),
                i: [tp(0, -8), 0.35, 0.1 + k * 0.05],
                o: [tp(0, -6), 0.25, 0.35],
              }),
            ),
          ];
        },
      },
    ],
    [
      'NW-10',
      'Telescope',
      'A block lands, then the name slides out of it in three stages like a telescope. Next name: it slides in and out again.',
      {
        pal: { plate: '#062a2e', acc: '#c27a46', met: '#c27a46', strip: '#f6f1e7' },
        nd: 1500,
        f: (g) => {
          const { P, box, wd, half, pc, cut, one, cur, nxt } = g,
            w = 10.6,
            mk = (x) => wd(x, { p: 2.6 });
          return [
            ...[2, 1, 0].map((k) => {
              const h = 7.6,
                s = tp(-(k + 1) * w + 0.6, 0, 0);
              return pc({
                x: 13.6 + k * w,
                b: 10.2 - h / 2,
                w,
                h,
                z: 3 - k,
                faces: box(
                  w,
                  h,
                  0.12,
                  k === 2 ? P.plate : { ...P.plate, right: P.plate.front },
                  { front: cut(half(mk, 1.3), k * w, 0, w * 3, h) },
                  `box-shadow:inset 0 .13cqw 0 ${P.M},inset 0 -.13cqw 0 ${P.M};`,
                ),
                i: [s, 0.75, 0.5, { e: 'wipe' }],
                n: [TP0, 1.3, 0, { kf: 'fold', e: 'lin', mid: s }],
                o: [s, 0.45, 0],
              });
            }),
            pc({
              x: 5,
              b: 5.8,
              w: 8.8,
              h: 8.8,
              z: 5,
              faces: box(8.8, 8.8, 2.6, P.acc, {
                front: one(cur.i, 3.4, P.accC),
                back: one(nxt.i, 3.4, P.accC),
              }),
              i: [tp(0, -30, 0, -180), 0.65, 0, { mid: tp(0, 0.7) }],
              n: [tp(0, 0, 0, 0, 180), 0.7, 0.3],
              o: [tp(0, 0, 0, 0, 90, 0, 0), 0.4, 0.4],
            }),
          ];
        },
      },
    ],
    [
      'NW-11',
      'Sheets of glass',
      'Three sheets of coloured glass slide in from different sides at different depths. Next name: the front sheet flies past you and the next one steps forward.',
      {
        pal: { plate: '#0d1b3f', acc: '#0f52ba', met: '#bfc3c8', strip: '#ffffff' },
        nd: 1150,
        f: (g) => {
          const { P, F, abs, wd, cur, nxt, pc, n } = g,
            gl = (c, al, who, h = 8.8, w = 35) => [
              F(
                abs(0, 0, w, h) +
                  `border-radius:.7cqw;background:linear-gradient(180deg,${c}${al},${mixc(c, K, 0.25)}${al});box-shadow:inset 0 0 0 .12cqw rgba(255,255,255,.7),inset 0 1.6cqw 2cqw rgba(255,255,255,.12),.63cqw 1.4cqw 3cqw rgba(0,0,0,.4);`,
                who ? wd(who) : '',
              ),
            ];
          const front = (who, o) => pc({ x: 5, b: 6, w: 35, h: 8.8, z: 5, faces: gl(P.P, 'f2', who), ...o }),
            off = [tp(-50, 0, 6), 0.5, 0];
          return [
            pc({
              x: 10,
              b: 9.6,
              w: 35,
              h: 8.8,
              z: 1,
              faces: gl(P.M, '66'),
              i: [tp(0, -30, -20), 0.8, 0],
              n: [TP0, 1, 0.05, { mid: tp(5, -3, -8) }],
              o: [tp(0, -30, -10), 0.5, 0.15],
            }),
            pc({
              x: 7.5,
              b: 7.8,
              w: 35,
              h: 8.8,
              z: 2,
              faces: gl(P.A, 'b0'),
              i: [tp(60, 0, -8), 0.8, 0.12],
              n: [TP0, 1, 0, { mid: tp(8, 0, -4) }],
              o: [tp(60, 0, 0), 0.5, 0.08],
            }),
            ...(n
              ? [
                  front(nxt, { z: 4, n: [TP0, 0.7, 0.3, { from: tp(5, -3.6, -14), come: 1, e: 'out' }] }),
                  front(cur, { z: 6, n: [tp(-14, 3, 30, 0, -18), 0.6, 0, { gone: 1, e: 'go' }] }),
                ]
              : [front(cur, { i: [tp(-50, 0, 8), 0.8, 0.24], o: off })]),
          ];
        },
      },
    ],
    [
      'NW-12',
      'Gold frame',
      'A see-through gold box frame spins around the name and comes to rest. Next name: the frame turns over and the words wipe across.',
      {
        lead: 0.7,
        pal: { plate: '#121212', acc: '#d4af37', met: '#d4af37', strip: '#ffffff' },
        nd: 1250,
        f: (g) => {
          const { P, a, box, pc, sw, wd, hold, abs, vars, ph, edge } = g,
            w = 40,
            h = 10.6,
            d = 4.4,
            side = (fw, fh, l, t, tf) =>
              `<div style="${abs(l, t, fw, fh)}box-shadow:inset 0 0 0 .24cqw ${P.M};transform:${tf};"></div>`;
          const cage =
            side(w, d, 0, (h - d) / 2, `rotateX(90deg) translateZ(${h / 2}cqw)`) +
            side(w, d, 0, (h - d) / 2, `rotateX(-90deg) translateZ(${h / 2}cqw)`) +
            side(w, h, 0, 0, `translateZ(${d / 2}cqw)`) +
            side(w, h, 0, 0, `translateZ(${-d / 2}cqw)`);
          const m =
            ph === 'in'
              ? vars('rotateX(-360deg) scale(.1)', null, 'rotateX(0deg) scale(1)') + a('t3', 1.1, 0)
              : ph === 'next'
                ? vars('rotateX(0deg)', 'rotateX(180deg) scale(1.06)', 'rotateX(360deg)') +
                  a('turn', 1.15, 0, 'lin')
                : ph === 'out'
                  ? vars('rotateX(0deg) scale(1)', null, 'rotateX(200deg) scale(0)') + a('t3', 0.5, 0.1, 'go')
                  : '';
          return [
            pc({
              x: 4.6,
              b: 5.4,
              w,
              h,
              bz: -1,
              faces: [hold(`<div style="${abs(0, 0, w, h)}transform-style:preserve-3d;${m}">${cage}</div>`)],
              i: [TP0, 0.01, 0],
              o: [TP0, 0.6, 0],
            }),
            pc({
              x: 6.4,
              b: 6.6,
              w: 36.4,
              h: 8.2,
              z: 2,
              faces: box(36.4, 8.2, 2.4, edge, { front: sw((x) => wd(x), 'wCl', 0.25) }),
              i: [tp(0, 0, 0, 0, 0, 0, 1, 0), 0.4, 0.45],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 1, 0), 0.3, 0],
            }),
          ];
        },
      },
    ],
    [
      'NW-13',
      'Landing ring',
      'A wide gold ring spins down out of the air, shrinks and lands as a medallion; the name slides out of it.',
      {
        lead: 0.95,
        pal: { plate: '#3a1206', acc: '#b04a28', met: '#d4af37', strip: '#f6f1e7' },
        nd: 1250,
        f: (g) => {
          const { P, F, abs, box, pc, sw, wd, one, cur, nxt, range } = g,
            width = grownWidth('NW-13', 33, 82),
            D = 11.4,
            disc = (who, tf) =>
              F(
                abs(1, 1, D - 2, D - 2) + `border-radius:50%;background:${P.acc.front};transform:${tf};`,
                one(who.i, 3.5, P.accC),
              );
          return [
            pc({
              x: 13,
              b: 6.6,
              w: width,
              fit: { key: 'NW-13', width, max: 82 },
              h: 8,
              org: '0% 50%',
              z: 1,
              faces: box(width, 8, 2, P.plate, { front: sw((x) => wd(x, { p: 5 }), 'wCl', 0.2) }),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.5, 0.7, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0],
            }),
            pc({
              x: 5,
              b: 4.9,
              w: D,
              h: D,
              z: 3,
              faces: [
                ...range(8).map((k) =>
                  F(
                    abs(0, 0, D, D) +
                      `border-radius:50%;border:1.15cqw solid ${k % 2 ? P.M : mixc(P.M, W, 0.25)};backface-visibility:visible;transform:translateZ(${(k * 0.2 - 0.7).toFixed(2)}cqw);`,
                  ),
                ),
                disc(cur, 'translateZ(.5cqw)'),
                disc(nxt, 'rotateY(180deg) translateZ(.5cqw)'),
              ],
              i: [tp(22, -20, 4, 78, 0, -400, 3), 1.05, 0],
              n: [tp(0, 0, 0, 0, 540), 1.1, 0],
              o: [tp(16, -16, 14, 75, 0, 300, 2.4), 0.6, 0.25],
            }),
          ];
        },
      },
    ],
    [
      'NW-14',
      'Orbiting cube',
      'A small cube circles the name in 3D, passing in front and behind, then parks at the end. Next name: it goes round once and wipes the new name in.',
      {
        lead: 0.8,
        pal: { plate: '#ffffff', acc: '#d7192a', met: '#1c2f6b', strip: '#1c2f6b' },
        nd: 1500,
        f: (g) => {
          const { P, a, box, pc, sw, wd, hold, ph, abs } = g,
            width = grownWidth('NW-14', 33, 84.9),
            s = 4.4,
            R = width / 2 + 2.9,
            c = P.acc;
          const spin = (nm, v0) =>
            ph === 'in'
              ? `--a:${v0}deg;--b:0deg;` + a(nm, 1.5, 0, 'out')
              : ph === 'next'
                ? `--a:360deg;--b:0deg;` + a(nm, 1.4, 0, 'soft')
                : ph === 'out'
                  ? `--a:0deg;--b:170deg;` + a(nm, 0.6, 0.05, 'go')
                  : '--b:0deg;transform:none;';
          const sides = [
            ['front', `translateZ(${s / 2}cqw)`],
            ['back', `rotateY(180deg) translateZ(${s / 2}cqw)`],
            ['top', `rotateX(90deg) translateZ(${s / 2}cqw)`],
            ['left', `rotateY(-90deg) translateZ(${s / 2}cqw)`],
            ['right', `rotateY(90deg) translateZ(${s / 2}cqw)`],
          ]
            .map(([k, tf]) => `<div style="${abs(0, 0, s, s)}background:${c[k]};transform:${tf};"></div>`)
            .join('');
          const orbit = `<div style="position:absolute;left:${width / 2}cqw;top:3.8cqw;width:0;height:0;transform-style:preserve-3d;transform:scale3d(1,1,.55);"><div style="transform-style:preserve-3d;${spin('orb', 640)}"><div style="position:absolute;left:${R - s / 2}cqw;top:${-s / 2}cqw;width:${s}cqw;height:${s}cqw;transform-style:preserve-3d;${spin('orbB', 640)}">${sides}</div></div></div>`;
          return [
            pc({
              x: 5,
              b: 6.4,
              w: width,
              fit: { key: 'NW-14', width, max: 84.9 },
              h: 7.6,
              i: [tp(0, 0, -30), 0.7, 0.1],
              n: null,
              o: [tp(0, 0, -40), 0.55, 0.15],
              faces: [
                ...box(width, 7.6, 1.6, P.plate, { front: sw((x) => wd(x), 'wCr', 0.3, 0.5) }),
                hold(orbit),
              ],
            }),
          ];
        },
      },
    ],
    [
      'NW-15',
      'Music bars',
      'For kirtan: solid bars rise from the floor and keep dancing beside the name. Next name: the words roll up like a scoreboard.',
      {
        lead: 0.6,
        pal: { plate: '#1a1030', acc: '#e46a12', met: '#d4af37', strip: '#ffffff' },
        nd: 1000,
        f: (g) => {
          const { P, box, pc, sw, wd, hold, abs, flat } = g,
            hs = [5, 9, 7, 11.5, 8, 10, 6],
            bar = (h, c, k) =>
              `<div style="${abs(0, 0, 1.3, h)}transform-style:preserve-3d;transform-origin:50% 100%;transform:scaleY(.8);${g.loop('eq', 0.9 + (k % 3) * 0.22 + k * 0.05, 'soft')}"><div style="${fill3}background:${c.front};transform:translateZ(.65cqw);"></div><div style="${abs(0, 0, 1.3, h)}background:${c.right};transform:rotateY(90deg) translateZ(.65cqw);"></div><div style="${abs(0, (h - 1.3) / 2, 1.3, 1.3)}background:${c.top};transform:rotateX(90deg) translateZ(${h / 2}cqw);"></div></div>`,
            fill3 = 'position:absolute;inset:0;';
          return [
            pc({
              x: 5,
              b: 6,
              w: 33,
              h: 8.6,
              org: '100% 50%',
              faces: box(33, 8.6, 2, P.plate, { front: sw((x) => wd(x), 'wUp', 0.1) }),
              i: [tp(0, 0, 0, 0, 95), 0.55, 0.4],
              n: [TP0, 0.6, 0, { mid: tp(0, -1.3, 3) }],
              o: [tp(0, 0, 0, 0, 95), 0.35, 0],
            }),
            ...hs.map((h, k) =>
              pc({
                x: 39 + k * 1.9,
                b: 6,
                w: 1.3,
                h,
                z: k + 1,
                org: '50% 100%',
                faces: [hold(bar(h, k % 2 ? flat(P.M) : flat(P.A), k))],
                i: [tp(0, 0, 0, 0, 0, 0, 1, 0), 0.5, k * 0.07, { e: 'pop' }],
                o: [tp(0, 0, 0, 0, 0, 0, 1, 0), 0.3, 0.2 + k * 0.04],
              }),
            ),
          ];
        },
      },
    ],
    [
      'NW-16',
      'Twister',
      'Five bars spin around their middle one after the other, like a twisting tower, and line up as the name.',
      {
        pal: { plate: '#8a1530', acc: '#d9c08c', met: '#f0dfb4', strip: '#f6f1e7' },
        nd: 1400,
        f: (g) => {
          const { P, box, wd, cur, nxt, n, pc, cut } = g,
            h = 1.76,
            WW = 35;
          return [4, 3, 2, 1, 0].map((k) =>
            pc({
              x: 5,
              b: 6 + (4 - k) * h,
              w: WW,
              h,
              z: 5 - k,
              faces: box(
                WW,
                h,
                2.4,
                k ? { ...P.plate, top: P.plate.right } : P.plate,
                {
                  front: cut(wd(cur), 0, k * h, WW, h * 5),
                  back: cut(wd(nxt), 0, k * h, WW, h * 5),
                  // half a turn brings the left side to the right: it comes there in that side's colour
                  bg: n ? { left: P.plate.right } : {},
                },
                `background-size:100% 500%;background-position:0 ${k * 25}%;`,
              ),
              i: [tp(0, 0, -50, 0, -540), 1, k * 0.09],
              n: [tp(0, 0, 0, 0, 180), 0.9, k * 0.09],
              o: [tp(0, 0, -50, 0, 300), 0.55, (4 - k) * 0.06],
            }),
          );
        },
      },
    ],
    [
      'NW-17',
      'Full-width wave',
      'Ten blocks swing up across the whole width of the screen in a wave. Next name: the wave runs through again.',
      {
        wide: 1,
        pal: { plate: '#0b1a38', acc: '#d4af37', met: '#d4af37', strip: '#ffffff' },
        nd: 1350,
        f: (g) => {
          const { P, box, pc, cut, range, cur, nxt, ink, gone } = g,
            WW = grownWidth('NW-17', 100, 100),
            w = WW / 10,
            h = 6.6,
            p = P.plate.front,
            row = (x) =>
              `<div style="position:absolute;inset:0;${ROW}justify-content:space-between;gap:.7cqw;padding:0 6cqw;"><div data-lt-fit-viewport="" style="width:calc(65% - .35cqw);min-width:0;${T(3.4, ink, 800)}">${x.n}</div><div data-lt-fit-viewport="" style="width:calc(35% - .35cqw);min-width:0;text-align:right;${T(1.8, P.roleC, 600)}">${x.r}</div></div>`,
            // a side's gold lines come and go with what is written on it: the top it turns into has none
            lined = (words) =>
              words +
              `<div style="position:absolute;inset:0;box-shadow:inset 0 .18cqw 0 ${P.M},inset 0 -.18cqw 0 ${P.M};"></div>`;
          return range(10).map((k) =>
            pc({
              fit: { key: 'NW-17', width: WW, max: 100 },
              x: k * w,
              b: 4,
              w,
              h,
              bz: -2.6,
              z: k < 5 ? k : 10 - k,
              faces: box(w + 0.03, h, h, P.plate, {
                front: gone(lined(cut(row(cur), k * w, 0, WW, h)), k * 0.06 + 0.25),
                back: lined(''),
                bottom: lined(cut(row(nxt), k * w, 0, WW, h)),
                bg: { bottom: p, top: p },
              }),
              i: [tp(0, 16, 0, -180), 0.65, k * 0.06],
              n: [tp(0, 0, 0, 90), 0.6, k * 0.06, { mid: tp(0, -1, -4, 45) }],
              o: [tp(0, 16, 0, 90), 0.4, k * 0.035],
            }),
          );
        },
      },
    ],
    [
      'NW-18',
      'Column and arms',
      'A column rises and two arms swing out of it like gates. Next name: the arms shut, the column turns, the arms open.',
      {
        pal: { plate: '#2b2b2b', acc: '#b04a28', met: '#d9c08c', strip: '#f4efe3' },
        nd: 1600,
        f: (g) => {
          const { P, box, wd, half, left, one, pc, cur, nxt } = g,
            width = grownWidth('NW-18', 32, 82),
            sh = tp(0, 0, 0, 0, 92),
            n = (t) => [TP0, 1.5, t, { kf: 'fold', e: 'lin', mid: sh }];
          return [
            pc({
              x: 13,
              b: 10,
              w: width,
              fit: { key: 'NW-18', width, max: 82 },
              h: 6,
              org: '0% 50%',
              z: 1,
              faces: box(width, 6, 1.6, P.plate, {
                front: half((x) => wd(x, { one: 1, n: 3.5, p: 3.2 }), 1.5),
              }),
              i: [sh, 0.6, 0.5],
              n: n(0),
              o: [sh, 0.35, 0],
            }),
            pc({
              x: 13,
              b: 5.4,
              w: width - 7,
              fit: { key: 'NW-18', width, max: 82 },
              h: 3.6,
              org: '0% 50%',
              z: 1,
              faces: box(width - 7, 3.6, 1.2, P.strip, {
                front: half((x) => left(x.r, 1.55, P.stripC, 2.4), 1.5),
              }),
              i: [sh, 0.6, 0.68],
              n: n(0),
              o: [sh, 0.35, 0.08],
            }),
            pc({
              x: 5,
              b: 4.4,
              w: 8,
              h: 13,
              z: 3,
              org: '50% 100%',
              faces: box(
                8,
                13,
                2.6,
                P.acc,
                { front: one(cur.i, 3.6, P.accC), back: one(nxt.i, 3.6, P.accC) },
                `box-shadow:inset 0 .25cqw 0 ${P.M},inset 0 -.25cqw 0 ${P.M};`,
              ),
              i: [tp(0, 0, 0, 0, -90, 0, 1, 0), 0.6, 0],
              n: [tp(0, 0, 0, 0, 180), 0.7, 0.4],
              o: [tp(0, 0, 0, 0, 90, 0, 1, 0), 0.4, 0.3],
            }),
          ];
        },
      },
    ],
    [
      'NW-19',
      'Flying gold letters',
      'Solid gold letters fly in one at a time, each spinning, and land on a red slab. Next name: they spin away and new ones land.',
      {
        pal: { plate: '#a3101e', acc: '#141414', met: '#e6c65a', strip: '#141414' },
        nd: 1700,
        f: (g) => {
          const { P, a, box, pc, hold, cur, nxt, ph, n } = g,
            width = grownWidth('NW-19', 37, 90),
            H = cur.r.includes('\n') || nxt.r.includes('\n') ? 11.2 : 9,
            sh = ext([mixc(P.M, K, 0.3), mixc(P.M, K, 0.5)], 5, 0.07, '.8cqw');
          const gold = mixc(P.M, W, 0.55),
            L = (who, kf, d, st0, step, left, x) =>
              `<div data-lt-fit-viewport="" data-lt-fit-group="NW-19-name" data-lt-fit-mode="scale" style="${fillP}${x || ''}">${textUnits30(
                who.n,
              )
                .map(
                  (c, i, all) =>
                    `<span style="white-space:pre;${a(kf, d, st0 + i * step30(step, all.length, left))}${kf === 'lOut' ? 'opacity:0;' : ''}">${c}</span>`,
                )
                .join('')}</div>`,
            fillP = `position:absolute;left:2.4cqw;right:2.4cqw;top:.9cqw;height:4.6cqw;transform-style:preserve-3d;${T(3.9, gold, 800)}${sh}`;
          const role = (w) =>
            `<div data-lt-fit-viewport="" style="position:absolute;left:2.4cqw;right:2.4cqw;top:6.6cqw;bottom:.4cqw;${T(1.7, P.nameC, 600)}">${w.r}</div>`;
          return [
            pc({
              x: 5,
              b: 5.6,
              w: width,
              fit: { key: 'NW-19', width: width, max: 90 },
              h: H,
              org: '50% 100%',
              i: [tp(0, 0, 0, -95), 0.5, 0],
              n: null,
              o: [tp(0, 0, 0, -95), 0.4, 0.35],
              faces: [
                ...box(width, H, 2.2, { ...P.plate, top: P.M }, { front: g.sw(role, 'wSd', 0.5) }),
                hold(
                  ph === 'in'
                    ? L(cur, 'lIn', 0.65, 0.35, 0.055, 0.605)
                    : n
                      ? L(cur, 'lOut', 0.45, 0, 0.04, 1.14) + L(nxt, 'lIn', 0.65, 0.5, 0.055, 0.44)
                      : ph === 'out'
                        ? L(cur, 'lOut', 0.4, 0, 0.02, 0.35)
                        : L(cur, 'none', 0, 0, 0),
                  'transform:translateZ(1.4cqw);',
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'NW-20',
      'Falling letters',
      'Letters drop from above and bounce upright on a white block. Next name: they fall through the floor and new ones drop in.',
      {
        pal: { plate: '#ffffff', acc: '#0b7480', met: '#0b7480', strip: '#0b7480' },
        nd: 1700,
        f: (g) => {
          const { P, a, box, pc, cur, nxt, ph, n, sw, left, ink } = g,
            width = grownWidth('NW-20', 37, 90),
            roleH = cur.r.includes('\n') || nxt.r.includes('\n') ? 5 : 3.2,
            L = (who, kf, d, t0, step) =>
              `<div data-lt-fit-viewport="" data-lt-fit-mode="scale" data-lt-fit-group="NW-20-name" style="position:absolute;left:2.4cqw;right:2.4cqw;top:1.1cqw;height:4.3cqw;perspective:30cqw;${T(3.7, ink, 800)}">${textUnits30(
                who.n,
              )
                .map(
                  (c, i) =>
                    `<span style="white-space:pre;transform-origin:50% 100%;${kf === 'lFall' ? 'opacity:0;' : ''}${kf ? a(kf, d, t0 + ((i * 5) % 7) * step) : ''}">${c}</span>`,
                )
                .join('')}</div>`;
          return [
            pc({
              x: 5,
              b: 4.6,
              w: width,
              fit: { key: 'NW-20', width: width, max: 90 },
              h: roleH,
              z: 3,
              faces: box(width, roleH, 1, P.strip, {
                front: sw((x) => left(x.r, 1.55, P.stripC, 2.4), 'wSd', 0.6),
              }),
              i: [tp(-50), 0.6, 0],
              n: null,
              o: [tp(-50), 0.45, 0.25],
            }),
            pc({
              x: 5,
              b: 4.7 + roleH,
              w: width,
              fit: { key: 'NW-20', width: width, max: 90 },
              h: 6.4,
              z: 2,
              org: '50% 100%',
              faces: box(width, 6.4, 1.6, P.plate, {
                front:
                  ph === 'in'
                    ? L(cur, 'lDrop', 0.7, 0.45, 0.07)
                    : n
                      ? L(cur, 'lFall', 0.35, 0, 0.03) + L(nxt, 'lDrop', 0.7, 0.45, 0.07)
                      : ph === 'out'
                        ? L(cur, 'lFall', 0.3, 0, 0.02)
                        : L(cur),
              }),
              i: [tp(0, 0, 0, -95), 0.45, 0.2],
              n: null,
              o: [tp(0, 0, 0, -95), 0.35, 0.2],
            }),
          ];
        },
      },
    ],
    [
      'NW-21',
      'Opening lotus',
      'A gold lotus opens petal by petal and the name slides out from under it. Next name: the lotus closes and opens again.',
      {
        lead: 0.75,
        pal: { plate: '#5a1024', acc: '#f3e1dc', met: '#d4af37', strip: '#f6f1e7' },
        nd: 1450,
        f: (g) => {
          const { P, F, a, box, pc, sw, wd, half, one, hold, abs, vars, ph, range } = g,
            width = grownWidth('NW-21', 33, 83),
            D = 13,
            pet = (k, n0, s, turn, r0, open, c1, c2, dly) => {
              const b = `rotateZ(${((k * 360) / n0 + turn).toFixed(1)}deg) translateZ(${r0}cqw) `,
                shut = b + 'rotateX(-80deg) scale(.7)',
                op = b + `rotateX(${open}deg) scale(1)`;
              const m =
                ph === 'in'
                  ? vars(shut, null, op) + a('t3', 0.8, dly, 'pop')
                  : ph === 'next'
                    ? vars(op, shut, op) + a('fold', 1.3, 0, 'lin')
                    : ph === 'out'
                      ? vars(op, null, shut) + a('t3', 0.4, k * 0.02, 'soft')
                      : vars(op, null, op);
              return `<div style="position:absolute;left:${(D / 2 - s / 2).toFixed(2)}cqw;top:${(D / 2 - s * 1.38).toFixed(2)}cqw;width:${s}cqw;height:${(s * 1.38).toFixed(2)}cqw;transform-origin:50% 100%;transform-style:preserve-3d;${m}"><div style="position:absolute;left:0;bottom:${(s * 0.2).toFixed(2)}cqw;width:${s}cqw;height:${s}cqw;border-radius:0 100% 0 100%;background:linear-gradient(135deg,${c1},${c2});box-shadow:inset 0 0 0 .1cqw ${P.ML};transform:scaleX(.72) rotate(45deg);"></div></div>`;
            };
          return [
            pc({
              x: 12,
              b: 6.2,
              w: width,
              fit: { key: 'NW-21', width, max: 83 },
              h: 7.8,
              z: 1,
              org: '0% 50%',
              faces: box(width, 7.8, 1.8, P.plate, { front: sw((x) => wd(x, { p: 7.2 }), 'wSd', 0.35) }),
              i: [tp(-20, 0, -4, 0, 0, 0, 0.2, 1), 0.6, 0.5],
              n: null,
              o: [tp(-18, 0, -4, 0, 0, 0, 0.1, 1), 0.4, 0],
            }),
            pc({
              x: 4,
              b: 3.7,
              w: D,
              h: D,
              z: 3,
              i: [tp(0, 0, 0, 0, 0, -120, 0.3), 0.8, 0],
              n: [tp(0, 0, 0, 0, 0, 360), 1.3, 0],
              o: [tp(0, 0, 0, 0, 0, 90, 0), 0.45, 0.25],
              faces: [
                hold(
                  range(8)
                    .map((k) =>
                      pet(k, 8, 4.6, 0, 0, -6, mixc(P.M, W, 0.3), mixc(P.M, K, 0.3), 0.1 + k * 0.04),
                    )
                    .join('') +
                    range(8)
                      .map((k) =>
                        pet(
                          k,
                          8,
                          3.7,
                          22.5,
                          0.35,
                          -24,
                          mixc(P.M, W, 0.75),
                          mixc(P.M, K, 0.08),
                          0.3 + k * 0.04,
                        ),
                      )
                      .join(''),
                ),
                F(
                  abs(D / 2 - 2.3, D / 2 - 2.3, 4.6, 4.6) +
                    `border-radius:50%;background:${P.acc.front};box-shadow:0 0 0 .25cqw ${P.M};transform:translateZ(1.6cqw);`,
                  half((x) => one(x.i, 1.9, P.accC), 1.3),
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'NW-22',
      'Unrolling scroll',
      'An ivory scroll unrolls between two gold rods. Next name: it rolls up and unrolls again.',
      {
        pal: { plate: '#f4ead2', acc: '#7a1f3d', met: '#d4af37', strip: '#7a1f3d' },
        nd: 1650,
        f: (g) => {
          const { P, F, a, abs, box, pc, half, wd, metal, ph } = g,
            w = grownWidth('NW-22', 34, 88),
            shut = tp(-w + 1.6, 0, 0, 0, -720),
            rod = (x, o) =>
              pc({
                x,
                b: 4.4,
                w: 1.8,
                h: 12.2,
                bz: 0.6,
                z: 4,
                faces: [
                  ...box(1.8, 12.2, 1.8, metal, { bg: { back: P.GGm, right: P.M, left: P.M } }),
                  ...[-0.9, 11.9].map((t) =>
                    F(
                      abs(-0.45, t, 2.7, 1.2) +
                        `border-radius:.5cqw;background:${P.acc.front};backface-visibility:visible;transform:translateZ(1cqw);`,
                    ),
                  ),
                ],
                ...o,
              });
          const cl =
            ph === 'in'
              ? a('clIn', 0.9, 0.35, 'soft')
              : ph === 'next'
                ? a('clFold', 1.5, 0, 'lin')
                : ph === 'out'
                  ? 'clip-path:inset(0 100% 0 0);' + a('clOut', 0.5, 0, 'soft')
                  : '';
          return [
            pc({
              x: 6,
              b: 5.6,
              w,
              fit: { key: 'NW-22', width: w, max: 88 },
              h: 9.8,
              z: 1,
              faces: [
                F(
                  abs(0, 0, w, 9.8) +
                    `background:${P.plate.front};box-shadow:inset 0 .5cqw 0 ${P.A},inset 0 -.5cqw 0 ${P.A},inset 0 .64cqw 0 ${P.M},inset 0 -.64cqw 0 ${P.M};${cl}`,
                  half((x) => wd(x, { p: 3.2 }), 1.5),
                ),
              ],
              i: [TP0, 0.1, 0.3],
              n: null,
              o: [TP0, 0.6, 0],
            }),
            rod(5.1, { i: [tp(0, -24, 0, 0, 0, 20), 0.5, 0], n: null, o: [tp(0, 18), 0.35, 0.45] }),
            rod(5.1 + w - 0.4, {
              i: [shut, 0.9, 0.35, { e: 'soft' }],
              n: [TP0, 1.5, 0, { kf: 'fold', e: 'lin', mid: shut }],
              o: [shut, 0.5, 0, { e: 'soft' }],
            }),
          ];
        },
      },
    ],
    [
      'NW-23',
      'Tunnel of frames',
      'Five frames rush out of the distance, turning, and stack up around the name. Next name: they turn over in a ripple.',
      {
        lead: 0.75,
        pal: { plate: '#101010', acc: '#2350d8', met: '#bfc3c8', strip: '#ffffff' },
        nd: 1500,
        f: (g) => {
          const { P, F, abs, box, pc, sw, wd, range } = g,
            cs = [P.M, P.A, P.ML, P.A, P.M];
          return [
            ...range(5).map((k) => {
              const q = 4 - k,
                w = 36 + q * 1.5,
                h = 8 + q * 1.5;
              return pc({
                x: 6.6 - q * 0.75,
                b: 7.4 - q * 0.75,
                w,
                h,
                z: k,
                faces: [
                  F(
                    abs(0, 0, w, h) +
                      `border:.42cqw solid ${cs[k]};backface-visibility:visible;box-shadow:.14cqw .3cqw .8cqw rgba(0,0,0,.4);transform:translateZ(${(-q * 0.5).toFixed(2)}cqw);`,
                  ),
                ],
                i: [tp(0, 0, -160, 0, 0, 120), 0.9, q * 0.1],
                n: [tp(0, 0, 0, 360), 1, q * 0.11, { mid: tp(0, 0, 5, 180) }],
                o: [tp(0, 0, 32, 0, 0, -40), 0.5, k * 0.07],
              });
            }),
            pc({
              x: 6.6,
              b: 7.4,
              w: 36,
              h: 8,
              z: 8,
              faces: box(36, 8, 1.4, P.plate, { front: sw((x) => wd(x), 'wZm', 0.35) }),
              i: [tp(0, 0, -100), 0.7, 0.35],
              n: null,
              o: [tp(0, 0, -60), 0.45, 0],
            }),
          ];
        },
      },
    ],
    [
      'NW-24',
      'Cube that unrolls',
      'A cube spins in from far away, stops, and unrolls into the name. Next name: it rolls back into a cube, spins, and unrolls again.',
      {
        pal: { plate: '#0f2a5c', acc: '#d4af37', met: '#d4af37', strip: '#ffffff' },
        nd: 1900,
        f: (g) => {
          const { P, a, pc, half, wd, cut, one, hold, abs, fill, vars, ph } = g,
            w = 8.9,
            textWidth = grownWidth('NW-24', 26.7, 81.1),
            panelWidth = textWidth / 3,
            D = 1.75;
          // The initial cube keeps its authored footprint; only the three unfolding word leaves widen.
          const textChain = (front, anim) => {
            let inner = '';
            for (let k = 3; k >= 0; k--) {
              const pw = k ? panelWidth : w,
                left = k ? (k === 1 ? w : panelWidth) : 0,
                shut = k ? 'rotateY(90deg)' : 'rotateY(0deg)',
                open = 'rotateY(0deg)',
                motion = anim(k),
                pose =
                  ph === 'in'
                    ? vars(shut, null, open) + motion
                    : ph === 'next'
                      ? vars(open, shut, open) + motion
                      : ph === 'out'
                        ? vars(open, null, shut) + motion
                        : vars(open, null, open);
              inner = `<div style="${abs(left, 0, pw, w)}transform-style:preserve-3d;transform-origin:0 50%;${pose}"><div style="${fill}overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;${front(k)}</div><div style="${fill}transform:rotateY(180deg);backface-visibility:hidden;-webkit-backface-visibility:hidden;background:${P.A};"></div>${inner}</div>`;
            }
            return inner;
          };
          return [
            pc({
              x: 5,
              b: 5.6,
              w: w + textWidth,
              h: w,
              fit: { key: 'NW-24', width: textWidth, max: 81.1 },
              org: `${w / 2}cqw 50% ${-w / 2}cqw`,
              i: [tp(34, -16, -70, 0, -540), 1, 0],
              n: [tp(0, 0, 0, 0, 360), 0.75, 0.5],
              o: [tp(0, -4, -80, 0, 400), 0.55, 0.35],
              faces: [
                hold(
                  textChain(
                    (k) =>
                      k
                        ? `background:${P.plate.front};box-shadow:inset 0 .18cqw 0 ${P.M},inset 0 -.18cqw 0 ${P.M};">${cut(
                            half((x) => wd(x, { p: 2 }), D),
                            (k - 1) * panelWidth,
                            0,
                            textWidth,
                            w,
                          )}`
                        : `background:${P.acc.front};">${half((x) => one(x.i, 3.5, P.accC), D)}`,
                    (k) =>
                      ph === 'in'
                        ? a('t3', 0.5, 0.95 + k * 0.13)
                        : ph === 'next'
                          ? a('foldL', D, 0, 'lin')
                          : a('t3', 0.35, (3 - k) * 0.06, 'soft'),
                  ),
                ),
              ],
            }),
          ];
        },
      },
    ],
  ];
  // 18 scenes and objects instead of bars. They use the same engine as the 24 before them.
  const rnd = (k, s) => {
    const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const gearPath = (n, R, hole) => {
    let p = '';
    const d = Math.PI / n;
    for (let i = 0; i < n; i++) {
      const c = (2 * Math.PI * i) / n;
      [
        [-0.62, 0.9],
        [-0.36, 1.1],
        [0.36, 1.1],
        [0.62, 0.9],
      ].forEach(([o, r], j) => {
        p +=
          (i || j ? 'L' : 'M') +
          (Math.cos(c + o * d) * R * r).toFixed(2) +
          ',' +
          (Math.sin(c + o * d) * R * r).toFixed(2);
      });
    }
    for (let i = 0; i < 5; i++) {
      const c = (2 * Math.PI * i) / 5,
        x = Math.cos(c) * R * 0.55,
        y = Math.sin(c) * R * 0.55,
        q = R * hole;
      p += `ZM${(x - q).toFixed(2)},${y.toFixed(2)}a${q},${q} 0 1 0 ${2 * q},0a${q},${q} 0 1 0 ${-2 * q},0`;
    }
    return p + 'Z';
  };
  const ODD = [
    [
      'OB-01',
      'Temple gate',
      'A stone gateway rises with its spire and flag, the doors open and the name comes out. Next name: the doors close and open again.',
      {
        pal: { plate: '#5a1a0c', acc: '#c06a3a', met: '#e0bd62', strip: '#f6f1e7' },
        nd: 1750,
        f: (g) => {
          const { P, a, pc, box, wd, half, hold, nd, dv, sv, flat, ext3, ph, n } = g,
            width = grownWidth('OB-01', 34, 81.4),
            delta = width - 34,
            doorWidth = (width + 0.8) / 2,
            roofWidth = width + 10,
            st = flat(P.A),
            dk = mixc(P.A, K, 0.45),
            up = tp(0, 0, 0, 0, 0, 0, 1, 0);
          const leaf = (s) => {
            const open = tp(0, 0, 0, 0, s * 94),
              shut = TP0;
            return nd(
              0,
              0,
              doorWidth,
              9.8,
              {
                org: s > 0 ? '0% 50%' : '100% 50%',
                r: open,
                i: [shut, 0.8, 0.75],
                n: [open, 1.6, 0, { kf: 'fold', mid: shut }],
                o: [shut, 0.35, 0],
              },
              dv(
                0,
                0,
                doorWidth,
                9.8,
                `background:radial-gradient(circle,${P.M} 0 22%,transparent 24%) 0 0/2.9cqw 2.45cqw,linear-gradient(90deg,${mixc(P.P, W, 0.12)},${P.P});box-shadow:inset 0 0 0 .35cqw ${P.M};opacity:0;${ph === 'in' ? a('fadeOut', 0.2, 1.25) : n ? a('peek', 1.6, 0, 'lin') : ph === 'out' ? a('fade', 0.12, 0) : ''}`,
              ),
            );
          };
          const roof = (front, j) => {
            const c = front ? P.A : mixc(P.A, K, 0.2 + j * 0.02),
              m = front ? P.M : mixc(P.M, K, 0.3),
              span = roofWidth * 10,
              shift = delta * 10,
              d = (x, w) =>
                `<path fill="${c}" d="M${x - w},50C${x - w},30 ${x - w * 0.3},26 ${x},12C${x + w * 0.3},26 ${x + w},30 ${x + w},50Z"/>${front ? `<circle cx="${x}" cy="10" r="4" fill="${m}"/>` : ''}`,
              dots = Math.max(2, Math.round((span - 40) / 20) + 1),
              scallops = Math.max(1, Math.round((span - 72) / 23));
            // Extend beams and repeat their small ornaments; domes and the central spire retain their own shape.
            return sv(
              span,
              90,
              `${d(24, 22)}${d(416 + shift, 22)}<g transform="translate(${shift / 2} 0)"><path fill="${c}" d="M110,56V48H136V40H160V32H180C180,8 208,4 220,-26C232,4 260,8 260,32H280V40H304V48H330V56Z"/>${front ? `<path d="M220,-30V-43" stroke="${m}" stroke-width="3"/><path fill="${P.S}" d="M221,-44L242,-38.5L221,-33Z"/><circle cx="220" cy="-27" r="5" fill="${m}"/>` : ''}</g><rect y="50" width="${span}" height="9" fill="${m}"/><rect y="58" width="${span}" height="20" fill="${c}"/>${front ? [...Array(dots).keys()].map((k) => `<circle cx="${20 + (k * (span - 40)) / (dots - 1)}" cy="68" r="4.5" fill="${m}"/>`).join('') : ''}<path fill="${m}" d="M36,78${[...Array(scallops).keys()].map(() => 'q11.5,18 23,0').join('')}Z"/>`,
            );
          };
          const pillar = (x, t) =>
            pc({
              x,
              b: 5,
              w: 3.4,
              h: 11.6,
              z: 3,
              org: '50% 100%',
              faces: box(3.4, 13, 2.6, st, {
                front:
                  dv(0, 1.2, 3.4, 0.5, `background:${P.M};`) +
                  dv(0, 9.9, 3.4, 0.5, `background:${P.M};`) +
                  dv(1.1, 2.5, 1.2, 6.6, `background:${dk};border-radius:.6cqw;`),
              }),
              i: [up, 0.5, t],
              n: null,
              o: [up, 0.35, 0.4],
            });
          return [
            pc({
              x: 8.2,
              b: 5,
              w: width + 0.8,
              h: 9.8,
              z: 1,
              org: '50% 100%',
              faces: [
                hold(nd(0, 0, doorWidth, 9.8, {}, leaf(1)) + nd(doorWidth, 0, doorWidth, 9.8, {}, leaf(-1))),
              ],
              i: [up, 0.5, 0.15],
              n: null,
              o: [up, 0.35, 0.4],
            }),
            pc({
              x: 8.6,
              b: 5.4,
              w: width,
              fit: { key: 'OB-01', width, max: 81.4 },
              h: 8.8,
              z: 2,
              faces: box(
                width,
                8.8,
                0.6,
                P.plate,
                { front: half((x) => wd(x), 1.6) },
                `box-shadow:inset 0 0 0 .16cqw ${P.M};`,
              ),
              i: [tp(0, 0, -24), 0.6, 1],
              n: [TP0, 1.6, 0, { kf: 'fold', mid: tp(0, 0, -24), wr: a('dip', 1.6, 0, 'lin') }],
              o: [tp(0, 0, -20), 0.3, 0],
            }),
            pillar(5, 0),
            pillar(42.8 + delta, 0.08),
            pc({
              x: 3.8,
              b: 3.9,
              w: 43.6 + delta,
              h: 1.1,
              z: 0,
              faces: box(43.6 + delta, 1.1, 3, st),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.4, 0, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.3, 0.55],
            }),
            pc({
              x: 3.6,
              b: 15.4,
              w: roofWidth,
              h: 9,
              z: 5,
              faces: [hold(ext3(5, 0.5, 0, 0, roofWidth, 9, roof))],
              i: [tp(0, -26), 0.6, 0.35, { mid: tp(0, 0.4) }],
              n: null,
              o: [tp(0, -20), 0.4, 0.4],
            }),
          ];
        },
      },
    ],
    [
      'OB-02',
      'Diya',
      'A brass lamp turns in and lights. Its glow spreads out and shows the name. Next name: the flame dips to dark and lights again.',
      {
        pal: { plate: '#2a1206', acc: '#e46a12', met: '#d4a24a', strip: '#f6f1e7' },
        nd: 1600,
        f: (g) => {
          const { P, a, F, pc, box, wd, half, hold, nd, dv, sv, lathe, loop, abs } = g,
            width = grownWidth('OB-02', 33, 74),
            // the light reaches as far as the plate does
            far = `--far:${29 + width}cqw;`;
          const bowl = (q) => {
            const c = mixc(P.M, q > 0 ? W : K, Math.abs(q) * 0.4),
              d = mixc(c, K, 0.35);
            return sv(
              140,
              90,
              `<path fill="${c}" d="M0,6C4,44 36,56 70,56C104,56 136,44 140,6C120,16 100,18 70,18C40,18 20,16 0,6Z"/><path fill="${d}" d="M0,6C20,16 40,18 70,18C100,18 120,16 140,6L136,14C116,24 98,26 70,26C42,26 24,24 4,14Z"/><path fill="${c}" d="M58,54H82L88,70H52Z"/><path fill="${d}" d="M40,70H100L108,82H32Z"/>`,
            );
          };
          const flame = sv(
            60,
            100,
            `<path fill="${mixc(P.A, '#ff3b00', 0.35)}" d="M30,0C44,30 56,48 56,68C56,88 44,100 30,100C16,100 4,88 4,68C4,48 16,30 30,0Z"/><path fill="#ffc53d" d="M30,24C40,46 47,58 47,72C47,90 40,98 30,98C20,98 13,90 13,72C13,58 20,46 30,24Z"/><path fill="#fff6d8" d="M30,52C36,64 39,72 39,80C39,92 35,97 30,97C25,97 21,92 21,80C21,72 24,64 30,52Z"/>`,
          );
          const off = tp(0, 0, 0, 0, 0, 0, 0);
          return [
            pc({
              x: -4.4,
              b: 1,
              w: 30,
              h: 30,
              z: 0,
              faces: [
                F(
                  abs(0, 0, 30, 30) +
                    `background:radial-gradient(circle,${mixc(P.A, '#ffc53d', 0.5)}aa,${P.A}44 40%,transparent 68%);`,
                  '',
                ),
              ].map((x) => ({ ...x, f: x.f + loop('glo', 1.7, 'soft') })),
              i: [tp(0, 0, 0, 0, 0, 0, 0.1), 0.6, 0.75],
              n: [TP0, 1.5, 0, { kf: 'fold', mid: tp(0, 0, 0, 0, 0, 0, 0.1) }],
              o: [tp(0, 0, 0, 0, 0, 0, 0.1), 0.35, 0],
            }),
            pc({
              x: 19,
              b: 6,
              w: width,
              fit: { key: 'OB-02', width, max: 74 },
              h: 8.8,
              z: 1,
              faces: box(
                width,
                8.8,
                1.8,
                P.plate,
                {
                  front: half((x) => wd(x), 1.5),
                  bg: { front: `linear-gradient(90deg,${mixc(P.P, P.A, 0.16)},${P.P} 55%)` },
                },
                `box-shadow:inset 0 .16cqw 0 ${P.M},inset 0 -.16cqw 0 ${P.M};`,
              ),
              i: [TP0, 1.1, 0.85, { solid: 1, wr: far + a('ciIn', 1.1, 0.85, 'soft') }],
              n: [TP0, 0.01, 0, { wr: far + a('ciFold', 1.5, 0, 'lin') }],
              o: [TP0, 0.5, 0, { wr: far + a('ciOut', 0.45, 0, 'go') }],
            }),
            pc({
              x: 3.6,
              b: 5,
              w: 14,
              h: 17,
              z: 2,
              pv: '10.6% 58%',
              i: [tp(0, 0, 0, 0, -540, 0, 0.2), 0.85, 0],
              n: null,
              o: [tp(0, 10, 0, 0, 200, 0, 0.4), 0.5, 0.35],
              faces: [
                hold(
                  lathe(5, 4.6, 0, 8, 14, 9, bowl) +
                    nd(
                      4.6,
                      0.6,
                      4.8,
                      8.6,
                      {
                        org: '50% 100%',
                        b: 'translateZ(.4cqw)',
                        i: [off, 0.5, 0.72, { e: 'pop' }],
                        n: [TP0, 1.5, 0, { kf: 'fold', mid: off }],
                        o: [off, 0.25, 0],
                      },
                      dv(0, 0, 4.8, 8.6, 'transform-origin:50% 100%;' + loop('flm', 1.3, 'soft'), flame),
                    ),
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'OB-03',
      'Flower garland',
      'Marigolds drop in one by one and make a garland, and the name swings from it on two cords. Next name: the sign swings over.',
      {
        pal: { plate: '#7a1020', acc: '#f08a12', met: '#f2c230', strip: '#2f7d3a' },
        nd: 1900,
        f: (g) => {
          const { P, F, pc, box, wd, half, hold, nd, dv, sv, range } = g,
            width = grownWidth('OB-03', 32.5, 87.5),
            N = 17;
          const bloom = (c) => {
            const d = mixc(c, K, 0.22),
              l = mixc(c, W, 0.3),
              ring = (m, R, r, f, o) =>
                range(m)
                  .map((k) => {
                    const t = (2 * Math.PI * (k + o)) / m;
                    return `<circle cx="${(50 + R * Math.cos(t)).toFixed(1)}" cy="${(50 + R * Math.sin(t)).toFixed(1)}" r="${r}" fill="${f}"/>`;
                  })
                  .join('');
            return sv(
              100,
              100,
              ring(11, 36, 14, d, 0) +
                ring(9, 24, 14, c, 0.5) +
                ring(6, 11, 12, l, 0) +
                `<circle cx="50" cy="50" r="6" fill="${c}"/>`,
            );
          };
          const fl = (x, y, s, k, t, z = 0) =>
            nd(
              x - s / 2,
              y - s / 2,
              s,
              s,
              {
                b: `translateZ(${z}cqw)`,
                i: [tp(0, -30, 6, 0, 0, 200), 0.7, t, { mid: tp(0, 1, 0) }],
                o: [tp(0, 24, 4, 0, 0, 160), 0.45, t * 0.4],
              },
              dv(0, 0, s, s, '', bloom(k % 2 ? P.M : P.A)),
            );
          const leaf = (x, y, r, t) =>
            nd(
              x - 1,
              y,
              2,
              3.6,
              {
                org: '50% 0%',
                r: tp(0, 0, -0.3, 0, 0, r),
                i: [tp(0, -30, 0, 0, 0, r), 0.7, t],
                o: [tp(0, 24, 0, 0, 0, r), 0.45, t * 0.4],
              },
              dv(
                0,
                0,
                2,
                3.6,
                `background:linear-gradient(90deg,${mixc(P.S, W, 0.15)} 50%,${P.S} 50%);border-radius:0 100% 0 100%;`,
              ),
            );
          const py = (k) => 5 * (1 - ((k - 8) / 8) ** 2);
          return [
            pc({
              x: 7.5,
              b: 5,
              w: width,
              fit: { key: 'OB-03', width, max: 87.5 },
              h: 8.4,
              z: 1,
              org: '50% -62%',
              faces: [
                ...box(
                  width,
                  8.4,
                  1.1,
                  P.plate,
                  { front: half((x) => wd(x), 1) },
                  `box-shadow:inset 0 0 0 .18cqw ${P.M};`,
                ),
                F(
                  `position:absolute;left:2.6cqw;top:-5cqw;width:.24cqw;height:5cqw;background:${P.M};backface-visibility:visible;`,
                ),
                F(
                  `position:absolute;left:29.6cqw;top:-5cqw;width:.24cqw;height:5cqw;background:${P.M};backface-visibility:visible;`,
                ),
              ],
              i: [TP0, 1.7, 0.6, { kf: 'swg', e: 'lin' }],
              n: [TP0, 1.8, 0, { kf: 'swn', e: 'lin' }],
              o: [tp(0, 22, 0, 0, 0, 14), 0.5, 0.1],
            }),
            pc({
              x: 5,
              b: 22,
              w: 37.6,
              h: 1,
              z: 2,
              faces: [
                hold(
                  leaf(0.2, 1, 28, 0.5) +
                    leaf(37.4, 1, -28, 0.55) +
                    range(N)
                      .map((k) => fl(k * 2.35, py(k), 3.1, k, Math.abs(k - 8) * 0.05, (k % 2) * 0.5))
                      .join('') +
                    [0, 1]
                      .map((s) =>
                        range(3)
                          .map((j) =>
                            fl(s ? 38.4 : -0.8, 3 + j * 2.5, 2.8 - j * 0.35, j + 1, 0.45 + j * 0.06, 1),
                          )
                          .join(''),
                      )
                      .join(''),
                ),
              ],
              i: [TP0, 0.01, 0],
              n: null,
              o: [TP0, 0.7, 0],
            }),
          ];
        },
      },
    ],
    [
      'OB-04',
      'Rangoli',
      'A rangoli draws itself on the floor, ring by ring, and the name stands up from its middle. Next name: the rangoli spins and the name stands up again.',
      {
        pal: { plate: '#8a1048', acc: '#f25c1f', met: '#ffd23f', strip: '#ffffff' },
        nd: 1500,
        f: (g) => {
          const { P, pc, box, wd, half, hold, nd, dv, range, loop } = g,
            B = mixc(P.P, W, 0.25),
            width = grownWidth('OB-04', 35, 88),
            // the rangoli stays round and under the middle of a wider plate
            middle = (width - 35) / 2;
          const pet = (m, r0, r1, w, c, o = 0) =>
              range(m)
                .map(
                  (k) =>
                    `<path transform="rotate(${(((k + o) * 360) / m).toFixed(1)})" fill="${c}" d="M0,${-r0}C${w},${-r0 - (r1 - r0) * 0.35} ${w * 0.8},${-r1 + (r1 - r0) * 0.2} 0,${-r1}C${-w * 0.8},${-r1 + (r1 - r0) * 0.2} ${-w},${-r0 - (r1 - r0) * 0.35} 0,${-r0}Z"/>`,
                )
                .join(''),
            dots = (m, r, q, c, o = 0) =>
              range(m)
                .map((k) => {
                  const t = (2 * Math.PI * (k + o)) / m;
                  return `<circle cx="${(r * Math.cos(t)).toFixed(1)}" cy="${(r * Math.sin(t)).toFixed(1)}" r="${q}" fill="${c}"/>`;
                })
                .join('');
          const ring = (z, t, s, body) =>
            nd(
              0,
              0,
              32,
              32,
              {
                b: `translateZ(${z}cqw)`,
                i: [tp(0, 0, 0, 0, 0, s * 200, 0), 0.9, t],
                n: [tp(0, 0, 0, 0, 0, s * 360), 1.4, 0],
                o: [tp(0, 0, 0, 0, 0, s * 120, 0), 0.45, t * 0.3],
              },
              dv(
                0,
                0,
                32,
                32,
                loop('spz', 60 / Math.abs(s), 'lin') + (s < 0 ? 'animation-direction:reverse;' : ''),
                `<svg viewBox="-100 -100 200 200" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">${body}</svg>`,
              ),
            );
          return [
            pc({
              x: 8.5 + middle,
              b: 8,
              w: 32,
              h: 2,
              z: 0,
              pv: `${24.5 + middle}% 16%`,
              faces: [
                hold(
                  dv(
                    0,
                    -15,
                    32,
                    32,
                    'transform-style:preserve-3d;transform:translateZ(-11cqw) rotateX(80deg);',
                    ring(
                      0,
                      0.35,
                      1,
                      pet(24, 70, 99, 11, P.A) + dots(24, 93, 2.6, P.S, 0.5) + pet(24, 70, 88, 6, P.M),
                    ) +
                      ring(
                        0.35,
                        0.18,
                        -1,
                        `<circle r="72" fill="${P.P}"/>` +
                          pet(16, 42, 71, 12, P.S) +
                          pet(16, 42, 64, 7, B) +
                          dots(16, 66, 2.6, P.M, 0.5),
                      ) +
                      ring(
                        0.7,
                        0,
                        1.5,
                        `<circle r="44" fill="${P.M}"/>` +
                          pet(12, 12, 43, 10, P.A) +
                          pet(12, 10, 32, 6, P.S, 0.5) +
                          `<circle r="10" fill="${P.P}"/>`,
                      ),
                  ),
                ),
              ],
              i: [TP0, 0.01, 0],
              n: null,
              o: [TP0, 0.7, 0.1],
            }),
            pc({
              x: 7,
              b: 5.4,
              w: width,
              fit: { key: 'OB-04', width, max: 88 },
              h: 8.2,
              z: 1,
              org: '50% 100%',
              faces: box(
                width,
                8.2,
                1.4,
                P.plate,
                { front: half((x) => wd(x), 1.3) },
                `box-shadow:inset 0 0 0 .18cqw ${P.M};`,
              ),
              i: [tp(0, 0, 0, -95), 0.65, 0.8, { e: 'pop' }],
              n: [TP0, 1.3, 0, { kf: 'fold', mid: tp(0, 0, 0, -95) }],
              o: [tp(0, 0, 0, -95), 0.35, 0],
            }),
          ];
        },
      },
    ],
    [
      'OB-05',
      'Pop-up book',
      'A book lands and opens, and a mandir skyline and the name pop up out of the page. Next name: it shuts and opens on a new page.',
      {
        pal: { plate: '#12306b', acc: '#e07a3c', met: '#e6c65a', strip: '#fbf3df' },
        nd: 1700,
        f: (g) => {
          const { P, pc, wd, half, hold, nd, dv, solid } = g,
            width = grownWidth('OB-05', 38, 70),
            shut = tp(0, 0, 0, -88),
            up = (h, w, l, z, t, html) =>
              nd(
                l,
                13.5 - h,
                w,
                h,
                {
                  org: '50% 100%',
                  b: `translateZ(${z}cqw)`,
                  i: [shut, 0.6, 0.4 + t, { e: 'pop' }],
                  n: [TP0, 1.5, t * 0.3, { kf: 'fold', mid: shut }],
                  o: [shut, 0.35, (0.3 - t) * 0.4],
                },
                html,
              );
          const sp = (x, w, h, c, m) =>
            `<path fill="${c}" d="M${x - w},100V${100 - h * 0.45}C${x - w},${100 - h * 0.7} ${x - w * 0.25},${100 - h * 0.75} ${x},${100 - h}C${x + w * 0.25},${100 - h * 0.75} ${x + w},${100 - h * 0.7} ${x + w},${100 - h * 0.45}V100Z"/><path d="M${x},${100 - h}v-9" stroke="${m}" stroke-width="2"/><path fill="${m}" d="M${x},${91 - h}l13,3.5l-13,3.5z"/>`;
          const sky = (c, m, o) =>
            `<svg viewBox="0 0 380 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">${[
              [70, 20, 44],
              [118, 24, 60],
              [190, 34, 92],
              [262, 24, 60],
              [310, 20, 44],
            ]
              .map(([x, w, h]) => sp(x + o, w, h, c, m))
              .join('')}<rect x="30" y="84" width="320" height="16" fill="${c}"/></svg>`;
          return [
            pc({
              x: 5,
              b: 11.4,
              w: width,
              fit: { key: 'OB-05', width, max: 70 },
              h: 13.5,
              bz: -8,
              pv: '24% 14%',
              org: '50% 100%',
              i: [tp(0, -30, 0, 0, -40), 0.55, 0, { mid: tp(0, 0.5) }],
              n: null,
              o: [tp(0, 22, 0, 0, 30), 0.4, 0.4],
              faces: [
                hold(
                  dv(
                    0,
                    0,
                    width,
                    13.5,
                    `transform-origin:50% 100%;transform:rotateX(-90deg);background:linear-gradient(0deg,${mixc(P.S, K, 0.22)},${P.S});box-shadow:inset 0 0 0 .2cqw ${P.M};`,
                  ) +
                    dv(0, 13.5, width, 0.8, `transform:translateZ(13.5cqw);background:${P.A};`) +
                    up(
                      13.5,
                      width,
                      0,
                      0,
                      0,
                      dv(
                        0,
                        0,
                        width,
                        13.5,
                        `background:linear-gradient(180deg,${mixc(P.A, W, 0.25)},${mixc(P.M, W, 0.45)});box-shadow:inset 0 0 0 .3cqw ${P.S};`,
                      ),
                    ) +
                    up(
                      12,
                      38,
                      (width - 38) / 2,
                      2.4,
                      0.1,
                      dv(0, 0, 38, 12, '', sky(mixc(P.A, K, 0.28), P.M, 0)),
                    ) +
                    up(
                      8.6,
                      38,
                      (width - 38) / 2,
                      5,
                      0.2,
                      dv(0, 0, 38, 8.6, '', sky(mixc(P.P, W, 0.3), P.S, 22)),
                    ) +
                    up(
                      6.4,
                      width - 4,
                      2,
                      8.4,
                      0.3,
                      solid(
                        width - 4,
                        6.4,
                        0.5,
                        P.plate,
                        half((x) => wd(x, { n: 2.85, r: 1.45 }), 1.6),
                        `box-shadow:inset 0 0 0 .16cqw ${P.M};`,
                      ),
                    ),
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'OB-06',
      'Kite and banner',
      'A kite flies in and pulls the name behind it on a waving banner, which settles flat. Next name: the kite loops and the banner turns over strip by strip.',
      {
        pal: { plate: '#d7192a', acc: '#1c4fd8', met: '#ffd23f', strip: '#ffffff' },
        nd: 1450,
        f: (g) => {
          const { P, a, pc, wd, cut, cur, nxt, hold, nd, dv, sv, range, loop, ph } = g,
            N = 9,
            WW = grownWidth('OB-06', 35.1, 78.1),
            w = WW / N,
            h = 7.6;
          const side = (who, k, back) =>
            `<div style="position:absolute;inset:0;overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:linear-gradient(180deg,${P.plate.front.includes('gradient') ? (P.plate.front.match(/#[0-9a-f]{6}/g) || [P.P]).slice(0, 2).join(',') : P.P + ',' + P.P});box-shadow:inset 0 .3cqw 0 ${P.M},inset 0 -.3cqw 0 ${P.M};${back ? 'transform:rotateX(180deg);' : ''}">${back && ph === 'rest' ? '' : cut(wd(who), k * w, 0, WW, h)}</div>`;
          const strip = (k) =>
            nd(
              k * w,
              0,
              w + 0.03,
              h,
              { n: [tp(0, 0, 0, 180), 0.6, (N - 1 - k) * 0.09, { mid: tp(0, -1, 4, 90) }] },
              dv(
                0,
                0,
                w + 0.03,
                h,
                'transform-style:preserve-3d;' +
                  (ph === 'in'
                    ? a('flag', 2, (N - k) * 0.06, 'lin')
                    : ph === 'out'
                      ? a('flagO', 0.8, (N - k) * 0.03, 'lin')
                      : ''),
                side(cur, k) + side(nxt, k, 1),
              ),
            );
          const kite = sv(
            100,
            130,
            `<path d="M50,104C46,122 66,128 58,146C52,160 70,166 64,182" fill="none" stroke="${P.S}" stroke-width="2"/>${[
              [51, 122],
              [61, 144],
              [63, 168],
            ]
              .map(([x, y], i) => `<path fill="${i % 2 ? P.M : P.P}" d="M${x},${y}l-11,-6v12zl11,-6v12z"/>`)
              .join(
                '',
              )}<path fill="${P.A}" d="M50,0L6,46H50Z"/><path fill="${P.M}" d="M50,0L94,46H50Z"/><path fill="${P.S}" d="M6,46L50,106V46Z"/><path fill="${mixc(P.A, K, 0.25)}" d="M94,46L50,106V46Z"/><path d="M50,0V106M6,46Q50,30 94,46" stroke="${mixc(P.A, K, 0.6)}" stroke-width="2" fill="none"/>`,
          );
          return [
            pc({
              x: 5,
              b: 5.4,
              w: WW,
              fit: { key: 'OB-06', width: WW, max: 78.1 },
              h,
              z: 1,
              i: [tp(-64, -5), 1.35, 0, { solid: 1 }],
              n: null,
              o: [tp(76, -12), 0.85, 0, { e: 'go' }],
              faces: [hold(range(N).map(strip).join(''))],
            }),
            pc({
              x: WW + 4.9,
              b: 5.4,
              w: 12,
              h: 24,
              z: 2,
              i: [tp(-64, -9), 1.35, 0, { solid: 1 }],
              n: null,
              o: [tp(76, -16), 0.85, 0, { e: 'go' }],
              faces: [
                hold(
                  nd(
                    1.5,
                    0.5,
                    9,
                    11.7,
                    {
                      org: '50% 130%',
                      i: [tp(0, 0, 0, 0, 0, 40), 1.6, 0],
                      n: [tp(0, 0, 0, 0, 0, 360), 1.2, 0],
                    },
                    dv(0, 0, 9, 11.7, loop('bob', 3.4, 'soft'), kite),
                  ) +
                    dv(
                      0,
                      9,
                      8,
                      8,
                      '',
                      sv(
                        80,
                        80,
                        `<path d="M0,78C12,60 34,54 60,14" stroke="${P.S}" stroke-width="1.6" fill="none"/>`,
                      ),
                    ),
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'OB-07',
      'Ring of letters',
      'The letters fly round in a 3D ring, then unwind into a straight name. Next name: they wind back up and new ones unwind.',
      {
        pal: { plate: '#0a1a3c', acc: '#2350d8', met: '#c9d3e6', strip: '#e7edf8' },
        nd: 2100,
        f: (g) => {
          const { P, a, F, pc, hold, cur, nxt, ph, n, sw, left, abs, range } = g,
            width = grownWidth('OB-07', 37, 90),
            rows = (who, kf, d, t0, left) => {
              const L = textUnits30(who.n);
              return `<div data-lt-fit-viewport="" data-lt-fit-mode="scale" data-lt-fit-group="OB-07-name" style="position:absolute;left:2.6cqw;right:2.6cqw;top:.85cqw;transform-style:preserve-3d;${T(3.7, P.nameC, 800)}">${L.map(
                (c, i) => {
                  const x = `translateX(${(16 - i * 1.95).toFixed(2)}cqw) `,
                    y = (i * 360) / L.length;
                  return `<span style="white-space:pre;--end:translateX(0cqw) rotateY(0deg) translateZ(0cqw);--mid:${x}rotateY(${(y + 330).toFixed(0)}deg) translateZ(11.5cqw);--from:${x}rotateY(${(y + 800).toFixed(0)}deg) translateZ(11.5cqw);${kf ? a(kf, d, t0 + i * step30(0.012, L.length, left), 'lin') : ''}${kf === 'ringO' ? 'opacity:0;' : ''}">${c}</span>`;
                },
              ).join('')}</div>`;
            };
          const pill = (w, h, k, html) =>
              F(
                abs(0, 0, w, h) +
                  `border-radius:${h / 2}cqw;overflow:hidden;background:${k === 4 ? P.plate.front : k % 2 ? P.M : mixc(P.M, K, 0.25)};${k === 4 ? `box-shadow:inset 0 0 0 .2cqw ${P.M};` : ''}transform:translateZ(${(k - 4) * 0.35}cqw);`,
                html || '',
              ),
            flat0 = tp(0, 0, 0, 0, 0, 0, 0, 1);
          return [
            pc({
              x: 8,
              b: 4.2,
              w: width - 8,
              fit: { key: 'OB-07', width: width, max: 90 },
              h: 3.6,
              z: 0,
              org: '0% 50%',
              faces: range(5).map((k) =>
                pill(
                  width - 8,
                  3.6,
                  k,
                  k === 4
                    ? `<div style="position:absolute;inset:0;background:${P.S};border-radius:2cqw;">${sw((x) => left(x.r, 1.5, P.stripC, 2.4), 'wSd', 0.7)}</div>`
                    : '',
                ),
              ),
              i: [flat0, 0.5, 1.25, { e: 'wipe' }],
              n: null,
              o: [flat0, 0.3, 0.1],
            }),
            pc({
              x: 5,
              b: 8.4,
              w: width,
              fit: { key: 'OB-07', width: width, max: 90 },
              h: 6.2,
              z: 1,
              org: '0% 50%',
              faces: range(5).map((k) => pill(width, 6.2, k)),
              i: [flat0, 0.7, 0.85, { e: 'wipe' }],
              n: [TP0, 1.9, 0, { kf: 'fold', mid: tp(0, 0, -3) }],
              o: [flat0, 0.4, 0.3],
            }),
            pc({
              x: 5,
              b: 8.4,
              w: width,
              fit: { key: 'OB-07', width: width, max: 90 },
              h: 6.2,
              z: 2,
              pv: '23% 66%',
              faces: [
                hold(
                  ph === 'in'
                    ? rows(cur, 'ring', 1.75, 0, 0.13)
                    : n
                      ? rows(cur, 'ringO', 0.8, 0, 1.146) + rows(nxt, 'ring', 1.25, 0.6, 0.096)
                      : ph === 'out'
                        ? rows(cur, 'ringO', 0.65, 0, 0.15)
                        : rows(cur),
                ),
              ],
              i: [TP0, 0.01, 0, { solid: 1 }],
              n: null,
              o: [TP0, 0.8, 0],
            }),
          ];
        },
      },
    ],
    [
      'OB-08',
      'Stage curtain',
      'Velvet curtains drop in, then fold back to both sides and show the name. Next name: they close and open again.',
      {
        pal: { plate: '#141414', acc: '#b3121f', met: '#e0bd62', strip: '#ffffff' },
        nd: 1900,
        f: (g) => {
          const { P, pc, box, wd, half, hold, nd, dv, sv, ext3, range } = g,
            N = 8,
            pw = 2.78,
            h = 11.4,
            cl = 26,
            op = 83;
          const zig = () => {
            let inner = '';
            for (let k = N - 1; k >= 0; k--) {
              const f = k ? (k % 2 ? -2 : 2) : 1,
                R = (v) => tp(0, 0, 0, 0, f * v);
              inner = nd(
                k ? pw : 0,
                0,
                pw,
                h,
                {
                  org: '0% 50%',
                  r: R(op),
                  i: [R(cl), 1, 0.85, { e: 'soft' }],
                  n: [R(op), 1.7, 0, { kf: 'fold', mid: R(cl) }],
                  o: [R(cl), 0.38, 0, { e: 'soft' }],
                },
                dv(
                  0,
                  0,
                  pw + 0.03,
                  h,
                  `background:linear-gradient(90deg,${k % 2 ? mixc(P.A, K, 0.5) + ',' + P.A : P.A + ',' + mixc(P.A, W, 0.16)});box-shadow:inset 0 -.7cqw 0 ${P.M};`,
                ) + inner,
              );
            }
            return inner;
          };
          const pel = (f) =>
            sv(
              420,
              46,
              `<rect width="420" height="16" fill="${f ? P.M : mixc(P.M, K, 0.4)}"/><path fill="${f ? P.A : mixc(P.A, K, 0.5)}" d="M4,12${range(
                8,
              )
                .map(() => 'v14q25.75,30 51.5,0')
                .join('v-14')}V12Z"/>${
                f
                  ? `<path fill="none" stroke="${P.M}" stroke-width="5" d="M4,27${range(8)
                      .map(() => 'q25.75,30 51.5,0')
                      .join('')}"/>`
                  : ''
              }`,
            );
          return [
            pc({
              x: 6,
              b: 5.4,
              w: 38,
              h: 9.6,
              z: 1,
              faces: box(38, 9.6, 0.8, P.plate, { front: half((x) => wd(x, { p: 5.4 }), 1.7) }),
              i: [TP0, 0.1, 0.55],
              n: null,
              o: [TP0, 0.1, 0.38],
            }),
            pc({
              x: 5,
              b: 4.8,
              w: 40,
              h,
              z: 2,
              pv: '25% 40%',
              faces: [
                hold(
                  nd(0, 0, 20, h, {}, zig()) +
                    dv(20, 0, 20, h, 'transform-style:preserve-3d;transform:scaleX(-1);', zig()),
                ),
              ],
              i: [tp(0, -22), 0.5, 0.2],
              n: null,
              o: [tp(0, -24), 0.4, 0.4],
            }),
            pc({
              x: 4,
              b: 14,
              w: 42,
              h: 4.6,
              z: 3,
              pv: '25% 30%',
              faces: [hold(ext3(5, 0.45, 0, 0, 42, 4.6, pel))],
              i: [tp(0, -24), 0.5, 0, { mid: tp(0, 0.4) }],
              n: null,
              o: [tp(0, -20), 0.4, 0.45],
            }),
          ];
        },
      },
    ],
    [
      'OB-09',
      'Rolling ball',
      'A gold ball rolls in and knocks the tiles up one by one as it passes. Next name: it rolls back along the row and turns every tile over.',
      {
        pal: { plate: '#14346e', acc: '#e0b53c', met: '#e0b53c', strip: '#ffffff' },
        nd: 1900,
        f: (g) => {
          const { P, pc, box, wd, cut, cur, nxt, half, one, hold, nd, dv, metal, range, ph } = g,
            N = 8,
            w = 4.5,
            h = 7.8,
            WW = w * N,
            D = 7.8,
            gold = P.A;
          return [
            pc({
              x: 4.4,
              b: 4.9,
              w: 46,
              h: 0.7,
              z: 0,
              faces: box(46, 0.7, 3, metal),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.4, 0, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.3, 0.6],
            }),
            ...range(N).map((k) =>
              pc({
                x: 5 + k * w,
                b: 5.7,
                w,
                h,
                z: k + 1,
                org: '50% 100%',
                faces: box(
                  w - 0.06,
                  h,
                  0.8,
                  P.plate,
                  {
                    front: cut(wd(cur), k * w, 0, WW, h),
                    back: ph === 'rest' ? '' : cut(wd(nxt), k * w, 0, WW, h),
                  },
                  `box-shadow:inset 0 .16cqw 0 ${P.M};`,
                ).filter(
                  (_, face) =>
                    ph !== 'rest' ||
                    (face !== 1 && face !== 2) ||
                    (face === 1 && k === 0) ||
                    (face === 2 && k === N - 1),
                ),
                i: [tp(0, 0, 0, 88), 0.45, 0.2 + k * 0.085, { e: 'pop' }],
                n: [tp(0, 0, 0, 0, 180), 0.55, 0.78 + k * 0.075],
                o: [tp(0, 0, 0, -92), 0.3, k * 0.05],
              }),
            ),
            pc({
              x: 41.6,
              b: 5.7,
              w: D,
              h: D,
              z: 20,
              i: [tp(-54, 0, 5), 1.15, 0, { solid: 1, e: 'soft' }],
              n: [TP0, 1.7, 0, { kf: 'roll', mid: tp(-50, 0, 5), e: 'lin' }],
              o: [tp(34, 0, 3), 0.7, 0, { e: 'go' }],
              faces: [
                hold(
                  dv(
                    0,
                    0,
                    D,
                    D,
                    `border-radius:50%;background:radial-gradient(circle at 36% 28%,${mixc(gold, W, 0.75)},${gold} 42%,${mixc(gold, K, 0.35)} 78%,${mixc(gold, K, 0.6)});`,
                  ) +
                    nd(
                      0,
                      0,
                      D,
                      D,
                      {
                        b: 'translateZ(.1cqw)',
                        i: [tp(0, 0, 0, 0, 0, -792), 1.15, 0, { e: 'soft' }],
                        n: [TP0, 1.7, 0, { kf: 'roll', mid: tp(0, 0, 0, 0, 0, -720), e: 'lin' }],
                        o: [tp(0, 0, 0, 0, 0, 500), 0.7, 0],
                      },
                      dv(
                        1.5,
                        1.5,
                        D - 3,
                        D - 3,
                        `border-radius:50%;background:${P.plate.right};box-shadow:0 0 0 .18cqw ${mixc(gold, W, 0.5)};`,
                        half((x) => one(x.i, 2.3, pick([W, P.ML, K], P.plate.right, P.plate.right)), 1.5),
                      ),
                    ),
                ),
              ],
            }),
          ];
        },
      },
    ],
    [
      'OB-10',
      'Temple bell',
      'A brass bell swings and rings, and its sound waves push the name out. Next name: it rings again and the name changes with the wave.',
      {
        lead: 0.95,
        pal: { plate: '#3a1208', acc: '#b04a28', met: '#d9a73a', strip: '#f6f1e7' },
        nd: 1700,
        f: (g) => {
          const { P, a, pc, box, wd, sw, hold, nd, dv, sv, lathe, metal, range, ph } = g;
          const bell = (q) => {
            const c = mixc(P.M, q > 0 ? W : K, Math.abs(q) * 0.42),
              d = mixc(c, K, 0.35);
            return sv(
              90,
              100,
              `<path fill="${c}" d="M38,12H52V20H38Z"/><path fill="${c}" d="M45,16C66,18 70,40 72,60C73,74 80,80 88,86H2C10,80 17,74 18,60C20,40 24,18 45,16Z"/><rect x="1" y="84" width="88" height="7" rx="3" fill="${d}"/><rect x="19" y="54" width="52" height="3.5" fill="${d}"/><rect x="22" y="36" width="46" height="2.5" fill="${d}"/>`,
            );
          };
          const rip = (k) =>
            dv(
              -11 + 4.5,
              -11 + 5,
              22,
              22,
              `border-radius:50%;border:.5cqw solid ${P.ML};opacity:0;transform:rotateX(62deg) scale(.1);` +
                (ph === 'in'
                  ? a('rip', 1, 0.4 + k * 0.28)
                  : ph === 'next'
                    ? a('rip', 1, 0.1 + k * 0.26)
                    : ''),
            );
          return [
            pc({
              x: 18.6,
              b: 6,
              w: 33,
              h: 8.2,
              z: 1,
              org: '0% 50%',
              faces: box(
                33,
                8.2,
                2,
                P.plate,
                { front: sw((x) => wd(x), 'wCl', 0.45, 0.55) },
                `box-shadow:inset 0 0 0 .14cqw ${P.M};`,
              ),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.75, 0.55, { mid: tp(0, 0, 0, 0, 0, 0, 0.45, 1), e: 'lin' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0],
            }),
            pc({
              x: 3.6,
              b: 4.9,
              w: 48,
              h: 1,
              z: 0,
              org: '0% 50%',
              faces: box(48, 1, 3, metal),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.45, 0, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0.45],
            }),
            pc({
              x: 4.6,
              b: 5.9,
              w: 1.2,
              h: 17,
              z: 2,
              org: '50% 100%',
              faces: box(1.2, 17, 1.2, metal),
              i: [tp(0, 0, 0, 0, 0, 0, 1, 0), 0.4, 0.05],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 1, 0), 0.3, 0.4],
            }),
            pc({
              x: 4.6,
              b: 22,
              w: 9.4,
              h: 1,
              z: 3,
              org: '0% 50%',
              faces: box(9.4, 1, 1.2, metal),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.3, 0.25],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.25, 0.35],
            }),
            pc({
              x: 7.4,
              b: 9,
              w: 9,
              h: 13,
              z: 4,
              pv: '11.9% 48%',
              faces: [
                hold(
                  nd(
                    0,
                    0,
                    9,
                    13,
                    {},
                    dv(0, 6, 9, 9, 'transform-style:preserve-3d;', range(3).map(rip).join('')) +
                      nd(
                        0,
                        0,
                        9,
                        13,
                        {
                          org: '50% 0%',
                          i: [TP0, 2, 0.3, { kf: 'swz', e: 'lin' }],
                          n: [TP0, 1.6, 0, { kf: 'swr', e: 'lin' }],
                        },
                        dv(4.35, 0, 0.3, 4.6, `background:${P.M};`) +
                          dv(3.7, 11.6, 1.6, 2, `background:${mixc(P.M, K, 0.45)};border-radius:50%;`) +
                          lathe(5, 3.6, 0, 3.2, 9, 10, bell),
                      ),
                  ),
                ),
              ],
              i: [tp(0, -24), 0.35, 0.25],
              n: null,
              o: [tp(0, -20), 0.4, 0.1],
            }),
          ];
        },
      },
    ],
    [
      'OB-11',
      'Neon sign',
      'A dark sign drops on two chains and its neon tube flickers on. Next name: the lights go out, then buzz on with the new name.',
      {
        pal: { plate: '#0b0b12', acc: '#ff2d55', met: '#c9c9d4', strip: '#ffffff' },
        nd: 1650,
        f: (g) => {
          const { P, a, pc, box, wd, hold, dv, metal, range, ph, n, cur, nxt } = g,
            glow = mixc(P.A, W, 0.25),
            hot = mixc(P.A, W, 0.72),
            w = 37,
            h = 9.6;
          const lit = (who, an) =>
            `<div style="position:absolute;inset:0;${an}"><div style="position:absolute;inset:.75cqw;border-radius:1.5cqw;border:.34cqw solid ${hot};box-shadow:0 0 .5cqw ${glow},0 0 1.8cqw ${glow},inset 0 0 .5cqw ${glow},inset 0 0 1.8cqw ${P.A}88;"></div><div style="position:absolute;inset:0;text-shadow:0 0 .35cqw ${glow},0 0 1.4cqw ${glow};">${wd(who, { p: 2.8, rc: hot })}</div></div>`;
          const dim = `<div style="position:absolute;inset:.75cqw;border-radius:1.5cqw;border:.34cqw solid ${mixc(P.P, W, 0.18)};"></div>`;
          const chain2 = (x) =>
            dv(
              x,
              -7.4,
              0.8,
              7.6,
              '',
              range(6)
                .map((k) =>
                  dv(
                    k % 2 ? 0.3 : 0,
                    k * 1.24,
                    k % 2 ? 0.2 : 0.8,
                    1.5,
                    `border:.17cqw solid ${k % 2 ? mixc(P.M, K, 0.25) : P.M};border-radius:.5cqw;`,
                  ),
                )
                .join(''),
            );
          return [
            pc({
              x: 7,
              b: 22.2,
              w: 34,
              h: 0.7,
              z: 2,
              faces: box(34, 0.7, 0.7, metal),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.4, 0, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.3, 0.5],
            }),
            pc({
              x: 5.5,
              b: 5.2,
              w,
              h,
              z: 1,
              org: '50% -77%',
              i: [TP0, 1.5, 0.3, { kf: 'drp', e: 'lin' }],
              n: [TP0, 1.5, 0, { kf: 'twy', e: 'lin' }],
              o: [tp(0, 26, 0, 30), 0.45, 0.25],
              faces: [
                ...box(w, h, 1.5, g.flat(P.P), {
                  front:
                    dim +
                    (ph === 'in'
                      ? lit(cur, a('nfl', 0.8, 1, 'lin'))
                      : n
                        ? lit(cur, 'opacity:0;' + a('nfo', 0.4, 0, 'lin')) +
                          lit(nxt, a('nfl', 0.8, 0.7, 'lin'))
                        : ph === 'out'
                          ? lit(cur, 'opacity:0;' + a('nfo', 0.25, 0, 'lin'))
                          : lit(cur, '')),
                }),
                hold(chain2(5) + chain2(31.2)),
              ],
            }),
          ];
        },
      },
    ],
    [
      'OB-12',
      'Clockwork',
      'Three gears mesh and turn, and drive the name in on a toothed rail. Next name: the gears run backwards, then bring in the next one.',
      {
        pal: { plate: '#23282e', acc: '#b5763a', met: '#d9b45c', strip: '#f6f1e7' },
        nd: 1900,
        f: (g) => {
          const { P, pc, box, wd, half, hold, nd, dv, sv, range } = g,
            run = 56,
            R1 = 5.4,
            t1 = 18,
            deg = ((run / R1) * 180) / Math.PI;
          const place = (m, phi) => {
            const R = (R1 * m) / t1,
              q = (phi * Math.PI) / 180,
              p1 = (((phi / (360 / t1)) % 1) + 1) % 1;
            return {
              m,
              R,
              x: 12 + (R1 + R) * Math.cos(q),
              y: 11.6 - (R1 + R) * Math.sin(q),
              o: 180 + phi + ((p1 - 0.5) * 360) / m,
            };
          };
          // angles on screen run clockwise, so a gear up and to the right sits at minus its angle
          const G = [
            { m: t1, R: R1, x: 12, y: 11.6, o: 0, k: 1 },
            { ...place(11, -58), k: -t1 / 11, up: 1 },
            { ...place(9, -150), k: -t1 / 9, up: 1 },
          ];
          const gear = (q, i) => {
            const s = q.R * 2.24,
              cy = q.up ? 11.6 + (R1 + q.R) * Math.sin(((i === 1 ? 58 : 150) * Math.PI) / 180) : 11.6,
              d = gearPath(q.m, 100, i ? 0.13 : 0.17),
              c = i === 1 ? P.A : P.M,
              sp = (v) => tp(0, 0, 0, 0, 0, v);
            return pc({
              x: q.x - s / 2,
              b: cy - s / 2,
              w: s,
              h: s,
              z: i === 0 ? 5 : 4,
              pv: '16% 52%',
              i: [tp(0, 0, 0, 0, 0, 0, 0), 0.4, i * 0.08, { e: 'pop' }],
              n: null,
              o: [tp(0, 0, 0, 0, 90, 0, 1), 0.3, 0.5 + i * 0.04],
              faces: [
                hold(
                  nd(
                    0,
                    0,
                    s,
                    s,
                    {
                      i: [sp(deg * q.k), 1.2, 0.35, { e: 'soft' }],
                      n: [TP0, 1.8, 0, { kf: 'fold', mid: sp(deg * q.k) }],
                      o: [sp(deg * q.k), 0.7, 0],
                    },
                    dv(
                      0,
                      0,
                      s,
                      s,
                      `transform-style:preserve-3d;transform:rotateZ(${q.o.toFixed(2)}deg);`,
                      range(5)
                        .map((j) =>
                          dv(
                            0,
                            0,
                            s,
                            s,
                            `transform:translateZ(${(j - 4) * 0.35}cqw);`,
                            `<svg viewBox="-112 -112 224 224" style="position:absolute;inset:0;width:100%;height:100%"><path fill-rule="evenodd" fill="${j === 4 ? c : mixc(c, K, 0.4)}" d="${d}"/>${j === 4 ? `<circle r="22" fill="${mixc(c, K, 0.35)}"/><circle r="12" fill="${mixc(c, W, 0.55)}"/><circle r="84" fill="none" stroke="${mixc(c, W, 0.5)}" stroke-width="3"/>` : ''}</svg>`,
                          ),
                        )
                        .join(''),
                    ),
                  ),
                ),
              ],
            });
          };
          const pitch = (2 * Math.PI * R1) / t1,
            nT = 26,
            rack = (f) =>
              sv(
                490,
                26,
                `<path fill="${f ? P.M : mixc(P.M, K, 0.4)}" d="M0,26V10${range(nT)
                  .map((k) => {
                    const x = k * pitch * 10;
                    return `L${(x + 2).toFixed(1)},10L${(x + 5).toFixed(1)},0L${(x + 11).toFixed(1)},0L${(x + 14).toFixed(1)},10`;
                  })
                  .join('')}L490,10V26Z"/>`,
              );
          const mv = {
            i: [tp(-run), 1.2, 0.35, { e: 'soft', solid: 1 }],
            n: [TP0, 1.8, 0, { kf: 'fold', mid: tp(-run) }],
            o: [tp(-run), 0.7, 0],
          };
          return [
            pc({
              x: 18.6,
              b: 7.2,
              w: 33,
              h: 8.2,
              z: 2,
              pv: '28% 30%',
              faces: box(
                33,
                8.2,
                1.6,
                P.plate,
                { front: half((x) => wd(x), 1.8) },
                `box-shadow:inset 0 0 0 .16cqw ${P.M};`,
              ),
              ...mv,
            }),
            pc({
              x: 3.4,
              b: 3.9,
              w: 49,
              h: 2.6,
              z: 3,
              pv: '28% 60%',
              faces: [
                hold(
                  range(4)
                    .map((j) =>
                      dv(0, 0, 49, 2.6, `transform:translateZ(${(j - 3) * 0.4}cqw);`, rack(j === 3)),
                    )
                    .join(''),
                ),
              ],
              ...mv,
            }),
            gear(G[2], 2),
            gear(G[1], 1),
            gear(G[0], 0),
          ];
        },
      },
    ],
    [
      'OB-13',
      'Peacock fan',
      'Feathers open one by one into a fan behind the initials, and the name slides out. Next name: the fan folds shut and opens again.',
      {
        lead: 0.95,
        pal: { plate: '#0a2f4a', acc: '#0e8f8a', met: '#e0b53c', strip: '#1f3fae' },
        nd: 1650,
        f: (g) => {
          const { P, pc, box, wd, sw, hold, nd, dv, sv, range, disc3 } = g,
            cx = 17.5,
            cb = 8.6;
          const fea = (s) =>
            sv(
              40,
              150,
              `<path fill="${mixc(P.A, K, 0.25)}" d="M20,0C42,14 44,44 34,70C28,92 23,118 21,150H19C17,118 12,92 6,70C-4,44 -2,14 20,0Z"/><path fill="${s ? mixc(P.A, W, 0.22) : P.A}" d="M20,5C36,18 38,42 29,64C24,78 21,90 20,100C19,90 16,78 11,64C2,42 4,18 20,5Z"/><ellipse cx="20" cy="33" rx="12.5" ry="16" fill="${P.M}"/><ellipse cx="20" cy="35" rx="9" ry="11.5" fill="${mixc(P.A, W, 0.4)}"/><path fill="${P.S}" d="M20,27C28,27 28,42 20,46C12,42 12,27 20,27Z"/><path d="M20,48V150" stroke="${P.M}" stroke-width="1.4"/>`,
            );
          const row = (m, len, sp, z, t0, s) =>
            range(m)
              .map((k) => {
                const an = (k - (m - 1) / 2) * sp,
                  o = tp(0, 0, 0, 0, 0, an),
                  w = len * 0.27,
                  c = tp(0, 0, 0, 0, 0, 0, 0.55);
                return nd(
                  14 - w / 2,
                  16 - len,
                  w,
                  len,
                  {
                    org: '50% 100%',
                    b: `translateZ(${(z + k * 0.05).toFixed(2)}cqw) rotateX(${s ? -10 : -4}deg)`,
                    r: o,
                    i: [c, 0.75, t0 + Math.abs(k - (m - 1) / 2) * 0.035, { e: 'pop' }],
                    n: [o, 1.5, 0, { kf: 'fold', mid: c }],
                    o: [c, 0.38, 0.05],
                  },
                  dv(0, 0, w, len, '', fea(s)),
                );
              })
              .join('');
          return [
            pc({
              x: cx - 14,
              b: cb,
              w: 28,
              h: 16,
              z: 0,
              pv: '17.5% 50%',
              org: '50% 100%',
              faces: [hold(row(13, 15, 13.5, 0, 0.25, 0) + row(10, 11.6, 14.5, 1, 0.42, 1))],
              i: [tp(0, 4, 0, 0, 0, 0, 0.2), 0.4, 0],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0.1), 0.35, 0.4],
            }),
            pc({
              x: cx,
              b: 5.2,
              w: 34,
              h: 8,
              z: 1,
              org: '0% 50%',
              faces: box(
                34,
                8,
                1.8,
                P.plate,
                { front: sw((x) => wd(x, { p: 6.4 }), 'wSd', 0.45, 0.5) },
                `box-shadow:inset 0 .16cqw 0 ${P.M},inset 0 -.16cqw 0 ${P.M};`,
              ),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.55, 0.65, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0],
            }),
            disc3(cx, cb + 0.6, 9.6, 3, {
              i: [tp(0, 0, 0, 0, -540, 0, 0), 0.7, 0],
              n: [tp(0, 0, 0, 0, 180), 0.8, 0.35],
              o: [tp(0, 0, 0, 0, 200, 0, 0), 0.4, 0.4],
            }),
          ];
        },
      },
    ],
    [
      'OB-14',
      'Little train',
      'A train rolls in along its track, puffing, with the name on its wagons. Next name: it drives off and the next train arrives.',
      {
        pal: { plate: '#b3121f', acc: '#1f5f3a', met: '#e6c65a', strip: '#ffffff' },
        nd: 2250,
        f: (g) => {
          const { P, a, pc, box, wd, cur, nxt, hold, nd, dv, range, solid, metal, flat, n, ph } = g,
            w = 11.2,
            h = 7.3,
            gap = 0.3,
            A = flat(P.A);
          const wheel = (x, s, sp) =>
            dv(
              x,
              0,
              s,
              s,
              'transform-style:preserve-3d;transform:translateZ(1.9cqw);',
              nd(
                0,
                0,
                s,
                s,
                {
                  i: [tp(0, 0, 0, 0, 0, -1800), 1.5, sp, { e: 'out' }],
                  n: [tp(0, 0, 0, 0, 0, sp ? 0 : 1440), 0.9, 0, sp ? {} : { e: 'go' }],
                  o: [tp(0, 0, 0, 0, 0, 1440), 0.8, 0],
                },
                dv(
                  0,
                  0,
                  s,
                  s,
                  `border-radius:50%;background:conic-gradient(${P.M} 0 12%,#1a1a1a 0 25%,${P.M} 0 37%,#1a1a1a 0 50%,${P.M} 0 62%,#1a1a1a 0 75%,${P.M} 0 87%,#1a1a1a 0);box-shadow:inset 0 0 0 .3cqw ${P.M};`,
                ),
              ),
            );
          const train = (who, sp, o) => {
            const car = (k) =>
              dv(
                k * (w + gap),
                1.6,
                w,
                h,
                'transform-style:preserve-3d;',
                solid(w, h, 3.4, P.plate, '', `box-shadow:inset 0 .3cqw 0 ${P.M},inset 0 -.3cqw 0 ${P.M};`),
              ) +
              dv(
                0,
                8.3,
                0,
                0,
                'transform-style:preserve-3d;',
                wheel(k * (w + gap) + 1.2, 2.4, sp) + wheel(k * (w + gap) + w - 3.6, 2.4, sp),
              );
            const ex = 3 * (w + gap) + 0.2,
              en =
                dv(
                  ex,
                  0,
                  4.4,
                  8.8,
                  'transform-style:preserve-3d;',
                  solid(
                    4.4,
                    8.8,
                    3.6,
                    A,
                    dv(0.9, 1.4, 2.6, 2.6, `background:${mixc(P.M, W, 0.6)};border-radius:.4cqw;`),
                  ),
                ) +
                dv(
                  ex + 4.4,
                  3.4,
                  6,
                  5.4,
                  'transform-style:preserve-3d;',
                  solid(
                    6,
                    5.4,
                    3,
                    A,
                    dv(0, 0.8, 6, 0.4, `background:${P.M};`) + dv(0, 4.2, 6, 0.4, `background:${P.M};`),
                  ),
                ) +
                dv(ex + 7.6, 0, 1.6, 3.6, 'transform-style:preserve-3d;', solid(1.6, 3.6, 1.4, metal, '')) +
                dv(
                  0,
                  7.7,
                  0,
                  0,
                  'transform-style:preserve-3d;',
                  wheel(ex + 0.6, 3, sp) + wheel(ex + 5.6, 3, sp),
                );
            const puff = range(4)
              .map((k) =>
                dv(
                  ex + 7,
                  -2.6,
                  2.6,
                  2.6,
                  `border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffffff,#c9c9c9);opacity:0;` +
                    (ph === 'in' || ph === 'next'
                      ? a('puff', 0.9, (ph === 'in' ? 0.25 : sp) + k * 0.28)
                      : ph === 'out'
                        ? a('puff', 0.6, k * 0.12)
                        : ''),
                ),
              )
              .join('');
            return pc({
              x: 6.4,
              b: 5.6,
              w: 45,
              h: 8.8,
              z: 2,
              pv: '30% 30%',
              faces: [
                hold(
                  range(3).map(car).join('') +
                    dv(
                      0.7,
                      2.1,
                      3 * w + 2 * gap - 1.4,
                      5.5,
                      `transform:translateZ(2cqw);background:${P.plate.front};box-shadow:inset 0 0 0 .18cqw ${P.M},.09cqw .2cqw .5cqw rgba(0,0,0,.45);`,
                      wd(who, { p: 1.6, n: 2.9, r: 1.5, x: 'padding-bottom:.9cqw;' }),
                    ) +
                    en +
                    puff,
                ),
              ],
              ...o,
            });
          };
          const far = tp(-66),
            gone2 = tp(62),
            off = [gone2, 0.85, 0, { e: 'go' }];
          return [
            pc({
              x: 3.4,
              b: 4,
              w: 54,
              h: 0.6,
              z: 0,
              org: '0% 50%',
              faces: box(54, 0.6, 4, metal),
              pv: '30% 30%',
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.4, 0, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.3, 0.6],
            }),
            ...(n
              ? [
                  train(cur, 0, { n: [gone2, 0.9, 0, { e: 'go', gone: 1 }] }),
                  train(nxt, 0.45, { n: [TP0, 1.35, 0.45, { from: far, e: 'out' }] }),
                ]
              : [train(cur, 0.2, { i: [far, 1.5, 0.2, { solid: 1 }], o: off })]),
          ];
        },
      },
    ],
    [
      'OB-15',
      'Sunrise',
      'The sky unfolds, the sun climbs from behind the name and its rays turn. Next name: the sun sets and the moon rises with the new name.',
      {
        lead: 0.85,
        pal: { plate: '#1b2350', acc: '#f2832a', met: '#ffd25a', strip: '#ffffff' },
        nd: 1500,
        f: (g) => {
          const { P, a, pc, box, wd, sw, hold, nd, dv, range, loop, n } = g,
            width = grownWidth('OB-15', 46, 90),
            // the sky and the sun stay round and over the middle of a wider plate
            middle = (width - 46) / 2,
            night = ['#1a2148', '#2b3570', '#46539b'],
            day = [mixc(P.A, W, 0.05), mixc(P.A, W, 0.35), mixc(P.M, W, 0.45)];
          const sky = (cs, x) =>
            pc({
              x: 17 + middle,
              b: 13.2,
              w: 30,
              h: 15,
              z: 0,
              org: '50% 100%',
              faces: [
                hold(
                  [15, 11.6, 8.4]
                    .map((r, k) =>
                      nd(
                        15 - r,
                        15 - r,
                        2 * r,
                        r,
                        {
                          org: '50% 100%',
                          b: `translateZ(${(k * 1.1 - 2.2).toFixed(1)}cqw)`,
                          i: [tp(0, 0, 0, -92), 0.6, 0.1 + k * 0.12, { e: 'pop' }],
                          o: [tp(0, 0, 0, -92), 0.4, 0.15 + (2 - k) * 0.07],
                        },
                        dv(
                          0,
                          0,
                          2 * r,
                          r,
                          `border-radius:${r}cqw ${r}cqw 0 0;background:linear-gradient(180deg,${cs[k]},${mixc(cs[k], W, 0.14)});`,
                        ),
                      ),
                    )
                    .join(''),
                ),
              ],
              i: [TP0, 0.01, 0],
              n: null,
              o: [TP0, 0.75, 0],
              ...x,
            });
          const orb = (sun, x) =>
            pc({
              x: 28 + middle,
              b: 13.4,
              w: 8,
              h: 8,
              z: 1,
              faces: [
                hold(
                  nd(
                    0,
                    0,
                    8,
                    8,
                    { i: [tp(0, 0, 0, 0, 0, -90, 0), 0.7, 0.75, { e: 'pop' }] },
                    sun
                      ? dv(
                          -3.2,
                          -3.2,
                          14.4,
                          14.4,
                          'transform:translateZ(-.6cqw);',
                          `<svg viewBox="-100 -100 200 200" style="position:absolute;inset:0;width:100%;height:100%;${loop('spz', 24, 'lin')}">${range(
                            16,
                          )
                            .map(
                              (k) =>
                                `<path transform="rotate(${k * 22.5})" fill="${k % 2 ? P.M : mixc(P.M, W, 0.5)}" d="M-7,-58L0,${k % 2 ? -82 : -97}L7,-58Z"/>`,
                            )
                            .join('')}</svg>`,
                        )
                      : [
                          [-6, 1],
                          [13, -1],
                          [15, 4],
                          [-3, -4],
                        ]
                          .map(([sx, sy], k) =>
                            dv(
                              sx,
                              sy,
                              0.8,
                              0.8,
                              `background:#ffffff;border-radius:50%;${loop('glo', 1.6 + k * 0.4, 'soft')}`,
                            ),
                          )
                          .join(''),
                  ) +
                    [-3, -2, -1, 0]
                      .map((z) =>
                        dv(
                          0,
                          0,
                          8,
                          8,
                          `border-radius:50%;transform:translateZ(${z * 0.25}cqw);background:${sun ? (z ? mixc(P.M, K, 0.25) : `radial-gradient(circle at 40% 35%,${mixc(P.M, W, 0.8)},${P.M} 60%,${P.A})`) : z ? '#8c93a8' : `radial-gradient(circle at 66% 30%,transparent 0 0),radial-gradient(circle at 30% 60%,#c3c8d6 0 9%,transparent 10%),radial-gradient(circle at 60% 72%,#c3c8d6 0 6%,transparent 7%),radial-gradient(circle at 62% 34%,#c9cedb 0 11%,transparent 12%),radial-gradient(circle at 40% 35%,#ffffff,#d9deea)`};`,
                        ),
                      )
                      .join(''),
                ),
              ],
              ...x,
            });
          const low = tp(0, 8.4, 0, 0, 0, 0, 0.42),
            comes = (d, t) => ({ n: [TP0, d, t, { wr: a('fade', d, t, 'lin') }] });
          return [
            ...(n
              ? [
                  // the sun sets, a night passes, and the sun it rests with rises on the new name;
                  // the moon comes and goes while the sun, with its rays, is wholly behind the edge
                  sky(day, { n: null }),
                  sky(night, comes(0.32, 0.1)),
                  orb(true, { n: [low, 0.42, 0, { e: 'go' }] }),
                  orb(false, comes(0.14, 0.42)),
                  sky(day, { z: 1, ...comes(0.16, 0.7) }),
                  orb(true, { n: [TP0, 0.49, 0.86, { from: low, e: 'out' }] }),
                ]
              : [sky(day), orb(true, { i: [low, 1, 0.55], o: [low, 0.45, 0] })]),
            pc({
              x: 5,
              b: 5,
              w: width,
              fit: { key: 'OB-15', width, max: 90 },
              h: 8.4,
              z: 2,
              org: '0% 50%',
              faces: box(width, 8.4, 2.2, { ...P.plate, top: P.M }, { front: sw((x) => wd(x), 'wUp', 0.4) }),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.55, 0, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0.45],
            }),
          ];
        },
      },
    ],
    [
      'OB-16',
      'Gold dust',
      'Hundreds of sparks swirl out of nowhere and settle as a gold frame round the name. Next name: the frame bursts, swirls and settles again.',
      {
        lead: 0.7,
        pal: { plate: '#150f08', acc: '#d4af37', met: '#e6c65a', strip: '#ffffff' },
        nd: 1550,
        f: (g) => {
          const { P, a, pc, box, wd, sw, hold, dv, range, ph, vars } = g,
            w = 37,
            h = 8.6,
            N = 84,
            per = 2 * (w + h);
          const bit = (k) => {
            const s = (k / N) * per,
              [x, y] =
                s < w
                  ? [s, 0]
                  : s < w + h
                    ? [w, s - w]
                    : s < 2 * w + h
                      ? [w - (s - w - h), h]
                      : [0, h - (s - 2 * w - h)],
              q = 0.55 + rnd(k, 1) * 0.55,
              t = rnd(k, 2),
              an = (k / N) * 6.283 + 2.4,
              rest = `translate3d(0cqw,0cqw,${(rnd(k, 3) * 1).toFixed(2)}cqw) rotateY(0deg) rotateZ(45deg) scale(1)`;
            const far = `translate3d(${(rnd(k, 4) * 90 - 30).toFixed(1)}cqw,${(-rnd(k, 5) * 34 + 6).toFixed(1)}cqw,${(rnd(k, 6) * 40 - 30).toFixed(1)}cqw) rotateY(${Math.round(rnd(k, 7) * 900 - 300)}deg) rotateZ(${Math.round(rnd(k, 8) * 500)}deg) scale(1.6)`,
              swirl = `translate3d(${(w / 2 + Math.cos(an) * 23 - x).toFixed(1)}cqw,${(h / 2 + Math.sin(an * 2) * 3 - 3 - y).toFixed(1)}cqw,${(Math.sin(an) * 15).toFixed(1)}cqw) rotateY(360deg) rotateZ(225deg) scale(1.2)`,
              wind = `translate3d(${(26 + rnd(k, 4) * 40).toFixed(1)}cqw,${(-4 - rnd(k, 5) * 16).toFixed(1)}cqw,${(rnd(k, 6) * 20).toFixed(1)}cqw) rotateY(500deg) rotateZ(300deg) scale(.3)`;
            const st =
              ph === 'in'
                ? vars(far, swirl, rest) + a('dust', 1.5, t * 0.35, 'lin')
                : ph === 'next'
                  ? vars(rest, swirl, rest) + a('turn', 1.15, t * 0.22, 'lin')
                  : ph === 'out'
                    ? vars(rest, null, wind) + 'opacity:0;' + a('blow', 0.6, (x / w) * 0.25 + t * 0.08, 'go')
                    : vars(rest, null, rest);
            return dv(
              x - q / 2,
              y - q / 2,
              q,
              q,
              `background:linear-gradient(135deg,${mixc(P.M, W, 0.75)},${P.M} 55%,${mixc(P.M, K, 0.3)});${st}`,
            );
          };
          return [
            pc({
              x: 6,
              b: 6,
              w,
              h,
              z: 1,
              faces: box(w, h, 1.4, P.plate, {
                front: sw((x) => wd(x, { x: 'padding-top:.75cqw;padding-bottom:.75cqw;' }), 'wZm', 0.35, 0.4),
              }),
              i: [tp(0, 0, -50), 0.7, 0.55],
              n: [TP0, 1.1, 0, { mid: tp(0, 0, -4) }],
              o: [tp(0, 0, -30), 0.4, 0.1],
            }),
            pc({
              x: 6,
              b: 6,
              w,
              h,
              z: 2,
              faces: [hold(range(N).map(bit).join(''))],
              i: [TP0, 0.01, 0, { solid: 1 }],
              n: null,
              o: [TP0, 0.9, 0],
            }),
          ];
        },
      },
    ],
    [
      'OB-17',
      'Hologram',
      'A projector lands, throws up a beam of light and the name spins up out of it as a hologram. Next name: the picture breaks into slices and comes back.',
      {
        pal: { plate: '#06283a', acc: '#19b5e8', met: '#8fe3ff', strip: '#ffffff' },
        nd: 1250,
        f: (g) => {
          const { P, F, abs, pc, wd, half, hold, nd, dv, range, loop } = g,
            w = grownWidth('OB-17', 37, 90),
            h = 8.8,
            S = 4,
            sh = h / S,
            L = P.ML;
          const bg = `background:linear-gradient(180deg,${P.P}f2,${mixc(P.P, K, 0.3)}f2);`,
            br = (x, y, r) =>
              dv(
                x,
                y,
                2.4,
                2.4,
                `border-top:.3cqw solid ${L};border-left:.3cqw solid ${L};transform:rotate(${r}deg);`,
              );
          const face = (mk) =>
            `<div style="position:absolute;inset:0;${bg}">${mk}</div><div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg,${L}1c 0 .14cqw,transparent .14cqw .5cqw);box-shadow:inset 0 0 0 .12cqw ${L}99,inset 0 0 2.2cqw ${P.A}66;"></div>` +
            br(0.3, 0.3, 0) +
            br(w - 2.7, 0.3, 90) +
            br(w - 2.7, h - 2.7, 180) +
            br(0.3, h - 2.7, 270);
          const sl = (k) =>
            nd(
              0,
              k * sh,
              w,
              sh + 0.02,
              {
                n: [
                  TP0,
                  1,
                  k * 0.05,
                  { kf: 'glt', mid: tp([9, -7, 12, -10][k], 0, [4, -3, 2, 6][k]), e: 'lin' },
                ],
              },
              dv(
                0,
                0,
                w,
                sh + 0.02,
                'overflow:hidden;',
                `<div data-lt-fit-viewport="" style="position:absolute;left:0;top:${-k * sh}cqw;width:${w}cqw;height:${h}cqw;">${face(half((x) => wd(x), 1.1))}</div>`,
              ),
            );
          const ringD = (r, y, c, lp) =>
            dv(
              9 - r,
              y - r,
              2 * r,
              2 * r,
              `transform:rotateX(78deg);`,
              dv(0, 0, 2 * r, 2 * r, `border-radius:50%;${c}${lp || ''}`),
            );
          return [
            pc({
              x: 5 + (w - 18) / 2,
              b: 4,
              w: 18,
              h: 10,
              z: 0,
              org: '50% 100%',
              faces: [
                F(
                  abs(-(w - 18) / 2, 0, w, 8.2) +
                    `background:linear-gradient(0deg,${P.A}bb,${P.A}22 85%,transparent);clip-path:polygon(0 0,100% 0,62% 100%,38% 100%);${loop('glo', 2.3, 'soft')}`,
                ),
              ],
              i: [tp(0, 0, 0, 0, 0, 0, 0.1, 0), 0.45, 0.5],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0.1, 0), 0.25, 0.3],
            }),
            pc({
              x: 5 + (w - 18) / 2,
              b: 4,
              w: 18,
              h: 4,
              z: 1,
              pv: '23.5% 40%',
              i: [tp(0, -30), 0.5, 0, { mid: tp(0, 0.4) }],
              n: null,
              o: [tp(0, 14), 0.35, 0.5],
              faces: [
                hold(
                  range(6)
                    .map((k) =>
                      ringD(
                        5 - k * 0.12,
                        2.6 - k * 0.22,
                        `background:${k === 5 ? `radial-gradient(circle,#ffffff,${P.A} 30%,#12181d 62%)` : mixc('#2a333a', W, k * 0.05)};box-shadow:inset 0 0 0 .2cqw ${k === 5 ? L : '#55626b'};`,
                      ),
                    )
                    .join('') + ringD(6, 1.2, `border:.2cqw dashed ${L};`, loop('spz', 9, 'lin')),
                ),
              ],
            }),
            pc({
              x: 5,
              b: 11,
              w,
              h,
              fit: { key: 'OB-17', width: w, max: 90 },
              z: 2,
              faces: [hold(range(S).map(sl).join(''))],
              i: [tp(0, 9, 0, 0, 540, 0, 0.04), 0.95, 0.7, {}],
              n: null,
              o: [tp(0, 9, 0, 0, 200, 0, 0.04), 0.4, 0],
            }),
          ];
        },
      },
    ],
    [
      'OB-18',
      'Camera shutter',
      'A lens rolls in, its blades open on the initials, and the name slides out. Next name: the shutter snaps shut with a flash and opens on the next one.',
      {
        lead: 0.95,
        pal: { plate: '#f2f2f0', acc: '#d7192a', met: '#8d949c', strip: '#141414' },
        nd: 1250,
        f: (g) => {
          const { P, a, pc, box, wd, sw, half, one, hold, dv, range, ph } = g,
            width = grownWidth('OB-18', 36, 82),
            D = 12.6,
            r = 4.7,
            op = 'rotate(-62deg)',
            cl = 'rotate(0deg)';
          const blade = (k) =>
            `<div style="position:absolute;left:${r}cqw;top:${r}cqw;width:0;height:0;transform:rotate(${k * 45}deg);"><div style="position:absolute;left:0;top:0;width:${r * 1.02}cqw;height:${r * 1.02}cqw;transform-origin:100% 0;background:linear-gradient(135deg,${mixc('#3a4046', W, k % 2 ? 0.18 : 0.02)},#15181b);box-shadow:inset .08cqw .08cqw 0 #7d868e;--from:${cl};--mid:${cl};--end:${op};transform:${op};${ph === 'in' ? a('t3', 0.55, 0.7) : ph === 'next' ? a('snap', 1, 0.1, 'lin') : ph === 'out' ? `--from:${op};--end:${cl};transform:${cl};` + a('t3', 0.25, 0) : ''}"></div></div>`;
          const ringZ = range(9)
            .map((k) =>
              dv(
                0,
                0,
                D,
                D,
                `border-radius:50%;border:${(1.55 - (k > 5 ? (k - 5) * 0.22 : 0)).toFixed(2)}cqw solid ${k === 8 ? P.A : k % 2 ? '#23272b' : mixc(P.M, K, k > 5 ? 0.1 : 0.45)};box-sizing:border-box;transform:translateZ(${((k - 5) * 0.42).toFixed(2)}cqw);`,
              ),
            )
            .join('');
          return [
            pc({
              x: 13,
              b: 5.8,
              w: width,
              fit: { key: 'OB-18', width, max: 82 },
              h: 8.6,
              z: 1,
              org: '0% 50%',
              faces: box(
                width,
                8.6,
                2,
                { ...P.plate, top: P.A },
                { front: sw((x) => wd(x, { p: 6.6 }), 'wSd', 0.3) },
              ),
              i: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.55, 0.75, { e: 'wipe' }],
              n: null,
              o: [tp(0, 0, 0, 0, 0, 0, 0, 1), 0.35, 0],
            }),
            pc({
              x: 5,
              b: 3.8,
              w: D,
              h: D,
              z: 2,
              pv: '13% 68%',
              i: [tp(-26, 0, 0, 0, 0, -540), 0.8, 0],
              n: [TP0, 0.9, 0.1, { mid: tp(0, 0, 3) }],
              o: [tp(-28, 0, 0, 0, 0, -400), 0.55, 0.3],
              faces: [
                hold(
                  dv(
                    D / 2 - r,
                    D / 2 - r,
                    2 * r,
                    2 * r,
                    `border-radius:50%;overflow:hidden;transform:translateZ(-.6cqw);`,
                    dv(
                      0,
                      0,
                      2 * r,
                      2 * r,
                      `background:${P.acc.front};`,
                      half((x) => one(x.i, 3.3, P.accC), 1, 0.1),
                    ) +
                      range(8).map(blade).join('') +
                      (ph === 'next'
                        ? dv(
                            0,
                            0,
                            2 * r,
                            2 * r,
                            `background:#ffffff;opacity:0;${a('flash', 0.5, 0.55, 'lin')}`,
                          )
                        : ''),
                  ) + ringZ,
                ),
              ],
            }),
          ];
        },
      },
    ],
  ];

  const authored = (on) =>
    Object.fromEntries(
      Object.entries(mk(on)).map(([tier, entries]) => [
        tier,
        entries.map(([id, title, description, pieces]) => [id, title, description, pieces.filter(Boolean)]),
      ]),
    );
  return {
    on: authored(true),
    off: authored(false),
    more: MORE,
    draw: mk2,
    fresh: NEW3,
    odd: ODD,
    draw3: mk3,
  };
};
