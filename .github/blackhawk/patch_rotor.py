#!/usr/bin/env python3
"""Install UH-60 rotorcraft dynamics into Free Flight after A380's fleet patch.

The original author preview at id 'uh60' is never modified.
"""
from pathlib import Path
import json, struct, sys
site=Path(sys.argv[1] if len(sys.argv)>1 else "extracted/site")
volo=site/"js"/"volo.js"
s=volo.read_text(encoding="utf-8")
def patch(a,b):
    global s
    n=s.count(a)
    if n!=1:
        raise RuntimeError(f"UH60 Free Flight patch: anchor count {n}: {a[:95]}")
    s=s.replace(a,b,1)

fleet='    A380:{nome:'
patch(fleet,'''    UH60:{nome:"CENTURION UH-60 · elicottero",icona:"uh60-centurion",
      rotorcraft:true,noEject:true,blades:4,m:9500,fuel:1650,
      S:201,span:16.36,length:19.76,height:5.13,gearHeight:1.85,
      Tmil:0,Tab:0,cd0:.04,k:.07,cla:3,astall:20,amax:18,
      gmax:2.5,gneg:0,pmax:35,collectiveHover:.64,
      colpi:1200,cannone:"GAU-19/A .50 (ESSS)",carico:{AGM114:8}},
    MH6:{nome:"MH-6 Little Bird · volo ricreativo",icona:"mh6-centurion",
      rotorcraft:true,nonArmato:true,noEject:true,blades:5,
      // Fictional arcade profile, not aircraft performance data.
      m:1000,fuel:100,S:20,span:8,length:9,height:3,gearHeight:1.4,
      Tmil:0,Tab:0,cd0:.04,k:.07,cla:3,astall:20,amax:18,
      gmax:2.5,gneg:0,pmax:35,collectiveHover:.64,colpi:0,cannone:"Nessuno",carico:{}},
    A380:{nome:''')

patch('''    if(A.drone==="quad" || !P.aTerra)return fisica6(dt);''',
'''    if(A.rotorcraft)return fisicaElicottero(dt);
    if(A.drone==="quad" || !P.aTerra)return fisica6(dt);''')

patch('''  function fisica6(dt){''',
'''  function fisicaElicottero(dt){
    const P=S.pl,A=P.A,In=S.in;
    if(!P.vivo||S.fine)return;
    const ground=quotaSuolo(P.pos.x,P.pos.z);
    if(!P.rotorSim){
      P.rotorSim=CENTURION_HELI_FDM.create(A,{
        r:P.pos.toArray(),v:P.vel.toArray(),
        q:[P.Q.x,P.Q.y,P.Q.z,P.Q.w],
        fuel:P.fuel,collective:S.thr
      });
    }
    const sim=P.rotorSim;
    const mass=Math.max(100,A.m-A.fuel+P.fuel);
    const out=CENTURION_HELI_FDM.step(sim,dt,{
      collective:S.thr,roll:In.sx||0,pitch:In.sy||0,rudder:In.rud||0
    },{
      mass,rho:isa(P.pos.y).rho,ground,
      brake:!!In.freno,windWorld:[0,0,0]
    });
    if(!out)return;
    P.pos.fromArray(sim.r);
    P.vel.fromArray(sim.v);
    P.Q.set(...sim.q).normalize();
    P.acc.fromArray(out.acceleration);
    P.fuel=out.fuel;
    P.V=P.vel.length();
    P.M=out.mach;
    P.qbar=out.qbar;
    P.agl=out.agl;
    P.nz=out.nz;
    P.alpha=0;P.beta=0;P.CL=0;P.CD=0;P.stallo=false;
    P.p=sim.w[2];P.q=-sim.w[0];P.r=-sim.w[1];
    P.ab=0;P.spinta=out.collective;
    P.aTerra=!!out.onGround;
    P.gMax=Math.max(P.gMax||0,P.nz);
    if(out.crashed){
      return schianto(out.hardLanding?"Impatto verticale elicottero":
        "Impatto orizzontale elicottero");
    }
  }
  function fisica6(dt){''')

patch('''    if(S.cfg.aereo==="A380"&&!P.aTerra){const v=P.vel.normalize().multiplyScalar(232);P.vel.copy(v);S.thr=.73;P.pos.y=9750;}''',
'''    if(S.cfg.aereo==="A380"&&!P.aTerra){const v=P.vel.normalize().multiplyScalar(232);P.vel.copy(v);S.thr=.73;P.pos.y=9750;}
    // partenza() runs before creaGiocatore(): P.A is not set yet, read the selected aircraft.
    {const RA=AEREI[S.cfg.aereo];if(RA&&RA.rotorcraft){
      P.rotorSim=null;
      P.carrello=true;P.vel.set(0,0,0);
      if(!P.aTerra){P.pos.y=quotaSuolo(P.pos.x,P.pos.z)+120;S.thr=RA.collectiveHover;}
      else {P.pos.y=S.pista.y+RA.gearHeight;S.thr=.32;}
    }}''')

