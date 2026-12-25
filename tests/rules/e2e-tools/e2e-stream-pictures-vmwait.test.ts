import { describe, expect, it } from 'vitest';
import { beforeTheSlide, waitRanOutLine } from '../../e2e/stream/stream-pictures-vmwait';

/*
 * stream-pictures:348 on CI's virtual Mac (O22, the lead's ruling of 17 Dec 2026, class 2): where the stream's page
 * took past the encoder's 15 s to show the show, capture.ts gave the encoder the page as it was (its own black) until
 * the slide came, as designed and as alpha.28 did. Only there, and only when Drashti's log says so, the frames before
 * the first one at the slide's light are not judged; from that frame on, every one is.
 */

/** The dark slide's light (54/255) as the test judges it: darker than 0.85 of it is black, or part of the picture. */
const FLOOR = 0.85 * (54 / 255);

/** A frame list as the test prints it ("light@ms ..."). */
const parse = (text: string) =>
  text.split(' ').map((x) => {
    const [mean = '', t = ''] = x.split('@');
    return { mean: Number(mean), t: Number(t) };
  });

/** QM 49871413732 (job 153698331367), stream-pictures:347, its two tries' frames as the failure printed them. */
const QM_TRY_1 = parse(
  '0.000@-370 0.000@-345 0.000@-317 0.000@-307 0.000@-268 0.000@-254 0.000@-242 0.000@-232 0.000@-194 0.000@-94 0.000@-53 0.000@-35 0.000@-26 0.000@58 0.212@77 0.212@110 0.212@156 0.212@194 0.212@236 0.212@274 0.212@307 0.212@327 0.212@375 0.212@428 0.212@454 0.212@493 0.224@573 0.224@594 0.278@638 0.278@659 0.278@694 0.422@723 0.422@751 0.422@780 0.564@815 0.564@847 0.629@886 0.629@916 0.629@949 0.629@980',
);
const QM_TRY_2 = parse(
  '0.000@-34530 0.000@-14920 0.000@-7309 0.000@-5815 0.000@-5698 0.000@-5650 0.000@-5629 0.000@-5615 0.000@-5601 0.000@-5496 0.000@-5403 0.000@-4263 0.000@-2377 0.000@-2300 0.000@-2142 0.212@-2075 0.212@-2025 0.212@-1938 0.212@-1876 0.212@-1772 0.212@-605 0.212@-514 0.212@-475 0.212@-443 0.212@-402 0.212@-257 0.212@-234 0.212@-221 0.212@-70 0.212@-37 0.212@64 0.212@255 0.224@889 0.278@920 0.422@994 0.564@1197 0.629@1225',
);

const off = (frames: readonly { mean: number }[]) => frames.filter((f) => f.mean < FLOOR).length;

describe('the frames before the slide, where the encoder’s wait ran out on CI’s virtual Mac', () => {
  it('leaves QM’s two tries with no frame judged off: their black all before the slide', () => {
    const one = beforeTheSlide(QM_TRY_1, FLOOR, true);
    expect(one.excused).toHaveLength(14);
    expect(off(one.judged)).toBe(0);
    expect(one.judged[0]).toEqual({ mean: 0.212, t: 77 });
    const two = beforeTheSlide(QM_TRY_2, FLOOR, true);
    expect(two.excused).toHaveLength(15);
    expect(off(two.judged)).toBe(0);
  });

  it('judges every frame where it is not excused: QM’s tries fail as they did', () => {
    expect(off(beforeTheSlide(QM_TRY_1, FLOOR, false).judged)).toBe(14);
    expect(off(beforeTheSlide(QM_TRY_2, FLOOR, false).judged)).toBe(15);
    expect(beforeTheSlide(QM_TRY_1, FLOOR, false).excused).toEqual([]);
  });

  it('fails a black frame after the slide, excused or not', () => {
    const blackAfter = [...QM_TRY_1.slice(0, 16), { mean: 0, t: 120 }, ...QM_TRY_1.slice(16)];
    expect(off(beforeTheSlide(blackAfter, FLOOR, true).judged)).toBe(1);
  });

  it('excuses nothing where no frame ever shows the slide', () => {
    const allBlack = QM_TRY_1.slice(0, 14);
    const judged = beforeTheSlide(allBlack, FLOOR, true);
    expect(judged.excused).toEqual([]);
    expect(off(judged.judged)).toBe(14);
  });

  it('takes the frames in the order they came, whatever the order they are given in', () => {
    const shuffled = [...QM_TRY_1].reverse();
    expect(off(beforeTheSlide(shuffled, FLOOR, true).judged)).toBe(0);
  });
});

describe('Drashti’s log saying the encoder took the page as it is', () => {
  const at = '2026-12-17T00:26:40.123Z [info] ';
  it('finds the encoder’s line, from its coming or from the warm-up’s end', () => {
    const came = `${at}the show was not on screen 15 s after the encoder came: it takes the page as it is`;
    const warm = `${at}the show was not on screen 15 s after the page’s warm-up was over: it takes the page as it is`;
    expect(waitRanOutLine(['other words', came])).toBe(came);
    expect(waitRanOutLine([warm, 'other words'])).toBe(warm);
  });

  it('finds nothing in video out’s line, or in a log without the line', () => {
    expect(
      waitRanOutLine([
        `${at}the show was not on screen 15 s after video out’s port came: it takes the page as it is`,
      ]),
    ).toBeNull();
    expect(waitRanOutLine([`${at}the encoder waits for the show to be on screen`])).toBeNull();
  });
});
