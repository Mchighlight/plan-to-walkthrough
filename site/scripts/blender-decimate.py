# Optional: cut a heavy GLB down before the model step, with Blender running headless.
#
#   nice -n 10 blender --background --factory-startup --python site/scripts/blender-decimate.py -- \
#       in.glb out.glb [ratio] [min_tris]
#
# ratio     share of triangles to keep on each heavy mesh (default 0.5)
# min_tris  meshes with fewer triangles than this are left alone (default 2000), so walls,
#           floors and the ROOM_/SPAWN_ markers keep their exact shape
#
# Runs without a window and without add-ons (only Blender's bundled glTF importer/exporter).
# Group names and markers are kept. Run it on a copy, never on your only export.
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if len(argv) < 2:
    print("usage: blender --background --factory-startup --python blender-decimate.py -- in.glb out.glb [ratio] [min_tris]")
    sys.exit(2)
src, dst = argv[0], argv[1]
ratio = float(argv[2]) if len(argv) > 2 else 0.5
min_tris = int(argv[3]) if len(argv) > 3 else 2000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


before = 0
after = 0
touched = 0
seen = set()
for obj in bpy.context.scene.objects:
    if obj.type != "MESH" or obj.data.name in seen:
        continue
    seen.add(obj.data.name)
    n = tri_count(obj)
    before = before + n
    if n < min_tris:
        after = after + n
        continue
    mod = obj.modifiers.new("decimate", "DECIMATE")
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    after = after + tri_count(obj)
    touched = touched + 1

bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_extras=False, export_apply=True)
print(f"decimate: {touched} meshes reduced, triangles {before} -> {after} (ratio {ratio}, min {min_tris})")
