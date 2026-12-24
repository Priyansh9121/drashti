import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  type PDFPage,
  PDFRawStream,
  PDFString,
} from 'pdf-lib';

/*
 * What a PDF says that some of its letters mean. Gujarati and Hindi join letters into one sign, and a sign has no letter
 * of its own: writing programs put the true words beside it (ActualText), and PDF.js does not pass them on.
 */

/** One piece of a page's drawing orders: strings, dictionaries, names, and the orders themselves. */
const TOKEN =
  /%[^\r\n]*|\((?:[^()\\]|\\[\s\S]|\((?:[^()\\]|\\[\s\S])*\))*\)|<<|>>|<[\s0-9a-fA-F]*>|\/[^\s()<>[\]{}/%]*|[^\s()<>[\]{}/%]+/gu;

const textOf = (literal: string) =>
  literal.startsWith('<')
    ? PDFHexString.of(literal.slice(1, -1).replace(/\s/gu, '')).decodeText()
    : PDFString.of(literal.slice(1, -1)).decodeText();

/** For each marked part of a page (BMC, BDC), in the order they begin: the words it says it is, if it says any. */
export function saidIn(
  orders: string,
  named: (properties: string) => string | undefined,
): (string | undefined)[] {
  const said: (string | undefined)[] = [];
  let before: string[] = [];
  let depth = 0;
  TOKEN.lastIndex = 0;
  for (let found = TOKEN.exec(orders); found; found = TOKEN.exec(orders)) {
    const token = found[0];
    if (token === '<<') depth++;
    else if (token === '>>') depth--;
    const order = depth === 0 && /^[A-Za-z'"]/u.test(token);
    if (!order || token === 'true' || token === 'false' || token === 'null') {
      if (!token.startsWith('%')) before.push(token);
      continue;
    }
    if (token === 'BMC') said.push(undefined);
    if (token === 'BDC') {
      const at = before.indexOf('/ActualText');
      const words = at < 0 ? undefined : before[at + 1];
      const properties = before.at(-1);
      said.push(
        words && /^[<(]/u.test(words)
          ? textOf(words)
          : properties?.startsWith('/')
            ? named(properties.slice(1))
            : undefined,
      );
    }
    // A picture written into the orders: its bytes are none.
    if (token === 'ID') {
      const end = /\sEI(?=\s|$)/gu;
      end.lastIndex = TOKEN.lastIndex;
      if (!end.exec(orders)) break;
      TOKEN.lastIndex = end.lastIndex;
    }
    before = [];
  }
  return said;
}

function ordersOf(page: PDFPage): string {
  const contents = page.node.Contents();
  const streams =
    contents instanceof PDFArray ? contents.asArray().map((at) => page.doc.context.lookup(at)) : [contents];
  return streams
    .map((stream) =>
      stream instanceof PDFRawStream
        ? Array.from(decodePDFRawStream(stream).decode(), (byte) => String.fromCharCode(byte)).join('')
        : '',
    )
    .join('\n');
}

/** What the marked parts of each page say, read from the file itself; a page it cannot read says nothing. */
export function saidReader(
  bytes: () => Promise<Uint8Array>,
): (page: number) => Promise<(string | undefined)[]> {
  let file: Promise<PDFPage[]> | undefined;
  return async (index) => {
    try {
      file ??= bytes().then(async (data) =>
        (await PDFDocument.load(data, { updateMetadata: false })).getPages(),
      );
      const page = (await file)[index];
      if (!page) return [];
      const properties = page.node.Resources()?.lookupMaybe(PDFName.of('Properties'), PDFDict);
      return saidIn(ordersOf(page), (name) => {
        const words = properties?.lookupMaybe(PDFName.of(name), PDFDict)?.lookup(PDFName.of('ActualText'));
        return words instanceof PDFHexString || words instanceof PDFString ? words.decodeText() : undefined;
      });
    } catch {
      return [];
    }
  };
}
