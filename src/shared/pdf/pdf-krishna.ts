/*
 * The shapes of KrishnaUni, the Gujarati font most mandirs write with. A PDF made with it does not say which letters its
 * joined shapes are, or names a sign of the old Krishna font for them. So a shape is known by its own outline, which the
 * PDF carries. Every one here was read from printed pages, and those pages were set beside their print, letter by letter.
 * One that is not here is not known, and its line stays as it is printed.
 */
const SHAPES = new Map(
  `1gf6wl8=ં rbwgr3=ં 1mnfgs6=ક્ ydtlqb=ક્ત 1rgmdzg=ક્ષ 1pvukuo=ખ xa23z7=ખ્ 40ue9l=ગ kwxrzo=ઘ vg28bs=ઘ્ન 17ucoef=ચ
  g1wd69=ચ્ચ vha8q=જ 15ohp6v=જા v69dzq=જી 1y839qi=જ્ hymbs3=જ્ઞ xxvyd2=ઝ 10xuekv=ટ k74mac=ઠ 1grec5c=ડ 2eta5t=ણ
  1xjquq4=ત w3iss6=ત્ 1ex2tge=ત્ત 115j4y8=ત્ર 1u0y5ld=થ 13jq6im=થ્ 18rzg9r=દ 1lhkygh=દ્દ 1ph7ocr=દ્ધ zmta36=દ્ર
  m9h2wy=દ્વ 17ys86y=ધ્ 1uppbbz=ન્ 1afr17k=પ 1vgzbj8=પ્ર x00rht=બ ir7oht=બ્ર 1lrhzzn=ભ ynlkyi=મ u04bl9=ર a2o30u=રુ
  si26go=રૂ ctzzma=ર્ 2wc3sm=ર્ f8xq1f=ર્ે 43fbe3=લ 1t9a1s4=લ્ 1sep0ba=લ્લ xf9ptb=વૃ hani8l=વ્ 1xmjt2j=શ
  atws29=શ્ન 1bur5j9=શ્લ 1im0k5e=શ્વ qr7zle=ષ 187otn5=સ 1d6y8m1=સ્ j2r29r=સ્ન 1s8c5br=હ v4awto=હ્મ 1wgfcdt=હ્ય
  6dichk=િ yybnvw=િ z2g518=ી 5m98bn=ીં 11mfzhn=ુ 1vr2nur=ુ 1soj4jx=ે 5actnd=ે 6cn99d=ૈ 1a148a2=! 11ff6bi=(
  10dvtxe=) 1i6gl72=, dm1x4z=- 1b30b31=. vwozi=2 v6c7km=: owptnv=? g2sg3z=A 1sf0wv1=S 1v8glcy=_ vvrcqv=a 1yo12x6=d
  aao36o=e s3rym3=h 11f50z8=i 1q6l4xs=n 22xw50=o 1smazaa=r 1fo6muw=s 18linr6=t`
    .split(/\s+/u)
    .map((shape) => shape.split('=') as [string, string]),
);

/** More than the letters of a font have: a file that is made to hold up the reading ends there. */
const MOST_NUMBERS = 1_000_000;

/**
 * What each letter of a TrueType font is, by its outline: the letters it is read as, or nothing where it is not known. A
 * font has the same outline for a letter in every part of it that a PDF carries, whatever the part calls it.
 */
export function krishnaReader(
  font: Uint8Array,
  shapes: Pick<typeof SHAPES, 'get'> = SHAPES,
): (letter: string) => string | undefined {
  const at = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const table = (name: string): number => {
    for (let entry = 12; entry < 12 + at.getUint16(4) * 16; entry += 16)
      if (String.fromCharCode(...font.subarray(entry, entry + 4)) === name) return at.getUint32(entry + 8);
    throw new Error(`no ${name}`);
  };
  /** A letter's place among the shapes, by the font's own list: runs of letters, each with an end, a start and a step. */
  const shapeOf = (letter: string): number => {
    const code = letter.charCodeAt(0);
    const cmap = table('cmap');
    for (let n = 0; n < at.getUint16(cmap + 2); n += 1) {
      const list = cmap + at.getUint32(cmap + 8 + n * 8);
      if (at.getUint16(list) !== 4) continue;
      const wide = at.getUint16(list + 6);
      let run = list + 14;
      while (run < list + 14 + wide && at.getUint16(run) < code) run += 2;
      const start = run + wide + 2;
      const [first, step, away] = [0, wide, wide * 2].map((on) => at.getUint16(start + on)) as [
        number,
        number,
        number,
      ];
      if (first > code) continue;
      const own = away ? at.getUint16(start + wide * 2 + away + (code - first) * 2) : code;
      if (own) return (own + step) % 65536;
    }
    throw new Error('no shape');
  };
  /** Gives on each number of an outline; one that is made of others gives on theirs, each with its place. */
  const outline = (shape: number, give: (number: number) => void) => {
    const [glyf, loca] = [table('glyf'), table('loca')];
    const long = at.getInt16(table('head') + 50) === 1;
    const place = (n: number) => (long ? at.getUint32(loca + n * 4) : at.getUint16(loca + n * 2) * 2);
    if (place(shape) === place(shape + 1)) return;
    let next = glyf + place(shape) + 10;
    const parts = at.getInt16(next - 10);
    give(parts);
    if (parts < 0) {
      let more = true;
      while (more) {
        const flags = at.getUint16(next);
        outline(at.getUint16(next + 2), give);
        next += 4;
        const moved = (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0);
        for (const end = next + moved; next < end; next += 1) give(at.getUint8(next));
        more = (flags & 32) !== 0;
      }
      return;
    }
    let points = 0;
    for (let n = 0; n < parts; n += 1, next += 2) give((points = at.getUint16(next) + 1));
    next += 2 + at.getUint16(next);
    const flags: number[] = [];
    while (flags.length < points) {
      const flag = at.getUint8(next++);
      const times = flag & 8 ? at.getUint8(next++) + 1 : 1;
      for (let n = 0; n < times; n += 1) flags.push(flag);
    }
    for (const flag of flags) give(flag & 1);
    for (const [short, same] of [
      [2, 16],
      [4, 32],
    ] as const)
      for (const flag of flags) {
        if (flag & short) give(at.getUint8(next++) * (flag & same ? 1 : -1));
        else if (flag & same) give(0);
        else give(at.getInt16((next += 2) - 2));
      }
  };
  const known = new Map<string, string | undefined>();
  let numbers = 0;
  return (letter) => {
    if (known.has(letter)) return known.get(letter);
    let name = 0x811c9dc5;
    try {
      outline(shapeOf(letter), (number) => {
        if ((numbers += 1) > MOST_NUMBERS) throw new Error('too many');
        name = Math.imul(name ^ (number & 0xffff), 0x01000193) >>> 0;
      });
    } catch {
      name = 0;
    }
    const letters = shapes.get(name.toString(36));
    known.set(letter, letters);
    return letters;
  };
}
