"""About's three lamps (alpha.31), rendered in Blender: brass diyas with clay inside, ghee, flames, marigold petals.

No green and no flat drawing (25 Dec 2026): real lamps seen a little from above, their flames a layer of their own, lit
one after the other as About opens. For each theme two pictures, with transparency:

  about-<theme>.webp         1200 x 675: the lamps not lit yet, their shadows and the petals
  about-lit-<theme>.webp     the same three lamps lit, side by side (LIT below), with no shadow: they lie over the unlit ones

The stand under them, its gold edge, the glow round a flame and the light from above are the window's own
(help/about.css): drawn there they are smooth, where a small picture's transparency would show rings; the camera sees the
lamps from as far above (TILT) as that ellipse is drawn.

Run (Blender 4.5, free, GPL; nothing downloaded, no add-ons), then cwebp on what it writes:

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/ui-art/build_about_lamps.py -- \\
      --out DIR [--smoke] [--theme dark]
  for f in DIR/*.png; do cwebp -q 82 -alpha_q 100 -m 6 "$f" -o src/renderer/src/assets/art/$(basename "$f" .png).webp; done
"""

import math
import os
import random
import sys

import bpy
import numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = ARGS[ARGS.index("--out") + 1]
SMOKE = "--smoke" in ARGS
THEMES = [ARGS[ARGS.index("--theme") + 1]] if "--theme" in ARGS else ["dark", "light"]

# The picture: 480 x 270 CSS px at 2.5, and how much of the world it shows (units across).
WIDE, HIGH = 1200, 675
SPAN = 33.8
TILT = math.radians(13)
# Where the middle of the stand is, in the picture's own height from the top (help/AboutDialog.tsx, STAND).
MIDDLE = 152 / 270
# The three lamps: from the left, towards you, how large, how their flame leans.
LAMPS = [(-8.7, -1.1, 3.05, 0.05), (0.0, 0.5, 4.25, -0.035), (8.7, -1.1, 3.05, -0.07)]
# What each lit lamp takes of the picture's width, in px of 1200: they overlap, and fade into one another.
LIT = [(20, 480), (400, 800), (720, 1180)]

EXPOSURE = 0.62

LOOK = {
    # The flames are the light of a dark window; a light one is lit all round. "white" balances the light of the whole
    # picture, so that the unlit bowls are the owner's throne gold (src/main/ui-art/about-lamps.test.ts).
    "dark": {"white": (0.93, 1.03, 1.07), "world": 0.42, "key": 1500, "rim": 2600, "flame": 5200, "shadow": 0.6, "dusk": (0, 0, 0), "stand": (0.15, 0.135, 0.12)},
    "light": {"white": (1, 1, 1), "world": 1.35, "key": 5600, "rim": 4200, "flame": 3000, "shadow": 0.34, "dusk": (0.10, 0.065, 0.035), "stand": (0.8, 0.78, 0.74)},
}


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def smooth(points, n):
    """A soft line through (radius, height) points, n of them evenly along it."""
    p = np.array(points, dtype=float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    fine = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, 24, endpoint=False):
            a, b, c, d = p[i - 1 : i + 3]
            fine.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    fine = np.array([*fine, p[-2]])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    at = np.linspace(0, along[-1], n)
    return np.stack([np.interp(at, along, fine[:, 0]), np.interp(at, along, fine[:, 1])], axis=1)


def step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def lip(r, z, turn):
    """The bowl drawn out to a lip towards you, where its wick lies: a lamp thrown by hand is never a circle."""
    away = np.abs((turn + math.pi / 2 + math.pi) % (2 * math.pi) - math.pi)
    high = step(0.22, 0.58, z)
    out = np.exp(-((away / 0.34) ** 2)) * high
    pinch = np.exp(-(((away - 0.72) / 0.26) ** 2)) * high
    return r * (1 + 0.27 * out - 0.045 * pinch), (z + 0.055 * out - 0.012 * pinch) * DEEP


def mesh(name, verts, faces, materials, of=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in verts], [], faces)
    for material in materials:
        data.materials.append(material)
    data.polygons.foreach_set("use_smooth", [True] * len(faces))
    if of is not None:
        data.polygons.foreach_set("material_index", of)
    data.update()
    return link(bpy.data.objects.new(name, data))


# The bowl's own height, of its width: deep enough to show its belly from so low.
DEEP = 1.28


