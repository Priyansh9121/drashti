/*
 * Where Drashti's Blender art stands in its places (alpha.28, ui29 P13; renderer/src/ui/drawing/Art.tsx).
 *
 * The unlit lamp's places pull their lamp up by the room over its wick (alpha.27 ui-centre11's -mt), because its
 * drawing sits low in its square. Each picture is drawn centred in its square, so it is drawn this many CSS pixels
 * down it (a transform: nothing around it moves) to stand where the drawing stood: its foot where the drawing's foot
 * was, and the words below as far from it as before. Measured from the files (tests/rules/code/art-files.test.ts checks them).
 */
export const ART_SHIFT = { empty: 12, 'empty-compact': 8, 'empty-start': 17 } as const;
