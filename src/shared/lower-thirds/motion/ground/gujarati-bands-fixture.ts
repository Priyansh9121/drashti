/**
 * Real lower-third bands for the Gujarati checks (gujarati-clusters.test.ts). Not used by the app.
 *
 * Measured in Electron 152 (Chromium ICU 78.2, Unicode 17) on 15 Dec 2026 by SC-GUJ: a 'box'-style band (padding
 * 0.3em 0.6em, line-height 1.25, weight 700, name 64 px, role 44.8 px: 1080p, px 1) in the app's bundled Noto Sans
 * Gujarati and Noto Sans stacks (render/letters/fonts.ts LANG_FONT_STACK), measured with a copy of measureLtBox29's code
 * (lt-motion-overlay-29.tsx: Range rects of Intl.Segmenter words and graphemes, spaces included). `ink` is each
 * cluster's real ink box (canvas measureText of the cluster in the same font, placed at its rect and the line's
 * baseline), null for a space. Band pixels, 2 decimals.
 */
import type { LtBox29, LtRect29 } from '../kit/contract';

export interface GujaratiInk29 extends LtRect29 {
  readonly seg: string;
}
export interface GujaratiBand29 {
  readonly name: string;
  readonly role: string | null;
  /** One em of each line, band px. */
  readonly em: readonly number[];
  readonly box: LtBox29;
  /** Per line, per measured grapheme: its real ink, or null for a space. */
  readonly ink: readonly (readonly (GujaratiInk29 | null)[])[];
}

