/* Current-mirror mismatch under a deterministic in-plane process gradient. */
(function (root) {
  "use strict";
  const xml = value => String(value).replace(/[<>&"']/g, c => ({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&#39;"})[c]);
  const dec = (n, places=2) => Number(n.toFixed(places)).toString();
  const signed = n => (n >= .0005 ? "+" : "") + dec(Math.abs(n)<.0005?0:n,3) + "%";
  let serial = 0;

  function mirrorUnits(result) {
    const devices=result?.devices || [];
    if (devices.length < 2) return null;
    const first=devices[0], supply=first.body, gate=first.gate;
    if (gate===supply) return null;
    const units=[], outputs=new Set();
    for (const d of devices) {
      if (d.type!==first.type || d.gate!==gate || d.body!==supply || !d.bounds) return null;
      if (d.source!==supply && d.drain!==supply) return null;
      const drain=d.source===supply ? d.drain : d.source;
      if (drain===supply) return null;
      const group=drain===gate?"A":"B";
      if (group==="B") outputs.add(drain);
      const b=d.bounds;
      units.push({id:d.id,group,net:drain,type:d.type,w:d.w,l:d.l,box:b,x:b.x+b.w/2,y:b.y+b.h/2});
    }
    return outputs.size===1 && units.some(u=>u.group==="A") ? units : null;
  }

  function estimate(units,deck,angle,strength) {
    if (!units?.length) return null;
    const a=angle*Math.PI/180, lx=Math.cos(a), ly=Math.sin(a);
    const cx=(Math.min(...units.map(u=>u.x))+Math.max(...units.map(u=>u.x)))/2;
    const cy=(Math.min(...units.map(u=>u.y))+Math.max(...units.map(u=>u.y)))/2;
    const group={A:{nominal:0,adjusted:0},B:{nominal:0,adjusted:0}};
    const points=units.map(u=>{
      const shift=((u.x-cx)*lx+(u.y-cy)*ly)*deck.lambda*strength/10;
      const wl=u.w/u.l, g=group[u.group];
      g.nominal+=wl;g.adjusted+=wl*(1+shift/100);
      return {...u,shift};
    });
    if (points.some(p=>p.shift<=-100)) return {points,valid:false};
    const nominal=group.B.nominal/group.A.nominal,ratio=group.B.adjusted/group.A.adjusted;
    const shiftA=100*(group.A.adjusted/group.A.nominal-1),shiftB=100*(group.B.adjusted/group.B.nominal-1);
    return {points,valid:true,nominal,ratio,error:100*(ratio/nominal-1),shiftA,shiftB,current:100*ratio};
  }

  function placements(cell,result,deck) {
    const choices=[],active=mirrorUnits(result);
    if (active) choices.push({key:"active",name:"Open mirror",cell,units:active});
    const p=cell?.designParams || cell?.pcell?.params || {};
    const w=Math.min(64,Math.max(6,Math.round(active?.[0].w||p.w||16)));
    const l=Math.min(12,Math.max(2,Math.round(active?.[0].l||p.l||4)));
    const type=active?.[0].type || "NMOS";
    for(const [key,name] of [["grouped","Grouped"],["interdigitated","Interdigitated"],["centroid","Common centroid"]]){
      try {
        const layout=key==="interdigitated" ? root.FabCells.make("intermirror",{w,l,type,pairs:2,order:"abab"},deck)
          : root.ProCells.make("mirror",{w,l,type,pattern:key});
        const units=mirrorUnits(root.LayoutModel.analyze(layout,deck));
        if (units) choices.push({key,name,cell:layout,units});
      } catch (err) {
        choices.push({key,name,reason:err.message});
      }
    }
    return choices;
  }

  function drawMap(choice,estimate,angle,strength,id,lambda) {
    const W=620,H=300,pad=45;
    const area=choice.cell.shapes.filter(s=>["nactive","pactive","poly","contact"].includes(s.layer));
    const boxes=area.length ? area : choice.units.map(u=>u.box);
    const xmin=Math.min(...boxes.map(s=>s.x)),ymin=Math.min(...boxes.map(s=>s.y));
    const xmax=Math.max(...boxes.map(s=>s.x+s.w)),ymax=Math.max(...boxes.map(s=>s.y+s.h));
    const scale=Math.min((W-2*pad)/(xmax-xmin||1),(H-2*pad)/(ymax-ymin||1));
    const X=x=>W/2+(x-(xmin+xmax)/2)*scale,Y=y=>H/2+(y-(ymin+ymax)/2)*scale;
    const mask=area.map(s=>'<rect x="'+X(s.x)+'" y="'+Y(s.y)+'" width="'+s.w*scale+'" height="'+s.h*scale+'" class="mt-'+s.layer+'"/>').join("");
    const colors={A:"#72e4c5",B:"#f2b56d"},r=angle*Math.PI/180,dx=Math.cos(r),dy=Math.sin(r);
    const aX=48*dx,aY=48*dy;
    // A fixed signed color scale, ±5% gain change. The color at a channel is
    // comparable across alternative placements, process decks and gradient angles.
    const centerX=X((Math.min(...choice.units.map(u=>u.x))+Math.max(...choice.units.map(u=>u.x)))/2);
    const centerY=Y((Math.min(...choice.units.map(u=>u.y))+Math.max(...choice.units.map(u=>u.y)))/2);
    const distance=50*scale/(lambda*Math.max(.001,strength));
    const marks=estimate.points.map((p,i)=>{
      const x=X(p.x),y=Y(p.y),c=colors[p.group],s=p.box,groupIndex=choice.units.slice(0,i+1).filter(u=>u.group===p.group).length;
      const width=Math.max(3,s.w*scale),height=Math.max(3,s.h*scale);
      const name=xml(p.group+groupIndex+" · "+p.id+" · "+p.net+" · Δβ "+signed(p.shift));
      return '<g><title>'+name+'</title><rect x="'+(x-width/2)+'" y="'+(y-height/2)+'" width="'+width+'" height="'+height+'" fill="'+c+'" stroke="'+c+'" fill-opacity=".66"/><text x="'+x+'" y="'+(y+height/2+13)+'" class="mt-unit" fill="'+c+'">'+p.group+groupIndex+'</text></g>';
    }).join("");
    return '<defs><linearGradient id="'+id+'g" gradientUnits="userSpaceOnUse" x1="'+(centerX-distance*dx)+'" y1="'+(centerY-distance*dy)+'" x2="'+(centerX+distance*dx)+'" y2="'+(centerY+distance*dy)+'"><stop stop-color="#244c64"/><stop offset=".5" stop-color="#1a3038"/><stop offset="1" stop-color="#76513d"/></linearGradient><pattern id="'+id+'p" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".85" fill="#b3cfcc" opacity=".24"/></pattern></defs>'+
      '<rect width="'+W+'" height="'+H+'" fill="'+(strength?'url(#'+id+'g)':'#1a3038')+'"/><rect width="'+W+'" height="'+H+'" fill="url(#'+id+'p)"/>'+mask+marks+
      '<g transform="translate(70,46)"><rect x="-62" y="-34" width="124" height="67" rx="5" fill="#0a1a22" opacity=".92"/><g transform="scale(.53)"><line x1="'+(-aX)+'" y1="'+(-aY)+'" x2="'+aX+'" y2="'+aY+'" stroke="#fff2d7" stroke-width="3"/><path d="M-10 -6 L0 0 -10 6" fill="none" stroke="#fff2d7" stroke-width="3" transform="translate('+aX+','+aY+') rotate('+angle+')"/></g><text x="0" y="28" class="mt-compass">β GRADIENT</text></g>';
  }

  function mount(host,{cell,result,deck}) {
    const choices=placements(cell,result,deck),available=choices.filter(c=>c.units),id="mt"+(++serial);
    if (!available.length) {host.textContent="No mirror can be extracted with this process deck.";return ()=>{};}
    const state={key:available[0].key,angle:0,strength:5};
    host.innerHTML='<section class="mt-lab"><div class="mt-head"><h2>Current mirror matching</h2><p>Rotate the process gradient and compare how finger placement changes the mirror current.</p></div>'+
      '<div class="mt-work"><div class="mt-map"><div class="mt-title"><strong data-mt-name></strong><span data-mt-count></span></div><svg viewBox="0 0 620 300" role="img" aria-label="Extracted channel locations in the process gradient. Drag to set direction."></svg>'+
      '<div class="mt-caption"><span><i class="mt-keyA"></i>A · reference</span><span><i class="mt-keyB"></i>B · output</span><span>Drag across the die to rotate</span></div></div>'+
      '<div class="mt-controls"><div class="mt-kpi"><span>Estimated mirror error</span><strong data-mt-error></strong><small data-mt-current></small></div>'+
      '<label>Direction <output data-mt-bearing></output><input aria-label="Gradient direction" type="range" min="0" max="359" value="0" step="1" data-mt-angle></label>'+
      '<label>Gain gradient <output data-mt-slope></output><input aria-label="Gain gradient per ten micrometres" type="range" min="0" max="15" step=".1" value="5" data-mt-strength></label></div></div>'+
      '<div class="mt-options" aria-label="Mirror placement"></div><div class="mt-readings"><span>A gain change <b data-mt-a></b></span><span>B gain change <b data-mt-b></b></span><span>Output / reference <b data-mt-ratio></b></span></div>'+
      '<details><summary>How the estimate works</summary><p>The gradient changes the local MOS gain parameter β linearly with position. Each channel contributes in proportion to its extracted W/L. The reference branch is biased to 100 µA and both branches operate in saturation at equal drain voltage. Error is relative to the nominal W/L ratio. The three comparison layouts use two A fingers and two B fingers each.</p></details></section>';
    const q=s=>host.querySelector(s),svg=q("svg");
    const optionBox=q(".mt-options");
    choices.forEach(choice=>{
      const button=document.createElement("button");button.type="button";button.dataset.mtChoice=choice.key;
      const label=document.createElement("span"),value=document.createElement("b");
      label.textContent=choice.name;button.append(label,value);optionBox.append(button);
      if(choice.reason){button.disabled=true;button.title=choice.reason;value.textContent="Unavailable";}
    });
    function render(){
      let selected;
      for(const choice of available){
        const e=estimate(choice.units,deck,state.angle,state.strength);
        const b=q('[data-mt-choice="'+choice.key+'"]');
        b.setAttribute("aria-pressed",String(state.key===choice.key));b.querySelector("b").textContent=e.valid?signed(e.error):"Out of range";
        if(state.key===choice.key)selected={choice,e};
      }
      const {choice,e}=selected;
      q("[data-mt-name]").textContent=choice.key==="active"?choice.cell.name:choice.name+" mirror";
      q("[data-mt-count]").textContent=choice.units.length+" channels";
      svg.innerHTML=drawMap(choice,e,state.angle,state.strength,id,deck.lambda);
      q("[data-mt-bearing]").textContent=state.angle+"°";q("[data-mt-angle]").value=state.angle;
      q("[data-mt-slope]").textContent=dec(state.strength,1)+"% / 10 µm";
      q("[data-mt-error]").textContent=e.valid?signed(e.error):"Out of range";
      q("[data-mt-current]").textContent=e.valid?dec(e.current,3)+" µA output at 100 µA reference":"Reduce the gain gradient to keep β positive.";
      q("[data-mt-a]").textContent=e.valid?signed(e.shiftA):"—";q("[data-mt-b]").textContent=e.valid?signed(e.shiftB):"—";
      q("[data-mt-ratio]").textContent=e.valid?dec(e.ratio,5):"—";
    }
    const events=new AbortController(),on=(el,k,fn)=>el.addEventListener(k,fn,{signal:events.signal});
    on(optionBox,"click",e=>{const b=e.target.closest("[data-mt-choice]");if(b&&!b.disabled){state.key=b.dataset.mtChoice;render();}});
    on(q("[data-mt-angle]"),"input",e=>{state.angle=Number(e.target.value);render();});
    on(q("[data-mt-strength]"),"input",e=>{state.strength=Number(e.target.value);render();});
    let drag=null;
    on(svg,"pointerdown",e=>{if(e.button!==0||drag)return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};svg.setPointerCapture(e.pointerId);});
    on(svg,"pointermove",e=>{
      if(drag?.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.hypot(dx,dy)<3)return;state.angle=(Math.round(Math.atan2(dy,dx)*180/Math.PI)+360)%360;render();
    });
    for(const k of ["pointerup","lostpointercapture","pointercancel"])on(svg,k,e=>{if(drag?.id===e.pointerId)drag=null;});
    render();
    return ()=>{events.abort();host.replaceChildren();};
  }
  const api={mount,mirrorUnits,estimate,placements};
  root.MatchingLab=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);
