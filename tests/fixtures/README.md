# Test fixtures

Everything here was written for Drashti's tests. The lyrics are placeholder
text, not kirtan or scripture. Real files from the mandir machines never go
in this repository (they belong in `migration-samples/`, outside it).

`media/placeholder.heic` is a 64 × 48 picture of one flat colour, generated with
FFmpeg and saved as HEIC with macOS `sips` (FFmpeg cannot write HEIC), for the
conversion tests on every platform. It holds no camera, place or date details.

`half-forms.txt` holds Devanagari and Gujarati letters joined into half-forms with ZWJ and ZWNJ, as
characters, so `scripts/unicode-check.mjs` is seen to pass them (Sessions 31–36, I18N-3).

`decks/placeholder-keynote-copy.pptx` is the PowerPoint copy that Keynote 14.4 wrote of a three-slide
deck our tests generate (placeholder words and notes, flat colours, one shape, no pictures), kept byte
for byte so the editable reader is tested against the way Keynote writes text boxes and lines
(Session 57's Keynote round trip). Its document details are empty.

`pdf/printed-words.pdf` is a page of placeholder words in English, Gujarati and Hindi that Chromium printed with the
Noto Serif fonts of this repository, as web pages and Drashti's own PDFs are. Such a file names joined letters apart from
their shapes, and the PDF editor's reading of them is tested on it (src/main/import/pictures/pdf-printed-words.test.ts).

`crash-ips/Electron-sigbus.ips` is a placeholder macOS crash report (an .ips: a JSON head line, then the report's
JSON) in the shape macOS 26 writes, for tests/e2e/start-and-quit/crash-ips.ts's unit (tests/rules/e2e-tools/e2e-crash-ips.test.ts). Its process,
paths, ids, addresses and frames are made up; it comes from no real crash.
