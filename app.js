(() => {
  "use strict";
  const {layers,layerMap,example,analyze,validate}=LayoutModel;
  const $=id=>document.getElementById(id);
  const iconPaths={
    route:'<path d="M3 18h9V6h9"/><circle cx="3" cy="18" r="1.5"/><circle cx="21" cy="6" r="1.5"/>',via:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 8h2v2H8zm6 0h2v2h-2zM8 14h2v2H8zm6 0h2v2h-2z"/>',ruler:'<path d="m3 16 13-13 5 5L8 21zM8 12l3 3m0-6 2 2m1-5 3 3"/>',
    chip:'<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.4 9a2.7 2.7 0 0 1 5.3.5c0 2-2.7 2.4-2.7 4.4m0 2.6v.1"/>',
    open:'<path d="M3 18V6a1 1 0 0 1 1-1h5l2 3h8v3M3 19l3-8h15l-3 8z"/>',
    save:'<path d="M12 3v11m-4-4 4 4 4-4M4 15v5h16v-5"/>',
    fit:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
    undo:'<path d="M8 5 3 10l5 5m-5-5h11a6 6 0 0 1 6 6v2"/>',
    redo:'<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2"/>',
    select:'<path d="m5 3 14 10-7 1-3 7z"/>',draw:'<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="4 3"/>',
    pan:'<path d="M6 12V8a1.5 1.5 0 0 1 3 0v3-6a1.5 1.5 0 0 1 3 0v6-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6l1-1a1.5 1.5 0 0 1 2 2l-3 6-3 2H9l-3-3-3-5a1.5 1.5 0 0 1 2-2z"/>',
    eye:'<path d="M2 12c5-9 15-9 20 0-5 9-15 9-20 0Z"/><circle cx="12" cy="12" r="2.5"/>',
    off:'<path d="m3 3 18 18M8 6.5c4.4-2 10.6.5 14 5.5a20 20 0 0 1-4 4M5 8.5 2 12c4 6 9 8 14 5.8"/>',
    sliders:'<path d="M3 6h7m5 0h6M3 12h1m5 0h12M3 18h10m5 0h3"/><circle cx="12.5" cy="6" r="2.5"/><circle cx="6.5" cy="12" r="2.5"/><circle cx="15.5" cy="18" r="2.5"/>',
    mouse:'<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 5v5"/>',
    check:'<circle cx="12" cy="12" r="9"/><path d="m7.5 12 3 3 6-6"/>',
    warn:'<path d="m12 3 10 17H2zM12 9v5m0 3v.1"/>'
  };
  function icon(key){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[key]+'</svg>';}
  document.querySelectorAll("i[data-icon]").forEach(e=>{if(iconPaths[e.dataset.icon])e.innerHTML=icon(e.dataset.icon);});
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const canvas=$("canvas"), ctx=canvas.getContext("2d");
  const storageKey="lambda-layout-v1";
  let cell=ProCells.make("mirror"), library="mirror", selected=null, tool="select", layer="metal", tab="overview", result;
  let hidden=new Set(),history=[],future=[],signals={},gesture=null,view={cx:37,cy:42,s:6,base:6},width=1,height=1,toastTimer;
  let doc=cell,scope=[],marked=new Set(),probe=null,guides=[],mode="layout",cleanup=null,dialogType="",clipboard=null,pasteCount=0,smart=true;
  let designSerial=0,soloPrevious=null;
  let trackedNet="",trackerCell=null,trackerResult=null,previewDispose=null,previewModel=null,previewBuild=null,previewKind="",previewScope=null;
  const traceEvents=new EventTarget();
  function watchTrace(fn){const update=()=>fn(trackedNet);traceEvents.addEventListener("change",update);return ()=>traceEvents.removeEventListener("change",update);}
  function followNet(net){
    if(net&&!result?.nets.includes(net))return;
    net=net||"";if(trackedNet===net)return;
    trackedNet=net;$("trackingNet").value=net;traceEvents.dispatchEvent(new Event("change"));
    if(mode==="layout"){presented=null;showLink();queuePaint();}
  }
  function currentContext(){
    return {designKey:designSerial+"|"+scope.join("/"),scopeCell:cell,projectDoc:doc,cell:{...cell,...flatCell()},result,deck:currentDeck(),trace:trackedNet,watchTrace,onTrace:followNet,logic,toggleInput:n=>{if(logic().inputs.includes(n)){signals[n]=!signals[n];panel();}},
      onLocate:(id,net)=>{openMode("layout");if(net)followNet(net);const shape=flatCell().shapes.find(s=>s.id===id);if(shape){hidden.delete(shape.layer);choose([stageShape(id)]);view.cx=shape.x+shape.w/2;view.cy=shape.y+shape.h/2;tab="overview";panel();paint();}},
      onNavigate:(target,n)=>{if(target==="analog")benchMode="spice";followNet(n);if(target==="layout"){focus({net:n});return;}openMode(target);},
      onPlan:next=>{const before=snapshot();doc.projectPlan=MaskTools.clone(next);record(before);refresh();},
      onReview:()=>{openMode("layout");projectPanel?.open("review");},
      onRefresh:()=>{extractNow();renderView();},
      probe:trackedNet?{net:trackedNet}:probe||((result.shapeNets[selected]||[]).length===1?{net:result.shapeNets[selected][0],shape:selected}:{shape:selected}),onProbe:p=>focus(p)};
  }
  function updatePreview(){
    const dock=$("previewDock"),kind=$("previewKind").value,build=mode==="build"?previewBuild:null;
    const r=build?.result||result,scope=build?.cell||cell;
    if(!dock.hidden&&previewModel===r&&previewKind===kind&&previewScope===scope)return;
    previewDispose?.();previewDispose=null;previewScope=null;previewModel=null;
    if(dock.hidden||!r)return;previewModel=r;previewKind=kind;previewScope=scope;
    const ctx=build?{scopeCell:scope,cell:scope,result:r,deck:currentDeck()} :currentContext();
    $("previewName").textContent=(build?"Build preview · ":"3D · ")+scope.name;
    ctx.compact=true;const host=$("previewBody");host.classList.toggle("mini-silicon",kind==="stack");
    previewDispose=kind==="package"?AssemblyLab.mount(host,ctx):PhysicalLab.mount(host,"stack",ctx);
  }
  function showPreview(open){$("previewDock").hidden=!open;$("preview3D").setAttribute("aria-expanded",String(open));updatePreview();}
  function syncContext(){
    if(!result)return;
    if(trackerCell!==cell||trackerResult!==result){
      const select=$("trackingNet");select.replaceChildren(new Option("None",""));
      for(const n of [...result.nets].sort())select.add(new Option(n,n));
      if(trackerCell!==cell||!result.nets.includes(trackedNet))followNet("");
      select.value=trackedNet;trackerCell=cell;trackerResult=result;
    }
    $("contextCell").textContent=cell.name;$("contextDeck").textContent=currentDeck().name+" · "+currentDeck().lambda+" µm/λ";
    updatePreview();
  }
  let scopeSimulation=null,scopeResult=null;
  let wireWidth=4,bendOrder="hv",viaLevel=1,viaCount=1,ruler=null,pendingMaster=null,benchMode="bias";
  let links=null,diagramHighlight=null,pointerProbe=null,schematicHover=null,hoverWire=null,revealWire=null,hoverKey=null,presented=null,linkFrame=0,openCursor=0,showWires=true,lastPointer=null;
  let storageBase=null;
  try{storageBase=localStorage.getItem(storageKey);const saved=JSON.parse(storageBase);if(saved&&MaskTools.validate(saved.cell)&&(!saved.cell.customDeck||LayoutModel.validateDeck(saved.cell.customDeck))){doc=cell=saved.cell;library=["mirror","diffpair","pcellmos","routing","inverter","rcfilter","nand","nor","tgate","pair","nmos","blank"].includes(saved.library)?saved.library:"custom";}}catch{}
  function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2400);}
  let projectPanel=null,storageOK=true;
  function stash(){
    try{
      const current=localStorage.getItem(storageKey),value=JSON.stringify({cell:doc,library});
      if(current&&current!==storageBase&&current!==value){
        const other=JSON.parse(current)?.cell;
        if(!other||!MaskTools.validate(other)||!ProjectLab.createCopy(other,"Recovered from another tab"))throw Error("Save conflict");
        toast("Saved the other tab’s layout in Checkpoints.");
      }
      localStorage.setItem(storageKey,value);storageBase=value;storageOK=true;
    }catch{storageOK=false;}
    $("saved").innerHTML='<span class="light"></span> '+(storageOK?"Saved locally":"Unsaved · export JSON");
    $("saved").classList.toggle("save-error",!storageOK);return storageOK;
  }
  function snapshot(){return JSON.stringify({cell:doc,library,scope});}
  function record(before){if(snapshot()===before)return;history.push(before);if(history.length>80)history.shift();future=[];if(!stash())toast("Browser storage unavailable. Use Save layout to keep a copy.");}
  function restore(stack,other){if(!stack.length)return;clearSetup();other.push(snapshot());const old=JSON.parse(stack.pop());doc=old.cell;scope=old.scope||[];activeCell();library=old.library;resetSelection();signals={};stash();refresh();renderView();fit();}
  function replaceCell(next,key){designSerial++;soloPrevious=null;clearSetup();tab="overview";const prev=snapshot();doc=cell=next;scope=[];library=key;resetSelection();signals={};hidden.clear();record(prev);refresh();fit();renderView();}
  function download(name,content,type){const a=document.createElement("a"),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function fileName(){return cell.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"layout";}
  function saveFile(){download((doc.name.replace(/[^a-z0-9_-]+/gi,"-")||"layout")+".json",JSON.stringify(doc,null,2),"application/json");toast("Layout exported.");}

  function drawLayers(){
    $("layerSolo").textContent=soloPrevious?"Restore":"Isolate";
    $("layerSolo").setAttribute("aria-pressed",String(!!soloPrevious));
    const counts=new Map();for(const s of flatCell().shapes)counts.set(s.layer,(counts.get(s.layer)||0)+1);$("layers").innerHTML=layers.map(l=>'<div class="layerrow '+(l.id===layer?"active ":"")+(hidden.has(l.id)?"off":"")+'"><button class="layerpick" data-layer="'+l.id+'" aria-pressed="'+(l.id===layer)+'"><span class="swatch" style="--layer:'+l.color+'"></span>'+l.name+'<span aria-hidden="true" class="layer-n">'+(counts.get(l.id)||0)+'</span></button><button class="eye" data-eye="'+l.id+'" aria-label="'+(hidden.has(l.id)?"Show ":"Hide ")+l.name+'">'+icon(hidden.has(l.id)?"off":"eye")+'</button></div>').join("");}
  function fit(){
    const ss=flatCell().shapes;
    const minX=ss.length?Math.min(...ss.map(s=>s.x)):0,minY=ss.length?Math.min(...ss.map(s=>s.y)):0;
    const maxX=ss.length?Math.max(...ss.map(s=>s.x+s.w)):70,maxY=ss.length?Math.max(...ss.map(s=>s.y+s.h)):70;
    view.cx=(minX+maxX)/2;view.cy=(minY+maxY)/2;view.s=Math.min((width-48)/Math.max(30,maxX-minX+12),(height-72)/Math.max(30,maxY-minY+8),17);
    view.s=Math.max(.02,view.s);view.base=view.s;paint();
  }
  const screen=(x,y)=>({x:(x-view.cx)*view.s+width/2,y:(y-view.cy)*view.s+height/2});
  const world=(x,y)=>({x:Math.round((x-width/2)/view.s+view.cx),y:Math.round((y-height/2)/view.s+view.cy)});
  const byLayer=()=>{const shapes=flatCell().shapes;return layers.flatMap(l=>hidden.has(l.id)?[]:shapes.filter(s=>s.layer===l.id));};
  function zoom(f,x=width/2,y=height/2){clearPoint();const old=view.s;view.s=Math.max(.02,Math.min(72,old*f));view.cx+=(x-width/2)*(1/old-1/view.s);view.cy+=(y-height/2)*(1/old-1/view.s);paint();}
  const patterns={};
  function hatch(layer){
    if(patterns[layer])return patterns[layer];const p=document.createElement("canvas");p.width=p.height=layer==="well"?10:8;const q=p.getContext("2d"),s=p.width;
    q.strokeStyle=layerMap[layer].color+"91";q.lineWidth=1;q.beginPath();
    if(layer==="well" || layer==="nactive"){q.fillStyle=layerMap[layer].color+"75";q.fillRect(1,1,1.4,1.4);}
    else if(layer==="poly"){q.moveTo(2,0);q.lineTo(2,s);}
    else{q.moveTo(-1,1);q.lineTo(1,-1);q.moveTo(0,s);q.lineTo(s,0);q.moveTo(s-1,s+1);q.lineTo(s+1,s-1);}
    q.stroke();patterns[layer]=ctx.createPattern(p,"repeat");return patterns[layer];
  }
  function box(s,draft=false){
    const a=screen(s.x,s.y),w=s.w*view.s,h=s.h*view.s,c=layerMap[s.layer].color;
    ctx.save();ctx.fillStyle=c+(s.layer==="well"?"23":s.layer==="contact"?"f5":s.layer.startsWith("via")?"ac":"64");ctx.fillRect(a.x,a.y,w,h);
    if(s.layer!=="contact"){ctx.fillStyle=hatch(s.layer);ctx.fillRect(a.x,a.y,w,h);}
    ctx.strokeStyle=c+(s.layer==="well"?"a0":"ed");ctx.lineWidth=1.15;
    if(draft||s.layer==="well")ctx.setLineDash([5,4]);ctx.strokeRect(a.x+.5,a.y+.5,w-1,h-1);
    if(s.layer==="contact"){ctx.strokeStyle="#3b4550";ctx.beginPath();ctx.moveTo(a.x+1,a.y+1);ctx.lineTo(a.x+w-1,a.y+h-1);ctx.moveTo(a.x+w-1,a.y+1);ctx.lineTo(a.x+1,a.y+h-1);ctx.stroke();}
    ctx.restore();
  }
  function tag(x,y,label,color){
    ctx.font="bold 11px Consolas,monospace";const w=ctx.measureText(label).width+12;
    ctx.fillStyle="#131b1bf5";ctx.fillRect(x-w/2,y-9,w,18);ctx.strokeStyle=color;ctx.strokeRect(x-w/2+.5,y-8.5,w-1,17);
    ctx.fillStyle="#f0f4ea";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(label,x,y);ctx.textAlign="left";
  }
  function paint(){
    const ratio=canvas.width/width||1;ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    const origin=screen(0,0);let step=view.s;while(step<9)step*=2;
    for(const major of [false,true]){
      const g=step*(major?5:1);ctx.beginPath();ctx.strokeStyle=major?"#232934":"#141922";ctx.lineWidth=.8;
      for(let x=origin.x%g;x<width;x+=g){ctx.moveTo(Math.round(x)+.5,0);ctx.lineTo(Math.round(x)+.5,height);}
      for(let y=origin.y%g;y<height;y+=g){ctx.moveTo(0,Math.round(y)+.5);ctx.lineTo(width,Math.round(y)+.5);}ctx.stroke();
    }
    const list=byLayer();list.forEach(s=>box(s));
    if(trackedNet){ctx.save();ctx.strokeStyle="#ffd27a";ctx.lineWidth=2;for(const s of list)if(result?.shapeNets[s.id]?.includes(trackedNet)){const a=screen(s.x,s.y);ctx.strokeRect(a.x,a.y,s.w*view.s,s.h*view.s);}ctx.restore();}
    if(view.s>2.4)for(const s of list.filter(s=>s.port)){const a=screen(s.x+s.w/2,s.y+s.h/2);tag(a.x,a.y,s.port,layerMap[s.layer].color);}
    paintChannels(list);
    const selectedItems=items().filter(s=>marked.has(s.id));
    const locate=probe?.net?list.filter(s=>result?.shapeNets?.[s.id]?.includes(probe.net)):probe?.device?list.filter(s=>{const d=result.devices.find(d=>d.id===probe.device);return d&&(d.gateIds.includes(s.id)||d.activeIds.includes(s.id));}):[];
    for(const shape of [...selectedItems,...locate]){
    if(shape){const a=screen(shape.x,shape.y),b=screen(shape.x+shape.w,shape.y+shape.h);ctx.strokeStyle="#f0ffdf";ctx.setLineDash([4,3]);ctx.strokeRect(a.x-2,a.y-2,b.x-a.x+4,b.y-a.y+4);ctx.setLineDash([]);ctx.fillStyle="#e7ffd5";for(const x of [a.x,b.x])for(const y of [a.y,b.y])ctx.fillRect(x-2,y-2,5,5);}
    }
    if(gesture?.draft)box(gesture.draft,true);
    if(gesture?.marquee){const r=gesture.marquee,a=screen(r.x,r.y);ctx.fillStyle="#c6f58e20";ctx.fillRect(a.x,a.y,r.w*view.s,r.h*view.s);ctx.strokeStyle="#c6f58e";ctx.strokeRect(a.x,a.y,r.w*view.s,r.h*view.s);}
    for(const g of guides){const p=screen(g.n,g.n);ctx.beginPath();ctx.strokeStyle="#ddf58f";if(g.axis==="x"){ctx.moveTo(p.x,0);ctx.lineTo(p.x,height);}else{ctx.moveTo(0,p.y);ctx.lineTo(width,p.y);}ctx.stroke();}
    paintLinks();
    paintTools();
    Workbench.rulers(ctx,origin,width,height,view.s);
    $("zoomText").textContent=Math.round(view.s/view.base*100)+"%";
    const scale=[1,2,5,10,20,50,100,200,500,1000,2000].find(v=>v*view.s>=34)||2000;$("scaleMark").style.width=scale*view.s+"px";$("scaleText").textContent=scale+" λ";
  }
  function logic(){
    const ports=[...new Set(flatCell().shapes.map(s=>(s.port||"").toUpperCase()).filter(n=>n&&!["VDD","GND"].includes(n)))];
    const gates=new Set(result.devices.map(d=>d.gate)),terminals=new Set(result.devices.flatMap(d=>[d.source,d.drain]));
    const pins=cell.schematicSource?.parts?.filter(p=>p.kind==="port")||[];
    const inputs=ports.filter(n=>{const declared=pins.find(p=>p.name.toUpperCase()===n)?.direction;if(declared==="input"||declared==="output")return declared==="input";return gates.has(n)&&!terminals.has(n);});
    const outputs=ports.filter(n=>!inputs.includes(n)),drives=new Map([["VDD",2],["GND",1],...inputs.map(n=>[n,signals[n]?2:1])]);
    let volts=drives,settled=false;
    for(let i=0;i<=result.nets.length;i++){
      const graph=new Map(),next=new Map(drives),queue=[...drives.keys()];
      function edge(a,b){if(!graph.has(a))graph.set(a,[]);graph.get(a).push(b);}
      for(const d of result.devices)if(volts.get(d.gate)===(d.type==="PMOS"?1:2)){edge(d.source,d.drain);edge(d.drain,d.source);}
      for(let j=0;j<queue.length;j++){const n=queue[j];for(const target of graph.get(n)||[]){const v=(next.get(target)||0)|next.get(n);if(v!==next.get(target)){next.set(target,v);queue.push(target);}}}
      if(next.size===volts.size&&[...next].every(([n,v])=>volts.get(n)===v)){settled=true;volts=next;break;}volts=next;
    }
    if(!settled)for(const n of outputs)volts.set(n,3);
    return {inputs,outputs,volts};
  }
  const section=(title,body,meta="")=>'<section class="panel-section"><div class="sectiontitle"><h3>'+title+'</h3><span class="smalltag">'+meta+'</span></div>'+body+'</section>';
  function checkStatus(){const n=result.issues.length;return '<div class="'+(n?"warnline":"checkok")+'"><i data-icon="'+(n?"warn":"check")+'">'+icon(n?"warn":"check")+'</i>'+(n?n+" issue"+(n===1?"":"s")+" found":flatCell().shapes.length?"All teaching checks pass":"No shapes to check")+'</div>';}
  function properties(shape){
    if(!shape)return "";
    const fields=[["x","X position"],["y","Y position"],["w","Width"],["h","Height"]];
    let body=fields.map(([k,label])=>'<label class="prop">'+label+' (λ)<input name="'+k+'" type="number" step="1" min="'+("wh".includes(k)?1:-10000)+'" max="10000" value="'+shape[k]+'"></label>').join("");
    if(shape.layer.startsWith("metal")||shape.layer==="poly")body+='<label class="prop">Port name<input name="port" maxlength="16" value="'+esc(shape.port||"")+'" placeholder="Optional"></label>';
    if(LinkedLayout.metal(shape.layer)||shape.layer==="poly")body+='<label class="prop">Routing net<input name="routeNet" maxlength="96" value="'+esc(shape.routeNet||"")+'" placeholder="e.g. OUT"></label>';
    body+='<div class="actions"><button type="submit">Apply</button><button type="button" id="deleteShape">Delete</button></div>';
    return section("Shape properties",'<form id="properties">'+body+'</form>',esc(layerMap[shape.layer].name));
  }
  function panel(){
    document.querySelectorAll("[data-tab]").forEach(b=>{b.classList.toggle("on",b.dataset.tab===tab);b.setAttribute("aria-selected",b.dataset.tab===tab);});
    if(tab==="scope"&&scopeResult===result&&scopeSimulation)return;
    if(scopeSimulation){scopeSimulation();scopeSimulation=null;scopeResult=null;}
    if(tab==="scope"){
      const host=$("panel");host.replaceChildren();scopeResult=result;
      const rc=FilterLab.read(result);if(rc){host.innerHTML=section("RC low-pass filter",'<p class="quiet">Cutoff frequency · '+Number((rc.fc/1e6).toPrecision(4))+' MHz</p><button class="primary" data-inspect="filter">Plot and tune response</button>');return;}
      scopeSimulation=AnalogLab.mount(host,{result,deck:currentDeck(),cell:flatCell()});return;
    }
    const shape=cell.shapes.find(s=>s.id===selected);
    if(tab==="checks"){
      $("panel").innerHTML=section("Design checks",checkStatus()+(result.issues.length?result.issues.map(i=>'<button class="issue" data-issue="'+esc(i.id)+'">'+esc(i.msg)+'</button>').join(""):'<p class="quiet">Checked against the educational CMOS rules.</p>'))+
        section("Minimum dimensions",layers.map(l=>'<div class="prop">'+l.name+'<code>'+currentDeck().rules[l.id].width+' λ</code></div>').join(""));return;
    }
    if(tab==="spice"){
      $("panel").innerHTML=section("Extracted netlist",'<p class="sub">Generated from the current layout geometry.</p><pre class="spice">'+esc(result.netlist)+'</pre><div class="actions"><button id="exportSpice">.spice</button><button id="exportCir">.cir</button></div>');return;
    }
    const devs=result.devices.map(d=>'<div class="device"><div><button data-device="'+esc(d.id)+'" title="Probe this device"><span class="deviceid">'+d.id+'</span><strong>'+d.type+'</strong></button></div><small>'+d.w+' / '+d.l+' λ</small></div>').join("");
    const sim=logic(),rows=sim.inputs.map(n=>'<div class="logicrow"><div><span class="pin">IN</span>'+esc(n)+'</div><button class="value" data-pin="'+esc(n)+'" aria-label="Toggle '+esc(n)+'">'+(signals[n]?1:0)+'</button></div>').join("")+sim.outputs.map(n=>'<div class="logicrow"><div><span class="pin">OUT</span>'+esc(n)+'</div><b>'+((result.issues.length?"X":({0:"Z",1:"0",2:"1",3:"X"}[sim.volts.get(n)||0])))+'</b></div>').join("");
    const ins=(cell.instances||[]).find(u=>u.id===selected);const picked=marked.size>1?section("Selection",marked.size+" items · Shift-click to adjust"):ins?section("Instance",esc(ins.ref)+' <button data-enter="'+esc(ins.ref)+'">Edit master</button>'):properties(shape);
    const selNets=result.shapeNets[selected]||[];const probeBody=(selected||probe)?section("Cross-probe",'<button data-schematic>Open schematic</button> '+selNets.map(n=>'<button data-net="'+esc(n)+'">'+esc(n)+'</button>').join("")):"";
    $("panel").innerHTML=picked+probeBody+section("Cell summary",'<div class="metrics"><div class="metric"><b>'+result.devices.length+'</b><span>Transistors</span></div><div class="metric"><b>'+result.nets.length+'</b><span>Nets</span></div></div>')+
      analogSummary()+section("Extracted devices",devs||'<p class="empty">A gate crossing diffusion forms a transistor.</p>',devs?"W / L":"")+
      section("Extracted geometry",result.devices.map(d=>'<div class="spec-detail"><b>'+d.id+'</b> · AD '+d.ad+' / AS '+d.as+' µm²<br>PD '+d.pd+' / PS '+d.ps+' µm</div>').join("")||'<p class="empty">No active channels.</p>')+section("Wiring capacitance",Object.entries(result.caps).map(([n,c])=>'<button class="netpick" data-net="'+esc(n)+'">'+esc(n)+' · '+c+' fF</button>').join(""))+(cell.designKind?"":section("Logic probe",rows||'<p class="empty">Label a metal or poly shape to probe a port.</p>',"Switch level"))+
      section("Design checks",checkStatus()+'<button class="statuslink" data-showchecks>View checks</button>');
  }
  function iconWrap(k){return '<i data-icon="'+k+'">'+icon(k)+'</i>';}
  function refresh(){
    extractNow();const deck=currentDeck(),bounds=MaskTools.bounds(flatCell().shapes);$("layoutTech").textContent=deck.name+" · "+deck.vdd+" V · "+Number((bounds.w*deck.lambda).toFixed(3))+" × "+Number((bounds.h*deck.lambda).toFixed(3))+" µm";$("deckSelect").innerHTML=LayoutModel.decks.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join("")+(doc.customDeck?'<option value="custom">Custom · '+esc(deck.name)+'</option>':"");$("deckSelect").value=doc.customDeck?"custom":deck.id;$("gridUnit").textContent=deck.lambda+" µm / λ";$("layerCount").textContent=layers.length;$("crumb").hidden=!scope.length;$("crumb").innerHTML='<button>Parent cell</button> '+scope.map(esc).join(" / ");$("cellTitle").textContent=cell.name;$("example").querySelector('option[value="custom"]').textContent=doc.name||"Custom layout";$("example").value=library;
    $("cellCode").textContent=({routing:"INV",mirror:"MIRROR",diffpair:"DIFF_PAIR",pcellmos:"MOS",inverter:"INV",nand:"NAND2",nmos:"NMOS",nor:"NOR2",tgate:"TGATE",pair:"PAIR",blank:"CELL"})[library]||"CELL";
    projectPanel?.paintCoach();
    const drc=$("drcStatus"),count=result.issues.length;
    drc.innerHTML=iconWrap(count?"warn":"check")+(count?"DRC · "+count+" issue"+(count===1?"":"s"):flatCell().shapes.length?"DRC clean":"No geometry");
    drc.classList.toggle("has-issues",!!count);
    const needs=links.open.length||count;
    $("pjFooter").textContent=links.open.length?links.open.length+" open · Review":"Review project";
    $("pjFooter").classList.toggle("needs-review",!!needs);
    $("counts").textContent=flatCell().shapes.length+" shapes  ·  "+result.nets.length+" nets";
    syncContext();$("undo").disabled=!history.length;$("redo").disabled=!future.length;drawLayers();setTool(tool);panel();paint();
  }
  function erase(){if(marked.size)runChange(removeSelected);}
  function selectedAt(p,cycle){const all=byLayer().reverse().filter(s=>p.x>=s.x && p.x<=s.x+s.w && p.y>=s.y && p.y<=s.y+s.h);const hits=[...new Set(all.map(s=>s.owner||s.id))];if(!hits.length)return null;const id=hits[cycle?(hits.indexOf(selected)+1)%hits.length:0];return items().find(s=>s.id===id);}
  function point(e){const b=canvas.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};}
  canvas.addEventListener("pointerdown",e=>{
    if(gesture || (e.button!==0 && e.button!==1))return;e.preventDefault();canvas.focus();const pt=point(e),p=world(pt.x,pt.y);canvas.setPointerCapture(e.pointerId);
    if(tool==="pan"||e.button===1){gesture={id:e.pointerId,kind:"pan",pt,cx:view.cx,cy:view.cy};canvas.style.cursor="grabbing";return;}
    if(tool==="place"){placeGenerated(p);return;}
    if(tool==="via"){commitShapes(LayoutTools.vias(p,viaLevel,viaCount,currentDeck()));return;}
    if(tool==="route"||tool==="ruler"){gesture={id:e.pointerId,kind:tool,...(tool==="route"?startRoute(e,p):{p,end:p})};paint();return;}
    if(tool==="draw"){if(flatCell().shapes.length>=2600){toast("This editor supports up to 2,600 expanded rectangles.");return;}gesture={id:e.pointerId,kind:"draw",p,before:snapshot()};return;}
    const s=selectedAt(p,e.altKey);tab="overview";
    if(s){if(e.shiftKey){if(marked.has(s.id))marked.delete(s.id);else marked.add(s.id);}else if(!marked.has(s.id))marked=new Set([s.id]);selected=marked.has(s.id)?s.id:[...marked].at(-1)||null;probe=null;
      if(!e.shiftKey){const hit=LinkedLayout.hit(links,p,hidden,layer),nets=result.shapeNets[s.id];if(hit?.net||nets?.length===1)followNet(hit?.net||nets[0]);}
      if(marked.size)gesture={id:e.pointerId,kind:"move",p,box:boundsOfSelection(),dx:0,dy:0,pair:!e.shiftKey&&marked.size===1?LayoutChanges.pairFor(cell,s.id):null,before:snapshot()};}
    else{if(!e.shiftKey)resetSelection();gesture={id:e.pointerId,kind:"selectbox",p,initial:[...marked]};}panel();paint();
  });
  canvas.addEventListener("pointermove",e=>{
    const pt=point(e),p=world(pt.x,pt.y);$("coords").textContent="X "+p.x+"λ   Y "+p.y+"λ";
    if(!gesture){updatePoint(e);return;}if(gesture.id!==e.pointerId)return;
    if(gesture.kind==="route"||gesture.kind==="ruler"){gesture.end=gesture.kind==="route"?routeEnd(gesture,p):p;paint();return;}
    if(gesture.kind==="pan"){view.cx=gesture.cx-(pt.x-gesture.pt.x)/view.s;view.cy=gesture.cy-(pt.y-gesture.pt.y)/view.s;}
    if(gesture.kind==="draw"){gesture.draft={layer,x:Math.min(p.x,gesture.p.x),y:Math.min(p.y,gesture.p.y),w:Math.abs(p.x-gesture.p.x),h:Math.abs(p.y-gesture.p.y)};}
    if(gesture.kind==="move"){const [dx,dy]=snap(gesture.box,p.x-gesture.p.x,p.y-gesture.p.y);if(gesture.pair)LayoutChanges.move(cell,gesture.pair,dx-gesture.dx,dy-gesture.dy);else transformSelection(MaskTools.shift(dx-gesture.dx,dy-gesture.dy));gesture.dx=dx;gesture.dy=dy;} if(gesture.kind==="move"||gesture.kind==="draw")liveCheck();
    if(gesture.kind==="selectbox")gesture.marquee={x:Math.min(p.x,gesture.p.x),y:Math.min(p.y,gesture.p.y),w:Math.abs(p.x-gesture.p.x),h:Math.abs(p.y-gesture.p.y)};paint();
  });
  function endGesture(e,cancel=false){
    if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;
    if(g.kind==="route"||g.kind==="ruler"){if(!cancel){const pt=point(e),end=world(pt.x,pt.y);if(g.kind==="route"){const pieces=LayoutTools.route(g.p,routeEnd(g,end),layer,wireWidth,bendOrder==="vh");const name=g.air?.name;if(LinkedLayout.validName(name))pieces.forEach(s=>s.routeNet=name);commitShapes(pieces);}else ruler={p:g.p,end};}paint();return;}
    guides=[];if(cancel && g.kind==="move"){if(g.pair){const old=JSON.parse(g.before);doc=old.cell;activeCell();}else transformSelection(MaskTools.shift(-g.dx,-g.dy));}
    if(!cancel&&g.marquee){const b=g.marquee;choose([...new Set([...g.initial,...items().filter(s=>s.x>=b.x&&s.y>=b.y&&s.x+s.w<=b.x+b.w&&s.y+s.h<=b.y+b.h).map(s=>s.id)])]);}
    if(!cancel && g.kind==="draw" && g.draft?.w && g.draft.h){
      const r={...g.draft,id:"r"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),port:""};
      if(validate({...cell,shapes:[...cell.shapes,r]})){cell.shapes.push(r);choose([r.id]);tab="overview";}
      else toast("Rectangle outside supported grid range.");
    }
    if(!cancel&&g.before){if(MaskTools.validate(doc))record(g.before);else{const old=JSON.parse(g.before);doc=old.cell;activeCell();resetSelection();toast("Edit exceeds layout limits.");}}refresh();
  }
  canvas.addEventListener("pointerup",e=>endGesture(e));canvas.addEventListener("pointercancel",e=>endGesture(e,true));
  canvas.addEventListener("wheel",e=>{e.preventDefault();const p=point(e);zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.003),p.x,p.y);},{passive:false});
  $("tools").onclick=e=>{const b=e.target.closest("[data-tool]");if(b)setTool(b.dataset.tool);};
  $("layerSolo").onclick=()=>{
    if(soloPrevious){hidden=soloPrevious;soloPrevious=null;}
    else{soloPrevious=new Set(hidden);hidden=new Set(layers.filter(l=>l.id!==layer).map(l=>l.id));}
    clearPoint();drawLayers();paint();
  };
  function focusView(focus){
    document.querySelector(".workspace").classList.toggle("focused",focus);
    $("focusView").setAttribute("aria-pressed",String(focus));
    $("focusView").title=focus?"Restore side panels":"Focus canvas";
  }
  $("splitView").onclick=()=>{
    const split=document.querySelector(".workspace").classList.toggle("phone-split");
    $("splitView").setAttribute("aria-pressed",String(split));
    $("splitView").textContent=split?"Stack":"Split";
    $("splitView").title=split?"Show schematic below layout":"Show schematic beside layout";
    $("splitView").setAttribute("aria-label",$("splitView").title);
  };
  $("focusView").onclick=()=>focusView($("focusView").getAttribute("aria-pressed")!=="true");
  $("drcStatus").onclick=()=>{focusView(false);openMode("layout");tab="checks";panel();};
  $("layers").onclick=e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.layer){layer=b.dataset.layer;if(soloPrevious)hidden=new Set(layers.map(l=>l.id));hidden.delete(layer);setTool("draw");}else{const l=b.dataset.eye;if(hidden.has(l))hidden.delete(l);else{hidden.add(l);if(cell.shapes.find(s=>s.id===selected)?.layer===l)resetSelection();}}clearPoint();revealWire=null;drawLayers();panel();paint();};
  document.querySelector(".tabs").onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;panel();}};
  $("panel").onclick=e=>{const b=e.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-branches")){choose(b.dataset.branches.split(" ").filter(Boolean));paint();return;}
    if(["matching","compare","filter"].includes(b.dataset.inspect)){benchMode=b.dataset.inspect;openMode("analog");return;}
    if(b.dataset.inspect){openMode(b.dataset.inspect);return;}
    if(b.dataset.issue){choose([stageShape(b.dataset.issue)].filter(Boolean));const s=flatCell().shapes.find(s=>s.id===b.dataset.issue);if(s){hidden.delete(s.layer);view.cx=s.x+s.w/2;view.cy=s.y+s.h/2;}tab="overview";refresh();}
    else if(b.hasAttribute("data-showchecks")){tab="checks";panel();}
    else if(b.dataset.pin){signals[b.dataset.pin]=!signals[b.dataset.pin];panel();}
    else if(b.id==="deleteShape")erase();
    else if(b.id==="exportSpice"||b.id==="exportCir")download(fileName()+(b.id==="exportCir"?".cir":".spice"),result.netlist,"text/plain");
    else if(b.dataset.enter){scope.push(b.dataset.enter);updateLocation();}
    else if(b.dataset.device){focus({device:b.dataset.device});mode="schematic";renderView();}
    else if(b.dataset.net){focus({net:b.dataset.net});}
    else if(b.hasAttribute("data-schematic")){probe=probe||((result.shapeNets[selected]||[]).length===1?{net:result.shapeNets[selected][0],shape:selected}:{shape:selected});mode="schematic";renderView();}
  };
  $("panel").onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),s=cell.shapes.find(s=>s.id===selected);if(!s)return;const edit={...s};for(const k of ["x","y","w","h"])edit[k]=Number(f.get(k));if(f.has("port"))edit.port=String(f.get("port")).trim().toUpperCase();if(f.has("routeNet"))edit.routeNet=String(f.get("routeNet")).trim().toUpperCase();if(!validate({...cell,shapes:[edit]})){toast("Use integer dimensions and a port starting with a letter.");return;}const before=snapshot();Object.assign(s,edit);record(before);refresh();};
  $("example").onchange=e=>{if(e.target.value!=="custom"){try{const key=e.target.value,c=loadLibrary(key);if(!projectPanel.backup("Before switching cells")){$("example").value=library;return;}if(doc.customDeck)c.customDeck=doc.customDeck;else if(doc.deckId)c.deckId=doc.deckId;replaceCell(c,key);if(key==="routing")locateOpen();}catch(err){$("example").value=library;toast(err.message);}}};
  $("save").onclick=saveFile;$("open").onclick=()=>$("file").click();
  $("file").onchange=async e=>{const files=[...e.target.files];if(!files.length)return;try{if(files.length>81||files.reduce((a,f)=>a+f.size,0)>3000000)throw Error("Choose a layout under 3 MB.");let data;
    if(files.every(f=>/\.mag$/i.test(f.name)))data=MaskTools.importMags(await Promise.all(files.map(async f=>({name:f.name,text:await f.text()}))));
    else if(files.length===1){data=JSON.parse(await files[0].text());if(!MaskTools.validate(data)||(data.customDeck&&!LayoutModel.validateDeck(data.customDeck)))throw Error("Unsupported layout or process deck.");}else throw Error("Select one JSON project or a family of .mag files.");
    if(projectPanel.backup("Before file import")){mode="layout";replaceCell(data,"custom");toast("Layout opened.");}}catch(err){toast(err.message);}e.target.value="";};
  $("help").onclick=()=>$("guide").showModal();$("closeHelp").onclick=()=>$("guide").close();
  $("fit").onclick=fit;$("plus").onclick=()=>zoom(1.25);$("minus").onclick=()=>zoom(.8);
  $("undo").onclick=()=>restore(history,future);$("redo").onclick=()=>restore(future,history);
  document.addEventListener("keydown",e=>{
    if(document.querySelector("dialog[open]")||mode!=="layout"||e.target.matches("input,select,textarea")||gesture)return;
    const k=e.key.toLowerCase();if(e.ctrlKey||e.metaKey){
      if(["c","v","a"].includes(k)){e.preventDefault();applyCommand(({c:"copy",v:"paste",a:"all"})[k]);return;}
      if(k==="z"||k==="y"){e.preventDefault();k==="y"||e.shiftKey?restore(future,history):restore(history,future);}
      if(k==="s"){e.preventDefault();saveFile();}return;
    }
    if(k==="delete"||k==="backspace"){if(selected)e.preventDefault();erase();}
    else if(k==="f")fit();else if(k==="escape"){resetSelection();setTool("select");panel();paint();}
    else if(["v","r","h","w","i","k"].includes(k))setTool(({v:"select",r:"draw",h:"pan",w:"route",i:"via",k:"ruler"})[k]);
  });