def turned(name, line, around, shape, materials, kind=None):
    """A line of (radius, height) turned round, `shape` giving each point its place."""
    turn = np.linspace(0, 2 * math.pi, around, endpoint=False)
    rows = []
    for r, z in line:
        rr, zz = shape(np.full(around, r), np.full(around, z), turn)
        rows.append(np.stack([rr * np.cos(turn), rr * np.sin(turn), zz], axis=1))
    faces, of = [], []
    for i in range(len(line) - 1):
        for j in range(around):
            k = (j + 1) % around
            faces.append((i * around + j, i * around + k, (i + 1) * around + k, (i + 1) * around + j))
            of.append(kind(i) if kind else 0)
    return mesh(name, np.concatenate(rows), faces, materials, of)


# ---- materials ----------------------------------------------------------------------------------------------------


def principled(name, colour, metal, rough, **more):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    for key, value in more.items():
        b.inputs[key.replace("_", " ")].default_value = value
    return m, m.node_tree, b


def worn(tree, shader, colour, dark, scale, bump, rough):
    """Not one colour nor one polish all over: hands and years have been at it."""
    n, l = tree.nodes, tree.links
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 6
    where = n.new("ShaderNodeTexCoord")
    l.new(where.outputs["Object"], noise.inputs["Vector"])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.35, 0.62
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].color = (*colour, 1)
    l.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    l.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    spread = n.new("ShaderNodeMapRange")
    spread.inputs["To Min"].default_value, spread.inputs["To Max"].default_value = rough
    l.new(noise.outputs["Fac"], spread.inputs["Value"])
    l.new(spread.outputs["Result"], shader.inputs["Roughness"])
    fine = n.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = scale * 6
    l.new(where.outputs["Object"], fine.inputs["Vector"])
    b = n.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = bump
    b.inputs["Distance"].default_value = 0.03
    l.new(fine.outputs["Fac"], b.inputs["Height"])
    l.new(b.outputs["Normal"], shader.inputs["Normal"])


def materials():
    # The throne's gold (tools/ui-art/build_ui_art.py), as metal.
    brass, tree, b = principled("brass", (0.62, 0.43, 0.22), 1.0, 0.3)
    worn(tree, b, (0.66, 0.46, 0.235), (0.40, 0.255, 0.115), 1.1, 0.16, (0.42, 0.22))
    clay, tree, b = principled("clay", (0.26, 0.115, 0.05), 0.0, 0.85)
    worn(tree, b, (0.24, 0.115, 0.05), (0.13, 0.06, 0.028), 2.2, 0.5, (0.95, 0.75))
    ghee, _, _ = principled(
        "ghee", (0.52, 0.27, 0.055), 0.0, 0.12, Subsurface_Weight=0.3, Coat_Weight=0.8, Coat_Roughness=0.05
    )
    ghee.node_tree.nodes["Principled BSDF"].inputs["Subsurface Radius"].default_value = (1.0, 0.5, 0.15)
    cotton, _, _ = principled("cotton", (0.75, 0.62, 0.42), 0.0, 0.9)
    burnt, _, _ = principled("burnt", (0.03, 0.018, 0.012), 0.0, 0.9)
    petals = [
        principled(f"petal{i}", c, 0.0, 0.62, Subsurface_Weight=0.25)[0]
        for i, c in enumerate([(0.94, 0.38, 0.012), (0.97, 0.52, 0.02), (0.92, 0.33, 0.012)])
    ]
    return {"brass": brass, "clay": clay, "ghee": ghee, "cotton": cotton, "burnt": burnt, "petals": petals}


