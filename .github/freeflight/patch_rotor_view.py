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
s=patch("  function comandiTouch() {",'''  let rotorUi=null,resetRotorTouch=null;
  function comandiTouch() {
    if(window.CENTURION_ROTOR_VIEW)rotorUi=CENTURION_ROTOR_VIEW.mount(ov,value=>{TOUCH.rud=value;},value=>{if(S?.pl?.A?.rotorcraft&&!S.pausa&&!S.fine)S.thr=value;});''')
s=patch('const liv = ov.querySelector("#vl-manetta-liv");',
        'if(rotorUi)rotorUi.sync(!!S.pl.A?.rotorcraft,S.thr,!S.pausa&&!S.fine&&!S.menu&&S.pl.vivo); const liv = ov.querySelector("#vl-manetta-liv");')
s=patch('zona.addEventListener("pointerup", fine); zona.addEventListener("pointercancel", fine);',
        '''zona.addEventListener("pointerup", fine); zona.addEventListener("pointercancel", fine); zona.addEventListener("lostpointercapture", fine);
    resetRotorTouch=()=>{if(TOUCH.id!==null)fine({pointerId:TOUCH.id});TOUCH.rud=0;};
    window.addEventListener("blur",()=>{if(S?.pl?.A?.rotorcraft)resetRotorTouch();});''')
s=patch('function distruggiScena() {',
        'function distruggiScena() { if(S?.pl?.A?.rotorcraft&&resetRotorTouch)resetRotorTouch(); if(rotorUi)rotorUi.sync(false,0,false);')
s=patch('if (!S || S.fine) return; S.pausa = on;',
        'if (!S || S.fine) return; S.pausa = on; if(on&&S.pl.A.rotorcraft){if(resetRotorTouch)resetRotorTouch();if(rotorUi)rotorUi.sync(true,S.thr,false);}')
s=patch('function carrello() {',
        'function carrello() { if(S?.pl?.A?.rotorcraft)return;')
s=patch('if (b(7)) S.thr = clamp(S.thr + dt * 0.5 * (p.buttons[7].value || 1), 0, 1); if (b(6)) S.thr = clamp(S.thr - dt * 0.5 * (p.buttons[6].value || 1), 0, 1);',
        'const collectiveRate=S.pl.A.rotorcraft&&rotorArcadeActive() ? .16 : .5; if (b(7)) S.thr = clamp(S.thr + dt * collectiveRate * (p.buttons[7].value || 1), 0, 1); if (b(6)) S.thr = clamp(S.thr - dt * collectiveRate * (p.buttons[6].value || 1), 0, 1);')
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
        'ov.classList.toggle("vl-rotorcraft",!!S.pl.A.rotorcraft); if(S.cfg.aereo==="MH6")S.cam="chase"; if(rotorUi)rotorUi.sync(!!S.pl.A.rotorcraft,S.thr,true);')
p.write_text(s,encoding="utf-8")
(root/"js"/"rotor_view.js").write_bytes(Path(__file__).with_name("rotor_view.js").read_bytes())
index=root/"index.html";html=index.read_text(encoding="utf-8")
anchor='<script src="js/volo.js"></script>'
if html.count(anchor)!=1 or html.count("</head>")!=1:
    raise RuntimeError("Rotor UI HTML anchors")
html=html.replace(anchor,'<script src="js/rotor_view.js"></script>\n'+anchor,1)
style='''<style id="rotor-view-style">
#volo #vl-rotor-controls{display:none!important}
#volo.vl-rotorcraft #vl-carrello,#volo.vl-rotorcraft #vl-manetta-ab{display:none!important}
#volo.vl-rotorcraft.vl-rotor-controls-ready #vl-manetta,#volo.vl-rotorcraft.vl-rotor-controls-ready #vl-pedali{display:none!important}
#volo.touch.vl-rotorcraft.vl-rotor-controls-ready #vl-rotor-controls:not([hidden]){display:flex!important;position:absolute;left:50%;bottom:8px;transform:translateX(-50%);width:min(240px,34vw);z-index:16;flex-direction:column;gap:2px;box-sizing:border-box;padding:4px 10px;color:#fff;text-align:center;text-shadow:0 1px 3px #000;background:rgba(10,25,35,.90);border:1px solid #718894;border-radius:8px;font:700 11px system-ui;pointer-events:auto!important;touch-action:none}
#volo.vl-rotorcraft #vl-rotor-controls label{display:flex;flex-direction:column;align-items:center;width:100%}
#volo.vl-rotorcraft #vl-rotor-controls input{display:block;width:100%;height:34px;margin:0;accent-color:#72e8c1;pointer-events:auto!important;touch-action:none}
</style>'''
index.write_text(html.replace("</head>",style+"\n</head>",1),encoding="utf-8")
print("PASS: rotorcraft chase view and independent cyclic, collective and pedal interface")
