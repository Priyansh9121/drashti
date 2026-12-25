"""Shared parts of the Max lower thirds' Blender scenes (alpha.28): a black stage, an orthographic camera over a
1920 x 360 strip, emissive planes with procedural gradients, and the easings the app's choreographies use.

Light only, on black: tools/lt-blender/encode.mjs turns its brightness into alpha, so the clip lays light over the live
panel and words. Nothing is downloaded: built-in nodes only, rendered with --factory-startup (no add-ons).
"""

import json
import math
import os
import sys

import bpy

# The strip: 19.2 x 3.6 units at 100 px a unit. The band is its middle 1/2.4 (y from -0.75 to 0.75); the light may
# glow above and below it.
WIDTH_PX, HEIGHT_PX = 1920, 360
HALF_W, HALF_H = 9.6, 1.8
BAND_TOP = 0.75


def args():
    """The arguments after Blender's own `--`: --out DIR (where the frames go), --blend FILE (a copy of the scene,
    kept outside Git for hand-tweaking; fold any tweak back into the script)."""
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out = argv[argv.index("--out") + 1] if "--out" in argv else os.path.join(os.getcwd(), "lt-frames")
    blend = argv[argv.index("--blend") + 1] if "--blend" in argv else None
    return {"out": os.path.abspath(out), "blend": blend and os.path.abspath(blend)}


# Easings, the same as src/shared/lower-thirds/designs/lower-third-choreographies.ts.
def clamp01(x):
    return 0.0 if x <= 0 else 1.0 if x >= 1 else x


def win(p, a, b):
    return clamp01((p - a) / (b - a))


def out3(x):
    return 1 - (1 - x) ** 3


def in3(x):
    return x**3


def sine(x):
    return 0.5 - 0.5 * math.cos(math.pi * x)


EASES = {"out3": out3, "in3": in3, "sine": sine}
# A light's head starts and ends this far past the strip's edges, out of sight with its glow.
PAST = 1.5


def sweep_x(p, a, b, ease, back=False):
    """Where a light's head is at p: across the strip during a..b of the time (src/shared/lower-thirds/designs/lower-third-max.ts)."""
    w = EASES[ease](win(p, a, b))
    span = 2 * (HALF_W + PAST)
    return HALF_W + PAST - span * w if back else -HALF_W - PAST + span * w


def across(x):
    """How far across the band (0 to 1) x is, as timing.json keeps it."""
    return round(clamp01((x + HALF_W) / (2 * HALF_W)), 4)


def frames_of(ms, fps):
    return round(ms * fps / 1000)


def clear_keys(objs):
    for obj in objs:
        obj.animation_data_clear()
        obj.data.materials[0].node_tree.animation_data_clear()


