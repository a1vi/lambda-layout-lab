/* Browser-local nodal analysis of extracted CMOS devices. Units: V, µA, ns, fF. */
(function analogModule(root) {
  "use strict";
  const limit=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const finite=(n,fallback)=>Number.isFinite(Number(n))?Number(n):fallback;
  const uniq=values=>Array.from(new Set(values));
  const name=key=>String(key).toUpperCase()==="0"?"GND":String(key).toUpperCase();
  const rail=n=>n==="VDD"||n==="GND";
  const EPS=1e-8; // Numerical shunt in µS. Undriven DC nodes are explicitly identified.
  function prepare({result,deck={},cell={}}) {
    if(!result?.devices?.length&&!result?.passives?.length)throw Error("Draw a transistor or open a device PCell before running an analysis.");
    const supply=finite(deck.vdd,1.8), lambda=finite(deck.lambda,.1);
    if(!(supply>0 && lambda>0))throw Error("The process deck needs a positive supply and grid scale.");
    const raw=result.devices;
    const names=uniq(["VDD","GND",...raw.flatMap(d=>[d.gate,d.drain,d.source,d.body].map(name)),...(result.nets||[]).map(name)]);
    const index=new Map(names.map((n,i)=>[n,i]));
    const passives=(result.passives||[]).map(e=>({type:e.type,a:index.get(name(e.p)),b:index.get(name(e.n)),value:e.value}));
    const devices=raw.map(d=>{
      const p=d.type==="PMOS", threshold=Math.abs(finite(p?deck.vtp:deck.vtn,.45));
      return {id:d.id,type:d.type,p,pol:p?-1:1,threshold,
        beta:finite(p?deck.kpp:deck.kpn,p?50:100)*d.w/d.l,
        clm:Math.max(0,finite(deck.clm,.035)),gamma:Math.max(0,finite(deck.gamma,0)),
        g:index.get(name(d.gate)),d:index.get(name(d.drain)),s:index.get(name(d.source)),b:index.get(name(d.body))};
    });
    const capacitance=names.map(n=>Math.max(.001,finite(result.caps?.[n],0)+finite(result.junctionCaps?.[n],0)));
    // Lump gate oxide and overlap loading at the driving node. The educational
    // solver uses a diagonal capacitance matrix rather than a charge-sharing model.
    const oxide=34.53/Math.max(.1,finite(deck.tox,5)); // fF per square micron
    for(const d of raw){
      const width=d.w*lambda,length=d.l*lambda;
      capacitance[index.get(name(d.gate))]+=width*length*oxide+
        width*(finite(deck.cgso,0)+finite(deck.cgdo,0));
    }
    const ports=uniq((cell.shapes||[]).map(s=>s.port).filter(Boolean).map(name)).filter(n=>index.has(n)&&!rail(n));
    if(!ports.length)ports.push(...names.filter(n=>!rail(n)&&!/^[NX]\d+$/.test(n)));
    const drainNames=new Set(raw.flatMap(d=>[name(d.drain),name(d.source)]));
    const inputNames=ports.filter(n=>!drainNames.has(n)||/^(IN(?:PUT)?\d*|DIN|DATA|[ABC])$/.test(n));
    const outputNames=ports.filter(n=>!inputNames.includes(n));
    return {supply,lambda,names,index,devices,passives,capacitance,ports,inputNames,outputNames};
  }
  // Orient each channel according to its terminal voltages. Analytic derivatives
  // include gm, gds and an optional square-root substrate-bias correction.
  function channel(m,v){
    let d=m.d,s=m.s;
    if(m.pol*(v[d]-v[s])<0)[d,s]=[s,d];
    const u=m.pol*(v[d]-v[s]), vsb=Math.max(0,m.pol*(v[s]-v[m.b]));
    const vto=m.threshold+m.gamma*(Math.sqrt(.7+vsb)-Math.sqrt(.7));
    const ov=m.pol*(v[m.g]-v[s])-vto;
    if(ov<=0)return {d,s,i:0,gm:0,gd:0,gb:0,region:"Cutoff"};
    const tri=u<ov;
    const base=m.beta*(tri ? ov*u-.5*u*u : .5*ov*ov);
    const factor=1+m.clm*u, gm=m.beta*(tri?u:ov)*factor;
    return {d,s,i:m.pol*base*factor,gm,gd:(tri?m.beta*(ov-u)*factor:0)+base*m.clm,
      gb:vsb>0?gm*m.gamma/(2*Math.sqrt(.7+vsb)):0, region:tri?"Triode":"Saturation"};
  }
  function linear(A,b){
    const n=b.length;
    for(let k=0;k<n;k++){
      let pivot=k;for(let i=k+1;i<n;i++)if(Math.abs(A[i][k])>Math.abs(A[pivot][k]))pivot=i;
      if(Math.abs(A[pivot][k])<1e-18)return null;
      [A[k],A[pivot]]=[A[pivot],A[k]];[b[k],b[pivot]]=[b[pivot],b[k]];
      for(let i=k+1;i<n;i++){const f=A[i][k]/A[k][k];if(!f)continue;
        for(let j=k+1;j<n;j++)A[i][j]-=f*A[k][j];b[i]-=f*b[k];}
    }
    for(let i=n-1;i>=0;i--){for(let j=i+1;j<n;j++)b[i]-=A[i][j]*b[j];b[i]/=A[i][i];}
    return b;
  }
  function runPoint(model,pins={},previous=null,dt=0,extraLoad=null) {
    const {names,index,supply,devices}=model;
    const fixed=new Map([[0,supply],[1,0]]);
    for(const [key,value] of Object.entries(pins))if(index.has(key)&&!rail(key))fixed.set(index.get(key),limit(value,0,supply));
    const unknown=names.map((_,i)=>i).filter(i=>!fixed.has(i)), row=new Map(unknown.map((v,i)=>[v,i]));
    if(unknown.length>80)throw Error("Select a smaller cell for analog analysis. This dense solver supports 80 free nodes.");
    const v=previous?previous.slice():names.map(()=>supply*.5);
    for(const [k,val] of fixed)v[k]=val;
    const branches=(model.passives||[]).map(e=>({...e,g:e.type==="R"?1e6/e.value:dt?e.value/dt:0,offset:e.type==="C"&&previous?previous[e.a]-previous[e.b]:0}));
    const branchI=e=>e.g*(v[e.a]-v[e.b]-e.offset);
    function residual(jac){
      const f=unknown.map(()=>0), A=jac?unknown.map(()=>new Float64Array(unknown.length)):null;
      for(const m of devices){
        const c=channel(m,v);
        for(const [node,sign] of [[c.d,1],[c.s,-1]]){
          const i=row.get(node);if(i===undefined)continue;
          f[i]+=sign*c.i;
          if(A)for(const [term,coeff] of [[c.d,c.gd],[c.s,-c.gd-c.gm-c.gb],[m.g,c.gm],[m.b,c.gb]]){
            const j=row.get(term);if(j!==undefined)A[i][j]+=sign*coeff;
          }
        }
      }
      for(const e of branches){
        const current=branchI(e);
        for(const [a,b,sign] of [[e.a,e.b,1],[e.b,e.a,-1]]){
          const i=row.get(a),j=row.get(b);if(i===undefined)continue;
          f[i]+=sign*current;if(A){A[i][i]+=e.g;if(j!==undefined)A[i][j]-=e.g;}
        }
      }
      unknown.forEach((n,i)=>{
        const conductance=dt?(model.capacitance[n]+(extraLoad?.node===n?extraLoad.c:0))/dt:0;
        f[i]+=EPS*v[n]+conductance*(v[n]-(previous?.[n]??v[n]));
        if(A)A[i][i]+=EPS+conductance;
      });
      return {f,A,norm:f.reduce((mx,x)=>Math.max(mx,Math.abs(x)),0)};
    }
    let converged=false;
    for(let it=0;it<65;it++){
      const {f,A,norm}=residual(true);if(norm<1e-7){converged=true;break;}
      const delta=linear(A,f.map(x=>-x));if(!delta)break;
      const original=unknown.map(n=>v[n]);
      let damping=Math.min(1, .45*supply/Math.max(1e-12,...delta.map(Math.abs)));
      for(let trial=0;trial<14;trial++){
        unknown.forEach((n,i)=>v[n]=limit(original[i]+damping*delta[i],0,supply));
        if(residual(false).norm<norm || trial===13)break;
        damping*=.5;
      }
    }
    if(!converged && residual(false).norm>1e-5)throw Error("Operating point did not converge at this bias. Check floating gates, supply connections, and feedback.");
    const states=devices.map(m=>channel(m,v));
    const driven=new Set(fixed.keys());
    for(let k=0;k<names.length;k++){
      const before=driven.size;
      states.forEach(c=>{if(c.region!=="Cutoff" && (driven.has(c.s)||driven.has(c.d))){driven.add(c.s);driven.add(c.d);}});
      for(const e of branches)if(e.g&&(driven.has(e.a)||driven.has(e.b))){driven.add(e.a);driven.add(e.b);}
      if(driven.size===before)break;
    }
    const railCurrent=branches.reduce((sum,e)=>sum+((e.a===0?1:0)-(e.b===0?1:0))*branchI(e),0);
    const idd=states.reduce((sum,c)=>sum+(c.d===0?c.i:0)-(c.s===0?c.i:0),railCurrent);
    return {v,states,driven,idd};
  }
  function defaults(m){
    const choices=m.ports.length?m.ports:m.names.filter(n=>!rail(n));
    const input=m.inputNames.find(n=>["IN","A","DATA","DIN"].includes(n))||m.inputNames[0]||choices[0];
    const output=m.outputNames.find(n=>["OUT","Y","Q","Z"].includes(n))||choices.find(n=>n!==input && m.outputNames.includes(n))||m.names.find(n=>!rail(n)&&n!==input);
    return {input,output,load:10,period:4,bias:0,other:Object.fromEntries(m.inputNames.map(n=>[n,m.supply]))};
  }
  function stimulus(m,cfg,voltage){
    const pins={...cfg.other};
    delete pins[cfg.output];if(cfg.input)pins[cfg.input]=voltage;
    return pins;
  }
  function cross(a,b,level,x0,x1){
    const d=b-a;return d?x0+(x1-x0)*(level-a)/d:x0;
  }
  function measureDC(points,vdd) {
    const metric={vm:null,nml:null,nmh:null,gain:null,peak:Math.max(...points.map(p=>p.i))};
    if(points.some(p=>p.y===null))return metric;
    const slopes=points.map((p,i)=>{const lo=points[Math.max(0,i-1)],hi=points[Math.min(points.length-1,i+1)];return (hi.y-lo.y)/(hi.x-lo.x);});
    metric.gain=Math.max(...slopes.map(Math.abs));
    if(points[0].y<.7*vdd || points.at(-1).y>.3*vdd)return metric;
    const k=points.findIndex((p,i)=>i>0 && p.y<=p.x && points[i-1].y>=points[i-1].x);
    if(k>0){const a=points[k-1],b=points[k];metric.vm=cross(a.y-a.x,b.y-b.x,0,a.x,b.x);}
    const low=slopes.findIndex((n,i)=>i>0 && n<=-1 && slopes[i-1]>-1);
    const high=slopes.findIndex((n,i)=>i>low && i>0 && n>=-1 && slopes[i-1]<-1);
    if(low>0 && high>low){
      const at=i=>{const a=points[i-1],b=points[i],f=(-1-slopes[i-1])/(slopes[i]-slopes[i-1]);return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};};
      const vil=at(low),vih=at(high);metric.nml=vil.x-vih.y;metric.nmh=vil.y-vih.x;
    }
    return metric;
  }
  function sweep(m,cfg){
    const points=[],idx=m.index.get(cfg.output);let prev=null;
    for(let i=0;i<=180;i++){const x=m.supply*i/180,p=runPoint(m,stimulus(m,cfg,x),prev);
      points.push({x,y:p.driven.has(idx)?p.v[idx]:null,i:p.idd});prev=p.v;}
    return {points,metric:measureDC(points,m.supply)};
  }
  function pulse(t,period,supply){
    const x=t/period % 1,edge=.06;
    if(x<.18)return 0;if(x<.18+edge)return supply*(x-.18)/edge;
    if(x<.68)return supply;if(x<.68+edge)return supply*(1-(x-.68)/edge);return 0;
  }
  function crossings(points,key,level,direction) {
    const events=[];for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(a[key]===null||b[key]===null)continue;
      if(direction>0 ? a[key]<level && b[key]>=level : a[key]>level && b[key]<=level)events.push(cross(a[key],b[key],level,a.x,b.x));
    }return events;
  }
  function measureTran(points,m,period,staticPower) {
    const levels=m.supply,metric={tphl:null,tplh:null,tr:null,tf:null,peak:Math.max(...points.map(p=>p.i))};
    for(const direction of [-1,1]){
      const mids=crossings(points,"y",levels*.5,direction);
      const mid=mids.find(t=>t>=period);
      if(mid===undefined)continue;
      const inputs=[...crossings(points,"vin",levels*.5,1),...crossings(points,"vin",levels*.5,-1)].sort((a,b)=>a-b);
      // Associate with the stimulus ramp, including an output that crosses 50% before its input.
      const related=inputs.filter(t=>t<=mid+period*.03 && t>=mid-period*.48).at(-1);
      const starts=crossings(points,"y",levels*(direction>0?.1:.9),direction);
      const ends=crossings(points,"y",levels*(direction>0?.9:.1),direction);
      const start=starts.filter(x=>x<=mid&&x>=mid-period*.5).at(-1),end=ends.find(x=>x>=mid&&x<=mid+period*.5);
      if(related!==undefined)metric[direction>0?"tplh":"tphl"]=mid-related;
      if(start!==undefined&&end!==undefined)metric[direction>0?"tr":"tf"]=end-start;
    }
    let energy=0;for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];if(b.x<=period)continue;
      energy+=(b.x-Math.max(period,a.x))*(a.i+b.i)*.5*levels;
    }
    metric.average=energy/period;metric.dynamic=Math.max(0,metric.average-staticPower);return metric;
  }
  function transient(m,cfg){
    const idx=m.index.get(cfg.output),dt=cfg.period/320;
    const initial=runPoint(m,stimulus(m,cfg,0)),high=runPoint(m,stimulus(m,cfg,m.supply));
    if(!initial.driven.has(idx))throw Error("The output floats at the initial bias. Choose an input bias that establishes its initial voltage.");
    let previous=initial.v;const points=[{x:0,vin:0,y:previous[idx],i:initial.idd}];
    for(let i=1;i<=640;i++){
      const x=dt*i,vin=pulse(x,cfg.period,m.supply),p=runPoint(m,stimulus(m,cfg,vin),previous,dt,{node:idx,c:cfg.load});
      points.push({x,vin,y:p.v[idx],i:p.idd});previous=p.v;
    }
    const staticPower=.5*m.supply*(initial.idd+high.idd);
    return {points,metric:measureTran(points,m,cfg.period,staticPower)};
  }
  function truth(m,cfg){
    const inputs=uniq([...m.inputNames,cfg.input]).filter(n=>n&&n!==cfg.output);
    if(inputs.length>8)throw Error("Choose a cell with at most eight primary inputs for exhaustive truth-table analysis.");
    const outputs=uniq([cfg.output,...m.outputNames]).filter(n=>n&&!inputs.includes(n)),rows=[];
    for(let mask=0;mask<2**inputs.length;mask++){
      const bits=inputs.map((_,i)=>Number(Boolean(mask & 2**(inputs.length-1-i))));
      const pins=Object.fromEntries(inputs.map((n,i)=>[n,bits[i]*m.supply]));
      const op=runPoint(m,pins);const out=outputs.map(n=>{const k=m.index.get(n),v=op.v[k];
        return !op.driven.has(k)?"Z":v<=.3*m.supply?"0":v>=.7*m.supply?"1":"X";});
      rows.push([...bits,...out]);
    }
    return {inputs,outputs,rows};
  }
  const format=(v,digits=3)=>v===null||v===undefined||!Number.isFinite(v)?"—":Number(v.toPrecision(digits)).toString();
  const tLabel=v=>v==null?"—":Math.abs(v)<1?format(v*1000)+" ps":format(v)+" ns";
  const unit=(v,u)=>v==null?"—":format(v)+" "+u;
  function el(tag,text,cls){
    const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
  }
  function table(headers,rows,caption) {
    const shell=el("div",undefined,"al-table-wrap"), t=el("table");
    t.setAttribute("aria-label",caption);const head=t.createTHead().insertRow();
    headers.forEach(h=>{const th=el("th",h);th.scope="col";head.append(th);});
    const body=t.createTBody();for(const row of rows){const tr=body.insertRow();row.forEach(x=>tr.insertCell().textContent=x);}
    shell.append(t);return shell;
  }
  function cardGrid(metrics){
    const grid=el("div",undefined,"al-metrics");for(const [label,value] of metrics){const a=el("div");a.append(el("small",label),el("b",value));grid.append(a);}return grid;
  }
  function svgEl(type,attrs={}){
    const n=document.createElementNS("http://www.w3.org/2000/svg",type);
    Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));return n;
  }
  // Each plotted line keeps its own gaps, including high-impedance sections of a DC sweep.
  function plot(title,xTitle,yTitle,points,series,yMaximum){
    const plotEl=el("figure",undefined,"al-plot"),caption=el("figcaption",title);
    const legend=el("div",undefined,"al-legend");
    series.forEach(s=>{const entry=el("span",s.label);entry.style.setProperty("--pen",s.color);legend.append(entry);});
    const svg=svgEl("svg",{viewBox:"0 0 620 165",role:"img","aria-label":title+". Horizontal axis "+xTitle+". Vertical axis "+yTitle+"."});
    const area={left:53,right:599,top:12,bottom:128},xMax=points.at(-1).x;
    const yMin=Math.min(0,...points.flatMap(p=>series.map(s=>p[s.key]??0)));
    const upper=Math.max(.001,yMaximum);
    const sx=x=>area.left+x/xMax*(area.right-area.left);
    const sy=y=>area.bottom-(y-yMin)/(upper-yMin)*(area.bottom-area.top);
    const label=(text,x,y,anchor)=>{const t=svgEl("text",{x,y,"text-anchor":anchor,fill:"#afbeb1","font-size":11});t.textContent=text;svg.append(t);};
    for(let j=0;j<=4;j++){
      const x=area.left+(area.right-area.left)*j/4,y=area.top+(area.bottom-area.top)*j/4;
      svg.append(svgEl("path",{d:"M "+x+" "+area.top+" V "+area.bottom+" M "+area.left+" "+y+" H "+area.right,stroke:"#304036","stroke-width":.9,fill:"none"}));
      label(format(xMax*j/4),x,area.bottom+15,"middle");label(format(upper-(upper-yMin)*j/4,2),area.left-7,y+4,"end");
    }
    label(xTitle,(area.left+area.right)/2,159,"middle");
    series.forEach(s=>{
      let path="",pen=false;for(const p of points){const value=p[s.key];if(value===null||!Number.isFinite(value)){pen=false;continue;}
        path+=(pen?"L":"M")+sx(p.x).toFixed(2)+" "+sy(value).toFixed(2)+" ";pen=true;}
      svg.append(svgEl("path",{d:path,stroke:s.color,"stroke-width":2.1,fill:"none","stroke-linejoin":"round"}));
    });
    const line=svgEl("line",{x1:area.left,x2:area.left,y1:area.top,y2:area.bottom,stroke:"#e1edd9","stroke-dasharray":"3 3",visibility:"hidden"});
    const cursor=el("output","Move over the plot to inspect samples.","al-cursor");
    const slider=el("input");slider.type="range";slider.min=0;slider.max=points.length-1;slider.value=0;slider.setAttribute("aria-label","Sample cursor for "+title);
    function inspect(i){
      const p=points[i],x=sx(p.x);line.setAttribute("x1",x);line.setAttribute("x2",x);line.setAttribute("visibility","visible");
      cursor.textContent=xTitle+" "+format(p.x)+"  ·  "+series.map(s=>s.label+" "+unit(p[s.key],yTitle)).join("  ·  ");slider.value=i;
    }
    svg.addEventListener("pointermove",e=>{const bounds=svg.getBoundingClientRect();const x=(e.clientX-bounds.left)*620/bounds.width;
      inspect(limit(Math.round((x-area.left)/(area.right-area.left)*(points.length-1)),0,points.length-1));});
    slider.oninput=()=>inspect(Number(slider.value));
    svg.append(line);plotEl.append(caption,legend,svg,slider,cursor);return plotEl;
  }
  const css='.al-lab{color:#e9f1e7;text-align:left;display:grid;gap:14px;min-width:0}.al-lab *{box-sizing:border-box}.al-lab .al-tabs,.al-lab .al-controls,.al-lab .al-bias{display:flex;align-items:flex-end;flex-wrap:wrap;gap:8px}.al-lab .al-tabs{border-bottom:1px solid #374239;padding:0 0 9px}.al-lab button{min-height:32px;font:600 13px/1.3 system-ui;padding:6px 11px;background:#252f27;color:#d5dfd3;border:1px solid #465247;border-radius:5px}.al-lab .al-tabs button[aria-pressed="true"],.al-lab .al-run{background:#c6f58e;border-color:#c6f58e;color:#1c2917}.al-lab label{display:grid;gap:4px;font:13px/1.35 system-ui;color:#b4c1b6;flex:1;min-width:94px;max-width:200px}.al-lab select,.al-lab input[type=number]{color:#e6ece4;background:#141a16;border:1px solid #465248;border-radius:5px;font:14px/1.4 system-ui;width:100%;min-height:33px;padding:5px 8px;appearance:auto}.al-lab .al-body{display:grid;gap:12px}.al-lab p{margin:0;font:13px/1.5 system-ui;color:#b6c5b7}.al-lab .al-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:7px}.al-lab .al-metrics>div,.al-lab .al-plot{background:#141c17;border:1px solid #36463a;border-radius:7px}.al-lab .al-metrics>div{padding:9px 11px}.al-lab .al-metrics small{display:block;color:#aebcad;font:12px/1.4 system-ui}.al-lab .al-metrics b{font:500 17px/1.5 Consolas,monospace}.al-lab .al-plot{margin:0;padding:11px 13px;min-width:0}.al-lab .al-plot figcaption{font:600 14px system-ui}.al-lab .al-legend{display:flex;gap:14px;color:#bccabd;font:12px system-ui;margin:6px 0;flex-wrap:wrap}.al-lab .al-legend span:before{content:"";display:inline-block;width:16px;height:2px;background:var(--pen);vertical-align:middle;margin-right:4px}.al-lab .al-plot svg{width:100%;height:auto;min-height:93px;display:block}.al-lab .al-plot input[type=range]{width:100%;height:10px;accent-color:#b9e88d}.al-lab .al-cursor{font:12px/1.6 Consolas,monospace;color:#b4c5b6;display:block}.al-lab .al-table-wrap{max-height:290px;overflow:auto;border:1px solid #364139;border-radius:6px}.al-lab table{width:100%;border-collapse:collapse;font:13px/1.4 Consolas,monospace;text-align:left}.al-lab th,.al-lab td{padding:7px 9px;border-bottom:1px solid #303b32;white-space:nowrap}.al-lab th{position:sticky;top:0;background:#242e26;color:#cde0c9}.al-lab details{font-size:13px;color:#b6c5b8}.al-lab summary{cursor:pointer}.al-lab details p{padding-top:7px}.al-lab a{color:#c1e7a2}.al-lab .al-error{color:#f3c18a}.al-lab .al-note{color:#a8b6a9;font-size:12px}.al-lab .al-bias label{max-width:135px}.al-lab .al-controls select:focus,.al-lab button:focus-visible{outline:2px solid #c6f58e}';
  function mount(container,context){
    const host=el("div",undefined,"al-lab"),style=el("style",css);
    container.replaceChildren(style,host);
    let m;try{m=prepare(context);}catch(e){host.append(el("p",e.message,"al-error"));return ()=>{};}
    let mode="tran";const cfg=defaults(m);
    const choices=uniq([...m.ports,...m.names.filter(n=>!rail(n))]);
    if(choices.length<2){host.append(el("p","Label a drive terminal and an observable node to run a sweep or pulse."));}
    function setProbe(n){if(!choices.includes(n))return;if(cfg.input===n){const next=choices.find(s=>s!==n);if(!next)return;cfg.input=next;}cfg.output=n;}
    setProbe(context.trace);
    const modes=[["tran",".TRAN"],["dc",".DC"],["op",".OP"],["truth","Truth table"]];
    const tabs=el("div",undefined,"al-tabs"),controls=el("div",undefined,"al-controls"),bias=el("div",undefined,"al-bias");
    const body=el("div",undefined,"al-body");body.setAttribute("aria-live","polite");
    const details=el("details"),summary=el("summary","Model and measurement definitions");
    const scope=el("p","Educational square-law MOS channels use extracted W/L, process thresholds and transconductance, channel-length modulation, lumped nodal capacitance, and ideal voltage sources. The transient solver uses backward Euler. Device heating, distributed interconnect, and BSIM effects are outside this model.");
    const measures=el("p","Delays use 50% crossings. Rise and fall times use 10–90% crossings. Noise margins use the two unity-gain points of a falling transfer curve. Supply current is positive into the circuit. Average dynamic power subtracts the mean of the two static bias powers from the final cycle’s average supply power. A dash indicates an absent measurement, Z a floating DC node, and X an intermediate logic level.");
    const ref=el("a","MOS channel equations");ref.href="https://isn.ucsd.edu/courses/492/slides/week1.pdf";ref.target="_blank";ref.rel="noopener noreferrer";
    const timing=el("a","CMOS timing and noise margins");timing.href="https://ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2005/resources/lec14/";timing.target="_blank";timing.rel="noopener noreferrer";
    details.append(summary,scope,measures,ref,document.createTextNode(" · "),timing);host.append(tabs,controls,bias,body,details);
    function selectField(title,values,current,onchange){
      const lbl=el("label",title),s=el("select");for(const v of values){const o=el("option",v);o.value=v;s.append(o);}s.value=current;
      s.onchange=()=>onchange(s.value);lbl.append(s);return lbl;
    }
    function numberField(title,key,min,max,unitStep="any"){
      const lbl=el("label",title),n=el("input");n.type="number";n.min=min;n.max=max;n.step=unitStep;n.value=cfg[key];
      n.oninput=()=>{cfg[key]=n.value===""?NaN:n.valueAsNumber;};lbl.append(n);return lbl;
    }
    function renderControls(){
      tabs.replaceChildren();controls.replaceChildren();bias.replaceChildren();
      for(const [id,label] of modes){const b=el("button",label);b.type="button";b.setAttribute("aria-pressed",String(id===mode));b.onclick=()=>{mode=id;renderControls();run();};tabs.append(b);}
      controls.append(selectField("Driven node",choices,cfg.input,n=>{
        cfg.input=n;if(n===cfg.output)cfg.output=choices.find(x=>x!==n);renderControls();run();
      }));
      controls.append(selectField("Probe node",choices.filter(n=>n!==cfg.input),cfg.output,n=>{cfg.output=n;context.onTrace?.(n);renderControls();run();}));
      if(mode==="op")controls.append(numberField("Input bias (V)","bias",0,m.supply));
      if(mode==="tran")controls.append(numberField("Output load (fF)","load",0,1000000),numberField("Pulse period (ns)","period",.001,100000));
      const button=el("button","Run analysis","al-run");button.type="button";button.onclick=run;controls.append(button);
      if(mode!=="truth")for(const n of m.inputNames.filter(n=>n!==cfg.input&&n!==cfg.output)){
        const lbl=el("label",n+" bias (V)"),input=el("input");
        input.type="number";input.min=0;input.max=m.supply;input.step="any";input.value=cfg.other[n]??m.supply;
        input.oninput=()=>{cfg.other[n]=input.value===""?NaN:input.valueAsNumber;};lbl.append(input);bias.append(lbl);
      }
    }
    const palette=["#c4ef86","#7ad4ff","#f1ab70"];
    let pending=null;
    // Only small examples run on the UI thread. Larger decks run in a cancellable
    // worker that receives a structured clone of the numerical circuit model.
    function cancelPending(){
      if(!pending)return;
      const job=pending;pending=null;job.worker.terminate();URL.revokeObjectURL(job.url);job.finish(null);
    }
    function analyzeAsync(){
      if(m.devices.length<=16 && m.names.length<=20 && (mode!=="truth"||m.inputNames.length<=5))return Promise.resolve(calculate(m,mode,cfg));
      const source="("+analogModule.toString()+")(self);self.onmessage=e=>{try{const {model,mode,cfg}=e.data;self.postMessage({result:self.AnalogLab.calculate(model,mode,cfg)});}catch(err){self.postMessage({error:err.message});}}";
      const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
      let worker;try{worker=new Worker(url);}catch{URL.revokeObjectURL(url);throw Error("This browser blocked the local analysis worker. Open a smaller cell or enable browser workers.");}
      return new Promise((resolve,reject)=>{
        pending={worker,url,finish:resolve};
        const finish=(error,data)=>{if(pending?.worker!==worker)return;pending=null;worker.terminate();URL.revokeObjectURL(url);if(error)reject(Error(error));else resolve(data);};
        worker.onmessage=e=>finish(e.data.error,e.data.result);
        worker.onerror=()=>finish("The browser could not start the large-circuit analysis worker. Try a smaller cell.");
        worker.postMessage({model:m,mode,cfg});
      });
    }
    async function run(){
      cancelPending();
      body.replaceChildren();
      try{
        if(!cfg.input||!cfg.output||cfg.input===cfg.output)throw Error("Choose distinct drive and probe nodes.");
        if(context.result.issues?.some(i=>/shorted ports|disconnected islands share port/i.test(i.msg)))throw Error("Resolve conflicting port names in Design checks before running analysis.");
        if(mode!=="truth" && Object.entries(cfg.other).some(([n,v])=>n!==cfg.input&&n!==cfg.output&&(!Number.isFinite(v)||v<0||v>m.supply)))throw Error("Set each terminal bias between 0 V and the supply voltage.");
        if(mode==="op" && !(cfg.bias>=0&&cfg.bias<=m.supply))throw Error("Set the input bias between 0 V and "+m.supply+" V.");
        if(mode==="tran" && !(cfg.period>=.001&&cfg.period<=100000&&cfg.load>=0&&cfg.load<=1000000))throw Error("Use a positive pulse period (0.001–100000 ns) and a load between 0 and 1000000 fF.");
        body.append(el("p","Solving extracted circuit…"));const answer=await analyzeAsync();if(answer===null)return;body.replaceChildren();
        if(mode==="op"){
          const op=answer,idx=m.index.get(cfg.output);
          body.append(cardGrid([[cfg.output,op.driven.has(idx)?unit(op.v[idx],"V"):"Z"],["Supply current",unit(op.idd,"µA")],["Supply power",unit(op.idd*m.supply,"µW")]]),
            table(["Device","Model","Region","ID (µA)"],m.devices.map((d,i)=>[d.id,d.type,op.states[i].region,format((op.states[i].d===d.d?1:-1)*op.states[i].i)]),"Device operating regions and signed drain currents"),
            table(["Node","Voltage (V)"],m.names.map((n,i)=>[n,op.driven.has(i)?format(op.v[i]):"Z"]),"Node operating point")); 
        }else if(mode==="truth"){
          const r=answer;body.append(table([...r.inputs,...r.outputs],r.rows,"Analog-derived truth table"),el("p","Logic thresholds are 30% and 70% of the supply. The table sweeps all primary input combinations.","al-note"));
        }else if(mode==="dc"){
          const {points,metric}=answer;body.append(cardGrid([["Switching point Vᴍ",unit(metric.vm,"V")],["Noise margin low",unit(metric.nml,"V")],["Noise margin high",unit(metric.nmh,"V")],["Peak |gain|",unit(metric.gain,"V/V")],["Peak crowbar Iᴅᴅ",unit(metric.peak,"µA")]]),
            plot("Voltage transfer",cfg.input+" (V)","V",points,[{key:"y",label:cfg.output,color:palette[1]}],m.supply),
            plot("DC supply current",cfg.input+" (V)","µA",points,[{key:"i",label:"Iᴅᴅ",color:palette[2]}],metric.peak*1.05));
        }else{
          const {points,metric}=answer;
          body.append(cardGrid([["Delay tPHL",tLabel(metric.tphl)],["Delay tPLH",tLabel(metric.tplh)],["Rise time tᵣ",tLabel(metric.tr)],["Fall time tꜰ",tLabel(metric.tf)],["Dynamic power",unit(metric.dynamic,"µW")],["Average VDD·IDD",unit(metric.average,"µW")]]),
            plot("Oscilloscope","Time (ns)","V",points,[{key:"vin",label:cfg.input,color:palette[0]},{key:"y",label:cfg.output,color:palette[1]}],m.supply),
            plot("Supply current","Time (ns)","µA",points,[{key:"i",label:"Iᴅᴅ",color:palette[2]}],metric.peak*1.05));
        }
      }catch(e){body.replaceChildren(el("p",e.message||"Analysis could not complete.","al-error"));}
    }
    renderControls();run();
    const off=context.watchTrace?.(n=>{if(n&&n!==cfg.output&&choices.includes(n)){setProbe(n);renderControls();run();}});return ()=>{off?.();cancelPending();container.replaceChildren();};
  }
  function calculate(m,mode,cfg){
    if(mode==="op")return runPoint(m,stimulus(m,cfg,cfg.bias));
    if(mode==="truth")return truth(m,cfg);
    if(mode==="dc")return sweep(m,cfg);
    return transient(m,cfg);
  }
  root.AnalogLab={mount,prepare,defaults,runPoint,sweep,transient,truth,calculate};
  if(typeof module!=="undefined")module.exports=root.AnalogLab;
})(typeof window==="undefined"?globalThis:window);
