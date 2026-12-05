/* CENTURION 2 - cockpit / helmet visual instruments.
   Approximate layouts inspired by aircraft instrument philosophies.
   NOT authentic cockpit geometry or certified avionics. */
window.CENTURION_COCKPIT = (() => {
  const profiles = {
    F16: {name:"F-16C",panels:2,accent:"#66ffa3",style:"f16",labels:["FCR","HSD"],title:"ICP / DED"},
    F15: {name:"F-15E",panels:3,accent:"#79f6b9",style:"f15",labels:["RADAR","TSD","FLIR"],title:"UFC"},
    F2000:{name:"EUROFIGHTER",panels:3,accent:"#81e5cf",style:"typhoon",labels:["TACTICAL","NAV","SYSTEM"],title:"MIDS"},
    F22: {name:"F-22A",panels:3,accent:"#80e6cc",style:"f22",labels:["TACTICAL","PFD","SYSTEM"],title:"ICP"},
    SU57:{name:"SU-57",panels:2,accent:"#85ffba",style:"sukhoi",labels:["RADAR","NAV"],title:"MULTIFUNCTION"},
    SU35:{name:"SU-35",panels:2,accent:"#9bedbe",style:"sukhoi",labels:["RADAR","ENGINE"],title:"MULTIFUNCTION"},
    EA18:{name:"EA-18G",panels:3,accent:"#9ceba5",style:"hornet",labels:["EW","RADAR","NAV"],title:"UFCD"}
  };

  // Local eye offsets (metres): X lateral, Y up, Z nose-forward.
  const eyes={F16:[0,1.13,3.1],F15:[0,1.45,4.6],F2000:[0,1.38,3.5],
    F22:[0,1.42,4.1],SU57:[0,1.35,4.7],SU35:[0,1.54,4.9],EA18:[0,1.42,4.1]};
  const interiorRe=/cockpit|instrument|panel|hud|seat|console|dashboard|mfd/i;
  const canopyRe=/canopy|glass|windscreen|windshield/i;
  const occludeRe=/pilotbody|pilothead|pilothelmet|pilot_mesh|occupant/i;
  const modelCache=new WeakMap();
  function inspect(root,type){
    if(!root||!root.userData||!root.userData.mdl)return null;
    const mdl=root.userData.mdl;
    const cached=modelCache.get(root);
    if(cached&&cached.model===mdl&&cached.type===type)return cached;
    const interiors=[],canopies=[];
    mdl.traverse(o=>{
      if(!o.isMesh)return;
      const name=(o.name||"")+" "+(o.parent&&o.parent.name||"");
      if(interiorRe.test(name)&&!canopyRe.test(name))interiors.push(o);
      if(canopyRe.test(name))canopies.push(o);
    });
    let eye=eyes[type]?new THREE.Vector3(...eyes[type]):null;
    mdl.updateMatrixWorld(true);
    const cockpitBounds=new THREE.Box3();
    interiors.forEach(mesh=>cockpitBounds.expandByObject(mesh));
    if(!cockpitBounds.isEmpty()){
      const center=cockpitBounds.getCenter(new THREE.Vector3());
      center.y+=Math.max(.15,cockpitBounds.getSize(new THREE.Vector3()).y*.22);
      root.worldToLocal(center);
      if(center.toArray().every(Number.isFinite))eye=center;
    }
    // Prefer named pilot viewpoint nodes, then model-specific default offsets.
    let camNode=null;
    mdl.traverse(o=>{if(!camNode&&/pilot.?eye|eye.?point|camera.?pilot/i.test(o.name||""))camNode=o;});
    if(camNode){
      const w=camNode.getWorldPosition(new THREE.Vector3());
      root.worldToLocal(w); if(w.toArray().every(Number.isFinite))eye=w;
    }
    const data={model:mdl,type,eye,hasInterior:interiors.length>0&&!!eye,interiors,canopies};
    modelCache.set(root,data);return data;
  }
  function setView(root,type,inside){
    if(!root)return null;
    const d=inspect(root,type);
    if(!d){root.visible=!inside;return null;}
    d.model.traverse(o=>{
      if(!o.isMesh)return;
      const name=(o.name||"")+" "+(o.parent&&o.parent.name||"");
      if(occludeRe.test(name)){o.visible=!inside;return;}
      o.visible=true;
      if(canopyRe.test(name)&&inside){
        if(!o.userData.origMaterial)o.userData.origMaterial=o.material;
        if(!o.userData.cockpitMaterial && !Array.isArray(o.material)){
          const m=o.material.clone();m.transparent=true;m.opacity=Math.min(.25,m.opacity===undefined?1:m.opacity);
          m.depthWrite=false;o.userData.cockpitMaterial=m;
        }
        if(o.userData.cockpitMaterial)o.material=o.userData.cockpitMaterial;
      }else if(!inside && o.userData.origMaterial)o.material=o.userData.origMaterial;
    });
    // Never show an uncalibrated external mesh as an authentic cockpit.
    root.visible=true;
    if(inside){
      d.model.traverse(o=>{
        if(!o.isMesh)return;
        const name=(o.name||"")+" "+(o.parent&&o.parent.name||"");
        const keep=interiorRe.test(name)||canopyRe.test(name)||/wing|hudglass|canopyframe/i.test(name);
        if(!keep)o.visible=false;
      });
    }
    return d;
  }
  function cameraEye(root,type){
    const d=inspect(root,type);
    if(!root)return null;
    root.updateMatrixWorld(true);
    const eye=d?d.eye:(eyes[type]?new THREE.Vector3(...eyes[type]):null);
    // Uncalibrated models use the generic camera fallback in volo.js.
    return eye?root.localToWorld(eye.clone()):null;
  }
  function diagnose(camera,root,type){
    const d=inspect(root,type);
    if(!d)return {ready:false,reason:"model loading"};
    const ray=new THREE.Raycaster(camera.position.clone(),new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion),.06,100);
    const hits=d.hasInterior?ray.intersectObject(d.model,true):[];
    const first=hits.find(h=>h.object.visible&&!canopyRe.test(h.object.name||""));
    return {ready:true,type,interior:d.hasInterior,eye:d.eye?d.eye.toArray():null,interiorMeshes:d.interiors.length,
      canopyMeshes:d.canopies.length,obstruction:first?{mesh:first.object.name,meters:+first.distance.toFixed(2)}:null};
  }

  let overlay=null,ctx=null;
  function attach(parent) {
    overlay=parent.querySelector("#vl-cockpit-art");
    if(!overlay){overlay=document.createElement("canvas");overlay.id="vl-cockpit-art";
      overlay.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none";
      const hud=parent.querySelector("#vl-hud");hud.parentNode.insertBefore(overlay,hud);
    }
    ctx=overlay.getContext("2d");
    resize();
  }
  function resize(){if(!overlay)return;const d=Math.min(window.devicePixelRatio||1,1.5);
    overlay.width=Math.round(innerWidth*d);overlay.height=Math.round(innerHeight*d);}
  const fmt=(v,n=0)=>Number.isFinite(v)?v.toFixed(n):"--";
  function text(g,s,x,y,z=12,col="#a0ffc7",align="center"){g.font="600 "+z+"px monospace";g.fillStyle=col;g.textAlign=align;g.fillText(String(s),x,y);}
  function poly(g,pts,stroke,width=2){g.strokeStyle=stroke;g.lineWidth=width;g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.stroke();}
  function frame(g,x,y,w,h,accent,label){
    g.fillStyle="rgba(8,17,23,.97)";g.fillRect(x,y,w,h);g.strokeStyle="#3b4b51";g.lineWidth=5;g.strokeRect(x,y,w,h);
    g.strokeStyle="#84989e";g.lineWidth=1;g.strokeRect(x+5,y+5,w-10,h-10);
    text(g,label,x+w/2,y+17,11,accent);
    for(let i=0;i<4;i++){let py=y+h*(.22+i*.18);g.fillStyle="#434d52";g.fillRect(x-8,py-4,6,8);g.fillRect(x+w+2,py-4,6,8);}
  }
  function instrument(g,x,y,w,h,label,index,data,accent){
    frame(g,x,y,w,h,accent,label);const cx=x+w/2,cy=y+h*.51;
    g.save();g.beginPath();g.rect(x+9,y+23,w-18,h-34);g.clip();
    g.strokeStyle="rgba(91,250,161,.32)";g.lineWidth=1;
    for(let j=1;j<5;j++){g.beginPath();g.moveTo(x+10,y+22+j*(h-32)/5);g.lineTo(x+w-10,y+22+j*(h-32)/5);g.stroke();}
    if(index===0){
      g.strokeStyle=accent;g.beginPath();g.arc(cx,cy,Math.min(w,h)*.28,0,Math.PI*2);g.stroke();
      g.beginPath();g.moveTo(cx-16,cy);g.lineTo(cx+16,cy);g.moveTo(cx,cy-16);g.lineTo(cx,cy+16);g.stroke();
      for(let j=0;j<4;j++){let a=j*Math.PI/2+data.hdg*Math.PI/180;
        poly(g,[[cx,cy],[cx+Math.cos(a)*w*.28,cy+Math.sin(a)*h*.24]],"rgba(100,255,160,.32)",1);}
      text(g,fmt(data.hdg,0)+"°",cx,y+h-15,11,accent);
    }else if(index===1){
      text(g,"SPD  "+fmt(data.kt)+" KT",cx,cy-25,12,accent);
      text(g,"ALT  "+fmt(data.alt)+" FT",cx,cy-3,12,accent);
      text(g,"M    "+fmt(data.mach,2),cx,cy+19,12,accent);
      text(g,"G    "+fmt(data.nz,1),cx,cy+41,12,accent);
    }else{
      text(g,"FUEL  "+fmt(data.fuel)+" KG",cx,cy-24,12,accent);
      text(g,"HDG   "+fmt(data.hdg)+"°",cx,cy,12,accent);
      text(g,"GEAR  "+(data.gear?"DOWN":"UP"),cx,cy+24,12,data.gear?"#ffbf7c":accent);
    }
    g.restore();
  }
  // Decorative silhouettes inspired by public cabin photographs, not measured 3D geometry.
  const cabinNames={UH60:"UH-60M Black Hawk",MH6:"MH-6 Little Bird"};
  function cabinArt(g,W,H,type){
    const wide=type==="UH60";
    const shape=(pts,color)=>{
      g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x*W,y*H):g.moveTo(x*W,y*H));
      g.closePath();g.fillStyle=color;g.fill();
    };
    if(wide){
      shape([[0,0],[1,0],[1,.10],[.8,.075],[.2,.075],[0,.10]],"#242a2d");
      shape([[0,0],[.095,.075],[.19,.66],[0,.82]],"#30373a");
      shape([[1,0],[.905,.075],[.81,.66],[1,.82]],"#30373a");
      shape([[.486,.07],[.514,.07],[.526,.68],[.474,.68]],"#272e30");
      shape([[0,.79],[.14,.68],[.86,.68],[1,.79],[1,1],[0,1]],"#252b2e");
      shape([[.03,.82],[.14,.72],[.86,.72],[.97,.82],[.9,.99],[.1,.99]],"#171d20");
    }else{
      // Curved canopy outline, kept outside the central field of view.
      g.strokeStyle="#30373a";g.lineWidth=Math.max(8,Math.min(W,H)*.035);
      g.beginPath();g.ellipse(W/2,H*.53,W*.485,H*.49,0,Math.PI,Math.PI*2);g.stroke();
      shape([[0,.58],[.045,.64],[.11,.84],[0,1]],"#30373a");
      shape([[1,.58],[.955,.64],[.89,.84],[1,1]],"#30373a");
      shape([[0,.95],[.34,.83],[.39,.69],[.61,.69],[.66,.83],[1,.95],[1,1],[0,1]],"#252b2e");
      shape([[.39,.72],[.61,.72],[.66,.98],[.34,.98]],"#171d20");
    }
  }
  function draw(mode,aircraft,data) {
    if(!ctx||!overlay)return;
    const g=ctx, W=overlay.width,H=overlay.height;g.clearRect(0,0,W,H);
    if(mode!=="helmet"&&mode!=="cockpit")return;
    const generic=!profiles[aircraft],p=profiles[aircraft]||{name:cabinNames[aircraft]||aircraft||"VOLO LIBERO",accent:"#a0ffc7"},accent=p.accent,scale=Math.min(W/1366,H/768);
    g.save();
    if(mode==="helmet"){
      g.strokeStyle="rgba(165,237,197,.55)";g.lineWidth=4*scale;
      g.beginPath();g.ellipse(W/2,H*.53,W*.465,H*.47,0,Math.PI*.12,Math.PI*.88);g.stroke();
      g.beginPath();g.ellipse(W/2,H*.53,W*.465,H*.47,0,Math.PI*1.12,Math.PI*1.88);g.stroke();
      text(g,(generic?"VISUALE INTERNA":"HMD")+" · "+p.name,W*.5,H*.075,Math.max(14*scale,12*Math.min(window.devicePixelRatio||1,1.5)),accent);
      text(g,fmt(data.kt)+" KT",W*.19,H*.5,15*scale,accent);
      text(g,fmt(data.alt)+" FT",W*.82,H*.5,15*scale,accent);
      text(g,"HDG "+fmt(data.hdg)+"°",W*.5,H*.16,15*scale,accent);
      if(!generic)text(g,"G "+fmt(data.nz,1)+"    M "+fmt(data.mach,2),W*.5,H*.81,14*scale,accent);
      text(g,"HEAD LOOK  I/J/K/L · CENTER O",W*.5,H*.90,11*scale,"#acd9bc");
    } else {
      // A clearly labelled generic recreational panel, never a replica of real avionics.
      if(!data.hasInterior){
        const cabin=!!cabinNames[aircraft];
        if(cabin)cabinArt(g,W,H,aircraft);
        const d=Math.min(window.devicePixelRatio||1,1.5), w=Math.min(W*(aircraft==="MH6"?.34:.78),450*d), h=Math.min(58*d,H*.18);
        const x=(W-w)/2,y=H*.76, font=Math.min(14*d,w/20,h*.25);
        g.fillStyle="rgba(8,17,23,.88)";g.fillRect(x,y,w,h);
        text(g,cabin?"CABINA SIMULATA":"CABINA SIMULATA · 3D ASSENTE",W/2,y+h*.32,font,"#e0b585");
        text(g,fmt(data.kt)+" KT   ·   "+fmt(data.alt)+" FT",W/2,y+h*.75,font,accent);
      }
    }
    g.restore();
  }

  // Original decorative Arcade cockpit shell. Approximate game artwork, not authentic avionics or measured geometry.
  const arcadeShells=new WeakMap();
  function disposeArcadeShell(world){
    const shell=arcadeShells.get(world);
    if(!shell)return;
    const materials=new Set();
    shell.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)materials.add(o.material);});
    for(const material of materials){if(material.map)material.map.dispose();material.dispose();}
    world.remove(shell);arcadeShells.delete(world);
  }
  function arcadeShell(world, active, eye, attitude, readings){
    if(!world)return;
    let shell=arcadeShells.get(world);
    if(!active){if(shell)shell.visible=false;return;}
    if(!shell){
      shell=new THREE.Group();
      const material=(color,roughness=.65)=>new THREE.MeshStandardMaterial({color,roughness,metalness:.18});
      const dark=material(0x171b1c), trim=material(0x373d40), edge=material(0x777d7c), rubber=material(0x25282a);
      const screen=new THREE.MeshBasicMaterial({color:0x10251e});
      const glow=new THREE.MeshBasicMaterial({color:0x83cea5});
      const glass=new THREE.MeshBasicMaterial({color:0x80c9a9,transparent:true,opacity:.10,depthWrite:false,side:THREE.DoubleSide});
      const block=(w,h,d,x,y,z,m)=>{
        const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
        o.position.set(x,y,z);shell.add(o);return o;
      };
      const rail=(a,b,r,m)=>{
        const v=new THREE.Vector3(...a), u=new THREE.Vector3(...b), delta=u.clone().sub(v);
        const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,delta.length(),8),m);
        o.position.copy(v).add(u).multiplyScalar(.5);
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
        shell.add(o);
      };
      // Low side rails leave the sky above the pilot completely open.
      for(const sign of [-1,1]){
        const points=[[sign*.63,-.23,-.55],[sign*.58,-.26,.05],[sign*.48,-.30,.65],[sign*.30,-.29,1.10]];
        for(let i=1;i<points.length;i++){rail(points[i-1],points[i],.035,trim);rail([points[i-1][0],points[i-1][1]+.04,points[i-1][2]],[points[i][0],points[i][1]+.04,points[i][2]],.009,edge);}
        block(.26,.17,.92,sign*.55,-.53,.1,dark);
        for(let i=0;i<5;i++)block(.055,.014,.032,sign*.52,-.437,-.22+i*.12,rubber);
      }
      // Sculpted dark instrument panel and glareshield.
      block(.96,.40,.12,0,-.46,.83,dark);
      block(.99,.045,.30,0,-.255,.78,rubber);
      block(.57,.045,.30,0,-.235,.93,trim);
      const displays=[],panelY=-.39;
      for(const sign of [-1,1]){
        const x=sign*.29;
        block(.30,.30,.055,x,panelY,.745,trim);
        block(.235,.235,.014,x,panelY,.711,screen);
        for(let i=0;i<5;i++){
          const p=-.105+i*.0525;
          block(.016,.016,.018,x-.136,panelY+p,.703,edge);
          block(.016,.016,.018,x+.136,panelY+p,.703,edge);
          block(.016,.016,.018,x+p,panelY-.136,.703,edge);
          block(.016,.016,.018,x+p,panelY+.136,.703,edge);
        }
        const canvas=document.createElement("canvas");canvas.width=256;canvas.height=256;
        const ctx=canvas.getContext("2d");const tex=new THREE.CanvasTexture(canvas);
        tex.minFilter=THREE.LinearFilter;
        const face=new THREE.Mesh(new THREE.PlaneGeometry(.225,.225),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
        face.position.set(x,panelY,.698);face.rotation.y=Math.PI;shell.add(face);
        displays.push({ctx,tex,canvas,sign});
      }
      block(.18,.10,.045,0,-.38,.73,trim);
      for(let i=0;i<4;i++)block(.028,.012,.018,-.054+i*.036,-.38,.699,edge);
      // Tall transparent combiner, free of weapons and tactical symbology.
      const pane=new THREE.Mesh(new THREE.PlaneGeometry(.28,.29),glass);
      pane.position.set(0,-.105,.98);shell.add(pane);
      for(const sign of [-1,1])rail([sign*.145,-.26,.98],[sign*.145,.045,.98],.007,trim);
      rail([-.15,-.26,.98],[.15,-.26,.98],.018,dark);
      block(.20,.045,.15,0,-.272,.94,dark);
      // A restrained tint along the canopy edges, without an overhead arch.
      for(const sign of [-1,1]){
        rail([sign*.59,-.19,-.4],[sign*.53,-.23,.25],.006,glow);
        rail([sign*.53,-.23,.25],[sign*.38,-.24,.81],.006,glow);
      }
      shell.userData.displays=displays;shell.userData.readingKey="";
      arcadeShells.set(world,shell);world.add(shell);
    }
    shell.visible=true;shell.position.copy(eye);shell.quaternion.copy(attitude);
    // Generic game speed and altitude readouts, not F-16 avionics.
    const values=[Math.round(readings.kt||0),Math.round((readings.alt||0)/10)*10];
    const key=values.join("/");
    if(key!==shell.userData.readingKey){
      shell.userData.readingKey=key;
      shell.userData.displays.forEach(({ctx,tex,sign},i)=>{
        if(!ctx)return;
        ctx.fillStyle="#071a14";ctx.fillRect(0,0,256,256);
        ctx.strokeStyle="#315b45";ctx.lineWidth=2;ctx.strokeRect(12,12,232,232);
        ctx.fillStyle="#9fdfb7";ctx.font="20px monospace";ctx.textAlign="center";
        ctx.fillText(i?"ALTITUDE":"AIRSPEED",128,58);
        ctx.font="46px monospace";ctx.fillText(String(values[i]),128,132);
        ctx.font="22px monospace";ctx.fillText(i?"FT":"KT",128,166);
        ctx.strokeStyle="#54996f";ctx.beginPath();ctx.moveTo(28,199);ctx.lineTo(228,199);ctx.stroke();
        tex.needsUpdate=true;
      });
    }
  }

  return {attach,resize,draw,profiles,eyes,inspect,setView,cameraEye,diagnose,arcadeShell,disposeArcadeShell};
})();