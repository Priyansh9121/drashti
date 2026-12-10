"""Max template M6, Light rays (alpha.28): soft slanted shafts of warm light.

in   (900 ms, 60 fps): the shafts sweep across the band from the left; the panel is lit as they pass.
out  (550 ms, 60 fps): they sweep back to the left, accelerating.
loop (6 s, 30 fps): faint shafts drift slowly to the right, one spacing a turn, so it loops seamlessly.

Run (README.md): Blender -b --factory-startup -P tools/lt-blender/build_light_rays.py -- --out DIR
"""

import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lt_common as lt  # noqa: E402

WARM = (1.0, 0.92, 0.75)
IN_MS, OUT_MS, LOOP_MS, FPS, LOOP_FPS = 900, 550, 6000, 60, 30
SLANT = -0.35
# Half a shaft's length: it fades out inside the strip (1.8 above and below the middle), never cut by its edge.
TALL = 1.6
# Each shaft: how far behind the head, its half width, its brightness.
SHAFTS = [(0.0, 0.45, 2.0), (0.9, 0.22, 1.2), (1.7, 0.35, 1.0), (2.8, 0.16, 0.8), (3.6, 0.3, 0.7), (4.9, 0.2, 0.5)]


def main():
    args = lt.args()
    scene = lt.stage(FPS)
    material = [lt.glow_material(f"shaft{i}", WARM, "round") for i in range(len(SHAFTS))]
    objs = [lt.plane(f"shaft{i}", m, 0.01 * i) for i, m in enumerate(material)]
    timing = {"fps": FPS, "loopFps": LOOP_FPS, "inMs": IN_MS, "outMs": OUT_MS, "loopMs": LOOP_MS}

    def rays(f, x, side, strength):
        for obj, (behind, half, bright) in zip(objs, SHAFTS):
            lt.key(obj, f, x - side * behind, 0, half, TALL, bright * strength, rot=SLANT)

    n = lt.frames_of(IN_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        x = lt.sweep_x(p, 0.05, 0.75, "out3")
        rays(f, x, 1, (1 - lt.win(p, 0.75, 1)) if p > 0.05 else 0)
        heads.append(lt.across(x))
    timing["inHead"] = heads
    lt.render_clip(scene, args["out"], "in", n)

    lt.clear_keys(objs)
    n = lt.frames_of(OUT_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        x = lt.sweep_x(p, 0, 0.85, "in3", back=True)
        rays(f, x, -1, 1 - lt.win(p, 0.85, 1))
        heads.append(lt.across(x))
    timing["outHead"] = heads
    lt.render_clip(scene, args["out"], "out", n)

    lt.clear_keys(objs)
    scene.render.fps = LOOP_FPS
    n = lt.frames_of(LOOP_MS, LOOP_FPS)
    # Alike while drifting (each takes the next one's place in a turn), and wrapped where none shows.
    span = 2 * lt.HALF_W + 8
    spacing = span / len(objs)
    for f in range(n):
        t = f / n
        for k, obj in enumerate(objs):
            x = -lt.HALF_W - 4 + (k * spacing + t * spacing) % span
            lt.key(obj, f, x, 0, 0.3, TALL, 0.35, rot=SLANT)
    lt.render_clip(scene, args["out"], "loop", n)
    lt.write_timing(args["out"], timing)
    lt.save_blend(args["blend"])


main()
