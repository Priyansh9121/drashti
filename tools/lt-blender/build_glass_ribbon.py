"""Max template M2, Glass ribbon (alpha.28): sheen and highlights of a glossy ribbon. The panel's colour stays live.

in   (900 ms, 60 fps): its curling edge, twisting, unfurls the band from left to right, with a sheen along it.
out  (550 ms, 60 fps): it twists away back to the left.
loop (6 s, 30 fps): one slanted highlight glides along the band; black at both ends, so it loops seamlessly.

Run (README.md): Blender -b --factory-startup -P tools/lt-blender/build_glass_ribbon.py -- --out DIR
"""

import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lt_common as lt  # noqa: E402

SILVER = (0.92, 0.96, 1.0)
IN_MS, OUT_MS, LOOP_MS, FPS, LOOP_FPS = 900, 550, 6000, 60, 30


def main():
    args = lt.args()
    scene = lt.stage(FPS)
    sheen = lt.plane("sheen", lt.glow_material("sheen", SILVER, "bar"), 0.0)
    edge = lt.plane("edge", lt.glow_material("edge", SILVER, "bar"), 0.05)
    curl = lt.plane("curl", lt.glow_material("curl", SILVER, "round"), 0.1)
    timing = {"fps": FPS, "loopFps": LOOP_FPS, "inMs": IN_MS, "outMs": OUT_MS, "loopMs": LOOP_MS}

    top = lt.plane("top", lt.glow_material("top", SILVER, "bar"), 0.06)
    objs = (sheen, edge, curl, top)

    def ribbon(f, x, trail_from, w, strength):
        # The curl turns as it travels: seen edge-on (narrow) and face-on (wide) by turns.
        twist = 0.15 + 0.85 * abs(math.cos(3 * math.pi * w))
        length = x - trail_from
        mid = (x + trail_from) / 2
        # A broad, faint gloss over the whole band behind the curl; bright lines along its top and bottom edges.
        lt.key(sheen, f, mid, 0, length / 2, 0.78, 0.35 * strength)
        lt.key(top, f, mid, 0.66, length / 2, 0.05, 1.2 * strength)
        lt.key(edge, f, mid, -0.7, length / 2, 0.035, 0.9 * strength)
        lt.key(curl, f, x, 0, 0.06 + 0.3 * twist, 0.85, 2.0 * strength)

    n = lt.frames_of(IN_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        x = lt.sweep_x(p, 0.05, 0.7, "out3")
        ribbon(f, x, max(x - 8, -lt.HALF_W - lt.PAST), lt.win(p, 0.05, 0.7), (1 - lt.win(p, 0.7, 1)) if p > 0.05 else 0)
        heads.append(lt.across(x))
    timing["inHead"] = heads
    lt.render_clip(scene, args["out"], "in", n)

    lt.clear_keys(objs)
    n = lt.frames_of(OUT_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        x = lt.sweep_x(p, 0, 0.85, "in3", back=True)
        ribbon(f, x, min(x + 7, lt.HALF_W + lt.PAST), lt.win(p, 0, 0.85), 1 - lt.win(p, 0.85, 1))
        heads.append(lt.across(x))
    timing["outHead"] = heads
    lt.render_clip(scene, args["out"], "out", n)

    lt.clear_keys(objs)
    scene.render.fps = LOOP_FPS
    n = lt.frames_of(LOOP_MS, LOOP_FPS)
    for f in range(n):
        w = lt.win(f / n, 0.1, 0.6)
        x = -lt.HALF_W - lt.PAST + 2 * (lt.HALF_W + lt.PAST) * lt.sine(w)
        s = 0.6 if 0 < w < 1 else 0
        lt.key(sheen, f, 0, 0, 1e-3, 0.78, 0)
        lt.key(top, f, 0, 0.66, 1e-3, 0.05, 0)
        lt.key(edge, f, 0, -0.7, 1e-3, 0.035, 0)
        lt.key(curl, f, x, 0, 0.28, 0.95, 1.4 * s, rot=-0.35)
    lt.render_clip(scene, args["out"], "loop", n)
    lt.write_timing(args["out"], timing)
    lt.save_blend(args["blend"])


main()
