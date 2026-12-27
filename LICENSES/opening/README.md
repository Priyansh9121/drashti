# The default opening photo

Drashti's default opening photo is **a photograph of Swamishri**, by **BAPS**. It is in the repository at `resources/opening/default.jpg`, and beside an installed Drashti in its resources' `opening` folder (`electron-builder.yml`, on the Mac and Windows both). With nothing chosen in **File › Opening…** (no photos and no lines, and no opening pack loaded), the opening shows it for its five seconds, coming in and slowly zooming, with no words, name or logo over it (`src/main/opening/opening-photo.ts`). An opening pack, or any photo or line chosen, replaces it.

It is built into Drashti by the owner's decision of 5 November 2026: an exception, for this one photo only, to the project's rule that no darshan pictures go into the repository, made knowing the repository is public. Drashti's tests never show it: every Drashti a test starts shows a placeholder picture the test run makes instead (`tests/e2e/pictures/opening-photo.ts`).

| What                                                      | Where it came from                                    | Licence                                                                                                            |
| --------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The default opening photo, a photograph of Swamishri      | BAPS                                                  | BAPS's photograph, under no open licence; built in by the owner's decision of 5 Nov 2026                           |
| Its push-in clip, `resources/opening/default-motion.webm` | Made from the photo in Blender for Drashti (alpha.28) | The photograph's own terms: it is the photo, moved, and nothing added; built in by the owner's pick of 10 Dec 2026 |

The photograph is BAPS's, credited to BAPS here and in the README. It is not Drashti's own, and is under no open licence and not under Drashti's own terms.

The push-in clip (`resources/opening/default-motion.webm`, alpha.28) is the same photograph, set on a hand-made depth map in Blender and filmed with a slow camera move for two seconds. Its first frame is the photo exactly. Nothing is drawn or added to the photo, so it is under the photograph's own terms. The opening plays it in the photo's place, with motion on, and only with this photo (`src/renderer/src/opening/OpeningPlayer.tsx`).

## The film of the doors

The opening **The mandir’s doors** (alpha.32) is `resources/opening/doors.webm`, with its first picture (`doors-dark.webp`) and the one that stands for it where nothing moves (`doors-lit.webp`). Drashti's own work: every shape, carving, stone and light in it was made for Drashti in Blender, from its own drawing code. There is no photograph, no scan and no one else's model or texture in it, and no murti and no person. The carved doors of a mandir were looked at, and none was copied. It is under Drashti's own terms.

## The film of the black hole

The opening **Black hole** (alpha.32) is `resources/opening/hole.webm`, with its first picture (`hole-dark.webp`) and the one that stands for it where nothing moves (`hole-lit.webp`). Drashti's own work: every ray of light in it is worked out by Drashti's own program, run in Blender, from the equations physicists have published for how light bends about a black hole; its timer draws the same hole with the graphics chip (`src/renderer/src/render/timer-shows/hole/hole-shaders.ts`). The gas and the stars are made by chance numbers. There is no photograph, no picture of any film or observatory, and no one else's code or model in it. It is under Drashti's own terms.

## The film of the two worlds

The opening **Two worlds** (alpha.32) is `resources/opening/two.webm`, with its first picture (`two-dark.webp`) and the one that stands for it where nothing moves (`two-lit.webp`). It is drawn by the timer Two worlds itself, over clouds and an Earth that Drashti's own Blender programs rendered, the Earth from NASA's maps: where each map comes from, and the credit NASA asks for, is in `LICENSES/earth/README.md`. The clouds, the sky, the light and the stars are Drashti's own. There is no picture of any film in it, and no logo. NASA does not endorse Drashti.

## The film of the space flight

The opening **Space flight** (alpha.32) is `resources/opening/space.webm`, with its first picture (`space-dark.webp`) and the one that stands for it where nothing moves (`space-lit.webp`). It is drawn by the timer's own code from the timer's own pictures: the Moon's ground is Drashti's, made from chance numbers and lit in Blender; the Earth is made from NASA's maps, whose addresses and credit are in `LICENSES/earth/README.md`. Nothing of any film is in it, and no logo. NASA does not endorse Drashti.
