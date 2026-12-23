/* Integer-lambda teaching PCells. Mask rectangles are ordinary editable layout objects. */
(function(root){
  "use strict";
  const number=(key,label,value,min,max)=>({key,label,default:value,min,max,step:1});
  const choice=(key,label,value,items)=>({key,label,default:value,options:items.map(([value,label])=>({value,label}))});
  const catalog=[
    {id:"intermirror",name:"Interdigitated current mirror",group:"Matched devices",fields:[
      choice("type","Device","NMOS",[["NMOS","NMOS"],["PMOS","PMOS"]]),
      number("w","Finger width (λ)",16,6,64),number("l","Gate length (λ)",4,2,12),number("pairs","A/B pairs",4,1,12),
      choice("order","Finger order","abab",[["abab","AB AB · alternating"],["abba","AB BA · mirrored pairs"]])]},
    {id:"guard",name:"Guard ring",group:"Isolation",fields:[
      choice("tie","Body tie","substrate",[["substrate","P+ substrate · GND"],["well","N+ well · VDD"]]),
      number("innerW","Opening width (λ)",64,24,256),number("innerH","Opening height (λ)",48,24,256),
      number("band","Active band width (λ)",6,4,24),number("pitch","Maximum contact pitch (λ)",10,5,32)]},
    {id:"mom",name:"MOM finger capacitor",group:"Passives",fields:[
      number("pairs","Finger pairs",6,1,32),number("length","Finger overlap (λ)",40,12,160),number("width","Finger width (λ)",4,3,12),
      number("space","Finger spacing (λ)",4,3,16),choice("layer","Bottom metal","metal2",[["metal","Metal 1"],["metal2","Metal 2"],["metal3","Metal 3"],["metal4","Metal 4"]]),
      number("levels","Stacked metal layers",1,1,2)]},
    {id:"polyres",name:"Poly resistor",group:"Passives",fields:[
      number("length","Resistive length (λ)",80,16,512),number("width","Body width (λ)",4,2,16),number("sheet","Sheet resistance (Ω/□)",50,1,2000)]}
  ];
  function paramsFor(spec,raw){
    const p={};
    for(const f of spec.fields){
      const value=raw[f.key]===undefined?f.default:raw[f.key];
      if(f.options){if(!f.options.some(o=>o.value===value))throw Error("Invalid "+f.label.toLowerCase()+".");p[f.key]=value;}
      else{const n=Number(value);if(!Number.isInteger(n)||n<f.min||n>f.max)throw Error(f.label+" must be a whole number from "+f.min+" to "+f.max+".");p[f.key]=n;}
    }
    return p;
  }
  const mid=n=>Math.floor(n/2), fmt=n=>Number(n.toPrecision(5)),metal=i=>i===1?"metal":"metal"+i;
  const countText=(n,one,more)=>n+" "+(n===1?one:more);
  function make(kind,raw={},deck=root.LayoutModel.getDeck("scmos")){
    const spec=catalog.find(entry=>entry.id===kind);
    if(!spec)throw Error("Unknown analog PCell.");
    const p=paramsFor(spec,raw),cell={version:1,name:spec.name,shapes:[],pcell:{kind,params:{...p},summary:"",metrics:[]}};
    const rule=(layer,term)=>Math.ceil(deck.rules[layer][term]);
    let serial=0;
    function add(layer,x,y,w,h,attrs={}){
      const shape={id:"fab"+(++serial),layer,x,y,w,h,port:"",...attrs};
      cell.shapes.push(shape);return shape;
    }
    function square(layer,x,y,size,attrs){return add(layer,x-mid(size),y-mid(size),size,size,attrs);}
    function horiz(layer,x1,x2,y,width,attrs){return add(layer,Math.min(x1,x2)-mid(width),y-mid(width),Math.abs(x2-x1)+width,width,attrs);}
    function vert(layer,x,y1,y2,width,attrs){return add(layer,x-mid(width),Math.min(y1,y2)-mid(width),width,Math.abs(y2-y1)+width,attrs);}
    function metric(label,value){cell.pcell.metrics.push({label,value:String(value)});}
    const cut=rule("contact","width"),endPad=cut+2*rule("contact","enclosure");
    if(kind==="intermirror"){
      if(deck.metals<2)throw Error("The interdigitated mirror uses M1 and M2.");
      const via=rule("via1","width"),viaPad=via+2*rule("via1","enclosure");
      const m1=Math.max(4,rule("metal","width"),endPad,viaPad),m2=Math.max(4,rule("metal2","width"),viaPad);
      if(p.w<endPad||p.l<rule("poly","width"))throw Error("Increase finger width or gate length for the selected deck.");
      const active=p.type==="PMOS"?"pactive":"nactive",body=p.type==="PMOS"?"VDD":"GND";
      const stripe=2*(m1+rule("metal","space")+2),unit=3*stripe+2*p.l,cellPitch=unit+rule(active,"space")+4;
      const gy=-(endPad+6),ay=mid(p.w),railPitch=m2+rule("metal2","space")+4;
      const rails=new Map([["IREF",{y:gy-railPitch,xs:[]}],["IOUT",{y:gy-2*railPitch,xs:[]}],[body,{y:gy-3*railPitch,xs:[]}]]);
      if(active==="pactive"){const edge=Math.max(rule("well","enclosure"),3);add("well",-edge,-edge,cellPitch*(p.pairs-1)+unit+2*edge,Math.max(rule("well","width"),p.w+2*edge));}
      const matchGroups={A:[],B:[]},devices=[],sequence=[];
      function connect(net,x,y){const r=rails.get(net);vert("metal",x,y,r.y,m1,{routeNet:net});square("via1",x,r.y,via);r.xs.push(x);}
      for(let i=0;i<p.pairs;i++){
        const x=i*cellPitch,group=p.order==="abba"&&i%2?["B","A"]:["A","B"];sequence.push(group.join(""));
        add(active,x,0,unit,p.w,{id:"pair"+(i+1)+"_active"});
        for(let side=0;side<2;side++){
          const g=group[side],id=g+(i+1),gx=x+stripe+side*(p.l+stripe),gate=gx+mid(p.l),dx=x+mid(stripe)+(side?2*(stripe+p.l):0),drain=g==="A"?"IREF":"IOUT";
          const shape=add("poly",gx,gy-mid(endPad),p.l,p.w+4-gy+mid(endPad),{id:id+"_gate",routeNet:"IREF"});
          square("poly",gate,gy,endPad,{routeNet:"IREF"});square("contact",gate,gy,cut);connect("IREF",gate,gy);
          square("contact",dx,ay,cut);connect(drain,dx,ay);
          matchGroups[g].push(shape.id);devices.push({id,type:p.type,gate:"IREF",drain,source:body,body,w:p.w,l:p.l});
        }
        const sx=x+stripe+p.l+mid(stripe);square("contact",sx,ay,cut);connect(body,sx,ay);
      }
      for(const [net,r] of rails)horiz("metal2",Math.min(...r.xs)-4,Math.max(...r.xs)+4,r.y,m2,{port:net,routeNet:net});
      cell.designKind="mirror";cell.designParams={type:p.type,w:p.w,l:p.l,fingers:2*p.pairs};
      cell.designIntent={name:cell.name,devices,ports:["IREF","IOUT",body]};cell.matchGroups=matchGroups;
      cell.pcell.summary="Each A/B pair shares a source diffusion. A is diode-connected and B drives IOUT.";
      metric("Placement",sequence.join(" "));metric("Mirror ratio","1 : 1");metric("W per branch",fmt(p.pairs*p.w*deck.lambda)+" µm");
    }else if(kind==="guard"){
      const isWell=p.tie==="well",active=isWell?"nactive":"pactive",net=isWell?"VDD":"GND";
      if(p.band<Math.max(rule(active,"width"),rule("metal","width"),endPad))throw Error("The ring band is too narrow for this deck.");
      const outerW=p.innerW+2*p.band,outerH=p.innerH+2*p.band;
      function ring(layer,x,y,w,h,b,attrs){
        add(layer,x,y,w,b,attrs);add(layer,x,y+h-b,w,b,attrs);
        add(layer,x,y+b,b,h-2*b,attrs);add(layer,x+w-b,y+b,b,h-2*b,attrs);
      }
      if(isWell){
        const margin=Math.max(rule("well","enclosure"),Math.ceil((rule("well","width")-p.band)/2));
        if(Math.min(p.innerW,p.innerH)<=2*margin)throw Error("Increase the ring opening for this well enclosure.");
        ring("well",-margin,-margin,outerW+2*margin,outerH+2*margin,p.band+2*margin);
      }
      ring(active,0,0,outerW,outerH,p.band,{guardTie:p.tie});ring("metal",0,0,outerW,outerH,p.band,{routeNet:net});
      cell.shapes.at(-1).port=net;
      const left=mid(p.band),right=outerW-p.band+left,top=mid(p.band),bottom=outerH-p.band+top;
      const minPitch=cut+rule("contact","space");
      function coordinates(a,b){const count=Math.ceil((b-a)/p.pitch);if(Math.floor((b-a)/count)<minPitch)throw Error("Contact pitch is too small for this deck.");return Array.from({length:count+1},(_,i)=>Math.round(a+(b-a)*i/count));}
      const xs=coordinates(left,right),ys=coordinates(top,bottom);
      for(const x of xs){square("contact",x,top,cut);square("contact",x,bottom,cut);}
      for(const y of ys.slice(1,-1)){square("contact",left,y,cut);square("contact",right,y,cut);}
      cell.pcell.summary="Continuous "+(isWell?"N+ well":"P+ substrate")+" tap with a contacted M1 strap on "+net+".";
      metric("Active opening",fmt(p.innerW*deck.lambda)+" × "+fmt(p.innerH*deck.lambda)+" µm");metric("Contact cuts",2*(xs.length+ys.length-2));metric("Body rail",net);
    }else if(kind==="mom"){
      const first=p.layer==="metal"?1:Number(p.layer.slice(5)),last=first+p.levels-1;
      if(last>deck.metals)throw Error("The requested capacitor stack exceeds the active deck’s metal count.");
      const width=p.width,gap=p.space,n=2*p.pairs,span=n*width+(n-1)*gap;
      const cutLayer="via"+first,via=rule(cutLayer,"width"),landing=via+2*rule(cutLayer,"enclosure");
      const bus=Math.max(width,p.levels>1?landing:width,rule(metal(last),"width")),top=bus+p.length+2*gap;
      for(let level=first;level<=last;level++){
        const layer=metal(level);
        if(width<rule(layer,"width")||gap<rule(layer,"space"))throw Error("Increase finger width or spacing for "+root.LayoutModel.layerMap[layer].name+".");
        for(const [y,net] of [[0,"CP"],[top,"CN"]])add(layer,0,y,span,bus,{port:level===first?net:"",routeNet:net,pcellRole:"momBus"});
        for(let i=0;i<n;i++){
          const net=i%2?"CN":"CP",y=i%2?bus+gap:bus;
          add(layer,i*(width+gap),y,width,p.length+gap,{routeNet:net,pcellRole:"momFinger",momSide:i%2?"N":"P"});
        }
      }
      if(p.levels>1){
        square(cutLayer,mid(landing),mid(bus),via);
        square(cutLayer,span-(landing-mid(landing)),top+mid(bus),via);
      }
      const estimate=p.levels*(n-1)*p.length/gap*.008854*3.9*.25;
      cell.pcell.summary="Lateral sidewall estimate uses dielectric εr = 3.9 and a teaching metal thickness of 0.25 µm.";
      metric("Coupling estimate",fmt(estimate)+" fF");metric("Geometry",countText(n,"finger","fingers")+" × "+countText(p.levels,"layer","layers"));metric("Terminals","CP, CN");
    }else{
      if(p.width<rule("poly","width"))throw Error("Increase resistor width for the active deck.");
      if(p.length<=p.width)throw Error("Length must exceed width to resolve both resistor ends.");
      const pad=Math.max(p.width,endPad,rule("metal","width")),top=mid(p.width)-mid(pad);
      add("poly",0,0,p.length,p.width,{pcellRole:"resistorBody",sheetOhms:p.sheet});
      for(const [x,net] of [[-pad,"RP"],[p.length,"RN"]]){
        add("poly",x,top,pad,pad,{routeNet:net});add("metal",x,top,pad,pad,{port:net,routeNet:net});square("contact",x+mid(pad),top+mid(pad),cut);
      }
      cell.pcell.summary="Resistance uses the body length between the two poly access pads and the supplied sheet resistance.";
      metric("Resistance",fmt(p.sheet*p.length/p.width)+" Ω");metric("Squares",fmt(p.length/p.width));metric("Sheet resistance",p.sheet+" Ω/□");
    }
    return cell;
  }
  const api={catalog,make};
  root.FabCells=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);
