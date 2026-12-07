/* Decorative chase camera and recreational rotorcraft input presentation. */
(() => {
  function frame(size,aspect,fx,fz,previous){
    const L=Number.isFinite(size)&&size>0?size:9;
    const a=Number.isFinite(aspect)&&aspect>0?aspect:1.6;
    const h=Math.hypot(fx,fz);
    const heading=Number.isFinite(h)&&h>1e-4?{x:fx/h,z:fz/h}:(previous||{x:0,z:1});
    const {x,z}=heading, distance=1.12*L*Math.max(1,1.15/a), side=.43*L;
    return {x:-x*distance-z*side,y:.32*L,z:-z*distance+x*side,targetY:.06*L,fov:46,heading};
  }
  function mount(host,setRudder){
    const cyclic=host.querySelector("#vl-stickzona .vl-hint"),
      collective=host.querySelector("#vl-manetta span"),pedals=host.querySelector("#vl-pedali");
    if(!cyclic||!collective||!pedals)return null;
    const oldCyclic=cyclic.textContent,oldCollective=collective.textContent;
    const label=document.createElement("label"),slider=document.createElement("input");
    label.id="vl-rotor-pedals";label.hidden=true;label.textContent="PEDALIERA";
    slider.type="range";slider.min="-1";slider.max="1";slider.step=".02";slider.value="0";
    slider.setAttribute("aria-label","Pedaliera analogica del gioco");
    label.appendChild(slider);pedals.appendChild(label);
    let enabled=false,shown=-1;
    function release(){slider.value="0";if(enabled)setRudder(0);}
    slider.addEventListener("input",()=>{if(enabled)setRudder(Math.max(-1,Math.min(1,Number(slider.value)||0)));});
    for(const ev of ["pointerdown","pointermove","touchstart","touchmove","click","keydown"])
      label.addEventListener(ev,e=>e.stopPropagation());
    for(const ev of ["pointerup","pointercancel","lostpointercapture","touchend","touchcancel","keyup"]){
      slider.addEventListener(ev,e=>{e.stopPropagation();release();});
    }
    slider.addEventListener("blur",release);window.addEventListener("blur",release);
    return {sync(active,value){
      active=!!active;
      if(active!==enabled){
        if(enabled)release();enabled=active;
        if(enabled){release();cyclic.textContent="CICLICO";collective.title="Collettivo simulato";}
        else{cyclic.textContent=oldCyclic;collective.textContent=oldCollective;collective.removeAttribute("title");}
        label.hidden=!active;slider.disabled=!active;shown=-1;
      }
      if(active){
        const pct=Math.round(Math.max(0,Math.min(1,Number(value)||0))*100);
        if(pct!==shown){shown=pct;collective.textContent="COLL. "+pct+"%";}
      }
    }};
  }
  const api={frame,mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window!=="undefined")window.CENTURION_ROTOR_VIEW=api;
})();
