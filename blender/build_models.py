"""Builds the detailed equipment models of the simulator in Blender and exports them as glTF (.glb).

Run headless (no need to open Blender):
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python blender/build_models.py -- public/models

Each model is centred on its axis with its base at z = 0, sized in metres for a "unit" machine
(the simulator rescales it). The rotating part is an object named "Rotor" so the web
app can spin it at the real speed of the machine.
"""
import bpy
import bmesh
import math
import os
import sys

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "public/models"
os.makedirs(OUT, exist_ok=True)
TAU = math.tau


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


_mats = {}


def mat(name, color, metal=0.0, rough=0.5):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    _mats[name] = m
    return m


def M():
    return {
        "steel": mat("Steel", (0.55, 0.58, 0.62), 1.0, 0.35),
        "dark": mat("DarkSteel", (0.18, 0.2, 0.22), 1.0, 0.45),
        "bronze": mat("Runner", (0.78, 0.58, 0.26), 1.0, 0.28),
        "paint": mat("SpiralPaint", (0.24, 0.36, 0.48), 0.2, 0.5),
        "red": mat("GeneratorPaint", (0.55, 0.12, 0.1), 0.1, 0.45),
        "concrete": mat("Concrete", (0.62, 0.61, 0.58), 0.0, 0.9),
        "green": mat("TransformerPaint", (0.33, 0.4, 0.32), 0.2, 0.55),
        "porcelain": mat("Porcelain", (0.42, 0.22, 0.13), 0.0, 0.25),
        "copper": mat("Copper", (0.72, 0.42, 0.22), 1.0, 0.3),
        "yellow": mat("SafetyYellow", (0.85, 0.65, 0.1), 0.1, 0.5),
    }


def setmat(obj, m):
    obj.data.materials.clear()
    obj.data.materials.append(m)
    return obj


def parent(obj, p):
    if p is not None:
        obj.parent = p
    return obj


