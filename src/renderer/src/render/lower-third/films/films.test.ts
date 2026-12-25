import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_DESIGNS_30 } from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { clamp, luminance, type Film, type FilmFrame, type FilmKit, type FilmPhase } from './film';
import { FILMS } from './films';
import { layOut } from './fit';

/** What a drawing tells its shader for one moment. */
type Told = Record<string, number[]>;

const designs = LOWER_THIRD_DESIGNS_30.filter((d) => d.group === 'film');
const NAME = ['Placeholder Name', 'Placeholder role', 'Placeholder third line'];
const LONG = [
  'Placeholder Longfirstname Verylongfamilyname-Secondname',
  'Placeholder coordinator, sound, video and live stream team',
  '',
];
const MOST = 1728;

const contrast = (a: string, b: string) => {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const filmOf = (id: string): Film => {
  const film = FILMS[id];
  if (!film) throw new Error(`No drawing for ${id}`);
  return film;
};
const laid = (film: Film, lines: readonly string[] = NAME) =>
  layOut(film, lines, MOST, film.lead ?? 0, 'left');

function moment(id: string, phase: FilmPhase, ms: number): FilmFrame {
  const film = filmOf(id);
  const design = designs.find((d) => d.id === id);
  const words = laid(film);
  return {
    phase,
    ms,
    inMs: design?.inMs ?? 0,
    outMs: design?.outMs ?? 0,
    box: { x: film.bleed[3], y: film.bleed[0], w: words.w, h: words.h },
    margin: { left: 96, right: 1920 - 96 - words.w },
    colours: film.colours,
    opacity: 1,
    words,
    logo: false,
    said: 1,
  };
}

/** The numbers a moment is drawn from, by a context that only writes them down. */
function told(id: string, frame: FilmFrame): Told {
  const seen: Told = {};
  const write = (name: string, value: number | Iterable<number>) => {
    seen[name] = typeof value === 'number' ? [value] : [...value];
  };
  const gl = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'getUniformLocation'
          ? (_program: unknown, name: string) => name
          : String(key).startsWith('uniform')
            ? write
            : String(key) === String(key).toUpperCase()
              ? 1
              : () => 1,
    },
  ) as unknown as WebGL2RenderingContext;
  const kit = {
    noise: {},
    words: () => ({}),
    fill: () => undefined,
    program: () => ({}),
  } as unknown as FilmKit;
  const film = filmOf(id);
  const { bleed } = film;
  film.make(gl, kit).paint(frame, {
    w: frame.box.w + bleed[1] + bleed[3],
    h: frame.box.h + bleed[0] + bleed[2],
    pixels: 1,
  });
  return seen;
}

it('parts a word too long for its plate between two letters, never inside one, and a line at a space', () => {
  const film = filmOf('CL-01');
  const rows = (line: string) => laid(film, [line]).rows.map((row) => row.text);
  const [a = '', b = '', none] = rows('ક્ષ'.repeat(61));
  expect([a, b, none]).toEqual(['ક્ષ'.repeat(31), 'ક્ષ'.repeat(30), undefined]);
  const words = (many: number) => Array(many).fill('word').join(' ');
  expect(rows(words(40))).toEqual([words(20), words(20)]);
});

it('a name is read its own way, from its first letter, and so is each of its two rows', () => {
  const ways = (line: string) => laid(filmOf('CL-01'), [line]).rows.map((row) => row.direction);
  expect(ways('هذه كلمات تجريبية فقط، للمكان!')).toEqual(['rtl']);
  expect(ways('"מילים Placeholder words לדוגמה!"')).toEqual(['rtl']);
  expect(ways('מילים Placeholder words '.repeat(5))).toEqual(['rtl', 'rtl']);
  expect(ways('இது மாதிரிச் சொற்கள் மட்டும்!')).toEqual(['ltr']);
  expect(ways('Placeholder كلمات تجريبية فقط words!')).toEqual(['ltr']);
  expect(ways('2026')).toEqual(['ltr']);
});

it('every design with a story of its own has its drawing, and every drawing its design', () => {
  expect(Object.keys(FILMS).sort()).toEqual(designs.map((d) => d.id).sort());
});

