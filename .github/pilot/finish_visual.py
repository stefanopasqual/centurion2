#!/usr/bin/env python3
"""Finalize cosmetic avatar assets and published asset checksums after compression."""
import hashlib
import json
import math
import struct
import sys
import zlib
from pathlib import Path


def read_glb(data):
    magic, version, total, n, kind = struct.unpack_from('<4sIIII', data)
    assert (magic, version, total, kind) == (b'glTF', 2, len(data), 0x4e4f534a)
    doc = json.loads(data[20:20+n])
    length, kind = struct.unpack_from('<II', data, 20+n)
    assert kind == 0x004e4942 and 28+n+length == len(data)
    return doc, data[28+n:]


def write_glb(doc, payload):
    payload = bytes(payload) + b'\0' * (-len(payload) % 4)
    doc['buffers'][0]['byteLength'] = len(payload)
    j = json.dumps(doc, separators=(',', ':')).encode('utf-8')
    j += b' ' * (-len(j) % 4)
    return (struct.pack('<4sIIII', b'glTF', 2, 28+len(j)+len(payload), len(j), 0x4e4f534a)
            + j + struct.pack('<II', len(payload), 0x004e4942) + payload)


def fabric_png():
    # Synthetic tile, not a recovery of the unavailable source texture.
    size = 256
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            weave = (x % 4 < 2) == (y % 4 < 2)
            grain = ((x*37 ^ y*71 ^ (x*y)*13) & 7)
            shade = (249 if weave else 231) - grain
            raw.extend((shade, shade, shade))
    def chunk(kind, content):
        return struct.pack('>I', len(content))+kind+content+struct.pack('>I', zlib.crc32(kind+content))
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB',size,size,8,2,0,0,0))
            +chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b''))


def decorate(data):
    doc, source = read_glb(data)
    if any(i.get('name') == 'centurion_synthetic_fabric' for i in doc.get('images', [])):
        return data
    assert len(doc['buffers']) == 1 and not doc.get('images'), 'Unexpected avatar resources'
    accessors, views = doc['accessors'], doc['bufferViews']
    weight_ids = {p['attributes']['WEIGHTS_0'] for m in doc['meshes'] for p in m['primitives'] if 'WEIGHTS_0' in p['attributes']}
    changes = {}
    for idx in weight_ids:
        a = accessors[idx]; view = views[a['bufferView']]
        if a['componentType'] != 5126:
            continue
        assert a['type'] == 'VEC4' and a.get('byteOffset',0) == 0 and not view.get('byteStride')
        assert sum(b.get('bufferView') == a['bufferView'] for b in accessors) == 1
        assert view['byteLength'] == 16*a['count']
        offset = view.get('byteOffset',0)
        packed = bytearray()
        for w in struct.iter_unpack('<4f', source[offset:offset+view['byteLength']]):
            assert all(math.isfinite(x) and 0 <= x <= 1 for x in w) and abs(sum(w)-1)<1e-5
            q = [round(x*65535) for x in w]
            q[max(range(4), key=lambda i:w[i])] += 65535-sum(q)
            assert max(abs(q[i]/65535-w[i]) for i in range(4)) < .00004
            packed.extend(struct.pack('<4H', *q))
        changes[a['bufferView']] = packed
        a['componentType'] = 5123; a['normalized'] = True
        a.pop('min',None); a.pop('max',None)
    payload = bytearray()
    for i, view in enumerate(views):
        assert view.get('buffer',0) == 0 and not view.get('extensions')
        start = view.get('byteOffset',0); end = start+view['byteLength']
        assert end <= len(source)
        data_view = changes.get(i, source[start:end])
        payload.extend(b'\0'*(-len(payload)%4))
        view['byteOffset'] = len(payload); view['byteLength'] = len(data_view)
        payload.extend(data_view)
    png = fabric_png(); payload.extend(b'\0'*(-len(payload)%4))
    doc['bufferViews'].append({'buffer':0,'byteOffset':len(payload),'byteLength':len(png)})
    payload.extend(png)
    doc['images'] = [{'name':'centurion_synthetic_fabric','bufferView':len(views)-1,'mimeType':'image/png'}]
    doc['textures'] = [{'source':0,'sampler':0}]
    doc['samplers'] = [{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}]
    cloth = {'CLOTH_A','CLOTH_DETAIL','CLOTH','CLOTH_NONE','POCKET','VEST'}
    for i,m in enumerate(doc['materials']):
        name = m.get('name',''); pbr = m['pbrMetallicRoughness']
        if name in cloth:
            assert all('TEXCOORD_0' in p['attributes'] for mesh in doc['meshes'] for p in mesh['primitives'] if p.get('material')==i)
            pbr['baseColorTexture'] = {'index':0}
            pbr['roughnessFactor'] = .87 if name.startswith('CLOTH') else .77
            pbr['baseColorFactor'][:3] = [min(1,x*1.13) for x in pbr['baseColorFactor'][:3]]
        elif name.startswith('CASQUE'):
            pbr['metallicFactor'] = .12; pbr['roughnessFactor'] = .38
    return write_glb(doc,payload)


def refresh_manifest(site):
    manifest = site/'historical-operations/asset-manifest.json'
    doc = json.loads(manifest.read_text(encoding='utf-8'))
    for record in doc.values():
        p = manifest.parent/record['file']; data = p.read_bytes()
        record.update(bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
        if p.suffix == '.glb':
            model,_ = read_glb(data)
            record.update(meshes=len(model.get('meshes',[])),materials=len(model.get('materials',[])),images=len(model.get('images',[])),extensions=model.get('extensionsUsed',[]))
    manifest.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    assert all((manifest.parent/r['file']).stat().st_size == r['bytes'] and hashlib.sha256((manifest.parent/r['file']).read_bytes()).hexdigest()==r['sha256'] for r in doc.values())
    print(f'PASS: {len(doc)} asset hashes refreshed after compression')


if __name__ == '__main__':
    site = Path(sys.argv[1])
    for name in ('pilota.glb','pilota-hangar-v2.glb'):
        path = site/'assets'/name; raw = path.read_bytes(); result = decorate(raw)
        model,_ = read_glb(result)
        assert model.get('images') and len(model['meshes'])>0
        assert len(result)<24*1024*1024
        path.write_bytes(result)
        print(f'PASS: {name}: {len(raw)} -> {len(result)} bytes; embedded procedural fabric')
    refresh_manifest(site)
