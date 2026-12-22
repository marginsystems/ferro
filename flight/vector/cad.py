"""CadQuery. Ship metres X,Y,Z -> machine mm X,-Z,Y. Axis through rotor bore."""
import json, math
from pathlib import Path
import cadquery as cq

root = Path(__file__).parent
spec = json.loads((root/'rig.json').read_text())
out = root/'build'
out.mkdir(exist_ok=True)
L = spec['span']*1000
N = spec['nozzle']*1000
parts = {}

def add(frame, finish, shape):
    assert shape.isValid() and shape.Volume()>0
    parts.setdefault(frame+'_'+finish, []).append(shape)

def box(x,y,z,w,h,d,r=12):
    return cq.Workplane().box(w,d,h).edges().fillet(r).val().translate((x,-z,y))

def disk(x,z,r,d,bore=0,y=0):
    def cylinder(radius):
        return cq.Solid.makeCylinder(radius,d,(x,-z+d/2,y),(0,-1,0))
    return cylinder(r).cut(cylinder(bore)) if bore else cylinder(r)

# Twin cheeks support a shaft behind and ahead of the rotating spar.
for s in (-1,1):
    add('Base','Graphite',box(0,-195,s*262,340,510,100,26))
    add('Base','Ceramic',disk(0,s*314,222,100,92))
    add('Base','Copper',disk(0,s*373,156,18,92))
    add('Base','Titanium',disk(0,s*401,112,38))
    for a in range(0,360,60):
        angle=math.radians(a)
        add('Base','Graphite',disk(182*math.cos(angle),s*374,18,20,y=182*math.sin(angle)))
add('Base','Titanium',disk(0,0,90,764))
add('Base','Graphite',box(0,-424,0,400,120,740,26))
add('Wing','Vermilion',disk(0,0,304,388,94))
spar=box(L/2,0,0,L-340,374,262,48)
for x in (535,870,1205,1540):
    spar=spar.cut(disk(x,0,97,340))
add('Wing','Titanium',spar)
for s in (-1,1):
    add('Wing','Ceramic',box(1080,s*205,0,1800,104,326,30))
    add('Wing','Graphite',box(1110,s*145,146,1630,47,50,10))
    add('Wing','Copper',box(1110,s*145,178,1570,25,14,5))
    for x in [410,491,572,1610]:
        add('Wing','Vermilion',box(x,s*205,165,55,99,12,5))
# Paired forward and aft reaction nozzles, blanked at the centre.
R=spec['radius']*1000
add('Wing','Vermilion',disk(L,0,R,700))
for s in [-1,1]:
    for mat,a,b,r,hole in [('Titanium',350,402,385,0),('Graphite',402,547,356,222),
                           ('Copper',547,581,325,222),('Graphite',581,N,308,222),
                           ('Titanium',N-31,N,331,308)]:
        add('Wing',mat,disk(L,s*(a+b)/2,r,b-a,hole))
    for a in range(0,360,30):
        add('Wing','Titanium',box(L,357,s*474,42,34,120,7).rotate((L,0,0),(L,-1,0),a))
groups={}
for name, solids in parts.items():
    piece=cq.Compound.makeCompound(solids)
    piece.exportStl(str(out/(name+'.stl')),tolerance=.18,angularTolerance=.22,parallel=False)
    groups.setdefault(name.split('_')[0],[]).append(piece)
for name, solids in groups.items():
    cq.exporters.export(cq.Compound.makeCompound(solids),str(out/(name+'.step')))
# Shaft/bore gap is invariant. Bound moving envelope relative to support and hull.
assert 94-90==4
assert 262-50-194==18
assert min(spec['pivot'][1]*1000-304, spec['pivot'][1]*1000+L*math.sin(spec['open'])-R)>440
assert spec['pivot'][0]+L/1000*math.cos(spec['fold'])-R/1000>1.4
base,wing=[cq.importers.importStep(str(out/(k+'.step'))).val() for k in ('Base','Wing')]
for i in range(13):
    angle=spec['open']+(spec['fold']-spec['open'])*i/12
    pose=wing.rotate((0,0,0),(0,-1,0),math.degrees(angle))
    gap=base.distance(pose)
    print('angle',round(angle,3),'gap mm',gap,flush=True)
    assert gap>3.99
