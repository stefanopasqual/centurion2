'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{test}=require('node:test');
const {checkGlb}=require('./glb_asset_check.cjs');
function makeGlb(text){
  const payload=Buffer.from(text),n=Math.ceil(payload.length/4)*4,b=Buffer.alloc(20+n,32);
  b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);payload.copy(b,20);return b;
}
test('visual GLB container, malformed JSON, absent mesh, corrupt chunk and missing file',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glb-qa-')),file=path.join(dir,'sample.glb');
  try{
    const good=makeGlb('{"asset":{"version":"2.0"},"meshes":[{}]}');
    assert.equal(checkGlb(file),'file-missing');
    fs.writeFileSync(file,good);assert.equal(checkGlb(file),'structure-valid');
    fs.writeFileSync(file,makeGlb('{invalid'));assert.equal(checkGlb(file),'structure-invalid');
    fs.writeFileSync(file,makeGlb('{"asset":{"version":"2.0"},"meshes":[]}'));assert.equal(checkGlb(file),'structure-invalid');
    const bad=Buffer.from(good);bad.writeUInt32LE(0x7ffffffc,12);
    fs.writeFileSync(file,bad);assert.equal(checkGlb(file),'structure-invalid');
    fs.writeFileSync(file,good.subarray(0,good.length-1));assert.equal(checkGlb(file),'header-invalid');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
