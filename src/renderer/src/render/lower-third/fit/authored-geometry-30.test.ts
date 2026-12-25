import { describe, expect, it, vi } from 'vitest';
import { buildAuthored30, nameUnits30 } from './authored-geometry-30';

describe('runtime approved geometry', () => {
  it('generates every design from supplied names without fixed sample people', () => {
    const lib = buildAuthored30({ acc: 'own', met: 'own' }, [
      { n: 'કિરણ પટેલ', r: 'Long role &amp; title', s: 'Third line', i: 'કિ' },
      { n: '&lt;Name&gt;', r: 'Next role', s: 'Next line', i: 'N' },
    ]);
    const ids = [
      ...Object.values(lib.on)
        .flat()
        .map((d) => d[0]),
      ...lib.more.map((d) => d[0]),
      ...lib.fresh.map((d) => d[0]),
      ...lib.odd.map((d) => d[0]),
    ];
    expect(ids).toHaveLength(94);
    for (const tier of ['std', 'pro', 'max']) {
      expect(JSON.stringify(lib.on[tier])).not.toMatch(/Nikhil Patel|Jay Desai/);
      expect(JSON.stringify(lib.off[tier])).not.toMatch(/Nikhil Patel|Jay Desai/);
    }
    for (const [list, draw] of [
      [lib.more, lib.draw],
      [lib.fresh, lib.draw3],
      [lib.odd, lib.draw3],
    ] as const) {
      for (const spec of list)
        for (const ph of ['in', 'rest', 'next', 'out']) {
          const output = JSON.stringify(draw(true, spec[3], { ph, cur: 0, t: 0 }));
          expect(output).not.toMatch(/Nikhil Patel|Jay Desai/);
          if (ph !== 'next') expect(output).not.toContain('&lt;Name&gt;');
        }
    }
  });
});

const supplied = (third = 'Exactly my third line') => [
  { n: 'Unique Person', r: 'My supplied role', s: third, i: 'UP' },
  { n: 'Next Person', r: 'Next role', s: third, i: 'NP' },
];
const fixedNow = Date.UTC(2031, 0, 31, 12, 59);
const authored = (third = 'Exactly my third line', now = fixedNow) =>
  buildAuthored30({ acc: 'own', met: 'own', now }, supplied(third));
const staticPieces = (lib: ReturnType<typeof authored>, id: string) => {
  const definition = Object.values(lib.off)
    .flat()
    .find((entry) => entry[0] === id);
  if (!definition) throw new Error(`Missing authored design ${id}`);
  return definition[3];
};
const faceWords = (pieces: ReturnType<typeof staticPieces>) =>
  pieces.flatMap((piece) =>
    piece.faces.flatMap((face) => [face.t, face.t2, ...face.words.map((word) => word.t)]),
  );

it('uses the supplied third line for authored labels and omits their complete separate plates when absent', () => {
  const withThird = authored();
  const without = authored('');
  for (const id of ['ST-04', 'PR-05', 'PR-06', 'MX-02', 'PR-10', 'PR-11', 'MX-07', 'MX-08', 'MX-10']) {
    expect(faceWords(staticPieces(withThird, id)), id).toContain('Exactly my third line');
    expect(faceWords(staticPieces(without, id)), id).not.toContain('Exactly my third line');
  }
  for (const id of ['PR-10', 'PR-11', 'MX-08', 'MX-10'])
    expect(staticPieces(withThird, id).length, id).toBe(staticPieces(without, id).length + 1);
  for (const id of ['ST-04', 'PR-05', 'PR-06', 'MX-02', 'MX-07']) {
    const faces = (lib: ReturnType<typeof authored>) =>
      staticPieces(lib, id).reduce((count, piece) => count + piece.faces.length, 0);
    expect(faces(withThird), id).toBeGreaterThan(faces(without));
  }
});

