import type { ArrangementId } from '../../shared/appearance/arrangements/arrangements';
import kept from './earlier-colours.v1.json';

/*
 * What Main keeps of alpha.29's twenty arrangements now that Console is the one layout (alpha.31, mainstart): not
 * their catalogues (9.7 MB of colours, all read, digested and frozen at every start before the first window), only the
 * two things the start asked them. A colour saved in alpha.29 or alpha.30 is matched to the nearest approved one by its
 * window colour, so each of their 2,000 sets' window colour is here by its arrangement and id; and a page drawing an
 * appearance clears every colour role any of the twenty wrote, so those roles' names are here too. The sets never
 * change again: this file was held to the catalogues, set by set, until they went (alpha.31), and
 * earlier-colours.test.ts keeps it as it was then.
 */

export interface EarlierColours {
  /** Every colour role an arrangement wrote, cleared. */
  readonly resetVars: Readonly<Record<string, string>>;
  /** The window colour a saved choice was drawn on: an id its arrangement never had drew that arrangement's Black. */
  background(arrangement: ArrangementId, id: string): string;
}

const backgrounds: Readonly<Record<ArrangementId, Readonly<Record<string, string>>>> = kept.backgrounds;

export const EARLIER_COLOURS: EarlierColours = Object.freeze({
  resetVars: Object.freeze(Object.fromEntries(kept.roles.map((role) => [role, 'initial']))),
  background(arrangement: ArrangementId, id: string) {
    const own = backgrounds[arrangement];
    const colour = (Object.hasOwn(own, id) ? own[id] : undefined) ?? own['black'];
    if (colour === undefined) throw new Error(`No earlier colours for ${arrangement}.`);
    return colour;
  },
});
