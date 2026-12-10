"""Max template M3, Ember gather (alpha.28): warm embers.

in   (1000 ms, 60 fps): embers swirl in from the left and gather into a glowing line along the band's lower edge,
     left to right; the panel opens as they arrive. The line fades as the live accent takes its place.
out  (600 ms, 60 fps): the line bursts back into embers, right to left, that fly up and fade.
loop (5 s, 30 fps): a few embers rise from the band's top edge; each on its own turn, so it loops seamlessly.

Embers start from fixed seeds: every render is the same.
Run (README.md): Blender -b --factory-startup -P tools/lt-blender/build_ember_gather.py -- --out DIR
"""

import math
import os
import random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lt_common as lt  # noqa: E402

EMBER = (1.0, 0.6, 0.25)
IN_MS, OUT_MS, LOOP_MS, FPS, LOOP_FPS = 1000, 600, 5000, 60, 30
COUNT, RISING = 36, 8
EDGE = -0.75


def arrival(x):
    """When (p of the in) the sweep's head reaches x: the inverse of sweep_x(p, 0.15, 0.8, 'sine')."""
    w = (x + lt.HALF_W + lt.PAST) / (2 * (lt.HALF_W + lt.PAST))
    return 0.15 + 0.65 * math.acos(1 - 2 * lt.clamp01(w)) / math.pi


def main():
    args = lt.args()
    scene = lt.stage(FPS)
    seeds = random.Random(28)
    embers = [lt.plane(f"ember{i}", lt.glow_material(f"ember{i}", EMBER, "round"), 0.1 + 0.001 * i) for i in range(COUNT)]
    line = lt.plane("line", lt.glow_material("line", EMBER, "bar"), 0.0)
    objs = [*embers, line]
    targets = [-lt.HALF_W + (i + 0.5) / COUNT * 2 * lt.HALF_W for i in range(COUNT)]
    starts = [(t - seeds.uniform(3, 7), seeds.uniform(-1.6, 1.6), seeds.uniform(-0.6, 0.6), seeds.uniform(0.05, 0.09)) for t in targets]
    timing = {"fps": FPS, "loopFps": LOOP_FPS, "inMs": IN_MS, "outMs": OUT_MS, "loopMs": LOOP_MS}

    n = lt.frames_of(IN_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        head = lt.sweep_x(p, 0.15, 0.8, "sine")
        fade = 1 - lt.win(p, 0.82, 1)
        for ember, tx, (sx, sy, swirl, size) in zip(embers, targets, starts):
            arrive = arrival(tx)
            u = lt.win(p, arrive - 0.3, arrive)
            x = sx + (tx - sx) * lt.out3(u)
            y = sy + (EDGE - sy) * lt.out3(u) + swirl * math.sin(math.pi * u)
            glow = (u > 0) * (1 - lt.win(p, arrive, arrive + 0.08))
            lt.key(ember, f, x, y, size, size, 2.6 * glow)
        reach = min(head, lt.HALF_W)
        lt.key(line, f, (reach - lt.HALF_W) / 2, EDGE, (reach + lt.HALF_W) / 2, 0.04, 1.5 * fade if head > -lt.HALF_W else 0)
        heads.append(lt.across(head))
    timing["inHead"] = heads
    lt.render_clip(scene, args["out"], "in", n)

    lt.clear_keys(objs)
    n = lt.frames_of(OUT_MS, FPS)
    heads = []
    for f in range(n):
        p = f / (n - 1)
        head = lt.sweep_x(p, 0, 0.8, "in3", back=True)
        for ember, tx, (_, _, swirl, size) in zip(embers, targets, starts):
            # Leaves the line as the head passes it going back, flies up and away, and fades.
            gone = (tx + lt.HALF_W + lt.PAST) / (2 * (lt.HALF_W + lt.PAST))
            leave = 0.8 * (1 - gone ** (1 / 3)) if gone < 1 else 0
            u = lt.win(p, leave, leave + 0.35)
            lt.key(ember, f, tx - 1.5 * u, EDGE + (1.6 + swirl) * lt.out3(u), size, size, 2.4 * (u > 0) * (1 - u))
        reach = max(min(head, lt.HALF_W), -lt.HALF_W)
        lt.key(line, f, (reach - lt.HALF_W) / 2, EDGE, max((reach + lt.HALF_W) / 2, 1e-3), 0.04, 1.4 if reach > -lt.HALF_W else 0)
        heads.append(lt.across(head))
    timing["outHead"] = heads
    lt.render_clip(scene, args["out"], "out", n)

    lt.clear_keys(objs)
    scene.render.fps = LOOP_FPS
    n = lt.frames_of(LOOP_MS, LOOP_FPS)
    rising = [(seeds.uniform(-8.5, 8.5), seeds.random(), seeds.uniform(0.05, 0.08)) for _ in range(RISING)]
    for f in range(n):
        t = f / n
        for k, ember in enumerate(embers):
            if k >= RISING:
                lt.key(ember, f, 0, 0, 1e-3, 1e-3, 0)
                continue
            x0, phase, size = rising[k]
            life = ((t + phase) % 1) / 0.45
            shown = life < 1
            lt.key(ember, f, x0 + 0.3 * math.sin(2 * math.pi * life), lt.BAND_TOP + 0.9 * life, size, size, 1.6 * math.sin(math.pi * life) if shown else 0)
        lt.key(line, f, 0, EDGE, 1e-3, 0.04, 0)
    lt.render_clip(scene, args["out"], "loop", n)
    lt.write_timing(args["out"], timing)
    lt.save_blend(args["blend"])


main()