def flame_material():
    """Seen through at its edge and foot, white hot within, saffron towards its point."""
    m = bpy.data.materials.new("flame")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    out = n.new("ShaderNodeOutputMaterial")
    mix = n.new("ShaderNodeMixShader")
    clear = n.new("ShaderNodeBsdfTransparent")
    glow = n.new("ShaderNodeEmission")
    where = n.new("ShaderNodeTexCoord")
    part = n.new("ShaderNodeSeparateXYZ")
    l.new(where.outputs["Generated"], part.inputs["Vector"])
    edge = n.new("ShaderNodeLayerWeight")
    edge.inputs["Blend"].default_value = 0.5
    within = n.new("ShaderNodeMath")
    within.operation = "SUBTRACT"
    within.inputs[0].default_value = 1
    l.new(edge.outputs["Facing"], within.inputs[1])
    # Colour by how far within: the edge saffron, the heart nearly white; the point stays saffron.
    heart = n.new("ShaderNodeValToRGB")
    e = heart.color_ramp.elements
    e[0].position, e[0].color = 0.16, (1.0, 0.075, 0.004, 1)
    e[1].position, e[1].color = 0.92, (1.0, 0.84, 0.42, 1)
    mid = e.new(0.58)
    mid.color = (1.0, 0.25, 0.018, 1)
    fall = n.new("ShaderNodeMapRange")
    fall.inputs["From Min"].default_value, fall.inputs["From Max"].default_value = 0.35, 1.0
    fall.inputs["To Min"].default_value, fall.inputs["To Max"].default_value = 1.0, 0.45
    l.new(part.outputs["Z"], fall.inputs["Value"])
    times = n.new("ShaderNodeMath")
    times.operation = "MULTIPLY"
    l.new(within.outputs[0], times.inputs[0])
    l.new(fall.outputs["Result"], times.inputs[1])
    l.new(times.outputs[0], heart.inputs["Fac"])
    l.new(heart.outputs["Color"], glow.inputs["Color"])
    glow.inputs["Strength"].default_value = 5.4
    solid = n.new("ShaderNodeMapRange")
    solid.interpolation_type = "SMOOTHSTEP"
    solid.inputs["From Min"].default_value, solid.inputs["From Max"].default_value = 0.0, 0.42
    l.new(within.outputs[0], solid.inputs["Value"])
    foot = n.new("ShaderNodeMapRange")
    foot.interpolation_type = "SMOOTHSTEP"
    foot.inputs["From Min"].default_value, foot.inputs["From Max"].default_value = 0.0, 0.2
    foot.inputs["To Min"].default_value = 0.25
    l.new(part.outputs["Z"], foot.inputs["Value"])
    both = n.new("ShaderNodeMath")
    both.operation = "MULTIPLY"
    l.new(solid.outputs["Result"], both.inputs[0])
    l.new(foot.outputs["Result"], both.inputs[1])
    l.new(both.outputs[0], mix.inputs["Fac"])
    l.new(clear.outputs[0], mix.inputs[1])
    l.new(glow.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs["Surface"])
    return m


# ---- one lamp -----------------------------------------------------------------------------------------------------

# Of a lamp whose rim is 1 from its middle: up the outside, over the rolled rim, down the inside.
OUTSIDE = [(0.0, 0.0), (0.40, 0.0), (0.455, 0.025), (0.44, 0.07), (0.37, 0.105), (0.33, 0.145), (0.37, 0.185)]
OUTSIDE += [(0.55, 0.225), (0.74, 0.295), (0.88, 0.385), (0.955, 0.475), (0.985, 0.535)]
RIM = [(1.03, 0.553), (1.052, 0.582), (1.03, 0.611), (0.985, 0.618), (0.945, 0.596)]
INSIDE = [(0.915, 0.545), (0.85, 0.46), (0.70, 0.38), (0.45, 0.33), (0.0, 0.315)]
GHEE = 0.505
PETALS = 22


def belly(r, z, turn):
    """Petals in relief round the belly, each with a rib, under the plain band of the rim."""
    band = step(0.20, 0.27, z) * (1 - step(0.45, 0.50, z))
    each = np.abs(np.sin(turn * PETALS / 2))
    tall = 0.27 + 0.20 * each**0.7
    raised = band * step(-0.02, 0.03, tall - z) * (0.35 + 0.65 * each**0.6)
    rib = band * np.exp(-(((1 - each) / 0.05) ** 2)) * -0.35
    return lip(r * (1 + 0.032 * raised + 0.02 * rib), z, turn)


