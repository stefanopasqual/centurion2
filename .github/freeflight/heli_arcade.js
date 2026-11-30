/* Screen-space recreational arcade: no world targets or aircraft weapon integration. */
(() => {
  "use strict";
  const available=id=>id==="UH60"||id==="MH6";
  const newRound=()=>({charges:8,points:0,next:0});
  function pulse(state,index){
    if(!Number.isInteger(index)||index<0||index>2||state.charges<=0)return null;
    const hit=index===state.next;
    state.charges--;
    if(hit)state.points++;
    state.next=(state.next+(hit?1:2))%3;
    return hit;
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={available,newRound,pulse};
  if(typeof window==="undefined")return;
  let ui=null;
  function mount(parent,standalone=false){
    const panel=document.createElement("section");
    panel.setAttribute("aria-label","Gioco arcade elicottero");
    panel.style.cssText="position:absolute;top:15%;right:8px;z-index:12;max-width:min(210px,45%);font:600 12px system-ui;color:#fff;text-align:center";
    function button(container,label){
      const b=document.createElement("button");
      b.type="button";b.textContent=label;
      b.style.cssText="min-height:44px;padding:6px;border:1px solid #6d8490;border-radius:6px;background:#1a2934;color:white;font:inherit;touch-action:manipulation;cursor:pointer";
      container.appendChild(b);return b;
    }
    const toggle=button(panel,"ARCADE");
    toggle.setAttribute("aria-expanded",String(standalone));
    if(standalone){toggle.style.display="none";panel.style.cssText="position:relative;width:100%;font:600 14px system-ui;color:#fff;text-align:center";}
    const box=document.createElement("div");
    box.hidden=!standalone;
    box.style.cssText="margin-top:4px;padding:7px;border-radius:8px;background:rgba(12,22,32,.94)";
    panel.appendChild(box);
    const status=document.createElement("div");
    status.setAttribute("aria-live","polite");box.appendChild(status);
    const field=document.createElement("div");
    field.style.cssText="display:flex;gap:4px;justify-content:center;margin:6px 0";
    box.appendChild(field);
    let state=newRound(),enabled=false;
    const buttons=[0,1,2].map(i=>{
      const b=button(field,String(i+1));
      b.setAttribute("aria-label","Simbolo arcade "+(i+1));
      b.addEventListener("click",()=>{
        if(!enabled)return;
        const hit=pulse(state,i);
        if(hit===null)return;
        if(typeof b.animate==="function")b.animate([{opacity:.25},{opacity:1}],{duration:180});
        render(hit?"CENTRO":"MANCATO");
      });
      return b;
    });
    const restart=button(box,"Ricomincia");
    restart.addEventListener("click",()=>{state=newRound();render()});
    function render(message=""){
      status.textContent=(message?message+" · ":"")+"Punti "+state.points+" · impulsi "+state.charges;
      buttons.forEach((b,i)=>{
        const lit=i===state.next&&state.charges>0;
        b.style.background=lit?"#a27626":"#1a2934";
        b.disabled=!enabled||state.charges===0;
        b.setAttribute("aria-pressed",String(lit));
      });
      restart.disabled=!enabled;
    }
    toggle.addEventListener("click",()=>{box.hidden=!box.hidden;toggle.setAttribute("aria-expanded",String(!box.hidden))});
    for(const ev of ["pointerdown","pointerup","touchstart","touchend","click","keydown","keyup"]){
      panel.addEventListener(ev,e=>e.stopPropagation());
    }
    parent.appendChild(panel);
    render();
    return {parent,panel,session:null,
      reset(){state=newRound();box.hidden=!standalone;toggle.setAttribute("aria-expanded",String(standalone));render()},
      setEnabled(value){value=!!value;if(enabled===value)return;enabled=value;toggle.disabled=!value;render()}
    };
  }
  function openHome(){
    if(document.getElementById("centurion-heli-arcade-dialog"))return;
    const dialog=document.createElement("dialog");
    dialog.id="centurion-heli-arcade-dialog";
    dialog.setAttribute("aria-labelledby","centurion-heli-arcade-title");
    const title=document.createElement("h2");
    title.id="centurion-heli-arcade-title";title.textContent="ELICOTTERI ARCADE";
    const description=document.createElement("p");
    description.textContent="UH-60M Black Hawk / MH-6 Little Bird — seleziona il simbolo illuminato.";
    dialog.appendChild(title);dialog.appendChild(description);
    mount(dialog,true).setEnabled(true);
    const close=document.createElement("button");
    close.type="button";close.textContent="Torna al menu";
    close.addEventListener("click",()=>dialog.close());
    dialog.appendChild(close);
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    document.body.appendChild(dialog);dialog.showModal();
  }
  window.CENTURION_HELI_ARCADE={openHome,sync(parent,aircraft,session,enabled){
    if(!parent)return;
    if(!available(aircraft)){
      if(ui)ui.panel.hidden=true;
      return;
    }
    if(!ui||ui.parent!==parent||!ui.panel.isConnected){
      if(ui)ui.panel.remove();
      ui=mount(parent);
    }
    if(ui.session!==session){ui.session=session;ui.reset()}
    ui.panel.hidden=false;ui.setEnabled(enabled);
  }};
})();
