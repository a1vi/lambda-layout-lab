/* Before/after analysis. Time in ns, capacitance in fF and resistance in ohms. */
(function(root){
  "use strict";
  const baselines=new Map(), preferences=new Map();
  const sheets={poly:15,metal:.10,metal2:.08,metal3:.07,metal4:.06,metal5:.05,metal6:.04};
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const label=l=>l==="poly"?"Poly":l==="metal"?"M1":"M"+l.slice(-1);
  const f=(n,digits=2)=>Number.isFinite(n)?Number(n.toFixed(digits)).toString():"—";
  const ps=v=>Number.isFinite(v)?f(v*1000,2)+" ps":"No crossing";
  function intersection(a,b){
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),right=Math.min(a.x+a.w,b.x+b.w),bottom=Math.min(a.y+a.h,b.y+b.h);
    return right>=x&&bottom>=y&&(right>x||bottom>y)?[(x+right)/2,(y+bottom)/2]:null;
  }
  // Each strip is a 1D centerline resistor. Touching strips share a node at
  // their overlap. The reported path runs from the closest diffusion contact
  // to the farthest reachable end of a labelled terminal rectangle.
  function geometry(cell,result,deck,net){
    const same=s=>result.shapeNets[s.id]?.includes(net);
    const all=cell.shapes.filter(same), strips=all.filter(s=>Object.hasOwn(sheets,s.layer)&&s.pcellRole!=="resistorBody");
    const drivers=[],receivers=[],edges=[],points=strips.map(()=>new Map()),cost=new Map(),previous=[];
    const summary=strips.map(s=>({id:s.id,layer:s.layer,length:Math.max(s.w,s.h)*deck.lambda,
      width:Math.min(s.w,s.h)*deck.lambda,weight:s.w*s.h*deck.lambda**2*deck.carea+2*(s.w+s.h)*deck.lambda*deck.cfringe,resistance:0}));
    const cap=result.caps?.[net]||0;
    if(strips.length>600)throw Error("Choose a net with at most 600 conductor rectangles for path tracing.");
    function addPoint(i,xy){
      const s=strips[i],long=s.w>=s.h?0:1,pos=xy[long],bucket=points[i];
      if(!bucket.has(pos)){bucket.set(pos,edges.length);edges.push([]);}return bucket.get(pos);
    }
    function link(a,b,r,id){if(a===b)return;edges[a].push([b,r,id]);edges[b].push([a,r,id]);}
    function ends(s){return s.w>=s.h?[[s.x,s.y+s.h/2],[s.x+s.w,s.y+s.h/2]]:[[s.x+s.w/2,s.y],[s.x+s.w/2,s.y+s.h]];}
    strips.forEach((s,i)=>{
      if(String(s.port||"").toUpperCase()===net)for(const xy of ends(s))receivers.push(addPoint(i,xy));
      for(let j=0;j<i;j++)if(s.layer===strips[j].layer){const xy=intersection(s,strips[j]);if(xy)link(addPoint(i,xy),addPoint(j,xy),0,null);}
    });
    const diffusion=(result.diffusion||[]).filter(d=>d.net===net).flatMap(d=>d.tiles);
    for(const cut of all.filter(s=>s.layer==="contact"||/^via[1-5]$/.test(s.layer))){
      const isContact=cut.layer==="contact",v=Number(cut.layer.slice(3)),metal=n=>n===1?"metal":"metal"+n;
      const landing=isContact?["poly","metal"]:[metal(v),metal(v+1)],nodes=[[],[]];
      strips.forEach((s,i)=>{const k=landing.indexOf(s.layer);if(k<0)return;const xy=intersection(s,cut);if(xy)nodes[k].push(addPoint(i,xy));});
      for(const a of nodes[0])for(const b of nodes[1])link(a,b,isContact?3:1,cut.id);
      if(isContact&&diffusion.some(s=>intersection(s,cut)))drivers.push(...nodes[1]);
    }
    for(let i=0;i<strips.length;i++){
      const nodes=[...points[i]].sort((a,b)=>a[0]-b[0]),s=strips[i],r=sheets[s.layer]/Math.min(s.w,s.h);
      for(let j=1;j<nodes.length;j++)link(nodes[j-1][1],nodes[j][1],r*(nodes[j][0]-nodes[j-1][0]),s.id);
    }
    // Dijkstra from all driver landings. Network size normally stays below a
    // few dozen nodes; the heap keeps dense, edited layouts interactive.
    const heap=[];
    function push(node,d){let k=heap.length;heap.push(null);while(k){const p=(k-1)>>1;if(heap[p][1]<=d)break;heap[k]=heap[p];k=p;}heap[k]=[node,d];}
    function pop(){const item=heap[0],last=heap.pop();if(heap.length){let k=0;while(k*2+1<heap.length){let c=k*2+1;if(c+1<heap.length&&heap[c+1][1]<heap[c][1])c++;if(heap[c][1]>=last[1])break;heap[k]=heap[c];k=c;}heap[k]=last;}return item;}
    for(const a of drivers){cost.set(a,3);push(a,3);}
    while(heap.length){const [a,d]=pop();if(cost.get(a)!==d)continue;for(const [b,r,id] of edges[a]){const next=d+r;if(next<(cost.get(b)??Infinity)){cost.set(b,next);previous[b]=[a,r,id];push(b,next);}}}
    const target=receivers.filter(x=>cost.has(x)).sort((a,b)=>cost.get(b)-cost.get(a))[0];
    const byId=new Map(summary.map(s=>[s.id,s]));
    for(let at=target;previous[at];){const [parent,r,id]=previous[at];if(byId.has(id))byId.get(id).resistance+=r;at=parent;}
    return {cap,resistance:cost.get(target)??null,summary};
  }
  function simulate(ctx,input,output,load,ideal=false){
    const {cell,result,deck}=ctx;
    const base=ideal?{...result,caps:{}}:result;
    const model=root.AnalogLab.prepare({cell,result:base,deck});
    if(model.names.length>42||model.devices.length>160)throw Error("Choose a smaller cell for waveform comparison (40 signal nodes and 160 transistors).");
    const wire=ideal?{cap:0,resistance:0,summary:[]}:geometry(cell,result,deck,output);
    if(!model.index.has(output)||!model.index.has(input)||input===output)throw Error("Select separate input and output nodes.");
    const cfg={...root.AnalogLab.defaults(model),input,output,load};
    delete cfg.other[output];
    if(wire.resistance>0){
      const index=model.index.get(output),sense=model.names.length;
      model.names.push("@probe");model.index.set("@probe",sense);
      model.capacitance[index]-=wire.cap/2;model.capacitance.push(wire.cap/2);
      model.passives.push({type:"R",a:index,b:sense,value:wire.resistance});
      cfg.output="@probe";
    }
    const wave=root.AnalogLab.transient(model,cfg);
    return {wire,points:wave.points,metric:wave.metric,period:cfg.period,supply:model.supply,input,output,load};
  }
  function identity(ctx){
    const topology=ctx.result.devices.map(d=>[d.type,d.gate,d.drain,d.source,d.body].join("/")).sort();
    const circuit=ctx.designKey??[ctx.cell.name,topology,[...(ctx.result.passives||[])].map(d=>[d.type,d.p,d.n])];
    const d=ctx.deck;
    return JSON.stringify([circuit,d.id,d.name,d.lambda,d.vdd,d.vtn,d.vtp,d.kpn,d.kpp,d.carea,d.cfringe,d.cj,d.cjsw,d.cgso,d.cgdo,d.tox,d.clm,d.gamma]);
  }
  function remember(map,key,value,max=24){map.delete(key);map.set(key,value);if(map.size>max)map.delete(map.keys().next().value);}
  function rank(current,before){
    const prior=new Map(before.wire.summary.map(s=>[s.id,s]));
    return current.wire.summary.map(s=>{const b=prior.get(s.id);
      return {...s,delta:s.weight-(b?.weight||0),deltaR:s.resistance-(b?.resistance||0)};
    }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||Math.abs(b.deltaR)-Math.abs(a.deltaR)||b.weight-a.weight);
  }
  function chart(target,cur,ref,view,frozen){
    const w=700,h=205,l=53,r=w-18,t=14,b=h-39,P=cur.period,V=cur.supply;
    let min=P,max=2*P;
    if(view!=="cycle"){
      const rising=view==="rise";
      function first(points){for(let i=1;i<points.length;i++){const a=points[i-1],c=points[i];if(a.x>=P&&(rising?a.y<V/2&&c.y>=V/2:a.y>V/2&&c.y<=V/2))return c.x;}return null;}
      const ts=[first(ref.points),first(cur.points)].filter(v=>v!==null);
      if(ts.length){min=Math.max(P,Math.min(...ts)-.09*P);max=Math.min(2*P,Math.max(...ts)+.09*P);}
    }
    const px=x=>l+(x-min)/(max-min)*(r-l),py=y=>b-y/V*(b-t);
    const labels=[],grid=[];
    for(let i=0;i<=4;i++){
      const x=l+(r-l)*i/4,y=t+(b-t)*i/4;
      grid.push('M'+x+' '+t+' V'+b+' M'+l+' '+y+' H'+r);
      labels.push('<text x="'+x+'" y="'+(b+18)+'" text-anchor="middle">'+f(min+(max-min)*i/4,3)+'</text>',
        '<text x="'+(l-8)+'" y="'+(y+4)+'" text-anchor="end">'+f(V*(1-i/4),2)+'</text>');
    }
    function line(points,key,kind){
      const seg=[];
      for(let i=0;i<points.length;i++){const p=points[i];if(p.x<min&&points[i+1]?.x<min||p.x>max&&points[i-1]?.x>max)continue;seg.push((seg.length?"L":"M")+f(px(p.x),2)+" "+f(py(p[key]),2));}
      return '<path class="'+kind+'" clip-path="url(#'+target.id+'-clip)" d="'+seg.join(" ")+'"/>';
    }
    target.innerHTML='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Output waveforms before and after interconnect extraction. Volts versus nanoseconds."><defs><clipPath id="'+target.id+'-clip"><rect x="'+l+'" y="'+t+'" width="'+(r-l)+'" height="'+(b-t)+'"/></clipPath></defs><path class="rc-grid" d="'+grid.join(" ")+'"/>'+labels.join("")+'<text x="'+l+'" y="11">V</text><text x="'+((l+r)/2)+'" y="'+(h-2)+'" text-anchor="middle">Time (ns)</text>'+line(cur.points,"vin","rc-stimulus")+line(cur.points,"y","rc-current")+line(ref.points,"y","rc-baseline")+'</svg>'+
      '<div class="rc-legend"><span class="rc-key-current">Current layout</span><span class="rc-key-before">'+(frozen?"Frozen layout":"Ideal interconnect")+'</span><span class="rc-key-input">Input</span></div>';
  }
  let sequence=0;
  function mount(host,ctx){
    const id=identity(ctx),options=preferences.get(id)||{};
    const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
    const shell=el("section",undefined,"rc-workbench");host.replaceChildren(shell);
    shell.append(el("h2","Before and after layout"));
    const msg=el("p","","rc-message");msg.setAttribute("role","status");
    let model;
    try{model=root.AnalogLab.prepare(ctx);}catch(e){msg.textContent=e.message;shell.append(msg);return ()=>host.replaceChildren();}
    const defaults=root.AnalogLab.defaults(model),inputs=model.inputNames.length?model.inputNames:model.ports;
    const outputs=model.ports.filter(n=>n!==options.input&&n!==(options.input||defaults.input));
    if(!inputs.length||!outputs.length){msg.textContent="Open a CMOS inverter or another cell with a drive port and a separate output to compare waveforms.";shell.append(msg);return ()=>host.replaceChildren();}
    const controls=el("div",undefined,"rc-controls");shell.append(controls);
    function select(title,choices,value){
      const field=el("label",title),s=el("select");s.setAttribute("aria-label",title);
      for(const [val,text] of choices)s.add(new Option(text,val));s.value=choices.some(c=>c[0]===value)?value:choices[0][0];field.append(s);controls.append(field);return s;
    }
    const input=select("Drive",inputs.map(n=>[n,n]),options.input||defaults.input);
    const output=select("Probe",model.ports.map(n=>[n,n]),options.output||defaults.output||outputs[0]);
    const load=select("External load",["1","10","50","100"].map(v=>[v,v+" fF"]),options.load||"10");
    const zoom=select("Plot window",[["fall","Falling edge"],["rise","Rising edge"],["cycle","Full cycle"]],options.zoom||"fall");
    const actions=el("div",undefined,"rc-actions"),save=el("button","Freeze current layout"),reset=el("button","Use ideal interconnect");
    save.type=reset.type="button";save.className="primary";actions.append(save,reset);shell.append(actions,msg);
    const fig=el("figure",undefined,"rc-chart");fig.id="route-comparison-"+(++sequence);const details=el("div",undefined,"rc-detail");shell.append(fig,details);
    let current=null,before=null,snap="",rows=[];
    function failure(message){current=null;before=null;rows=[];fig.replaceChildren();details.replaceChildren();save.disabled=true;reset.disabled=!baselines.has(snap);msg.textContent=message;}
    function render(){
      const frozen=baselines.has(snap);chart(fig,current,before,zoom.value,frozen);
      msg.textContent=frozen?"Comparing with the layout frozen for this probe and load.":"Comparing extracted masks with the same devices and ideal wiring.";
      reset.disabled=!frozen;save.disabled=false;
      const c=current,beforeWire=before.wire,delta=(n,unit,dp=2)=>Number.isFinite(n)?(n>0?"+":"")+f(n,dp)+" "+unit:"—";
      rows=rank(c,before);
      details.innerHTML='<table aria-label="Measured differences"><thead><tr><th>Measurement</th><th>Before</th><th>Current</th><th>Change</th></tr></thead><tbody>'+
        [["Falling delay",before.metric.tphl,c.metric.tphl],["Rising delay",before.metric.tplh,c.metric.tplh]].map(([title,old,v])=>'<tr><th>'+(rows.length&&ctx.onLocate&&Number.isFinite(v)?'<button data-rc-delay title="Locate the leading conductor">'+title+'</button>':title)+'</th><td>'+ps(old)+'</td><td>'+ps(v)+'</td><td>'+delta(Number.isFinite(v)&&Number.isFinite(old)?(v-old)*1000:null,"ps")+'</td></tr>').join("")+
        [["Wire capacitance",beforeWire.cap,c.wire.cap,"fF",4],["Driver-to-pad R",beforeWire.resistance,c.wire.resistance,"Ω",3]].map(([title,old,v,unit,d])=>'<tr><th>'+title+'</th><td>'+f(old,d)+' '+unit+'</td><td>'+f(v,d)+' '+unit+'</td><td>'+delta(Number.isFinite(old)&&Number.isFinite(v)?v-old:null,unit,d)+'</td></tr>').join("")+'</tbody></table>';
      if(rows.length){
        const caption=el("h3","Contributors on "+output.value);details.append(caption);const list=el("div",undefined,"rc-segments");
        rows.slice(0,4).forEach((row,i)=>{const btn=el("button",label(row.layer)+" · "+f(row.length)+" × "+f(row.width)+" µm");btn.type="button";btn.dataset.rcSegment=i;btn.disabled=!ctx.onLocate;btn.title="Locate "+row.id+" in layout";list.append(btn);});details.append(list);
      }
      const guide=el("p","Freeze the current layout, click a conductor to locate it, then extend its long dimension in Shape properties. Reopen this comparison to see the change.","rc-tip");details.append(guide);
      const modelInfo=el("details"),summary=el("summary","Measurement model");modelInfo.append(summary,el("p","Both runs use the same MOS model, pulse, bias and external load. Ideal wiring removes routing capacitance and resistance. Junction and gate loading remain. Wire capacitance uses the union of drawn geometry. A π model divides the probed net’s wire capacitance between its driver and pad."),el("p","Path resistance uses strip length over width along the lowest-resistance connection from a contacted diffusion to a labelled output edge. Teaching sheet resistances are 0.10, 0.08, 0.07, 0.06, 0.05 and 0.04 Ω/□ on M1–M6 and 15 Ω/□ on poly. Contacts add 3 Ω and vias add 1 Ω. A missing path uses capacitance alone. Contributors are ranked by change in estimated rectangle capacitance, then path resistance. Overlapping rectangles share capacitance in the circuit extraction."));details.append(modelInfo);
    }
    function run(){
      Object.assign(options,{input:input.value,output:output.value,load:load.value,zoom:zoom.value});remember(preferences,id,options);
      snap=JSON.stringify([id,input.value,output.value,load.value]);
      try{
        current=simulate(ctx,input.value,output.value,+load.value);
        before=baselines.get(snap)||simulate(ctx,input.value,output.value,+load.value,true);render();
      }catch(e){failure(e.message);}
    }
    input.onchange=()=>{if(input.value===output.value)output.value=model.ports.find(n=>n!==input.value)||"";run();};
    output.onchange=load.onchange=run;zoom.onchange=()=>{options.zoom=zoom.value;if(current&&before)render();};
    save.onclick=()=>{if(!current)return;remember(baselines,snap,current);before=current;render();};
    reset.onclick=()=>{baselines.delete(snap);run();};
    details.onclick=e=>{const b=e.target.closest("button");if(!b)return;const i=b.hasAttribute("data-rc-delay")?0:Number(b.dataset.rcSegment),row=rows[i];if(row)ctx.onLocate?.(row.id,output.value);};
    run();return ()=>host.replaceChildren();
  }
  root.RouteCompare={mount,geometry,simulate};
  if(typeof module!=="undefined")module.exports=root.RouteCompare;
})(typeof window==="undefined"?globalThis:window);