describe.each(designs.map((d) => [`${d.id} ${d.name}`, d] as const))('%s', (_, d) => {
  const film = filmOf(d.id);
  const whole = { opacity: 1, x: 0, y: 0, from: 0, to: 1 };
  const pose = (phase: FilmPhase, ms: number, line: number) => ({
    x: 0,
    y: 0,
    from: 0,
    to: 1,
    ...film.words(moment(d.id, phase, ms), line),
  });
  const seen = (phase: FilmPhase, ms: number, line: number) => {
    const p = pose(phase, ms, line);
    return p.opacity <= 0 || p.to <= p.from ? 0 : p.opacity;
  };

  it('its words start unseen, stand whole and straight when it has come, and are gone at its end', () => {
    for (const line of [0, 1, 2]) {
      expect(seen('in', 0, line), 'at the start').toBe(0);
      for (const [phase, ms] of [
        ['in', d.inMs],
        ['rest', 0],
        ['rest', 60_000],
        ['out', 0],
      ] as const) {
        const p = pose(phase, ms, line);
        for (const [key, value] of Object.entries(whole))
          expect(p[key as keyof typeof whole], `${phase} ${String(ms)} ${key}`).toBeCloseTo(value, 5);
      }
      expect(seen('out', d.outMs ?? 0, line), 'at the end').toBe(0);
    }
  });

  it('its last moment of coming is its first of standing, and its last of standing its first of going', () => {
    const same = (a: Told, b: Told, what: string) => {
      expect(Object.keys(a)).toEqual(Object.keys(b));
      for (const [name, values] of Object.entries(a)) {
        const others = b[name] ?? [];
        expect(others, name).toHaveLength(values.length);
        for (const [i, v] of values.entries())
          expect(
            Math.abs(v - (others[i] ?? Number.NaN)),
            `${what}: ${name}[${String(i)}] ${String(v)}`,
          ).toBeLessThan(0.02 * Math.max(1, Math.abs(v)));
      }
    };
    same(told(d.id, moment(d.id, 'in', d.inMs)), told(d.id, moment(d.id, 'rest', 0)), 'come');
    same(told(d.id, moment(d.id, 'rest', 0)), told(d.id, moment(d.id, 'out', 0)), 'go');
  });

  it('the same moment is the same picture on every screen, and nothing moves while the words are read', () => {
    for (const [phase, ms] of [
      ['in', d.inMs * 0.4],
      ['out', (d.outMs ?? 0) * 0.5],
    ] as const)
      expect(told(d.id, moment(d.id, phase, ms))).toEqual(told(d.id, moment(d.id, phase, ms)));
    expect(told(d.id, moment(d.id, 'rest', 0))).toEqual(told(d.id, moment(d.id, 'rest', 3.6e6)));
  });

  it('is gone within 0.7 s', () => {
    expect(d.outMs).toBeLessThanOrEqual(700);
  });

  it('every number is a number at every moment', () => {
    for (const [phase, all] of [
      ['in', d.inMs],
      ['out', d.outMs ?? 0],
    ] as const)
      for (let i = 0; i <= 60; i++)
        for (const [name, values] of Object.entries(told(d.id, moment(d.id, phase, (all * i) / 60))))
          expect(values.every(Number.isFinite), `${phase} ${String(i)}/60 ${name}`).toBe(true);
  });

  it('its words read on its plate: 7 to 1 or better', () => {
    for (const line of [0, 1, 2])
      expect(
        contrast(film.line(film.colours, line).color ?? '', film.colours.ground),
        String(line),
      ).toBeGreaterThan(7);
  });

  it('a long name stays whole, on its plate, and the plate on the picture', () => {
    const words = laid(film, LONG);
    expect(words.w).toBeLessThanOrEqual(MOST + 1);
    for (const line of [0, 1]) {
      const rows = words.rows.filter((row) => row.line === line);
      expect(rows.map((row) => row.text).join(' ')).toBe(LONG[line]);
      for (const row of rows) expect(row.x + row.width).toBeLessThanOrEqual(words.w - film.pad[1] + 1);
    }
    expect(clamp(words.h, 0, 1080 * 0.5)).toBe(words.h);
  });
});