const act=$("actionsDialog"), actionBody=$("actionBody");
  const titles={build:"Layout builder",capture:"Schematic editor",layout:"Mask layout",mask:"Mask plates",verify:"Layout verification",schematic:"Extracted schematic",stack:"Silicon stack",analog:"Analog lab",analysis:"Professional analysis",package:"Full-chip package"};
  const masterNames={inverter:"INV",nand:"NAND2",nor:"NOR2",tgate:"TGATE"};
  const freshId=MaskTools.uid;
  function currentDeck(){return doc.customDeck || LayoutModel.getDeck(doc.deckId||"scmos");}
  function activeCell(){cell=scope.length?doc.masters[scope.at(-1)]:doc;}
  function flatCell(){return MaskTools.flat(doc,cell);}
  function instanceShapes(){
    const list=flatCell().shapes.filter(s=>s.owner),groups=new Map();
    for(const s of list){if(!groups.has(s.owner))groups.set(s.owner,[]);groups.get(s.owner).push(s);}
    return (cell.instances||[]).map(u=>({...MaskTools.bounds(groups.get(u.id)||[]),id:u.id,instance:u,layer:"instance"}));
  }
  function items(){return [...cell.shapes,...instanceShapes()];}
  function resetSelection(){marked.clear();selected=null;probe=null;guides=[];}
  function choose(ids){marked=new Set(ids);selected=ids.at(-1)||null;probe=null;}
  function stageShape(id){const s=flatCell().shapes.find(s=>s.id===id);return s?.owner||s?.id;}
  function boundsOfSelection(){return MaskTools.bounds(items().filter(s=>marked.has(s.id)));}
  function updateLocation(){clearSetup();activeCell();resetSelection();tab="overview";mode="layout";renderView();refresh();fit();}
  function focus(obj,jump=true){
    probe=obj;if(obj.net)followNet(obj.net);else if(obj.device)followNet("");let ids=[];
    if(obj.net)ids=Object.keys(result.shapeNets||{}).filter(k=>result.shapeNets[k].some(n=>(obj.nets||[obj.net]).includes(n)));
    if(obj.device){const d=result.devices.find(d=>d.id===obj.device);if(d)ids=[d.activeId,d.gateId];}
    marked=new Set(ids.map(stageShape).filter(Boolean));selected=[...marked][0]||null;
    if(jump){mode="layout";tab="overview";renderView();panel();paint();}
  }
  function runChange(change){
    const before=snapshot(),oldIds=[...marked];
    try{change();if(!MaskTools.validate(doc))throw Error("Edit exceeds grid limits or creates an invalid hierarchy.");record(before);refresh();if(mode!=="layout")renderView();return true;}
    catch(err){const old=JSON.parse(before);doc=old.cell;scope=old.scope||[];activeCell();choose(oldIds);refresh();showError(err.message);return false;}
  }
  function showError(text){const e=$("actionError");if(act.open&&e)e.textContent=text;else toast(text);}
  function remember(name,master){
    if(!MaskTools.safeKey(name))throw Error("Use a cell name starting with a letter (letters, numbers, dash and underscore).");
    doc.masters||={};if(Object.hasOwn(doc.masters,name))throw Error("A master with this name already exists.");
    doc.masters[name]=master;
  }
  function builtin(key){
    const ref=masterNames[key];doc.masters||={};if(!Object.hasOwn(doc.masters,ref))doc.masters[ref]=LayoutModel.example(key);return ref;
  }
  function pairExample(){
    const sample=LayoutModel.example("inverter"),shapes=[];
    function wire(x,y,w,h,port=""){shapes.push({id:freshId(),layer:"metal",x,y,w,h,port});}
    wire(62,7,29,5,"VDD");wire(62,73,29,5,"GND");wire(65,43,25,4);wire(3,42,8,6,"IN");wire(145,43,9,5,"OUT");
    return {version:1,name:"Inverter pair",shapes,masters:{INV:sample},instances:[{id:"U1",ref:"INV",t:[1,0,0,0,1,0]},{id:"U2",ref:"INV",t:[1,0,80,0,1,0]}]};
  }
  function block(title,inner){return '<section class="actionblock"><h3>'+title+'</h3>'+inner+'</section>';}
  function cmd(action,label){return '<button data-cmd="'+action+'">'+label+'</button>';}
  function field(id,label,value,type="number"){return '<label>'+label+'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'"></label>';}
  function buttons(pairs){return '<div class="actiongrid">'+pairs.map(p=>cmd(...p)).join("")+'</div>';}
  function showDialog(which){
    dialogType=which;$("actionTitle").textContent=({edit:"Edit tools",hierarchy:"Cell hierarchy",deck:"Process decks"})[which];
    const n=marked.size;
    if(which==="edit")actionBody.innerHTML=block("Selection · "+n+" item"+(n===1?"":"s"),buttons([["all","Select all"],["none","Clear"],["copy","Copy"],["paste","Paste"],["delete","Delete"],["merge","Merge same layer"]]))+
      block("Transform",buttons([["rotate","Rotate 90°"],["flipx","Flip horizontal"],["flipy","Flip vertical"]]))+
      block("Align selection",buttons([["left","Left"],["cx","Horizontal centers"],["right","Right"],["top","Top"],["cy","Vertical centers"],["bottom","Bottom"]]))+
      block("Duplicate array",'<div class="formrow">'+field("cols","Columns",2)+field("rows","Rows",1)+field("dx","X pitch (λ)",Math.max(8,boundsOfSelection().w+6))+field("dy","Y pitch (λ)",Math.max(8,boundsOfSelection().h+6))+cmd("array","Create array")+'</div>')+
      block("Canvas",'<label><input type="checkbox" id="smartGuides" '+(smart?"checked":"")+'> Snap to nearby edges and centers</label>')+
      block("Layout interchange",buttons([["gds","Export GDSII"],["mag","Export .mag"],["import","Import .mag files"]])+'<p>Hierarchical exports contain one .mag file per cell in a ZIP. Extract it and select the top cell and its masters together to reopen.</p>');
    if(which==="hierarchy"){
      const custom=Object.keys(doc.masters||{}).filter(k=>!Object.values(masterNames).includes(k));
      const options=presetOptions()+[...Object.entries(masterNames).map(([k,v])=>'<option value="builtin:'+k+'">'+v+'</option>'),...custom.map(k=>'<option value="ref:'+esc(k)+'">'+esc(k)+'</option>')].join("");
      const list=(cell.instances||[]).map(u=>'<div class="hrow"><span>'+esc(u.id)+' · '+esc(u.ref)+'</span><div><button data-instance="'+esc(u.id)+'">Select</button><button data-master="'+esc(u.ref)+'">Edit master</button></div></div>').join("");
      actionBody.innerHTML=block("Place a reusable cell",'<div class="formrow"><label>Standard cells and masters<select id="insertRef">'+options+'</select></label>'+cmd("place","Place instance")+'</div>')+
        block("Instances in "+esc(cell.name),list||'<p>This cell has no instances.</p>')+
        block("Create a master",'<p>Replace the selected shapes and instances with one linked instance. Editing its master updates every copy.</p><div class="formrow">'+field("newRef","Master name","CELL_"+(Object.keys(doc.masters||{}).length+1),"text")+cmd("group","Create from selection")+'</div>');
    }
    if(which==="deck"){
      const d=currentDeck();const source=LayoutModel.decks.find(p=>p.id===d.id)?.source;actionBody.innerHTML=block(esc(d.name),'<p>Independent classroom approximations. Rule distances use λ. Extracted electrical dimensions use µm, and capacitances use fF.</p><div class="proto">'+esc("λ = "+d.lambda+" µm    VDD = "+d.vdd+" V\nVtn = "+d.vtn+" V    |Vtp| = "+d.vtp+" V\nGate oxide = "+d.tox+" nm    Junction depth = "+d.xj+" nm")+'</div>')+
        block("Local deck files",buttons([["tech","Export .tech"],["prm","Export .prm"],["importdeck","Load .tech or .prm"]])+'<p>Export a template to see the supported rule or model syntax. Imports override the active educational deck and are saved with this layout.</p>')+
        (source?block("Process family",'<a class="decksource" href="'+esc(source)+'" target="_blank" rel="noopener noreferrer">'+esc(d.name)+' documentation</a>'):"")+block("Technology template",'<pre class="proto">'+esc(LayoutModel.exportDeck(d,"tech"))+'</pre>');
    }
    actionBody.insertAdjacentHTML("beforeend",'<div id="actionError" class="errorbox" role="status"></div>');if(!act.open)act.showModal();
  }
  function selectedObjects(){return {shapes:cell.shapes.filter(s=>marked.has(s.id)),inst:(cell.instances||[]).filter(u=>marked.has(u.id))};}
  function transformSelection(t,ids=marked){
    for(const s of cell.shapes)if(ids.has(s.id))Object.assign(s,MaskTools.rect(s,t));
    for(const u of cell.instances||[])if(ids.has(u.id))u.t=MaskTools.mul(t,u.t);
  }
  function copySel(){
    if(!marked.size)throw Error("Select at least one shape or instance.");
    const v=selectedObjects();clipboard=MaskTools.clone({...v,masters:doc.masters||{}});pasteCount=0;
  }
  function pasteItems(src,x,y){
    const ids=[];for(const s of src.shapes){const n={...s,id:freshId(),x:s.x+x,y:s.y+y};for(const field of ["genKey","component","trackDrop","trackVia","terminal","branchNet"])delete n[field];cell.shapes.push(n);ids.push(n.id);}
    for(const u of src.inst){const id=freshId();(cell.instances||=[]).push({...u,id,t:MaskTools.mul(MaskTools.shift(x,y),u.t)});ids.push(id);}return ids;
  }
  function removeSelected(){cell.shapes=cell.shapes.filter(s=>!marked.has(s.id));cell.instances=(cell.instances||[]).filter(s=>!marked.has(s.id));resetSelection();}
  function applyCommand(key){
    try{
      if(key==="import"){act.close();$("file").click();return;}
      if(key==="importdeck"){$("deckFile").click();return;}
      if(key==="prm"||key==="tech"){download(fileName()+"."+key,LayoutModel.exportDeck(currentDeck(),key),"text/plain");return;}
      if(key==="gds"){download(fileName()+".gds",FabGDS.write(doc,currentDeck(),cell),"application/octet-stream");return;}
      if(key==="mag"){
        let top=fileName().replace(/[^a-z0-9_-]/gi,"_").slice(0,40)||"Top";if(!/^[a-z]/i.test(top))top="Top_"+top;while(Object.hasOwn(doc.masters||{},top))top="T_"+top;
        const files=[{name:top+".mag",text:MaskTools.magFile(doc,cell)}],seen=new Set();
        function addRefs(c){for(const u of c.instances||[]){if(seen.has(u.ref))continue;seen.add(u.ref);const child=doc.masters[u.ref];files.push({name:u.ref+".mag",text:MaskTools.magFile(doc,child)});addRefs(child);}}addRefs(cell);
        if(files.length===1)download(files[0].name,files[0].text,"text/plain");else download(top+"-mag.zip",MaskTools.zip(files),"application/zip");return;
      }
      if(key==="all"||key==="none"){choose(key==="all"?items().map(s=>s.id):[]);panel();paint();if(act.open)showDialog(dialogType);return;}
      if(key==="copy"){copySel();if(act.open)act.close();toast("Selection copied.");return;}
      if(key==="place"){
        const [kind,arg]=$("insertRef").value.split(":");
        if(runChange(()=>{const ref=kind==="builtin"?builtin(arg):kind==="ref"?arg:presetRef(kind+":"+arg);if(scope.includes(ref))throw Error("A master cannot contain itself or an ancestor.");
          const b=MaskTools.bounds(flatCell().shapes),cb=MaskTools.bounds(MaskTools.flat(doc,doc.masters[ref]).shapes),id=freshId();
          (cell.instances||=[]).push({id,ref,t:MaskTools.shift((b.w?b.x+b.w+12:0)-cb.x,b.y-cb.y)});choose([id]);})){act.close();fit();}return;
      }
      if(key==="paste"){if(!clipboard)throw Error("Copy a selection first.");
        if(runChange(()=>{doc.masters||={};for(const [k,m] of Object.entries(clipboard.masters)){if(!Object.hasOwn(doc.masters,k))doc.masters[k]=MaskTools.clone(m);else if(JSON.stringify(doc.masters[k])!==JSON.stringify(m)&&clipboard.inst.length)throw Error("Master "+k+" differs from the copied version.");}
          const off=5*(++pasteCount);choose(pasteItems(clipboard,off,off));})){if(act.open)act.close();}return;}
      if(!marked.size)throw Error("Select shapes with Shift-click or drag a selection box first.");
      const ok=runChange(()=>{
        const src=selectedObjects(),box=boundsOfSelection();
        if(key==="delete"){removeSelected();return;}
        if(key==="group"){const name=$("newRef").value.trim();remember(name,{version:1,name,shapes:MaskTools.clone(src.shapes),instances:MaskTools.clone(src.inst)});removeSelected();const id=freshId();(cell.instances||=[]).push({id,ref:name,t:[...MaskTools.I],exportPorts:true});choose([id]);return;}
        if(key==="array"){const [cols,rows,dx,dy]=["cols","rows","dx","dy"].map(id=>Number($(id).value));if(![cols,rows,dx,dy].every(Number.isInteger)||cols<1||rows<1||cols*rows<2||cols*rows>300)throw Error("Use 2 to 300 placements and integer pitches.");if(cols>1&&!dx||rows>1&&!dy)throw Error("Repeated rows and columns need a nonzero pitch.");let ids=[...marked];for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(x||y)ids.push(...pasteItems(src,x*dx,y*dy));choose(ids);return;}
        if(key==="merge"){if(src.inst.length||src.shapes.length<2||new Set(src.shapes.map(s=>s.layer)).size!==1)throw Error("Select two or more rectangles on the same layer.");const merged=MaskTools.union(src.shapes);removeSelected();cell.shapes.push(...merged);choose(merged.map(s=>s.id));return;}
        if(["rotate","flipx","flipy"].includes(key)){const mx=box.x+box.w/2,my=box.y+box.h/2;const t=key==="rotate"?[0,-1,Math.round(mx+my),1,0,Math.round(my-mx)]:key==="flipx"?[-1,0,2*mx,0,1,0]:[1,0,0,0,-1,2*my];transformSelection(t);return;}
        if(marked.size<2)throw Error("Select at least two items to align.");for(const s of items().filter(s=>marked.has(s.id))){
          const dx=key==="left"?box.x-s.x:key==="right"?box.x+box.w-s.x-s.w:key==="cx"?Math.round(box.x+box.w/2-s.x-s.w/2):0;
          const dy=key==="top"?box.y-s.y:key==="bottom"?box.y+box.h-s.y-s.h:key==="cy"?Math.round(box.y+box.h/2-s.y-s.h/2):0;transformSelection(MaskTools.shift(dx,dy),new Set([s.id]));}
      });if(ok&&act.open)act.close();
    }catch(err){showError(err.message);}
  }
  let analysisFrame=0;
  function liveCheck(){if(analysisFrame)return;analysisFrame=requestAnimationFrame(()=>{analysisFrame=0;if(!gesture||!["draw","move"].includes(gesture.kind))return;const mask=flatCell();if(gesture.draft?.w&&gesture.draft.h)mask.shapes.push({...gesture.draft,id:"preview",port:""});extractLinked(mask);panel();});}
  function extractNow(){
    prepareIntent(doc,library);for(const [name,master] of Object.entries(doc.masters||{})){
      const key=Object.keys(masterNames).find(k=>masterNames[k]===name&&master.name===example(k).name);prepareIntent(master,key);
    }
    hoverKey=null;extractLinked(flatCell());
  }
  function renderView(){
    cleanup?.();cleanup=null;if(mode!=="build")previewBuild=null;syncContext();const lab=mode!=="layout";$("lab").hidden=!lab;document.querySelector(".workspace").hidden=lab;
    const page=mode==="analog"&&["filter","compare","matching"].includes(benchMode)?benchMode:mode;
    if(location.hash!=="#"+page){try{window.history.replaceState(null,"","#"+page);}catch{}}
    document.querySelectorAll(".modes button").forEach(b=>{b.classList.toggle("active",b.dataset.mode===mode);b.setAttribute("aria-current",b.dataset.mode===mode?"page":"false");});
    const activeNav=document.querySelector(".modes button.active");
    if(activeNav){const bar=activeNav.parentElement,box=activeNav.getBoundingClientRect();if(box.right>bar.clientWidth||box.left<0)bar.scrollLeft+=box.left-(bar.clientWidth-box.width)/2;}
    if(!lab){requestAnimationFrame(paint);return;}
    $("labTitle").textContent=titles[mode];$("labEyebrow").textContent=cell.name.toUpperCase()+"  /  "+currentDeck().name;
    const host=$("labBody");host.replaceChildren();const opts=currentContext();
    if(mode==="capture"){
      $("labEyebrow").textContent=currentDeck().name+" · "+currentDeck().lambda+" µm / λ";
      cleanup=SchematicCapture.mount(host,{...opts,draft:cell.schematicDraft||cell.schematicSource,onSave:d=>{cell.schematicDraft=d;if(!stash())toast("Browser storage is full. Save the layout to keep the schematic.");},
        onGenerate:next=>{
          if(scope.length){
            const before=snapshot();doc.masters[scope.at(-1)]=next;
            if(!MaskTools.validate(doc)){doc.masters[scope.at(-1)]=cell;throw Error("Generated masks exceed the parent hierarchy limits.");}
            activeCell();record(before);updateLocation();
          }else{
            if(doc.customDeck)next.customDeck=doc.customDeck;else if(doc.deckId)next.deckId=doc.deckId;
            if(doc.projectPlan)next.projectPlan=MaskTools.clone(doc.projectPlan);
            mode="layout";replaceCell(next,"custom");
          }
          setTool("select");requestAnimationFrame(fit);toast("Layout generated from "+next.name+".");
        }});
    }
    if(mode==="build")cleanup=FabBuilder.mount(host,{deck:currentDeck(),open:adopt,onPreview:v=>{previewBuild=v;updatePreview();},show3D:()=>showPreview(true),draft:d=>{const before=snapshot();cell.schematicDraft=MaskTools.clone(d);record(before);openMode("capture");},save:download});
    if(mode==="schematic"){const highlight=SchematicLab.mount(host,opts);cleanup=watchTrace(net=>highlight(net?{net}:null,true));}
    if(mode==="stack")cleanup=PhysicalLab.mount(host,mode,opts);
    if(mode==="package")cleanup=AssemblyLab.mount(host,opts);
    if(mode==="analog"){cleanup=mountAnalog(host,opts);}
    if(mode==="analysis"){cleanup=ProfessionalLab.mount(host,{...opts,projectDoc:doc,onLocate:opts.onLocate,onTrace:followNet,onPlan:opts.onPlan,onReview:()=>projectPanel?.open("review"),onRefresh:()=>{extractNow();renderView();},toast});}
    if(mode==="mask")cleanup=ProMask.mount(host,{...opts,initialLayer:layer,onEdit:goLayer});
    if(mode==="verify")cleanup=mountVerification(host,opts);
  }
  document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>openMode(b.dataset.mode));
  $("trackingNet").onchange=e=>{probe=null;followNet(e.target.value);};
  $("preview3D").onclick=()=>showPreview($("previewDock").hidden);
  $("previewClose").onclick=()=>{showPreview(false);$("preview3D").focus();};
  $("previewKind").onchange=updatePreview;
  $("previewDock").addEventListener("keydown",e=>{if(e.key==="Escape"){$("previewClose").click();e.stopPropagation();}});
  $("editMenu").onclick=()=>showDialog("edit");$("hierarchy").onclick=()=>showDialog("hierarchy");$("deckEdit").onclick=()=>showDialog("deck");$("closeActions").onclick=()=>act.close();
  actionBody.onclick=e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.cmd)applyCommand(b.dataset.cmd);
    if(b.dataset.instance){choose([b.dataset.instance]);act.close();panel();paint();}
    if(b.dataset.master){scope.push(b.dataset.master);act.close();updateLocation();}
  };
  actionBody.onchange=e=>{if(e.target.id==="smartGuides")smart=e.target.checked;};
  $("crumb").onclick=()=>{scope.pop();updateLocation();};
  $("deckSelect").onchange=e=>{const k=e.target.value;if(k==="custom")return;runChange(()=>{delete doc.customDeck;doc.deckId=k;});};
  $("deckFile").onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>500000)throw Error("Deck exceeds 500 KB.");const d=LayoutModel.importDeck(await f.text(),f.name,currentDeck());if(runChange(()=>{doc.customDeck=d;}))showDialog("deck");}catch(err){showError(err.message);}finally{e.target.value="";}};
  function snap(box,dx,dy){
    guides=[];if(!smart)return [dx,dy];const others=items().filter(s=>!marked.has(s.id));const delta=[dx,dy];
    for(const [i,axis,dim] of [[0,"x","w"],[1,"y","h"]]){let dist=Math.min(3,5/view.s),best=null;
      for(const s of others)for(const n of [s[axis],s[axis]+s[dim]/2,s[axis]+s[dim]])for(const a of [box[axis],box[axis]+box[dim]/2,box[axis]+box[dim]]){const correction=n-(a+delta[i]);if(Number.isInteger(correction)&&Math.abs(correction)<dist){dist=Math.abs(correction);best={axis,n,correction};}}
      if(best){delta[i]+=best.correction;guides.push(best);}
    }return delta;
  }


