import { HALL_DEPTHS, HALL_MOVES, type HallMove } from '../../../src/shared/slides/hall-moves';
import { createHallMoveScene } from '../../../src/renderer/src/render/transition/hall-moves';

/*
 * The page side of hall-moves-probe.spec.ts, bundled from the app's own source and run in a private, sandboxed, hidden
 * window: every change of "Water, glass and light", and the doors and the passage under Depth, at two operator sizes.
 * Real shader compilation and draws with GL_NO_ERROR, the old slide whole at the press, equal hashes for a repeated
 * moment and different ones for another, exactly the next slide at the end, a real context loss that is said at once,
 * and no frame requested by an effect that only seeks. Canvas bytes only: this is not proof of the app or its speed.
 */

export interface ProbePoint {
  ok: boolean;
  hash: string;
  /** How far its worst byte is from the old slide's and from the next one's, 0 to 255. */
  fromOld: number;
  fromNext: number;
  error: number;
}
export interface ProbeRow {
  kind: HallMove;
  size: { width: number; height: number };
  start: ProbePoint;
  first: ProbePoint;
  other: ProbePoint;
  repeated: ProbePoint;
  end: ProbePoint;
}
export interface ProbeResult {
  rows: ProbeRow[];
  /** After a real loss, at each size: whether the context was lost, and whether a draw then said no. */
  losses: { lost: boolean; refused: boolean }[];
  raf: number;
  renderer: string;
}

declare global {
  interface Window {
    runHallProbe?: () => Promise<ProbeResult>;
  }
}

/** A slide of two colours with light bars on it, as words lie on a picture. */
function slide(width: number, height: number, top: string, foot: string, from: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('No 2D context');
  pen.fillStyle = top;
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = foot;
  pen.fillRect(0, height / 2, width, height / 2);
  pen.fillStyle = '#f4ead0';
  for (const row of [0.3, 0.45, 0.6])
    pen.fillRect(Math.round(width * from), Math.round(height * row), Math.round(width / 2), 24);
  return canvas;
}

window.runHallProbe = async () => {
  const old = window.requestAnimationFrame.bind(window);
  let raf = 0;
  window.requestAnimationFrame = () => {
    raf++;
    throw new Error('A seek-only effect requested its own frame');
  };
  const rows: ProbeRow[] = [];
  const losses: ProbeResult['losses'] = [];
  let renderer = '';
  try {
    for (const size of [
      { width: 1024, height: 645 },
      { width: 1280, height: 720 },
    ]) {
      const { width, height } = size;
      const scene = createHallMoveScene(document, width, height, '');
      const outgoing = slide(width, height, '#26304a', '#5a3038', 0.1);
      const incoming = slide(width, height, '#3a6c96', '#45662e', 0.4);
      const paper = document.createElement('canvas');
      paper.width = width;
      paper.height = height;
      const pen = paper.getContext('2d', { willReadFrequently: true });
      if (!pen) throw new Error('No 2D context');
      const read = (image: CanvasImageSource) => {
        pen.clearRect(0, 0, width, height);
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, width, height).data;
      };
      const before = read(outgoing),
        after = read(incoming);
      let drawn: HTMLCanvasElement | null = null;
      const paint = (kind: HallMove, clock: number): ProbePoint => {
        drawn = scene.draw(kind, clock, outgoing, incoming, width, height);
        const error = drawn?.getContext('webgl2')?.getError() ?? -1;
        let hash = 2166136261,
          fromOld = 0,
          fromNext = 0;
        if (drawn)
          read(drawn).forEach((byte, i) => {
            hash = Math.imul(hash ^ byte, 16777619) >>> 0;
            fromOld = Math.max(fromOld, Math.abs(byte - (before[i] ?? 0)));
            fromNext = Math.max(fromNext, Math.abs(byte - (after[i] ?? 0)));
          });
        return { ok: drawn !== null, hash: hash.toString(16), fromOld, fromNext, error };
      };
      for (const { kind } of [...HALL_MOVES, ...HALL_DEPTHS])
        rows.push({
          kind,
          size,
          start: paint(kind, 0),
          first: paint(kind, 0.6),
          other: paint(kind, 0.8),
          repeated: paint(kind, 0.6),
          end: paint(kind, 2),
        });
      const context = (drawn as HTMLCanvasElement | null)?.getContext('webgl2');
      if (!context) throw new Error('No WebGL2 context');
      const info = context.getExtension('WEBGL_debug_renderer_info');
      renderer ||= String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
      const loss = context.getExtension('WEBGL_lose_context');
      if (!loss) throw new Error('Cannot exercise an actual context loss');
      const lost = new Promise<void>((resolve) => {
        context.canvas.addEventListener(
          'webglcontextlost',
          () => {
            resolve();
          },
          { once: true },
        );
      });
      loss.loseContext();
      await lost;
      losses.push({
        lost: context.isContextLost(),
        refused: scene.draw('liquid', 0.6, outgoing, incoming, width, height) === null,
      });
      scene.dispose();
      scene.dispose();
    }
  } finally {
    window.requestAnimationFrame = old;
  }
  return { rows, losses, raf, renderer };
};
