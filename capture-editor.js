(function(root){
  "use strict";
  const M=root.SchematicDesign,esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const icons={match:"M2 5h5v10H2z M13 5h5v10h-5z M10 1v18",resistor:"M1 10h3l2-4 3 8 3-8 3 8 2-4h2",capacitor:"M1 10h6m0-6v12m5-12v12m0-6h7",select:"M4 2l13 9-6 1-3 6z",wire:"M2 15h7V6h9 M2 13v4m16-13v4",probe:"M13 3l4 4-8 8-4-4z M5 14l-3 4",
    nmos:"M3 9h4m0-6v13m3-12v11m0-10h5V1m-5 13h5v5",pmos:"M1 9h3m3-6v13m3-12v11m0-10h5V1m-5 13h5v5 M7 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
    port:"M2 6h8l4 4-4 4H2z M14 10h4",vdd:"M4 5h12m-6 0v12",gnd:"M10 2v8m-7 0h14m-12 3h10m-8 3h6",junction:"M2 10h16m-8 0v8m0-8v-6",undo:"M8 5l-5 4 5 4M4 9h8a4 4 0 014 4v2",redo:"M12 5l5 4-5 4m4-4H8a4 4 0 00-4 4v2"};
  const icon=k=>'<svg aria-hidden="true" viewBox="0 0 20 20"><path d="'+icons[k]+'" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const tools=[["select","Select"],["wire","Wire"],["probe","Probe"],["nmos","NMOS"],["pmos","PMOS"],["resistor","Resistor"],["capacitor","Capacitor"],["match","Match pair"],["port","Port"],["vdd","VDD"],["gnd","GND"],["junction","Junction"]];
  function mount(host,{draft,cell,scopeCell=cell,result,deck,onSave,onGenerate,preview,trace,watchTrace,onTrace}){
    let design,initialNote="";
    if(M.valid(draft))design=M.clone(draft);
    else {
      design=M.blank(cell?.name||"Untitled schematic");
      if(result?.devices?.length||result?.passives?.length){try{design=M.fromExtraction(result,cell);}catch(err){initialNote=err.message;}}

    }
    let matchFirst=null,review=null;
    let analysis,mode="select",selection=null,first=null,probeNet=trace||null,mouse=null,drag=null;
    let past=[],future=[],view={x:0,y:0,w:720,h:480},message=initialNote;
    const abort=new AbortController(),listen=(el,event,fn,opt={})=>el.addEventListener(event,fn,{...opt,signal:abort.signal});
    host.innerHTML=preview?'<div class="cs-reference"><svg class="cs-paper" data-el="paper" role="group" aria-label="Authored source schematic"></svg></div>':'<div class="capture"><div class="cs-document"><div><span class="cs-indicator"></span><strong data-el="name"></strong></div><div class="cs-file-actions"><button data-action="new">New schematic</button><button data-action="inverter">Load inverter</button><button data-action="filter">Load RC filter</button><button data-action="import">Use extracted circuit</button></div></div>'+
      '<div class="cs-tools" role="toolbar" aria-label="Schematic tools">'+tools.map(([k,t])=>'<button data-tool="'+k+'" title="'+t+'" aria-label="'+t+'">'+icon(k)+'<span>'+t+'</span></button>').join("")+'<div class="cs-history"><button data-action="undo" aria-label="Undo schematic edit" title="Undo schematic edit">'+icon("undo")+'</button><button data-action="redo" aria-label="Redo schematic edit" title="Redo schematic edit">'+icon("redo")+'</button></div></div>'+
      '<div class="cs-main"><section class="cs-sheet"><svg class="cs-paper" data-el="paper" tabindex="0" role="group" aria-label="Editable schematic sheet"></svg><div class="cs-camera"><button data-action="out" aria-label="Zoom schematic out">−</button><button data-action="fit">Fit</button><button data-action="in" aria-label="Zoom schematic in">+</button></div><div class="cs-hint" data-el="hint" role="status"></div></section>'+
      '<aside class="cs-inspect"><section><h3>Properties</h3><div data-el="props"></div></section><section><h3>Electrical checks</h3><div data-el="checks"></div></section><section><h3>Layout generation</h3><label>Routing<select data-el="routing"><option value="connected">Connect nets on M1 / M2</option><option value="placed">Place devices for manual routing</option></select></label><button data-action="review">Preview layout changes</button><div data-el="review" hidden class="eco-report"></div><button class="primary cs-generate" data-action="generate">Generate layout</button><p>Undo in Layout restores the previous masks.</p></section></aside></div></div>';
    const shell=host.firstElementChild,get=s=>shell.querySelector('[data-el="'+s+'"]'),paper=get("paper");
    const byId=id=>design.parts.find(c=>c.id===id);
    const xy=key=>{const [id,k]=key.split(".");return M.pinPos(byId(id),k);};
    function snap(v){return Math.max(-19800,Math.min(19800,Math.round(v/12)*12));}
    function point(e){const matrix=paper.getScreenCTM();if(!matrix)return {x:0,y:0};const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());return {x:p.x,y:p.y};}
    function fit(){const xs=design.parts.map(c=>c.x),ys=design.parts.map(c=>c.y);
      if(xs.length){const x=Math.min(...xs)-110,y=Math.min(...ys)-64;view={x,y,w:Math.max(420,Math.max(...xs)+110-x),h:Math.max(280,Math.max(...ys)+64-y)};}
      else view={x:0,y:0,w:720,h:480};applyView();}
    function applyView(){paper.setAttribute("viewBox",[view.x,view.y,view.w,view.h].join(" "));}
    function zoom(f,p={x:view.x+view.w/2,y:view.y+view.h/2}){const w=Math.max(144,Math.min(12000,view.w*f)),scale=w/view.w;view={x:p.x+(view.x-p.x)*scale,y:p.y+(view.y-p.y)*scale,w,h:view.h*scale};applyView();}
    function wirePoints(w){
      const a=xy(w.a),b=xy(w.b),end=w.b.split(".")[1],start=w.a.split(".")[1];
      if(start==="J"&&end==="J")return [a,{x:a.x,y:b.y},b];
      if(["G","B"].includes(end)||["D","S"].includes(start))return [a,{x:a.x,y:b.y},b];
      return [a,{x:b.x,y:a.y},b];
    }
    const path=points=>points.map((p,i)=>(i?"L":"M")+p.x+" "+p.y).join(" ");
    const label=(x,y,t,cls,anchor="start")=>'<text x="'+x+'" y="'+y+'" class="'+cls+'" text-anchor="'+anchor+'">'+esc(t)+'</text>';
    function drawPart(c){
      const isMos=M.mos(c.kind),p=c.kind==="pmos",sel=selection===c.id;
      let drawing="";
      if(isMos){
        drawing='<rect class="cs-body-hit" x="-28" y="-35" width="104" height="72" rx="4"/><path class="cs-symbol" d="M-48 0H'+(p?"-17":"-10")+' M-10 -22V22 M0 -23v13m0 4v12m0 4v13 M0 -16h12v-32 M0 16h12v32 M48 0H3"/>'+
          (p?'<circle class="cs-bubble" cx="-13.5" cy="0" r="3.5"/>':'')+'<path class="cs-arrow" d="'+(p?'M4 -4l9 4-9 4z':'M13 -4L4 0l9 4z')+'"/>'+
          label(21,-22,c.id,"cs-name")+label(21,22,p?"PMOS":"NMOS","cs-type")+label(21,36,c.w+" / "+c.l+" λ","cs-size");
      }else if(M.passive(c.kind)){
        const resistor=c.kind==="resistor";
        drawing='<rect class="cs-body-hit" x="-43" y="-26" width="86" height="52"/><path class="cs-symbol" d="'+(resistor?'M-48 0h14l5 -9 10 18 10 -18 10 18 10 -18 10 18 6 -9h21':'M-48 0h42m0 -15v30m12 -30v30m0 -15h42')+'"/>'+label(0,-21,c.id,"cs-name","middle")+label(0,29,resistor?Number((c.sheet*c.length/c.width).toPrecision(4))+" Ω":2*c.pairs+" fingers","cs-size","middle");
      }else if(c.kind==="junction")drawing='<circle class="cs-junction" r="4"/>';
      else if(c.kind==="vdd")drawing='<path class="cs-rail" d="M0 0v-12m-12 0h24"/>'+label(0,-20,"VDD","cs-power","middle");
      else if(c.kind==="gnd")drawing='<path class="cs-rail" d="M0 0v10m-12 0h24m-20 5h16m-12 5h8"/>'+label(0,36,"GND","cs-power","middle");
      else{const left=c.direction!=="output",w=Math.max(52,c.name.length*7.5+18);drawing='<path class="cs-port" d="'+(left?'M0 0l-9 -10H-'+w+'v20h'+(w-9)+'z':'M0 0l9 -10h'+(w-9)+'v20H9z')+'"/>'+label(left?-w/2-2:w/2+2,4,c.name||"Port","cs-port-label","middle");}
      const pins=M.keys(c).map(k=>{const q=M.pinPos(c,k),x=q.x-c.x,y=q.y-c.y,id=M.pin(c,k),net=analysis.pinNets.get(id),hi=net===probeNet||first===id;
        const name=isMos?c.id+"."+k+" · "+net:c.id+" · "+net;
        return '<g class="cs-pin '+(hi?"hot":"")+'" data-pin="'+id+'" role="button" tabindex="0" aria-label="'+esc(name)+'"><title>'+esc(name)+'</title><circle class="cs-pin-hit" cx="'+x+'" cy="'+y+'" r="8"/><circle class="cs-pin-dot" cx="'+x+'" cy="'+y+'" r="'+(c.kind==="junction"?3.2:3)+'"/>'+(isMos?label(x+(k==="G"?5:k==="B"?-5:-7),y+(k==="D"||k==="S"?(y<0?11:-6):-6),k,"cs-terminal",k==="B"?"end":"start"):"")+'</g>';}).join("");
      return '<g class="cs-part '+(sel?"selected":"")+'" data-part="'+c.id+'" role="group" aria-label="'+esc(c.id+" "+c.kind)+'" transform="translate('+c.x+' '+c.y+')">'+drawing+pins+'</g>';
    }
    function draw(){
      const lines=design.wires.map(w=>{const net=analysis.wireNets.get(w.id),hi=net===probeNet||selection===w.id;
        return '<g class="cs-line '+(hi?"hot":"")+'" data-wire="'+w.id+'" role="button" tabindex="0" aria-label="'+esc("Wire "+w.a+" to "+w.b+" on "+net)+'"><title>'+esc(net)+'</title><path class="cs-wire-hit" d="'+path(wirePoints(w))+'"/><path class="cs-wire" d="'+path(wirePoints(w))+'"/></g>';}).join("");
      const start=first&&xy(first),preview=start&&mouse?'<path class="cs-draftwire" d="'+path([start,{x:mouse.x,y:start.y},mouse])+'"/>':"";
      const pattern=shell.className==="cs-reference"?"csRefDots":"csDots";
      paper.innerHTML='<defs><pattern id="'+pattern+'" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#395061"/></pattern></defs><rect x="-30000" y="-30000" width="60000" height="60000" fill="url(#'+pattern+')"/>'+lines+preview+design.parts.map(drawPart).join("");
      applyView();
    }
    const hints={match:"Click two MOS symbols of the same type to pair them about a vertical axis.",resistor:"Click to place a poly resistor.",capacitor:"Click to place a MOM capacitor.",select:"Select a symbol to edit it. Drag to move it.",wire:"Click a terminal, then another terminal or a wire to connect.",probe:"Click a wire or terminal to trace its net.",nmos:"Click the sheet to place an NMOS.",pmos:"Click the sheet to place a PMOS.",port:"Click the sheet to place a named port.",vdd:"Click to place VDD.",gnd:"Click to place ground.",junction:"Click to place a junction."};
    function sidebar(){
      get("name").textContent=design.name;const c=byId(selection),w=design.wires.find(w=>w.id===selection);
      let form='<label>Sheet name<input name="title" required maxlength="96" value="'+esc(design.name)+'"></label>';
      if(c){
        form='<strong class="cs-object">'+esc(c.id)+' · '+esc(c.kind.toUpperCase())+'</strong>';
        if(M.mos(c.kind))form+='<div class="cs-dims"><label>W (λ)<input name="w" type="number" step="1" min="6" max="128" required value="'+c.w+'"></label><label>L (λ)<input name="l" type="number" step="1" min="2" max="32" required value="'+c.l+'"></label></div>';
        if(M.passive(c.kind)){
          const spec=root.FabCells.catalog.find(e=>e.id===(c.kind==="resistor"?"polyres":"mom"));
          form+=spec.fields.filter(f=>Object.hasOwn(c,f.key)).map(f=>'<label>'+esc(f.label)+'<input type="number" required name="'+f.key+'" min="'+f.min+'" max="'+f.max+'" value="'+c[f.key]+'"></label>').join("");
        }
        const pair=design.matches?.find(m=>m.a===c.id||m.b===c.id);
        if(pair)form+='<p>Matched pair · '+esc(pair.a)+' / '+esc(pair.b)+'</p><button type="button" data-action="unmatch">Release pair</button>';
        if(c.kind==="port")form+='<label>Net name<input required name="name" maxlength="48" pattern="[A-Za-z][A-Za-z0-9_]*" value="'+esc(c.name)+'"></label><label>Port direction<select name="direction">'+["input","output","io"].map(k=>'<option '+(k===c.direction?"selected":"")+'>'+k+'</option>').join("")+'</select></label>';
        form+='<div class="cs-pinlist">'+M.keys(c).map(k=>'<button type="button" data-start="'+M.pin(c,k)+'"><b>'+k+'</b> '+esc(analysis.pinNets.get(M.pin(c,k)))+'</button>').join("")+'</div>';
        if(M.mos(c.kind))form+='<p>Bulk tied to '+(c.kind==="pmos"?"VDD":"GND")+' in this process model.</p>';
      }else if(w){form='<strong class="cs-object">Wire · '+esc(analysis.wireNets.get(w.id))+'</strong><p>'+esc(w.a)+" ↔ "+esc(w.b)+'</p>';}
      const apply=!selection||(c&&(M.mos(c.kind)||M.passive(c.kind)||c.kind==="port"));
      get("props").innerHTML='<form>'+form+'<div class="cs-actions">'+(apply?'<button type="submit">Apply</button>':'')+(selection?'<button type="button" data-action="delete">Delete selected</button>':'')+'</div></form>';
      const issues=analysis.issues;
      get("checks").innerHTML='<strong class="'+(issues.length?"cs-err":"cs-pass")+'">'+(issues.length?issues.length+" item"+(issues.length===1?"":"s")+" to resolve":"Ready for layout")+'</strong><p>'+analysis.devices.length+" MOS · "+analysis.passives.length+" passives · "+analysis.nets.length+" nets · "+analysis.ports.length+' ports</p>'+issues.slice(0,10).map(i=>'<button class="cs-issue" data-locate="'+esc(i.part||"")+'">'+esc(i.message)+'</button>').join("")+(issues.length>10?'<p>First 10 items shown.</p>':'');
      const generate=shell.querySelector('[data-action="generate"]');
      generate.disabled=!!issues.length||!!review?.notes.conflicts.length;
      generate.textContent=review?"Apply reviewed changes":"Generate layout";
      shell.querySelector('[data-action="review"]').disabled=!!issues.length;
      shell.querySelector('[data-action="undo"]').disabled=!past.length;shell.querySelector('[data-action="redo"]').disabled=!future.length;
      shell.querySelectorAll("[data-tool]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.tool===mode));
      get("hint").textContent=message||(first?"Wire from "+first+" · choose destination · Esc to cancel":probeNet?"Probing net "+probeNet:hints[mode]);
    }
    function refresh(){analysis=M.compile(design);draw();sidebar();}
    function persist(){review=null;get("review").hidden=true;onSave(M.clone(design));}
    function commit(fn){
      const before=JSON.stringify(design);try{fn();if(!M.valid(design))throw Error("The sheet exceeds its supported size or has invalid geometry.");
        if(JSON.stringify(design)!==before){past.push(before);if(past.length>80)past.shift();future=[];persist();}
      }catch(e){design=JSON.parse(before);first=null;selection=null;message=e.message;}refresh();
    }
    function resetPick(){selection=null;probeNet=null;first=null;message="";mouse=null;}
    function changeTool(k){matchFirst=null;resetPick();mode=k;refresh();}
    function travel(from,to){if(!from.length)return;to.push(JSON.stringify(design));design=JSON.parse(from.pop());resetPick();persist();refresh();}
    function remove(){if(!selection)return;commit(()=>{design.matches=design.matches?.filter(m=>m.a!==selection&&m.b!==selection);design.parts=design.parts.filter(c=>c.id!==selection);design.wires=design.wires.filter(w=>w.id!==selection&&![w.a,w.b].some(k=>k.split(".")[0]===selection));resetPick();});}
    function joinTo(key){
      if(!first){first=key;mode="wire";selection=key.split(".")[0];message="";probeNet=null;refresh();return;}
      if(first===key){first=null;refresh();return;}
      const from=first;first=null;commit(()=>{if(!M.connect(design,from,key))message="These terminals already share a wire.";else message="Connected "+from+" to "+key+".";});
    }
    function split(w,click){
      const pts=wirePoints(w);let best,dist=Infinity;
      for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],cl=(n,l,r)=>Math.max(Math.min(l,r),Math.min(Math.max(l,r),snap(n))),x=cl(click.x,a.x,b.x),y=cl(click.y,a.y,b.y),v=Math.hypot(x-click.x,y-click.y);if(v<dist){dist=v;best={x,y};}}
      if(!best)return;for(const k of [w.a,w.b]){const p=xy(k);if(Math.hypot(best.x-p.x,best.y-p.y)<6){joinTo(k);return;}}
      const from=first;commit(()=>{const j=M.part("junction",best.x,best.y,design.parts);design.parts.push(j);const target=M.pin(j,"J");design.wires=design.wires.filter(v=>v.id!==w.id);M.connect(design,w.a,target);M.connect(design,target,w.b);if(from)M.connect(design,from,target);first=from?null:target;message=from?"Connected at junction "+j.id+".":"";});
    }
    function addAt(p){commit(()=>{const c=M.part(mode,snap(p.x),snap(p.y),design.parts);design.parts.push(c);selection=c.id;mode="select";message="";probeNet=null;});}
    function activate(el,p){
      const pk=el.closest("[data-pin]")?.dataset.pin,wid=el.closest("[data-wire]")?.dataset.wire,pid=el.closest("[data-part]")?.dataset.part;
      const w=wid&&design.wires.find(w=>w.id===wid);message="";
      if(mode==="match"){
        const c=byId(pid);if(!c||!M.mos(c.kind)){message="Choose a MOS symbol.";sidebar();return;}
        if(!matchFirst){matchFirst=c.id;selection=c.id;message="Choose the partner for "+c.id+".";refresh();return;}
        const a=byId(matchFirst);if(a===c||a.kind!==c.kind){message="Choose a different "+a.kind.toUpperCase()+" device.";sidebar();return;}
        commit(()=>{design.matches=(design.matches||[]).filter(m=>![m.a,m.b].some(id=>id===a.id||id===c.id));design.matches.push({a:a.id,b:c.id});mode="select";matchFirst=null;selection=c.id;message="Matched "+a.id+" and "+c.id+". Generate the layout to move them symmetrically.";});return;
      }
      if(!["select","wire","probe"].includes(mode)){addAt(p);return;}
      if(mode==="probe"){selection=pid||wid||null;probeNet=pk?analysis.pinNets.get(pk):wid?analysis.wireNets.get(wid):null;if(probeNet)onTrace?.(probeNet);refresh();return;}
      if(pk&&(mode==="wire"||mode==="select")){joinTo(pk);return;}
      if(mode==="wire"){if(w)split(w,p);else{message="Choose a terminal or an existing wire.";sidebar();}return;}
      selection=pid||wid||null;probeNet=null;refresh();
    }
    if(preview){
      analysis=M.compile(design);fit();draw();
      function target(el){
        const pk=el.closest("[data-pin]")?.dataset.pin,w=el.closest("[data-wire]")?.dataset.wire,id=el.closest("[data-part]")?.dataset.part;
        if(pk||w)return {net:pk?analysis.pinNets.get(pk):analysis.wireNets.get(w)};
        if(id){const c=byId(id);return M.mos(c.kind)?{device:id}:{net:analysis.pinNets.get(M.pin(c,M.keys(c)[0]))};}
        return null;
      }
      const hover=e=>preview.hover(target(e.target));
      listen(paper,"pointerover",hover);listen(paper,"focusin",hover);
      listen(paper,"pointerleave",()=>preview.hover(null));listen(paper,"focusout",()=>preview.hover(null));
      listen(paper,"click",e=>{const p=target(e.target);if(p)preview.pick(p);});
      listen(paper,"keydown",e=>{if(["Enter"," "].includes(e.key)){const p=target(e.target);if(p){e.preventDefault();preview.pick(p);}}});
      for(const el of paper.querySelectorAll("[data-part]")){el.setAttribute("tabindex","0");el.setAttribute("role","button");}
      return obj=>{
        for(const el of paper.querySelectorAll("[data-wire]"))el.classList.toggle("hot",!!obj?.net&&analysis.wireNets.get(el.dataset.wire)===obj.net);
        for(const el of paper.querySelectorAll("[data-pin]"))el.classList.toggle("hot",!!obj?.net&&analysis.pinNets.get(el.dataset.pin)===obj.net);
        for(const el of paper.querySelectorAll("[data-part]"))el.classList.toggle("selected",el.dataset.part===obj?.device);
      };
    }
    listen(paper,"pointerdown",e=>{
      if(e.button!==0&&e.button!==1)return;
      const p=point(e),el=e.target;message="";
      if(e.button===1||e.shiftKey){e.preventDefault();drag={pan:true,start:{x:e.clientX,y:e.clientY},view:{...view},id:e.pointerId};paper.setPointerCapture(e.pointerId);return;}
      const c=byId(el.closest("[data-part]")?.dataset.part);
      if(mode==="select"&&c&&!el.closest("[data-pin]")){selection=c.id;probeNet=null;drag={part:c,start:p,x:c.x,y:c.y,before:JSON.stringify(design),id:e.pointerId};paper.setPointerCapture(e.pointerId);refresh();return;}
      activate(el,p);
    });
    listen(paper,"pointermove",e=>{
      if(drag?.pan){const scale=paper.getScreenCTM()?.a||1;view.x=drag.view.x-(e.clientX-drag.start.x)/scale;view.y=drag.view.y-(e.clientY-drag.start.y)/scale;applyView();return;}
      const p=point(e);if(drag?.part){const c=drag.part;c.x=snap(drag.x+p.x-drag.start.x);c.y=snap(drag.y+p.y-drag.start.y);draw();return;}
      if(first){mouse={x:snap(p.x),y:snap(p.y)};draw();}
    });
    function endDrag(cancel){if(!drag)return;const g=drag;drag=null;if(g.part){if(cancel){g.part.x=g.x;g.part.y=g.y;}else if(JSON.stringify(design)!==g.before){past.push(g.before);if(past.length>80)past.shift();future=[];persist();}refresh();}}
    listen(paper,"pointerup",()=>endDrag(false));listen(paper,"pointercancel",()=>endDrag(true));
    listen(paper,"wheel",e=>{e.preventDefault();zoom(e.deltaY>0?1.15:1/1.15,point(e));},{passive:false});
    function action(k){message="";
      if(k==="undo"){travel(past,future);return;}if(k==="redo"){travel(future,past);return;}if(k==="delete"){remove();return;}
      if(k==="unmatch"){commit(()=>{design.matches=design.matches.filter(m=>m.a!==selection&&m.b!==selection);});return;}
      if(k==="new"||k==="inverter"||k==="filter"||k==="import"){commit(()=>{design=k==="new"?M.blank():k==="inverter"?M.inverter():k==="filter"?M.rcFilter():M.fromExtraction(result,cell);resetPick();mode="select";});fit();return;}
      if(k==="fit"){fit();return;}if(k==="in"||k==="out"){zoom(k==="in"?.8:1.25);return;}
      if(k==="review"||k==="generate"){
        try{
          const planned=root.LayoutChanges.plan(scopeCell,design,deck,get("routing").value==="connected"),n=planned.notes;
          if(k==="generate"&&!n.conflicts.length){
            onGenerate(planned.cell);return;
          }
          review=planned;const box=get("review");box.hidden=false;
          box.innerHTML='<strong>'+ (planned.initial?"Generated layout preview":"Incremental mask changes")+'</strong><p>'+n.added+' added · '+n.changed+' updated · '+n.removed+' removed</p><p>Devices: '+esc(n.devices.join(", ")||"unchanged")+'<br>Routes to check: '+esc(n.nets.join(", ")||"none")+'</p><p>'+n.preserved+' generated masks and '+n.manual+' manual shapes retained.</p>'+n.conflicts.map(v=>'<p class="cs-err">'+esc(v)+'</p>').join("");
          if(planned.initial&&planned.replaced){const note=document.createElement("p");note.textContent="Initial generation replaces "+planned.replaced+" existing mask shapes.";box.append(note);}
          root.LayoutChanges.drawPreview(box,planned);
          message=n.conflicts.length?"Resolve conflicting edits in layout before applying.":"Review the changes, then apply them to the layout.";sidebar();
        }catch(err){message=err.message;sidebar();}
      }
    }
    listen(shell,"click",e=>{
      const b=e.target.closest("button");if(!b)return;
      if(b.dataset.tool)changeTool(b.dataset.tool);else if(b.dataset.action)action(b.dataset.action);
      else if(b.dataset.start)joinTo(b.dataset.start);
      else if(b.hasAttribute("data-locate")){selection=b.dataset.locate||null;mode="select";first=null;probeNet=null;const c=byId(selection);if(c){view.x=c.x-view.w/2;view.y=c.y-view.h/2;}refresh();}
    });
    listen(get("routing"),"change",()=>{review=null;get("review").hidden=true;sidebar();});
    listen(shell,"submit",e=>{e.preventDefault();const values=new FormData(e.target),c=byId(selection);commit(()=>{
      if(values.has("title"))design.name=String(values.get("title")).trim();
      if(c&&M.mos(c.kind)){c.w=Number(values.get("w"));c.l=Number(values.get("l"));}
      if(c&&M.passive(c.kind))for(const key of ["length","width","sheet","pairs","space"])if(values.has(key))c[key]=Number(values.get(key));
      if(c?.kind==="port"){c.name=String(values.get("name")).toUpperCase();c.direction=values.get("direction");}message="";
    });});
    listen(document,"keydown",e=>{
      if(document.querySelector("dialog[open]")||e.target.matches("input,textarea,select"))return;
      const k=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey)&&["z","y"].includes(k)){e.preventDefault();action(k==="z"&&!e.shiftKey?"undo":"redo");return;}
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(k==="escape"){endDrag(true);changeTool("select");}
      else if(k==="delete"||k==="backspace"){e.preventDefault();remove();}
      else if(["v","w","p","f"].includes(k)){if(k==="f")fit();else changeTool(({v:"select",w:"wire",p:"probe"})[k]);}
      else if((k==="enter"||k===" ")&&paper.contains(e.target)){e.preventDefault();activate(e.target,{x:view.x+view.w/2,y:view.y+view.h/2});}
    });
    fit();refresh();if(!M.valid(draft))persist();const off=watchTrace?.(n=>{probeNet=n||null;draw();});return ()=>{off?.();endDrag(true);abort.abort();};
  }
  root.SchematicCapture={mount};
})(window);
