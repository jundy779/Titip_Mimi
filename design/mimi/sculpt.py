"""Blender 4.3. Run npm run sculpt:mimi at the project root."""
from pathlib import Path
from math import exp
import json
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[2]
folder = root / 'design' / 'mimi'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(folder/'base.glb'), merge_vertices=False)
# Keep vertex order, skinning, UV seams and jaw targets intact across the bake.
def bell(x, w):
    return exp(-(x/w)**2)

def shape(name, x, y, z):
    a = abs(x)
    if name == 'Trunk':
        waist=bell(y+.075,.19)
        shoulder=bell(y-.33,.2)
        return (-.086*waist*x+.033*shoulder*x,0,
                -.043*waist*max(z,0)+.031*shoulder*min(z,0))
    if name == 'Haunch':
        return (-.062*x,0,.038*bell(y+.08,.135)-.025*bell(y-.18,.11))
    if name == 'Head':
        front=max(0,z)*1.7
        return (.034*x*bell(y+.2,.115), .017*bell(a-.27,.16)*bell(y-.19,.09)*front,
                (.028*bell(a-.105,.108)*bell(y+.253,.104)
                 -.016*bell(a-.32,.11)*bell(y-.025,.084))*front)
    if name == 'Foot':
        return (-.068*x,.018*bell(y-.08,.061)*bell(z+.06,.094),
                .022*bell(z-.18,.074)*bell(y+.045,.075)*(1-.88*bell(a-.044,.016)))
    if name == 'Ear':
        return (.045*x*bell(y-.12,.16), .021*bell(y-.55,.078),
                -.028*bell(y-.48,.156)+.026*bell(a-.19,.047)*bell(y-.153,.12))
    if name == 'Bib':
        return (.03*x, .041*bell(a-.21,.052)*bell(y-.14,.13),
                .037*bell(y-.28,.17)*bell(a,.14))
    if name == 'Foreleg':
        return (x*(.092*bell(y-.74,.17)-.06*bell(y-.3,.14)),0,
                -.03*bell(y-.52,.146)+.021*bell(y-.18,.115))
    if name == 'Hindleg':
        return (.07*x*bell(y-.55,.16),0, -.022*bell(y-.31,.106)+.026*bell(y-.69,.12))
    return (0,0,0)

slots={'Head':(0,0,1.6),'Ear':(1.35,0,1.61),'Ruff':(1.4,0,1.23),
       'Trunk':(-1.4,0,1.5),'Bib':(-2.35,0,1),'Haunch':(-.81,0,.26),
       'Tail':(-2,0,0),'Foot':(.1,0,.12),'Foreleg':(.83,0,0),'Hindleg':(1.44,0,0)}
rig_names={6:'Trunk',15:'Tail',3:'Foreleg',4:'Hindleg'}
for ob in list(bpy.context.scene.objects):
    if ob.type!='MESH' or ob.name.startswith('Icosphere'):
        continue
    name=rig_names.get(len(ob.vertex_groups),ob.name)
    ob['mimi_part']=name
    ob.name='Mimi.'+name
    ob.data.name=name
    parent=ob.parent if ob.parent and ob.parent.type=='ARMATURE' else ob
    parent.location=Vector(slots[name])
    mesh=ob.data
    # Retain the import basis as an editable reference for later revisions.
    ref=mesh.attributes.new('mimi_basis','FLOAT_VECTOR','POINT')
    for v in mesh.vertices:
        ref.data[v.index].vector=v.co
        dx,dy,dz=shape(name,v.co.x,v.co.z,-v.co.y)
        delta=Vector((dx,-dz,dy))
        v.co+=delta
        if mesh.shape_keys:
            for key in mesh.shape_keys.key_blocks:
                key.data[v.index].co+=delta
    mesh.update()
    for face in mesh.polygons:
        face.use_smooth=True
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'Mimi.blend'),compress=True)
