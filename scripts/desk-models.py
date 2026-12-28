"""Rebuild the small foreground props with Blender 4.5.
Run from the project root with blender -b --factory-startup -P scripts/desk-models.py.
Distances are in the same decimetres as the live desk. Z points up in Blender.
"""
import bpy
from math import sin, cos, pi, exp
from mathutils import Vector
from pathlib import Path

target = Path.cwd() / "assets" / "scenes"
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, metal=0, rough=.46):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    surface = mat.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = (*color, 1)
    surface.inputs["Metallic"].default_value = metal
    surface.inputs["Roughness"].default_value = rough
    return mat

def surface(name, mat, u, v, point, close=True):
    vertices = [point(i/u, j/v) for j in range(v+1) for i in range(u if close else u+1)]
    width = u if close else u+1
    faces = []
    for j in range(v):
        for i in range(u):
            a, b = j*width+i, j*width+(i+1)%width
            faces.append((a,b,b+width,a+width))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj

def revolve(name, mat, section, count=72):
    def point(s,t):
        r,z = section[round(t*(len(section)-1))]
        return r*cos(s*pi*2),r*sin(s*pi*2),z
    return surface(name,mat,count,len(section)-1,point)

def tube(name,mat,r,coords):
    crv=bpy.data.curves.new(name,"CURVE")
    crv.dimensions="3D"
    crv.bevel_depth=r
    crv.bevel_resolution=3
    crv.resolution_u=10
    spl=crv.splines.new("BEZIER")
    spl.bezier_points.add(len(coords)-1)
    for b,co in zip(spl.bezier_points,coords):
        b.co=co
        b.handle_left_type=b.handle_right_type="AUTO"
    obj=bpy.data.objects.new(name,crv)
    bpy.context.collection.objects.link(obj)
    crv.materials.append(mat)
    return obj

def ring(r,z,radius,mat):
    revolve("Turned edge",mat,[(r+radius*cos(i*pi/6),z+radius*sin(i*pi/6)) for i in range(13)],96)

def save(name):
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.context.object.name=name
    bpy.ops.export_scene.gltf(filepath=str(target/(name+".glb")), export_format="GLB",export_yup=True,export_cameras=False,export_lights=False, export_texcoords=False,export_tangents=False)
    bpy.ops.object.delete()

brass=material("Burnished bronze",(.36,.179,.053),.86,.3)
gilt=material("Polished edge",(.66,.397,.146),.85,.18)
oxide=material("Recess",(.052,.022,.009),.66,.43)
wax=material("Beeswax",(.98,.762,.482),0,.51)
ivory=material("Cooling wax",(1,.877,.613),0,.48)
char=material("Wick",(.026,.010,.005))

# Broad shallow saucer, rolled rim and a cast finger grip.
revolve("Tray",brass,[(.001,.01),(.41,.01),(.453,.013),(.48,.02),(.557,.043),(.61,.077),(.63,.106),(.626,.125),(.618,.13),(.6,.12),(.55,.092),(.48,.077),(.34,.065),(.24,.069),(.138,.087),(.001,.085)],120)
for r,z,d,m in [(.625,.12,.014,gilt),(.594,.109,.008,oxide),(.519,.086,.008,gilt),(.351,.066,.006,oxide),(.28,.068,.008,gilt),(.241,.073,.005,oxide),(.452,.012,.01,oxide)]:
    ring(r,z,d,m)
revolve("Socket",brass,[(.203,.065),(.235,.081),(.229,.097),(.186,.12),(.177,.17),(.168,.207),(.174,.28),(.199,.3),(.2,.313),(.17,.319),(.154,.31),(.149,.288),(.15,.06)])
for z in [.103,.151,.266,.308]: ring(.176 if z!=.308 else .197,z,.01,gilt)
tube("Handle",brass,.026,[(.57,0,.11),(.718,0,.118),(.89,0,.238),(.83,0,.39),(.675,0,.346),(.614,0,.218),(.65,0,.125)])
tube("Thumb catch",gilt,.019,[(.66,0,.365),(.764,0,.416),(.93,0,.389)])
def wax_profile(u,t):
    a=2*pi*u
    top=1.702+.019*sin(a*4.0)+.024*sin(a*3.0)-.047*cos(a)
    profile=[(.147,.24),(.149,.322),(.148,1.08),(.15,1.48),(.152,top-.06),(.145,top-.016),(.136,top),(.116,top-.009),(.097,top-.044),(.056,1.615),(.001,1.615)]
    r,z=profile[round(t*(len(profile)-1))]
    return r*cos(a),r*sin(a),z
surface("Pillar",wax,84,10,wax_profile)
def runnel(u,t):
    a=2*pi*u
    top=1.702+.019*sin(a*4)+.024*sin(a*3)-.047*cos(a)
    run=sum(h*exp(-((a-k)/w)**2) for k,h,w in [(1.12,.089,.093),(2.17,.39,.14),(4.85,.227,.123),(5.17,.065,.128),(5.87,.318,.113)])
    z=top-.008-(.028+run)*(1-t)
    r=.146+.012*sin(pi*t)**.37
    return r*cos(a),r*sin(a),z
surface("Drips",ivory,160,8,runnel)
tube("Charred thread",char,.011,[(0,0,1.61),(.005,0,1.704),(-.012,0,1.75)])
save("chamberstick")

# Fluted scallop valves. Slightly different ribs and outer edge on either side.
pink=material("Coral nacre",(.83,.407,.209),.12,.29)
milk=material("Pearl",(.97,.812,.621),.06,.23)
for side in [-1,1]:
    def scallop(u,v):
        a=(u-.5)*2.38
        flute=sin(u*pi*34)**2
        r=(.017+v*(.496-.091*a*a+.016*flute))
        z=.052+v*.017+side*(.093*sin(pi*v)**.74*(1-.45*a*a)+.019*flute*v**.74)
        return (r*sin(a),r*cos(a)-.245,z)
    surface("Scallop",milk if side<0 else pink,112,17,scallop,False)
save("scallop")
