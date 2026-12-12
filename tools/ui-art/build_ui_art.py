"""The operator window's art (alpha.28, P13), drawn in Blender: a diya, lit or not, for each place it shows.

The owner, 10 Dec 2026: "we use blender to create the best UI AS WELL." The places, sizes and names are ui29's
(reports/ui29/P13-art-slots.md): a PNG with transparency per place and theme, at 1x and 2x, named
<slot>-<theme>@<scale>.png. No words, no red (red means "on the screens now" in Drashti), a saffron flame.

Run (Blender 4.5, free, GPL; built-in nodes only, nothing downloaded, no add-ons):

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/ui-art/build_ui_art.py -- \\
      --out src/renderer/src/assets/art [--sheet SHEET.png] [--blend DIR] [--smoke] [--only SLOT]

--sheet writes a contact sheet (every picture on the light and the dark background), --blend the scenes' .blend files
(keep them outside Git), --smoke renders 1x only with few samples, to try the script quickly, --only SLOT renders that
one slot (the others stay as they are). The opening photo is the
owner's own and is never drawn here (his words, 10 Dec 2026: "The photo should be what i put there, not a diya").

Every surface is an emission shaded by its normal (a soft light from the upper left), so the colours on the screen are
exactly the ones below, at every size, with no noise: small PNGs, the same picture on every computer.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

# ---- colours (sRGB hex), per theme --------------------------------------------------------------------------------

THEMES = {
    "light": {
        # The bowl in throne gold (P13c; the owner, 10 Dec 2026: "Yes, gold bowl (Recommended)"): measured from the
        # throne in his opening photo, its mid and its highlight. 4.1:1 on the paper; the flame stays saffron.
        "bowl": "#927654",
        "rim": "#b39565",
        "oil": "#3a2614",
        "wick": "#2a1d12",
        "flame": "#e07b1c",
        "core": "#ffd99a",
        "leaf": "#4f7a35",
        "glow": "#e07b1c",
        "paper": "#fbfaf7",
    },
    "dark": {
        # The throne's highlight, and its rim lighter by the same step the throne takes from mid to highlight.
        "bowl": "#b39565",
        "rim": "#dbbc79",
        "oil": "#5a3d1f",
        "wick": "#3b2a1a",
        "flame": "#f0a04b",
        "core": "#ffe3b0",
        "leaf": "#7fa35a",
        "glow": "#f0a04b",
        "paper": "#171411",
    },
}

# ---- the places (ui29's slots) ------------------------------------------------------------------------------------

# name: (width, height, themes, what is drawn)
SLOTS = [
    ("emblem-topbar", 24, 24, ("light", "dark"), "emblem"),
    ("emblem-welcome", 72, 72, ("light", "dark"), "welcome"),
    ("emblem-opening", 110, 110, ("dark",), "opening"),
    ("empty", 64, 64, ("light", "dark"), "unlit"),
    ("empty-compact", 44, 44, ("light", "dark"), "unlit-simple"),
    ("empty-start", 72, 72, ("light", "dark"), "start"),
    ("about", 480, 270, ("light", "dark"), "about"),
]

LIGHT_DIR = Vector((-0.35, -0.55, 0.76)).normalized()


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    opts = {"out": None, "sheet": None, "blend": None, "smoke": False, "only": None}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--smoke":
            opts["smoke"] = True
        elif a == "--only":
            opts["only"] = argv[i + 1]
            i += 1
        elif a in ("--out", "--sheet", "--blend"):
            opts[a[2:]] = os.path.abspath(argv[i + 1])
            i += 1
        i += 1
    if not opts["out"]:
        raise SystemExit("--out DIR is needed")
    return opts


def linear(hex_colour):
    """An sRGB hex colour as Blender's linear RGB."""
    h = hex_colour.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


# ---- the stage ----------------------------------------------------------------------------------------------------


def stage(samples, transparent=True, background=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = samples
    scene.render.film_transparent = transparent
    scene.render.dither_intensity = 0
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*linear(background or "#000000"), 1)
    bg.inputs[1].default_value = 1.0
    scene.world = world
    return scene


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_object(name, bm, material):
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    return link(bpy.data.objects.new(name, me))


