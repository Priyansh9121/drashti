import { describe, expect, it, vi } from 'vitest';
import { enterFullScreen } from './full-screen';

describe('the stage display’s Full screen button (alpha.27, a-hidden23; review11’s N59)', () => {
  it('lets go of the focus when full screen is refused, so it steps aside again', async () => {
    const blur = vi.fn();
    const refused = vi.fn(() => Promise.reject(new Error('Full screen refused')));
    await enterFullScreen({ blur }, { requestFullscreen: refused });
    expect(refused).toHaveBeenCalledTimes(1);
    expect(blur).toHaveBeenCalledTimes(1);
  });

  it('keeps it when full screen comes (the button goes with it)', async () => {
    const blur = vi.fn();
    const granted = vi.fn(() => Promise.resolve());
    await enterFullScreen({ blur }, { requestFullscreen: granted });
    expect(granted).toHaveBeenCalledTimes(1);
    expect(blur).not.toHaveBeenCalled();
  });
});
