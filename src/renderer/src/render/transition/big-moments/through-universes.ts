import type { OutputEffectBackend } from './output-effect-session';
import { unit } from '../../timer-shows/kit';
import { drawUniverses, takeSlide } from '../../timer-shows/universes/universes-gl';
import { throughUniverses } from './through-universes-way';

/** The worlds are drawn at most this large and shown at the screen's size; a slide at rest is the slide itself. */
const PIXELS = 1920 * 1080;
const USUAL_MS = 2800;

/** Made only through the existing Max admission session, as the other Big moments are; the worlds are ready by then. */
export function createThroughUniversesBackend(canvas: HTMLCanvasElement): OutputEffectBackend {
  const pen = canvas.getContext('2d', { alpha: true });
  if (!pen) throw new Error('Through the universes: no surface');
  /** The point of light that the new slide is, from afar. */
  const shine = (width: number, height: number, much: number) => {
    const light = pen.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, height * 0.24);
    light.addColorStop(0, 'rgba(255, 246, 222, 1)');
    light.addColorStop(0.05, 'rgba(255, 226, 164, 0.72)');
    light.addColorStop(0.2, 'rgba(255, 186, 92, 0.2)');
    light.addColorStop(1, 'rgba(255, 150, 60, 0)');
    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = much;
    pen.fillStyle = light;
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = 'source-over';
  };
  let taken: CanvasImageSource | null = null;
  return {
    draw(kind, frame) {
      const { incoming, outgoing, reuseSnapshot } = frame;
      if (kind !== 'universes' || !incoming || !outgoing || pen.isContextLost()) return false;
      if (reuseSnapshot) return true;
      const { width, height } = frame.size;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (taken !== outgoing) takeSlide((taken = outgoing), width, height);
      const { view, seen, slide, sharp, size, at, lean, point } = throughUniverses(
        unit(frame.progress),
        frame.durationMs ?? USUAL_MS,
        width / height,
      );
      pen.globalAlpha = 1;
      pen.clearRect(0, 0, width, height);
      if (view) {
        const small = Math.min(1, Math.sqrt(PIXELS / (width * height)));
        const w = Math.max(1, Math.round(width * small));
        const h = Math.max(1, Math.round(height * small));
        const worlds = drawUniverses(w, h, view);
        // Lost while it drew: say so now, for the Fade.
        if (!worlds) return false;
        pen.globalAlpha = seen;
        pen.drawImage(worlds, 0, 0, w, h, 0, 0, width, height);
      }
      if (sharp > 0) {
        pen.globalAlpha = sharp;
        // Far smaller than it is, it is read from a smaller copy of itself, or it would glitter.
        pen.imageSmoothingQuality = size < 1 ? 'medium' : 'low';
        pen.translate(width / 2 + at[0] * height, height / 2 - at[1] * height);
        pen.rotate(lean);
        pen.scale(size, size);
        pen.drawImage(slide === 'old' ? outgoing : incoming, -width / 2, -height / 2, width, height);
        pen.resetTransform();
      }
      if (point > 0) shine(width, height, point);
      pen.globalAlpha = 1;
      return true;
    },
    dispose() {
      takeSlide(null);
      canvas.width = canvas.height = 0;
    },
  };
}
