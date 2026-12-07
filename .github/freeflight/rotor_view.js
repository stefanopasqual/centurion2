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
  const unit=(value,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(+value)?+value:0));
  function mount(host,setRudder,setCollective){
    const cyclic=host.querySelector('#vl-stickzona .vl-hint');
    if(!cyclic)return null;
    const oldCyclic=cyclic.textContent;
    const panel=document.createElement('section');
    panel.id='vl-rotor-controls';panel.hidden=true;
    panel.setAttribute('aria-label','Comandi elicottero');
    function range(id,title,min,max,step){
      const label=document.createElement('label'),caption=document.createElement('span'),slider=document.createElement('input');
      slider.id=id;slider.type='range';slider.min=String(min);slider.max=String(max);slider.step=String(step);slider.value='0';slider.disabled=true;
      caption.textContent=title;slider.setAttribute('aria-label',title);
      label.appendChild(caption);label.appendChild(slider);panel.appendChild(label);
      return {caption,slider};
    }
    const collective=range('vl-collective','COLLETTIVO',0,1,.01);
    const pedal=range('vl-rotor-pedals','PEDALIERA / IMBARDATA',-1,1,.02);
    host.appendChild(panel);
    host.classList?.add('vl-rotor-controls-ready');
    let enabled=false,active=false;
    function drag(slider,lo,hi){
      let id=null;
      function move(e){
        if(!enabled||id!==e.pointerId)return;
        const r=slider.getBoundingClientRect();
        slider.value=String(lo+(hi-lo)*unit((e.clientX-r.left)/Math.max(1,r.width),0,1));
        slider.dispatchEvent(new Event('input'));
      }
      function clear(){const held=id;id=null;if(held!==null&&slider.hasPointerCapture(held))slider.releasePointerCapture(held);}
      slider.addEventListener('pointerdown',e=>{
        if(!enabled||id!==null||e.button!==0)return;
        e.preventDefault();id=e.pointerId;slider.setPointerCapture(id);move(e);
      });
      slider.addEventListener('pointermove',move);
      for(const ev of ['pointerup','pointercancel','lostpointercapture'])slider.addEventListener(ev,e=>{if(id===e.pointerId)clear();});
      return clear;
    }
    const clearPedal=drag(pedal.slider,-1,1),clearCollective=drag(collective.slider,0,1);
    function release(){clearPedal();pedal.slider.value='0';if(enabled)setRudder(0);}
    pedal.slider.addEventListener('input',()=>{if(enabled)setRudder(unit(pedal.slider.value,-1,1));});
    collective.slider.addEventListener('input',()=>{if(enabled)setCollective(unit(collective.slider.value,0,1));});
    for(const ev of ['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','click','keydown','keyup'])
      panel.addEventListener(ev,e=>e.stopPropagation());
    for(const ev of ['pointerup','pointercancel','lostpointercapture','touchend','touchcancel','keyup','blur'])
      pedal.slider.addEventListener(ev,release);
    window.addEventListener('blur',()=>{clearCollective();release();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clearCollective();release();}});
    return {sync(isRotor,value,ready=true){
      isRotor=!!isRotor;ready=isRotor&&!!ready;
      if(active!==isRotor){active=isRotor;cyclic.textContent=active?'CICLICO':oldCyclic;}
      if(enabled!==ready){if(enabled){clearCollective();release();}enabled=ready;if(enabled)release();}
      panel.hidden=!ready;pedal.slider.disabled=collective.slider.disabled=!ready;
      if(active){
        const pct=Math.round(unit(value,0,1)*100);
        if(Number(collective.slider.value)!==pct/100)collective.slider.value=String(pct/100);
        const title='COLLETTIVO '+pct+'%';
        if(collective.caption.textContent!==title)collective.caption.textContent=title;
      }
    }};
  }
  const api={frame,mount};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.CENTURION_ROTOR_VIEW=api;
})();
