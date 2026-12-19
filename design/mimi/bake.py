"""Bake rest-pose offsets without retargeting Blender bone axes."""
from pathlib import Path
import bpy, json
root=Path(__file__).resolve().parents[2]
deltas={}
for ob in bpy.context.scene.objects:
    if not ob.get('mimi_part'):
        continue
    name=ob['mimi_part']
    ref=ob.data.attributes['mimi_basis'].data
    packed=[]
    for v in ob.data.vertices:
        delta=v.co-ref[v.index].vector
        packed.extend(round(value*10000) for value in (delta.x,delta.z,-delta.y))
    if any(packed):
        deltas[name]=packed
assert len(deltas)>=8, 'Missing original meshes'
(root/'src/game/mimi-sculpt.json').write_text(json.dumps(deltas,sort_keys=True,separators=(',',':'))+'\n')
