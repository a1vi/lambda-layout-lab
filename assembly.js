/* Interactive package inspection. Camera coordinates use CSS pixels and degrees. */
(function(root){
  "use strict";
  const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  const cache=new WeakMap(),iso=()=>({yaw:-32,pitch:38,zoom:1,panX:0,panY:0}),clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  function terminals(cell,result){
    const groups=new Map();
    for(const shape of cell.shapes){
      if(!shape.port)continue;
      const port=shape.port.toUpperCase(),term=groups.get(port)||{port,nets:new Set(),layers:new Set(),ids:[]};
      term.ids.push(shape.id);term.layers.add(shape.layer);for(const n of result.shapeNets[shape.id]||[])term.nets.add(n);groups.set(port,term);
    }
    const priority=p=>p==="VDD"?0:["GND","VSS"].includes(p)?1:2;
    return [...groups.values()].sort((a,b)=>priority(a.port)-priority(b.port)||a.port.localeCompare(b.port)).map((t,i)=>({pin:i+1,port:t.port,net:t.nets.size===1?[...t.nets][0]:null,ambiguous:t.nets.size>1,layers:[...t.layers],ids:t.ids}));
  }
  function bindCamera(canvas,camera,{draw,pick,hover,stop}){
    const abort=new AbortController(),pointers=new Map(),opts={signal:abort.signal};
    const listen=(target,k,fn,extra)=>target.addEventListener(k,fn,{...opts,...extra});
    const local=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
    let pinch=0;
    const separation=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);};
    listen(canvas,"pointerdown",e=>{
      if(e.button!==0&&e.button!==1)return;e.preventDefault();stop();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
      const p=local(e);pointers.set(e.pointerId,{...p,sx:p.x,sy:p.y,pan:e.shiftKey||e.button===1,moved:false});
      if(pointers.size===2){pinch=separation();for(const p of pointers.values())p.moved=true;}
    });
    listen(canvas,"pointermove",e=>{
      const p=local(e),start=pointers.get(e.pointerId);if(!start){hover?.(p);return;}
      const dx=p.x-start.x,dy=p.y-start.y;start.x=p.x;start.y=p.y;
      if(pointers.size===2){const next=separation();if(pinch>1&&next>1)camera.zoom=clamp(camera.zoom*next/pinch,.42,3.2);pinch=next;}
      else{
        if(!start.moved&&Math.hypot(p.x-start.sx,p.y-start.sy)<3)return;start.moved=true;
        if(start.pan){camera.panX+=dx;camera.panY+=dy;}
        else{camera.yaw=(camera.yaw+dx*.5)%360;camera.pitch=clamp(camera.pitch-dy*.45,5,89.9);}
      }draw();
    });
    function end(e){
      const p=pointers.get(e.pointerId);if(!p)return;pointers.delete(e.pointerId);
      if(!p.moved&&!p.pan&&e.type==="pointerup")pick?.(local(e));if(!pointers.size)pinch=0;
    }
    for(const k of ["pointerup","pointercancel","lostpointercapture"])listen(canvas,k,end);
    listen(canvas,"pointerleave",()=>hover?.(null));
    listen(canvas,"wheel",e=>{e.preventDefault();stop();camera.zoom=clamp(camera.zoom*Math.exp(-clamp(e.deltaY,-140,140)*.002),.42,3.2);draw();},{passive:false});
    listen(canvas,"keydown",e=>{
      if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","=","-","Home"].includes(e.key))return;
      e.preventDefault();stop();if(e.key==="Home")Object.assign(camera,iso());
      else if(["+","=","-"].includes(e.key))camera.zoom=clamp(camera.zoom*(e.key==="-"?.86:1.16),.42,3.2);
      else{const dx=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0,dy=e.key==="ArrowDown"?1:e.key==="ArrowUp"?-1:0;
        if(e.shiftKey){camera.panX+=dx*16;camera.panY+=dy*16;}else{camera.yaw=(camera.yaw+dx*8)%360;camera.pitch=clamp(camera.pitch-dy*6,5,89.9);}}
      draw();
    });
    return ()=>abort.abort();
  }
  function mount(host,ctx){
    const compact=!!ctx.compact,ports=terminals(ctx.cell,ctx.result),min=Math.ceil(ports.length/4)*4,sizes=[16,32,64].filter(n=>n>=min);if(!sizes.length)sizes.push(min);
    const key=ctx.scopeCell||ctx.cell,stored=!compact&&cache.get(key);
    const st=stored||{size:sizes[0],selected:ports.length?1:0,camera:iso(),board:false,explode:0,lid:false,wirebonds:true,rings:true,openings:true,esd:true};
    if(!compact)cache.set(key,st);if(!sizes.includes(st.size))st.size=sizes[0];
    let trace=ctx.trace||"",pins=[],frame=0,spinning=false,alive=true,hit=null,last=0,hovered=null,levels=new Map(),circuit=null;
    function fillPins(){pins=Array.from({length:st.size},(_,i)=>ports[i]||{pin:i+1,net:null,port:null,layers:[],ids:[]});}
    function follow(net){trace=net||"";if(trace)st.selected=pins.find(p=>p.net===trace)?.pin||0;else st.selected=0;update();}
    const buttons=(k,t)=>'<button type="button" data-pkg="'+k+'">'+t+'</button>';
    const layers=[["wirebonds","Bond wires"],["rings","Power rings"],["openings","Pad openings"],["esd","ESD clamps"]];
    fillPins();if(trace)st.selected=pins.find(p=>p.net===trace)?.pin||0;if(st.selected>pins.length)st.selected=0;
    host.innerHTML=compact?'<canvas id="previewCanvas" class="pkg-canvas" tabindex="0" aria-label="Orbit the current package or pick a bonded lead"></canvas><p id="previewCaption"></p>':
      '<section id="packageBench"><div class="pkg-boardnav" role="group" aria-label="Assembly workspace"><button data-pkg="chip">IC package</button><button data-pkg="board">PCB evaluation board</button></div><div class="pkg-tools"><label>Package <select data-key="package">'+sizes.map(n=>'<option value="'+n+'">'+n+'-lead quad package</option>').join("")+'</select></label><div class="pkg-presets" role="group" aria-label="Camera">'+buttons("iso","Isometric")+buttons("top","Top")+buttons("side","Side")+buttons("fit","Fit")+'</div><div class="pkg-scene-controls">'+buttons("spin","Auto-orbit")+buttons("lid","Close lid")+'</div></div>'+
      '<div class="pkg-grid"><div class="pkg-viewport"><canvas class="pkg-canvas" tabindex="0" aria-label="3D quad package. Drag to orbit, Shift-drag to pan, wheel or pinch to zoom. Click a lead to inspect it."></canvas><div class="pkg-legend"><span data-legend="die">Die</span><span data-legend="bond">Bond wire</span><span data-legend="lead">Leadframe</span></div><output class="pkg-hover"></output><div class="pkg-cameranote">Drag to orbit · Shift-drag to pan · Scroll or pinch to zoom</div></div>'+
      '<aside class="pkg-inspector"><div class="pkg-pinhead"><h2>Pad inspector</h2><select data-key="pin" aria-label="Selected package lead"></select></div>'+
      '<div class="pkg-test" hidden><h3>Board logic probes</h3><div class="pkg-signals"></div><button data-pkg="pinmap">Export pin map</button><small>Extracted CMOS switch model · Z = floating · X = unresolved</small></div>'+
      '<h3 class="pkg-pin-name"></h3><p class="pkg-description"></p><ol class="pkg-path"></ol><div class="pkg-links">'+buttons("layout","Locate in layout")+buttons("schematic","Show schematic")+buttons("stack","Inspect silicon")+buttons("analog","Probe in analog lab")+'</div><div class="pkg-meters"></div>'+
      '<fieldset class="pkg-layers"><legend>Assembly layers</legend>'+layers.map(([k,t])=>'<label><input type="checkbox" data-key="'+k+'"> '+t+'</label>').join("")+'</fieldset></aside></div>'+
      '<div class="pkg-actions"><label>Explode assembly <input type="range" data-key="explode" min="0" max="100" step="1"><output data-explode></output></label><span class="pkg-counts"></span></div></section>';
    const canvas=host.querySelector("canvas"),q=s=>host.querySelector(s);
    function setOptions(){if(compact)return;const sel=q('[data-key="pin"]');sel.replaceChildren(new Option("Select a lead","0"));for(const p of pins)sel.add(new Option("Pin "+p.pin+" · "+(p.port||"NC"),p.pin));}
    function render(){
      if(!alive)return;hit=PackageScene.paint(canvas,{cell:ctx.cell,result:ctx.result,deck:ctx.deck,pins,selected:st.selected,hovered,board:st.board,logic:levels,camera:st.camera,wirebonds:st.wirebonds,rings:st.rings,openings:st.openings,esd:st.esd,explode:st.explode,lid:st.lid});
    }
    function paint(time){frame=0;if(!alive)return;if(spinning){if(last)st.camera.yaw=(st.camera.yaw+Math.min(50,time-last)*.015)%360;last=time;}render();if(spinning)schedule();}
    function schedule(){if(!frame&&alive)frame=requestAnimationFrame(paint);}
    function stop(){spinning=false;last=0;q('[data-pkg="spin"]')?.setAttribute("aria-pressed","false");}
    function choose(pin){
      st.selected=pin;const item=pins[pin-1];if(!item)return;
      ctx.onTrace?.(item.net||"");st.selected=pin;trace=item.net||"";update();
    }
    function testPanel(){
      levels=new Map();circuit=st.board&&ctx.logic?.();
      if(!circuit||compact)return;
      for(const n of ctx.result.nets){const bits=circuit.volts.get(n)||0;levels.set(n,ctx.result.issues.length||ctx.result.passives?.length?"X":["Z","0","1","X"][bits]);}
      const signals=q(".pkg-signals"),focused=signals.contains(document.activeElement)?document.activeElement.dataset:null;
      signals.innerHTML=ports.map(p=>{const input=circuit.inputs.includes(p.net),v=levels.get(p.net)||"X";
        return '<div class="pkg-signal"><button type="button" data-testpin="'+p.pin+'" aria-pressed="'+(p.pin===st.selected)+'">TP'+p.pin+' · '+esc(p.port)+'</button>'+(input?'<button data-drive="'+esc(p.net)+'" aria-label="Toggle '+esc(p.net)+'" aria-pressed="'+(v==="1")+'">Drive '+v+'</button>':'<output>'+v+'</output>')+'</div>';}).join("")||"Add a labelled port to create a test point.";
      if(focused)Array.from(signals.querySelectorAll("button")).find(b=>focused.drive?b.dataset.drive===focused.drive:b.dataset.testpin===focused.testpin)?.focus({preventScroll:true});
    }
    function writePinMap(){
      const csv=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
      const rows=[["Lead","Port","Extracted net","Board test point","Mask layers","Logic"],...pins.map(p=>[p.pin,p.port||"NC",p.net,p.net?"TP"+p.pin:"",p.layers.join(" / "),levels.get(p.net)])];
      const a=document.createElement("a"),url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csv).join(",")).join("\r\n")],{type:"text/csv"}));a.href=url;a.download=ctx.cell.name.replace(/[^A-Za-z0-9_-]/g,"_")+"-pinout.csv";host.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function update(){
      const p=pins[st.selected-1],label=p?"Pin "+String(p.pin).padStart(2,"0"):"Internal net",net=p?.port||trace||"";
      if(compact){q("#previewCaption").textContent=(!p&&!trace?"Package":label)+(net?" · "+net:p?" · Unbonded":"")+"  ·  "+ports.length+" bonded / "+pins.length+" leads";schedule();return;}
      testPanel();q(".pkg-test").hidden=!st.board;q('[data-pkg="chip"]').setAttribute("aria-pressed",String(!st.board));q('[data-pkg="board"]').setAttribute("aria-pressed",String(st.board));
      q('[data-key="package"]').value=st.size;q('[data-key="pin"]').value=st.selected;q('[data-key="explode"]').value=st.explode*100;
      q("[data-explode]").textContent=Math.round(st.explode*100)+"%";q(".pkg-counts").textContent=ports.length+" bonded ports · "+pins.length+" leads";
      for(const [k] of layers)q('[data-key="'+k+'"]').checked=st[k];
      q('[data-pkg="lid"]').textContent=st.lid?"Open lid":"Close lid";q('[data-pkg="lid"]').setAttribute("aria-pressed",String(st.lid));
      q('[data-pkg="spin"]').setAttribute("aria-pressed",String(spinning));
      q(".pkg-pin-name").textContent=p?label+" · "+(p.port||"NC"):trace?trace:"Select a lead";
      q(".pkg-description").textContent=!p?(trace?"Internal net without a package bond.":"Pick a lead in the model or use the lead selector."):!p.port?"Unbonded lead.":p.ambiguous?"The port label appears on multiple extracted islands. Inspect the routing in layout.":!p.net?"This pad label has no extracted electrical connection.":/^(GND|VDD|VSS)$/.test(p.net)?"Supply connection to the die.":"Signal connection to the die.";
      const path=p?.port?[...(st.board&&p.net?["Board test point TP"+p.pin]:[]),label,"Gold bond wire","Die pad "+p.port,p.layers.map(l=>LayoutModel.layerMap[l]?.name||l).join(" / ")]:[];
      q(".pkg-path").innerHTML=path.map(s=>'<li>'+esc(s)+'</li>').join("");
      const tracked=p?p.net:trace,shapes=tracked?Object.values(ctx.result.shapeNets).filter(ns=>ns.includes(tracked)).length:0;
      const devices=tracked?ctx.result.devices.filter(d=>[d.gate,d.drain,d.source,d.body].includes(tracked)).length:0;
      q(".pkg-meters").textContent=tracked?shapes+" connected shapes · "+devices+" transistors":"";
      for(const b of host.querySelectorAll(".pkg-links button"))b.disabled=!tracked;
      render();if(spinning)schedule();
    }
    const abort=new AbortController();
    host.addEventListener("click",e=>{
      const b=e.target.closest("button");if(!b)return;
      if(b.dataset.drive){ctx.toggleInput?.(b.dataset.drive);update();return;}
      if(b.dataset.testpin){choose(Number(b.dataset.testpin));return;}
      const k=b.dataset.pkg;if(!k)return;
      if(k==="pinmap"){writePinMap();return;}
      if(k==="chip"||k==="board"){st.board=k==="board";Object.assign(st.camera,iso());stop();update();return;}
      if(["layout","schematic","stack","analog"].includes(k)){const net=pins[st.selected-1]?.net||trace;if(net)ctx.onNavigate?.(k,net);return;}
      if(k==="spin"){spinning=!spinning;last=0;}else if(k==="lid")st.lid=!st.lid;
      else{stop();Object.assign(st.camera,iso());if(k==="top")Object.assign(st.camera,{pitch:89.9,yaw:0});if(k==="side")Object.assign(st.camera,{pitch:9,yaw:0});}
      update();
    },{signal:abort.signal});
    host.addEventListener("input",e=>{const k=e.target.dataset.key;if(!k)return;
      if(k==="pin"){if(+e.target.value)choose(+e.target.value);else{ctx.onTrace?.("");follow("");}return;}
      if(k==="package"){st.size=+e.target.value;fillPins();if(st.selected>st.size)st.selected=0;setOptions();}
      else if(k==="explode")st.explode=+e.target.value/100;else if(layers.some(([l])=>l===k))st[k]=e.target.checked;update();
    },{signal:abort.signal});
    const detach=bindCamera(canvas,st.camera,{draw:schedule,stop,pick:p=>{const pin=hit?.hit(p.x,p.y);if(pin)choose(pin);},hover:p=>{
      if(compact)return;const pin=p&&hit?.hit(p.x,p.y);if(pin===hovered)return;hovered=pin;schedule();const h=q(".pkg-hover");h.textContent=pin?"Pin "+pin+" · "+(pins[pin-1]?.port||"NC"):"";canvas.style.cursor=pin?"pointer":"grab";}});
    const ro=new ResizeObserver(schedule);ro.observe(canvas);setOptions();update();const off=ctx.watchTrace?.(follow);
    return ()=>{alive=false;cancelAnimationFrame(frame);abort.abort();ro.disconnect();detach();off?.();host.replaceChildren();};
  }
  root.AssemblyLab={mount,terminals,bindCamera};
})(typeof window==="undefined"?globalThis:window);