// Model two computers' Intl defaults, while requiring production to supply no time-zone override.
const withComputerZone = (zone: string, check: () => void) => {
  const Native = Intl.DateTimeFormat;
  const formatter = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locales, options) {
    expect(options).not.toHaveProperty('timeZone');
    return new Native(locales, { ...options, timeZone: zone });
  });
  try {
    check();
  } finally {
    formatter.mockRestore();
  }
};
it.each([
  ['Australia/Melbourne', '31', 'January 2031', '11:59', '1', 'February 2031', '12:00'],
  ['America/Los_Angeles', '31', 'January 2031', '4:59', '31', 'January 2031', '5:00'],
])(
  'uses the computer own %s time zone for the same advancing epoch',
  (zone, day, month, time, nextDay, nextMonth, nextTime) => {
    withComputerZone(zone, () => {
      const before = authored('', fixedNow);
      const after = authored('', fixedNow + 60_000);
      expect(faceWords(staticPieces(before, 'PR-09'))).toContain(day);
      expect(faceWords(staticPieces(before, 'MX-09'))).toContain(month);
      expect(faceWords(staticPieces(before, 'MX-08'))).toContain(time);
      expect(faceWords(staticPieces(after, 'PR-09'))).toContain(nextDay);
      expect(faceWords(staticPieces(after, 'MX-09'))).toContain(nextMonth);
      expect(faceWords(staticPieces(after, 'MX-08'))).toContain(nextTime);
    });
  },
);

it('draws one supplied person once in the former two-person designs', () => {
  for (const id of ['PR-10', 'MX-11'])
    expect(
      faceWords(staticPieces(authored(), id)).filter((text) => text === 'Unique Person'),
      id,
    ).toHaveLength(1);
});

it('never emits the canvas sample labels or a fixed sample date as runtime words', () => {
  const lib = authored();
  const words = Object.values(lib.on)
    .flat()
    .flatMap((entry) => faceWords(entry[3]));
  for (const sample of [
    '19',
    'December 2026',
    '7:45',
    'Tonight',
    'Speaker',
    'Speakers',
    'Youth Sabha',
    'Youth Sabha · Live',
    'Kirtan · Youth choir',
  ])
    expect(words).not.toContain(sample);
});

it('defaults to the computer clock rather than a build-time date', () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
  try {
    const make = () => buildAuthored30({ acc: 'own', met: 'own' }, supplied(''));
    const expected = () => {
      const date = new Date(Date.now());
      return `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
    };
    expect(faceWords(staticPieces(make(), 'MX-08'))).toContain(expected());
    clock.mockReturnValue(fixedNow + 60_000);
    expect(faceWords(staticPieces(make(), 'MX-08'))).toContain(expected());
  } finally {
    clock.mockRestore();
  }
});

it('omits the complete royal third-line bar when neither person supplied a third line', () => {
  const withThird = authored();
  const without = authored('');
  for (const entry of withThird.more.filter(([id]) => id.startsWith('RP-'))) {
    for (const ph of ['in', 'rest', 'next', 'out']) {
      const state = { ph, cur: 0, t: 0 };
      expect(withThird.draw(true, entry[3], state).length, entry[0]).toBe(
        without.draw(true, entry[3], state).length + 1,
      );
    }
  }
});

describe('a name’s letters', () => {
  it('are the written ones: every conjunct and mark whole', () => {
    expect(nameUnits30('શ્રીજી')).toEqual(['શ્રી', 'જી']);
    expect(nameUnits30('ஸ்ரீ கொடு')).toEqual(['ஸ்ரீ', ' ', 'கொ', 'டு']);
  });
  it('in Hebrew and Arabic are one: they join, and run from the right', () => {
    for (const n of ['أحمد نمونة', 'דוגמה Name']) {
      expect(nameUnits30(n)).toEqual([n]);
      const names = [{ n, r: 'Role', s: '', i: 'N' }];
      const lib = buildAuthored30({ acc: 'own', met: 'own' }, [...names, ...names]);
      const words = Object.values(lib.on)
        .flat()
        .flatMap(([, , , pieces]) => pieces.flatMap((p) => p.faces.map((f) => f.words)))
        .filter((w) => w.length > 0);
      expect(words.length).toBeGreaterThan(5);
      for (const w of words) expect(w.map((one) => one.t)).toEqual([n]);
    }
  });
});
