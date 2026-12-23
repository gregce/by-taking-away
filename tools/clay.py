# Draws shapes in soft clay with Blender, for a quick look and for the README.
#
# Usage:  python tools/clay.py <shape.ply> <out.png> [angle]      from 6 sides, or from 1 side with an angle
#         python tools/clay.py apart <sit|lie> <out.png> [angle]  the cat, and the pieces of its block around it
# Reads:  the shape, or work/<name>.npz and work/<name>-pieces.npz
import math, os, sys, tempfile
import bpy, numpy as np
from mathutils import Vector
from PIL import Image
from chip import use_graphics_chip

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE, SAMPLES, GROUND = 800, 64, (29, 27, 25)


def start():
    """An empty scene with soft light, drawn by Cycles."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.9, 0.92, 0.95, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.35
    scene.world = world
    use_graphics_chip(scene)
    return scene


def clay(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = material.node_tree.nodes['Principled BSDF']
    surface.inputs['Base Color'].default_value = (*color, 1)
    surface.inputs['Roughness'].default_value = 0.55
    return material


def aim(thing, at):
    thing.rotation_euler = (at - thing.location).to_track_quat('-Z', 'Y').to_euler()


def shoot(scene, angle, height, out, room=1.75, power=520):
    """1 picture of all that stands in the scene, on a dark ground. The light comes from the upper left of the camera."""
    corners = [o.matrix_world @ Vector(c) for o in scene.objects if o.type == 'MESH' for c in o.bound_box]
    middle = Vector([(min(c[k] for c in corners) + max(c[k] for c in corners)) / 2 for k in range(3)])
    size = max((c - middle).length for c in corners)
    a = math.radians(angle)
    view = Vector((math.sin(a) * math.cos(height), -math.cos(a) * math.cos(height), math.sin(height)))

    lens = bpy.data.cameras.new('camera')
    lens.type = 'ORTHO'
    lens.ortho_scale = size * room
    camera = bpy.data.objects.new('camera', lens)
    camera.location = middle + view * size * 5
    lamp = bpy.data.lights.new('lamp', 'AREA')
    lamp.energy = power * size * size
    lamp.size = 1.6 * size
    light = bpy.data.objects.new('lamp', lamp)
    light.location = middle + (view + Vector((-0.9, 0.3, 0.9))).normalized() * size * 4
    for thing in (camera, light):
        scene.collection.objects.link(thing)
        aim(thing, middle)

    scene.camera = camera
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(camera)
    bpy.data.objects.remove(light)
    picture = Image.open(out).convert('RGBA')
    ground = Image.new('RGBA', picture.size, (*GROUND, 255))
    ground.alpha_composite(picture)
    ground.convert('RGB').save(out)


def shape(path, out, angle=None):
    scene = start()
    bpy.ops.wm.ply_import(filepath=os.path.abspath(path))
    thing = bpy.context.selected_objects[0]
    thing.rotation_euler = (math.pi / 2, 0, 0)  # these shapes count y as up, and Blender counts z
    thing.data.polygons.foreach_set('use_smooth', np.ones(len(thing.data.polygons), bool))
    thing.data.materials.clear()
    thing.data.materials.append(clay('clay', (0.78, 0.76, 0.73)))
    bpy.context.view_layer.update()
    if angle is not None:
        return shoot(scene, float(angle), 0.12, os.path.abspath(out))
    sheet = Image.new('RGB', (SIZE * 3, SIZE * 2))
    with tempfile.TemporaryDirectory() as folder:
        for i, (a, height) in enumerate(((0, 0.12), (45, 0.12), (90, 0.12), (180, 0.12), (270, 0.12), (20, 1.1))):
            shoot(scene, a, height, f'{folder}/{i}.png')
            sheet.paste(Image.open(f'{folder}/{i}.png').convert('RGB'), (i % 3 * SIZE, i // 3 * SIZE))
    sheet.save(out)


def solid(scene, name, points, faces, material, smooth=False):
    """Puts a shape into the scene. These shapes count y as up, and Blender counts z."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.c_[points[:, 0], -points[:, 2], points[:, 1]].tolist(), [], faces.tolist())
    mesh.polygons.foreach_set('use_smooth', np.full(len(faces), smooth))
    mesh.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))


def apart(name, out, angle=24):
    """The cat in the middle, and the pieces of its block around it. Those between the cat and the camera are left out."""
    scene = start()
    cat, z = np.load(f'{HERE}/work/{name}.npz'), np.load(f'{HERE}/work/{name}-pieces.npz')
    solid(scene, 'cat', cat['p'], cat['f'], clay('marble', (0.82, 0.80, 0.77)), smooth=True)

    points, faces, owner = z['v'], z['f'], z['piece'][z['f'][:, 0]]
    stones = [
        clay(f'stone {i}', c)
        for i, c in enumerate(((0.40, 0.38, 0.35), (0.36, 0.13, 0.07), (0.30, 0.30, 0.30), (0.44, 0.30, 0.17)))
    ]
    middle = np.array([0, points[:, 1].mean(), 0])
    a = math.radians(float(angle))
    view = np.array([math.sin(a), 0, math.cos(a)])
    for piece in range(owner.max() + 1):
        own, own_faces = np.unique(faces[owner == piece], return_inverse=True)
        away = points[own].mean(0) - middle
        flat = away * [1, 0, 1]
        if flat @ view > 0.25 * np.linalg.norm(flat):
            continue
        solid(scene, f'piece {piece}', points[own] + away * 0.7, own_faces.reshape(-1, 3), stones[piece * 7 % 4])
    bpy.context.view_layer.update()
    shoot(scene, angle, 0.16, os.path.abspath(out), 1.85, 380)


if sys.argv[1] == 'apart':
    apart(*sys.argv[2:5])
else:
    shape(*sys.argv[1:4])