const pcellKeys={mirror:"mirror",diffpair:"pair",pcellmos:"mos"};
  function presetOptions(){
    const groups=new Map();
    function add(group,k,title){if(!groups.has(group))groups.set(group,[]);groups.get(group).push('<option value="'+esc(k)+'">'+esc(title)+'</option>');}
    for(const p of FabRTL.presets)add(p.category,"std:"+p.id,p.name);
    for(const [k,label] of [["mos","Multi-finger MOS"],["pair","Common-centroid differential pair"],["mirror","Matched current mirror"]])add("Matched analog","pro:"+k,label);
    for(const p of FabCells.catalog)add(p.group,"fab:"+p.id,p.name);
    return [...groups].map(([label,items])=>'<optgroup label="'+esc(label)+'">'+items.join("")+'</optgroup>').join("");
  }
  function presetRef(key){
    const deck=currentDeck(),signature=key+"|"+JSON.stringify(deck),found=Object.entries(doc.masters||{}).find(([,c])=>c.presetOrigin===signature);
    if(found)return found[0];
    const c=loadLibrary(key),base=key.replace(":","_").toUpperCase();let ref=base,n=1;
    while(Object.hasOwn(doc.masters||{},ref))ref=base+"_"+(++n);
    c.presetOrigin=signature;remember(ref,c);return ref;
  }
  function loadLibrary(key){
    if(key.includes(":")){const [group,id]=key.split(":");
      if(group==="std"){const p=FabRTL.presets.find(p=>p.id===id),d=SchematicDesign.layout(FabRTL.compile(p.source,{name:p.name}).draft,currentDeck(),true);d.projectPlan={test:p.source};return d;}
      if(group==="fab")return FabCells.make(id,{},currentDeck());
      if(group==="pro")return ProCells.make(id);
    }
    if(key==="rcfilter")return SchematicDesign.layout(SchematicDesign.rcFilter(),currentDeck());
    if(key==="routing")return LinkedLayout.practice();
    if(pcellKeys[key])return ProCells.make(pcellKeys[key]);
    const c=key==="pair"?pairExample():example(key),ref=ProCells.reference(key);
    if(ref)c.designIntent=ref;
    const equations={inverter:"OUT = ~IN;",nand:"OUT = ~(A & B);",nor:"OUT = ~(A | B);"};
    if(equations[key])c.projectPlan={test:equations[key]};return c;
  }
  function mountVerification(host,opts){
    const intent=cell.designIntent||(!scope.length?ProCells.reference(library):null);
    const rail=cell.designKind==="mirror"?"IOUT":cell.designKind==="pair"?"OUTP":"";
    const cut=rail&&opts.cell.shapes.find(s=>s.layer==="via2"&&result.shapeNets[s.id]?.includes(rail));
    const body=document.createElement("div");let dispose;
    function mount(ctx,preview){
      dispose?.();const callbacks=preview?{readOnly:true}:{onLocate:p=>focus(p),onReference:r=>{const prev=snapshot();cell.designIntent=r;record(prev);}};
      dispose=ProVerify.mount(body,{...ctx,intent:cell.designIntent||intent,...callbacks});
    }
    if(cut){
      const controls=document.createElement("div"),toggle=document.createElement("button"),note=document.createElement("span");
      controls.className="faultfixture";controls.append(toggle,note);host.append(controls);
      let preview=false;
      const label=()=>{toggle.textContent=preview?"Restore complete circuit":"Preview an open via";toggle.setAttribute("aria-pressed",String(preview));note.textContent=preview?"Test copy · Via 2 at ("+cut.x+", "+cut.y+") λ removed from "+rail:"Test one missing M2–M3 via on "+rail+" in a temporary copy.";};
      toggle.onclick=()=>{preview=!preview;label();if(preview){const copy={...opts.cell,shapes:opts.cell.shapes.filter(s=>s.id!==cut.id)};mount({...opts,cell:copy,result:analyze(copy,opts.deck)},true);}else mount(opts,false);};
      label();
    }
    host.append(body);mount(opts,false);return ()=>dispose?.();
  }
  function clearSetup(){openCursor=0;ruler=null;pendingMaster=null;benchMode="bias";if(tool==="place")tool="select";}
  function openMode(which){if(which==="analog"&&trackedNet&&benchMode==="bias")benchMode="spice";if(gesture)endGesture({pointerId:gesture.id},true);pendingMaster=null;if(tool==="place")setTool("select");clearPoint();revealWire=null;mode=which;renderView();if(mode==="layout"){showLink();paint();}}
  function goLayer(which){layer=which;hidden.delete(which);openMode("layout");setTool("draw");drawLayers();paint();}
  function commitShapes(shapes){
    if(!shapes.length)return;
    runChange(()=>{const add=shapes.map(s=>({...s,id:freshId()}));for(const s of add)hidden.delete(s.layer);cell.shapes.push(...add);choose(add.map(s=>s.id));tab="overview";});
  }
  const toolLabels={select:["Select","Select (V)"],draw:["Rect","Draw rectangle (R)"],route:["Route","Manhattan route (W)"],via:["Via","Place via array (I)"],ruler:["Ruler","Measure (K)"],pan:["Pan","Pan (H)"]};
  function setTool(t){
    if(tool!==t){if(t!=="place")pendingMaster=null;revealWire=null;clearPoint();}
    tool=t;
    if(t==="route"&&!/^metal([2-6])?$/.test(layer)){layer="metal";hidden.delete(layer);drawLayers();}
    $("tools").innerHTML=Object.entries(toolLabels).map(([k,[name,title]])=>'<button type="button" class="'+(k===t?"active":"")+'" data-tool="'+k+'" aria-pressed="'+(k===t)+'" title="'+title+'" aria-label="'+title+'">'+iconWrap(k)+'<span>'+name+'</span></button>').join("");
    canvas.style.cursor=t==="pan"?"grab":t==="select"?"default":"crosshair";
    const hint={select:window.matchMedia("(max-width:610px)").matches?"Tap a shape to inspect it. Drag to move it.":"Click to inspect · Shift-click to add · Alt-click to cycle",draw:"Drag a rectangle on "+layerMap[layer].name+" · Grid 1λ",pan:"Drag to pan · Scroll to zoom · F to fit",route:"Drag from start to end to route on "+layerMap[layer].name,via:"Click the grid to place the cut array and both metal landings",ruler:"Drag between two points to measure distance",place:"Click the grid to place the generated master · Esc to cancel"};
    $("hint").textContent=hint[t];const options=$("toolOptions");options.hidden=!["route","via","ruler","place"].includes(t);
    const input=(id,label,choices,value)=>'<label>'+label+' <select id="'+id+'">'+choices.map(([v,n])=>'<option value="'+v+'" '+(String(v)===String(value)?"selected":"")+'>'+n+'</option>').join("")+'</select></label>';
    if(t==="route"){
      options.innerHTML=input("routeLayer","Layer",Array.from({length:6},(_,i)=>[LayoutTools.metal(i+1),"M"+(i+1)]),layer)+'<label>Width <input id="wireWidth" type="number" min="1" max="64" value="'+wireWidth+'"> λ</label>'+input("bendOrder","Bend",[["hv","H → V"],["vh","V → H"]],bendOrder);
    }else if(t==="via"){
      options.innerHTML=input("viaLevel","Connect",Array.from({length:5},(_,i)=>[i+1,"M"+(i+1)+" ↔ M"+(i+2)]),viaLevel)+input("viaCount","Array",[1,2,3].map(n=>[n,n+" × "+n]),viaCount);
    }else if(t==="ruler")options.innerHTML='<span>Distance in λ and µm</span><button type="button" id="clearMeasure">Clear ruler</button>';
    else if(t==="place")options.textContent=pendingMaster?.name||"";
    else options.replaceChildren();
  }
  $("toolOptions").onchange=e=>{
    const id=e.target.id,v=e.target.value;
    if(id==="routeLayer"){layer=v;hidden.delete(v);drawLayers();}
    if(id==="wireWidth")wireWidth=Math.min(64,Math.max(1,Math.round(Number(v)||1)));
    if(id==="bendOrder")bendOrder=v;
    if(id==="viaLevel")viaLevel=Number(v);
    if(id==="viaCount")viaCount=Number(v);
    setTool(tool);paint();
  };
  $("toolOptions").onclick=e=>{if(e.target.id==="clearMeasure"){ruler=null;paint();}};
  function paintTools(){
    if(gesture?.kind==="route")LayoutTools.route(gesture.p,gesture.end,layer,wireWidth,bendOrder==="vh").forEach(s=>box(s,true));
    const r=gesture?.kind==="ruler"?gesture:ruler;
    if(r){
      const a=screen(r.p.x,r.p.y),b=screen(r.end.x,r.end.y),dx=r.end.x-r.p.x,dy=r.end.y-r.p.y,d=Math.hypot(dx,dy);
      ctx.save();ctx.strokeStyle="#ffd77d";ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();for(const p of [a,b]){ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.stroke();}
      tag(Math.max(85,Math.min(width-85,(a.x+b.x)/2)),Math.max(16,(a.y+b.y)/2-15),Number(d.toFixed(2))+"λ · "+Number((d*currentDeck().lambda).toFixed(3))+" µm","#dbaa57");ctx.restore();
    }
  }
  function paintChannels(list){
    if(view.s<1.4||!cell.matchGroups||hidden.has("poly"))return;
    const members=new Map();for(const g of ["A","B"])(Array.isArray(cell.matchGroups[g])?cell.matchGroups[g]:[]).forEach((id,i)=>members.set(id,g+(i+1)));
    for(const s of list){const label=members.get(s.id);if(!label)continue;const p=screen(s.x+s.w/2,s.y+s.h/2);tag(p.x,p.y,label,label[0]==="A"?"#85c9ff":"#ddafff");}
  }
  function analogSummary(){
    const rows=LayoutChanges.branchDifferences(cell,result);
    const branchText=v=>v.present?v.length+"λ · "+v.vias+" via"+(v.vias===1?"":"s"):"unrouted";
    const matched=rows.length?section("Matched terminal routes",'<div class="constraint-list">'+rows.map(row=>{
      const {left:l,right:r}=row,ids=[...l.ids,...r.ids];return '<button class="'+(l.length!==r.length||l.vias!==r.vias||!l.present||!r.present?"unequal":"")+'" data-branches="'+esc(ids.join(" "))+'">'+esc(row.a+"."+row.term+" / "+row.b+"."+row.term)+'<br>'+branchText(l)+' / '+branchText(r)+'</button>';}).join("")+'</div>'):"";
    if(matched)return matched;
    if(result.passives?.length)return section("Extracted passives",result.passives.map(d=>'<div class="spec-detail"><b>'+esc(d.id)+'</b> · '+esc(d.p)+' / '+esc(d.n)+' · '+Number(d.value.toPrecision(4))+' '+esc(d.unit)+'</div>').join(""));
    if(!["mirror","pair","mos"].includes(cell.designKind))return "";
    const m=ProVerify.matching(cell,result,currentDeck());
    const info=m.available?'<div class="centroid-info"><b>'+Number(m.offsetUm.toFixed(4))+' µm</b><span>Centroid separation</span></div>':'';
    return section("Analog inspection",info+'<div class="quickviews"><button data-inspect="matching">Matching experiment</button><button data-inspect="mask">Inspect masks</button><button data-inspect="verify">Compare layout</button></div>');
  }
  function mountAnalog(host,opts){
    const available=["mirror","pair"].includes(cell.designKind),filter=FilterLab.read(opts.result);
    const nav=document.createElement("div"),body=document.createElement("div");nav.className="fixturetabs";host.append(nav,body);
    const choices=[...(available?[["bias","DC bias fixture"]]:[]),["spice","SPICE analyses"],["compare","Before and after layout"],["matching","Matching experiment"],["filter","RC filter response"]];
    if(!choices.some(([k])=>k===benchMode))benchMode=filter?"filter":"spice";
    for(const [key,title] of choices){
      const b=document.createElement("button");b.textContent=title;b.dataset.lab=key;b.setAttribute("aria-pressed",benchMode===key);b.onclick=()=>{benchMode=key;renderView();};nav.append(b);
    }
    if(benchMode==="compare")return RouteCompare.mount(body,opts);
    if(benchMode==="matching")return MatchingLab.mount(body,opts);
    if(benchMode==="filter")return FilterLab.mount(body,{...opts,openFilter:()=>{const before=snapshot();cell.schematicDraft=SchematicDesign.rcFilter();record(before);openMode("capture");},applyFilter:next=>{runChange(()=>{if(scope.length)doc.masters[scope.at(-1)]=next;else doc=next;activeCell();});}});
    return benchMode==="bias"?BiasBench.mount(body,opts):AnalogLab.mount(body,opts);
  }
  const generator=$("generator"), genForm=$("genForm");
  function genOptions(){return {type:$("genType").value,w:Number($("genW").value),l:Number($("genL").value),fingers:Number($("genF").value),pattern:$("genPattern").value};}
  function fabSpec(){return FabCells.catalog.find(p=>p.id===$("genKind").value);}
  function configureParams(params={}){
    const spec=fabSpec(),host=$("fabParams");host.replaceChildren();$("baseParams").hidden=!!spec;
    for(const old of $("baseParams").querySelectorAll("input,select"))old.disabled=!!spec;
    if(!spec)return;
    for(const f of spec.fields){
      const label=document.createElement("label");label.textContent=f.label;
      const input=document.createElement(f.options?"select":"input");input.name=f.key;
      if(f.options)for(const o of f.options)input.add(new Option(o.label,o.value));
      else{input.type="number";input.min=f.min;input.max=f.max;input.step=f.step;input.required=true;}
      input.value=params[f.key]??f.default;label.append(input);host.append(label);
    }
  }
  function parseGenerator(){
    const spec=fabSpec();if(spec){const vals={};for(const field of $("fabParams").querySelectorAll("[name]"))vals[field.name]=field.value;return FabCells.make(spec.id,vals,currentDeck());}
    const kind=$("genKind").value,p=genOptions();if(kind==="centroid"){p.pattern="centroid";return ProCells.make("pair",p);}return ProCells.make(kind,p);
  }
  function drawGenerator(){
    const single=$("genKind").value==="mos";$("fingerLabel").hidden=!single;$("patternLabel").hidden=single||$("genKind").value==="centroid";
    try{
      const c=parseGenerator(),b=MaskTools.bounds(c.shapes),pad=6;
      const svg='<svg role="img" aria-label="Generated mask geometry" viewBox="'+[b.x-pad,b.y-pad,b.w+2*pad,b.h+2*pad].join(" ")+'">'+layers.map(l=>c.shapes.filter(s=>s.layer===l.id).map(s=>'<rect x="'+s.x+'" y="'+s.y+'" width="'+s.w+'" height="'+s.h+'" fill="'+l.color+'" fill-opacity=".34" stroke="'+l.color+'" stroke-width=".5"/>').join("")).join("")+'</svg>';
      $("genPreview").innerHTML=svg;$("genMsg").textContent=(c.pcell?c.pcell.metrics.map(m=>m.label+" "+m.value).join(" · ")+"  ·  ":c.designIntent.devices.length+" fingers  ·  ")+b.w+" × "+b.h+" λ  ·  "+c.shapes.length+" rectangles";
      return c;
    }catch(err){$("genMsg").textContent=err.message;$("genPreview").replaceChildren();return null;}
  }
  function openGenerator(){
    const p=cell.pcell?.params||cell.designParams||{};$("genKind").value=cell.pcell?.kind||(["mirror","pair","mos"].includes(cell.designKind)?cell.designKind:"mos");configureParams(p);$("genOpen").textContent=scope.length?"Update master":"Open generated cell";$("genW").value=p.w||16;$("genL").value=p.l||4;$("genF").value=p.fingers||4;$("genType").value=p.type==="PMOS"?"PMOS":"NMOS";$("genPattern").value=p.pattern==="grouped"?"grouped":"centroid";drawGenerator();generator.showModal();
  }
  function placeGenerated(p){
    const master=pendingMaster;if(!master)return;const b=MaskTools.bounds(master.shapes);
    const ok=runChange(()=>{const stem=(master.pcell?.kind||master.designKind)+(master.designParams?.type?"_"+master.designParams.type:"");let key=stem,n=1;while(Object.hasOwn(doc.masters||{},key))key=stem+"_"+(++n);remember(key,master);const id=freshId();(cell.instances||=[]).push({id,ref:key,t:MaskTools.shift(p.x-b.x,p.y-b.y)});choose([id]);});
    if(ok){setTool("select");paint();toast("Instance placed. Double-click to edit its master.");}
  }
  function adopt(next){
    if(scope.length){const key=scope.at(-1);if(!runChange(()=>{doc.masters[key]=next;activeCell();resetSelection();}))return;updateLocation();}
    else{if(doc.customDeck)next.customDeck=doc.customDeck;else if(doc.deckId)next.deckId=doc.deckId;if(doc.projectPlan){if(!projectPanel.backup("Before opening a generated cell"))return;next.projectPlan={...doc.projectPlan,lesson:"",active:false};}mode="layout";replaceCell(next,"custom");}
    setTool("select");requestAnimationFrame(fit);
  }
  $("genKind").add(new Option("Common-centroid pair · AB / BA","centroid"));
  for(const p of FabCells.catalog)$("genKind").add(new Option(p.name,p.id));
  $("example").insertAdjacentHTML("beforeend",presetOptions());
  genForm.oninput=e=>{if(e.target.id==="genKind")configureParams();drawGenerator();};
  genForm.onsubmit=e=>{e.preventDefault();const c=drawGenerator();if(!c)return;generator.close();openMode("layout");
    if(e.submitter?.value==="instance"){pendingMaster=c;setTool("place");canvas.focus();}
    else adopt(c);
  };
  $("closeGenerator").onclick=()=>generator.close();$("generate").onclick=openGenerator;
  $("walk").onclick=()=>$("walkthrough").showModal();$("closeWalk").onclick=()=>$("walkthrough").close();
  $("walkthrough").onclick=e=>{const b=e.target.closest("[data-step]");if(!b)return;$("walkthrough").close();const k=b.dataset.step;if(k==="generate")openGenerator();else if(["compare","matching"].includes(k)){benchMode=k;openMode("analog");}else openMode(k);};