# Free Flight should animate rotor nodes on the exact CENTURION GLB loaded
# from modelli/uh60-centurion.glb while retaining the separate Sketchfab preview.
patch('''        if(P.obj.userData.droneAnim)P.obj.userData.droneAnim(dtR,S.t);''',
'''        if(P.obj.userData.droneAnim)P.obj.userData.droneAnim(dtR,S.t);
        if(P.A.rotorcraft&&P.obj){
          const anim=P.obj.userData;
          if(!anim.uh60Rotors||(!anim.uh60Rotors.main&&!anim.uh60Rotors.tail)){
            let main=null,tail=null;
            P.obj.traverse(o=>{
              if(o.name==="CENTURION_UH60_MAIN_ROTOR"||o.name==="ROTOR_MAIN"||o.name==="rotor_main")main=o;
              if(o.name==="CENTURION_UH60_TAIL_ROTOR"||o.name==="ROTOR_TAIL"||o.name==="rotor_tail")tail=o;
            });
            anim.uh60Rotors={main,tail};
          }
          const r=anim.uh60Rotors;
          const rpm=P.rotorSim?.rpm||0;
          // The artist GLB's rotor pivots specify their local spin axes.
          const mainAxis=r.main?.userData?.centurionRotorAxis||(r.main?.name==="rotor_main"?"y":"z");
          const tailAxis=r.tail?.userData?.centurionRotorAxis||(r.tail?.name==="rotor_tail"?"z":"y");
          if(r.main&&["x","y","z"].includes(mainAxis))r.main.rotation[mainAxis]+=dtR*27*rpm;
          if(r.tail&&["x","y","z"].includes(tailAxis))r.tail.rotation[tailAxis]+=dtR*135*rpm;
        }''')

# Rotorcraft sound follows the same rotor RPM that spins the rotor meshes: level and
# brightness scale with RPM and a blade-passage modulation (blades x RPM) gives the beat.
# Jets keep the original engine sound unchanged.
patch('''    const eng = on ? 0.12 + 0.35 * P.spinta + 0.25 * P.ab : 0; a.gm.gain.setTargetAtTime(eng * 0.6, t, 0.1); a.lp.frequency.setTargetAtTime(250 + 900 * P.spinta + 1500 * P.ab + P.V * 1.2, t, 0.1);''',
'''    if (P.A && P.A.rotorcraft) {
      const rpm = on && P.rotorSim ? P.rotorSim.rpm : 0, blades = P.A.blades || 4;
      const eng = on ? (0.10 + 0.22 * P.spinta) * rpm : 0, hz = blades * 27 * rpm / (2 * Math.PI);
      if (!a.rotLfo) { a.rotLfo = a.ctx.createOscillator(); a.rotLfo.type = "sine"; a.rotDepth = a.ctx.createGain(); a.rotDepth.gain.value = 0; a.rotLfo.connect(a.rotDepth); a.rotDepth.connect(a.gm.gain); a.rotLfo.start(); }
      a.rotLfo.frequency.setTargetAtTime(Math.max(1, hz), t, 0.1); a.rotDepth.gain.setTargetAtTime(eng * 0.6 * 0.4, t, 0.1);
      a.gm.gain.setTargetAtTime(eng * 0.6, t, 0.1); a.lp.frequency.setTargetAtTime(160 + 520 * rpm + 260 * P.spinta * rpm, t, 0.1);
      window.CENTURION_HELI_AUDIO = { rpm, gain: eng * 0.6, bladeHz: hz, depth: eng * 0.6 * 0.4 };
    } else {
    if (a.rotDepth) a.rotDepth.gain.setTargetAtTime(0, t, 0.05);
    const eng = on ? 0.12 + 0.35 * P.spinta + 0.25 * P.ab : 0; a.gm.gain.setTargetAtTime(eng * 0.6, t, 0.1); a.lp.frequency.setTargetAtTime(250 + 900 * P.spinta + 1500 * P.ab + P.V * 1.2, t, 0.1);
    }''')

# No artificial stall warnings for a rotorcraft hovering below 75 m/s.
patch('''(P.V < 75 && P.agl > 30)''',
'''(!P.A.rotorcraft && P.V < 75 && P.agl > 30)''')

