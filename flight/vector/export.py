"""Finish local STL groups with Kestrel's textured PBR finishes."""
from pathlib import Path
import bpy
root=Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root.parent/'kestrel.glb'))
for obj in list(bpy.context.scene.objects):
    bpy.data.objects.remove(obj,do_unlink=True)
for path in sorted((root/'build').glob('*.stl')):
    bpy.ops.wm.stl_import(filepath=str(path),global_scale=.001,forward_axis='Y',up_axis='Z')
    obj=bpy.context.object
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    obj.name=path.stem
    obj.data.materials.append(bpy.data.materials[path.stem.split('_')[1]])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=.000002)
    bpy.ops.uv.cube_project(cube_size=1.35)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=.64)
bpy.ops.export_scene.gltf(filepath=str(root/'jets.glb'),export_format='GLB',export_yup=True,export_tangents=True)