def lathe(name, profile, material, closed=False, steps=72):
    """A body of revolution about Z from a profile of (radius, height) points."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    if closed:
        edges.append(bm.edges.new((verts[-1], verts[0])))
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, material)


def teardrop(name, radius, stretch, material):
    """A flame: round below, drawn up to a point (its base's centre at the origin)."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        if z > 0:
            ring = math.sqrt(max(1 - z * z, 1e-9))
            k = (1 - z) ** 0.8 / ring if z < 1 else 0.0
            v.co = (x * k * radius, y * k * radius, z * stretch * radius)
        else:
            v.co = (x * radius, y * radius, z * radius)
    return mesh_object(name, bm, material)


def leaf(name, length, width, material):
    """A mango leaf, flat towards the camera (thin in Y), pointed at both ends, along X."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        ring = math.sqrt(max(1 - x * x, 1e-9))
        k = (1 - abs(x)) ** 0.55 / ring if abs(x) < 1 else 0.0
        v.co = (x * length, y * k * 0.04, z * k * width)
    return mesh_object(name, bm, material)


# ---- materials ----------------------------------------------------------------------------------------------------


def shaded(name, hex_colour, low=0.56, high=1.12):
    """A colour lit softly from the upper left: emission times a factor from the surface's facing."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    dot = nt.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = LIGHT_DIR
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = -1.0
    ramp.inputs["From Max"].default_value = 1.0
    ramp.inputs["To Min"].default_value = low
    ramp.inputs["To Max"].default_value = high
    ramp.clamp = True
    scale = nt.nodes.new("ShaderNodeVectorMath")
    scale.operation = "SCALE"
    scale.inputs[0].default_value = linear(hex_colour)
    nt.links.new(geo.outputs["Normal"], dot.inputs[0])
    nt.links.new(dot.outputs["Value"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], scale.inputs["Scale"])
    nt.links.new(scale.outputs["Vector"], emit.inputs["Color"])
    emit.inputs["Strength"].default_value = 1.0
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def flat(name, hex_colour):
    """A colour as it is: the flame."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*linear(hex_colour), 1)
    emit.inputs["Strength"].default_value = 1.0
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def glow_material(name, hex_colour, strength):
    """A soft round light, clear at its edge: the flame's warmth behind the lamp (never a neon ring)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"
    else:
        mat.blend_method = "BLEND"
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    coords = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    power = nt.nodes.new("ShaderNodeMath")
    power.operation = "POWER"
    power.inputs[1].default_value = 2.2
    amount = nt.nodes.new("ShaderNodeMath")
    amount.operation = "MULTIPLY"
    amount.inputs[1].default_value = strength
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*linear(hex_colour), 1)
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(coords.outputs["Object"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], power.inputs[0])
    nt.links.new(power.outputs["Value"], amount.inputs[0])
    nt.links.new(amount.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(clear.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


# ---- the diya -----------------------------------------------------------------------------------------------------

BOWL = [
    (0.0, -0.56),
    (0.34, -0.56),
    (0.38, -0.52),
    (0.30, -0.45),
    (0.44, -0.40),
    (0.72, -0.32),
    (0.92, -0.18),
    (1.02, -0.04),
    (1.04, 0.03),
    (0.98, 0.05),
    (0.86, 0.00),
    (0.60, -0.10),
    (0.0, -0.14),
]


def diya(theme, at=(0.0, 0.0, 0.0), size=1.0, lit=True, detail=True, glow=0.0, flame_radius=0.2, stretch=2.6):
    """One lamp: its bowl, rim, oil and wick, and when lit its flame (and a soft glow behind it). Its objects."""
    c = THEMES[theme]
    made = []
    bowl = lathe("bowl", BOWL, shaded("bowl", c["bowl"]))
    made.append(bowl)
    if detail:
        rim = [(1.0 + 0.035 * math.cos(a), 0.035 + 0.035 * math.sin(a)) for a in np.linspace(0, math.tau, 13)[:-1]]
        made.append(lathe("rim", rim, shaded("rim", c["rim"]), closed=True))
        made.append(lathe("oil", [(0.0, -0.03), (0.9, -0.03)], shaded("oil", c["oil"], 0.8, 1.05)))
    made.append(lathe("wick", [(0.0, -0.05), (0.035, -0.05), (0.03, 0.1), (0.0, 0.12)], shaded("wick", c["wick"])))
    if lit:
        flame = teardrop("flame", flame_radius, stretch, flat("flame", c["flame"]))
        flame.location = (0.0, 0.0, 0.08 + flame_radius)
        core = teardrop("core", flame_radius * 0.55, 2.0 * stretch / 2.6, flat("core", c["core"]))
        core.location = (0.0, -flame_radius * 1.2, 0.08 + flame_radius * 0.75)
        made += [flame, core]
        if glow > 0:
            g = glow_disc(theme, radius=1.05, strength=glow)
            g.location = (0.0, 1.4, 0.08 + flame_radius * 2.2)
            made.append(g)
    for obj in made:
        obj.location = Vector(at) + Vector(obj.location) * size
        obj.scale = (size, size, size)
    return made


def glow_disc(theme, radius, strength):
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=64, radius=1.0)
    for v in bm.verts:
        v.co = (v.co.x, 0.0, v.co.y)
    me = bpy.data.meshes.new("glow")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(glow_material("glow", THEMES[theme]["glow"], strength))
    obj = link(bpy.data.objects.new("glow", me))
    obj["radius"] = radius
    return obj


def leaves(theme, at, size, spread=1.15):
    """Two mango leaves fanned out behind a lamp's foot."""
    mat = shaded("leaf", THEMES[theme]["leaf"], 0.75, 1.05)
    made = []
    for side in (-1, 1):
        lf = leaf("leaf", 0.75, 0.2, mat)
        lf.rotation_euler = (0.0, math.radians(-24 * side), 0.0)
        lf.location = Vector(at) + Vector((side * 0.66 * spread, 0.5, -0.42)) * size
        lf.scale = (size, size, size)
        made.append(lf)
    return made


def scene_objects(what, theme):
    if what == "emblem":
        # Bold at 24 px (ui29): the bowl about 20 px across, the flame about half the height.
        return diya(theme, lit=True, detail=False, flame_radius=0.3, stretch=3.0)
    if what == "welcome":
        return diya(theme, lit=True, glow=0.38)
    if what == "opening":
        return diya(theme, lit=True, glow=0.5)
    if what == "unlit":
        return diya(theme, lit=False)
    if what == "unlit-simple":
        return diya(theme, lit=False, detail=False)
    if what == "start":
        return diya(theme, lit=False) + leaves(theme, (0, 0, 0), 1.0)
    if what == "about":
        made = []
        for x, s in ((-2.05, 0.72), (0.0, 1.0), (2.05, 0.72)):
            made += diya(theme, at=(x, 0.0, (s - 1) * 0.56), size=s, lit=True)
        return made + leaves(theme, (0, 0, 0), 1.0, spread=1.6)
    raise ValueError(what)


# ---- the camera: the drawing whole in its box, centred, with a margin ----------------------------------------------


def frame(scene, objects, width, height, tilt_deg, margin, nudge_px=0.0):
    # Placed and scaled since the last update: their world matrices first.
    bpy.context.view_layer.update()
    tilt = math.radians(tilt_deg)
    right = Vector((1, 0, 0))
    up = Vector((0, math.sin(tilt), math.cos(tilt)))
    xs, ys = [], []
    for obj in objects:
        corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        if "radius" in obj:
            # A glow is clear long before its disc's edge: frame its visible part.
            centre = obj.matrix_world.translation
            r = obj["radius"] * obj.scale.x * 0.8
            corners = [centre + Vector((dx, 0, dz)) for dx in (-r, r) for dz in (-r, r)]
        for p in corners:
            xs.append(p.dot(right))
            ys.append(p.dot(up))
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    aspect = width / height
    span = max(w, h * aspect) / (1 - 2 * margin)
    # Moved down the box by so many of its pixels (the top bar's emblem sits a little low, beside the words).
    cy += nudge_px / height * (span / aspect)
    cam_data = bpy.data.cameras.new("camera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = span if aspect >= 1 else span / aspect
    cam = link(bpy.data.objects.new("camera", cam_data))
    target = right * cx + up * cy
    back = Vector((0, -math.cos(tilt), math.sin(tilt)))
    cam.location = target + back * 20
    cam.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    cam_data.clip_end = 100
    scene.camera = cam


# ---- render -------------------------------------------------------------------------------------------------------


def render(scene, path, width, height, file_format="PNG", quality=90):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    settings = scene.render.image_settings
    settings.file_format = file_format
    if file_format == "PNG":
        settings.color_mode = "RGBA"
        settings.color_depth = "8"
        settings.compression = 100
    else:
        settings.color_mode = "RGB"
        settings.quality = quality
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


LIMIT = 38 * 1024


def fit_under(scene, path, limit):
    """A picture over the size cap (ui29: 40 KB) keeps fewer levels per channel until it fits: 128, then 64, 32."""
    for levels in (128, 64, 32):
        if os.path.getsize(path) <= limit:
            return
        img = bpy.data.images.load(path)
        px = np.empty(len(img.pixels), dtype=np.float32)
        img.pixels.foreach_get(px)
        px = np.round(px * (levels - 1)) / (levels - 1)
        img.pixels.foreach_set(px)
        # Saved with the scene's PNG settings (RGBA, 8 bits, compression 100), as the render was.
        img.save_render(path, scene=scene)
        bpy.data.images.remove(img)


def tilt_of(what):
    return 8 if what == "emblem" else 14


def main():
    opts = args()
    os.makedirs(opts["out"], exist_ok=True)
    samples = 4 if opts["smoke"] else 32
    scales = (1,) if opts["smoke"] else (1, 2)
    written = []
    for name, width, height, themes, what in SLOTS:
        if opts["only"] and name != opts["only"]:
            continue
        for theme in themes:
            scene = stage(samples)
            objects = scene_objects(what, theme)
            margin = {"about": 0.14, "emblem": 0.083}.get(what, 0.07)
            frame(scene, objects, width, height, tilt_of(what), margin, nudge_px=1.5 if what == "emblem" else 0.0)
            for scale in scales:
                path = os.path.join(opts["out"], f"{name}-{theme}@{scale}x.png")
                render(scene, path, width * scale, height * scale)
                fit_under(scene, path, LIMIT)
                written.append((name, theme, scale, path, width * scale, height * scale))
            if opts["blend"]:
                os.makedirs(opts["blend"], exist_ok=True)
                bpy.ops.wm.save_as_mainfile(filepath=os.path.join(opts["blend"], f"{name}-{theme}.blend"), copy=True)
    if opts["sheet"]:
        # Every slot's files on disk, so a sheet after --only still shows them all.
        on_disk = []
        for name, width, height, themes, _what in SLOTS:
            for theme in themes:
                for scale in (1, 2):
                    path = os.path.join(opts["out"], f"{name}-{theme}@{scale}x.png")
                    if os.path.exists(path):
                        on_disk.append((name, theme, scale, path, width * scale, height * scale))
        contact_sheet(on_disk, opts["sheet"])
    print("ui-art: wrote", len(written), "pictures")


def contact_sheet(written, path):
    """Every picture on its theme's background: light on the left, dark on the right; 2x then 1x in each row."""
    pad = 24
    rows = [n for n, *_ in SLOTS]
    by = {(n, t, s): (p, w, h) for n, t, s, p, w, h in written}
    row_h = {n: max((h for (m, _t, _s), (_p, _w, h) in by.items() if m == n), default=0) for n in rows}
    panel_w = max(sum(w for (m, t, _s), (_p, w, _h) in by.items() if m == n and t == "dark") for n in rows) + 3 * pad
    height = sum(row_h[n] + pad for n in rows) + pad
    width = panel_w * 2
    sheet = np.zeros((height, width, 4), dtype=np.float32)
    for i, theme in enumerate(("light", "dark")):
        bg = np.array([*[int(THEMES[theme]["paper"].lstrip("#")[k : k + 2], 16) / 255 for k in (0, 2, 4)], 1.0])
        sheet[:, i * panel_w : (i + 1) * panel_w] = bg
    top = pad
    for n in rows:
        for i, theme in enumerate(("light", "dark")):
            left = i * panel_w + pad
            for scale in (2, 1):
                hit = by.get((n, theme, scale))
                if not hit:
                    continue
                p, w, h = hit
                img = bpy.data.images.load(p)
                px = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                px = px.reshape(h, w, 4)[::-1]
                y0 = top + (row_h[n] - h) // 2
                region = sheet[y0 : y0 + h, left : left + w]
                a = px[:, :, 3:4]
                region[:, :, :3] = region[:, :, :3] * (1 - a) + px[:, :, :3] * a
                left += w + pad
        top += row_h[n] + pad
    out = bpy.data.images.new("sheet", width=width, height=height, alpha=False)
    out.pixels.foreach_set(sheet[::-1].ravel())
    out.filepath_raw = path
    out.file_format = "PNG"
    out.save()


main()
