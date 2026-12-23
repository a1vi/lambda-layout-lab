/* Browser-local four-terminal transistor comparison and geometric matching. */
(function (root) {
  "use strict";
  const MAX_DEVICES = 120, MAX_STEPS = 90000, MAX_FINDINGS = 80;
  const portName = value => String(value).trim().toUpperCase();
  const close = (a,b) => Math.abs(a-b) < 1e-7;
  const format = value => Number.isFinite(value) ? String(Number(value.toFixed(4))) : "—";
  const deviceNets = d => [d.gate,d.body,d.drain,d.source];
  const pinRoles = ["gate","body","diffusion","diffusion"];
  const plusRails = names => new Set([...names,"VDD","GND"]);
  const devicesOf = (list,prefix) => list.map((d,i) => {
    if(!d || !["NMOS","PMOS"].includes(String(d.type).toUpperCase()) ||
      !["gate","body","source","drain"].every(k=>typeof d[k]==="string" && d[k].trim().length>0 && d[k].length<=160) ||
      !["w","l"].every(k=>Number.isFinite(d[k]) && d[k]>0))throw Error("Every reference MOS device needs its type, four named terminals, and positive numeric W and L in λ.");
    return {id:String(d.id||prefix+(i+1)),type:String(d.type).toUpperCase(),w:d.w,l:d.l,
      gate:portName(d.gate),body:portName(d.body),drain:portName(d.drain),source:portName(d.source)};
  });
  function normalizeIntent(intent){
    if(!intent || !Array.isArray(intent.devices) || !intent.devices.length || !Array.isArray(intent.ports))throw Error("The reference needs a nonempty devices array and a ports array.");
    if(intent.devices.length>2500||intent.ports.length>500)throw Error("The reference file exceeds the browser input limit.");
    if(intent.ports.some(p=>typeof p!=="string"||!p.trim()||p.length>160))throw Error("Port names must be nonempty strings.");
    const ports=intent.ports.map(portName);
    if(new Set(ports).size!==ports.length)throw Error("Each reference port name must be unique.");
    return {name:String(intent.name||"Design intent").slice(0,120),ports,devices:devicesOf(intent.devices,"Q")};
  }
  function profile(devices,withSize) {
    const connected=new Map();
    for(const d of devices){
      const geom=withSize?"|"+d.w+"|"+d.l:"";
      deviceNets(d).forEach((n,i)=>{if(!connected.has(n))connected.set(n,[]);connected.get(n).push(d.type+"|"+pinRoles[i]+geom);});
    }
    return new Map([...connected].map(([key,tags])=>[key,tags.sort().join(";")]));
  }
  function alignment(reference,extracted,fixed,withSize){
    if(reference.length!==extracted.length)return {found:false};
    const left=profile(reference,withSize),right=profile(extracted,withSize);
    if(left.size!==right.size)return {found:false};
    const byRef=new Map(),byLayout=new Map(),chosen=[],taken=new Set();let steps=0,limited=false;
    function possible(a,b){
      return fixed.has(a)||fixed.has(b) ? a===b : left.get(a)===right.get(b);
    }
    function assignment(a,b,swap){
      const r=deviceNets(a),s=swap?[b.gate,b.body,b.source,b.drain]:deviceNets(b),added=[];
      for(let t=0;t<4;t++){
        const x=r[t],y=s[t];
        if(!possible(x,y) || (byRef.has(x)&&byRef.get(x)!==y) || (byLayout.has(y)&&byLayout.get(y)!==x)){
          undo(added);return null;
        }
        if(!byRef.has(x)){byRef.set(x,y);byLayout.set(y,x);added.push([x,y]);}
      }
      return added;
    }
    function undo(pairs){for(const [x,y] of pairs){byRef.delete(x);byLayout.delete(y);}}
    const candidates=reference.map(a=>{
      const list=[];
      extracted.forEach((b,j)=>{
        if(a.type!==b.type || (withSize && (!close(a.w,b.w)||!close(a.l,b.l))))return;
        for(const swap of [false,true]){
          if(swap&&b.source===b.drain)continue;
          const pairs=assignment(a,b,swap);if(pairs!==null){undo(pairs);list.push({j,swap});}
        }
      });return list;
    });
    const order=reference.map((_,i)=>i).sort((a,b)=>candidates[a].length-candidates[b].length);
    if(order.length && !candidates[order[0]].length)return {found:false};
    function visit(k){
      if(k===order.length)return true;
      const i=order[k],a=reference[i];
      for(const {j,swap} of candidates[i]){
        if(++steps>MAX_STEPS){limited=true;return false;}
        if(taken.has(j))continue;
        const pairs=assignment(a,extracted[j],swap);if(pairs===null)continue;
        chosen[i]=j;taken.add(j);
        if(visit(k+1))return true;
        undo(pairs);taken.delete(j);if(limited)return false;
      }
      return false;
    }
    const found=visit(0);
    return {found,limited,indices:found?chosen:null,netPairs:found?[...byRef]:[]};
  }
  function approximateIssues(ref,actual,fixed,add){
    // Explanatory candidates only. Equivalence is established solely by alignment().
    const free=new Set(actual.map((_,i)=>i));
    const key=n=>fixed.has(n)?n:"(internal)";
    const pins=d=>[key(d.gate),key(d.body),...[key(d.drain),key(d.source)].sort()];
    const refs=ref.map((d,i)=>({d,i,rank:deviceNets(d).filter(n=>fixed.has(n)).length})).sort((a,b)=>b.rank-a.rank);
    for(const {d} of refs){
      let winner=-1,best=Infinity,reason="";
      for(const j of free){const b=actual[j];if(b.type!==d.type)continue;
        const aPins=pins(d),bPins=pins(b),count=aPins.filter((v,k)=>v!==bPins[k]).length;
        const score=3*count+(close(d.w,b.w)?0:1)+(close(d.l,b.l)?0:1);
        if(score<best){winner=j;best=score;reason=count?"Expected G/B/D/S "+[d.gate,d.body,d.drain,d.source].join(" / ")+". Extracted "+[b.gate,b.body,b.drain,b.source].join(" / ")+".":"";}
      }
      if(winner<0){add("Missing device",d.id+" · "+d.type+" W/L "+d.w+"/"+d.l+" λ has no remaining candidate.");continue;}
      const b=actual[winner];free.delete(winner);
      if(reason)add("Terminal candidate",d.id+" and "+b.id+". "+reason,{device:b.id});
    }
    for(const j of free)add("Unexpected device",actual[j].id+" · "+actual[j].type+" is an unmatched candidate.",{device:actual[j].id});
  }
  function compare(result,intent,deck={}){
    const report={status:"no-reference",topology:"Unchecked",dimensions:"Unchecked",findings:[],omitted:0,netPairs:[],devicePairs:[],
      counts:{reference:intent?.devices?.length||0,layout:result?.devices?.length||0,ports:intent?.ports?.length||0,checks:result?.issues?.length||0},process:String(deck?.name||""),units:"λ"};
    function add(kind,detail,locate){if(report.findings.length<MAX_FINDINGS)report.findings.push({kind,detail,...(locate?{locate}:{})});else report.omitted++;}
    if(!intent)return report;
    if(result?.passives?.length){report.status="limited";add("Passive devices","This reference compares MOS connectivity. Review the extracted resistors and capacitors in the SPICE netlist.");return report;}
    if(!result||!Array.isArray(result.devices)||!Array.isArray(result.nets)||result.stale){report.status="stale";return report;}
    let reference,actual;try{reference=normalizeIntent(intent);actual=devicesOf(result.devices,"M");}
    catch(e){report.status="invalid";add("Reference or extraction",e.message);return report;}
    if(Math.max(reference.devices.length,actual.length)>MAX_DEVICES){report.status="limited";add("Capacity","The interactive comparison supports up to "+MAX_DEVICES+" extracted and reference transistors.");return report;}
    const physical=new Set(result.nets.map(portName));
    const actualLabels=result.ports?new Set(result.ports.map(portName)):new Set([...physical].filter(n=>!/^N\d+$/.test(n)));
    // Implicit body connections can exist without explicit rail paint.
    const bodies=new Set(actual.map(d=>d.body));
    const expected=new Set(reference.ports),fixed=plusRails(expected);
    let portError=false;
    for(const n of expected){
      if(!actualLabels.has(n)&&!(bodies.has(n)&&["GND","VDD"].includes(n)&&!result.ports?.includes(n)) &&
        !(result.ports===undefined && physical.has(n))){
        portError=true;add("Missing port","Reference port "+n+" has no extracted boundary label.");}
    }
    for(const n of actualLabels)if(!expected.has(n)){portError=true;add("Unexpected port","Boundary label "+n+" is absent from the reference.",{net:n});}
    let electricalIssue=false;
    for(const row of (result.issues||[])){
      const electrical=/shorted ports|disconnected islands share port|multiple separate conductors/i.test(row.msg);
      if(electrical)electricalIssue=true;
      const target=(result.shapeNets?.[row.id]||[])[0];
      add(electrical?"Connectivity check":"Design rule",String(row.msg),target?{net:target}:undefined);
    }
    const strict=alignment(reference.devices,actual,fixed,true);
    const shapeOnly=strict.found?strict:alignment(reference.devices,actual,fixed,false);
    if(shapeOnly.found){
      report.topology=portError||electricalIssue?"Mismatch":"Matched";
      report.netPairs=shapeOnly.netPairs;
      let sizeError=false;
      reference.devices.forEach((d,i)=>{
        const b=actual[shapeOnly.indices[i]];report.devicePairs.push([d.id,b.id]);
        if(!close(d.w,b.w)||!close(d.l,b.l)){sizeError=true;add("W/L mismatch",d.id+" expects "+d.w+"/"+d.l+" λ. "+b.id+" measures "+b.w+"/"+b.l+" λ.",{device:b.id});}
      });
      report.dimensions=sizeError?"Mismatch":"Matched";
      if(strict.limited&&sizeError&&!portError&&!electricalIssue){report.status="limited";add("Search budget","Equivalent device permutations exceeded the interactive search budget. Size differences describe the displayed pairing.");}
      else report.status=(portError||electricalIssue||sizeError)?"mismatch":report.counts.checks?"drc":"pass";
    }else if(shapeOnly.limited){
      report.status="limited";add("Search budget","Device symmetry exceeded the interactive comparison budget. Equivalence is unresolved.");
    }else{
      report.status="mismatch";report.topology="Mismatch";
      add("Connectivity mismatch",reference.devices.length===actual.length?"No one-to-one net assignment preserves all gate, body and diffusion connections.":"The reference contains "+reference.devices.length+" transistors and the layout contains "+actual.length+".");
      approximateIssues(reference.devices,actual,fixed,add);
    }
    return report;
  }
  function matching(cell,result,deck={}){
    const sets=cell?.matchGroups;
    if(!sets?.A||!sets?.B||!Array.isArray(sets.A)||!Array.isArray(sets.B))return {available:false,reason:"Two device groups have not been assigned for this cell."};
    const members={A:[],B:[]},keys={A:new Set(sets.A),B:new Set(sets.B)},seen={A:new Set(),B:new Set()};
    for(const d of result?.devices||[]){
      const ids=[d.gateId,d.activeId,...(d.gateIds||[]),...(d.activeIds||[])].filter(Boolean);
      const groups=["A","B"].filter(k=>ids.some(id=>keys[k].has(id)));
      if(groups.length===2)return {available:false,reason:"The same extracted channel is assigned to both groups. Assign separate gate shapes."};
      for(const k of groups){for(const id of ids)if(keys[k].has(id))seen[k].add(id);
        const b=d.bounds;if(!b||![b.x,b.y,b.w,b.h,d.w,d.l].every(Number.isFinite)||b.w<=0||b.h<=0)return {available:false,reason:"An assigned device has no resolved channel bounds."};
        members[k].push({id:d.id,type:d.type,x:b.x+b.w/2,y:b.y+b.h/2,w:d.w,l:d.l,area:b.w*b.h,box:b});
      }
    }
    for(const k of ["A","B"]){if(!keys[k].size||seen[k].size!==keys[k].size||!members[k].length)return {available:false,reason:"Group "+k+" has a missing or unextracted channel. Check its gate crossings."};}
    const groups={};
    for(const k of ["A","B"]){const list=members[k],area=list.reduce((a,d)=>a+d.area,0);
      groups[k]={members:list,count:list.length,area,ratio:list.reduce((a,d)=>a+d.w/d.l,0),cx:list.reduce((a,d)=>a+d.x*d.area,0)/area,cy:list.reduce((a,d)=>a+d.y*d.area,0)/area};
    }
    const a=groups.A,b=groups.B,dx=b.cx-a.cx,dy=b.cy-a.cy,offset=Math.hypot(dx,dy);
    const kinds=list=>list.map(d=>[d.type,d.w,d.l].join("/")).sort().join("|");
    return {available:true,groups,dx,dy,offset,offsetUm:offset*(Number(deck.lambda)||.1),coincident:close(offset,0),equalUnits:kinds(a.members)===kinds(b.members)};
  }
  function element(tag,text,css){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;}
  function download(name,data){
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const a=element("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function figure(groups){
    const NS="http://www.w3.org/2000/svg";
    const svg=(tag,props)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(props))e.setAttribute(k,v);return e;};
    const devices=["A","B"].flatMap(k=>groups[k].members),xs=devices.map(d=>d.x),ys=devices.map(d=>d.y);
    const w=450,h=145,spanX=Math.max(1,Math.max(...xs)-Math.min(...xs)),spanY=Math.max(1,Math.max(...ys)-Math.min(...ys));
    const scale=Math.min(370/spanX,86/spanY),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
    const px=x=>w/2+(x-cx)*scale,py=y=>h/2+(y-cy)*scale,palette={A:"#8ecbfc",B:"#d7aeff"};
    const plot=svg("svg",{viewBox:"0 0 "+w+" "+h,role:"img","aria-label":"Extracted unit channel centers and area-weighted centroids for groups A and B",class:"pv-plot"});
    for(let x=15;x<w;x+=20)for(let y=12;y<h;y+=20)plot.append(svg("circle",{cx:x,cy:y,r:.7,fill:"#516365"}));
    for(const k of ["A","B"]){const g=groups[k],color=palette[k];
      for(const d of g.members){const p=svg("g",{});const t=svg("title",{});t.textContent=k+" · "+d.id+" at "+format(d.x)+", "+format(d.y)+" λ";
        p.append(t,svg("rect",{x:px(d.x)-6,y:py(d.y)-6,width:12,height:12,rx:2,fill:color,opacity:.9}));plot.append(p);}
      const x=px(g.cx),y=py(g.cy),radius=k==="A"?9:14;plot.append(svg("circle",{cx:x,cy:y,r:radius,stroke:color,fill:"none","stroke-width":2}));
      plot.append(svg("path",{d:"M"+(x-radius-2)+" "+y+"h"+(radius*2+4)+"M"+x+" "+(y-radius-2)+"v"+(radius*2+4),stroke:color,"stroke-width":1}));
    }
    return plot;
  }
  const styleText=
    ".pv{color:var(--ink,#e9f0ee);display:grid;gap:12px;font-size:14px}.pv-top,.pv-section{padding:16px 18px;border:1px solid var(--line,#34413e);background:var(--panel,#19211f);border-radius:8px;min-width:0}.pv-head,.pv-row,.pv-actions,.pv-line,.pv-legend{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.pv-head,.pv-row{justify-content:space-between}.pv h2,.pv h3,.pv p{margin:0}.pv h2{font-size:19px}.pv h3{font-size:15px}.pv small,.pv p,.pv-detail{color:var(--muted,#b0beb8)}.pv p,.pv-detail{font-size:13px;line-height:1.5}.pv button,.pv label.pv-action{appearance:none;background:#27322d;border:1px solid #45564c;color:#e6efe9;padding:6px 9px;border-radius:5px;font:inherit;font-size:13px;cursor:pointer}.pv button:focus-visible,.pv summary:focus-visible{outline:2px solid #c6ed9d;outline-offset:3px}.pv .pv-locate{font:12px var(--mono,monospace);min-height:26px}.pv .pv-state{padding:3px 9px;border:1px solid currentColor;border-radius:999px;font-size:12px;font-weight:600;color:#b6d8b7}.pv .pv-state[data-tone=warning]{color:#e9bd78}.pv .pv-state[data-tone=neutral]{color:#b5c3cf}.pv-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:13px;border-top:1px solid var(--line,#34413e);padding-top:12px;gap:10px}.pv-metrics span,.pv-metrics strong{display:block}.pv-metrics strong{font:600 17px var(--mono,monospace)}.pv-metrics span{font-size:12px;color:var(--muted,#aebbb4);margin-top:3px}.pv-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,325px),1fr));gap:12px;align-items:start}.pv-detail{padding:9px 0;border-bottom:1px solid var(--line,#34413e)}.pv-detail:last-child{border:0}.pv-detail strong{color:var(--ink,#e8f0e9)}.pv-detail p{margin-top:2px}.pv table{border-collapse:collapse;width:100%;font-size:13px;text-align:left}.pv td,.pv th{padding:6px 5px;border-bottom:1px solid var(--line,#34413e);vertical-align:top}.pv th{font-size:12px;color:var(--muted,#b3beb8);font-weight:500}.pv-scroll{overflow:auto;max-height:310px;margin-top:8px}.pv-head small{display:block}.pv summary{cursor:pointer;font-size:13px}.pv details{margin-top:11px}.pv-plot{width:100%;height:145px;background:#121a18;border:1px solid #35403c;border-radius:5px;margin:10px 0}.pv-legend{font-size:12px;color:var(--muted,#b3beb8)}.pv-legend i{display:inline-block;width:8px;height:8px;margin-right:4px}.pv-kpi{color:#d5e8d2;font:600 17px var(--mono,monospace)}.pv-err{color:#f6b089!important}.pv [hidden]{display:none!important}@media(max-width:640px){.pv-metrics{grid-template-columns:1fr 1fr}.pv-actions{gap:5px}.pv-top,.pv-section{padding:12px}}";
  const descriptions={
    "pass":["LVS matched","Device types, four-terminal connectivity and W/L match the reference.","ok"],
    "mismatch":["LVS mismatch","Review the differences below. Select a probe to inspect its layout geometry.","warning"],
    "drc":["LVS matched · DRC review","Transistor connectivity and dimensions match. Geometry checks are listed below.","warning"],
    "limited":["Inconclusive","The comparison reached its interactive limit. Equivalence remains unresolved.","neutral"],
    "no-reference":["No reference","Load a design-intent JSON file or open an analog example with a supplied schematic reference.","neutral"],
    "invalid":["Invalid reference","Review the input diagnostic and load a valid reference.","warning"],
    "stale":["Extraction pending","Run extraction on the current geometry before comparing the circuit.","neutral"]
  };
  function mount(host,options){
    const {cell,result,deck={},onLocate,onReference}=options;
    const view=element("div",undefined,"pv");const style=element("style",styleText);let live=true;
    host.replaceChildren(style,view);
    const supplied=options.intent||cell?.designIntent||null;
    let intent=supplied,imported=false,error="",activeNet=options.trace||"",netStatus=null,lastReport=null;
    function traceStatus(n){
      activeNet=n||"";if(!netStatus)return;netStatus.hidden=!activeNet;if(!n)return;
      const pair=lastReport?.netPairs?.find(p=>p[1]===n);
      const devices=result.devices.filter(d=>[d.drain,d.source,d.body,d.gate].includes(n)).map(d=>d.id);
      netStatus.textContent="Following "+n+" · "+(pair?"Reference "+pair[0]:"Extracted net")+" · "+(devices.length?devices.join(", "):"No MOS terminals");
    }
    const actualPorts=Array.isArray(result?.ports)?result.ports:[...new Set((cell?.shapes||[]).filter(s=>s.port).map(s=>portName(s.port)))];
    const extraction=result?{...result,ports:actualPorts}:null;
    function button(text,fn){const b=element("button",text);b.type="button";b.onclick=fn;return b;}
    function section(title){const s=element("section",undefined,"pv-section");s.append(element("h3",title));return s;}
    function table(head,rows){const wrap=element("div",undefined,"pv-scroll"),t=element("table"),h=element("tr");
      head.forEach(v=>h.append(element("th",v)));const th=element("thead");th.append(h);const body=element("tbody");
      for(const r of rows){const tr=element("tr");for(const v of r){const td=element("td");if(typeof v==="object"&&v!==null)td.append(v);else td.textContent=String(v);tr.append(td);}body.append(tr);}t.append(th,body);wrap.append(t);return wrap;}
    function locate(text,loc){if(!onLocate)return text;const b=button(text,()=>onLocate(loc));b.className="pv-locate";b.setAttribute("aria-label","Locate "+text+" in layout");return b;}
    function render(){
      if(!live)return;const r=compare(extraction,intent,deck),m=matching(cell,result,deck),status=descriptions[r.status];view.replaceChildren();
      const top=element("section",undefined,"pv-top"),header=element("div",undefined,"pv-head"),title=element("div");
      title.append(element("h2","Layout versus schematic"),element("p",cell?.name||"Active cell"));const actions=element("div",undefined,"pv-actions");
      const file=element("input");file.type="file";file.accept=".json,application/json";file.hidden=true;
      file.onchange=async()=>{try{const f=file.files[0];if(!f)return;if(f.size>500000)throw Error("Choose an intent file under 500 KB.");const data=JSON.parse(await f.text());const source=data.designIntent||data;if(!live)return;normalizeIntent(source);intent=source;imported=true;error="";onReference?.(source);render();}catch(e){error=e.message;render();}};
      if(!options.readOnly)actions.append(button("Load reference",()=>file.click()),file);
      if(imported)actions.append(button("Restore reference",()=>{intent=supplied;imported=false;error="";onReference?.(supplied);render();}));
      actions.append(button("Export report",()=>download("layout-verification.json",{cell:cell?.name||"",process:deck.name||"",comparison:r,matching:m})));
      header.append(title,actions);top.append(header);
      const summary=element("div",undefined,"pv-line");summary.style.marginTop="12px";const badge=element("span",status[0],"pv-state");badge.dataset.tone=status[2];
      summary.append(badge,element("p",status[1]));top.append(summary);
      if(error){const msg=element("p",error,"pv-err");msg.setAttribute("role","alert");top.append(msg);}
      const metrics=element("div",undefined,"pv-metrics");
      for(const [n,v] of [["Reference MOS",intent?r.counts.reference:"—"],["Extracted MOS",r.counts.layout],["Terminal topology",r.topology],["Device W/L",r.dimensions]]){
        const box=element("div");box.append(element("strong",String(v)),element("span",n));metrics.append(box);}
      top.append(metrics);netStatus=element("p",undefined,"pv-follow");top.append(netStatus);lastReport=r;traceStatus(activeNet);view.append(top);
      const cols=element("div",undefined,"pv-cols");view.append(cols);
      const circuit=section("Reference comparison");
      if(intent){const head=element("div",undefined,"pv-row");head.style.marginTop="8px";head.append(element("p",String(intent.name||"Cell design intent")),button("Export reference",()=>download("design-intent.json",intent)));circuit.append(head);
        if(Array.isArray(intent.ports))circuit.append(element("p","Ports · "+intent.ports.join(", ")));
      }else{circuit.append(element("p","Reference devices use type, gate, drain, source, body, w and l. Coordinates and W/L use integer grid units (λ)."));}
      if(r.findings.length){
        for(const f of r.findings){const row=element("div",undefined,"pv-detail"),line=element("div",undefined,"pv-row");
          line.append(element("strong",f.kind));if(f.locate&&onLocate)line.append(locate(f.locate.device||f.locate.net,f.locate));
          row.append(line,element("p",f.detail));circuit.append(row);}
        if(r.omitted)circuit.append(element("p",r.omitted+" additional diagnostics omitted."));}
      if(r.devicePairs.length){const devices=element("details"),summ=element("summary","Matched devices ("+r.devicePairs.length+")");devices.append(summ,table(["Reference","Extracted"],r.devicePairs.map(([ref,id])=>[ref,locate(id,{device:id})])));circuit.append(devices);}
      if(r.netPairs.length){const nets=element("details");nets.append(element("summary","Matched nets ("+r.netPairs.length+")"),table(["Reference","Extracted"],r.netPairs.map(([ref,id])=>[ref,locate(id,{net:id})])));circuit.append(nets);}
      circuit.append(element("p","Compares labelled boundary nets, MOS type, gate, bulk, interchangeable source/drain and individual finger W/L. Internal nets may be renamed. Parasitics and open-ended metal are outside the transistor comparison.","pv-detail"));cols.append(circuit);
      const match=section("Device matching");
      if(!m.available)match.append(element("p",m.reason));
      else{
        const header=element("div",undefined,"pv-row");header.style.marginTop="8px";header.append(element("span","Centroid separation"),element("strong",format(m.offsetUm)+" µm","pv-kpi"));match.append(header);
        match.append(figure(m.groups));const legend=element("div",undefined,"pv-legend");
        for(const [k,col] of [["Group A","#8ecbfc"],["Group B","#d7aeff"]]){const item=element("span"),swatch=element("i");swatch.style.background=col;item.append(swatch,document.createTextNode(k));legend.append(item);}legend.append(element("span","Rings mark area-weighted centroids."));match.append(legend);
        match.append(table(["Group","Fingers","Center X/Y (λ)","Σ W/L"],["A","B"].map(k=>{const g=m.groups[k];return [k,g.count,format(g.cx)+" / "+format(g.cy),format(g.ratio)];})));
        match.append(element("p","B minus A · Δx "+format(m.dx)+"λ, Δy "+format(m.dy)+"λ. "+(m.equalUnits?"Both groups contain the same set of device types and finger sizes.":"The groups differ in finger count, device type or dimensions."),"pv-detail"));
        match.append(element("p","Centroids use extracted channel area as weight. Coincident centers cancel the geometric first moment of a linear spatial gradient. Electrical mismatch, stress and random process variation require additional characterization."));
      }
      cols.append(match);
    }
    render();const off=options.watchTrace?.(traceStatus);return ()=>{live=false;off?.();};
  }
  root.ProVerify={compare,matching,mount,normalizeIntent};
  if(typeof module!=="undefined")module.exports=root.ProVerify;
})(typeof window==="undefined"?globalThis:window);