def lamp(x, y, size, lean, using):
    made, lit = [], []
    line = smooth(OUTSIDE + RIM + INSIDE, 190)
    top = int(np.argmax(line[:, 1]))
    inside = next(i for i in range(top, len(line)) if line[i, 1] < 0.585)
    made.append(
        turned("bowl", line, 440, belly, [using["brass"], using["clay"]], lambda i: 1 if i >= inside else 0)
    )
    # Two turned lines in the plain band.
    for r, z in ((0.985, 0.505), (0.44, 0.045)):
        ring = [(r + 0.016 * math.cos(a), z + 0.012 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9)]
        made.append(turned("line", ring, 220, lip, [using["brass"]]))
    # The ghee, drawn up a little where it meets the bowl.
    brim = [(0.0, GHEE), (0.4, GHEE), (0.80, GHEE), (0.865, GHEE + 0.004), (0.893, GHEE + 0.016)]
    made.append(turned("ghee", smooth(brim, 26), 220, lip, [using["ghee"]]))
    # The wick: out of the ghee, over the lip, up a little.
    way = smooth([(0.25, 0.53), (0.75, 0.56), (1.06, 0.655), (1.17, 0.725), (1.19, 0.79)], 26)
    for name, part, thick in (("cotton", way[:21], 0.04), ("burnt", way[20:], 0.032)):
        curve = bpy.data.curves.new(name, "CURVE")
        curve.dimensions = "3D"
        curve.bevel_depth = thick
        curve.bevel_resolution = 4
        curve.use_fill_caps = True
        line = curve.splines.new("POLY")
        line.points.add(len(part) - 1)
        for p, (out, up) in zip(line.points, part, strict=True):
            p.co = (0, -out, up * DEEP, 1)
        curve.materials.append(using[name])
        made.append(link(bpy.data.objects.new(name, curve)))
    # The flame, from the wick's point.
    t = np.linspace(0, 1, 60)
    wide = 0.31 * np.sqrt(t) * (1 - t) ** 1.05 * 1.55
    tall = 1.12
    round_ = 48
    turn = np.linspace(0, 2 * math.pi, round_, endpoint=False)
    verts = [
        (w * math.cos(a) + lean * math.sin(u * 2.4) * u, -1.19 + w * math.sin(a), 0.735 * DEEP + tall * u)
        for u, w in zip(t, wide, strict=True)
        for a in turn
    ]
    faces = [
        (i * round_ + j, i * round_ + (j + 1) % round_, (i + 1) * round_ + (j + 1) % round_, (i + 1) * round_ + j)
        for i in range(59)
        for j in range(round_)
    ]
    flame = mesh("flame", verts, faces, [using["flame"]])
    # Its light is the lamp's below, not its own surface's: that would be noise.
    flame.visible_diffuse = flame.visible_shadow = False
    lit.append(flame)
    for up, share in ((0.55, 0.6), (0.95, 0.4)):
        light = bpy.data.lights.new("flame-light", "POINT")
        light.color = (1.0, 0.50, 0.15)
        light.energy = using["look"]["flame"] * share * (size / 4) ** 2
        light.shadow_soft_size = 0.13 * size
        lit.append(link(bpy.data.objects.new("flame-light", light)))
        lit[-1].location = (x, y - 1.19 * size, (0.72 * DEEP + up * 0.8) * size)
        lit[-1].visible_glossy = False
    for obj in [*made, flame]:
        obj.scale = (size, size, size)
        obj.location = (x, y, 0)
    return lit


def petal(at, turn, size, curl, tip, material, seed):
    """One petal of a marigold: narrow at its foot, broad and ruffled at its end, never flat."""
    luck = random.Random(seed)
    wave = [luck.uniform(0, 6.28) for _ in range(3)]
    verts, faces = [], []
    n, m = 18, 13
    for i in range(n):
        u = i / (n - 1)
        half = 0.10 + 0.36 * math.sin(min(1, u * 1.12) * math.pi * 0.56) ** 1.3
        for j in range(m):
            v = j / (m - 1) * 2 - 1
            end = 1 - 0.13 * v * v + 0.035 * math.sin(v * 9 + wave[0]) * u
            x = u * end
            up = curl * (u - 0.45) ** 2 + 0.13 * v * v * (0.4 + u) + 0.035 * u * math.sin(v * 7 + wave[1])
            verts.append((x - 0.5, v * half, up + 0.02 + 0.012 * math.sin(u * 9 + wave[2])))
    for i in range(n - 1):
        for j in range(m - 1):
            a = i * m + j
            faces.append((a, a + 1, a + m + 1, a + m))
    obj = mesh("petal", verts, faces, [material])
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.018
    obj.modifiers.new("fine", "SUBSURF").render_levels = 1
    obj.scale = (size, size, size)
    obj.rotation_euler = (tip, 0, turn)
    obj.location = (*at, 0)
    bpy.context.view_layer.update()
    low = min((obj.matrix_world @ v.co).z for v in obj.data.vertices)
    obj.location.z = 0.015 - low
    return obj


