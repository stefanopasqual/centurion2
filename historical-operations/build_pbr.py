"""Build an isolated non-combat visual preview from attributed assets."""
import argparse, hashlib, json, shutil, struct, urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT=Path(__file__).resolve().parents[1]
HOSTS={'api.polyhaven.com','dl.polyhaven.org','raw.githubusercontent.com'}
def download(url):
    if urlparse(url).scheme!='https' or urlparse(url).hostname not in HOSTS:
        raise ValueError('Unapproved asset host: '+url)
    req=urllib.request.Request(url,headers={'User-Agent':'CENTURION2 visual preview build/1.0 (asset attribution retained)'})
    with urllib.request.urlopen(req,timeout=90) as r:
        if urlparse(r.geturl()).hostname not in HOSTS: raise ValueError('Unexpected redirect')
        data=r.read(128*1024*1024+1)
    if not data or len(data)>128*1024*1024: raise ValueError('Invalid asset size')
    return data
def inspect_glb(data):
    if len(data)<20 or struct.unpack_from('<4sII',data)!=(b'glTF',2,len(data)): raise ValueError('Invalid GLB header or length')
    length,kind=struct.unpack_from('<II',data,12)
    if kind!=0x4e4f534a or length>len(data)-20: raise ValueError('Missing GLB JSON')
    doc=json.loads(data[20:20+length])
    if not doc.get('meshes'): raise ValueError('No geometry')
    for obj in doc.get('images',[])+doc.get('buffers',[]):
        if 'uri' in obj and not obj['uri'].startswith('data:'): raise ValueError('Non-embedded resource')
    return {'meshes':len(doc['meshes']),'materials':len(doc.get('materials',[])),'images':len(doc.get('images',[])),'extensions':doc.get('extensionsRequired',[])}
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--out',required=True,type=Path)
    p.add_argument('--quality',choices=['1k','2k','4k'],default='2k')
    a=p.parse_args()
    out=a.out.resolve()
    if out.exists(): raise ValueError('Use a new output directory')
    out.mkdir(parents=True)
    assets=out/'assets'; assets.mkdir()
    records={}
    def save(name,data,source,license,author,glb=False):
        record={'file':'assets/'+name,'source':source,'license':license,'author':author,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
        if glb: record.update(inspect_glb(data))
        (assets/name).write_bytes(data)
        records[name]=record
        print(name,record['bytes'],record.get('images',''),flush=True)
    for name in ['index.html','campaign-core.js','campaign-ui.js','scene3d.html','pbr.html','pbr.mjs','play-core.js','play-mode.mjs','ASSET_CREDITS.md','ocean-preview.html','altitude-datums.html','night-cinematic-preview.html']:
        shutil.copyfile(ROOT/'historical-operations'/name,out/name)
    src=ROOT/'model-sources'/'hangar'
    save('transport.glb',b''.join((src/('c130j-hercules.part%02d'%i)).read_bytes() for i in range(2)),
         'https://sketchfab.com/3d-models/lockheed-martin-c130jsuper-hercules-reupload-223b4ff4abb945038fe35726bedd0db1','CC BY 4.0','KOG_THORNS',True)
    save('rescue.glb',(src/'uh60m-wtiger.glb').read_bytes(),
         'https://sketchfab.com/3d-models/us-army-uh-60m-black-hawk-low-poly-model-854bf0feee5b42dc92ac5329976f7942','CC BY 4.0','Yi Tsung Lee (WTigerTw)',True)
    truck='https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb'
    save('truck.glb',download(truck),'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CesiumMilkTruck','CC BY 4.0; trademark limitations','Cesium',True)
    def info(asset): return json.loads(download('https://api.polyhaven.com/files/'+asset))
    def get_file(item,formats):
        for fmt in formats:
            if fmt in item:
                rec=item[fmt]; data=download(rec['url'])
                if rec.get('size') and len(data)!=rec['size']: raise ValueError('Asset size mismatch')
                if rec.get('md5') and hashlib.md5(data).hexdigest()!=rec['md5']: raise ValueError('Asset hash mismatch')
                return data,fmt
        raise ValueError('No supported asset format')
    def channel_at(files, aliases, quality):
        for key in aliases:
            if key in files and quality in files[key]:
                return files[key][quality]
        raise ValueError('Missing channel/resolution '+str(aliases)+' '+quality+'; available keys: '+str(list(files)))
    ground=info('asphalt_02')
    print('Asphalt API channels:',list(ground),flush=True)
    for channel,aliases in [('diff',('Diffuse','diff','diffuse')),('nor_gl',('nor_gl',)),('rough',('Rough','rough','roughness'))]:
        data,fmt=get_file(channel_at(ground,aliases,a.quality),['jpg','png'])
        save('asphalt_'+channel+'.'+fmt,data,'https://polyhaven.com/a/asphalt_02','CC0','Rob Tuytel')
    for key,asset,author in [
        ('day','derelict_airfield_01','Alexander Scholten'),
        ('cloud','hanger_exterior_cloudy','Dimitrios Savva; Jarod Guest'),
        ('night','rogland_clear_night','Greg Zaal'),
        ('industrial','teufelsberg_ground_2','Greg Zaal'),
        ('interior','hangar_interior','Dimitrios Savva; Jarod Guest')]:
        files=info(asset)
        print(asset,'API channels:',list(files),flush=True)
        data,fmt=get_file(channel_at(files,('hdri','hdr'),a.quality),['hdr','exr'])
        save(key+'.'+fmt,data,'https://polyhaven.com/a/'+asset,'CC0',author)
    (out/'asset-manifest.json').write_text(json.dumps(records,indent=2),encoding='utf8')
    print('Validated',len(records),'assets')
if __name__=='__main__': main()
