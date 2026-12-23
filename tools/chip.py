# Lets Blender draw with the graphics chip, whatever kind this computer has.
import bpy


def use_graphics_chip(scene):
    """Takes the first kind that Blender finds. When there is none, the processor draws, which takes much longer."""
    settings = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            settings.compute_device_type = kind
        except TypeError:  # this Blender does not know that kind
            continue
        settings.get_devices()
        if any(d.type == kind for d in settings.devices):
            for d in settings.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            return
    scene.cycles.device = 'CPU'
