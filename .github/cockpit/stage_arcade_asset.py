"""Stage an explicitly approved local, decorative GLB and its attribution."""
import json
from pathlib import Path
import shutil
import struct
from urllib.parse import urlparse


def stage(root, source):
    source = Path(source)
    glb, meta = source / 'f16-arcade.glb', source / 'f16-arcade.json'
    if not glb.exists() and not meta.exists():
        return None
    if not glb.is_file() or not meta.is_file():
        raise ValueError('Cockpit GLB and metadata must be supplied together')
    info = json.loads(meta.read_text(encoding='utf-8'))
    url = urlparse(info.get('source', ''))
    if (info.get('license') not in ('CC0-1.0', 'CC-BY-4.0') or
            not isinstance(info.get('author'), str) or not info['author'].strip() or
            url.scheme != 'https' or url.hostname != 'sketchfab.com' or
            not url.path.startswith('/3d-models/') or info.get('decorative') is not True):
        raise ValueError('Unapproved cockpit source or license')
    size = glb.stat().st_size
    if not 20 <= size <= 20 * 1024 * 1024:
        raise ValueError('Cockpit GLB exceeds mobile asset budget or is incomplete')
    with glb.open('rb') as f:
        magic, version, length, chunk, kind = struct.unpack('<4sIIII', f.read(20))
        if (magic, version, length, kind) != (b'glTF', 2, size, 0x4E4F534A) or chunk > size - 20:
            raise ValueError('Invalid GLB header')
        doc = json.loads(f.read(chunk))
    if any('uri' in item for key in ('buffers', 'images') for item in doc.get(key, [])):
        raise ValueError('Cockpit GLB must embed all resources')
    if not doc.get('meshes') or not doc.get('scenes'):
        raise ValueError('Cockpit GLB must contain geometry')
    dest = root / 'assets' / 'cockpit'
    dest.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(glb, dest / glb.name)
    return {'file':'assets/cockpit/' + glb.name, 'author':info['author'], 'license':info['license'], 'source':info['source']}
