/**
 * Where a shader of Drashti's, or of three.js, writes a point or its colour. Each of them `by` a hair is a shader that
 * the computer never saw: it keeps what its chip made of one for good. One that writes otherwise fails the test.
 */
export const aHair = (by: string) => ({
  by,
  writes: /\b(?:shown|colou?r|oInk|gl_FragColor|gl_Position) = /gu,
});
