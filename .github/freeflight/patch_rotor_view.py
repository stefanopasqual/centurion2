#!/usr/bin/env python3
"""Rotorcraft-only cosmetic camera and recreational controls; no dynamics changes."""
from pathlib import Path
import sys
root=Path(sys.argv[1])
p=root/"js"/"volo.js"
s=p.read_text(encoding="utf-8")
def patch(old,new):
    if s.count(old)!=1:
        raise RuntimeError("Rotor view anchor missing or ambiguous: "+old[:100])
    return s.replace(old,new,1)
s=patch("  function comandiTouch() {",'''  let rotorUi=null;
  function comandiTouch() {
    if(window.CENTURION_ROTOR_VIEW)rotorUi=CENTURION_ROTOR_VIEW.mount(ov,value=>{TOUCH.rud=value;});''')
s=patch('const liv = ov.querySelector("#vl-manetta-liv");',
        'if(rotorUi)rotorUi.sync(!!S.pl.A?.rotorcraft,S.thr); const liv = ov.querySelector("#vl-manetta-liv");')
s=patch("const _L=Math.max(15,S.camL||15);",'''if(P.A.rotorcraft&&window.CENTURION_ROTOR_VIEW){
      const size=S.camL>0?S.camL:(P.A.length||9);
      const f=CENTURION_ROTOR_VIEW.frame(size,camera.aspect,_fwd.x,_fwd.z,S.rotorChaseHeading);
      S.rotorChaseHeading=f.heading;
      _cp.set(f.x,f.y,f.z);
      if(!S.rotorChaseOff)S.rotorChaseOff=_cp.clone();
      S.rotorChaseOff.lerp(_cp,Math.min(1,dt*6));
      if(S.rotorChaseOff.length()<size*.8)S.rotorChaseOff.copy(_cp);
      camera.position.copy(P.pos).add(S.rotorChaseOff);
      camera.position.y=Math.max(camera.position.y,quotaSuolo(camera.position.x,camera.position.z)+1.5);
      camera.up.set(0,1,0);camera.lookAt(P.pos.clone().add(V3(0,f.targetY,0)));
      camera.fov=f.fov;camera.updateProjectionMatrix();return;
    }
    const _L=Math.max(15,S.camL||15);''')
s=patch('ov.classList.toggle("vl-rotorcraft",!!S.pl.A.rotorcraft);',
        'ov.classList.toggle("vl-rotorcraft",!!S.pl.A.rotorcraft); if(S.cfg.aereo==="MH6")S.cam="chase";')
p.write_text(s,encoding="utf-8")
(root/"js"/"rotor_view.js").write_bytes(Path(__file__).with_name("rotor_view.js").read_bytes())
index=root/"index.html";html=index.read_text(encoding="utf-8")
anchor='<script src="js/volo.js"></script>'
if html.count(anchor)!=1 or html.count("</head>")!=1:
    raise RuntimeError("Rotor UI HTML anchors")
html=html.replace(anchor,'<script src="js/rotor_view.js"></script>\n'+anchor,1)
style='''<style id="rotor-view-style">
#volo #vl-rotor-pedals[hidden]{display:none!important}
#volo.vl-rotorcraft #vl-manetta-ab,#volo.vl-rotorcraft #vl-pedali #vl-pedsx,#volo.vl-rotorcraft #vl-pedali #vl-peddx,#volo.vl-rotorcraft #vl-pedali #vl-freno{display:none!important}
#volo.vl-rotorcraft #vl-rotor-pedals{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#fff;text-shadow:0 1px 3px #000;background:rgba(10,25,35,.76);border:1px solid #718894;border-radius:8px;padding:4px 10px;font:700 10px system-ui;pointer-events:auto!important;touch-action:none}
#volo.vl-rotorcraft #vl-rotor-pedals input{width:min(190px,29vw);height:34px;margin:0;accent-color:#72e8c1;pointer-events:auto!important;touch-action:none}
</style>'''
index.write_text(html.replace("</head>",style+"\n</head>",1),encoding="utf-8")
print("PASS: close centered rotorcraft chase view, MH6 exterior default and independent touch pedal presentation")
