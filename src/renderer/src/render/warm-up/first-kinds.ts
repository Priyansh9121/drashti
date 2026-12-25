import { handsOff } from './hands-off';

/*
 * A graphics chip builds a program for each kind of drawing the first time it is asked for one (WarmUp.tsx), and every
 * window waits meanwhile, a playing video in the hall with them: up to a second at a time on a computer that had none
 * yet, as an animated timer first went up (alpha.31, traced). The warm-up draws what the hall's own scenes ask for;
 * these are the rest. One tiny drawing of each, on a canvas nobody sees and one at a time, once the opening is over and
 * while nothing is on the screens and nobody is at work in the window. Programs are shared by all the windows, and kept
 * by the system for the next start: all of this takes some 20 s the first time (an M5), and under a second after that.
 *
 * The page draws them, as it draws the shows: a worker's canvas has its colours in another order, and other programs. A
 * worker waits for the chip in the page's place (first-kinds-worker.ts).
 *
 * Each line: the canvas, the ink, then shapes with how they are laid. The canvas: `flat`, with upright boxes, words and
 * pictures alone, and `wide`, the same in a wide display's colours, as a window's own tiles have on one; with a curve on
 * it (multisampled) `fresh`, cleared first, and `kept`, over what is there. An ink's number is how many colours it has.
 * Laid: `O` opaque, `o` see-through, the others as in BLENDS; after it `~` half seen, `c` cut out by a box, `b` with a
 * soft shadow, `e` with a narrow one, `v` more vivid. The list is what a trace named, and
 * tests/e2e/operator-window/first-kinds.strict.ts names what is missing: a line more, and it is made.
 */
