import json
import struct
from pathlib import Path
from tempfile import TemporaryDirectory
from stage_arcade_asset import stage

with TemporaryDirectory() as d:
    source, root = Path(d)/'source', Path(d)/'site'
    source.mkdir()
    assert stage(root, source) is None
    meta = dict(author='Fixture',license='CC-BY-4.0',source='https://sketchfab.com/3d-models/test',decorative=True)
    model = {'asset':{'version':'2.0'},'meshes':[{}],'scenes':[{}]}
    def fixture():
        raw=json.dumps(model).encode(); raw += b' '*(-len(raw)%4)
        (source/'f16-arcade.glb').write_bytes(struct.pack('<4sIIII',b'glTF',2,len(raw)+20,len(raw),0x4E4F534A)+raw)
        (source/'f16-arcade.json').write_text(json.dumps(meta))
    fixture()
    assert stage(root,source)['license']=='CC-BY-4.0'
    assert (root/'assets/cockpit/f16-arcade.glb').is_file()
    meta['license']='unknown'; fixture()
    try: stage(root,source); raise AssertionError('license accepted')
    except ValueError: pass
    meta['license']='CC-BY-4.0'; model['images']=[{'uri':'https://example.com/image.jpg'}]; fixture()
    try: stage(root,source); raise AssertionError('external resource accepted')
    except ValueError: pass
print('PASS: absent asset, staged fixture, rejected license, rejected external URI')