export const GUJARATI_BANDS_29: readonly GujaratiBand29[] = [
  {
    name: 'શ્રી ક્ષેત્રપાલ',
    role: 'પ્રિય સત્સંગી',
    em: [64, 44.8],
    box: {
      width: 354,
      height: 174,
      px: 1,
      lines: [
        {
          rect: { x: 38.39, y: 19.19, width: 277.52, height: 80 },
          words: [
            { x: 38.39, y: 17.19, width: 67.91, height: 83 },
            { x: 122.92, y: 17.19, width: 192.98, height: 83 },
          ],
          graphemes: [
            { x: 38.39, y: 17.19, width: 67.91, height: 83 },
            { x: 106.28, y: 17.19, width: 16.66, height: 83 },
            { x: 122.92, y: 17.19, width: 50, height: 83 },
            { x: 172.91, y: 17.19, width: 40.59, height: 83 },
            { x: 213.48, y: 17.19, width: 57.55, height: 83 },
            { x: 271.02, y: 17.19, width: 44.89, height: 83 },
          ],
        },
        {
          rect: { x: 38.39, y: 99.19, width: 277.52, height: 55.98 },
          words: [
            { x: 38.39, y: 98.19, width: 69.36, height: 58 },
            { x: 119.38, y: 98.19, width: 130.2, height: 58 },
          ],
          graphemes: [
            { x: 38.39, y: 98.19, width: 40.33, height: 58 },
            { x: 78.7, y: 98.19, width: 29.05, height: 58 },
            { x: 107.73, y: 98.19, width: 11.66, height: 58 },
            { x: 119.38, y: 98.19, width: 33.94, height: 58 },
            { x: 153.3, y: 98.19, width: 51.27, height: 58 },
            { x: 204.55, y: 98.19, width: 45.03, height: 58 },
          ],
        },
      ],
    },
    ink: [
      [
        { seg: 'શ્રી', x: 39.03, y: 16.84, width: 67.07, height: 57.34 },
        null,
        { seg: 'ક્ષે', x: 125.29, y: 16.84, width: 47.42, height: 60.86 },
        { seg: 'ત્ર', x: 173.55, y: 35.6, width: 39.68, height: 38.59 },
        { seg: 'પા', x: 213.86, y: 35.6, width: 56.96, height: 38.59 },
        { seg: 'લ', x: 273.2, y: 35.6, width: 42.5, height: 38.59 },
      ],
      [
        { seg: 'પ્રિ', x: 41.84, y: 98.05, width: 36.69, height: 40.9 },
        { seg: 'ય', x: 79.33, y: 111.17, width: 28.27, height: 27.01 },
        null,
        { seg: 'સ', x: 120.63, y: 111.17, width: 32.52, height: 27.01 },
        { seg: 'ત્સં', x: 154.82, y: 100.65, width: 49.59, height: 37.54 },
        { seg: 'ગી', x: 204.77, y: 98.05, width: 44.67, height: 40.14 },
      ],
    ],
  },
  {
    name: 'દ્વારકાધીશ',
    role: 'સભા 2026',
    em: [64, 44.8],
    box: {
      width: 331,
      height: 174,
      px: 1,
      lines: [
        {
          rect: { x: 38.39, y: 19.19, width: 254.28, height: 80 },
          words: [{ x: 38.39, y: 17.19, width: 254.28, height: 83 }],
          graphemes: [
            { x: 38.39, y: 17.19, width: 62.8, height: 83 },
            { x: 101.17, y: 17.19, width: 30.53, height: 83 },
            { x: 131.69, y: 17.19, width: 53.33, height: 83 },
            { x: 185, y: 17.19, width: 60.19, height: 83 },
            { x: 245.17, y: 17.19, width: 47.5, height: 83 },
          ],
        },
        {
          rect: { x: 38.39, y: 99.19, width: 254.28, height: 55.98 },
          words: [
            { x: 38.39, y: 98.19, width: 85.53, height: 58 },
            { x: 135.55, y: 98.19, width: 102.53, height: 58 },
          ],
          graphemes: [
            { x: 38.39, y: 98.19, width: 33.92, height: 58 },
            { x: 72.3, y: 98.19, width: 51.63, height: 58 },
            { x: 123.91, y: 98.19, width: 11.66, height: 58 },
            { x: 135.55, y: 98.19, width: 25.64, height: 58 },
            { x: 161.17, y: 98.19, width: 25.66, height: 58 },
            { x: 186.81, y: 98.19, width: 25.64, height: 58 },
            { x: 212.44, y: 98.19, width: 25.64, height: 58 },
          ],
        },
      ],
    },
    ink: [
      [
        { seg: 'દ્વા', x: 39.86, y: 35.6, width: 61.12, height: 47.42 },
        { seg: 'ર', x: 102.96, y: 35.6, width: 28.67, height: 38.59 },
        { seg: 'કા', x: 132.91, y: 35.6, width: 51.9, height: 39.23 },
        { seg: 'ધી', x: 187.18, y: 16.84, width: 57.79, height: 57.34 },
        { seg: 'શ', x: 246.64, y: 35.6, width: 45.82, height: 38.59 },
      ],
      [
        { seg: 'સ', x: 39.64, y: 111.17, width: 32.52, height: 27.01 },
        { seg: 'ભા', x: 73.82, y: 111.17, width: 49.95, height: 27.01 },
        null,
        { seg: '2', x: 137.25, y: 105.75, width: 22.44, height: 32.44 },
        { seg: '0', x: 162.78, y: 105.71, width: 22.36, height: 32.93 },
        { seg: '2', x: 188.51, y: 105.75, width: 22.44, height: 32.44 },
        { seg: '6', x: 214.01, y: 105.84, width: 22.58, height: 32.79 },
      ],
    ],
  },
  {
    name: 'ઋષિ',
    role: 'Shri શ્રી Mandir',
    em: [64, 44.8],
    box: {
      width: 397,
      height: 174,
      px: 1,
      lines: [
        {
          rect: { x: 38.39, y: 19.19, width: 320.06, height: 80 },
          words: [{ x: 38.39, y: 17.19, width: 115.97, height: 83 }],
          graphemes: [
            { x: 38.39, y: 17.19, width: 57.92, height: 83 },
            { x: 96.3, y: 17.19, width: 58.06, height: 83 },
          ],
        },
        {
          rect: { x: 38.39, y: 99.19, width: 320.06, height: 55.98 },
          words: [
            { x: 38.39, y: 98.19, width: 88.13, height: 58 },
            { x: 138.16, y: 98.19, width: 47.55, height: 58 },
            { x: 197.33, y: 98.19, width: 161.13, height: 58 },
          ],
          graphemes: [
            { x: 38.39, y: 98.19, width: 24.69, height: 58 },
            { x: 63.06, y: 98.19, width: 29.45, height: 58 },
            { x: 92.5, y: 98.19, width: 20.36, height: 58 },
            { x: 112.84, y: 98.19, width: 13.67, height: 58 },
            { x: 126.5, y: 98.19, width: 11.67, height: 58 },
            { x: 138.16, y: 98.19, width: 47.55, height: 58 },
            { x: 185.69, y: 98.19, width: 11.66, height: 58 },
            { x: 197.33, y: 98.19, width: 42.27, height: 58 },
            { x: 239.58, y: 98.19, width: 27.08, height: 58 },
            { x: 266.64, y: 98.19, width: 29.45, height: 58 },
            { x: 296.08, y: 98.19, width: 28.38, height: 58 },
            { x: 324.44, y: 98.19, width: 13.67, height: 58 },
            { x: 338.09, y: 98.19, width: 20.36, height: 58 },
          ],
        },
      ],
    },
    ink: [
      [
        { seg: 'ઋ', x: 39.03, y: 35.6, width: 55.23, height: 38.59 },
        { seg: 'ષિ', x: 101.23, y: 16.84, width: 52.93, height: 57.34 },
      ],
      [
        { seg: 'S', x: 40.45, y: 105.75, width: 20.83, height: 32.88 },
        { seg: 'h', x: 66.55, y: 104.14, width: 22.58, height: 34.05 },
        { seg: 'r', x: 95.99, y: 113.28, width: 15.9, height: 24.91 },
        { seg: 'i', x: 116.07, y: 104.14, width: 7.26, height: 34.05 },
        null,
        { seg: 'શ્રી', x: 138.61, y: 98.05, width: 46.95, height: 40.14 },
        null,
        { seg: 'M', x: 201.36, y: 106.2, width: 34.18, height: 31.99 },
        { seg: 'a', x: 241.46, y: 113.23, width: 21.82, height: 25.4 },
        { seg: 'n', x: 270.13, y: 113.28, width: 22.58, height: 24.91 },
        { seg: 'd', x: 298.1, y: 104.14, width: 22.85, height: 34.5 },
        { seg: 'i', x: 327.67, y: 104.14, width: 7.26, height: 34.05 },
        { seg: 'r', x: 341.58, y: 113.28, width: 15.9, height: 24.91 },
      ],
    ],
  },
  {
    name: 'ક્\u200dષ ક્\u200cષ',
    role: 'Evening Assembly',
    em: [64, 44.8],
    box: {
      width: 479,
      height: 174,
      px: 1,
      lines: [
        {
          rect: { x: 38.39, y: 19.19, width: 402.67, height: 80 },
          words: [
            { x: 38.39, y: 17.19, width: 73.98, height: 83 },
            { x: 129, y: 17.19, width: 74.02, height: 83 },
          ],
          graphemes: [
            { x: 38.39, y: 17.19, width: 73.98, height: 83 },
            { x: 112.36, y: 17.19, width: 16.66, height: 83 },
            { x: 129, y: 17.19, width: 34.64, height: 83 },
            { x: 163.64, y: 17.19, width: 39.38, height: 83 },
          ],
        },
        {
          rect: { x: 38.39, y: 99.19, width: 402.67, height: 55.98 },
          words: [
            { x: 38.39, y: 96.19, width: 177.38, height: 61 },
            { x: 227.39, y: 96.19, width: 213.67, height: 61 },
          ],
          graphemes: [
            { x: 38.39, y: 96.19, width: 25.09, height: 61 },
            { x: 63.47, y: 96.19, width: 25.59, height: 61 },
            { x: 89.05, y: 96.19, width: 26.77, height: 61 },
            { x: 115.8, y: 96.19, width: 29.14, height: 61 },
            { x: 144.92, y: 96.19, width: 13.41, height: 61 },
            { x: 158.31, y: 96.19, width: 29.14, height: 61 },
            { x: 187.44, y: 96.19, width: 28.33, height: 61 },
            { x: 215.75, y: 96.19, width: 11.66, height: 61 },
            { x: 227.39, y: 96.19, width: 31.02, height: 61 },
            { x: 258.39, y: 96.19, width: 22.52, height: 61 },
            { x: 280.89, y: 96.19, width: 22.5, height: 61 },
            { x: 303.38, y: 96.19, width: 26.77, height: 61 },
            { x: 330.13, y: 96.19, width: 43.69, height: 61 },
            { x: 373.8, y: 96.19, width: 28.33, height: 61 },
            { x: 402.11, y: 96.19, width: 13.38, height: 61 },
            { x: 415.47, y: 96.19, width: 25.59, height: 61 },
          ],
        },
      ],
    },
    ink: [
      [
        { seg: 'ક્\u200dષ', x: 39.61, y: 35.6, width: 72.58, height: 39.23 },
        null,
        { seg: 'ક્\u200c', x: 130.22, y: 35.66, width: 39.81, height: 55.55 },
        { seg: 'ષ', x: 164.02, y: 35.6, width: 38.78, height: 38.59 },
      ],
      [
        { seg: 'E', x: 42.42, y: 112.2, width: 18.41, height: 31.99 },
        { seg: 'v', x: 63.47, y: 119.73, width: 25.58, height: 24.46 },
        { seg: 'e', x: 91.16, y: 119.28, width: 22.58, height: 25.36 },
        { seg: 'n', x: 119.07, y: 119.28, width: 22.67, height: 24.91 },
        { seg: 'i', x: 147.97, y: 110.09, width: 7.35, height: 34.09 },
        { seg: 'n', x: 161.58, y: 119.28, width: 22.67, height: 24.91 },
        { seg: 'g', x: 189.55, y: 119.28, width: 22.94, height: 35.66 },
        null,
        { seg: 'A', x: 227.39, y: 112.07, width: 31, height: 32.12 },
        { seg: 's', x: 260.45, y: 119.28, width: 18.55, height: 25.36 },
        { seg: 's', x: 282.95, y: 119.28, width: 18.55, height: 25.36 },
        { seg: 'e', x: 305.49, y: 119.28, width: 22.58, height: 25.36 },
        { seg: 'm', x: 333.4, y: 119.28, width: 37.23, height: 24.91 },
        { seg: 'b', x: 377.07, y: 110.14, width: 22.89, height: 34.5 },
        { seg: 'l', x: 405.38, y: 110.14, width: 6.76, height: 34.05 },
        { seg: 'y', x: 415.47, y: 119.73, width: 25.58, height: 35.21 },
      ],
    ],
  },
  {
    name: 'પ્રિય સત્સંગી',
    role: null,
    em: [64],
    box: {
      width: 378,
      height: 118,
      px: 1,
      lines: [
        {
          rect: { x: 38.39, y: 19.19, width: 301.7, height: 80 },
          words: [
            { x: 38.39, y: 17.19, width: 99.08, height: 83 },
            { x: 154.09, y: 17.19, width: 186, height: 83 },
          ],
          graphemes: [
            { x: 38.39, y: 17.19, width: 57.61, height: 83 },
            { x: 95.98, y: 17.19, width: 41.48, height: 83 },
            { x: 137.45, y: 17.19, width: 16.66, height: 83 },
            { x: 154.09, y: 17.19, width: 48.47, height: 83 },
            { x: 202.55, y: 17.19, width: 73.23, height: 83 },
            { x: 275.77, y: 17.19, width: 64.33, height: 83 },
          ],
        },
      ],
    },
    ink: [
      [
        { seg: 'પ્રિ', x: 43.32, y: 16.84, width: 52.42, height: 58.43 },
        { seg: 'ય', x: 96.88, y: 35.6, width: 40.38, height: 38.59 },
        null,
        { seg: 'સ', x: 155.88, y: 35.6, width: 46.46, height: 38.59 },
        { seg: 'ત્સં', x: 204.73, y: 20.56, width: 70.85, height: 53.63 },
        { seg: 'ગી', x: 276.09, y: 16.84, width: 63.81, height: 57.34 },
      ],
    ],
  },
  {
    name: 'કુંદન ગૃહ હૃદય',
    role: 'દ્રુમ રૂપ',
    em: [64, 44.8],
    box: {
      width: 417,
      height: 174,
      px: 1,
      lines: [
        {
          rect: { x: 38.39, y: 19.19, width: 339.84, height: 80 },
          words: [
            { x: 38.39, y: 17.19, width: 105.98, height: 83 },
            { x: 161, y: 17.19, width: 88.22, height: 83 },
            { x: 265.84, y: 17.19, width: 112.39, height: 83 },
          ],
          graphemes: [
            { x: 38.39, y: 17.19, width: 34.63, height: 83 },
            { x: 73, y: 17.19, width: 32.41, height: 83 },
            { x: 105.39, y: 17.19, width: 38.98, height: 83 },
            { x: 144.36, y: 17.19, width: 16.66, height: 83 },
            { x: 161, y: 17.19, width: 45.66, height: 83 },
            { x: 206.64, y: 17.19, width: 42.58, height: 83 },
            { x: 249.2, y: 17.19, width: 16.66, height: 83 },
            { x: 265.84, y: 17.19, width: 38.53, height: 83 },
            { x: 304.36, y: 17.19, width: 32.41, height: 83 },
            { x: 336.75, y: 17.19, width: 41.48, height: 83 },
          ],
        },
        {
          rect: { x: 38.39, y: 99.19, width: 339.84, height: 55.98 },
          words: [
            { x: 38.39, y: 98.19, width: 52.02, height: 58 },
            { x: 102.05, y: 98.19, width: 48.53, height: 58 },
          ],
          graphemes: [
            { x: 38.39, y: 98.19, width: 23.84, height: 58 },
            { x: 62.22, y: 98.19, width: 28.19, height: 58 },
            { x: 90.39, y: 98.19, width: 11.67, height: 58 },
            { x: 102.05, y: 98.19, width: 21.34, height: 58 },
            { x: 123.38, y: 98.19, width: 27.2, height: 58 },
          ],
        },
      ],
    },
    ink: [
      [
        { seg: 'કું', x: 38.26, y: 20.56, width: 33.92, height: 70.78 },
        { seg: 'દ', x: 75.18, y: 35.6, width: 30.4, height: 39.23 },
        { seg: 'ન', x: 106.73, y: 35.6, width: 37.44, height: 38.59 },
        null,
        { seg: 'ગૃ', x: 161.32, y: 35.6, width: 48.06, height: 55.74 },
        { seg: 'હ', x: 208.94, y: 35.6, width: 40.51, height: 39.17 },
        null,
        { seg: 'હૃ', x: 268.14, y: 35.6, width: 37.63, height: 48.38 },
        { seg: 'દ', x: 306.54, y: 35.6, width: 30.4, height: 39.23 },
        { seg: 'ય', x: 337.65, y: 35.6, width: 40.38, height: 38.59 },
      ],
      [
        { seg: 'દ્રુ', x: 39.91, y: 111.17, width: 24.1, height: 43.37 },
        { seg: 'મ', x: 63.92, y: 111.17, width: 26.34, height: 27.01 },
        null,
        { seg: 'રૂ', x: 103.3, y: 111.17, width: 19.53, height: 35.8 },
        { seg: 'પ', x: 123.65, y: 111.17, width: 26.79, height: 27.01 },
      ],
    ],
  },
];