const KINDS = [
  // What every show meets first: the window's own buttons after a Next, a lower third, a message.
  'fresh line4 half:o rect:oc',
  'fresh line8 half:o',
  'fresh line16 rect:O',
  'flat line8 rect:O',
  'flat line4 half:o',
  'fresh plain curve:oc',
  'kept line16 rect:O',
  'kept line4 rect:oc',
  'flat plain rect:obc',
  // The animated timers.
  'fresh plain corner:+,a,b curve:+,x,b digits:o half:+,a line:+,a,x,b many:o,b arc:o',
  'fresh picture corner:o,o~ curve:+~,o,o~ half:a,a~ laid:+,+~,a~,u~,m~ edge:+~c put:oc,+~c rect:+~,a~,oc,s~,u~',
  'fresh picture grown:o large:o,o~',
  'fresh wash corner:o,o~ curve:o,o~,+~ half:a,a~',
  'fresh line4 corner:O,o curve:O,a,o,o~ digits:o,o~ half:a,x line:+,O rect:O,o,a',
  'fresh line8 corner:O,o curve:O,o,u,u~ digits:u,u~ half:x line:O,o,o~ rect:O words:u,u~',
  'fresh line16 half:o line:o',
  'fresh round4 curve:o digits:o,o~ half:o rect:o',
  'fresh off4 half:o',
  'fresh turn4 half:o line:+',
  'fresh turn16 line:+,O,o',
  'flat plain digits:a,o,x half:+ words:a',
  'flat picture half:i laid:+ rect:i grown:o large:o soft:o',
  'flat line4 rect:a,m',
  'flat line8 digits:a,o,u,u~ half:x words:o,u,u~',
  'flat line16 half:o rect:o',
  'flat round4 half:m,o rect:a,m',
  'flat round8 half:o rect:o',
  'flat round16 rect:o',
  'flat off4 half:o rect:o,o~',
  'flat off8 half:o rect:o',
  'flat turn16 rect:o',
  'kept plain curve:a,x corner:a digits:a,o half:a line:+,a,x many:o arc:o',
  'kept picture laid:+,+~,x~ rect:+~,a~,d,i,x~',
  'kept line4 corner:O,a,o~ curve:O,a,o,o~,ob digits:o half:o line:O rect:O',
  'kept line8 corner:O,o curve:O,o,u,u~ digits:a,o half:o line:O,a',
  'kept line16 curve:O',
  'kept round4 corner:o curve:o,o~ half:o line:+ rect:o',
  'kept off4 corner:o curve:o half:x line:o rect:o',
  'kept off8 half:o',
  'kept turn4 line:+',
  'kept turn16 half:o line:O,o',
  // Circle of light and Grand watch: light laid over light, and colours that turn round a ring. A frame is laid on a
  // canvas cleared for it, or, where the chip parts it, over what is there: each kind for both.
  'flat plain rect:m',
  'flat picture laid:s,s~ put:+,s,s~',
  'flat line4 half:s words:o digits:o',
  'flat line8 rect:o',
  'flat turn4 arc:+,o,o~ half:o,o~',
  'fresh plain rect:o~,m',
  'fresh picture laid:s,s~,y~ put:s,s~,y~',
  'fresh line4 half:s rect:m',
  'fresh off4 half:s',
  'fresh off16 arc:s half:s',
  'fresh turn4 arc:+,o,o~ half:o~,s~,y',
  // Rangoli: lines and fields drawn in powder, and alight at zero. Thousand diyas: the sky and the steps laid soft.
  'fresh picture line:o',
  'kept picture curve:o line:o',
  'kept off4 many:a~',
  'flat plain rect:a words:+',
  'flat picture grown:o~,+~',
  // Ring of light, and the edge of the glass in Circle of light.
  'fresh turn16 corner:o rect:o',
  'kept picture laid:s,s~ put:s,s~',
  'kept line4 corner:o half:s rect:m',
  'kept off4 half:s',
  'kept turn4 arc:+,o,o~ half:o,o~',
  // What the animated timers come to only later, in their last ten seconds and the four after zero, or drawn smaller: in
  // the window's own pictures, a small hall, and on a page that is slow.
  'fresh picture put:O,d,u,a,x~,m~ laid:u,x~ grown:o~',
  'fresh plain curve:oe',
  'fresh line4 half:o~ rect:x words:o,o~',
  'fresh line8 curve:o~,oc digits:o half:o~ rect:o,x',
  'fresh line16 corner:O curve:O half:o~,a line:oc',
  'fresh round4 corner:o curve:o~ line:+ rect:O words:o,o~',
  'fresh round8 line:+',
  'fresh round16 line:+',
  'fresh off4 curve:o',
  'fresh turn16 corner:O line:+~ rect:a',
  'flat plain half:a words:x',
  'flat picture grown:O large:+~ put:a~,m~',
  'flat line4 half:o~ rect:o~',
  'flat line8 digits:o~ half:o,o~ rect:x words:a,o~',
  'flat line16 rect:O',
  'kept plain curve:ob many:+ words:a',
  'kept picture laid:o,o~ put:+,m~',
  'kept line4 rect:o words:o',
  'kept line8 digits:u,u~ rect:O,o words:a,o',
  'kept off4 corner:+',
  // The operator's other windows, as each first opens.
  'fresh picture laid:l put:l',
  'fresh off4 rect:o',
  'fresh round8 rect:o',
  'fresh plain holes:o',
  'flat picture large:x put:ov',
  'flat line4 half:^',
  'flat round4 half:o~ rect:o~',
  'kept plain half:+',
  'wide line4 half:o',
  'wide line8 rect:o',
  'wide round4 half:o',
];
export const FIRST_KINDS = KINDS.flatMap((line) => {
  const [on = '', ink = '', ...shapes] = line.split(' ');
  return shapes.flatMap((one) => {
    const [shape = '', laid = ''] = one.split(':');
    return laid.split(',').map((how) => ({ on, ink, shape, how }));
  });
});

const SIDE = 256;
const BLENDS: Record<string, GlobalCompositeOperation> = {
  O: 'source-over',
  o: 'source-over',
  '+': 'lighter',
  a: 'source-atop',
  u: 'destination-over',
  x: 'destination-out',
  m: 'multiply',
  s: 'screen',
  y: 'overlay',
  i: 'source-in',
  d: 'destination-in',
  l: 'lighten',
  '^': 'xor',
};
type Pen = CanvasRenderingContext2D;

