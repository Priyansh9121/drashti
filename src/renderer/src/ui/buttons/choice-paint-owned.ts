interface ChoiceSurface30 {
  documentElement?: { dataset?: DOMStringMap };
  body?: { matches?: (selector: string) => boolean };
}

/**
 * Whether this window's chosen tab, mode or choice is painted by the one pill (ConsoleChoicePill.tsx). Apart from it:
 * every page with a field asks this (Field.tsx), and few draw a pill.
 */
export function consoleChoicePaintOwned30(
  surface: ChoiceSurface30 = typeof document === 'undefined' ? {} : document,
): boolean {
  const root = surface.documentElement,
    body = surface.body;
  if (!root?.dataset || typeof body?.matches !== 'function') return false;
  return (
    root.dataset['arrangement'] === 'console' &&
    body.matches('.operator,.editor,[data-console-private30]') &&
    !body.matches('.output,.web,.program')
  );
}
