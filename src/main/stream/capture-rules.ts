import type { Session, WebFrameMain } from 'electron';

/*
 * The default session's requests for a screen's picture (getDisplayMedia; Session 48). Until then every
 * one was refused, as Electron does with no handler. Now a page is given exactly what the main process
 * decides for that frame (`grant`): the stream's picture, to the window for Zoom (./zoom-window.ts). Everything
 * else is still refused: no page ever chooses what it captures, and nothing ever captures a display, another
 * app's window (Show a Window…, which also asked here, was removed after alpha.25) or the sound.
 */
export function applyCaptureRules(
  session: Pick<Session, 'setDisplayMediaRequestHandler'>,
  rules: {
    grant(frame: WebFrameMain | null): WebFrameMain | null;
    log?(line: string): void;
  },
): void {
  session.setDisplayMediaRequestHandler((request, callback) => {
    const frame: WebFrameMain | null = request.frame;
    const grant = rules.grant(frame);
    rules.log?.(`Capture ${grant ? 'granted' : 'refused'} for ${frame?.url ?? 'no frame'}`);
    callback(grant ? { video: grant } : {});
  });
}
