'use strict';
// Visual file integrity only, not a geometry, texture fidelity or flight test.
const fs=require('node:fs');
function checkGlb(file){
  let fd;
  try{
    fd=fs.openSync(file,'r');
    const size=fs.fstatSync(fd).size,h=Buffer.alloc(12);
    if(fs.readSync(fd,h,0,12,0)!==12||h.toString('ascii',0,4)!=='glTF'||h.readUInt32LE(4)!==2||h.readUInt32LE(8)!==size)return 'header-invalid';
    let pos=12,first=true;
    const c=Buffer.alloc(8);
    while(pos<size){
      if(fs.readSync(fd,c,0,8,pos)!==8)return 'structure-invalid';
      const n=c.readUInt32LE(0),type=c.readUInt32LE(4);
      pos+=8;
      if(n%4||pos+n>size)return 'structure-invalid';
      if(first){
        if(type!==0x4e4f534a||n===0||n>32*1024*1024)return 'structure-invalid';
        const bytes=Buffer.alloc(n);
        if(fs.readSync(fd,bytes,0,n,pos)!==n)return 'structure-invalid';
        let json;
        try{json=JSON.parse(bytes.toString('utf8'));}catch(_){return 'structure-invalid';}
        if(json?.asset?.version!=='2.0'||!Array.isArray(json.meshes)||!json.meshes.length)return 'structure-invalid';
      }
      first=false;pos+=n;
    }
    return !first&&pos===size?'structure-valid':'structure-invalid';
  }catch(e){if(e.code==='ENOENT')return 'file-missing';throw e;}finally{if(fd!==undefined)fs.closeSync(fd);}
}
module.exports={checkGlb};
