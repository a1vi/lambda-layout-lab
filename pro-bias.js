/* DC test fixtures driven by the MOS network extracted from the mask database. */
(function(root){
  "use strict";
  function current(point,index){return Math.abs(point.states.reduce((a,c)=>a+(c.d===index?c.i:0)-(c.s===index?c.i:0),0));}
  function solveBias(fn,lo,hi,target){
    const a=fn(lo)-target,b=fn(hi)-target;if(a*b>0)throw Error("The requested current is outside this circuit’s bias range. Reduce the bias current or check the layout.");
    for(let i=0;i<32;i++){const mid=(lo+hi)/2;if((fn(mid)-target)*(a<0?-1:1)>0)lo=mid;else hi=mid;}return (lo+hi)/2;
  }
  function characterize({cell,result,deck},cfg){
    const model=root.AnalogLab.prepare({cell,result,deck}),supply=deck.vdd,isP=cell.designParams?.type==="PMOS";
    const ref=root.AnalogLab.runPoint, idx=key=>{if(!model.index.has(key))throw Error("Missing extracted port "+key+". Inspect the layout connections.");return model.index.get(key);};
    if(result.issues.some(v=>/shorted ports|disconnected islands share/i.test(v.msg)))throw Error("Resolve conflicting port labels before applying the bias fixture.");
    const target=cfg.current,vs=n=>isP?supply-n:n,points=[];
    if(cell.designKind==="mirror"){
      const ri=idx("IREF"),oi=idx("IOUT");const refAt=v=>current(ref(model,{IREF:vs(v),IOUT:vs(v)}),ri);
      const gate=solveBias(refAt,0,supply,target);
      const measure=v=>current(ref(model,{IREF:vs(gate),IOUT:v}),oi);
      for(let j=0;j<=60;j++){const v=supply*j/60;points.push([v,measure(v)]);}
      const out=measure(supply*cfg.probe/100);return {points,xlabel:"Output voltage (V)",ylabel:"Branch current (µA)",series:["Output"],x:supply*cfg.probe/100,
        metrics:[["Reference bias",vs(gate),"V"],["Output current",out,"µA"],["Current ratio",out/target,"×"]]};
    }
    const p=idx("OUTP"),n=idx("OUTN");idx("TAIL");idx("INP");idx("INN");
    const vcm=vs(supply*.65),span=supply*.24;
    function at(vdiff){const pins={INP:vcm+vdiff/2,INN:vcm-vdiff/2,OUTP:vs(supply*.9),OUTN:vs(supply*.9)};
      const calc=v=>ref(model,{...pins,TAIL:vs(v)}),total=v=>{const r=calc(v);return current(r,p)+current(r,n);};
      const tail=solveBias(total,0,supply,target),r=calc(tail);return [current(r,p),current(r,n),vs(tail)];}
    for(let j=0;j<=60;j++){const v=(j/30-1)*span;points.push([v,...at(v).slice(0,2)]);}
    const x=(cfg.probe/50-1)*span,[ip,im,t]=at(x);return {points,xlabel:"Differential input (V)",ylabel:"Branch current (µA)",series:["OUTP","OUTN"],x,metrics:[["OUTP branch",ip,"µA"],["OUTN branch",im,"µA"],["Tail voltage",t,"V"]]};
  }
  function mount(host,ctx){
    const isMirror=ctx.cell.designKind==="mirror",wrapper=document.createElement("section");
    wrapper.className="biasbench";host.replaceChildren(wrapper);
    wrapper.innerHTML='<div class="bench-controls"><h2>DC bias fixture</h2><p></p><label>Bias current (µA)<input type="number" min="0.1" max="500" step="0.1" value="20"></label><label class="bench-sweep"><span></span><input type="range" min="0" max="100" step="1" value="50"></label></div><div class="bench-data" aria-live="polite"></div>';
    wrapper.querySelector("p").textContent=isMirror?"Force a reference current and sweep the output voltage to measure how closely the mirrored current follows it.":"Apply a fixed tail current and sweep the differential input to see current steer between the two branches.";
    const [amplitude,probe]=wrapper.querySelectorAll("input"),out=wrapper.querySelector(".bench-data");let frame=0;
    function render(){try{
      const value=Number(amplitude.value);if(!Number.isFinite(value)||value<=0||value>500)throw Error("Choose a bias current between 0.1 and 500 µA.");
      const r=characterize(ctx,{current:value,probe:Number(probe.value)}),lo=r.points[0][0],hi=r.points.at(-1)[0],top=Math.max(value,...r.points.flatMap(row=>row.slice(1)))*1.12;
      const X=x=>60+520*(x-lo)/(hi-lo),Y=y=>205-160*y/top;
      wrapper.querySelector(".bench-sweep span").textContent=(isMirror?"Output bias":"Differential input")+" · "+r.x.toFixed(3)+" V";
      let svg='<svg role="img" aria-label="Extracted DC current sweep" viewBox="0 0 620 250" class="biasplot">';
      for(let i=0;i<=4;i++){const y=Y(top*i/4),x=X(lo+(hi-lo)*i/4);svg+='<path d="M60 '+y+' H580 M'+x+' 45 V205" stroke="#303c49" fill="none"/><text x="52" y="'+(y+4)+'" text-anchor="end">'+(top*i/4).toFixed(1)+'</text><text x="'+x+'" y="224" text-anchor="middle">'+(lo+(hi-lo)*i/4).toFixed(2)+'</text>';}
      r.series.forEach((s,i)=>{const points=r.points.map(v=>X(v[0]).toFixed(2)+','+Y(v[i+1]).toFixed(2)).join(" ");svg+='<polyline fill="none" stroke="'+["#87c8ff","#d7af72"][i]+'" stroke-width="2.5" points="'+points+'"/>';});
      svg+='<path d="M'+X(r.x)+' 41 V206" stroke="#c9dec5" stroke-dasharray="4 3"/><text x="60" y="23">'+r.ylabel+'</text><text x="320" y="245" text-anchor="middle">'+r.xlabel+'</text></svg>';
      out.innerHTML='<div class="bench-metrics">'+r.metrics.map(([k,v,u])=>'<div><span>'+k+'</span><strong>'+Number(v.toPrecision(4))+' <small>'+u+'</small></strong></div>').join("")+'</div><div class="plotlegend">'+r.series.map((s,i)=>'<span style="--signal:'+["#87c8ff","#d7af72"][i]+'">'+s+'</span>').join("")+'</div>'+svg+'<p class="modelnote">Extracted W/L · Level 1 MOS model · ideal external bias sources</p>';
    }catch(err){out.replaceChildren();const p=document.createElement("p");p.textContent=err.message;out.append(p);}}
    function request(){cancelAnimationFrame(frame);frame=requestAnimationFrame(render);}
    amplitude.addEventListener("change",request);probe.addEventListener("input",request);render();
    return ()=>cancelAnimationFrame(frame);
  }
  root.BiasBench={characterize,mount};
})(typeof window==="undefined"?globalThis:window);

