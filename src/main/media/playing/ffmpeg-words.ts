/*
 * What FFmpeg says of a file, told apart from what the file says of itself (alpha.31). FFmpeg prints a file's title and
 * description among its own lines: a 4 s video whose description had the line "Duration: 01:02:33" was read as an hour
 * long. Its own lines about a file stand two spaces in, and its filters' at the edge; a title or a description always
 * stands further in, each of its lines too. Every reader of FFmpeg's words begins here.
 *
 * A tag's name or a file's name with a line break in it can still pose as FFmpeg's. So nothing read here goes into
 * FFmpeg's arguments but a number within limits, or a name from a list of ours.
 */

const linesOf = (words: string): string[] => words.split(/\r?\n/u);

/** Its lines about the file's streams, without their language: a Matroska file writes there what it likes. */
export const streamLines = (words: string): string[] =>
  linesOf(words)
    .filter((line) => /^ {2}Stream (?:group )?#/u.test(line))
    .map((line) => line.replace(/^( {2}Stream #[^\s(]+)\(.*\)(?=: \w+: )/u, '$1'));

/** Its line about the moving picture, never a cover picture's ('' where there is none). */
export const pictureLine = (words: string): string =>
  streamLines(words).find(
    (line) => /^ {2}Stream #\S+: Video: /u.test(line) && !line.includes('attached pic'),
  ) ?? '';

/** The file's length, and the time its first packet carries (ms): null where FFmpeg gives none. */
export function fileTimes(words: string): { lengthMs: number | null; startMs: number | null } {
  const line = linesOf(words).find((one) => one.startsWith('  Duration: ')) ?? '';
  const length = /^ {2}Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/u.exec(line);
  const start = /, start: (-?\d+(?:\.\d+)?)/u.exec(line);
  return {
    lengthMs: length
      ? Math.round(((Number(length[1]) * 60 + Number(length[2])) * 60 + Number(length[3])) * 1000)
      : null,
    startMs: start ? Math.round(Number(start[1]) * 1000) : null,
  };
}

/** What its filters and its progress said, line by line; the lines that name a file (Input, Output) are left out. */
export const filterLines = (words: string): string[] =>
  linesOf(words).filter((line) => /^(?!(?:Input|Output) #)\S/u.test(line));

/**
 * How far a player turns the picture (a phone held on its side or upside down), in whole degrees, 0 to 359; NaN for a
 * matrix that is no plain turn. FFmpeg 9 says "Display Matrix: rotation of 90.00 degrees", earlier ones "displaymatrix:".
 */
export function turnOf(words: string): number {
  // Only what is said under the moving picture's own line: another picture track may be turned another way.
  const own = streamLines(words).indexOf(pictureLine(words));
  let stream = -1;
  const line = linesOf(words).find((one) => {
    if (/^ {2}Stream (?:group )?#/u.test(one)) stream++;
    return (own < 0 || stream === own) && /^ {6}display ?matrix: /iu.test(one);
  });
  if (line === undefined) return 0;
  return (
    (Math.round(Number(/rotation of (-?\d+(?:\.\d+)?) degrees/u.exec(line)?.[1] ?? Number.NaN)) + 360) % 360
  );
}

/** That its picture can be seen through: said by the file, apart from the pixels its decoder gives. */
export const alphaTold = (words: string): boolean => /^[ \t]*alpha_mode[ \t]*:[ \t]*1[ \t]*$/imu.test(words);
