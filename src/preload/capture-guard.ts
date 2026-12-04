/*
 * The stream's pages are never given a screen, a window, a tab or the computer's sound asked as a device (S28,
 * secfix27; lead 21:47, A; the sound page too, lead 09:06). getUserMedia with chromeMediaSource or chromeMediaSourceId
 * names no device, as the picture page's own getDisplayMedia does, so Main's request rule cannot tell the two apart
 * (program-window.ts); the computer's sound asked alone ends the asking page's renderer before Main is asked (seen on
 * Windows and macOS). This refuses them in each page itself.
 */

/** A function as the guard keeps it: called only through the Reflect.apply it took at the start. */
type Callable = (...args: never[]) => unknown;

/** What the guard uses of the page's global object (a stand-in in the tests). */
export interface CaptureGuardScope {
  // Function-typed members, not methods: the guard takes them off their objects at the start.
  readonly Array: { readonly isArray: (value: unknown) => boolean };
  readonly Object: {
    readonly create: (proto: null) => object;
    readonly keys: (value: object) => string[];
    readonly defineProperty: (target: object, key: string, descriptor: PropertyDescriptor) => object;
  };
  readonly Reflect: {
    readonly apply: (target: Callable, thisArgument: unknown, args: readonly unknown[]) => unknown;
  };
  readonly DOMException: new (message: string, name: string) => Error;
  readonly queueMicrotask: (callback: () => void) => void;
  readonly structuredClone: (value: unknown) => unknown;
  readonly MediaDevices?: { readonly prototype: object };
  readonly Navigator?: { readonly prototype: object };
}

/**
 * Put in the page's own world by the preload before the page's scripts run (contextBridge.executeInMainWorld), so it
 * is serialized: it uses nothing from outside its own body, and its scope is the page's global object.
 *
 * It replaces MediaDevices.prototype.getUserMedia, and navigator.getUserMedia and navigator.webkitGetUserMedia where
 * the page has them, each non-writable and non-configurable. Each copies the ask first (structuredClone, so a getter
 * answers once), into objects with no prototype, so nothing inherited is read. It refuses (NotAllowedError) a copy
 * that names chromeMediaSource or chromeMediaSourceId anywhere, holds a list, or is deeper than any ask of Drashti's
 * (the camera's and the sound's are plain objects, program/camera.ts and program/sound.ts), and passes every other ask
 * on as the copy. The built-ins it uses are taken at the start, so a page that changes them later changes nothing here.
 *
 * Its limit: a script in the page could still reach an untouched getUserMedia through another of the page's frames.
 * On the picture page, Main refuses the page's media while it has one (program-window.ts, S28 2b), and B ends a
 * capture the page's own picture did not ask for; on the sound page, Main refuses every ask that names no device
 * (stream-sound-window.ts). It answers the names it replaced.
 */
export function refuseCapturesAsDevices(scope: CaptureGuardScope = globalThis): string[] {
  const { apply } = scope.Reflect;
  const { create, defineProperty, keys } = scope.Object;
  const { isArray } = scope.Array;
  const clone = scope.structuredClone;
  const later = scope.queueMicrotask;
  const Refusal = scope.DOMException;
  const REFUSED = create(null);
  const DEEPEST = 8;
  const replaced: string[] = [];

  /** The ask as plain objects with no prototype, or REFUSED. */
  const copyOf = (value: unknown, depth: number): unknown => {
    if (typeof value !== 'object' || value === null) return value;
    if (depth > DEEPEST || isArray(value)) return REFUSED;
    const out = create(null) as Record<string, unknown>;
    for (const name of keys(value)) {
      if (name === 'chromeMediaSource' || name === 'chromeMediaSourceId') return REFUSED;
      const inner = copyOf((value as Record<string, unknown>)[name], depth + 1);
      if (inner === REFUSED) return REFUSED;
      out[name] = inner;
    }
    return out;
  };
  const copied = (constraints: unknown): unknown => {
    try {
      return copyOf(clone(constraints), 0);
    } catch {
      return REFUSED;
    }
  };

  const modern = (original: Callable): Callable =>
    async function getUserMedia(this: unknown, constraints?: unknown): Promise<unknown> {
      const copy = copied(constraints);
      if (copy === REFUSED) throw new Refusal('Permission denied', 'NotAllowedError');
      return await apply(original, this, [copy]);
    };
  const legacy = (original: Callable): Callable =>
    function getUserMedia(this: unknown, constraints: unknown, success: unknown, failure: unknown): void {
      const copy = copied(constraints);
      if (copy !== REFUSED) {
        apply(original, this, [copy, success, failure]);
        return;
      }
      const refusal = new Refusal('Permission denied', 'NotAllowedError');
      if (typeof failure === 'function')
        later(() => {
          apply(failure as Callable, undefined, [refusal]);
        });
    };

  const guard = (
    owner: { readonly prototype: object } | undefined,
    name: string,
    wrap: (o: Callable) => Callable,
  ) => {
    if (owner === undefined) return;
    const original = (owner.prototype as Record<string, unknown>)[name];
    if (typeof original !== 'function') return;
    defineProperty(owner.prototype, name, {
      value: wrap(original as Callable),
      writable: false,
      enumerable: true,
      configurable: false,
    });
    replaced.push(`${owner === scope.MediaDevices ? 'MediaDevices' : 'Navigator'}.${name}`);
  };
  guard(scope.MediaDevices, 'getUserMedia', modern);
  guard(scope.Navigator, 'getUserMedia', legacy);
  guard(scope.Navigator, 'webkitGetUserMedia', legacy);
  return replaced;
}
