import {
  MEDIA_SCHEME,
  MEDIA_ID_PATTERN,
  DISPLAY_KEY_PATTERN,
} from '../../../../../shared/video-and-sound/media';
import type { Size } from '../../../../../shared/screens/scaling';

const svgNS = 'http://www.w3.org/2000/svg';
const htmlNS = 'http://www.w3.org/1999/xhtml';
const urls = /url\(\s*(['"]?)(.*?)\1\s*\)/gu;
const blocked = new Set(['script', 'style', 'link', 'iframe', 'object', 'embed', 'video', 'audio', 'canvas']);
/** Stands for a picture's letters while the slide's copy is made into text; XML has no such letter, so no slide has. */
const APART = '\uFFFF';
const apartEscaped = /data%3A%2C%EF%BF%BF(\d+)%EF%BF%BF/gu;
// Only completed trusted font work is retained. In-flight or aborted captures never share a promise.
const readyFontRules = new WeakMap<CSSFontFaceRule, { source: string; rule: string }>();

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

/** The slide's copy as an address: its own text escaped, its pictures' letters, which need none of that, put in after. */
export const nativePartAddress = (text: string, pictures: readonly string[]): string =>
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(text).replace(apartEscaped, (_, at: string) => pictures[Number(at)] ?? '');

/** Native HTML/CSS shaping is rasterized by Chromium, never reimplemented as canvas text or font outlines. */
export async function nativePartTexture(
  roots: readonly HTMLElement[],
  size: Size,
  signal: AbortSignal,
  backgroundOnly = false,
  resolution: number | Size = 1,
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
  const scale =
    typeof resolution === 'number' && Number.isFinite(resolution) && resolution > 0 ? resolution : 1;
  const pixels =
    typeof resolution === 'number'
      ? { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }
      : resolution;
  const resources = new Map<string, Promise<string>>();
  // A photo is five million letters. Written into the copy they were loaded there once more, then made into text and
  // escaped with it, and the hall's page stood still meanwhile: they wait here instead.
  const pictures: string[] = [];
  const apart = (data: string) =>
    /^data:image\/[\w.+-]+;base64,/u.test(data) ? `data:,${APART}${pictures.push(data) - 1}${APART}` : data;
  const blobData = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new view.FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Native part resource has no data'));
      reader.onerror = () => reject(reader.error ?? new Error('Native part resource read failed'));
      reader.readAsDataURL(blob);
    });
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
          return apart(await blobData(blob));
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
  const fontQueries = new Map<string, { font: string; text: string; families: string[] }>();
  const unfilteredFonts = new Set<string>();
  const familyName = (family: string) => family.replace(/["']/gu, '').trim().toLowerCase();
  const faceKey = (family: string, style: string, weight: string, stretch: string, range: string) =>
    [
      familyName(family),
      style || 'normal',
      weight || 'normal',
      stretch || 'normal',
      (range || 'U+0-10FFFF').replace(/\s/gu, '').toLowerCase(),
    ].join('\n');
  // Elapsed clone work, never the show's clock.
  const workNow = () => view.performance.now();
  let chunkAt = workNow();
  const cooperate = async () => {
    signal.throwIfAborted();
    await new Promise<void>((resolve) => view.setTimeout(resolve, 0));
    signal.throwIfAborted();
    chunkAt = workNow();
  };
  const copy = async (node: Element): Promise<Element> => {
    if (blocked.has(node.localName)) throw new Error('Native part contains a live surface');
    const clone = node.cloneNode(false) as HTMLElement | SVGElement;
    for (const attribute of [...clone.attributes])
      if (/^on/iu.test(attribute.name) || ['srcset', 'href', 'xlink:href'].includes(attribute.name))
        clone.removeAttribute(attribute.name);
    const computed = view.getComputedStyle(node);
    let properties = 0;
    for (const property of computed) {
      if (property.startsWith('--')) continue;
      const value = computed.getPropertyValue(property);
      clone.style.setProperty(property, value.includes('url(') ? await embed(value) : value);
      if (++properties % 32 === 0 && workNow() - chunkAt >= 4) await cooperate();
    }
    const families = computed.fontFamily.split(',').map(familyName);
    families.forEach((family) => fonts.add(family));
    const ownText = [...node.childNodes]
      .filter((child) => child.nodeType === 3)
      .map((child) => child.textContent ?? '')
      .join('');
    if (ownText) {
      const text = node instanceof view.HTMLElement ? node.innerText || ownText : ownText;
      const stretch =
        computed.fontStretch === 'normal' || computed.fontStretch === '100%'
          ? ''
          : `${computed.fontStretch} `;
      // Computed font shorthand can be empty when other font longhands differ. These actual
      // selection descriptors still form a browser-valid query; Chromium chooses the faces.
      const request =
        computed.font ||
        `${computed.fontStyle} ${computed.fontWeight} ${stretch}${computed.fontSize} ${computed.fontFamily}`;
      if (node instanceof view.HTMLElement || computed.textTransform === 'none')
        fontQueries.set(`${request}\n${text}`, { font: request, text, families });
      else families.forEach((family) => unfilteredFonts.add(family));
    }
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
          const ratio = Math.min(
            1,
            pixels.width / readable.naturalWidth,
            pixels.height / readable.naturalHeight,
          );
          raster.width = Math.max(1, Math.round(readable.naturalWidth * ratio));
          raster.height = Math.max(1, Math.round(readable.naturalHeight * ratio));
          const pen = raster.getContext('2d');
          if (!pen) throw new Error('Native image canvas unavailable');
          pen.drawImage(readable, 0, 0, raster.width, raster.height);
          try {
            const png = await new Promise<Blob>((resolve, reject) =>
              raster.toBlob(
                (blob) => (blob ? resolve(blob) : reject(new Error('Native image encoding unavailable'))),
                'image/png',
              ),
            );
            signal.throwIfAborted();
            clone.setAttribute('src', apart(await blobData(png)));
          } finally {
            raster.width = raster.height = 0;
          }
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
  outer.setAttribute('width', String(pixels.width));
  outer.setAttribute('height', String(pixels.height));
  // Match the source document's font layout density before the scene is projected.
  // Zooming by the final small viewport instead changes line metrics and baselines.
  const ratio = view.devicePixelRatio;
  const density = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  const physicalWidth = size.width * density,
    physicalHeight = size.height * density;
  outer.setAttribute('viewBox', `0 0 ${physicalWidth} ${physicalHeight}`);
  outer.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  const foreign = doc.createElementNS(svgNS, 'foreignObject');
  foreign.setAttribute('width', String(physicalWidth));
  foreign.setAttribute('height', String(physicalHeight));
  const wrapper = doc.createElementNS(htmlNS, 'div');
  wrapper.setAttribute(
    'style',
    `position:relative;width:${size.width}px;height:${size.height}px;overflow:hidden;zoom:${density}`,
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
  const candidates: { face: CSSFontFaceRule; base: string; family: string; key: string }[] = [];
  const visit = (rules: CSSRuleList, base: string): void => {
    for (const rule of rules) {
      if (rule instanceof view.CSSFontFaceRule) {
        const face = rule,
          family = familyName(face.style.fontFamily);
        if (!fonts.has(family)) continue;
        // Validate before asking the document's font loader, retaining the original local-resource boundary.
        for (const match of face.style.getPropertyValue('src').matchAll(urls))
          if (match[2] && !nativeTextureResourceAllowed(new URL(match[2], base).href, doc.baseURI))
            throw new Error('Native font resource is not local to its document');
        candidates.push({
          face,
          base,
          family,
          key: faceKey(
            family,
            face.style.fontStyle,
            face.style.fontWeight,
            face.style.fontStretch,
            face.style.getPropertyValue('unicode-range'),
          ),
        });
      } else if (rule instanceof view.CSSImportRule) {
        const sheet = rule.styleSheet;
        if (sheet) visit(sheet.cssRules, sheet.href ?? base);
      } else if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules, base);
    }
  };
  for (const sheet of doc.styleSheets) visit(sheet.cssRules, sheet.href ?? doc.baseURI);
  const selected = new Set<string>();
  const matchingFamilies = new Set<string>();
  await Promise.all(
    [...fontQueries.values()].map(async (query) => {
      const faces = await doc.fonts.load(query.font, query.text);
      if (!faces.length) query.families.forEach((family) => unfilteredFonts.add(family));
      for (const face of faces) {
        matchingFamilies.add(familyName(face.family));
        selected.add(faceKey(face.family, face.style, face.weight, face.stretch, face.unicodeRange));
      }
    }),
  );
  signal.throwIfAborted();
  // A descriptor spelling we cannot match keeps its family intact; it never drops a glyph.
  for (const family of matchingFamilies)
    if (!candidates.some((candidate) => candidate.family === family && selected.has(candidate.key)))
      unfilteredFonts.add(family);
  const fontRules: string[] = [];
  const freshFonts: { face: CSSFontFaceRule; source: string; rule: string }[] = [];
  for (const { face, base, family, key } of candidates) {
    if (!selected.has(key) && !unfilteredFonts.has(family)) continue;
    const source = `${base}\n${face.cssText}`,
      cached = readyFontRules.get(face);
    const rule = cached?.source === source ? cached.rule : await embed(face.cssText, base);
    fontRules.push(rule);
    if (cached?.source !== source) freshFonts.push({ face, source, rule });
    if (workNow() - chunkAt >= 4) await cooperate();
  }
  const style = doc.createElementNS(htmlNS, 'style');
  style.textContent = fontRules.join('\n');
  // The SVG image has its own font resources. Parent fonts.ready covers file URLs, not
  // these embedded data URLs: image.decode can otherwise freeze a swap fallback (or a
  // block period's invisible letters). Load the exact embedded faces before rasterizing,
  // without installing or overriding any font in the parent document.
  const fontSheet = new view.CSSStyleSheet();
  fontSheet.replaceSync(style.textContent);
  const loadedFonts = await Promise.all(
    [...fontSheet.cssRules]
      .filter((rule): rule is CSSFontFaceRule => rule instanceof view.CSSFontFaceRule)
      .map((rule) =>
        new view.FontFace(
          rule.style.fontFamily.replace(/^["']|["']$/gu, ''),
          rule.style.getPropertyValue('src'),
          {
            weight: rule.style.fontWeight || 'normal',
            style: rule.style.fontStyle || 'normal',
            stretch: rule.style.fontStretch || 'normal',
            unicodeRange: rule.style.getPropertyValue('unicode-range') || 'U+0-10FFFF',
          },
        ).load(),
      ),
  );
  signal.throwIfAborted();
  freshFonts.forEach((fresh) => {
    readyFontRules.set(fresh.face, { source: fresh.source, rule: fresh.rule });
  });
  wrapper.prepend(style);
  foreign.appendChild(wrapper);
  outer.appendChild(foreign);
  signal.throwIfAborted();
  const image = new view.Image();
  image.src = nativePartAddress(new view.XMLSerializer().serializeToString(outer), pictures);
  try {
    await image.decode();
    signal.throwIfAborted();
    // Keep these exact private resources alive through SVG decoding, not just a previous capture's status.
    if (loadedFonts.some((font) => font.status !== 'loaded'))
      throw new Error('Native part fonts unavailable');
    const canvas = doc.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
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
