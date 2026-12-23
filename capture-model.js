(function(root){
  "use strict";
  const kinds=["pmos","nmos","resistor","capacitor","port","vdd","gnd","junction"];
  const mos=k=>k==="pmos"||k==="nmos";
  const passive=k=>k==="resistor"||k==="capacitor";
  const idOK=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(s);
  const netOK=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(s);
  const keys=c=>mos(c.kind)?["G","D","S","B"]:passive(c.kind)?["P","N"]:[c.kind==="junction"?"J":"P"];
  const bulk=c=>c.kind==="pmos"?"VDD":"GND";
  const pin=(c,k)=>c.id+"."+k;
  const blank=(name="Untitled schematic")=>({version:1,name,parts:[],wires:[]});
  const clone=x=>JSON.parse(JSON.stringify(x));
  function nextId(prefix,items){const used=new Set(items.map(v=>v.id));let n=1;while(used.has(prefix+n))n++;return prefix+n;}
  function part(kind,x,y,items){
    const id=nextId(({pmos:"MP",nmos:"MN",resistor:"R",capacitor:"C",port:"P",vdd:"V",gnd:"G",junction:"J"})[kind],items);
    const p={id,kind,x,y};if(mos(kind))Object.assign(p,{w:kind==="pmos"?16:8,l:4});
    if(kind==="resistor")Object.assign(p,{length:80,width:4,sheet:50});
    if(kind==="capacitor")Object.assign(p,{length:40,pairs:6,width:4,space:4});
    if(kind==="port"){p.name=nextId("PIN",items.filter(q=>q.kind==="port").map(q=>({id:q.name})));p.direction="input";}
    return p;
  }
  function connect(d,a,b){
    if(a===b||d.wires.some(w=>(w.a===a&&w.b===b)||(w.a===b&&w.b===a)))return false;
    d.wires.push({id:nextId("W",d.wires),a,b});return true;
  }
  function pinPos(c,k){
    const s=c.kind==="pmos"?-1:1;
    const off=mos(c.kind)?({G:[-48,0],B:[48,0],S:[12,48*s],D:[12,-48*s]})[k]:passive(c.kind)?[k==="P"?-48:48,0]:[0,0];
    return {x:c.x+off[0],y:c.y+off[1]};
  }
  function valid(d){
    if(!d||d.version!==1||typeof d.name!=="string"||!d.name.trim()||d.name.length>96||!Array.isArray(d.parts)||d.parts.length>240||!Array.isArray(d.wires)||d.wires.length>720)return false;
    const ids=new Set(),pins=new Set();
    for(const c of d.parts){
      if(!c||!kinds.includes(c.kind)||!idOK(c.id)||ids.has(c.id)||![c.x,c.y].every(v=>Number.isInteger(v)&&Math.abs(v)<=20000))return false;
      if(mos(c.kind)&&![c.w,c.l].every(Number.isFinite))return false;
      if(passive(c.kind)&&![c.length,c.width,...(c.kind==="resistor"?[c.sheet]:[c.pairs,c.space])].every(Number.isInteger))return false;
      if(c.kind==="port"&&(typeof c.name!=="string"||c.name.length>48||!["input","output","io"].includes(c.direction)))return false;
      ids.add(c.id);keys(c).forEach(k=>pins.add(pin(c,k)));
    }
    if(d.matches!==undefined){
      if(!Array.isArray(d.matches)||d.matches.length>d.parts.length/2)return false;
      const used=new Set();for(const m of d.matches){
        const a=d.parts.find(c=>c.id===m?.a),b=d.parts.find(c=>c.id===m?.b);
        if(!a||!b||a===b||!mos(a.kind)||b.kind!==a.kind||used.has(a.id)||used.has(b.id))return false;
        used.add(a.id);used.add(b.id);
      }
    }
    for(const w of d.wires){if(!w||!idOK(w.id)||ids.has(w.id)||w.a===w.b||!pins.has(w.a)||!pins.has(w.b))return false;ids.add(w.id);}
    return true;
  }
  function inverter(){
    const d=blank("CMOS inverter");d.parts=[
      {id:"MP1",kind:"pmos",x:360,y:144,w:16,l:4},{id:"MN1",kind:"nmos",x:360,y:336,w:8,l:4},
      {id:"P1",kind:"port",name:"IN",direction:"input",x:132,y:240},{id:"P2",kind:"port",name:"OUT",direction:"output",x:564,y:240},
      {id:"V1",kind:"vdd",x:372,y:60},{id:"G1",kind:"gnd",x:372,y:420},
      {id:"J1",kind:"junction",x:252,y:240},{id:"J2",kind:"junction",x:372,y:240}];
    for(const [a,b] of [["P1.P","J1.J"],["J1.J","MP1.G"],["J1.J","MN1.G"],["V1.P","MP1.S"],["MP1.D","J2.J"],["MN1.D","J2.J"],["J2.J","P2.P"],["MN1.S","G1.P"]])connect(d,a,b);
    return d;
  }
  function compile(d){
    if(!valid(d))throw Error("Invalid schematic structure.");
    const issues=[],links=new Map(),degree=new Map(),anchors=new Map(),external=new Set(),wireNets=new Map();
    function findRoot(k){let r=k;while(links.get(r)!==r)r=links.get(r);while(k!==r){const n=links.get(k);links.set(k,r);k=n;}return r;}
    function join(a,b){links.set(findRoot(a),findRoot(b));}
    function anchor(k,name){if(anchors.has(name))join(k,anchors.get(name));else anchors.set(name,k);}
    function issue(part,message){issues.push({part,message});}
    for(const c of d.parts){
      keys(c).forEach(k=>{const ref=pin(c,k);links.set(ref,ref);degree.set(ref,0);});
      if(mos(c.kind)){
        if(!Number.isInteger(c.w)||c.w<6||c.w>128||!Number.isInteger(c.l)||c.l<2||c.l>32)issue(c.id,"Use integer W of 6–128λ and L of 2–32λ.");
        anchor(pin(c,"B"),bulk(c));
      }else if(passive(c.kind)){
        const spec=root.FabCells.catalog.find(e=>e.id===(c.kind==="resistor"?"polyres":"mom"));
        for(const f of spec.fields)if(c[f.key]!==undefined&&(c[f.key]<f.min||c[f.key]>f.max))issue(c.id,c.id+" "+f.label+" must be "+f.min+"–"+f.max+".");
      }else if(c.kind!=="junction"){
        const label=c.kind==="port"?c.name.toUpperCase():c.kind.toUpperCase();
        if(!netOK(label)){issue(c.id,"Enter a net name starting with a letter, using letters, digits or underscores.");continue;}
        external.add(label);anchor(pin(c,"P"),label);
      }
    }
    for(const w of d.wires){join(w.a,w.b);degree.set(w.a,degree.get(w.a)+1);degree.set(w.b,degree.get(w.b)+1);}
    const names=new Map(),pinNets=new Map(),devicePins=new Map();
    for(const [name,k] of anchors){const r=findRoot(k);if(names.has(r)&&names.get(r)!==name)issue(k.split(".")[0],"Conflicting net labels "+names.get(r)+" and "+name+".");else names.set(r,name);}
    const used=new Set(anchors.keys());let counter=0;
    for(const c of d.parts)for(const k of keys(c)){
      const key=pin(c,k),r=findRoot(key);if(!names.has(r)){let n;do{n="NET"+(++counter);}while(used.has(n));names.set(r,n);used.add(n);}
      pinNets.set(key,names.get(r));
      if(mos(c.kind)||passive(c.kind)){devicePins.set(r,(devicePins.get(r)||0)+1);if(k!=="B"&&!degree.get(key))issue(c.id,c.id+"."+k+" needs a wire.");}
    }
    for(const c of d.parts)if(!mos(c.kind)&&!passive(c.kind)){
      const key=pin(c,keys(c)[0]);if(c.kind==="junction"&&degree.get(key)<2)issue(c.id,"Junction "+c.id+" needs two connections.");
      else if(!devicePins.has(findRoot(key)))issue(c.id,(c.name||c.id)+" has no device connection.");
    }
    for(const w of d.wires)wireNets.set(w.id,pinNets.get(w.a));
    const devices=d.parts.filter(p=>mos(p.kind)).map(c=>({id:c.id,type:c.kind.toUpperCase(),w:c.w,l:c.l,gate:pinNets.get(pin(c,"G")),drain:pinNets.get(pin(c,"D")),source:pinNets.get(pin(c,"S")),body:pinNets.get(pin(c,"B"))}));
    for(const m of devices)for(const net of [m.gate,m.drain,m.source])if(net==="VDD"||net==="GND")external.add(net);
    const passives=d.parts.filter(c=>passive(c.kind)).map(c=>({...c,p:pinNets.get(pin(c,"P")),n:pinNets.get(pin(c,"N"))}));
    for(const c of passives)if(c.p===c.n)issue(c.id,c.id+" has both terminals on the same net.");
    if(!devices.length&&!passives.length)issue(null,"Place at least one transistor, resistor or capacitor.");
    return {issues,devices,passives,ports:[...external],pinNets,wireNets,nets:[...new Set(pinNets.values())]};
  }
  function fromExtraction(result,cell){
    const d=blank(cell.name.slice(0,96)),points=new Map(),ports=new Set(cell.shapes.map(s=>s.port).filter(Boolean));
    if(!result.devices.length&&!result.passives?.length)throw Error("This layout has no extracted devices.");
    const add=(net,key)=>{if(!points.has(net))points.set(net,[]);points.get(net).push(key);};
    result.devices.forEach((v,i)=>{
      const c={id:v.id,kind:v.type.toLowerCase(),x:180+264*(i%4),y:144+216*Math.floor(i/4),w:v.w,l:v.l};d.parts.push(c);
      for(const [key,net] of [["G",v.gate],["D",v.drain],["S",v.source]])add(net,pin(c,key));
    });
    for(const [i,v] of (result.passives||[]).entries()){
      const k=result.devices.length+i,c=part(v.type==="R"?"resistor":"capacitor",180+264*(k%4),144+216*Math.floor(k/4),d.parts);
      const shapes=cell.shapes.filter(s=>v.shapeIds.includes(s.id)),first=shapes[0];
      if(v.type==="R"&&first)Object.assign(c,{length:Math.max(first.w,first.h),width:Math.min(first.w,first.h),sheet:first.sheetOhms});
      if(v.type==="C"&&first){
        const fingers=shapes.filter(s=>s.layer===first.layer),vertical=first.h>first.w,axis=vertical?"x":"y";
        const sorted=fingers.slice().sort((a,b)=>a[axis]-b[axis]),width=Math.min(first.w,first.h),space=sorted.length>1?sorted[1][axis]-sorted[0][axis]-width:4;
        Object.assign(c,{pairs:Math.max(1,Math.floor(sorted.length/2)),width,space,length:Math.max(first.w,first.h)-space});
      }
      d.parts.push(c);add(v.p,pin(c,"P"));add(v.n,pin(c,"N"));
    }
    for(const s of ports)if(!points.has(s))points.set(s,[]);
    let i=0;for(const [name,list] of points){
      if(ports.has(name)||name==="VDD"||name==="GND"){const kind=["VDD","GND"].includes(name)?name.toLowerCase():"port",c=part(kind,132+i%6*144,288+216*Math.floor((result.devices.length+(result.passives?.length||0)-1)/4)+Math.floor(i/6)*72,d.parts);if(kind==="port"){c.name=name;c.direction="io";}d.parts.push(c);list.push(pin(c,"P"));i++;}
      for(let j=1;j<list.length;j++)connect(d,list[0],list[j]);
    }
    if(!valid(d))throw Error("The extracted circuit exceeds the editable sheet limits.");
    return d;
  }
  function layout(d,deck,route=true){
    const s=compile(d);if(s.issues.length)throw Error(s.issues[0].message);
    if(route&&deck.metals<2)throw Error("Connected layout needs two metal layers. Choose Place for routing or a two-metal deck.");
    const cell={version:1,name:d.name,shapes:[],schematicDraft:clone(d),schematicSource:clone(d),designIntent:{name:d.name,devices:s.devices,ports:s.ports}};
    const tracks=new Map(),labels=new Set(s.ports),named=new Set();
    const cut=Math.ceil(deck.rules.contact.width),enc=Math.ceil(deck.rules.contact.enclosure),pad=cut+2*enc;
    const via=Math.ceil(deck.rules.via1.width),landing=via+2*Math.ceil(deck.rules.via1.enclosure);
    const m1=Math.max(4,pad,landing,Math.ceil(deck.rules.metal.width)),m2=Math.max(4,landing,Math.ceil(deck.rules.metal2.width));
    const gap=Math.max(6,Math.ceil(deck.rules.metal.space)+2),stripe=2*(m1+gap),wellMargin=Math.max(5,Math.ceil(deck.rules.well.enclosure));
    let owner="",sequence=0;
    function rect(layer,x,y,w,h,opts={}){cell.shapes.push({component:owner,genKey:owner+"."+ ++sequence,id:"s"+(cell.shapes.length+1),layer,x,y,w,h,port:"",...opts});}
    function square(layer,x,y,size,opts){rect(layer,x-Math.floor(size/2),y-Math.floor(size/2),size,size,opts);}
    function port(name){if(!labels.has(name)||named.has(name))return "";named.add(name);return name;}
    let x=0;
    for(const dev of s.devices){
      owner=dev.id;sequence=0;
      const w=dev.w,l=dev.l,y=0,gate=x+stripe,cx=gate+Math.floor(l/2),total=2*stripe+l,active=dev.type==="PMOS"?"pactive":"nactive";
      if(w<pad||l<deck.rules.poly.width)throw Error(dev.id+" dimensions are below this deck’s contact enclosure or poly width.");
      if(dev.type==="PMOS")rect("well",x-wellMargin,y-wellMargin,total+2*wellMargin,w+2*wellMargin);
      rect(active,x,y,total,w,{id:dev.id+"_active"});
      const gy=-(pad+8);
      rect("poly",gate,gy-Math.ceil(pad/2),l,w+4-gy+Math.ceil(pad/2),{id:dev.id+"_gate",routeNet:dev.gate});
      square("poly",cx,gy,pad,{routeNet:dev.gate});
      let terminalIndex=0;
      for(const [net,px,py] of [[dev.source,x+stripe/2,Math.floor(w/2)],[dev.gate,cx,gy],[dev.drain,gate+l+stripe/2,Math.floor(w/2)]]){
        if(!tracks.has(net))tracks.set(net,{y:gy-pad-14-tracks.size*(m2+Math.ceil(deck.rules.metal2.space)+5),xs:[]});
        const terminal=["S","G","D"][terminalIndex++];const track=tracks.get(net);track.xs.push(px);
        square("contact",px,py,cut);
        if(route){rect("metal",px-Math.floor(m1/2),track.y-Math.floor(m1/2),m1,py-track.y+m1,{routeNet:net,trackDrop:true,terminal});square("via1",px,track.y,via,{trackVia:true,terminal,branchNet:net});}
        else square("metal",px,py,m1,{routeNet:net,port:port(net)});
      }
      x+=total+2*wellMargin+Math.ceil(deck.rules.well.space)+16;
    }
    for(const c of s.passives){
      owner=c.id;sequence=0;
      const cap=c.kind==="capacitor",raw=cap?{...c,layer:"metal",levels:1}:c;
      const template=root.FabCells.make(cap?"mom":"polyres",raw,deck),left=Math.min(...template.shapes.map(v=>v.x));
      const shift=x-left+2*(m1+gap),minX=x+gap,maxX=shift+Math.max(...template.shapes.map(v=>v.x+v.w))+m1+gap;
      const term=n=>n.endsWith("P")?c.p:c.n;
      for(const v of template.shapes){
        const {id,layer,x:lx,y,w,h,port:terminal,routeNet,...extra}=v;
        rect(layer,shift+lx,y,w,h,{...extra,routeNet:routeNet?term(routeNet):""});
        if(!terminal)continue;
        const net=term(terminal),py=y+Math.floor(h/2),start=shift+lx+(terminal.endsWith("P")?Math.floor(m1/2):w-Math.ceil(m1/2));
        const px=terminal.endsWith("P")?minX:maxX;
        rect("metal",Math.min(px,start)-Math.floor(m1/2),py-Math.floor(m1/2),Math.abs(start-px)+m1,m1,{routeNet:net,port:route?"":port(net)});
        if(route){
          if(!tracks.has(net))tracks.set(net,{y:-(pad+8)-pad-14-tracks.size*(m2+Math.ceil(deck.rules.metal2.space)+5),xs:[]});
          const t=tracks.get(net);t.xs.push(px);rect("metal",px-Math.floor(m1/2),t.y-Math.floor(m1/2),m1,py-t.y+m1,{routeNet:net});
          square("via1",px,t.y,via,{routeNet:net});
        }
      }
      x=maxX+2*(m1+gap);
    }
    if(d.matches?.length)cell.matches=clone(d.matches);
    cell.captureRouting=route?"connected":"placed";
    if(route)for(const [net,t] of tracks){owner="";sequence=0;const a=Math.min(...t.xs),b=Math.max(...t.xs);rect("metal2",a-Math.floor(m2/2),t.y-Math.floor(m2/2),b-a+m2,m2,{port:port(net),routeNet:net,genKey:"bus."+net});}
    if(!root.LayoutModel.validate(cell)||cell.shapes.length>2600)throw Error("This design exceeds the interactive layout limits.");
    return cell;
  }
  function rcFilter(){
    const d=blank("RC low-pass filter");
    for(const [kind,x,y] of [["port",84,156],["resistor",216,156],["junction",336,156],["port",456,156],["capacitor",384,264],["gnd",492,264]]){
      const c=part(kind,x,y,d.parts);if(kind==="port"){c.name=x===84?"IN":"OUT";c.direction=x===84?"input":"output";}d.parts.push(c);
    }
    for(const [a,b] of [["P1.P","R1.P"],["R1.N","J1.J"],["J1.J","P2.P"],["J1.J","C1.P"],["C1.N","G1.P"]])connect(d,a,b);
    return d;
  }
  const api={blank,inverter,rcFilter,passive,part,keys,pin,pinPos,mos,valid,compile,layout,connect,nextId,fromExtraction,clone};
  root.SchematicDesign=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);
