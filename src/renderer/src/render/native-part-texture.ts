import { MEDIA_SCHEME, MEDIA_ID_PATTERN, DISPLAY_KEY_PATTERN } from '../../../shared/media';
import type { Size } from '../../../shared/scaling';

const svgNS = 'http://www.w3.org/2000/svg';
const htmlNS = 'http://www.w3.org/1999/xhtml';
const urls = /url\(\s*(['"]?)(.*?)\1\s*\)/gu;
const blocked = new Set(['script', 'style', 'link', 'iframe', 'object', 'embed', 'video', 'audio', 'canvas']);

/** Only resources already admitted by this document may be embedded. No remote fetch, credentials or new file API. */
export function nativeTextureResourceAllowed(value: string, base: string): boolean {
  if (/^data:(?:image\/|font\/|application\/(?:font|octet-stream))/iu.test(value)) return true;
  const url = new URL(value, base),
    source = new URL(base);
  if (url.username || url.password) return false;
  if (url.protocol === 'blob:') return url.origin === source.origin;
  if (url.protocol === 'file:')
    return (
      source.protocol === 'file:' &&
      url.href.startsWith(new URL('.', source).href) &&
      !/%2f|%5c/iu.test(url.pathname)
    );
  return (
    url.protocol === source.protocol &&
    url.origin === source.origin &&
    ['http:', 'https:', 'drashti:'].includes(url.protocol)
  );
}

/** Only a decoded image already on the slide may use Main's contained library-image protocol. */
export function nativeTextureImageAllowed(value: string): boolean {
  if (/%|\\|(?:^|\/)\.\.(?:\/|$)/u.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== `${MEDIA_SCHEME}:` || url.username || url.password || url.port || url.hash)
    return false;
  if ([...url.searchParams].some(([key, value]) => key !== 'try' || !/^\d{1,8}$/u.test(value))) return false;
  const parts = url.pathname.split('/');
  if (!MEDIA_ID_PATTERN.test(parts[1] ?? '')) return false;
  if (url.hostname === 'display') return parts.length === 3 && DISPLAY_KEY_PATTERN.test(parts[2] ?? '');
  if (url.hostname === 'sharp') {
    const step = Number(parts[2]);
    return (
      parts.length === 3 && /^\d{1,3}$/u.test(parts[2] ?? '') && step >= 5 && step <= 100 && step % 5 === 0
    );
  }
  return parts.length === 2 && ['media', 'blur', 'opening'].includes(url.hostname);
}

/** Native HTML/CSS shaping is rasterized by Chromium, never reimplemented as canvas text or font outlines. */
export async function nativePartTexture(
  roots: readonly HTMLElement[],
  size: Size,
  signal: AbortSignal,
  backgroundOnly = false,
  resolution = 1,
): Promise<HTMLCanvasElement> {
  const doc = roots[0]?.ownerDocument ?? (typeof document === 'undefined' ? undefined : document);
  if (
    !doc?.defaultView ||
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width <= 0 ||
    size.height <= 0
  )
    throw new Error('Native part geometry is unavailable');
  const view = doc.defaultView;
  const rasterScale30 = Number.isFinite(resolution) && resolution > 0 ? resolution : 1;
  const resources = new Map<string, Promise<string>>();
  const resource = (value: string, base = doc.baseURI): Promise<string> => {
    if (value.startsWith('#') || value.startsWith('data:')) {
      if (!value.startsWith('#') && !nativeTextureResourceAllowed(value, base))
        return Promise.reject(new Error('Unsupported native part resource'));
      return Promise.resolve(value);
    }
    const url = new URL(value, base).href;
    const sameDocument = new URL(url),
      page = new URL(doc.baseURI);
    sameDocument.hash = '';
    page.hash = '';
    if (new URL(url).hash && sameDocument.href === page.href) return Promise.resolve(new URL(url).hash);
    if (!nativeTextureResourceAllowed(url, doc.baseURI))
      return Promise.reject(new Error('Native part resource is not local to its document'));
    let result = resources.get(url);
    if (!result) {
      result = view
        .fetch(url, {
          credentials: 'omit',
          mode: 'same-origin',
          redirect: 'error',
          signal,
        })
        .then(async (response) => {
          if (!response.ok) throw new Error('Native part resource could not be read');
          const blob = await response.blob();
          return await new Promise<string>((resolve, reject) => {
            const reader = new view.FileReader();
            reader.onload = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Native part resource has no data'));
            reader.onerror = () => reject(reader.error ?? new Error('Native part resource read failed'));
            reader.readAsDataURL(blob);
          });
        });
      resources.set(url, result);
    }
    return result;
  };
  const embed = async (value: string, base?: string) => {
    let next = value;
    for (const match of value.matchAll(urls)) {
      const raw = match[2];
      if (!raw) continue;
      next = next.replace(match[0], `url("${await resource(raw, base)}")`);
    }
    return next;
  };
  await doc.fonts.ready;
  signal.throwIfAborted();
  const fonts = new Set<string>();
  const copy = async (node: Element): Promise<Element> => {
    if (blocked.has(node.localName)) throw new Error('Native part contains a live surface');
    const clone = node.cloneNode(false) as HTMLElement | SVGElement;
    for (const attribute of [...clone.attributes])
      if (/^on/iu.test(attribute.name) || ['srcset', 'href', 'xlink:href'].includes(attribute.name))
        clone.removeAttribute(attribute.name);
    const computed = view.getComputedStyle(node);
    for (const property of computed) {
      if (property.startsWith('--')) continue;
      const value = computed.getPropertyValue(property);
      clone.style.setProperty(property, value.includes('url(') ? await embed(value) : value);
    }
    for (const family of computed.fontFamily.split(','))
      fonts.add(
        family
          .trim()
          .replace(/^["']|["']$/gu, '')
          .toLowerCase(),
      );
    clone.style.setProperty('animation', 'none');
    clone.style.setProperty('transition', 'none');
    if (node.localName === 'img') {
      const image = node as HTMLImageElement;
      await image.decode();
      signal.throwIfAborted();
      const source = image.currentSrc || image.src;
      if (nativeTextureImageAllowed(source) && image.complete && image.naturalWidth > 0) {
        // img-src already admits this exact displayed library image. Decode anonymously through the same
        // contained protocol; do not widen connect-src or fetch arbitrary media/file addresses.
        const readable = new view.Image();
        readable.crossOrigin = 'anonymous';
        readable.src = source;
        try {
          await readable.decode();
          signal.throwIfAborted();
          const raster = doc.createElement('canvas');
          const ratio = Math.min(1, size.width / readable.naturalWidth, size.height / readable.naturalHeight);
          raster.width = Math.max(1, Math.round(readable.naturalWidth * ratio));
          raster.height = Math.max(1, Math.round(readable.naturalHeight * ratio));
          const pen = raster.getContext('2d');
          if (!pen) throw new Error('Native image canvas unavailable');
          pen.drawImage(readable, 0, 0, raster.width, raster.height);
          clone.setAttribute('src', raster.toDataURL('image/png'));
          raster.width = raster.height = 0;
        } finally {
          readable.src = '';
        }
      } else clone.setAttribute('src', await resource(source));
    } else if (node.localName === 'image') {
      const value = node.getAttribute('href') ?? node.getAttribute('xlink:href');
      if (value) clone.setAttribute('href', await resource(value));
    } else if (node.localName === 'use') {
      const value = node.getAttribute('href') ?? node.getAttribute('xlink:href');
      if (value) {
        const reference = await resource(value);
        if (!reference.startsWith('#')) throw new Error('Native SVG reference is not self-contained');
        clone.setAttribute('href', reference);
      }
    }
    for (const child of node.childNodes) {
      if (
        backgroundOnly &&
        child.nodeType === 1 &&
        (child as Element).matches('[data-element], [data-element-motion], [data-darken]') &&
        !(child as Element).matches('img, [data-slide-crop]') &&
        !(child as Element).querySelector('img')
      )
        continue;
      clone.appendChild(child.nodeType === 1 ? await copy(child as Element) : child.cloneNode(true));
    }
    return clone;
  };
  const outer = doc.createElementNS(svgNS, 'svg');
  outer.setAttribute('xmlns', svgNS);
  outer.setAttribute('width', String(Math.round(size.width * rasterScale30)));
  outer.setAttribute('height', String(Math.round(size.height * rasterScale30)));
  outer.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
  const foreign = doc.createElementNS(svgNS, 'foreignObject');
  foreign.setAttribute('width', '100%');
  foreign.setAttribute('height', '100%');
  const wrapper = doc.createElementNS(htmlNS, 'div');
  wrapper.setAttribute(
    'style',
    `position:relative;width:${size.width}px;height:${size.height}px;overflow:hidden`,
  );
  for (const root of roots) {
    const clone = (await copy(root)) as HTMLElement;
    // Keep a soft field of the slide's actual pictures beneath the disappearing sharp
    // content. A photo is not an empty/black background; words remain excluded above.
    if (backgroundOnly) {
      for (const picture of clone.querySelectorAll<HTMLElement>('img'))
        picture.style.filter = `blur(${(24 * size.height) / 1080}px)`;
    }
    clone.style.opacity = '1';
    clone.style.visibility = 'visible';
    clone.style.transform = 'none';
    clone.style.clipPath = 'none';
    clone.style.mask = 'none';
    clone.style.mixBlendMode = 'normal';
    clone.style.inset = '0';
    clone.style.width = `${size.width}px`;
    clone.style.height = `${size.height}px`;
    wrapper.appendChild(clone);
  }
  const fontRules: string[] = [];
  const visit = async (rules: CSSRuleList, base: string): Promise<void> => {
    for (const rule of rules) {
      if (rule instanceof view.CSSFontFaceRule) {
        const face = rule;
        const family = face.style.getPropertyValue('font-family').replace(/["']/gu, '').trim().toLowerCase();
        if (fonts.has(family)) fontRules.push(await embed(face.cssText, base));
      } else if ('cssRules' in rule) await visit((rule as CSSGroupingRule).cssRules, base);
      else if (rule instanceof view.CSSImportRule) {
        const sheet = rule.styleSheet;
        if (sheet) await visit(sheet.cssRules, sheet.href ?? base);
      }
    }
  };
  for (const sheet of doc.styleSheets) await visit(sheet.cssRules, sheet.href ?? doc.baseURI);
  const style = doc.createElementNS(htmlNS, 'style');
  style.textContent = fontRules.join('\n');
  wrapper.prepend(style);
  foreign.appendChild(wrapper);
  outer.appendChild(foreign);
  signal.throwIfAborted();
  const image = new view.Image();
  image.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new view.XMLSerializer().serializeToString(outer));
  try {
    await image.decode();
    signal.throwIfAborted();
    const canvas = doc.createElement('canvas');
    canvas.width = Math.round(size.width * rasterScale30);
    canvas.height = Math.round(size.height * rasterScale30);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Native part canvas is unavailable');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Origin/taint failures choose native Fade before any WebGL upload or native part is hidden.
    context.getImageData(0, 0, 1, 1);
    return canvas;
  } finally {
    image.src = '';
  }
}
