"""Max template M5, Golden lotus (alpha.28, devotional): a gold lotus whose petals open, an original drawing made here,
set on top of the band's start (480 x 480).

in   (1000 ms, 60 fps): the petals open from a bud; the live panel then extends from it.
out  (700 ms, 60 fps): the petals close and fade as the panel closes.
loop (5 s, 30 fps): a gentle glow pulse, once a loop, so it loops seamlessly.

Run (README.md): Blender -b --factory-startup -P tools/lt-blender/build_golden_lotus.py -- --out DIR
"""

import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lt_common as lt  # noqa: E402

IN_MS, OUT_MS, LOOP_MS, FPS, LOOP_FPS = 1000, 700, 5000, 60, 30
GOLD, PALE = (1.0, 0.76, 0.32), (1.0, 0.9, 0.62)
IN_SWEEP, OUT_SWEEP = (0.35, 0.9, "out3"), (0, 0.6, "in3")
# Petals from the middle out: their angle when open (radians from upright), length, and brightness.
PETALS = [(0.0, 1.1, 1.0), (-0.5, 1.0, 0.85), (0.5, 1.0, 0.85), (-1.0, 0.8, 0.7), (1.0, 0.8, 0.7)]
BASE_Y = -1.3


def main():
    args = lt.args()
    scene = lt.stage(FPS)
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.camera.data.ortho_scale = 4.8
    halo = lt.plane("halo", lt.glow_material("halo", GOLD, "round", additive=True), 0.0)
    petals = [lt.plane(f"petal{i}", lt.glow_material(f"petal{i}", GOLD if i else PALE, "round", additive=True), 0.1 + 0.01 * (4 - i)) for i in range(len(PETALS))]
    base = lt.plane("base", lt.glow_material("base", GOLD, "round", additive=True), 0.2)
    objs = (halo, *petals, base)
    timing = {"fps": FPS, "loopFps": LOOP_FPS, "inMs": IN_MS, "outMs": OUT_MS, "loopMs": LOOP_MS}

    def lotus(f, bloom, glow):
        for petal, (angle, length, bright) in zip(petals, PETALS):
            a = angle * (0.12 + 0.88 * bloom)
            half = 0.5 * length * (0.55 + 0.45 * bloom)
            # Each petal leans out from the base, its middle half its length along its lean.
            lt.key(petal, f, -math.sin(a) * half, BASE_Y + math.cos(a) * half, 0.13 + 0.04 * bloom, half, 1.2 * bright * glow, rot=a)
        lt.key(base, f, 0, BASE_Y, 0.9 * (0.4 + 0.6 * bloom), 0.12, 1.4 * glow)
        lt.key(halo, f, 0, BASE_Y + 0.7, 1.5, 1.4, 0.08 * glow * bloom)

    n = lt.frames_of(IN_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        lotus(f, lt.out3(lt.win(p, 0.1, 0.6)), lt.sine(lt.win(p, 0, 0.25)))
        heads.append(lt.across(lt.sweep_x(p, *IN_SWEEP)))
    timing["inHead"] = heads
    lt.render_clip(scene, args["out"], "in", n)

    lt.clear_keys(objs)
    n = lt.frames_of(OUT_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        lotus(f, 1 - lt.in3(lt.win(p, 0.3, 0.9)), 1 - lt.win(p, 0.5, 1))
        heads.append(lt.across(lt.sweep_x(p, *OUT_SWEEP, back=True)))
    timing["outHead"] = heads
    lt.render_clip(scene, args["out"], "out", n)

    lt.clear_keys(objs)
    scene.render.fps = LOOP_FPS
    n = lt.frames_of(LOOP_MS, LOOP_FPS)
    for f in range(n):
        lotus(f, 1, 1 + 0.18 * math.sin(2 * math.pi * f / n))
    lt.render_clip(scene, args["out"], "loop", n)
    lt.write_timing(args["out"], timing)
    lt.save_blend(args["blend"])


main()