def cyl(r, depth, loc=(0, 0, 0), rot=(0, 0, 0), m=None, verts=48, p=None, r2=None, name=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    if name:
        o.name = name
    if m:
        setmat(o, m)
    smooth(o)
    return parent(o, p)


def box(size, loc=(0, 0, 0), rot=(0, 0, 0), m=None, p=None, name=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    if name:
        o.name = name
    if m:
        setmat(o, m)
    return parent(o, p)


def sphere(r, loc=(0, 0, 0), scale=(1, 1, 1), m=None, p=None, seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.active_object
    o.scale = scale
    if m:
        setmat(o, m)
    smooth(o)
    return parent(o, p)


def torus(R, r, loc=(0, 0, 0), rot=(0, 0, 0), m=None, p=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=loc, rotation=rot, major_segments=64, minor_segments=16)
    o = bpy.context.active_object
    if m:
        setmat(o, m)
    smooth(o)
    return parent(o, p)


def smooth(o):
    for poly in o.data.polygons:
        poly.use_smooth = True


def empty(name, loc=(0, 0, 0)):
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=loc)
    e = bpy.context.active_object
    e.name = name
    return e


def twisted_blade(length, width, thick, twist, loc, rot, m, p):
    """A thin blade with a twist (Simple Deform modifier), like a runner blade."""
    b = box((length, width, thick), loc=(0, 0, 0), m=m)
    bpy.ops.object.transform_apply(scale=True)
    me = b.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
    bm.to_mesh(me)
    bm.free()
    mod = b.modifiers.new("twist", "SIMPLE_DEFORM")
    mod.deform_method = "TWIST"
    mod.angle = twist
    mod.deform_axis = "X"
    bpy.context.view_layer.objects.active = b
    bpy.ops.object.modifier_apply(modifier=mod.name)
    b.location = loc
    b.rotation_euler = rot
    smooth(b)
    return parent(b, p)


def spiral_case(R, r0, turns=0.92, m=None, name="SpiralCase"):
    """Snail-shaped casing: a tube whose section shrinks as it wraps around the runner."""
    bm = bmesh.new()
    n_path, n_sec = 96, 24
    rings = []
    for i in range(n_path + 1):
        f = i / n_path
        th = f * turns * TAU
        r = r0 * (1 - 0.78 * f) + 0.02
        c = R + r * 0.9
        ring = []
        for j in range(n_sec):
            a = j / n_sec * TAU
            x = (c + r * math.cos(a)) * math.cos(th)
            y = (c + r * math.cos(a)) * math.sin(th)
            z = r * math.sin(a)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(n_path):
        for j in range(n_sec):
            a, b = rings[i][j], rings[i][(j + 1) % n_sec]
            c_, d = rings[i + 1][(j + 1) % n_sec], rings[i + 1][j]
            bm.faces.new((a, b, c_, d))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    smooth(o)
    if m:
        setmat(o, m)
    return o


def export(name):
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True)
    print("EXPORTED", path, os.path.getsize(path), "bytes")


# ---------------------------------------------------------------- Francis
def build_francis():
    reset(); m = M()
    root = empty("Francis")
    z0 = 1.6  # runner centre height
    sc = spiral_case(2.1, 1.25, m=m["paint"]); sc.location.z = z0; parent(sc, root)
    # inlet pipe joining the penstock
    cyl(1.27, 3.0, loc=(3.35, -1.5, z0), rot=(math.pi / 2, 0, 0), m=m["paint"], p=root)
    cyl(1.35, 0.2, loc=(3.35, -2.95, z0), rot=(math.pi / 2, 0, 0), m=m["dark"], p=root)
    # stay ring and guide vanes (wicket gates)
    torus(1.95, 0.12, loc=(0, 0, z0 + 0.45), m=m["steel"], p=root)
    torus(1.95, 0.12, loc=(0, 0, z0 - 0.45), m=m["steel"], p=root)
    for i in range(20):
        a = i / 20 * TAU
        box((0.5, 0.06, 0.9), loc=(1.7 * math.cos(a), 1.7 * math.sin(a), z0), rot=(0, 0, a + 1.1), m=m["steel"], p=root)
    # head cover
    cyl(1.6, 0.25, loc=(0, 0, z0 + 0.65), m=m["steel"], p=root)
    # runner (rotor)
    rotor = empty("Rotor", (0, 0, 0)); parent(rotor, root)
    cyl(1.2, 0.18, loc=(0, 0, z0 + 0.38), m=m["bronze"], p=rotor)            # crown
    cyl(1.25, 0.6, loc=(0, 0, z0 - 0.25), r2=0.95, m=m["bronze"], p=rotor)   # band (cone)
    for i in range(13):
        a = i / 13 * TAU
        twisted_blade(0.75, 0.55, 0.05, 0.9, (0.75 * math.cos(a), 0.75 * math.sin(a), z0), (0.35, 0.0, a), m["bronze"], rotor)
    cyl(0.32, 0.7, loc=(0, 0, z0 - 0.55), r2=0.08, m=m["bronze"], p=rotor)   # nose cone
    cyl(0.28, 3.2, loc=(0, 0, z0 + 2.2), m=m["steel"], p=rotor)             # shaft
    # draft tube (diverging cone)
    cyl(1.0, 1.6, loc=(0, 0, z0 - 1.35), r2=1.3, m=m["concrete"], p=root)
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and o.parent is None:
            o.parent = root
    bpy.context.view_layer.update()
    export("francis")


# ---------------------------------------------------------------- Kaplan
def build_kaplan():
    reset(); m = M()
    root = empty("Kaplan")
    z0 = 1.8
    sc = spiral_case(2.4, 1.15, turns=0.75, m=m["concrete"]); sc.location.z = z0; parent(sc, root)
    for i in range(24):
        a = i / 24 * TAU
        box((0.55, 0.06, 1.0), loc=(2.0 * math.cos(a), 2.0 * math.sin(a), z0), rot=(0, 0, a + 1.0), m=m["steel"], p=root)
    torus(2.0, 0.1, loc=(0, 0, z0 + 0.55), m=m["steel"], p=root)
    cyl(1.9, 0.25, loc=(0, 0, z0 + 0.75), m=m["steel"], p=root)
    # discharge ring (transparent look comes from the web app)
    cyl(1.55, 0.9, loc=(0, 0, z0 - 0.75), m=m["dark"], verts=64, p=root)
    rotor = empty("Rotor"); parent(rotor, root)
    sphere(0.55, loc=(0, 0, z0 - 0.6), scale=(1, 1, 1.25), m=m["bronze"], p=rotor)
    for i in range(5):
        a = i / 5 * TAU
        twisted_blade(1.0, 0.85, 0.06, 0.7, (0.95 * math.cos(a), 0.95 * math.sin(a), z0 - 0.65), (0.35, 0, a), m["bronze"], rotor)
    cyl(0.3, 3.0, loc=(0, 0, z0 + 1.4), m=m["steel"], p=rotor)
    cyl(1.45, 2.0, loc=(0, 0, z0 - 2.2), r2=1.9, m=m["concrete"], p=root)
    export("kaplan")


# ---------------------------------------------------------------- Pelton
def build_pelton():
    reset(); m = M()
    root = empty("Pelton")
    z0 = 2.0
    rotor = empty("Rotor"); parent(rotor, root)
    cyl(1.25, 0.35, loc=(0, 0, z0), m=m["bronze"], p=rotor)
    for i in range(22):
        a = i / 22 * TAU
        bucket = empty(f"Bucket{i}"); parent(bucket, rotor)
        bucket.location = (1.45 * math.cos(a), 1.45 * math.sin(a), z0)
        bucket.rotation_euler = (0, 0, a)
        sphere(0.24, loc=(0, 0.13, 0), scale=(1.0, 0.75, 1.3), m=m["bronze"], p=bucket, seg=16)
        sphere(0.24, loc=(0, -0.13, 0), scale=(1.0, 0.75, 1.3), m=m["bronze"], p=bucket, seg=16)
    cyl(0.22, 3.0, loc=(0, 0, z0 + 1.4), m=m["steel"], p=rotor)
    # distributor ring pipe and 5 nozzles with deflectors
    torus(2.9, 0.28, loc=(0, 0, z0), m=m["paint"], p=root)
    for j in range(5):
        a = j / 5 * TAU
        nozzle = empty(f"Nozzle{j}"); parent(nozzle, root)
        nozzle.location = (2.3 * math.cos(a), 2.3 * math.sin(a), z0)
        nozzle.rotation_euler = (0, 0, a + math.pi / 2)
        cyl(0.22, 0.9, loc=(0, 0, 0), rot=(0, math.pi / 2, 0), r2=0.1, m=m["steel"], p=nozzle)
        box((0.15, 0.4, 0.4), loc=(-0.55, 0, 0.25), m=m["yellow"], p=nozzle)
    # housing (pit liner) and floor
    cyl(3.3, 0.25, loc=(0, 0, z0 + 0.9), m=m["steel"], p=root)
    cyl(3.3, 0.6, loc=(0, 0, 0.3), m=m["concrete"], p=root)
    export("pelton")


# ---------------------------------------------------------------- Bulb
def build_bulb():
    reset(); m = M()
    root = empty("Bulb")
    zc = 3.0
    # bulb capsule (horizontal along X) holding the generator
    sphere(1.6, loc=(-1.6, 0, zc), scale=(2.4, 1, 1), m=m["red"], p=root).name = "GeneratorBulb"
    cyl(0.5, 3.0, loc=(-2.5, 0, zc + 1.9), m=m["concrete"], p=root)      # access shaft / stay column
    # distributor cone (guide vanes)
    cyl(2.6, 1.2, loc=(1.4, 0, zc), rot=(0, math.pi / 2, 0), r2=2.0, m=m["dark"], verts=64, p=root)
    for i in range(16):
        a = i / 16 * TAU
        box((0.8, 0.05, 0.7), loc=(1.4, 1.75 * math.cos(a), zc + 1.75 * math.sin(a)), rot=(a, 0.4, 0), m=m["steel"], p=root)
    rotor = empty("Rotor", (2.6, 0, zc)); parent(rotor, root)
    sphere(0.7, loc=(0, 0, 0), scale=(1.2, 1, 1), m=m["bronze"], p=rotor)
    for i in range(4):
        a = i / 4 * TAU
        twisted_blade(1.5, 1.0, 0.07, 0.6, (0, 1.25 * math.cos(a), 1.25 * math.sin(a)), (a + math.pi / 2, 0.3, 0), m["bronze"], rotor)
    cyl(2.15, 1.3, loc=(2.6, 0, zc), rot=(0, math.pi / 2, 0), m=m["steel"], verts=64, p=root)
    cyl(2.15, 3.0, loc=(4.7, 0, zc), rot=(0, math.pi / 2, 0), r2=2.7, m=m["concrete"], verts=64, p=root)
    export("bulb")


# ---------------------------------------------------------------- Generator (vertical, salient poles)
def build_generator():
    reset(); m = M()
    root = empty("Generator")
    cyl(2.6, 2.2, loc=(0, 0, 1.1), m=m["red"], verts=64, p=root)            # stator frame
    for i in range(24):
        a = i / 24 * TAU
        box((0.12, 0.2, 2.2), loc=(2.62 * math.cos(a), 2.62 * math.sin(a), 1.1), rot=(0, 0, a), m=m["red"], p=root)
    cyl(2.3, 0.15, loc=(0, 0, 2.28), m=m["dark"], p=root)
    # upper bracket (spider arms)
    for i in range(6):
        a = i / 6 * TAU
        box((3.2, 0.25, 0.35), loc=(1.6 * math.cos(a), 1.6 * math.sin(a), 2.5), rot=(0, 0, a), m=m["yellow"], p=root)
    cyl(0.8, 0.5, loc=(0, 0, 2.6), m=m["yellow"], p=root)                   # thrust bearing housing
    cyl(0.55, 0.8, loc=(0, 0, 3.2), m=m["dark"], p=root)                    # exciter
    # rotor visible through vents
    rotor = empty("Rotor"); parent(rotor, root)
    cyl(0.25, 1.0, loc=(0, 0, 3.9), m=m["steel"], p=rotor)
    for i in range(12):
        a = i / 12 * TAU
        box((0.3, 0.08, 0.15), loc=(0.45 * math.cos(a), 0.45 * math.sin(a), 3.65), rot=(0, 0, a), m=m["copper"], p=rotor)
    export("generator")


# ---------------------------------------------------------------- Step-up transformer
def build_transformer():
    reset(); m = M()
    root = empty("Transformer")
    box((3.2, 2.0, 2.6), loc=(0, 0, 1.6), m=m["green"], p=root)                     # tank
    box((3.4, 2.2, 0.2), loc=(0, 0, 3.0), m=m["green"], p=root)                     # cover
    box((3.6, 2.4, 0.3), loc=(0, 0, 0.15), m=m["concrete"], p=root)                 # plinth
    for side in (-1, 1):                                                               # radiator banks
        for k in range(7):
            box((0.06, 0.9, 2.2), loc=(-1.2 + k * 0.4, side * 1.55, 1.6), m=m["green"], p=root)
        box((2.8, 0.1, 0.12), loc=(0, side * 1.15, 2.6), m=m["green"], p=root)
        box((2.8, 0.1, 0.12), loc=(0, side * 1.15, 0.6), m=m["green"], p=root)
    cyl(0.35, 2.4, loc=(0.2, 0, 3.75), rot=(0, math.pi / 2, 0), m=m["green"], p=root)  # conservator
    box((0.12, 0.12, 0.6), loc=(1.0, 0, 3.35), m=m["green"], p=root)
    for i in range(3):                                                                 # HV bushings with sheds
        x = -1.0 + i * 1.0
        cyl(0.13, 1.8, loc=(x, -0.45, 4.0), r2=0.07, m=m["porcelain"], verts=16, p=root)
        for s in range(7):
            torus(0.16 - s * 0.01, 0.035, loc=(x, -0.45, 3.3 + s * 0.22), m=m["porcelain"], p=root)
        sphere(0.08, loc=(x, -0.45, 4.95), m=m["copper"], p=root, seg=12)
    for i in range(3):                                                                 # LV bushings
        cyl(0.08, 0.5, loc=(-0.6 + i * 0.6, 0.55, 3.35), m=m["porcelain"], verts=12, p=root)
    export("transformer")


for fn in (build_francis, build_kaplan, build_pelton, build_bulb, build_generator, build_transformer):
    fn()
print("ALL DONE")
