/* Local silicon and package illustrations for the educational layout workbench. */
(function (root) {
  "use strict";
  const colors={substrate:"#596975",well:"#96ab6e",pactive:"#e5a76b",nactive:"#69b68b",poly:"#db737d",oxide:"#7be0d6",contact:"#dbd7cc",metal:"#729dcc",metal2:"#ab97d0",metal3:"#76b7c1",metal4:"#c58a9f",metal5:"#a3b97a",metal6:"#d3b27f",via:"#c9bed6",channel:"#cafa95"};
  const layerNames={substrate:"P-substrate",well:"N-well",pactive:"P+ diffusion",nactive:"N+ diffusion",poly:"Polysilicon",oxide:"Gate oxide",contact:"Contact",channel:"Inversion channel"};
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const num=(x,k=2)=>Number.isFinite(x)?Number(x.toFixed(k)).toString():"—";
  const lim=(x,a,b)=>Math.max(a,Math.min(b,x));
  const round=x=>Number(x.toFixed(2));
  const color=l=>l==="activeWindow"?"#a5aead":colors[l]||(/^via/.test(l)?colors.via:"#c4cac2");
  const name=l=>l==="activeWindow"?"Exposed silicon":layerNames[l]||(/^metal/.test(l)?"M"+(l.slice(5)||"1"):l.replace("via","Via "));
  const points=ps=>ps.map(p=>p.map(round).join(",")).join(" ");
  const polygon=(ps,fill,stroke="#14211d",extra="")=>'<polygon points="'+points(ps)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".7" '+extra+'/>';
  const rect=(x,y,w,h,fill,stroke="none",extra="")=>'<rect x="'+round(x)+'" y="'+round(y)+'" width="'+round(Math.max(0,w))+'" height="'+round(Math.max(0,h))+'" fill="'+fill+'" stroke="'+stroke+'" '+extra+'/>';
  const line=(x1,y1,x2,y2,stroke,sw=1,extra="")=>'<line x1="'+round(x1)+'" y1="'+round(y1)+'" x2="'+round(x2)+'" y2="'+round(y2)+'" stroke="'+stroke+'" stroke-width="'+sw+'" '+extra+'/>';
  const text=(x,y,t,fill="#dce8db",size=12,anchor="start")=>'<text x="'+round(x)+'" y="'+round(y)+'" fill="'+fill+'" font-size="'+size+'" text-anchor="'+anchor+'">'+esc(t)+'</text>';
  const figure=(title,cls,view,aria)=>'<figure class="ph-figure"><div class="ph-fighead"><h3>'+title+'</h3><span class="ph-meta"></span></div><svg class="ph-scene '+cls+'" viewBox="0 0 '+view+'" role="img" aria-label="'+aria+'"></svg><figcaption></figcaption></figure>';
  const metrics=list=>'<div class="ph-metrics">'+list.map(([key,v])=>'<div class="ph-metric"><span>'+esc(key)+'</span><strong>'+esc(v)+'</strong></div>').join("")+'</div>';
  const select=(label,key,options)=>'<label>'+label+' <select data-key="'+key+'">'+options.map(([value,title])=>'<option value="'+esc(value)+'">'+esc(title)+'</option>').join("")+'</select></label>';
  const range=(label,key,min,max,step,value)=>'<label>'+label+' <input type="range" data-key="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"><output data-value="'+key+'"></output></label>';
  const check=(label,key,on)=>'<label><input type="checkbox" data-key="'+key+'" '+(on?"checked":"")+'>'+label+'</label>';
  const chips=list=>'<div class="ph-chips">'+list.map(([c,n])=>'<span class="ph-chip"><i style="background:'+c+'"></i>'+esc(n)+'</span>').join("")+'</div>';
  function bounds(shapes){
    if(!shapes.length)return {x:0,y:0,w:40,h:40};
    let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
    for(const s of shapes){x=Math.min(x,s.x);y=Math.min(y,s.y);right=Math.max(right,s.x+s.w);bottom=Math.max(bottom,s.y+s.h);}
    return {x,y,w:Math.max(1,right-x),h:Math.max(1,bottom-y)};
  }
  function intersection(a,b){
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),w=Math.min(a.x+a.w,b.x+b.w)-x,h=Math.min(a.y+a.h,b.y+b.h)-y;
    return w>0&&h>0?{x,y,w,h}:null;
  }
  function processPlan(m){
    const steps=[],layerStep=new Map(),layers=new Set(m.shapes.map(s=>s.layer)),hasActive=layers.has("nactive")||layers.has("pactive");
    const add=(title,note,materials=[])=>{
      for(const layer of materials)layerStep.set(layer,steps.length);
      steps.push({title,note,materials});
    };
    add("Silicon substrate","The wafer starts as lightly doped p-type silicon.");
    if(layers.has("well"))add("Form the N-well","The well mask defines the region for n-type well doping.",["well"]);
    if(hasActive)add("Define active areas","Isolation surrounds the exposed silicon windows outlined by the active masks.",["activeWindow"]);
    if(m.devices.length)add("Grow gate oxide","The thin dielectric separates each extracted gate from the silicon channel beneath it.",["oxide"]);
    if(layers.has("poly"))add("Pattern polysilicon","The poly mask sets the gate lengths and any poly interconnect or resistor body.",["poly"]);
    if(hasActive)add("Implant source and drain","N+ and P+ implants occupy the active windows. Transistor gates shield the channel from the implant.",["pactive","nactive"]);
    if(layers.has("contact"))add("Form contact plugs","Conductive plugs land on diffusion or polysilicon beneath the first metal layer.",["contact"]);
    for(let n=1;n<=6;n++){
      const metal=n===1?"metal":"metal"+n,via="via"+n;
      if(layers.has(metal))add("Pattern metal "+n,"The M"+n+" mask defines conducting tracks and landing pads at this level.",[metal]);
      if(n<6&&layers.has(via))add("Form via "+n,"These plugs bridge M"+n+" and M"+(n+1)+" where their landing pads overlap.",[via]);
    }
    return {steps,layerStep};
  }
  function landingInfo(m,cut,step){
    const i=Number(cut.layer.slice(3)),isContact=cut.layer==="contact",upper=isContact?"metal":"metal"+(i+1);
    const lowers=isContact?[...m.implants,...m.shapes.filter(s=>s.layer==="poly")]:m.shapes.filter(s=>s.layer===(i===1?"metal":"metal"+i));
    const lowerHits=[...new Set(lowers.filter(s=>intersection(cut,s)).map(s=>name(s.layer)))];
    const upperHit=m.shapes.some(s=>s.layer===upper&&intersection(s,cut));
    const issues=m.cutIssues.get(cut.id);
    const landing=!upperHit?"Missing "+name(upper)+" landing":m.plan.layerStep.get(upper)>step?name(upper)+" landing at a later step":name(upper);
    return (lowerHits.join(" / ")||"Missing lower landing")+" → "+landing+(issues?.length?" · "+issues.join(" "):"");
  }
  function setupModel({cell,result,deck={}}){
    const shapes=cell?.shapes||[], b=bounds(shapes), byId=new Map(shapes.map(s=>[s.id,s]));
    const field=(k,f)=>Number.isFinite(Number(deck[k]))&&deck[k]!==null&&deck[k]!==""?Number(deck[k]):f;
    const model={shapes,b,shapeNets:result?.shapeNets||{},devices:[],deck,lambda:Math.max(.001,field("lambda",.1)),vdd:Math.max(.1,field("vdd",1.8)),tox:Math.max(.1,field("tox",4)),xj:Math.max(1,field("xj",100)),cgso:Math.max(0,field("cgso",.22)),cgdo:Math.max(0,field("cgdo",field("cgso",.22))),cj:Math.max(0,field("cj",.8)),cjsw:Math.max(0,field("cjsw",.2)),vtn:Math.abs(field("vtn",.5)),vtp:Math.abs(field("vtp",.5))};
    for(const d of result?.devices||[]){
      const active=byId.get(d.activeId),gate=byId.get(d.gateId);
      if(!active||!gate)continue;
      const g=intersection(gate,active);
      if(!g)continue;
      const axis=g.h===active.h?"x":"y";
      model.devices.push({d,active,gate,g,axis});
    }
    const cuts=new Map();
    for(const dev of model.devices){if(!cuts.has(dev.active.id))cuts.set(dev.active.id,[]);cuts.get(dev.active.id).push(dev);}
    model.implants=[];
    for(const active of shapes.filter(s=>s.layer==="nactive"||s.layer==="pactive")){
      const gates=cuts.get(active.id)||[];
      if(!gates.length){model.implants.push(active);continue;}
      const axis=gates[0].axis,dim=axis==="x"?"w":"h";let start=active[axis];
      for(const {g} of gates.sort((a,b)=>a.g[axis]-b.g[axis])){
        if(g[axis]>start)model.implants.push({...active,[axis]:start,[dim]:g[axis]-start});
        start=Math.max(start,g[axis]+g[dim]);
      }
      if(start<active[axis]+active[dim])model.implants.push({...active,[axis]:start,[dim]:active[axis]+active[dim]-start});
    }
    model.cutIssues=new Map();
    for(const issue of result?.issues||[]){if(!model.cutIssues.has(issue.id))model.cutIssues.set(issue.id,[]);model.cutIssues.get(issue.id).push(issue.msg);}
    model.plan=processPlan(model);
    return model;
  }
  function slabHeights(layer,m,s){
    const junction=lim(3*Math.sqrt(m.xj/100),1.1,7.8);
    const oxide=lim(.65*Math.sqrt(m.tox/4),.25,1.45);
    if(layer==="well")return [-Math.max(10,junction+2),.02];if(layer==="pactive"||layer==="nactive")return [-junction,.06];
    if(layer==="activeWindow")return [.065,.08];
    if(layer==="oxide")return [.07,oxide];if(layer==="poly")return [oxide,oxide+1.05];
    if(layer==="contact"){
      const onPoly=s&&m.shapes.some(p=>p.layer==="poly"&&p.x<=s.x&&p.y<=s.y&&p.x+p.w>=s.x+s.w&&p.y+p.h>=s.y+s.h);
      return [onPoly?oxide+1.05:.07,5];
    }
    if(/^metal/.test(layer)){const n=Number(layer.slice(5)||1);return [5+(n-1)*4,6.25+(n-1)*4];}
    if(/^via/.test(layer)){const n=Number(layer.slice(3));return [6.25+(n-1)*4,5+n*4];}
    return [0,1];
  }
  function camera(b,state,highest){
    const rad=state.angle*Math.PI/180, cs=Math.cos(rad),sn=Math.sin(rad), max=Math.max(b.w,b.h,12);
    const elev=state.elevation*Math.PI/180,pad=.15*max,w=b.w+pad,h=b.h+pad;
    const zscale=.0105*max,top=highest*(1+1.2*state.explode/100),zcenter=(top-15)*zscale/2;
    const extentX=Math.abs(cs)*w+Math.abs(sn)*h;
    const extentY=(Math.abs(sn)*w+Math.abs(cs)*h)*Math.sin(elev)+(top+15)*zscale*Math.cos(elev);
    const scale=Math.min(637/extentX,259/extentY)*state.zoom/100;
    return (x,y,z)=>{const dx=x-(b.x+b.w/2),dy=y-(b.y+b.h/2);return [360+state.panX+(dx*cs-dy*sn)*scale,150+state.panY+(dx*sn+dy*cs)*scale*Math.sin(elev)-(z*zscale-zcenter)*scale*Math.cos(elev)];};
  }
  function prism(s,low,high,project,fill){
    const c=[[s.x,s.y],[s.x+s.w,s.y],[s.x+s.w,s.y+s.h],[s.x,s.y+s.h]];
    const bottom=c.map(([x,y])=>project(x,y,low)),top=c.map(([x,y])=>project(x,y,high));
    let out="";
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      if(top[j][0]<=top[i][0])out+=polygon([top[i],top[j],bottom[j],bottom[i]],fill)+polygon([top[i],top[j],bottom[j],bottom[i]],"#081810","none",'opacity=".25"');
    }
    return out+polygon(top,fill);
  }
  const intersectCut=(s,dir,cut)=>dir==="x"?(s.y<=cut&&cut<s.y+s.h):(s.x<=cut&&cut<s.x+s.w);
  function crop(s,dir,cut){const axis=dir==="x"?"y":"x",dim=dir==="x"?"h":"w";const extent=Math.min(s[axis]+s[dim],cut)-s[axis];return extent>0?{...s,[dim]:extent}:null;}
  function stateBias(m,st){
    const dev=m.devices[st.device];
    if(!dev)return null;
    const p=dev.d.type==="PMOS",source=p?m.vdd:0,overdrive=(p?source-st.gate:st.gate-source)-(p?m.vtp:m.vtn),on=overdrive>0;
    return {dev,on,p,source,flow:on&&Math.abs(st.drain-source)>.001,symbol:p?"h⁺":"e⁻",sourceFirst:st.source==="a"};
  }
  function carrier(x1,y1,x2,y2,index,symbol,animated){
    const fraction=index/3,xx=x1+(x2-x1)*fraction,yy=y1+(y2-y1)*fraction,fill=symbol==="e⁻"?"#a9e6ff":"#ffd2a2";
    const motion=animated?'<animateMotion path="M '+round(x1)+' '+round(y1)+' L '+round(x2)+' '+round(y2)+'" dur="2.4s" begin="-'+num(2.4*fraction)+'s" repeatCount="indefinite"/>':"";
    return '<g'+(animated?"":' transform="translate('+round(xx)+' '+round(yy)+')"')+'>'+motion+'<circle r="3.5" fill="'+fill+'" stroke="#183121" stroke-width=".6"/></g>';
  }
  function processSolids(m,st){
    const at=layer=>m.plan.layerStep.get(layer)<=st.stage;
    const solids=m.shapes.filter(s=>s.layer!=="nactive"&&s.layer!=="pactive"&&at(s.layer));
    if(at("nactive"))solids.push(...m.implants);
    else if(at("activeWindow"))for(const a of m.shapes.filter(s=>s.layer==="nactive"||s.layer==="pactive"))solids.push({...a,layer:"activeWindow"});
    if(at("oxide"))for(const d of m.devices)solids.push({...d.g,id:d.gate.id,layer:"oxide"});
    return solids;
  }
  function renderStack(svg,m,st,cut){
    const b=m.b,pad=Math.max(b.w,b.h)*.075,material={x:b.x-pad,y:b.y-pad,w:b.w+2*pad,h:b.h+2*pad};
    const highest=m.shapes.reduce((value,s)=>Math.max(value,slabHeights(s.layer,m)[1]),6);
    const proj=camera(b,st,highest),clip=s=>st.cutaway?crop(s,st.dir,cut):s;
    const base=clip(material),a=st.dir==="x"?[material.x,cut]:[cut,material.y],z=st.dir==="x"?[material.x+material.w,cut]:[cut,material.y+material.h];
    let out=base?prism(base,-15,0,proj,colors.substrate):"";
    const all=processSolids(m,st);
    all.sort((p,q)=>slabHeights(p.layer,m)[1]-slabHeights(q.layer,m)[1] || proj(p.x+p.w/2,p.y+p.h/2,0)[1]-proj(q.x+q.w/2,q.y+q.h/2,0)[1]);
    for(const orig of all){
      if(st.isolate!=="all"&&orig.layer!==st.isolate)continue;
      const s=clip(orig);if(!s)continue;
      const [lo,hi]=slabHeights(s.layer,m,orig),offset=st.explode/100*Math.max(0,hi)*1.2,selected=st.pick===orig.id||!!st.trace&&m.shapeNets[orig.id]?.includes(st.trace);
      out+='<g data-shape="'+esc(orig.id)+'" data-layer="'+esc(s.layer)+'" class="ph-solid'+(selected?' picked':'')+(st.pick===orig.id?' ph-inspected':'')+'"><title>'+esc(name(s.layer)+" · "+(m.shapeNets[orig.id]||[]).join(" / "))+'</title>'+prism(s,lo+offset,hi+offset,proj,st.pick===orig.id?"#a5f6dc":selected?"#f9e382":color(s.layer))+'</g>';
    }
    const aa=proj(...a,.4),bb=proj(...z,.4);
    out+='<g data-section="true" style="cursor:crosshair"><title>Drag the A–B section plane</title>'+line(...aa,...bb,"transparent",12)+line(...aa,...bb,"#e2f7bb",1.4,'stroke-dasharray="4 3"');
    for(const [pt,t] of [[aa,"A"],[bb,"B"]])out+='<circle cx="'+round(pt[0])+'" cy="'+round(pt[1])+'" r="8" fill="#d8eeaa"/>'+text(pt[0],pt[1]+3.5,t,"#1a271c",10,"middle");
    out+='</g>';
    const origin=proj(0,0,0),span=Math.max(b.h,b.w)/8;
    for(const [xyz,t,ink] of [[[span,0,0],"X","#f3aa91"],[[0,span,0],"Y","#a4e1b8"],[[0,0,9],"Z","#95c8fa"]]){
      const end=proj(...xyz),dx=end[0]-origin[0],dy=end[1]-origin[1],factor=23/Math.max(1,Math.hypot(dx,dy));
      if(Math.hypot(dx,dy)>.2)out+=line(39,264,39+dx*factor,264+dy*factor,ink,1.7)+text(39+dx*factor*1.35,267+dy*factor*1.35,t,ink,10,"middle");
    }
    svg.innerHTML=out;
  }
  function renderSlice(svg,m,st,cut,bias){
    const b=m.b,axis=st.dir,dim=axis==="x"?"w":"h",span=b[dim],u=v=>34+(v-b[axis]) * 652/span;
    const selected=m.shapes.filter(s=>intersectCut(s,axis,cut)),top=selected.reduce((n,s)=>Math.max(n,slabHeights(s.layer,m)[1]),6);
    const surface=top>10?105:78,yp=z=>z<0?surface-z*3.2:surface-z*Math.min(6,(surface-12)/top);
    let out=rect(26,surface,668,yp(-15)-surface,colors.substrate)+text(39,yp(-15)-5,"P-substrate","#eff3ef",11);
    const cutDraw=s=>{
      const x=u(s[axis]),w=s[dim]*652/span,[lo,hi]=slabHeights(s.layer,m,s);
      return rect(x,yp(hi),w,Math.max(1,yp(lo)-yp(hi)),color(s.layer),"#1b2925",'stroke-width=".7"');
    };
    const solids=processSolids(m,st).filter(s=>intersectCut(s,axis,cut));
    solids.sort((a,b)=>slabHeights(a.layer,m)[1]-slabHeights(b.layer,m)[1]);
    for(const s of solids){
      out+=cutDraw(s);
      const w=s[dim]*652/span,x=u(s[axis]),[lo,hi]=slabHeights(s.layer,m,s);
      if(w>54&&["nactive","pactive","well"].includes(s.layer))out+=text(x+w/2,yp(lo)-2,({pactive:"P+",nactive:"N+",well:"N-well"})[s.layer],"#1c2a20",9,"middle");
    }
    if(bias&&bias.on&&intersectCut(bias.dev.g,axis,cut)){
      const g=bias.dev.g,x=u(g[axis]),w=g[dim]*652/span;
      out+=rect(x,surface,w,3.8,colors.channel);
      if(bias.flow && bias.dev.axis===axis){
        const end=bias.sourceFirst?[x,x+w]:[x+w,x];
        if(st.carriers)for(let i=0;i<3;i++)out+=carrier(end[0],surface+3,end[1],surface+3,i,bias.symbol,true);
      }
    }
    const tickY=178;out+=line(34,tickY,686,tickY,"#617366");
    for(let i=0;i<=4;i++){const x=34+i*163;out+=line(x,tickY-3,x,tickY+3,"#829680")+text(x,tickY+17,num(i*span*m.lambda/4,2)+" µm","#b1c2b1",10,"middle");}
    out+=text(13,surface+1,"A","#d7efba",12,"middle")+text(706,surface+1,"B","#d7efba",12,"middle");
    svg.innerHTML=out;
    return [...new Set(solids.map(s=>s.layer))];
  }
  function stack(host,m,context){
    const preferred=m.devices.findIndex(v=>v.d.type==="NMOS"),di=Math.max(0,preferred);
    const lastStage=m.plan.steps.length-1,st={stage:lastStage,device:di,dir:"x",cut:50,angle:-54,elevation:27,panX:0,panY:0,zoom:100,explode:0,isolate:"all",pick:"",cutaway:false,trace:context.trace||"",carriers:!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,gate:m.vdd,drain:m.vdd,source:"a"};
    const plugs=m.shapes.filter(s=>s.layer==="contact"||/^via[1-5]$/.test(s.layer));
    const plugLabel=(s,i)=>name(s.layer)+" "+(i+1)+" · "+((m.shapeNets[s.id]||[]).join(" / ")||"Unassigned");
    const timeline=context.compact?"":'<section class="ph-process" aria-label="Fabrication playback"><div class="ph-processhead"><h3>Fabrication steps</h3><span class="ph-stepcount"></span></div>'+
      '<div class="ph-transport"><button type="button" data-process="back" aria-label="Previous fabrication step">Previous</button><button type="button" data-process="play">Play</button><button type="button" data-process="next" aria-label="Next fabrication step">Next</button><input type="range" aria-label="Fabrication step" data-process="scrub" min="0" max="'+lastStage+'" step="1"></div>'+
      '<div class="ph-operation"><strong></strong><p></p></div>'+
      (plugs.length?'<label>Inspect contact or via <select data-process="plug"><option value="">Choose a plug</option>'+plugs.map((s,i)=>'<option value="'+esc(s.id)+'">'+esc(plugLabel(s,i))+'</option>').join("")+'</select></label>':'')+'</section>';
    function centerDevice(){
      const d=m.devices[st.device];if(!d)return;
      st.dir=d.axis;const coord=st.dir==="x"?"y":"x",dim=st.dir==="x"?"h":"w";
      st.cut=100*(d.g[coord]+d.g[dim]/2-m.b[coord])/m.b[dim];
      const p=d.d.type==="PMOS";st.gate=p?0:m.vdd;st.drain=p?0:m.vdd;
    }
    centerDevice();
    const layers=[...new Set([...m.shapes.map(s=>s.layer),...(m.devices.length?["oxide"]:[])])];
    host.innerHTML='<section class="ph-workarea"><div class="ph-viewtools"><div role="group" aria-label="Camera presets"><button data-view="iso">Isometric</button><button data-view="top">Top</button><button data-view="front">Front</button><button data-view="reset">Fit</button></div>'+select("Isolate","isolate",[["all","All layers"],...layers.map(l=>[l,name(l)])])+'</div>'+figure("Layer stack","ph-stackscene","720 300","Interactive silicon geometry and section plane")+
      timeline+'<output class="ph-selection" aria-live="polite"></output></section><div class="ph-bar">'+select("Device","device",m.devices.length?m.devices.map((v,i)=>[i,v.d.id+" · "+v.d.type]):[["0","None extracted"]])+range("Azimuth","angle",-180,180,1,st.angle)+range("Elevation","elevation",3,90,1,st.elevation)+range("Zoom","zoom",35,260,1,st.zoom)+range("Explode","explode",0,100,1,0)+check("Cut away","cutaway",st.cutaway)+'</div>'+
      '<div class="ph-bar">'+select("A–B direction","dir",[["x","Across X"],["y","Across Y"]])+range("Cut position","cut",0,100,.1,st.cut)+'</div>'+figure("A–B cross-section","ph-slice","720 199","Cross-section through the chosen layout coordinate")+
      '<section class="ph-data"><h3>Device physics</h3><div class="ph-bar ph-bias">'+range("Gate voltage","gate",0,m.vdd,.01,st.gate)+range("Drain voltage","drain",0,m.vdd,.01,st.drain)+select("Local source","source",[["a","A-side"],["b","B-side"]])+check("Animate carriers","carriers",st.carriers)+'</div><div class="ph-readings"></div></section>';
    const stackSvg=host.querySelector(".ph-stackscene"),sliceSvg=host.querySelector(".ph-slice");
    let timer=null;
    const processControl=k=>host.querySelector('[data-process="'+k+'"]');
    function pause(){if(timer!==null)clearInterval(timer);timer=null;}
    function setStage(n){
      st.stage=lim(n,0,lastStage);const layer=m.shapes.find(s=>s.id===st.pick)?.layer;
      if(layer&&m.plan.layerStep.get(layer)>st.stage)st.pick="";
      if(st.isolate!=="all"&&m.plan.layerStep.get(st.isolate)>st.stage)st.isolate="all";
    }
    function selectPlug(id){
      pause();const plug=plugs.find(s=>s.id===id);if(!plug){st.pick="";render();return;}
      setStage(m.plan.layerStep.get(plug.layer));st.pick=plug.id;st.isolate="all";
      const axis=st.dir==="x"?"y":"x",span=axis==="x"?"w":"h";
      st.cut=100*(plug[axis]+plug[span]/2-m.b[axis])/m.b[span];
      const nets=m.shapeNets[plug.id]||[];if(nets.length===1)context.onTrace?.(nets[0]);
      render();
    }
    function processInput(e){
      if(e.target.dataset.process==="scrub"){pause();setStage(Number(e.target.value));render();}
      if(e.target.dataset.process==="plug")selectPlug(e.target.value);
    }
    function transport(action){
      if(action==="play"){
        if(timer!==null)pause();
        else if(lastStage){if(st.stage===lastStage)setStage(0);
          timer=setInterval(()=>{setStage(st.stage+1);if(st.stage===lastStage)pause();render();},1400);}
      }else if(action==="back"||action==="next"){pause();setStage(st.stage+(action==="back"?-1:1));}
      else return;
      render();
    }
    function render(){
      for(const el of host.querySelectorAll("[data-key]")){const k=el.dataset.key;if(el.type==="checkbox")el.checked=st[k];else el.value=String(st[k]);}
      const coord=st.dir==="x"?"y":"x",dim=st.dir==="x"?"h":"w",cut=m.b[coord]+m.b[dim]*st.cut/100;
      for(const o of host.querySelectorAll("[data-value]")){const k=o.dataset.value;o.textContent=k==="cut"?num(cut,1)+" λ":num(st[k],2)+({angle:"°",elevation:"°",explode:"%",zoom:"%",gate:" V",drain:" V"})[k];}
      const hasImplants=st.stage>=m.plan.layerStep.get("nactive"),bias=hasImplants?stateBias(m,st):null;renderStack(stackSvg,m,st,cut);
      const materials=renderSlice(sliceSvg,m,st,cut,bias);
      stackSvg.previousElementSibling.lastElementChild.textContent=num(m.b.w*m.lambda)+" × "+num(m.b.h*m.lambda)+" µm";
      sliceSvg.previousElementSibling.lastElementChild.textContent=coord.toUpperCase()+" = "+num(cut,1)+" λ";
      stackSvg.nextElementSibling.textContent="Drag to orbit · Shift-drag to pan · Wheel to zoom · Drag A–B to slice · Click a mask to inspect";
      const picked=m.shapes.find(s=>s.id===st.pick);
      const plug=picked&&(picked.layer==="contact"||picked.layer.startsWith("via"));
      host.querySelector(".ph-selection").textContent=picked?name(picked.layer)+"  ·  "+(plug?landingInfo(m,picked,st.stage)+"  ·  ":"")+picked.id+"  ·  "+picked.w+" × "+picked.h+" λ  ·  "+((m.shapeNets[picked.id]||[]).join(" / ")||"No conducting net"):"Select a mask to inspect its layer, dimensions and extracted net.";
      if(!context.compact){
        const stage=m.plan.steps[st.stage],scrub=processControl("scrub"),play=processControl("play");
        host.querySelector(".ph-stepcount").textContent=(st.stage+1)+" / "+(lastStage+1);
        host.querySelector(".ph-operation strong").textContent=stage.title;host.querySelector(".ph-operation p").textContent=stage.note;
        scrub.value=String(st.stage);scrub.setAttribute("aria-valuetext",stage.title);scrub.disabled=lastStage===0;
        play.textContent=timer!==null?"Pause":st.stage===lastStage?"Play from start":"Play";play.disabled=lastStage===0;
        processControl("back").disabled=st.stage===0;processControl("next").disabled=st.stage===lastStage;
        if(plugs.length)processControl("plug").value=plug?picked.id:"";
      }
      sliceSvg.nextElementSibling.innerHTML=chips(["substrate",...materials,...(bias?.on&&intersectCut(bias.dev.g,st.dir,cut)?["channel"]:[])].map(l=>[color(l),name(l)]));
      const fields=[["Junction depth xⱼ",num(m.xj)+" nm"],["Gate oxide tₒₓ",num(m.tox)+" nm"],["Cₒₓ / area",num(34.53/m.tox,3)+" fF/µm²"],["Cⱼ / area",num(m.cj,3)+" fF/µm²"],["Cⱼₛw / edge",num(m.cjsw,3)+" fF/µm"]];
      let note=m.devices.length&&!hasImplants?"Step forward to the source and drain implant to inspect transistor bias.":"Choose a layout with an extracted transistor to apply local bias.";
      if(bias){
        const dev=bias.dev.d,w=dev.w*m.lambda;fields.push(["Cgs0 overlap",num(w*m.cgso,3)+" fF"],["Cgd0 overlap",num(w*m.cgdo,3)+" fF"]);
        if(Number.isFinite(dev.ad)&&Number.isFinite(dev.pd))fields.push(["Drain Cⱼ(0)",num(m.cj*dev.ad+m.cjsw*dev.pd,3)+" fF"]);
        if(Number.isFinite(dev.as)&&Number.isFinite(dev.ps))fields.push(["Source Cⱼ(0)",num(m.cj*dev.as+m.cjsw*dev.ps,3)+" fF"]);
        const channelHere=intersectCut(bias.dev.g,st.dir,cut);
        note=dev.id+" · local bias with source and body at "+num(bias.source)+" V. "+(bias.on?"An inversion channel forms. ":"Gate bias is below the strong-inversion threshold. ")+(bias.flow?(bias.p?"Holes":"Electrons")+" move from the local source toward the drain. ":bias.on?"Equal drain and source voltage gives zero net channel drift. ":"")+
          (!channelHere?"Move the cut through the selected gate to see its channel. ":bias.dev.axis!==st.dir?"Rotate the cut along the channel to see transport. ":"")+"Depths and carrier speeds are illustrative.";
      }
      host.querySelector(".ph-readings").innerHTML=metrics(fields)+'<p class="ph-note">'+esc(note)+'</p>';
    }
    function change(e){const el=e.target,k=el.dataset.key;if(!k)return;
      st[k]=el.type==="checkbox"?el.checked:["dir","source","isolate"].includes(k)?el.value:Number(el.value);
      if(k==="device")centerDevice();
      if(k==="isolate"&&st.isolate!=="all"&&m.plan.layerStep.get(st.isolate)>st.stage){pause();setStage(m.plan.layerStep.get(st.isolate));}
      render();
    }
    function preset(e){
      const cmd=e.target.closest("button[data-process]")?.dataset.process;if(cmd){transport(cmd);return;}
      const v=e.target.closest("[data-view]")?.dataset.view;if(!v)return;
      st.angle=v==="top"||v==="front"?0:-54;st.elevation=v==="top"?90:v==="front"?3:27;
      st.panX=st.panY=0;st.zoom=100;
      if(v==="reset"){st.explode=0;st.isolate="all";st.pick="";}render();
    }
    let drag=null;
    function startDrag(e){
      if(e.button!==0&&e.button!==1)return;e.preventDefault();
      drag={x:e.clientX,y:e.clientY,id:e.pointerId,angle:st.angle,el:st.elevation,px:st.panX,py:st.panY,pan:e.shiftKey||e.button===1,shape:e.target.closest("[data-shape]")?.dataset.shape,moved:false};
      if(!drag.pan&&e.target.closest("[data-section]")){
        const highest=m.shapes.reduce((h,s)=>Math.max(h,slabHeights(s.layer,m)[1]),6),proj=camera(m.b,st,highest);
        const a=proj(0,0,0),b=st.dir==="x"?proj(0,m.b.h,0):proj(m.b.w,0,0),scale=stackSvg.getScreenCTM()?.a||1;
        drag.section=[(b[0]-a[0])*scale,(b[1]-a[1])*scale,st.cut];
      }
      stackSvg.setPointerCapture(e.pointerId);
    }
    function move(e){if(!drag||drag.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<3)return;drag.moved=true;
      if(drag.section){const [x,y,cut]=drag.section;st.cut=lim(cut+100*(x*dx+y*dy)/Math.max(1,x*x+y*y),0,100);}
      else if(drag.pan){const scale=1/(stackSvg.getScreenCTM()?.a||1);st.panX=drag.px+dx*scale;st.panY=drag.py+dy*scale;}
      else{st.angle=((drag.angle+dx*.6+540)%360)-180;st.elevation=lim(drag.el-dy*.45,3,90);}render();
    }
    function end(e){if(!drag||drag.id!==e.pointerId)return;if(e.type==="pointerup"&&!drag.moved&&!drag.pan){pause();st.pick=drag.shape||"";const nets=m.shapeNets[st.pick];if(nets?.length===1)context.onTrace?.(nets[0]);render();}drag=null;}
    function zoom(e){e.preventDefault();st.zoom=lim(st.zoom*(e.deltaY<0?1.12:1/1.12),35,260);render();}
    const events=[[host,"input",change],[host,"input",processInput],[host,"click",preset],[stackSvg,"wheel",zoom],[stackSvg,"pointerdown",startDrag],[stackSvg,"pointermove",move],[stackSvg,"pointerup",end],[stackSvg,"pointercancel",end]];
    for(const [el,k,fn] of events)el.addEventListener(k,fn,{passive:false});render();
    const off=context.watchTrace?.(net=>{st.trace=net;if(!m.shapeNets[st.pick]?.includes(net))st.pick="";render();});return ()=>{pause();off?.();events.forEach(([el,k,fn])=>el.removeEventListener(k,fn));};
  }
  function mount(container,mode,context){
    const host=document.createElement("section");host.className="physical-lab";
    host.setAttribute("aria-label",mode==="package"?"Full-chip and package view":"Silicon stack and section");
    container.replaceChildren(host);
    const m=setupModel(context);
    const dispose=mode==="package"?AssemblyLab.mount(host,context):stack(host,m,context);
    return ()=>{dispose();host.remove();};
  }
  root.PhysicalLab={mount};
})(typeof window==="undefined"?globalThis:window);