function sheet(colorSpace: PredefinedColorSpace = 'srgb', alpha = true): Pen | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  return canvas.getContext('2d', { colorSpace, alpha });
}
/** Two that are kept while they are made: a picture to lay, and what is there already for `kept`. */
let picture: Pen | null = null;
let there: Pen | null = null;

/**
 * An ink by its name: a plain one, the picture, or so many colours along a line,
 * round a middle (`off`: beside it) or turning.
 */
function inkOf(ctx: Pen, name: string, opaque: boolean): string | CanvasGradient | CanvasPattern {
  if (name === 'plain') return '#c84';
  if (name === 'picture' || name === 'wash')
    return (picture && ctx.createPattern(picture.canvas, 'repeat')) ?? '#c84';
  const way = name.replace(/\d+$/u, '');
  const last = Number(name.slice(way.length)) - 1;
  const ink =
    way === 'line'
      ? ctx.createLinearGradient(0, 0, 60, 90)
      : way === 'turn'
        ? ctx.createConicGradient(0, 50, 50)
        : ctx.createRadialGradient(way === 'off' ? 40 : 50, 50, way === 'off' ? 5 : 0, 50, 50, 60);
  for (let i = 0; i <= last; i++)
    ink.addColorStop(
      i / last,
      `rgba(${String(200 - 9 * i)}, 120, ${String(9 * i)}, ${opaque ? '1' : String(1 - i / (2 * last))})`,
    );
  return ink;
}

/** A large shape of many curves, larger than the canvas. */
function rosette(ctx: Pen): void {
  ctx.beginPath();
  for (let i = 0; i < 90; i++)
    ctx.quadraticCurveTo(
      128 + 300 * Math.cos(i),
      128 + 300 * Math.sin(i),
      128 + 60 * Math.cos(i + 0.5),
      128 + 60 * Math.sin(i + 0.5),
    );
}

const SHAPES: Record<string, (ctx: Pen, picture?: HTMLCanvasElement) => void> = {
  rect: (ctx) => {
    ctx.fillRect(10, 10, 80, 60);
  },
  half: (ctx) => {
    ctx.fillRect(10.5, 10.5, 80, 60);
  },
  corner: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(90, 30);
    ctx.lineTo(50, 90);
    ctx.fill();
  },
  curve: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.bezierCurveTo(60, 90, 90, -20, 100, 90);
    ctx.quadraticCurveTo(70, 40, 30, 95);
    ctx.fill();
  },
  many: (ctx) => {
    rosette(ctx);
    ctx.fill();
  },
  holes: (ctx) => {
    rosette(ctx);
    ctx.fill('evenodd');
  },
  arc: (ctx) => {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(60, 60, 40, 0, 4);
    ctx.stroke();
  },
  line: (ctx) => {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.bezierCurveTo(60, 90, 90, -20, 100, 90);
    ctx.stroke();
  },
  words: (ctx) => {
    ctx.font = '800 40px "Noto Sans"';
    ctx.fillText('123', 10, 60);
  },
  digits: (ctx) => {
    ctx.font = '800 200px "Noto Sans"';
    ctx.fillText('5', 10, 160);
  },
  laid: (ctx, picture) => {
    if (picture) ctx.drawImage(picture, 10.5, 10.5);
  },
  // Over the edge of what is cut out, and just past it.
  edge: (ctx, picture) => {
    for (let x = 20.4; picture && x < 22; x += 0.2) ctx.drawImage(picture, x, 10.5);
  },
  put: (ctx, picture) => {
    if (picture) ctx.drawImage(picture, 10, 10);
  },
  grown: (ctx, picture) => {
    ctx.imageSmoothingQuality = 'high';
    if (picture) ctx.drawImage(picture, 10, 10, 400, 400);
  },
  large: (ctx, picture) => {
    ctx.imageSmoothingQuality = 'high';
    if (picture) ctx.drawImage(picture, 10.5, 10.5, 400, 400);
  },
  soft: (ctx, picture) => {
    ctx.filter = 'blur(12px)';
    if (picture) ctx.drawImage(picture, 0, 0);
  },
};

