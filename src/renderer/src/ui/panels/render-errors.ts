import { renderErrorReport, type RenderErrorReport } from '../../../../shared/help/render-errors';

/*
 * React's error handlers for a window's root (Session 23): every render error
 * goes to the window's console and, from Drashti's own windows, to the main
 * process's log. Without them React only left the page empty, and nothing
 * outside the window knew. One the GPU warm-up's own boundary caught is said to
 * be the warm-up's (Session 57): that warm-up ended there and the page draws the
 * show, so Main reloads nothing for it. Nor for a timer's animation that failed
 * (alpha.31): the page draws the time without its picture, and only says so.
 */

/** How this window says that an animated timer could not be drawn: as its caught errors, once it has a root. */
let animationFailed = (show: string, error: unknown): void => {
  console.error(`The animated timer ${show} could not be drawn`, error);
};
export function reportAnimation(show: string, error: unknown): void {
  animationFailed(show, error);
}

/** Whether the boundary that caught an error says it is the GPU warm-up's (render/warm-up/WarmUpBoundary.tsx). */
const warmUps = (boundary: unknown): boolean =>
  typeof boundary === 'object' && boundary !== null && 'warmUp' in boundary && boundary.warmUp === true;

export function reportRenderError(
  where: string,
  kind: 'caught' | 'uncaught',
  send?: (report: RenderErrorReport) => Promise<unknown>,
): (error: unknown, info: { componentStack?: string | undefined; errorBoundary?: unknown }) => void {
  if (kind === 'caught')
    animationFailed = (show, error) => {
      console.error(`Render error in the ${where} (animation): ${show}`, error);
      const report = renderErrorReport(where, 'animation', error);
      void send?.({ ...report, message: `${show}: ${report.message}` }).catch(() => undefined);
    };
  return (error, info) => {
    const as = kind === 'caught' && warmUps(info.errorBoundary) ? 'warm-up' : kind;
    console.error(`Render error in the ${where} (${as})`, error);
    void send?.(renderErrorReport(where, as, error, info.componentStack)).catch(() => undefined);
  };
}
