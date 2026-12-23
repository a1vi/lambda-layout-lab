(function(root){
  "use strict";
  const fmt=n=>Number(n.toPrecision(4));
  function frequency(n){const units=[[1e12,"THz"],[1e9,"GHz"],[1e6,"MHz"],[1e3,"kHz"],[1,"Hz"]];const [scale,unit]=units.find(([s])=>n>=s)||units.at(-1);return fmt(n/scale)+" "+unit;}
  function read(result){
    const r=result.passives?.filter(p=>p.type==="R"),c=result.passives?.filter(p=>p.type==="C");
    if(result.devices.length||r?.length!==1||c?.length!==1)return null;
    const ground=n=>["GND","VSS","0"].includes(n);
    const cap=c[0],res=r[0],out=ground(cap.p)?cap.n:ground(cap.n)?cap.p:null;
    if(!out||![res.p,res.n].includes(out)||ground(res.p)||ground(res.n))return null;
    return {input:res.p===out?res.n:res.p,output:out,r:res.value,c:cap.value,fc:1/(2*Math.PI*res.value*cap.value*1e-15)};
  }
  function mount(host,opts){
    const current=read(opts.result);
    host.innerHTML='<section class="filter-lab"><header><h2>RC filter response</h2><p data-caption></p></header><div data-filter></div></section>';
    const caption=host.querySelector("[data-caption]"),main=host.querySelector("[data-filter]");
    if(!current){caption.textContent="Connect a series resistor from input to output and a MOM capacitor from output to ground.";const b=document.createElement("button");b.textContent="Open RC filter in schematic editor";b.onclick=opts.openFilter;main.append(b);return ()=>{};}
    caption.textContent=current.input+" to "+current.output+" · first-order small-signal response from the extracted poly resistor and MOM capacitor.";
    main.innerHTML='<div class="filter-values"><span>Resistance <b data-r></b></span><span>Capacitance <b data-c></b></span><span>−3 dB cutoff <b data-fc></b></span></div><svg viewBox="0 0 640 205" role="img" aria-label="Magnitude in decibels versus frequency on a logarithmic scale"></svg><div class="filter-tune" hidden><label>MOM finger pairs <input type="range" min="1" max="32" step="1"><output></output></label><button type="button">Apply finger count to layout</button></div><p role="status" data-status></p>';
    const find=s=>main.querySelector(s),draft=opts.scopeCell.schematicSource,capacitor=draft?.parts.find(p=>p.kind==="capacitor");
    const base=current.fc,lo=Math.log10(base)-3.5,hi=Math.log10(base)+3.5,x=f=>54+(Math.log10(f)-lo)*560/(hi-lo),y=db=>16-db*2.38;
    function plot(sample){
      find("[data-r]").textContent=fmt(sample.r)+" Ω";find("[data-c]").textContent=fmt(sample.c)+" fF";find("[data-fc]").textContent=frequency(sample.fc);
      let art="";for(const db of [0,-20,-40,-60])art+='<path class="filter-grid" d="M54 '+y(db)+'h560"/><text x="45" y="'+(y(db)+4)+'" text-anchor="end">'+db+'</text>';
      for(let i=Math.ceil(lo);i<=hi;i++){const f=10**i;art+='<path class="filter-grid" d="M'+x(f)+' 16v149"/><text x="'+x(f)+'" y="184" text-anchor="middle">'+frequency(f)+'</text>';}
      function curve(fc){return Array.from({length:181},(_,i)=>{const f=10**(lo+i*(hi-lo)/180);return (i?"L":"M")+x(f).toFixed(2)+" "+Math.min(165,y(-10*Math.log10(1+(f/fc)**2))).toFixed(2);}).join(" ");}
      find("svg").innerHTML=art+'<text x="12" y="12">dB</text><path class="filter-ref" d="'+curve(base)+'"/><path class="filter-line" d="'+curve(sample.fc)+'"/><circle cx="'+x(sample.fc)+'" cy="'+y(-3.0103)+'" r="4" fill="#ffc76a"/>';
    }
    plot(current);
    if(capacitor){
      const tune=find(".filter-tune"),slider=find("input"),out=find("output"),apply=find("button"),status=find("[data-status]");
      tune.hidden=false;slider.value=capacitor.pairs;out.value=capacitor.pairs;apply.disabled=true;let proposal=null;
      if(opts.scopeCell.schematicDraft&&JSON.stringify(draft)!==JSON.stringify(opts.scopeCell.schematicDraft)){slider.disabled=true;status.textContent="Apply your pending schematic edits before tuning the mask.";return ()=>{};}
      slider.oninput=()=>{out.value=slider.value;proposal=null;apply.disabled=true;try{
        const d=root.SchematicDesign.clone(draft);d.parts.find(p=>p.id===capacitor.id).pairs=+slider.value;
        const p=root.LayoutChanges.plan(opts.scopeCell,d,opts.deck,true);if(p.notes.conflicts.length)throw Error(p.notes.conflicts[0]);
        const result=root.LayoutModel.analyze(p.cell,opts.deck),sample=read(result);if(!sample||result.issues.length)throw Error(result.issues[0]?.msg||"The revised geometry is not a connected RC filter.");
        plot(sample);proposal=p.cell;apply.disabled=+slider.value===capacitor.pairs;status.textContent=apply.disabled?"Current layout.":"Preview · dashed curve is the current layout.";
      }catch(e){status.textContent=e.message;plot(current);}};
      apply.onclick=()=>{if(proposal)opts.applyFilter(proposal);};
    }
    return ()=>{};
  }
  root.FilterLab={mount,read};
})(typeof window==="undefined"?globalThis:window);