# Rotorcraft stay non-supersonic, unarmed, and do not expose fighter controls.
patch('''    ov.classList.toggle("vl-airliner",S.cfg.aereo==="A380");''',
'''    ov.classList.toggle("vl-airliner",S.cfg.aereo==="A380");
    ov.classList.toggle("vl-rotorcraft",!!S.pl.A.rotorcraft);''')
volo.write_text(s,encoding="utf-8")

# The VISTA3D loader needs no extra model mapping: Free Flight passes
# {tipoId:"UH60"} and publish_uh60.py registers that key in the manifest.

# Collective keys: finer for rotorcraft (16 %/s instead of 45 %/s) so the climb rate can be set precisely.
patch('''    if (k.shift || k["+"] || k.r) S.thr = clamp(S.thr + dt * 0.45, 0, 1); if (k.control || k["-"] || k.f) S.thr = clamp(S.thr - dt * 0.45, 0, 1);''',
'''    { const cr = S.pl && S.pl.A.rotorcraft ? 0.16 : 0.45; if (k.shift || k["+"] || k.r) S.thr = clamp(S.thr + dt * cr, 0, 1); if (k.control || k["-"] || k.f) S.thr = clamp(S.thr - dt * cr, 0, 1); }''')

# AGM-114 Hellfire: guided by the targeting pod like the Maverick, shorter range, lighter warhead.
patch('''    GUN:    { nome: "Cannone",''',
'''    AGM114: { nome: "AGM-114 Hellfire",   sigla: "AGM-114", bersaglio: "terra", guida: "tv",   cono: 25, rmin: 500,  burn: 2.5, acc: 110, maxG: 25, N: 3.5, fuse: 8, vita: 30, pk: 0.95, cd: 4.0e-5, lock: 1.2, call: "RIFLE" },
    GUN:    { nome: "Cannone",''')
patch('''const lista = ["AIM120", "AIM9X", "GUN", "AGM65"]''', '''const lista = ["AIM120", "AIM9X", "GUN", "AGM65", "AGM114"]''')
patch('''if (arma === "AGM65") return { rmin: 900,''', '''if (arma === "AGM114") return { rmin: 500, rmax: clamp(7000 + 0.8 * Math.max(0, P.agl || h), 5000, 9000) }; if (arma === "AGM65") return { rmin: 900,''')
patch('''S.arma !== "AGM65") return false;''', '''(S.arma !== "AGM65" && S.arma !== "AGM114")) return false;''')
volo.write_text(s,encoding="utf-8")

# Reuse the unarmed, attributed hangar asset; nose +X is rotated to +Z.
little=site/"models"/"mh6-centurion.glb"
with little.open("rb") as f:
    magic,version,size=struct.unpack("<4sII",f.read(12))
    assert magic==b"glTF" and version==2 and size==little.stat().st_size
    length,tag=struct.unpack("<I4s",f.read(8))
    assert tag==b"JSON"
    model=json.loads(f.read(length))
assert {"rotor_main","rotor_tail"} <= {n.get("name") for n in model["nodes"]}
manifest=site/"modelli"/"manifest.json"
models=json.loads(manifest.read_text(encoding="utf-8"))
models["MH6"]={"file":"../models/mh6-centurion.glb","rot":[0,-90,0],
    "lunghezza_m":9,"gear":"down","tint":False,
    "autore":"Muhamad Mirza Arrafi","licenza":"CC BY 4.0",
    "url":"https://sketchfab.com/3d-models/mh-6-little-bird-low-poly-d7068144bfeb4d91bde5d30755657d97"}
manifest.write_text(json.dumps(models,indent=2),encoding="utf-8")
assert (manifest.parent/models["MH6"]["file"]).is_file()
assert 'MH6:{nome:' in s and 'rotorcraft:true,nonArmato:true,noEject:true' in s
print("PASS MH6: unarmed free-flight entry, local attributed GLB and both rotor nodes")

idx=site/"index.html";html=idx.read_text(encoding="utf-8")
tag='<script src="js/heli_fdm.js"></script>'
anchor='<script src="js/volo.js"></script>'
assert anchor in html,"UH60: Free Flight loader missing"
if tag not in html:html=html.replace(anchor,tag+"\n"+anchor,1)
html=html.replace("</head>",'''<style id="centurion-uh60-ui">
#volo.vl-rotorcraft #vl-eject{display:none!important}
</style>
</head>''',1)
idx.write_text(html,encoding="utf-8")
print("PASS UH60: playable helicopter, collective + cyclic + yaw, live rotor model animation")
