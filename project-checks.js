/* Project checks use the top-level layout every time, independently of viewport and active subcell. */
(function(root){
  "use strict";
  const sample=(v,n=5)=>Number.isFinite(v)?+v.toPrecision(n):null;
  const unique=xs=>[...new Set(xs)];
  const settings=doc=>doc?.projectPlan&&typeof doc.projectPlan==="object"&&!Array.isArray(doc.projectPlan)?doc.projectPlan:{};
  const wires=r=>Object.values(r.caps).reduce((s,n)=>s+n,0);
  function analyze(doc,deck){
    const flat=MaskTools.flat(doc,doc),r=LayoutModel.analyze(flat,deck);
    r.ports=unique(flat.shapes.map(s=>(s.port||"").toUpperCase()).filter(Boolean));
    const b=MaskTools.bounds(flat.shapes);
    return {flat,r,b,area:b.w*b.h*deck.lambda**2,cap:wires(r),open:LinkedLayout.build(flat,r,LayoutModel.layers).open};
  }
  function hint(msg){
    if(/spacing/.test(msg))return "Move the two edges farther apart. Merge only if they belong to the same net.";
    if(/width/.test(msg))return "In Overview, increase the narrower dimension to the required grid width. Check both neighbors afterward.";
    if(/enclosure|needs both/.test(msg))return "Inspect the layers above and below this cut. Extend the surrounding shapes past all four edges.";
    if(/short|multiple separate/i.test(msg))return "Separate the conductors. To cross another signal, change metal levels with a via on each side.";
    if(/islands/.test(msg))return "Trace both islands and connect them with continuous metal. A matching label alone cannot bridge a gap.";
    if(/well/i.test(msg))return "Inspect the well boundary and the diffusion type. Adjust well coverage or move the active shape.";
    if(/exceeds/.test(msg))return "Route on a metal supported by this deck, then recheck the connections.";
    return "Select the highlighted mask and inspect its dimensions and connections. Repeat the review after editing.";
  }
  // Resolve a static switch network from the extracted transistor terminals for one stimulus.
  function simulate(r,inputs,bits,outputs){
    const drivers=new Map([["VDD",2],["VSS",1],["GND",1],["0",1],...inputs.map((v,i)=>[v,bits[i]?2:1])]);
    let values=drivers,stable=false;
    for(let iteration=0;iteration<=r.nets.length+1;iteration++){
      const graph=new Map(),volts=new Map(drivers),queue=[...drivers.keys()];
      function edge(a,b){if(!graph.has(a))graph.set(a,[]);graph.get(a).push(b);}
      for(const d of r.devices){
        if(values.get(d.gate)===(d.type==="PMOS"?1:2)){edge(d.source,d.drain);edge(d.drain,d.source);}
      }
      for(let i=0;i<queue.length;i++)for(const next of graph.get(queue[i])||[]){
        const v=(volts.get(next)||0)|volts.get(queue[i]);if(volts.get(next)!==v){volts.set(next,v);queue.push(next);}
      }
      stable=values.size===volts.size&&[...values].every(([k,v])=>v===volts.get(k));values=volts;if(stable)break;
    }
    const short=[...values.values()].includes(3);
    const floating=unique(r.devices.map(d=>d.gate)).some(k=>!values.has(k));
    const error=!stable?"Did not settle":short?"Conflicting drivers":floating?"Floating gate":"";
    return {observed:outputs.map(k=>!stable?"X":["Z","0","1","X"][values.get(k)||0]),error};
  }
  function test(r,source){
    if(!source)return null;
    if(source.length>1800)throw Error("Use a shorter test expression (1,800 characters maximum).");
    if(r.passives.length||!r.devices.length)throw Error("Boolean tests require a MOS-only digital design.");
    if(r.devices.length>160)throw Error("Test a smaller logic block with at most 160 transistors.");
    const design=FabRTL.compile(source),upper=s=>s.toUpperCase();
    const inputs=design.inputs.map(upper),outputs=design.outputs.map(upper);
    if(!design.truth?.length||inputs.length>8)throw Error("Use at most eight inputs for an exhaustive test.");
    const used=[...inputs,...outputs],ports=r.ports.filter(p=>!["GND","VDD","VSS","0"].includes(p));
    const missing=used.filter(n=>!ports.includes(n)||!r.nets.includes(n)),extra=ports.filter(n=>!used.includes(n));
    if(new Set(used).size!==used.length)throw Error("Use different names for every input and output.");
    if(missing.length||extra.length)throw Error([missing.length?"Missing port "+missing.join(", "):"",extra.length?"Include these ports in the equations — "+extra.join(", "):""].filter(Boolean).join(". "));
    const rows=design.truth.map(t=>{
      const {observed,error}=simulate(r,inputs,t.inputs,outputs),expected=t.outputs.map(String);
      return {bits:t.inputs,expected,observed,error,ok:!error&&expected.every((v,i)=>v===observed[i])};
    });
    return {inputs,outputs,rows,pass:rows.filter(t=>t.ok).length};
  }
  function inspect(doc,deck){
    const plan=settings(doc),a=analyze(doc,deck),{flat,r,open}=a,checks=[];
    const add=(name,state,detail,action="",id="")=>checks.push({name,state,detail,action,id});
    const model=FilterLab.read(r),s=flat.shapes.length;
    const changed=!!doc.schematicDraft&&JSON.stringify(doc.schematicDraft)!==JSON.stringify(doc.schematicSource);
    if(!s)add("Geometry","fail","No mask geometry. Start a project or generate the schematic.","capture");
    else add("Geometry",r.issues.length?"fail":"pass",r.issues.length?r.issues.length+" teaching rule violations. Select a marker below.":s+" drawn shapes checked against "+deck.name+".","checks");
    add("Connections",!s?"review":open.length?"fail":"pass",open.length?"Open nets — "+open.join(", ")+". Use Find open to see the gap, then route between highlighted ends.":"No known opens among tagged connections. Untagged conductors can still be incomplete.",open.length?"routing":"schematic");
    if(changed)add("Schematic edits","fail","A drawing differs from the generated source. Preview layout changes and regenerate before relying on these results.","capture");
    let lvs;
    try{lvs=ProVerify.compare(r,doc.designIntent,deck);}catch{lvs={status:"invalid",findings:[]};}
    const message={drc:"Topology comparison found physical issues. Resolve the rule markers below.","no-reference":"No reference. Generate from a schematic to establish one.",limited:"Full topology comparison is unavailable for this circuit. Inspect the exported devices and connections.",invalid:"Review the design reference.",stale:"Extraction needs a refresh."};
    const state=lvs.status==="pass"?"pass":["mismatch","drc"].includes(lvs.status)?"fail":"review";
    add("Layout vs schematic",state,state==="pass"?"MOS topology and dimensions agree with the stored reference.":message[lvs.status]||lvs.findings?.[0]?.detail||"Inspect the differences against your schematic.","verify");
    const matches=Array.isArray(doc.matches)&&doc.matches.length?LayoutChanges.branchDifferences(doc,r):[];
    const asym=matches.filter(({left:a,right:b})=>!a.present||!b.present||a.vias!==b.vias||a.length!==b.length);
    if(matches.length)add("Matched routes",asym.length?"review":"pass",asym.length?asym.map(p=>p.a+" / "+p.b+" "+p.term).join(", ")+" have unequal or missing terminal routes.":"Terminal Metal 1 lengths and Via 1 counts match.","layout");
    let tm=null;
    if(["pair","mirror"].includes(doc.designKind)){
      try{tm=ProVerify.matching({...doc,...flat},r,deck);}catch{}
      add("Matching",tm?.available&&tm.equalUnits&&tm.coincident?"pass":"review",tm?.available?"Group separation "+sample(tm.offsetUm)+" µm. Compare the placement in Matching experiment.":"Check the device groups in Verification.","matching");
    }
    if(r.passives.length)add("RC topology",model?"pass":"review",model?"Series resistor and grounded output capacitor. Cutoff "+sample(model.fc/1e6)+" MHz.":"Check passive terminals and values in the extracted SPICE file.",model?"filter":"schematic");
    for(const [k,label,unit,val] of [["area","Footprint","µm²",a.area],["cap","Total wiring","fF",a.cap],["cutoff","Maximum cutoff","MHz",model?.fc/1e6]]){
      if(+plan[k]>0)add(label,s&&Number.isFinite(val)&&val<=+plan[k]?"pass":"fail",Number.isFinite(val)?sample(val)+" "+unit+" measured against a limit of "+(+plan[k])+" "+unit+".":"No recognized RC filter. Restore the input, output and ground connections.",k==="cutoff"?"filter":"layout");
    }
    const expression=typeof plan.test==="string"?plan.test.trim():"";
    if(expression){
      try{a.logic=test(r,expression);const count=a.logic.rows.length;add("Logic vectors",count===a.logic.pass?"pass":"fail",a.logic.pass+" of "+count+" input patterns matched the equations.","vectors");}
      catch(e){add("Logic vectors","fail",e.message,"vectors");}
    }else if(!model&&!tm?.available)add("Electrical behavior","review","No expected logic was provided. Test digital outputs below or inspect analog response in Analog lab.","analog");
    if(doc.instances?.length)add("Hierarchy","review","This review uses flattened masks. Inspect each master and check the top-level ports separately.","layout");
    const status=checks.some(c=>c.state==="fail")?"Needs changes":checks.some(c=>c.state==="review")?"Review needed":"Scoped checks passed";
    return {...a,checks,status,model,plan,deck,expression,changed};
  }
  function compareDecks(doc){
    return [...LayoutModel.decks,...(doc.customDeck?[doc.customDeck]:[])].map(deck=>{
      try{const {r,area,cap,open}=analyze(doc,deck);return {name:deck.name,lambda:deck.lambda,area,cap,mos:r.devices.length,issues:r.issues.length,opens:open.length};}
      catch(e){return {name:deck.name,error:e.message};}
    });
  }
  root.ProjectChecks={settings,inspect,compareDecks,test,sample,hint,analyze};
})(globalThis);