# Few, as if they had just been let fall: where, turned how, how large.
FALLEN = [
    (-5.3, -1.9, 0.4, 1.25), (-4.5, -2.9, 2.2, 1.1), (-5.9, -3.3, 4.1, 0.95), (-12.6, -0.6, 1.2, 1.05),
    (-11.9, -2.2, 5.0, 0.9), (4.7, -2.0, 2.7, 1.2), (5.5, -3.1, 0.9, 1.0), (4.0, -3.4, 5.4, 1.1),
    (12.4, -1.0, 3.6, 1.1), (12.0, -2.4, 0.2, 0.85), (-1.9, -4.7, 1.8, 1.0), (1.2, -5.0, 3.9, 1.1),
    (-7.6, -4.3, 0.2, 1.0), (8.2, -4.4, 2.6, 0.95),
]  # fmt: skip


# ---- the room, the camera and the render --------------------------------------------------------------------------


def area(name, at, to, size, energy, colour):
    light = bpy.data.lights.new(name, "AREA")
    light.size, light.energy, light.color = size, energy, colour
    obj = link(bpy.data.objects.new(name, light))
    obj.location = at
    away = obj.location - bpy.data.objects["aim"].location if to is None else obj.location.__class__(at) - obj.location.__class__(to)
    obj.rotation_euler = away.to_track_quat("Z", "Y").to_euler()
    return obj


