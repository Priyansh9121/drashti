"""Max template M4, Diya flame (alpha.28, devotional): a small stylised diya with a living flame, an original drawing
made here (no photograph), set on top of the band's start (480 x 480).

in   (1000 ms, 60 fps): the bowl warms and the flame kindles; the live panel then extends from it.
out  (700 ms, 60 fps): the bowl fades as the panel closes; the flame dims last.
loop (4 s, 30 fps): the flame flickers; every flicker turns a whole number of times a loop, so it loops seamlessly.

Run (README.md): Blender -b --factory-startup -P tools/lt-blender/build_diya_flame.py -- --out DIR
"""

import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lt_common as lt  # noqa: E402

IN_MS, OUT_MS, LOOP_MS, FPS, LOOP_FPS = 1000, 700, 4000, 60, 30
FLAME, CORE, BOWL = (1.0, 0.62, 0.2), (1.0, 0.93, 0.75), (0.95, 0.45, 0.12)
# The panel opens behind this sweep (the same as lower-third-max.ts): kept in timing.json, as every light's is.
IN_SWEEP, OUT_SWEEP = (0.3, 0.9, "out3"), (0, 0.6, "in3")


def emblem(scene):
    """A 480 x 480 square, 4.8 units across."""
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.camera.data.ortho_scale = 4.8


def flicker(t):
    """The flame's sway and stretch at t (turns of the loop): sines of whole turns only."""
    sway = 0.05 * math.sin(2 * math.pi * 3 * t) + 0.03 * math.sin(2 * math.pi * 7 * t + 1.3)
    stretch = 1 + 0.08 * math.sin(2 * math.pi * 5 * t + 0.4) + 0.05 * math.sin(2 * math.pi * 11 * t)
    return sway, stretch


def main():
    args = lt.args()
    scene = lt.stage(FPS)
    emblem(scene)
    halo = lt.plane("halo", lt.glow_material("halo", FLAME, "round", additive=True), 0.0)
    bowl = lt.plane("bowl", lt.glow_material("bowl", BOWL, "round", additive=True), 0.1)
    rim = lt.plane("rim", lt.glow_material("rim", CORE, "round", additive=True), 0.15)
    flame = lt.plane("flame", lt.glow_material("flame", FLAME, "round", additive=True), 0.2)
    core = lt.plane("core", lt.glow_material("core", CORE, "round", additive=True), 0.3)
    objs = (halo, bowl, rim, flame, core)
    timing = {"fps": FPS, "loopFps": LOOP_FPS, "inMs": IN_MS, "outMs": OUT_MS, "loopMs": LOOP_MS}

    def diya(f, warm, lit, t):
        sway, stretch = flicker(t)
        h = 0.62 * lit * stretch
        lt.key(halo, f, 0, -0.35, 1.5, 1.5, 0.1 * lit)
        lt.key(bowl, f, 0, -1.25, 1.25, 0.42, 0.9 * warm)
        lt.key(rim, f, 0, -1.0, 1.1, 0.07, 1.3 * warm)
        lt.key(flame, f, sway, -0.55 + h, 0.26 * max(lit, 0.05), max(h, 1e-3), 2.4 * lit)
        lt.key(core, f, sway * 0.6, -0.68 + 0.55 * h, 0.1 * max(lit, 0.05), max(0.45 * h, 1e-3), 3.0 * lit)

    n = lt.frames_of(IN_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        diya(f, lt.sine(lt.win(p, 0, 0.25)), lt.out3(lt.win(p, 0.12, 0.45)), f / lt.frames_of(LOOP_MS, FPS))
        heads.append(lt.across(lt.sweep_x(p, *IN_SWEEP)))
    timing["inHead"] = heads
    lt.render_clip(scene, args["out"], "in", n)

    lt.clear_keys(objs)
    n = lt.frames_of(OUT_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        diya(f, 1 - lt.win(p, 0, 0.55), 1 - lt.in3(lt.win(p, 0.45, 1)), f / lt.frames_of(LOOP_MS, FPS))
        heads.append(lt.across(lt.sweep_x(p, *OUT_SWEEP, back=True)))
    timing["outHead"] = heads
    lt.render_clip(scene, args["out"], "out", n)

    lt.clear_keys(objs)
    scene.render.fps = LOOP_FPS
    n = lt.frames_of(LOOP_MS, LOOP_FPS)
    for f in range(n):
        diya(f, 1, 1, f / n)
    lt.render_clip(scene, args["out"], "loop", n)
    lt.write_timing(args["out"], timing)
    lt.save_blend(args["blend"])


main()
