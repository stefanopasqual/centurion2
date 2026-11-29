// Offline regression for the visual avatar only. No browser or flight model.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const site=path.resolve(process.argv[2]);
const THREE=global.THREE=require(path.join(site,'vendor/three.min.js'));
global.self=global; global.window=global; global.requestAnimationFrame=()=>0;
require(path.join(site,'vendor/GLTFLoader.js'));
const bytes=fs.readFileSync(path.join(site,'assets/pilota.glb'));
function sole(p){
  p.updateMatrixWorld(true); let min=Infinity; const v=new THREE.Vector3();
  p.traverse(o=>{if(!o.isMesh)return; const a=o.geometry.attributes.position;
    for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i);if(o.isSkinnedMesh)o.boneTransform(i,v);v.applyMatrix4(o.matrixWorld);min=Math.min(min,v.y);}
  }); return min;
}
new THREE.GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'',async gltf=>{
  try{
    THREE.GLTFLoader.prototype.load=(url,ok)=>ok(gltf);
    require(path.join(site,'js/pilota3d.js')); await PILOTA3D.carica();
    const g=new THREE.Group(); assert(PILOTA3D.veste(g)); const p=g.userData.p3d;
    let worst=0;
    for(const scale of [1,.6]){p.scale.setScalar(scale);
      for(const name of ['cammina','corsa'])for(let i=0;i<64;i++){
        PILOTA3D.posa(g,name,i/64);const h=sole(p);worst=Math.max(worst,Math.abs(h));
        assert(Math.abs(h)<.004,name+' scale='+scale+' phase='+i/64+': sole='+h);
      }
    }
    p.scale.setScalar(1); const j=p.userData.pilotBones;
    for(const name of ['saluta','saluta_seduto'])for(const phase of [0,.25,.5,.75]){
      PILOTA3D.posa(g,name,phase); p.updateMatrixWorld(true);
      const shoulder=j.upperarm_L.bone.getWorldPosition(new THREE.Vector3());
      const elbow=j.forearm_L.bone.getWorldPosition(new THREE.Vector3());
      assert(elbow.x>shoulder.x+.10,'upper arm crosses torso');
      assert(j.upperarm_L.bone.quaternion.angleTo(j.upperarm_L.rest)<1.0,'shoulder rotation excessive');
      const hand=j.forearm_L.bone.localToWorld(new THREE.Vector3(0,.30,0));
      assert(hand.y>elbow.y+.15,'hand must be raised');
    }
    PILOTA3D.posa(g,'rest',0);assert(Math.abs(sole(p))<.001,'rest pose changed');
    console.log('PASS: 256 scaled gait samples; max sole error '+(worst*1000).toFixed(3)+' mm; 8 greeting samples');
  }catch(e){console.error(e);process.exitCode=1;}
},e=>{console.error(e);process.exitCode=1;});
