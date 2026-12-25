import { useEffect, useState } from 'react';
import type { AudienceTimerLook } from '../../../../shared/messages-and-timers/timer-look';
import { BUNDLED_FAMILIES, fontFamilyFor } from '../letters/fonts';
import { ownWindow } from '../letters/studio-fonts';

/*
 * The font of a timer's words on a page that gets its fonts over the network (alpha.31): a stage tablet, a phone. One of
 * the studio's fonts is not seen while its files come (studio-fonts.css, font-display: block), up to three seconds on slow
 * Wi-Fi, and a timer was up with no time in it. There its words stand in Drashti's own font, which every page has before
 * it draws, and change once theirs is here. Drashti's own windows read them from this computer, as they always did.
 */

const OWN = fontFamilyFor(null, null);
/** As heavy as a timer's words are written, or the nearest there is to it. */
const WEIGHTS = ['500', '700'] as const;
/** What every time is written with. */
const TIME = '0123456789:-+ AMPamp';
const faces = (family: string): string[] => WEIGHTS.map((weight) => `${weight} 40px ${family}`);

/** The fonts that have come to this page (or will not), and each with the words they came for. */
const came = new Set<string>();
const isHere = (family: string, words: string): boolean =>
  came.has(`${family}|${words}`) ||
  // Other words, in letters it has already.
  (came.has(family) && faces(family).every((face) => document.fonts.check(face, words)));

/** The font families a timer's words are drawn in now. */
export function useWordsFont(look: Pick<AudienceTimerLook, 'font' | 'label' | 'zeroText'>): string {
  const family = fontFamilyFor(look.font, null);
  const words = `${TIME}${look.label}${look.zeroText}`;
  const [, drawAgain] = useState('');
  const every = (BUNDLED_FAMILIES as readonly string[]).includes(look.font);
  const waits = !every && !ownWindow() && !isHere(family, words);
  useEffect(() => {
    if (!waits) return;
    let wanted = true;
    void Promise.allSettled(faces(family).map((face) => document.fonts.load(face, words))).then(() => {
      const key = `${family}|${words}`;
      came.add(family).add(key);
      if (wanted) drawAgain(key);
    });
    return () => {
      wanted = false;
    };
  }, [waits, family, words]);
  return waits ? OWN : family;
}