/** Draws one of them; the picture that comes back is there once the chip has drawn it. */
async function drawFirstKind({
  on,
  ink,
  shape,
  how,
}: (typeof FIRST_KINDS)[number]): Promise<ImageBitmap | null> {
  if (!picture) {
    picture = sheet();
    if (picture) picture.fillStyle = '#8a5a2a';
    picture?.fillRect(8, 8, 200, 200);
  }
  if (on === 'kept' && !there) {
    there = sheet();
    if (there) {
      SHAPES['curve']?.(there);
      (await createImageBitmap(there.canvas)).close();
    }
  }
  const ctx = on === 'kept' ? there : sheet(on === 'wide' ? 'display-p3' : 'srgb');
  if (!ctx) return null;
  ctx.save();
  if (on === 'fresh') ctx.clearRect(0, 0, SIDE, SIDE);
  if (on === 'fresh' || on === 'kept') SHAPES['curve']?.(ctx);
  // A pen that has laid a gradient lays the picture with its fine grain too (dither): a kind of its own.
  if (ink === 'wash') {
    ctx.fillStyle = inkOf(ctx, 'line4', true);
    ctx.fillRect(0, 0, 4, 4);
  }
  if (how.includes('c')) {
    ctx.beginPath();
    // Under a pixel: of a wider one the chip would lay a smaller box, and cut out nothing.
    ctx.rect(20.3, 20.3, 0.5, 40);
    ctx.clip();
  }
  if (how.includes('~')) ctx.globalAlpha = 0.5;
  if (how.includes('v')) ctx.filter = 'saturate(1.2)';
  if (/[be]/u.test(how)) {
    ctx.shadowBlur = how.includes('b') ? 24 : 4;
    ctx.shadowColor = '#000';
  }
  ctx.globalCompositeOperation = BLENDS[how.charAt(0)] ?? 'source-over';
  ctx.fillStyle = ctx.strokeStyle = inkOf(ctx, ink, how.startsWith('O'));
  const card = ink === 'picture' && how === 'O' ? sheet('srgb', false) : null;
  card?.fillRect(0, 0, SIDE, SIDE);
  SHAPES[shape]?.(ctx, (card ?? picture)?.canvas);
  ctx.restore();
  return createImageBitmap(ctx.canvas);
}

/** A press waits for the one on its way: at the start, when most are left, nobody is to have pressed for so long. */
const AT_START_MS = 10_000;
/** How many of them are made, by this window. */
let through = 0;
/** For a trace, and its test: all of them are made. */
export const FIRST_KINDS_MARK = 'drashti-first-kinds';

/** Makes the ones that are left, one at a time; what comes back ends it at once, and it goes on from there another time. */
export function makeFirstKinds(): () => void {
  if (through >= FIRST_KINDS.length || typeof Worker === 'undefined') return () => undefined;
  const worker = new Worker(new URL('./first-kinds-worker.ts', import.meta.url), { type: 'module' });
  let on = true;
  const stop = () => {
    on = false;
    worker.terminate();
    picture = there = null;
  };
  const next = async () => {
    await handsOff(AT_START_MS);
    const kind = FIRST_KINDS[through];
    const drawn = on && kind ? await drawFirstKind(kind) : null;
    if (on && drawn) worker.postMessage(drawn, [drawn]);
    else drawn?.close();
  };
  worker.onmessage = () => {
    if (++through < FIRST_KINDS.length) next().catch(stop);
    else {
      stop();
      performance.mark(FIRST_KINDS_MARK);
    }
  };
  next().catch(stop);
  return stop;
}