def room(look):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("room")
    scene.world = world
    world.use_nodes = True
    n, l = world.node_tree.nodes, world.node_tree.links
    # Bright above, dim all round, with one lighter band: what brass shows as brass.
    where = n.new("ShaderNodeTexCoord")
    part = n.new("ShaderNodeSeparateXYZ")
    ramp = n.new("ShaderNodeValToRGB")
    l.new(where.outputs["Generated"], part.inputs["Vector"])
    lift = n.new("ShaderNodeMapRange")
    lift.inputs["From Min"].default_value = -1
    l.new(part.outputs["Z"], lift.inputs["Value"])
    l.new(lift.outputs["Result"], ramp.inputs["Fac"])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.40, (0.05, 0.04, 0.03, 1)
    e[1].position, e[1].color = 1.0, (1.0, 0.95, 0.86, 1)
    for at, v in ((0.52, 0.10), (0.60, 0.62), (0.68, 0.22), (0.85, 0.5)):
        e.new(at).color = (v, v * 0.94, v * 0.85, 1)
    l.new(ramp.outputs["Color"], n["Background"].inputs["Color"])
    n["Background"].inputs["Strength"].default_value = look["world"]
    area("above", (0, -3, 17), (0, 0, 0), 9, look["key"], (1.0, 0.96, 0.90))
    area("left", (-19, -11, 8), (0, 0, 1.5), 7, look["rim"], (1.0, 0.94, 0.86))
    area("behind", (13, 14, 9), (0, 0, 1.5), 8, look["rim"] * 0.8, (1.0, 0.92, 0.82))
    # What the ghee mirrors, seen from so low: a soft light far behind the lamps.
    area("far", (-3, 40, 10.5), (0, 0, 0), 9, look["rim"] * 0.22, (1.0, 0.95, 0.88))
    ground = mesh("ground", [(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], [])
    ground.is_shadow_catcher = True
    # What the brass mirrors from below, and what throws light back at it: the window's stand, unseen itself.
    stand, _, _ = principled("stand", look["stand"], 0.0, 0.5)
    turn = np.linspace(0, 2 * math.pi, 64, endpoint=False)
    below = mesh("below", [(17 * math.cos(t), 17 * math.sin(t), -0.01) for t in turn], [tuple(range(64))], [stand])
    below.visible_camera = False
    return ground, below


def camera():
    scene = bpy.context.scene
    data = bpy.data.cameras.new("camera")
    data.type = "ORTHO"
    data.ortho_scale = SPAN
    cam = link(bpy.data.objects.new("camera", data))
    unit = SPAN / WIDE
    # The world's own middle stands at MIDDLE of the picture.
    up = (MIDDLE - 0.5) * HIGH * unit
    away = 40
    cam.location = (0, -away * math.cos(TILT) + up * math.sin(TILT), away * math.sin(TILT) + up * math.cos(TILT))
    cam.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    scene.camera = cam


def shoot(scene, path, white):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(px)
    size = img.size[:]
    bpy.data.images.remove(img)
    # From the top; the scene's own light, brought into the screen's range with a soft shoulder (never cut off, which
    # turns gold into lemon), each hue kept; straight alpha.
    px = px.reshape(size[1], size[0], 4)[::-1].copy()
    a = np.clip(px[..., 3:], 0, 1)
    light = 1 - np.exp(-px[..., :3] / np.maximum(a, 1e-4) * EXPOSURE * np.float32(white))
    screen = np.where(light <= 0.0031308, light * 12.92, 1.055 * np.maximum(light, 1e-6) ** (1 / 2.4) - 0.055)
    return np.concatenate([screen, a], axis=2)


def save(path, px):
    high, wide = px.shape[:2]
    img = bpy.data.images.new("out", wide, high, alpha=True)
    img.pixels.foreach_set(np.clip(px, 0, 1)[::-1].astype(np.float32).ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    bpy.data.images.remove(img)


def over(top, under):
    a = top[..., 3:] + under[..., 3:] * (1 - top[..., 3:])
    rgb = top[..., :3] * top[..., 3:] + under[..., :3] * under[..., 3:] * (1 - top[..., 3:])
    return np.concatenate([rgb / np.maximum(a, 1e-4), a], axis=2)


def inside(high, wide):
    """1 in the picture's middle and nothing well before its own edge, where a shadow would show as a cut."""
    down, across = np.mgrid[0:high, 0:wide].astype(np.float32)
    sides = step(0, 0.09, across / wide) * step(0, 0.09, 1 - across / wide)
    return sides * step(0, 0.08, 1 - down / high) * step(0, 0.16, down / high)


def build(theme):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    look = LOOK[theme]
    random.seed(31)
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.device = "CPU"
    c.samples = 24 if SMOKE else 96
    c.use_denoising = True
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 6, 3, 4, 8
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 3
    c.film_transparent_glass = False
    scene.render.threads_mode, scene.render.threads = "FIXED", 4
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = WIDE, HIGH
    scene.render.resolution_percentage = 50 if SMOKE else 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    scene.view_settings.view_transform = "Standard"
    ground, below = room(look)
    camera()
    using = {**materials(), "flame": flame_material(), "look": look}
    lit = [part for one in LAMPS for part in lamp(*one, using)]
    for i, (x, y, turn, size) in enumerate(FALLEN):
        luck = random.Random(i)
        petal((x, y), turn, size, luck.uniform(0.25, 0.8), luck.uniform(-0.35, 0.35), using["petals"][i % 3], i)
    things = [obj for obj in scene.objects if obj.type in ("MESH", "CURVE") and obj not in (ground, below)]

    # The lamps and their shadow each by themselves, or the shadow would darken their edges.
    def lamps(name):
        ground.hide_render, below.hide_render = True, False
        return shoot(scene, os.path.join(OUT, f"raw-{name}.exr"), look["white"])

    def shadow_of(name):
        ground.hide_render, below.hide_render = False, True
        for thing in things:
            thing.visible_camera = False
        samples, scene.cycles.samples = scene.cycles.samples, 24 if SMOKE else 40
        shadow = shoot(scene, os.path.join(OUT, f"raw-shadow-{name}.exr"), look["white"])
        scene.cycles.samples = samples
        for thing in things:
            thing.visible_camera = True
        # The window's own ground, darker: brown rather than black, only as deep as the look bears.
        shadow[..., :3] = look["dusk"]
        shadow[..., 3] = np.where(shadow[..., 3] < 0.03, 0, shadow[..., 3] - 0.03) * look["shadow"]
        shadow[..., 3] *= inside(*shadow.shape[:2])
        return shadow

    for part in lit:
        part.hide_render = True
    dark = over(lamps(theme), shadow_of(theme))
    for part in lit:
        part.hide_render = False
    # Without a shadow: the unlit ones' lies under them already, and a second would cost more than the lamps do.
    light = lamps(f"lit-{theme}")
    wide = light.shape[1]
    save(os.path.join(OUT, f"about-{theme}.png"), dark)
    # The three lit ones side by side, each fading out where the next one's part begins.
    scale = wide / WIDE
    across = np.arange(wide) / scale
    parts = []
    for i, (lo, hi) in enumerate(LIT):
        share = np.ones(wide)
        if i > 0:
            share *= step(lo, LIT[i - 1][1], across)
        if i < len(LIT) - 1:
            share *= 1 - step(LIT[i + 1][0], hi, across)
        part = light.copy()
        part[..., 3] *= share[None, :]
        parts.append(part[:, round(lo * scale) : round(hi * scale)])
    save(os.path.join(OUT, f"about-lit-{theme}.png"), np.concatenate(parts, axis=1))


os.makedirs(OUT, exist_ok=True)
for theme in THEMES:
    build(theme)
