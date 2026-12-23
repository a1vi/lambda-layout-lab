(() => {
  "use strict";
  const NS="http://www.w3.org/2000/svg";
  function node(tag,attrs={},text=""){const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(text)el.textContent=text;return el;}
  function mount(host,{result,deck,probe,onProbe,compact=false,onHover}){
    host.innerHTML=compact?"":'<div class="schematicbar"><span>Four-terminal CMOS</span><small>Dots mark electrical junctions. Select a device or net to locate it in the layout.</small></div>';
    const passives=result.passives||[];
    if(!result.devices.length&&!passives.length&&!result.nets.length){host.insertAdjacentHTML("beforeend",'<p class="empty">Draw a conductor or a device to see the extracted circuit.</p>');return ()=>{};}
    const nets=[...new Set([...result.nets,...result.devices.flatMap(d=>[d.body,d.gate,d.source,d.drain])])],colors=["#96c5fe","#f1b679","#b6dd88","#e895ac","#b5a3f6","#7fceb8"];
    const busEnd=55+nets.length*26,mosX=busEnd+(compact?38:94),w=mosX+(compact?164:195),h=85+result.devices.length*132+passives.length*90;
    const scroll=document.createElement("div");scroll.className="schematic-scroll";host.append(scroll);
    const svg=node("svg",{viewBox:"0 0 "+w+" "+h,width:w,height:h,role:"group","aria-label":"Extracted four terminal transistor schematic"});scroll.append(svg);
    const title=node("title",{},"Extracted transistor network");svg.append(title);
    function path(g,d,attrs={}){g.append(node("path",{d,fill:"none",stroke:"currentColor","stroke-width":1.7,...attrs}));}
    function txt(g,x,y,s,attrs={}){g.append(node("text",{x,y,fill:"currentColor","font-size":12,...attrs},s));}
    const elements=[];
    function target(g,obj,name){elements.push({g,obj});g.dataset.kind=obj.device?"device":"net";g.setAttribute("role","button");g.setAttribute("tabindex","0");g.setAttribute("aria-label",name);g.style.cursor="pointer";g.onclick=()=>onProbe(obj);g.onkeydown=e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();onProbe(obj);}};
      if(onHover){g.onpointerenter=()=>onHover(obj);g.onfocus=()=>onHover(obj);g.onpointerleave=()=>onHover(null);g.onblur=()=>onHover(null);}
      g.append(node("title",{},name));}
    const mirror=compact&&result.devices.length===4&&!passives.length&&nets.length===3&&result.devices.every(d=>d.type==="NMOS"&&d.source==="GND"&&d.body==="GND"&&d.gate==="IREF"&&["IREF","IOUT"].includes(d.drain))&&result.devices.filter(d=>d.drain==="IREF").length===2;
    const pmos=result.devices.find(d=>d.type==="PMOS"),nmos=result.devices.find(d=>d.type==="NMOS");
    const broken=pmos&&nmos&&pmos.drain!==nmos.drain&&nets.length===5&&pmos.drain==="N1"&&nmos.drain==="OUT";
    const inverter=compact&&result.devices.length===2&&(nets.length===4||broken)&&!passives.length&&pmos&&nmos&&
      pmos.gate===nmos.gate&&(broken||pmos.drain===nmos.drain)&&pmos.body===pmos.source&&nmos.body===nmos.source&&
      [pmos.gate,pmos.drain,pmos.source,nmos.source].every(v=>v&&v.length<=8);
    if(inverter){
      svg.classList.add("compact-mirror");svg.setAttribute("viewBox","0 0 334 208");
      function segment(net,color,route,labelX,labelY,anchor){
        const g=node("g",{color});svg.append(g);path(g,route,{"stroke-width":1.8});
        path(g,route,{stroke:"transparent","stroke-width":10});
        txt(g,labelX,labelY,net,{"text-anchor":anchor,"font-size":14,"font-weight":650});
        target(g,{net},"Locate net "+net+" in layout");return g;
      }
      const input=segment(pmos.gate,"#75e0c1","M60 104H95M136 61H95V147H136",54,109,"end");
      const output=segment(nmos.drain,"#e9bd81",broken?"M160 129V114H269":"M160 79V129 M160 104H269",275,broken?119:109,"start");
      input.append(node("circle",{cx:95,cy:104,r:3.5,fill:"currentColor"}));
      if(broken){
        const end=segment(pmos.drain,"#ffa491","M160 79V94H200",207,98,"start");
        for(const [g,y] of [[end,94],[output,114]])g.append(node("circle",{cx:160,cy:y,r:3.5,fill:"#14171f",stroke:"currentColor","stroke-width":1.8}));
      }else output.append(node("circle",{cx:160,cy:104,r:3.5,fill:"currentColor"}));
      segment(pmos.source,"#ed99aa","M160 24V43 M145 24H175 M160 34H184V61H148",160,17,"middle");
      segment(nmos.source,"#8db4fa","M160 165V184 M147 184H173 M152 189H168 M157 194H163 M160 174H184V147H148",191,190,"start");
      for(const [d,y] of [[pmos,61],[nmos,147]]){
        const g=node("g",{color:"#e0e6f3",transform:"translate(0 "+y+")"});svg.append(g);
        g.append(node("rect",{class:"mos-hit",x:123,y:-22,width:160,height:44,rx:4,fill:"transparent"}));
        path(g,"M136 -20V20 M146 -22v12m0 4v12m0 4v12 M146 -16h14v-2 M146 16h14v2",{"stroke-width":2.3});
        g.append(node("path",{d:d===pmos?"M156 -5l9 5-9 5Z":"M162 -5l-9 5 9 5Z",fill:"currentColor"}));
        txt(g,202,-4,d.id+"  "+d.type,{"font-size":14,"font-weight":650});
        txt(g,202,13,Number((d.w*deck.lambda).toFixed(3))+" / "+Number((d.l*deck.lambda).toFixed(3))+" µm",{"font-size":12,fill:"#a7b4c7"});
        target(g,{device:d.id},"Locate "+d.id+" "+d.type+" in layout");
      }
    }else if(mirror){
      svg.classList.add("compact-mirror");svg.setAttribute("viewBox","0 0 344 200");
      function rail(net,color,d){
        const g=node("g",{color});svg.append(g);
        path(g,d,{"stroke-width":1.6});path(g,d,{stroke:"transparent","stroke-width":10});target(g,{net},"Locate net "+net+" in layout");return g;
      }
      const ref=rail("IREF","#77e3c2","M96 29V41H44V72 M96 41h40v31 M96 41v15H17v47H25 M109 103V56H17 M201 103V56H109 M285 103V56H201");
      const out=rail("IOUT","#d7aa74","M247 29V41H228V72 M247 41h65V72");
      const gnd=rail("GND","#84aefe","M44 131v20h268v-20M136 131v20M228 131v20M173 151v16m-13 0h26m-21 5h16m-11 5h6");
      function dot(g,x,y){g.append(node("circle",{cx:x,cy:y,r:3,fill:"currentColor"}));}
      for(const [x,y] of [[96,41],[96,56],[109,56],[201,56]])dot(ref,x,y);dot(out,247,41);
      for(const x of [136,173,228])dot(gnd,x,151);
      for(const [g,x,y,name] of [[ref,96,21,"IREF"],[out,247,21,"IOUT"],[gnd,173,194,"GND"]])txt(g,x,y,name,{"text-anchor":"middle","font-weight":600,"font-size":13});
      const sorted=result.devices.slice().sort((a,b)=>b.drain.localeCompare(a.drain));
      for(const [i,d] of sorted.entries()){
        const x=[44,136,228,312][i],g=node("g",{color:"#d6ddee"});svg.append(g);
        g.append(node("rect",{class:"mos-hit",x:x-29,y:69,width:58,height:68,rx:4,fill:"transparent"}));
        path(g,"M"+x+" 72v14h-12m0 -5v11m0 5v11m0 5v11m0 -5h12v12m-19 -50v43",{"stroke-width":2.1});
        path(g,"M"+(x-12)+" 103h21v28h-9 M"+(x-4)+" 99l-7 4 7 4");
        path(ref,"M"+(x-27)+" 103h8");
        txt(g,x+3,80,d.id,{"font-weight":650,"font-size":12,fill:"#c2c9db"});
        target(g,{device:d.id},"Locate "+d.id+" NMOS in layout");
      }
    }else{
    nets.forEach((net,i)=>{const x=38+i*26,g=node("g",{color:colors[i%colors.length]});svg.append(g);
      path(g,"M"+x+" 68 V"+(h-20),{"stroke-width":1,opacity:.75});
      path(g,"M"+x+" 20 V"+(h-20),{stroke:"transparent","stroke-width":15});txt(g,x+3,63,net,{transform:"rotate(-55 "+(x+3)+" 63)"});target(g,{net},"Locate net "+net+" in layout");});
    result.devices.forEach((d,i)=>{
      const x=mosX,y=130+i*132,p=d.type==="PMOS",g=node("g",{color:"#d8e3d8"});
      function connect(net,sy,end){
        const n=nets.indexOf(net),xx=38+n*26,c=colors[n%colors.length],wire=node("g",{color:c});svg.append(wire);
        path(wire,"M"+xx+" "+sy+" "+end,{"stroke-width":1.25});path(wire,"M"+xx+" "+sy+" "+end,{stroke:"transparent","stroke-width":9});wire.append(node("circle",{cx:xx,cy:sy,r:3,fill:c}));target(wire,{net},"Locate net "+net);
      }
      connect(p?d.source:d.drain,y-44,"H"+(x+18)+" V"+(y-15)+" H"+x);
      connect(d.gate,y-6,"H"+(x-12));connect(p?d.drain:d.source,y+43,"H"+(x+18)+" V"+(y+15)+" H"+x);
      connect(d.body,y+31,"H"+(x+44)+" V"+y+" H"+(x+2));
      svg.append(g);g.append(node("rect",{class:"mos-hit",x:x-19,y:y-26,width:w-x+12,height:54,rx:5,fill:"transparent"}));
      path(g,"M"+(x-12)+" "+(y-21)+" v42 M"+x+" "+(y-21)+" v12 m0 4 v10 m0 4 v12",{"stroke-width":2.8});
      g.append(node("path",{d:p?"M"+(x+12)+" "+(y-4)+" l8 4 -8 4z":"M"+(x+13)+" "+(y-4)+" l-8 4 8 4z",fill:"currentColor"}));
      txt(g,x+57,y-8,d.id+"  "+d.type,{"font-size":15,"font-weight":650});
      txt(g,x+57,y+12,(d.w*deck.lambda).toFixed(3)+" / "+(d.l*deck.lambda).toFixed(3)+" µm",{"font-size":11,fill:"#a9b5aa"});
      txt(g,x+25,y-17,p?"S":"D",{"font-size":9});txt(g,x-26,y-11,"G",{"font-size":9});txt(g,x+46,y-2,"B",{"font-size":9});txt(g,x+25,y+24,p?"D":"S",{"font-size":9});
      target(g,{device:d.id},"Locate "+d.id+" "+d.type+" in layout");
    });
    passives.forEach((part,i)=>{
      const x=mosX,y=87+132*result.devices.length+90*i,g=node("g",{color:"#dfc58f"});
      for(const [net,yy] of [[part.p,y],[part.n,y+58]]){
        const n=nets.indexOf(net),xx=38+n*26,wire=node("g",{color:colors[n%colors.length]});svg.append(wire);
        path(wire,"M"+xx+" "+yy+" H"+x);wire.append(node("circle",{cx:xx,cy:yy,r:3,fill:"currentColor"}));target(wire,{net},"Locate net "+net);
      }
      const outline=part.type==="R"?"M0 0v9l-5 4 10 6-10 6 10 6-10 6 10 6-5 4v11":"M0 0v25m-13 0h26m-26 7h26m-13 0v26";
      g.setAttribute("transform","translate("+x+" "+y+")");path(g,outline);txt(g,23,23,part.id);txt(g,23,42,Number(part.value.toPrecision(4))+" "+part.unit);svg.append(g);
    });
    }
    let highlighted=[];
    function highlight(obj,reveal=false){
      for(const g of highlighted){g.classList.remove("linked-active");g.removeAttribute("aria-pressed");}highlighted=[];
      if(!obj)return;
      const device=obj.device||(!obj.net&&result.devices.find(d=>d.gateIds.includes(obj.shape)||d.activeIds.includes(obj.shape))?.id);
      for(const item of elements)if((device&&item.obj.device===device)||(obj.net&&item.obj.net===obj.net)){
        item.g.classList.add("linked-active");item.g.setAttribute("aria-pressed","true");highlighted.push(item.g);
        if(reveal&&item.obj.device){const row=item.g.getBoundingClientRect(),frame=scroll.getBoundingClientRect();if(row.top<frame.top||row.bottom>frame.bottom)scroll.scrollTop+=(row.top+row.bottom-frame.top-frame.bottom)/2;}
      }
    }
    highlight(probe);return highlight;
  }
  window.SchematicLab={mount};
})();

