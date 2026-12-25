import type { DeviceOp } from '../../../shared/phones/network-api';

/*
 * The requests that make a phone a mirror of the operator window (Session 54, D5; docs/api.md): the keys the
 * window answers, the media, the lower thirds and the audio playlists, read and put up by id; a lower third taken
 * off; a timer alone on the screens; the stage message; and Back 15 s and Forward 15 s (Session 55, Part
 * 12: the props, the masks and the idle rotation went). Made by server.ts's own `route`, so each is checked as every
 * other request is (a Remote's token, its kind, Simple Mode in the main process). None shares a path with a request
 * before it.
 */

type MakeRoute<R> = (
  method: 'GET' | 'POST',
  path: string,
  op: DeviceOp,
  args?: (body: Record<string, unknown>, params: Record<string, string>) => unknown,
) => R;

export function mirrorRoutes<R>(route: MakeRoute<R>): R[] {
  const command = (type: string) => () => ({ type });
  return [
    route('GET', '/api/v1/keys', 'keys'),
    route('GET', '/api/v1/media', 'media', (q) => ({
      offset: q['offset'],
      limit: q['limit'],
      query: q['q'],
      ...(q['kind'] === undefined ? {} : { kind: q['kind'] }),
    })),
    route('POST', '/api/v1/media/:id/show', 'media.show', (_b, p) => ({ mediaId: p['id'] })),
    route('GET', '/api/v1/lower-thirds', 'lowerThirds'),
    route('POST', '/api/v1/lower-thirds/:id/show', 'lowerThird.show', (_b, p) => ({ lowerThirdId: p['id'] })),
    route('POST', '/api/v1/lower-thirds/hide', 'command', command('hideLowerThird')),
    route('GET', '/api/v1/music', 'music'),
    // A timer for the audience (Session 55, Part 15), in its own look; hide takes it off. (Before, show put the timer
    // up alone in the slide's place: the engine's showTimer command still does.)
    route('POST', '/api/v1/timers/:id/show', 'command', (_b, p) => ({
      type: 'showAudienceTimer',
      timerId: p['id'],
    })),
    route('POST', '/api/v1/timers/hide', 'command', command('hideAudienceTimer')),
    // With its own size and a flash since Session 55 (both left out: the standard size, no flash), and its box's and
    // words' colours since 24 Nov 2026 (left out: amber and black).
    route('POST', '/api/v1/stage-message', 'command', (b) => ({
      type: 'setStageMessage',
      text: b['text'],
      size: b['size'],
      flash: b['flash'],
      boxColor: b['boxColor'],
      textColor: b['textColor'],
    })),
    route('POST', '/api/v1/stage-message/clear', 'command', command('clearStageMessage')),
    route('POST', '/api/v1/skip', 'command', (b) => ({ type: 'skip', layer: b['layer'], jump: b['jump'] })),
  ];
}
