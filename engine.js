/* Rectangular educational CMOS layout model. All coordinates are integer lambda. */
(function (root) {
  "use strict";
  const layers = [
    {id:"well", name:"N-well", color:"#a4bc67", width:10},
    {id:"pactive", name:"P+ diffusion", color:"#f4af62", width:4},
    {id:"nactive", name:"N+ diffusion", color:"#5cc991", width:4},
    {id:"poly", name:"Polysilicon", color:"#ef7d84", width:2},
    {id:"metal", name:"Metal 1", color:"#6daaf9", width:3},
    {id:"contact", name:"Contact", color:"#e0ddeb", width:2}
  ];
  const metalId=i=>i===1?"metal":"metal"+i;
  for(let i=2;i<=6;i++){
    layers.push({id:"via"+(i-1),name:"Via "+(i-1),width:2,color:["#d5b8ff","#a6e4de","#f8c98b","#e7b9df","#bfd9ac"][i-2]});
    layers.push({id:metalId(i),name:"Metal "+i,width:i>=5?4:3,color:["#b499ed","#5cced4","#e9bd59","#dc9dcf","#b0cd72"][i-2]});
  }
  const layerMap = Object.fromEntries(layers.map(l=>[l.id,l]));
  const round=value=>Number(value.toPrecision(9));
  const isMetal=id=>/^metal(?:[2-6])?$/.test(id);
  const isCut=id=>id==="contact" || /^via[1-5]$/.test(id);
  const lowerMetal=id=>id==="metal"?1:Number(id.slice(-1));

  // The presets are independent Level-1 classroom approximations. Each link
  // identifies the process family, not a source for these illustrative models.
  const definitions=[
    ["scmos","Generic SCMOS",.10,1.8,.50,.50,100,50,5,130,6,"https://bears.ece.ucsb.edu/class/ece224a/scmos/default.html"],
    ["sky130","SkyWater SKY130A",.075,1.8,.45,.49,115,48,4.1,100,5,"https://skywater-pdk.readthedocs.io/en/main/rules/periphery.html"],
    ["gf180","GlobalFoundries GF180MCU",.09,3.3,.65,.72,80,35,7.5,160,5,"https://gf180mcu-pdk.readthedocs.io/en/latest/physical_verification/design_manual/drm_01.html"],
    ["ihp130","IHP SG13G2",.065,1.2,.42,.45,145,55,2.8,92,6,"https://github.com/IHP-GmbH/IHP-Open-PDK"],
    ["freepdk45","FreePDK45 / PTM",.0225,1,.32,.34,220,90,1.4,42,6,"https://eda.ncsu.edu/freepdk/freepdk45/"]
  ];
  const decks=definitions.map(([id,name,lambda,vdd,vtn,vtp,kpn,kpp,tox,xj,metals,source],i)=>({
    id,name,lambda,vdd,vtn,vtp,kpn,kpp,tox,xj,metals,source,
    note:"Independent educational λ rules and illustrative Level-1 values. Process names identify the design family.",
    cgso:[.22,.21,.28,.19,.13][i],cgdo:[.22,.21,.28,.19,.13][i],cj:[.56,.68,.51,.63,.82][i],
    cjsw:[.19,.17,.24,.18,.14][i],carea:[.045,.050,.038,.047,.07][i],cfringe:[.021,.025,.017,.023,.03][i],
    rules:Object.fromEntries(layers.map(l=>[l.id,{width:l.id==="well"?[10,12,10,12,10][i]:(l.id===metalId(metals)?[4,5,5,6,5][i]:l.width),
      space:l.id==="well"?[6,6,7,6,5][i]:(isCut(l.id)?2:(isMetal(l.id)&&lowerMetal(l.id)>=4?[4,4,5,4,4][i]:3)),
      enclosure:isCut(l.id)?1:(l.id==="well"?2:0)}]))
  }));
  const getDeck=id=>decks.find(d=>d.id===id)||decks[0];
  function example(key) {
    const names = {inverter:"CMOS inverter", nand:"NAND gate", nor:"NOR gate", tgate:"Transmission gate", nmos:"NMOS transistor", blank:"Untitled cell"};
    const shapes = [];
    const add = (layer,x,y,w,h,port="")=>shapes.push({id:"r"+(shapes.length+1),layer,x,y,w,h,port});
    const via=(x,y)=>add("contact",x,y,2,2);
    if (key === "inverter") {
      add("well",13,13,53,26); add("pactive",18,22,44,11); add("nactive",18,55,44,9);
      add("poly",37,17,4,53); add("poly",7,43,33,4);
      add("metal",9,7,57,5,"VDD"); add("metal",20,10,5,20);
      add("metal",9,73,57,5,"GND"); add("metal",20,56,5,18);
      add("metal",54,24,5,38); add("metal",55,43,15,5,"OUT"); add("metal",5,42,9,6,"IN");
      via(21,26);via(55,26);via(21,58);via(55,58);via(9,44);
    } else if (key==="nand" || key==="nor") {
      add("well",9,10,65,29); add("pactive",14,21,54,12); add("nactive",14,57,54,8);
      add("poly",27,17,4,52);add("poly",48,17,4,52);
      add("metal",8,5,66,5,"VDD");add("metal",17,8,4,20);add("metal",61,8,4,20);
      add("metal",8,73,66,5,"GND");add("metal",17,58,4,17);
      add("metal",39,24,4,14);add("metal",39,36,33,4,"OUT");add("metal",69,37,4,25);
      add("metal",61,59,11,4); add("metal",26,44,8,5,"A");add("metal",47,47,8,5,"B");
      via(18,25);via(62,25);via(40,25);via(18,59);via(62,60);via(28,45);via(49,48);
      if(key==="nor"){
        // Exchange series/parallel pull networks by reflecting the NAND layout
        // and exchanging carrier types and power rails.
        for(const s of shapes){
          s.y=83-s.y-s.h;
          if(s.layer==="well"){s.y=12;s.h=22;}
          else if(s.layer==="pactive")s.layer="nactive";
          else if(s.layer==="nactive")s.layer="pactive";
          if(s.port==="VDD")s.port="GND";else if(s.port==="GND")s.port="VDD";
        }
      }
    } else if(key==="tgate"){
      add("well",12,11,51,29);add("pactive",17,20,42,12);add("nactive",17,53,42,10);
      add("poly",35,14,4,24);add("poly",35,47,4,24);
      add("metal",19,22,5,38,"IN");add("metal",52,22,5,38,"OUT");
      add("metal",33,13,8,6,"ENB");add("metal",33,65,8,6,"EN");
      via(20,24);via(53,24);via(20,56);via(53,56);via(36,15);via(36,67);
    } else if(key==="nmos"){
      add("nactive",17,36,47,12);add("poly",38,25,4,34);
      add("metal",12,39,13,6,"GND");add("metal",56,39,13,6,"OUT");add("metal",36,23,8,8,"IN");
      via(20,41);via(58,41);via(39,27);
    }
    return {version:1,name:names[key],shapes};
  }

  const dimensionKeys=["lambda","vdd","vtn","vtp","kpn","kpp","tox","xj","cgso","cgdo","cj","cjsw","carea","cfringe","metals"];
  const bounds={lambda:[.0001,100],vdd:[.01,60],vtn:[.001,20],vtp:[.001,20],kpn:[.001,1e5],kpp:[.001,1e5],
    tox:[.1,1e3],xj:[.1,1e5],cgso:[0,1e4],cgdo:[0,1e4],cj:[0,1e4],cjsw:[0,1e4],carea:[0,1e4],cfringe:[0,1e4],metals:[1,6]};
  function validateDeck(d){
    return !!d && typeof d.name==="string" && d.name.length>0 && d.name.length<=96 && !/[\x00-\x1F]/.test(d.name) &&
      dimensionKeys.every(k=>Number.isFinite(d[k]) && d[k]>=bounds[k][0] && d[k]<=bounds[k][1]) && Number.isInteger(d.metals) &&
      layers.every(l=>["width","space","enclosure"].every(k=>Number.isFinite(d.rules?.[l.id]?.[k]) &&
        d.rules[l.id][k]>=(k==="width"?.01:0) && d.rules[l.id][k]<=1000));
  }
  function spiceValue(token){
    const m=/^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?)(meg|[tgkmunpf])?$/i.exec(token);
    if(!m)throw Error("Expected a numeric value, received "+token+".");
    return Number(m[1])*({t:1e12,g:1e9,meg:1e6,k:1e3,m:1e-3,u:1e-6,n:1e-9,p:1e-12,f:1e-15}[(m[2]||"").toLowerCase()]??1);
  }
  function modelCards(d){
    return ["NMOS","PMOS"].map(type=>".model "+type+" "+type+" (LEVEL=1 VTO="+(type==="NMOS"?d.vtn:-d.vtp)+
      " KP="+(type==="NMOS"?d.kpn:d.kpp)+"u TOX="+d.tox+"n XJ="+d.xj+"n CGSO="+round(d.cgso*1e-9)+
      " CGDO="+round(d.cgdo*1e-9)+" CJ="+round(d.cj*.001)+" CJSW="+round(d.cjsw*1e-9)+")");
  }
  function exportDeck(d,kind="tech"){
    if(kind==="prm")return ["* Lambda Layout educational SPICE models",
      ".param LAMBDA_UM="+d.lambda+" VDD="+d.vdd+" CAREA="+d.carea+" CFRINGE="+d.cfringe,...modelCards(d)].join("\n")+"\n";
    return ["lambda-tech 1","name "+d.name,...dimensionKeys.map(k=>"param "+k+" "+d[k]),
      ...layers.map(l=>{const r=d.rules[l.id];return ["rule",l.id,r.width,r.space,r.enclosure].join(" ");})].join("\n")+"\n";
  }
  function importDeck(text,filename,base=getDeck("scmos")){
    if(typeof text!=="string" || text.length>262144)throw Error("Use a text deck under 256 KB.");
    const d=JSON.parse(JSON.stringify(base));d.id="custom";d.name=String(filename||"Local process").split(/[\\/]/).pop().slice(0,96);d.source="";
    const raw=text.replace(/^\uFEFF/,"").split(/\r?\n/);
    if(/\.tech$/i.test(filename)||raw.some(s=>s.trim()==="lambda-tech 1")){
      const lines=raw.map(s=>s.split("#")[0].trim()).filter(Boolean);
      if(lines.shift()!=="lambda-tech 1")throw Error("Expected a Lambda .tech deck beginning with “lambda-tech 1”.");
      for(const line of lines){
        const [op,key,...v]=line.split(/\s+/);
        if(op==="name"){d.name=line.slice(5).trim();continue;}
        if(op==="param" && dimensionKeys.includes(key) && v.length===1){d[key]=Number(v[0]);continue;}
        if(op==="rule" && Object.hasOwn(layerMap,key) && v.length===3){
          const [width,space,enclosure]=v.map(Number);d.rules[key]={width,space,enclosure};continue;
        }
        throw Error("Unknown technology statement: "+line.slice(0,80));
      }
    }else{
      const lines=[];let found=false;const shared=new Map();
      for(const rawLine of raw){
        const s=rawLine.split(";")[0].trim();if(!s || s.startsWith("*"))continue;
        if(s[0]==="+" && lines.length)lines[lines.length-1]+=" "+s.slice(1);else lines.push(s);
      }
      const parameters=body=>{
        const entries=[];let rest=body.trim();
        while(rest){const m=/^([a-z]\w*)\s*=\s*([^,\s()]+)(?:[\s,]+|$)/i.exec(rest);
          if(!m)throw Error("Unsupported SPICE parameter expression: "+rest.slice(0,50));entries.push([m[1].toUpperCase(),spiceValue(m[2])]);rest=rest.slice(m[0].length);}
        return entries;
      };
      for(const line of lines){
        if(/^\.end$/i.test(line))continue;
        if(/^\.param\s/i.test(line)){
          const keys={LAMBDA_UM:"lambda",VDD:"vdd",CAREA:"carea",CFRINGE:"cfringe"};
          for(const [k,v] of parameters(line.replace(/^\.param\s+/i,""))){
            if(!Object.hasOwn(keys,k))throw Error("Unsupported .param "+k+".");d[keys[k]]=v;found=true;
          }continue;
        }
        const match=/^\.model\s+[\w.-]+\s+(NMOS|PMOS)(?:\s+|(?=\())(.+)$/i.exec(line);
        if(!match)throw Error("Supported .prm cards are .model (NMOS/PMOS Level 1), .param, and .end.");
        const n=match[1].toUpperCase()==="NMOS";let body=match[2].trim();
        if(body.startsWith("(")&&body.endsWith(")"))body=body.slice(1,-1);
        for(const [key,v] of parameters(body)){
          if(key==="LEVEL" && v===1)continue;
          if(key==="VTO"){d[n?"vtn":"vtp"]=n?v:-v;continue;}
          if(key==="KP"){d[n?"kpn":"kpp"]=v*1e6;continue;}
          const scale={TOX:1e9,XJ:1e9,CGSO:1e9,CGDO:1e9,CJ:1e3,CJSW:1e9};
          if(!Object.hasOwn(scale,key))throw Error("Unsupported model parameter "+key+"; the local solver uses the Level-1 subset.");
          const value=round(v*scale[key]);
          if(shared.has(key) && shared.get(key)!==value)throw Error("This educational deck uses a shared "+key+" for NMOS and PMOS.");
          shared.set(key,value);d[key.toLowerCase()]=value;
        }found=true;
      }
      if(!found)throw Error("No model or process parameters found.");
    }
    if(!validateDeck(d))throw Error("Process parameters or design rules exceed the supported ranges.");
    return d;
  }

  const right=r=>r.x+r.w, bottom=r=>r.y+r.h;
  const overlapLength=(a,b,c,d)=>Math.min(b,d)-Math.max(a,c);
  const overlaps=(a,b)=>a.x<right(b) && b.x<right(a) && a.y<bottom(b) && b.y<bottom(a);
  function touches(a,b){
    const x=overlapLength(a.x,right(a),b.x,right(b)), y=overlapLength(a.y,bottom(a),b.y,bottom(b));
    return x>=0 && y>=0 && (x>0 || y>0);
  }
  function expanded(r,n){return {x:r.x-n,y:r.y-n,w:r.w+2*n,h:r.h+2*n};}
  function intervals(rects,x){
    const input=rects.filter(r=>r.x<=x && right(r)>x).map(r=>[r.y,bottom(r)]).sort((a,b)=>a[0]-b[0]);
    const merged=[];
    for(const pair of input){const last=merged[merged.length-1];if(last && last[1]>=pair[0])last[1]=Math.max(last[1],pair[1]);else merged.push(pair);}
    return merged;
  }
  // Sweep into disjoint maximal x-strips. This preserves L-shaped masks and
  // avoids counting area twice where the author drew overlapping rectangles.
  function booleanTiles(first,second=[],op="union"){
    if(!first.length)return [];
    if(first.length===1 && !second.length)return op==="intersect"?[]:[{x:first[0].x,y:first[0].y,w:first[0].w,h:first[0].h}];
    const xs=[...new Set([...first,...second].flatMap(r=>[r.x,right(r)]))].sort((a,b)=>a-b);
    const out=[];let previous=new Map();
    for(let i=0;i<xs.length-1;i++){
      const x=xs[i],w=xs[i+1]-x,primary=intervals(first,x),clips=intervals(second,x),ys=[];
      for(const [lo,hi] of primary){
        let cursor=lo;
        for(const [a,b] of clips){if(b<=lo)continue;if(a>=hi)break;
          if(op==="intersect")ys.push([Math.max(a,lo),Math.min(b,hi)]);
          else if(cursor<a)ys.push([cursor,Math.min(a,hi)]);
          cursor=Math.max(cursor,b);
        }
        if(op!=="intersect" && cursor<hi)ys.push([cursor,hi]);
      }
      const next=new Map();for(const [y,y2] of ys){
        if(y2<=y)continue;const key=y+"/"+y2,prev=previous.get(key);
        if(prev){prev.w+=w;next.set(key,prev);}else{const r={x,y,w,h:y2-y};out.push(r);next.set(key,r);}
      }previous=next;
    }return out;
  }
  function unionFind(n){
    const parent=Array.from({length:n},(_,i)=>i);
    const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    return {find,join:(a,b)=>{parent[find(b)]=find(a);}};
  }
  function clusters(rects){
    const uf=unionFind(rects.length), order=rects.map((_,i)=>i).sort((a,b)=>rects[a].x-rects[b].x);
    for(let ai=0;ai<order.length;ai++){
      const a=order[ai];for(let bi=ai+1;bi<order.length;bi++){const b=order[bi];if(rects[b].x>right(rects[a]))break;if(touches(rects[a],rects[b]))uf.join(a,b);}
    }
    const groups=new Map();rects.forEach((r,i)=>{const k=uf.find(i);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);});return [...groups.values()];
  }
  function extents(rs){
    let x=Infinity,y=Infinity,x2=-Infinity,y2=-Infinity;
    for(const r of rs){x=Math.min(x,r.x);y=Math.min(y,r.y);x2=Math.max(x2,right(r));y2=Math.max(y2,bottom(r));}
    return {x,y,w:x2-x,h:y2-y};
  }
  function measure(tiles){
    let area=0,perimeter=0;
    for(let i=0;i<tiles.length;i++){
      const a=tiles[i];area+=a.w*a.h;perimeter+=2*(a.w+a.h);
      for(let j=0;j<i;j++){
        const b=tiles[j];
        if(a.x===right(b)||b.x===right(a))perimeter-=2*Math.max(0,overlapLength(a.y,bottom(a),b.y,bottom(b)));
        if(a.y===bottom(b)||b.y===bottom(a))perimeter-=2*Math.max(0,overlapLength(a.x,right(a),b.x,right(b)));
      }
    }return {area,perimeter};
  }
  const covers=(tiles,r)=>!booleanTiles([r],tiles.filter(t=>overlaps(t,r)),"subtract").length;
  function extractPassives(shapes,shapeNets,issue){
    const passives=[],caps=new Map();
    function add(type,p,n,value,shapes){
      const count=passives.filter(device=>device.type===type).length+1;
      const device={id:type+"FAB"+count,type,p,n,value,unit:type==="R"?"Ω":"fF",shapeIds:shapes};
      passives.push(device);return device;
    }
    const bodies=shapes.filter(s=>s.layer==="poly"&&s.pcellRole==="resistorBody");
    if(bodies.length){
      const leads=shapes.filter(s=>s.layer==="poly"&&s.pcellRole!=="resistorBody");
      for(const b of bodies){
        const alongX=b.w>b.h,u=alongX?"x":"y",du=alongX?"w":"h",v=alongX?"y":"x",dv=alongX?"h":"w";
        if(!Number.isFinite(b.sheetOhms)||b.sheetOhms<=0||b.w===b.h){issue(b,"Resistor body needs a positive sheet resistance and distinct length and width.");continue;}
        const ends=[b[u],b[u]+b[du]].map(edge=>leads.filter(s=>overlapLength(s[v],s[v]+s[dv],b[v],b[v]+b[dv])>0&&
          s[u]<=edge&&s[u]+s[du]>=edge).flatMap(s=>shapeNets[s.id]||[])).map(ns=>[...new Set(ns)]);
        if(ends.some(ns=>ns.length!==1)){issue(b,"Poly resistor needs one access net at each end.");continue;}
        const p=ends[0][0],n=ends[1][0];
        shapeNets[b.id]=[...new Set([p,n])];
        if(p===n){issue(b,"Poly resistor terminals are shorted.");continue;}
        if(leads.some(s=>overlaps(s,b))){issue(b,"Poly access overlaps the resistive body. Meet the ends at their edges.");continue;}
        add("R",p,n,b.sheetOhms*b[du]/b[dv],[b.id]);
      }
    }
    const fingers=shapes.filter(s=>s.pcellRole==="momFinger"&&isMetal(s.layer)),buses=shapes.filter(s=>s.pcellRole==="momBus"&&isMetal(s.layer));
    const connectedBus=new Map(fingers.map(f=>[f,buses.find(b=>b.layer===f.layer&&touches(f,b)&&shapeNets[f.id]?.[0]===shapeNets[b.id]?.[0])]));
    for(const a of fingers){
      const aBus=connectedBus.get(a);
      if(!aBus){issue(a,"MOM finger needs a connected bus.");continue;}
      const vertical=a.h>a.w,u=vertical?"x":"y",du=vertical?"w":"h",v=vertical?"y":"x",dv=vertical?"h":"w";
      // Walk toward positive u. Each adjacent edge contributes once, even after rotations and reflections.
      const candidates=fingers.filter(b=>b!==a&&b.layer===a.layer&&(b.h>b.w)===vertical&&b[u]>=a[u]+a[du]&&
        overlapLength(a[v],a[v]+a[dv],b[v],b[v]+b[dv])>0&&b[u]+b[du]/2>=aBus[u]&&b[u]+b[du]/2<=aBus[u]+aBus[du]);
      let b;for(const f of candidates)if(!b||f[u]<b[u])b=f;
      if(!b||a.momSide===b.momSide)continue;
      const bBus=connectedBus.get(b);
      if(!bBus||a[u]+a[du]/2<bBus[u]||a[u]+a[du]/2>bBus[u]+bBus[du])continue;
      const p=shapeNets[(a.momSide==="P"?a:b).id]?.[0],n=shapeNets[(a.momSide==="P"?b:a).id]?.[0];
      const gap=b[u]-a[u]-a[du],length=overlapLength(a[v],a[v]+a[dv],b[v],b[v]+b[dv]);
      if(!p||!n||p===n||gap<=0){issue(a,"MOM capacitor requires separated electrodes on two nets.");continue;}
      const key=JSON.stringify([p,n]),value=.008854*3.9*.25*length/gap;
      if(!caps.has(key))caps.set(key,{p,n,value:0,ids:new Set()});
      const c=caps.get(key);c.value+=value;c.ids.add(a.id);c.ids.add(b.id);
    }
    for(const c of caps.values())add("C",c.p,c.n,c.value,[...c.ids]);
    return passives;
  }
  function analyze(cell,deck=getDeck("scmos")){
    const shapes=cell.shapes,issues=[],seenIssues=new Set(),parts=[],channels=[],cuts=[],shapeNets=Object.create(null),shapeParts=new Map();
    const byLayer=Object.fromEntries(layers.map(l=>[l.id,[]]));
    for(const s of shapes){if(byLayer[s.layer])byLayer[s.layer].push(s);}
    function issue(s,msg){const key=s.id+"|"+msg;if(!seenIssues.has(key)){issues.push({id:s.id,msg});seenIssues.add(key);}}
    function addPart(layer,tiles,owners){
      const part={layer,tiles,owners,box:extents(tiles),...measure(tiles),edges:[]},i=parts.push(part)-1;
      for(const s of owners){if(!shapeParts.has(s.id))shapeParts.set(s.id,[]);shapeParts.get(s.id).push(i);}
      return i;
    }
    const polygons={};
    for(const l of layers){
      const list=byLayer[l.id],rule=deck.rules[l.id],groups=clusters(list);
      polygons[l.id]=groups.map(rs=>({owners:rs,tiles:booleanTiles(rs),box:extents(rs)}));
      for(const s of list){
        if(Math.min(s.w,s.h)<rule.width)issue(s,l.name+" width "+Math.min(s.w,s.h)+"λ is below "+rule.width+"λ.");
        if((isMetal(l.id) && lowerMetal(l.id)>deck.metals) || (l.id.startsWith("via") && Number(l.id.slice(3))>=deck.metals))
          issue(s,l.name+" exceeds the "+deck.metals+" metal levels in this teaching deck.");
      }
      // Compare disconnected polygons. Touching cut rectangles are distinct
      // openings and are checked even when they meet along an edge.
      const regions=isCut(l.id)?list.map(r=>({owners:[r],box:r,tiles:[r]})):polygons[l.id];
      const ordered=regions.slice().sort((a,b)=>a.box.x-b.box.x);
      for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++){
        const a=ordered[i],b=ordered[j];if(b.box.x>=right(a.box)+rule.space)break;
        if(b.box.y>=bottom(a.box)+rule.space || a.box.y>=bottom(b.box)+rule.space)continue;
        let close=false;
        for(const r of a.tiles){for(const t of b.tiles){
          const dx=Math.max(0,r.x-right(t),t.x-right(r)),dy=Math.max(0,r.y-bottom(t),t.y-bottom(r));
          if(Math.hypot(dx,dy)<rule.space){close=true;break;}
        }if(close)break;}
        if(close)issue(b.owners[0],l.name+" spacing to "+a.owners[0].id+" is below "+rule.space+"λ.");
      }
      // Width and spacing above see the whole continuous poly mask. Resistive poly is a two-terminal element.
      if(l.id==="poly"&&list.some(s=>s.pcellRole==="resistorBody"))
        polygons.poly=clusters(list.filter(s=>s.pcellRole!=="resistorBody")).map(rs=>({owners:rs,tiles:booleanTiles(rs),box:extents(rs)}));
      if(isMetal(l.id)||l.id==="poly")for(const region of polygons[l.id])region.part=addPart(l.id,region.tiles,region.owners);
    }
    const wells=polygons.well.flatMap(p=>p.tiles);
    for(const activeLayer of ["pactive","nactive"]){
      for(const island of polygons[activeLayer]){
        for(const shape of island.owners){
          if(activeLayer==="pactive"&&shape.guardTie==="substrate"){
            if(wells.some(w=>overlaps(shape,w)))issue(shape,"P+ substrate tap crosses an N-well.");
          }else if(activeLayer==="nactive"&&shape.guardTie==="well"){
            if(!covers(wells,expanded(shape,deck.rules.well.enclosure)))issue(shape,"N+ well tap needs N-well enclosure.");
          }else{
            if(activeLayer==="pactive" && !covers(wells,expanded(shape,deck.rules.well.enclosure)))issue(shape,"P+ diffusion needs "+deck.rules.well.enclosure+"λ N-well enclosure.");
            if(activeLayer==="nactive" && wells.some(w=>overlaps(shape,w)))issue(shape,"NMOS active crosses an N-well in the implicit-body model.");
          }
        }
        const polys=polygons.poly.filter(p=>overlaps(p.box,island.box));
        const free=booleanTiles(island.tiles,polys.flatMap(p=>p.tiles),"subtract");
        const regions=clusters(free).map(ts=>addPart(activeLayer,ts,island.owners.filter(s=>ts.some(t=>overlaps(s,t)))));
        for(const gate of polys){
          const crossing=booleanTiles(island.tiles,gate.tiles,"intersect");
          for(const segment of clusters(crossing)){
            const rect=extents(segment),gateOwners=gate.owners.filter(s=>segment.some(t=>overlaps(s,t)));
            const activeOwners=island.owners.filter(s=>segment.some(t=>overlaps(s,t)));
            const left=new Set(),rightSide=new Set(),top=new Set(),bottomSide=new Set();
            for(const idx of regions)for(const t of parts[idx].tiles){
              if(overlapLength(t.y,bottom(t),rect.y,bottom(rect))>0){
                if(right(t)===rect.x)left.add(idx);if(t.x===right(rect))rightSide.add(idx);
              }
              if(overlapLength(t.x,right(t),rect.x,right(rect))>0){
                if(bottom(t)===rect.y)top.add(idx);if(t.y===bottom(rect))bottomSide.add(idx);
              }
            }
            const horizontal=left.size===1 && rightSide.size===1 && !top.size && !bottomSide.size;
            const vertical=top.size===1 && bottomSide.size===1 && !left.size && !rightSide.size;
            if((!horizontal&&!vertical) || measure(segment).area!==rect.w*rect.h){
              issue(gateOwners[0],"Gate crossing needs a rectangular channel spanning its active strip.");continue;
            }
            const a=[...(horizontal?left:top)][0],b=[...(horizontal?rightSide:bottomSide)][0];
            const device={type:activeLayer==="pactive"?"PMOS":"NMOS",a,b,g:gate.part,gateId:gateOwners[0].id,
              activeId:activeOwners[0].id,gateIds:gateOwners.map(s=>s.id),activeIds:activeOwners.map(s=>s.id),
              bounds:rect,w:horizontal?rect.h:rect.w,l:horizontal?rect.w:rect.h};
            channels.push(device);parts[a].edges.push(device.w);parts[b].edges.push(device.w);
          }
        }
      }
    }
    const uf=unionFind(parts.length);
    for(const l of layers.filter(l=>isCut(l.id))){
      const n=Number(l.id.slice(3)),bottomLayers=l.id==="contact"?["poly","pactive","nactive"]:[metalId(n)];
      const topLayer=l.id==="contact"?"metal":metalId(n+1),margin=deck.rules[l.id].enclosure;
      for(const cut of byLayer[l.id]){
        const hit=[];
        parts.forEach((p,i)=>{if((p.layer===topLayer || bottomLayers.includes(p.layer)) && overlaps(cut,p.box) &&
          p.tiles.some(t=>overlaps(t,cut)))hit.push(i);});
        const uppers=hit.filter(i=>parts[i].layer===topLayer), lowers=hit.filter(i=>bottomLayers.includes(parts[i].layer));
        if(!uppers.length || !lowers.length)issue(cut,l.name+" needs both "+layerMap[topLayer].name+" and a lower conductor.");
        else{
          if(lowers.length>1 || uppers.length>1)issue(cut,l.name+" overlaps multiple separate conductors.");
          for(const i of hit)uf.join(hit[0],i);
        }
        for(const i of hit)if(!covers(parts[i].tiles,expanded(cut,margin)))issue(cut,l.name+" needs "+margin+"λ "+layerMap[parts[i].layer].name+" enclosure.");
        cuts.push({cut,hit});
      }
    }
    const groups=new Map();
    parts.forEach((p,i)=>{
      const key=uf.find(i);if(!groups.has(key))groups.set(key,{labels:new Set(),first:p.owners[0]});
      for(const s of p.owners)if(s.port)groups.get(key).labels.add(s.port.toUpperCase());
    });
    const taken=new Set([...groups.values()].flatMap(g=>[...g.labels])),named=new Set(),nets=new Map();let auto=0;
    for(const [key,g] of groups){
      const labels=[...g.labels];let name=labels[0];
      if(labels.length>1)issue(g.first,"Shorted ports: "+labels.join(" and ")+".");
      if(name && named.has(name)){issue(g.first,"Disconnected islands share port "+name+".");name=null;}
      if(!name){do{name="N"+(++auto);}while(taken.has(name));}
      named.add(name);nets.set(key,name);
    }
    const net=i=>nets.get(uf.find(i));
    for(const [id,indices] of shapeParts)shapeNets[id]=[...new Set(indices.map(net))];
    for(const {cut,hit} of cuts)shapeNets[cut.id]=[...new Set(hit.map(net))];
    const devices=channels.map((d,i)=>{
      const body=d.type==="PMOS"?"VDD":"GND";
      let source=d.a,drain=d.b;if(net(drain)===body)[source,drain]=[drain,source];
      const geom=idx=>{
        const p=parts[idx],total=p.edges.reduce((a,b)=>a+b,0),share=d.w/total;
        // Only field edges contribute sidewall perimeter; gate-facing edges
        // are excluded. Adjacent transistors share their junction by width.
        return [round(p.area*share*deck.lambda**2),round(Math.max(0,p.perimeter-total)*share*deck.lambda)];
      };
      const [ad,pd]=geom(drain),[as,ps]=geom(source);
      return {id:"M"+(i+1),type:d.type,drain:net(drain),source:net(source),gate:net(d.g),body,
        w:d.w,l:d.l,ad,as,pd,ps,gateId:d.gateId,activeId:d.activeId,gateIds:d.gateIds,activeIds:d.activeIds,bounds:d.bounds};
    });
    const caps=Object.create(null),junctionCaps=Object.create(null);
    for(const name of nets.values()){caps[name]=0;junctionCaps[name]=0;}
    parts.forEach((p,i)=>{
      const name=net(i),area=p.area*deck.lambda**2,per=p.perimeter*deck.lambda;
      if(isMetal(p.layer)||p.layer==="poly")caps[name]+=area*deck.carea+per*deck.cfringe;
      else{const field=Math.max(0,per-p.edges.reduce((a,b)=>a+b,0)*deck.lambda);junctionCaps[name]+=area*deck.cj+field*deck.cjsw;}
    });
    for(const k of Object.keys(caps)){caps[k]=round(caps[k]);junctionCaps[k]=round(junctionCaps[k]);}
    const diffusion=parts.flatMap((p,i)=>p.layer.endsWith("active")?[{ids:p.owners.map(s=>s.id),tiles:p.tiles,net:net(i)}]:[]);
    const passives=extractPassives(shapes,shapeNets,issue);
    const result={issues,devices,passives,nets:[...nets.values()],shapeNets,caps,junctionCaps,diffusion};
    result.netlist=exportSpice(cell,result,deck);return result;
  }
  function exportSpice(cell,result,deck=getDeck("scmos"),options={}){
    const node=n=>n==="GND"?"0":n,scaled=(v,suffix)=>round(v)+suffix;
    const lines=["* "+cell.name.replace(/[\r\n]/g," "),"* Lambda Layout | "+deck.name+" educational model | lambda = "+deck.lambda+" um",
      "* Geometry-derived MOS junctions; implicitly tied bodies. Wiring C uses area and perimeter.",""];
    for(const d of result.devices){
      lines.push([d.id,node(d.drain),node(d.gate),node(d.source),node(d.body),d.type,
        "W="+scaled(d.w*deck.lambda,"u"),"L="+scaled(d.l*deck.lambda,"u"),"AD="+scaled(d.ad,"p"),
        "AS="+scaled(d.as,"p"),"PD="+scaled(d.pd,"u"),"PS="+scaled(d.ps,"u")].join(" "));
    }
    for(const d of result.passives||[])lines.push([d.id,node(d.p),node(d.n),Number(d.value.toPrecision(8))+(d.type==="C"?"f":"")].join(" "));
    let nc=0;for(const [name,ff] of Object.entries(result.caps))if(name!=="GND" && ff>0)lines.push("CW"+(++nc)+" "+node(name)+" 0 "+scaled(ff,"f"));
    lines.push("",...modelCards(deck),"","* Example testbench","VSUP VDD 0 "+deck.vdd);
    const ports=new Set(cell.shapes.map(s=>s.port?.toUpperCase()).filter(Boolean));
    const gates=new Set(result.devices.map(d=>d.gate));
    const inputs=[...ports].filter(n=>gates.has(n)&&!["GND","VDD"].includes(n));
    if(ports.has("IN") && !inputs.includes("IN"))inputs.unshift("IN");
    const input=inputs.includes(options.input)?options.input:inputs[0];
    const output=result.nets.includes(options.output)?options.output:[...ports].find(n=>n==="OUT")||
      [...ports].find(n=>!inputs.includes(n)&&n!=="GND"&&n!=="VDD");
    const mode=input && ["op","tran","dc"].includes(options.analysis)?options.analysis:input?"tran":"op";
    const otherBias=cell.name==="NOR gate"?0:deck.vdd;
    for(const n of inputs){
      const configured=options.bias?.[n],defaultBias=n==="ENB"&&inputs.includes("EN")?0:otherBias;
      const v=Number.isFinite(configured)?Math.min(deck.vdd,Math.max(0,configured)):defaultBias;
      if(n===input&&mode==="tran")lines.push("VDRV_"+n+" "+node(n)+" 0 PULSE(0 "+deck.vdd+" 1n 50p 50p 2n 5n)");
      else lines.push("VDRV_"+n+" "+node(n)+" 0 "+(n===input&&mode==="dc"?0:v));
    }
    if(output&&output!=="GND"&&output!=="VDD")lines.push("CLOAD "+node(output)+" 0 5f");
    if(mode==="dc")lines.push(".dc VDRV_"+input+" 0 "+deck.vdd+" "+round(deck.vdd/100));
    else lines.push(mode==="tran"?".tran 5p 11n":".op");
    lines.push(".end");return lines.join("\n");
  }
  function validate(data){
    if(!data || ![1,2].includes(data.version) || typeof data.name!=="string" || !data.name.trim() || /[\r\n]/.test(data.name) || data.name.length>96 || !Array.isArray(data.shapes) || data.shapes.length>10000)return false;
    const ids=new Set();
    return data.shapes.every(s=>{
      if(!s || !Object.hasOwn(layerMap,s.layer) || typeof s.id!=="string" || !/^[a-zA-Z0-9_.-]{1,160}$/.test(s.id) || ids.has(s.id))return false;
      ids.add(s.id);
      return ["x","y","w","h"].every(k=>Number.isInteger(s[k]) && Math.abs(s[k])<=1000000) && s.w>0 && s.h>0 &&
        [s.port,s.routeNet].every(n=>n===undefined||n===""||(typeof n==="string" && /^[a-zA-Z][a-zA-Z0-9_]{0,95}$/.test(n)));
    });
  }
  root.LayoutModel={layers,layerMap,example,analyze,validate,decks,getDeck,validateDeck,importDeck,exportDeck,exportSpice};
  if(typeof module!=="undefined")module.exports=root.LayoutModel;
})(typeof window==="undefined"?globalThis:window);