def stage(fps):
    """A new, empty scene: black world, Eevee, Standard colour (no tone curve), 8-bit PNG frames."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in _engines() else "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = WIDTH_PX, HEIGHT_PX
    # --smoke: a tenth of the size and one sample, to try a script quickly (never shipped).
    smoke = "--smoke" in sys.argv
    scene.render.resolution_percentage = 10 if smoke else 100
    scene.render.fps = fps
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    # No dither: black stays black (encode.mjs makes it clear).
    scene.render.dither_intensity = 0
    scene.eevee.taa_render_samples = 1 if smoke else 16
    world = bpy.data.worlds.new("black")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0, 0, 0, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    scene.world = world
    cam_data = bpy.data.cameras.new("camera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = HALF_W * 2
    cam = bpy.data.objects.new("camera", cam_data)
    cam.location = (0, 0, 10)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene


def _engines():
    return {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}


def glow_material(name, colour, shape, additive=False):
    """An emissive material whose brightness falls off from its middle.

    shape 'round': a soft disc (brightest at the centre, none at the edge); 'bar': along x from none at its left end
    to full at its right, and across y from full in the middle to none at the edges. Its strength is the input
    "Strength" of the node named "emission", keyed per frame.
    """
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    coords = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(coords.outputs["Generated"], sep.inputs["Vector"])

    def math_node(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]

    # Centred coordinates: u, v from -1 to 1 across the plane.
    u = math_node("SUBTRACT", math_node("MULTIPLY", sep.outputs["X"], 2), 1)
    v = math_node("SUBTRACT", math_node("MULTIPLY", sep.outputs["Y"], 2), 1)
    if shape == "round":
        r2 = math_node("ADD", math_node("MULTIPLY", u, u), math_node("MULTIPLY", v, v))
        falloff = math_node("POWER", math_node("MAXIMUM", math_node("SUBTRACT", 1, r2), 0), 3)
    else:
        across = math_node("POWER", math_node("MAXIMUM", math_node("SUBTRACT", 1, math_node("MULTIPLY", v, v)), 0), 4)
        along = math_node("POWER", sep.outputs["X"], 2)
        falloff = math_node("MULTIPLY", across, along)
    emission = nt.nodes.new("ShaderNodeEmission")
    emission.name = "emission"
    emission.inputs["Color"].default_value = (*colour, 1)
    transparent = nt.nodes.new("ShaderNodeBsdfTransparent")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    if additive:
        # Light added to what is behind it, never covering it: its colour times the falloff, on a clear plane.
        tint = nt.nodes.new("ShaderNodeMix")
        tint.data_type = "RGBA"
        tint.blend_type = "MULTIPLY"
        tint.inputs["Factor"].default_value = 1
        nt.links.new(falloff, tint.inputs["A_Color"] if "A_Color" in tint.inputs else tint.inputs[6])
        (tint.inputs["B_Color"] if "B_Color" in tint.inputs else tint.inputs[7]).default_value = (*colour, 1)
        nt.links.new(tint.outputs["Result_Color"] if "Result_Color" in tint.outputs else tint.outputs[2], emission.inputs["Color"])
        add = nt.nodes.new("ShaderNodeAddShader")
        nt.links.new(transparent.outputs[0], add.inputs[0])
        nt.links.new(emission.outputs[0], add.inputs[1])
        nt.links.new(add.outputs[0], out.inputs["Surface"])
    else:
        shader_mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(falloff, shader_mix.inputs["Fac"])
        nt.links.new(transparent.outputs[0], shader_mix.inputs[1])
        nt.links.new(emission.outputs[0], shader_mix.inputs[2])
        nt.links.new(shader_mix.outputs[0], out.inputs["Surface"])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "BLENDED"
    elif hasattr(m, "blend_method"):
        m.blend_method = "BLEND"
    return m


def plane(name, material, z):
    """A 2 x 2 plane (scaled per frame), facing the camera, at height z (higher draws over lower)."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location.z = z
    obj.data.materials.append(material)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def key(obj, frame, x, y, sx, sy, strength, rot=0.0):
    """Place, size and brightness of one plane at one frame (constant between keys: every frame is keyed)."""
    obj.location.x, obj.location.y = x, y
    # A negative width mirrors the plane (a trail brightest at its left end).
    obj.scale = (sx if abs(sx) > 1e-4 else 1e-4, max(sy, 1e-4), 1)
    obj.rotation_euler.z = rot
    obj.keyframe_insert("location", frame=frame)
    obj.keyframe_insert("scale", frame=frame)
    obj.keyframe_insert("rotation_euler", frame=frame)
    node = obj.data.materials[0].node_tree.nodes["emission"]
    node.inputs["Strength"].default_value = max(strength, 0)
    node.inputs["Strength"].keyframe_insert("default_value", frame=frame)


def render_clip(scene, out_dir, clip, frames):
    """Render frames 0..frames-1 as out_dir/clip/0000.png …"""
    scene.frame_start, scene.frame_end = 0, frames - 1
    scene.render.filepath = os.path.join(out_dir, clip, "")
    bpy.ops.render.render(animation=True)


def write_timing(out_dir, timing):
    with open(os.path.join(out_dir, "timing.json"), "w") as f:
        json.dump(timing, f, indent=2)
        f.write("\n")


def save_blend(path):
    if path:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
