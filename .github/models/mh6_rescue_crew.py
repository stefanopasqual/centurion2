import json
import math
import struct
from pathlib import Path


def add_rescue_crew(path):
    """Append four original, unarmed decorative figures; keep the rotor rig intact."""
    data = path.read_bytes()
    magic, version, total, n, tag = struct.unpack_from('<4sII I4s', data)
    assert (magic, version, total, tag) == (b'glTF', 2, len(data), b'JSON')
    g = json.loads(data[20:20+n])
    length, kind = struct.unpack_from('<I4s', data, 20+n)
    assert kind == b'BIN\0' and 28+n+length == len(data) and len(g['buffers']) == 1
    buf = bytearray(data[28+n:28+n+g['buffers'][0]['byteLength']])
    nodes = g['nodes']
    scene = g['scenes'][g.get('scene', 0)]
    benches = [nodes[i] for i in scene['nodes'] if nodes[i].get('name', '').startswith('MH6 external troop bench')]
    assert len(benches) == 2 and benches[0]['translation'][2] * benches[1]['translation'][2] < 0
    assert not any(n.get('name', '').startswith('CENTURION_MH6_RESCUER_') for n in nodes)
    old_animation = json.dumps(g['animations'], sort_keys=True)

    def accessor(values, fmt, typ, count, component, target, limits=None):
        buf.extend(b'\0' * (-len(buf) % 4))
        offset = len(buf)
        buf.extend(struct.pack('<' + fmt * len(values), *values))
        view = len(g['bufferViews'])
        g['bufferViews'].append(dict(buffer=0, byteOffset=offset, byteLength=len(buf)-offset, target=target))
        item = dict(bufferView=view, componentType=component, count=count, type=typ)
        if limits:
            item.update(min=limits[0], max=limits[1])
        g['accessors'].append(item)
        return len(g['accessors'])-1

    xyz, indices = [], []
    for i in range(9):
        phi = math.pi*i/8
        for j in range(13):
            theta = math.tau*j/12
            xyz.extend((math.sin(phi)*math.cos(theta), math.cos(phi), math.sin(phi)*math.sin(theta)))
    for i in range(8):
        for j in range(12):
            a = i*13+j
            b = a+13
            indices.extend((a,a+1,b,a+1,b+1,b))
    pos = accessor(xyz,'f','VEC3',len(xyz)//3,5126,34962,([-1,-1,-1],[1,1,1]))
    normal = accessor(xyz,'f','VEC3',len(xyz)//3,5126,34962)
    ind = accessor(indices,'H','SCALAR',len(indices),5123,34963)
    meshes = []
    for name,color in [('cloth',[.15,.18,.13,1]),('vest',[.30,.25,.16,1]),('helmet',[.21,.23,.17,1]),('skin',[.44,.30,.22,1]),('boots',[.065,.07,.07,1])]:
        material = len(g.setdefault('materials', []))
        g['materials'].append({'name':'rescue '+name,'pbrMetallicRoughness':{'baseColorFactor':color,'metallicFactor':0,'roughnessFactor':.9}})
        meshes.append(len(g['meshes']))
        g['meshes'].append({'name':'rescue '+name,'primitives':[{'attributes':{'POSITION':pos,'NORMAL':normal},'indices':ind,'material':material}]})

    parts = [('pelvis',0,(0,.055,0),(.065,.055,.047)),('torso',0,(0,.145,-.008),(.068,.09,.046)),('vest',1,(0,.15,.025),(.071,.077,.032)),('head',3,(0,.243,0),(.047,.054,.045)),('helmet',2,(0,.27,-.004),(.058,.048,.056)),('visor',4,(0,.25,.043),(.043,.016,.018))]
    for side in (-1,1):
        parts.extend([('thigh',0,(side*.037,.036,.07),(.032,.036,.075)),('shin',0,(side*.037,-.055,.128),(.029,.074,.029)),('boot',4,(side*.037,-.126,.165),(.032,.028,.058)),('shoulder',0,(side*.078,.139,.006),(.029,.065,.028)),('forearm',0,(side*.078,.078,.067),(.025,.027,.063)),('hand',3,(side*.078,.072,.126),(.024,.022,.028))])
    crew = []
    for bench in benches:
        x,y,z = bench['translation']
        side = 1 if z > 0 else -1
        for index, dx in enumerate((-.12,.12),1):
            children = []
            for name, material, translation, scale in parts:
                children.append(len(nodes))
                nodes.append(dict(name='rescue '+name,mesh=meshes[material],translation=translation,scale=scale))
            name = 'CENTURION_MH6_RESCUER_'+('L' if side>0 else 'R')+str(index)
            crew.append(len(nodes))
            nodes.append(dict(name=name,translation=[x+dx,y+.012,z],rotation=[0,0,0,1] if side>0 else [0,1,0,0],children=children,extras={'decorative':True,'unarmed':True}))
    scene['nodes'].extend(crew)
    scene.setdefault('extras',{})['centurion_rescue_crew']='Four original stylized unarmed seated figures; cosmetic only.'
    assert len(crew)==4 and sum(nodes[i]['translation'][2]>0 for i in crew)==2
    assert json.dumps(g['animations'],sort_keys=True)==old_animation
    g['buffers'][0]['byteLength']=len(buf)
    payload = json.dumps(g,separators=(',',':'),ensure_ascii=True).encode('ascii')
    payload += b' '*(-len(payload)%4)
    buf.extend(b'\0'*(-len(buf)%4))
    output = struct.pack('<4sII I4s',b'glTF',2,28+len(payload)+len(buf),len(payload),b'JSON')+payload+struct.pack('<I4s',len(buf),b'BIN\0')+buf
    path.write_bytes(output)
    print('PASS MH6 four decorative rescue figures; two per side; rotor animation preserved')
