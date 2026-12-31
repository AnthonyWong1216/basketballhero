"""Convert MakeHuman and CMU BVH inputs to self-contained browser assets."""
import json
import math
import re
import sys
from pathlib import Path

source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / 'assets'
output.mkdir(exist_ok=True)

body, faces = [], []
group = ''
for line in (source / 'base.obj').read_text().splitlines():
    if line.startswith('v '):
        body.append(list(map(float, line.split()[1:4])))
    elif line.startswith('g '):
        group = line.split()[1]
    elif line.startswith('f ') and group == 'body':
        face = [int(v.split('/')[0]) - 1 for v in line.split()[1:]]
        faces.extend([[face[0], face[i], face[i+1]] for i in range(1, len(face)-1)])
for line in (source / 'asian-male-young.target').read_text().splitlines():
    if line and line[0].isdigit():
        index, *offset = line.split()
        i = int(index)
        body[i] = [a+float(b) for a,b in zip(body[i], offset)]
used = sorted({i for f in faces for i in f})
bottom = min(body[i][1] for i in used)
factor = 1.83 / (max(body[i][1] for i in used)-bottom)
body = [[x*factor,(y-bottom)*factor,z*factor] for x,y,z in body]

rig = json.loads((source/'default.mhskel').read_text())
weights = json.loads((source/'default_weights.mhw').read_text())['weights']
# (MakeHuman joint, parent in reduced skin, CMU joint)
joints = [('spine05',-1,'Hips'),('spine03',0,'Spine'),('spine01',1,'Spine1'),
          ('neck01',2,'Neck'),('head',3,'Head')]
aliases = {'root':0,'spine04':0,'spine02':1,'neck02':3,'neck03':3}
for side, limb in [('L','Left'),('R','Right')]:
    first=len(joints)
    joints.extend([(f'{name}.{side}',parent,limb+target) for name,parent,target in [
        ('clavicle',2,'Shoulder'),('upperarm01',first,'Arm'),
        ('lowerarm01',first+1,'ForeArm'),('wrist',first+2,'Hand'),
        ('upperleg01',0,'UpLeg'),('lowerleg01',first+4,'Leg'),('foot',first+5,'Foot')]])
    for name,target in [('shoulder01',0),('upperarm02',1),('lowerarm02',2),('pelvis',4),('upperleg02',4),('lowerleg02',5)]:
        aliases[f'{name}.{side}']=first+target
aliases.update({name:i for i,(name,_,_) in enumerate(joints)})
def nearest(name):
    return aliases[name] if name in aliases else nearest(rig['bones'][name]['parent'])

blend = [{} for _ in body]
for name, entries in weights.items():
    target=nearest(name)
    for i,w in entries:
        blend[i][target]=blend[i].get(target,0)+w
def avg(group):
    pts=[body[i] for i in rig['joints'][group]]
    return [sum(p[k] for p in pts)/len(pts) for k in range(3)]

rest = [[avg(rig['bones'][name]['head']),parent,target] for name,parent,target in joints]
lookup={i:k for k,i in enumerate(used)}
mesh=[]
for i in used:
    x,y,z=body[i]
    entries=sorted(blend[i].items(),key=lambda kv:-kv[1])[:4] or [(0,1)]
    total=sum(w for _,w in entries)
    entries += [(0,0)]*(4-len(entries))
    mesh.extend([round(x,5),round(y,5),round(z,5),*[j for j,_ in entries],*[round(w/total,4) for _,w in entries]])

def mul(a,b):
    return [[sum(a[i][k]*b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
def transform(m,v):
    return [sum(a*b for a,b in zip(row,v)) for row in m]
def rot(axis,value):
    c,s=math.cos(math.radians(value)),math.sin(math.radians(value))
    return {'X':[[1,0,0],[0,c,-s],[0,s,c]],'Y':[[c,0,s],[0,1,0],[-s,0,c]],'Z':[[c,-s,0],[s,c,0],[0,0,1]]}[axis]
identity=[[1,0,0],[0,1,0],[0,0,1]]

def load_bvh(name):
    header, data = (source/f'{name}.bvh').read_text().split('MOTION')
    tokens=iter(re.findall(r'[^\s{}]+|[{}]',header))
    assert next(tokens)=='HIERARCHY' and next(tokens)=='ROOT'
    nodes=[]
    def read(name,parent):
        assert next(tokens)=='{' and next(tokens)=='OFFSET'
        offset=[float(next(tokens)) for _ in range(3)]
        if name:
            assert next(tokens)=='CHANNELS'
            channels=[next(tokens) for _ in range(int(next(tokens)))]
            index=len(nodes)
            nodes.append((name,parent,offset,channels))
        while (token:=next(tokens))!='}':
            if token=='JOINT': read(next(tokens),index)
            elif token=='End':
                assert next(tokens)=='Site'
                read(None,index)
    read(next(tokens),-1)
    _,_,*rows=data.strip().splitlines()
    frames=[]
    for row in rows[1::4]:  # 120 Hz source, 30 Hz browser samples; skip inserted T-pose.
        values=iter(map(float,row.split())); positions=[]; rotations=[]
        for _,parent,offset,channels in nodes:
            t=offset.copy(); m=identity
            for channel in channels:
                value=next(values)
                if channel.endswith('position'): t['XYZ'.index(channel[0])]+=value
                else: m=mul(m,rot(channel[0],value))
            if parent>=0:
                t=[a+b for a,b in zip(positions[parent],transform(rotations[parent],t))]
                m=mul(rotations[parent],m)
            positions.append(t); rotations.append(m)
        frames.append(positions)
    return {n:i for i,(n,*_) in enumerate(nodes)}, frames

clips={}
for kind, name in [('forward','06_02'),('backward','06_06'),('side','06_08'),('idle','06_13'),('shoot','124_05')]:
    ids,frames=load_bvh(name)
    relative=[]
    for frame in frames:
        root=frame[ids['Hips']]
        left,right=(frame[ids[n]] for n in ['LeftShoulder','RightShoulder'])
        if math.hypot(left[0]-right[0],left[2]-right[2])<1:
            left,right=(frame[ids[n]] for n in ['LeftUpLeg','RightUpLeg'])
        yaw=math.atan2(-(left[2]-right[2]),left[0]-right[0])
        flat=rot('Y',-math.degrees(yaw))
        values=[]
        for _,_,target in rest:
            p=[a-b for a,b in zip(frame[ids[target]],root)]
            values.extend(transform(flat,p))
        relative.append(values)
    # Source scales differ by capture session. Use thigh length as a reference.
    v=relative[0]
    unit=.419/math.dist(v[27:30],v[30:33])
    clips[kind]=[[round(x*unit,4) for x in v] for v in relative]

data={'mesh':mesh,'triangles':[lookup[i] for f in faces for i in f],'rest':rest,'clips':clips}
(output/'player-data.js').write_text('/* MakeHuman + CMU assets; see THIRD_PARTY.md. */\nconst PLAYER_DATA='+json.dumps(data,separators=(',',':'))+';\n',encoding='utf-8')