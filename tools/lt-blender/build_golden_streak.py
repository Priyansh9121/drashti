"""Max template M1, Golden streak (alpha.28): a streak of warm light with a soft trail and a lens-like head.

in   (800 ms, 60 fps): the head shoots along the band's top edge from left to right; the live panel opens behind it.
out  (500 ms, 60 fps): it sweeps back from right to left, accelerating, and the panel closes behind it.
loop (5 s, 30 fps): a slow shimmer runs along the top edge, once; black at both ends, so it loops seamlessly.

Run (README.md): Blender -b --factory-startup -P tools/lt-blender/build_golden_streak.py -- --out DIR
Writes DIR/in/*.png, DIR/out/*.png, DIR/loop/*.png and DIR/timing.json (the head's place across the band per frame,
which src/shared/lower-third-max.test.ts holds the choreography lt28-golden-streak to).
"""

import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lt_common as lt  # noqa: E402

GOLD = (1.0, 0.78, 0.45)
IN_MS, OUT_MS, LOOP_MS = 800, 500, 5000
FPS, LOOP_FPS = 60, 30
# The head starts and ends this far past the strip's edges, out of sight with its glow.
PAST = 1.5


def frames_of(ms, fps):
    return round(ms * fps / 1000)


def head_in(p):
    """The head's x at p of the in: across during 5%..75% of it, decelerating (lower-third-choreographies.ts)."""
    return -lt.HALF_W - PAST + (2 * (lt.HALF_W + PAST)) * lt.out3(lt.win(p, 0.05, 0.75))


def head_out(p):
    """The head's x at p of the out: back across during 0..85% of it, accelerating."""
    return lt.HALF_W + PAST - (2 * (lt.HALF_W + PAST)) * lt.in3(lt.win(p, 0, 0.85))


def across(x):
    """How far across the band (0 to 1) x is."""
    return round(lt.clamp01((x + lt.HALF_W) / (2 * lt.HALF_W)), 4)


def main():
    out_dir = lt.args()["out"]
    scene = lt.stage(FPS)
    trail = lt.plane("trail", lt.glow_material("trail", GOLD, "bar"), 0.0)
    flare = lt.plane("flare", lt.glow_material("flare", GOLD, "round"), 0.1)
    head = lt.plane("head", lt.glow_material("head", GOLD, "round"), 0.2)
    y = lt.BAND_TOP
    timing = {"fps": FPS, "loopFps": LOOP_FPS, "inMs": IN_MS, "outMs": OUT_MS, "loopMs": LOOP_MS}

    def streak(f, x, trail_from, strength):
        # The trail runs from trail_from to the head (brightest at the head: mirrored when it goes left).
        length = x - trail_from
        lt.key(trail, f, (x + trail_from) / 2, y, length / 2, 0.16, 1.6 * strength)
        lt.key(flare, f, x, y, 3.2, 0.09, 2.2 * strength)
        lt.key(head, f, x, y, 0.7, 0.7, 3.0 * strength)

    # in
    n = frames_of(IN_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        x = head_in(p)
        # After the head has gone, its trail fades where it is.
        fade = 1 - lt.win(p, 0.75, 1)
        streak(f, x, max(x - 7, -lt.HALF_W - PAST), fade if p > 0.05 else 0)
        heads.append(across(x))
    timing["inHead"] = heads
    lt.render_clip(scene, out_dir, "in", n)

    # out
    for obj in (trail, flare, head):
        obj.animation_data_clear()
        obj.data.materials[0].node_tree.animation_data_clear()
    n = frames_of(OUT_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        x = head_out(p)
        streak(f, x, min(x + 6, lt.HALF_W + PAST), 1 - lt.win(p, 0.85, 1))
        heads.append(across(x))
    timing["outHead"] = heads
    lt.render_clip(scene, out_dir, "out", n)

    # loop: a softer, smaller light along the top edge, once, in the middle half of the turn
    for obj in (trail, flare, head):
        obj.animation_data_clear()
        obj.data.materials[0].node_tree.animation_data_clear()
    scene.render.fps = LOOP_FPS
    n = frames_of(LOOP_MS, LOOP_FPS)
    for f in range(n):
        t = f / n
        w = lt.win(t, 0.15, 0.65)
        x = -lt.HALF_W - PAST + 2 * (lt.HALF_W + PAST) * lt.sine(w)
        s = 0.45 if 0 < w < 1 else 0
        lt.key(trail, f, x - 2, y, 2, 0.1, 1.2 * s)
        lt.key(flare, f, x, y, 1.8, 0.06, 1.6 * s)
        lt.key(head, f, x, y, 0.5, 0.5, 2.0 * s)
    lt.render_clip(scene, out_dir, "loop", n)
    lt.write_timing(out_dir, timing)
    lt.save_blend(lt.args()["blend"])


main()
