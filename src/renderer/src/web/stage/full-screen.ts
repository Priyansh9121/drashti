/**
 * Full screen for the stage display's page, from its Full screen button (alpha.27, a-hidden23; review11's N59). Any
 * focus keeps that button in sight, and a press gives it the focus: once full screen, the button goes; refused (a kiosk
 * or an embedded browser, a TV browser with a pointer remote), the button lets go of the focus, so it steps aside again
 * after its few seconds rather than staying over the clock.
 */
export function enterFullScreen(
  button: Pick<HTMLElement, 'blur'>,
  page: Pick<Element, 'requestFullscreen'>,
): Promise<void> {
  return page.requestFullscreen().catch(() => {
    button.blur();
  });
}