const preparedCells=new WeakSet();
  function prepareIntent(master,key){
    if(preparedCells.has(master))return;
    preparedCells.add(master);
    let ref;
    if(!master.pcell&&["mos","mirror","pair"].includes(master.designKind)){
      try{ref=ProCells.make(master.designKind,master.designParams);}catch{/* Imported geometry can outlive its generator parameters. */}
    }else if(["inverter","nand","nor","tgate","nmos"].includes(key))ref=example(key);
    if(ref)LinkedLayout.remember(master,ref);
  }
  function extractLinked(mask){
    result=analyze(mask,currentDeck());links=LinkedLayout.build(mask,result,layers);
    pointerProbe=null;schematicHover=null;hoverWire=null;revealWire=null;presented=null;
    syncDock();hoverKey=null;if(lastPointer&&!gesture&&mode==="layout")updatePoint(lastPointer);showLink();
  }
  function syncDock(){
    const onProbe=p=>{
      focus(p,false);schematicHover=null;tab="overview";panel();showLink();paint();
    },onHover=p=>{schematicHover=p;showLink();queuePaint();};
    const chooser=$("dockSource"),available=SchematicDesign.valid(cell.schematicSource);chooser.hidden=!available;
    const source=available&&chooser.value==="source";$("dockExpand").textContent=source?"Edit":"Expand";
    $("dockExpand").title=source?"Open editable schematic":"Open full extracted schematic";
    if(source){
      const actual=new Map(),authored=new Map();
      for(const d of result.devices)for(const gate of d.gateIds)if(gate.endsWith("_gate")){const id=gate.slice(0,-5);actual.set(id,d.id);authored.set(d.id,id);}
      const resolve=p=>{
        if(!p)return null;
        if(p.device)return actual.has(p.device)?{device:actual.get(p.device)}:null;
        const nets=links.groups.get(p.net)||(result.nets.includes(p.net)?[p.net]:[]);return {net:nets[0]||p.net,nets,sourceNet:p.net};
      };
      const hi=SchematicCapture.mount($("linkedDiagram"),{draft:cell.schematicSource,preview:{hover:p=>onHover(resolve(p)),pick:p=>{const obj=resolve(p);if(obj)onProbe(obj);}}});
      diagramHighlight=p=>hi(p?{device:authored.get(p.device),net:p.sourceNet||links.intended.get(p.net)||p.net}:null);
    }else diagramHighlight=SchematicLab.mount($("linkedDiagram"),{result,deck:currentDeck(),compact:true,onProbe,onHover});
    $("openCount").textContent=links.open.length?links.open.length+" open "+(links.open.length===1?"net":"nets"):"No known opens";
    $("findOpen").hidden=!links.open.length;$("routePractice").hidden=!!links.open.length;
  }
  function queuePaint(){if(!linkFrame)linkFrame=requestAnimationFrame(()=>{linkFrame=0;if(mode==="layout")paint();});}
  function clearPoint(){
    pointerProbe=null;hoverWire=null;schematicHover=null;hoverKey=null;presented=null;lastPointer=null;
    showLink();queuePaint();
  }
  function activeWire(){
    if(!showWires||schematicHover)return null;
    if(gesture?.kind==="route")return gesture.air;
    return pointerProbe?hoverWire:revealWire;
  }
  function probeOfSelection(){
    if(trackedNet)return {net:trackedNet};
    if(probe)return probe;
    const s=links?.map.get(selected);if(!s)return null;const n=result.shapeNets[s.id];
    return {shape:s.id,layer:s.layer,net:n?.length===1?n[0]:undefined};
  }
  function showLink(){
    if(!links||!diagramHighlight)return;
    const obj=schematicHover||pointerProbe||probeOfSelection(),wire=activeWire();
    const dest=wire?wire.to:null,key=JSON.stringify([obj?.shape,obj?.net,obj?.device,obj?.layer,dest?.id,dest?.x,dest?.y,!!pointerProbe,links.open.length]);
    if(key===presented)return;presented=key;diagramHighlight(obj,!!pointerProbe?.device);
    const d=obj?.device&&result.devices.find(v=>v.id===obj.device);
    let caption="Hover a device or conductor.",detail="";
    if(d){caption=d.id+" · "+d.type;detail="G "+d.gate+"  ·  D "+d.drain+"  ·  S "+d.source+"  ·  B "+d.body;}
    else if(obj?.net){
      const expected=links.intended.get(obj.net);caption=(obj.layer?layerMap[obj.layer].name+" · ":"")+"Net "+obj.net;
      detail=expected&&links.open.includes(expected)?"Open net "+expected:expected?"Connected to "+expected:"Extracted conductor";
    }else if(obj?.layer){caption=layerMap[obj.layer].name;detail="No electrical terminal at this point";}
    if(wire){caption=(d?caption+" · ":"")+"Route "+wire.name;detail=(obj?.net&&obj.net!==wire.name?"Island "+obj.net+" · ":"")+wireText(wire);}
    $("linkTitle").textContent=caption;$("linkDetail").textContent=detail;
  }
  function wireText(wire){
    const {from,to}=wire;let action=from.layer===to.layer?"Route on "+layerMap[to.layer].name:"Change layer from "+layerMap[from.layer].name+" to "+layerMap[to.layer].name;
    if(from.layer!==to.layer&&wire.distance<1){const level=l=>l==="metal"?1:Number(l.replace("metal",""));const a=level(from.layer),b=level(to.layer);
      action=from.layer==="poly"||to.layer==="poly"?"Contact or via stack required":Math.abs(a-b)===1?"Place Via "+Math.min(a,b):"Via stack required";}
    return action+" · target ("+to.x+", "+to.y+") λ";
  }
  function updatePoint(e){
    if(!links||mode!=="layout")return;
    lastPointer={clientX:e.clientX,clientY:e.clientY};const pt=point(e),p={x:(pt.x-width/2)/view.s+view.cx,y:(pt.y-height/2)/view.s+view.cy};
    const key=Math.floor(p.x)+"/"+Math.floor(p.y)+"/"+tool+"/"+layer;
    if(key===hoverKey)return;hoverKey=key;schematicHover=null;
    pointerProbe=LinkedLayout.hit(links,p,hidden,tool==="route"?layer:null);
    hoverWire=showWires&&pointerProbe?.net?LinkedLayout.connection(links,pointerProbe,hidden,p,tool==="route"?layer:null):null;
    showLink();queuePaint();
  }
  function nearby(p,dest){
    return dest&&Math.hypot(p.x-dest.x,p.y-dest.y)*view.s<=10;
  }
  function startRoute(e,p){
    updatePoint(e);
    const air=activeWire();
    if(!air)return {p,end:p,air:null};
    let link=air;
    if(nearby(p,air.to)&&air.to.layer===layer)link={...air,from:air.to,to:air.from};
    if(link.from.layer!==layer)return {p,end:p,air:null};
    const start=nearby(p,link.from)?{x:link.from.x,y:link.from.y}:p;
    // Only latch an indication when the drag actually starts on this island.
    if(!nearby(p,link.from)&&pointerProbe?.net!==link.from.net)return {p,end:p,air:null};
    return {p:start,end:start,air:link};
  }
  function routeEnd(g,p){const t=g.air?.to;return t&&t.layer===layer&&nearby(p,t)?{x:t.x,y:t.y}:p;}
  function paintLinks(){
    if(!links)return;showLink();const obj=schematicHover||pointerProbe;
    ctx.save();
    if(obj){
      ctx.strokeStyle="#72f5dc";ctx.fillStyle="#6ff8dc22";ctx.lineWidth=2;
      let shapes=[];
      if(obj.device){const d=result.devices.find(d=>d.id===obj.device);if(d&&!hidden.has("poly"))shapes=[d.bounds];}
      else if(schematicHover?.net){
        const nets=new Set(obj.nets||[obj.net]);
        shapes=links.ordered.filter(s=>!hidden.has(s.layer)&&!s.layer.endsWith("active")&&result.shapeNets[s.id]?.some(n=>nets.has(n)));
        for(const part of result.diffusion){const id=part.ids[0];if(nets.has(part.net)&&!hidden.has(links.map.get(id)?.layer))shapes.push(...part.tiles);}
      }else if(obj.shape){const s=links.map.get(obj.shape);if(s&&!hidden.has(s.layer))shapes=s.layer.endsWith("active")&&obj.net?(links.regions.get(s.id)||[]).filter(r=>r.net===obj.net).flatMap(r=>r.tiles):[s];}
      for(const s of shapes){const a=screen(s.x,s.y);ctx.fillRect(a.x,a.y,s.w*view.s,s.h*view.s);ctx.strokeRect(a.x,a.y,s.w*view.s,s.h*view.s);}
    }
    const wire=activeWire();if(wire){
      const start=gesture?.kind==="route"?gesture.end:wire.from,a=screen(start.x,start.y),b=screen(wire.to.x,wire.to.y);
      ctx.strokeStyle="#0b121b";ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      ctx.strokeStyle="#ffcf75";ctx.lineWidth=1.8;ctx.setLineDash([6,4]);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle="#11212b";ctx.beginPath();ctx.arc(a.x,a.y,3.5,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.arc(b.x,b.y,7,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(b.x-10,b.y);ctx.lineTo(b.x+10,b.y);ctx.moveTo(b.x,b.y-10);ctx.lineTo(b.x,b.y+10);ctx.stroke();
      const label=wire.name+" · "+layerMap[wire.to.layer].name;
      tag(Math.max(59,Math.min(width-59,b.x)),Math.max(15,Math.min(height-13,b.y-21)),label,"#ffcf75");
    }
    ctx.restore();
  }
  function locateOpen(){
    if(!links.open.length)return;
    const name=links.open[openCursor++%links.open.length],net=links.groups.get(name)[0],want=LinkedLayout.connection(links,{net},new Set());
    if(!want)return;
    hidden.delete(want.from.layer);hidden.delete(want.to.layer);layer=want.from.layer;drawLayers();
    let next=LinkedLayout.metal(layer)?"route":"draw";
    if(want.distance===0&&want.from.layer!==want.to.layer){
      const level=l=>l==="metal"?1:Number(l.replace("metal","")),a=level(want.from.layer),b=level(want.to.layer);
      if(Math.abs(a-b)===1){next="via";viaLevel=Math.min(a,b);viaCount=1;}
      else if([want.from.layer,want.to.layer].sort().join(",")==="metal,poly"){next="draw";layer="contact";hidden.delete(layer);drawLayers();}
    }
    showWires=true;$("airToggle").checked=true;setTool(next);clearPoint();revealWire=want;
    const a=screen(want.from.x,want.from.y),b=screen(want.to.x,want.to.y);
    if([a,b].some(p=>p.x<12||p.x>width-12||p.y<12||p.y>height-12))fit();
    showLink();paint();
  }
  let activeRouter=null;
  $("autoRoute").onclick=async()=>{
    if(activeRouter){activeRouter.abort();return;}
    if(!links.open.length){toast("No known opens. Use Place for manual routing or assign a routing net to disconnected conductors.");return;}
    const button=$("autoRoute"),start=snapshot(),controller=new AbortController();activeRouter=controller;button.textContent="Cancel routing";
    try{
      const r=await FabRoute.run(flatCell(),currentDeck(),{source:cell.schematicSource,signal:controller.signal,onProgress:(name,n)=>{$("openCount").textContent="Trying "+name+" · "+n;}});
      if(controller.signal.aborted){toast("Routing cancelled.");return;}
      if(snapshot()!==start){toast("Layout changed during routing. Run Auto-route again.");return;}
      if(r.shapes.length)runChange(()=>{cell.shapes.push(...r.shapes);resetSelection();});
      toast(r.completed.length+" nets completed · "+r.remaining.length+" remaining"+(r.remaining.length?" · Use Find open for manual routing.":""));
    }catch(err){toast(err.message);}finally{activeRouter=null;button.textContent="Auto-route";syncDock();}
  };
  $("findOpen").onclick=locateOpen;
  $("airToggle").onchange=e=>{showWires=e.target.checked;hoverWire=null;revealWire=null;hoverKey=null;showLink();paint();};
  $("routePractice").onclick=()=>{if(!projectPanel.backup("Before routing practice"))return;const c=loadLibrary("routing");c.projectPlan={test:"OUT = ~IN;"};replaceCell(c,"routing");locateOpen();};
  canvas.addEventListener("pointerleave",()=>{if(!gesture)clearPoint();});


  $("dockSource").onchange=()=>{clearPoint();syncDock();presented=null;showLink();paint();};
  $("dockExpand").onclick=()=>openMode(!$("dockSource").hidden&&$("dockSource").value==="source"?"capture":"schematic");
  canvas.addEventListener("dblclick",()=>{const u=(cell.instances||[]).find(u=>u.id===selected);if(u){scope.push(u.ref);updateLocation();}});
  function projectGo(dest,id){
    if(scope.length){scope=[];updateLocation();}
    focusView(false);
    if(["matching","filter","spice","bias"].includes(dest)){
      benchMode=dest;if(dest==="bias")followNet("");openMode("analog");
    }else if(["routing","checks","locate","layout"].includes(dest)){
      openMode("layout");
      if(dest==="routing"){showWires=true;$("airToggle").checked=true;locateOpen();}
      if(dest==="checks"){tab="checks";panel();document.querySelector(".inspect-scroll").scrollTop=0;}
      if(dest==="locate")currentContext().onLocate(id);
    }else openMode(dest);
    window.scrollTo(0,0);
  }
  projectPanel=ProjectLab.init({
    doc:()=>doc,deck:currentDeck,download,toast,go:projectGo,persist:stash,canSave:()=>storageOK,
    build:key=>{
      const deck=LayoutModel.getDeck("scmos");
      if(key==="std:halfadd")return SchematicDesign.layout(FabRTL.compile(FabRTL.presets.find(p=>p.id==="halfadd").source,{name:"Half adder"}).draft,deck,true);
      if(key==="rcfilter")return SchematicDesign.layout(SchematicDesign.rcFilter(),deck);
      return loadLibrary(key);
    },
    replace:(d,k)=>{mode="layout";replaceCell(d,k);setTool("select");requestAnimationFrame(fit);}
  });
  refresh();
  const landing=location.hash.slice(1);
  if(landing==="projects"){openMode("layout");projectPanel.open();}
  if(["matching","compare","filter"].includes(landing)){benchMode=landing;openMode("analog");}
  else if(Object.hasOwn(titles,landing)&&landing!=="layout")openMode(landing);
  window.addEventListener("hashchange",()=>{const next=location.hash.slice(1)||"layout";if(next==="projects"){openMode("layout");projectPanel.open();return;}if(["matching","compare","filter"].includes(next)){benchMode=next;openMode("analog");}else if(Object.hasOwn(titles,next)&&next!==mode)openMode(next);});
  new ResizeObserver(()=>{const r=canvas.getBoundingClientRect();if(r.width<1||r.height<1)return;width=r.width;height=r.height;const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);fit();}).observe($("stage"));
})();
