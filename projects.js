(function(root){
"use strict";
const C=ProjectChecks,fmt=C.sample,esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const examples=[
 {key:"routing",title:"Repair an inverter",level:"First layout",time:"5 min",text:"Bridge a missing wire and prove that the output inverts.",test:"OUT = ~IN;",steps:[
 ["Find the missing connection","In Layout, look for the dashed line by OUT. Hover either end to highlight the other end and the matching schematic net. On a phone, use Split to keep both views visible.","routing","Show gap"],
 ["Connect the two ends","Drag from one highlighted Metal 1 endpoint to the other with Route. You can also press Auto-route. Wait for No known opens. Undo and retry if a spacing marker appears.","routing","Find open","connected"],
 ["Check both inputs","Open Review. Under Logic vectors, read Expected and Measured. IN set to 0 must give OUT 1, and IN set to 1 must give OUT 0. A Z means the output is floating.","review","Check truth table","truth"],
 ["Inspect the pulse","Open Analog lab. In the transient analysis, compare IN with OUT. The output should fall when the input rises. Check which wave is delayed.","spice","Open scope"],
 ["Inspect the finished chip","Open Silicon. Press Play from start. Pause at Metal 1 to see where your route is built. Then finish and download the layout and report.","stack","Play fabrication"]]},
 {key:"rcfilter",title:"Tune an RC filter",level:"Analog",time:"8 min",text:"Change capacitor geometry and measure the cutoff shift.",steps:[
 ["Read the schematic","Open Schematic. Find the series resistor between IN and OUT and the capacitor from OUT to ground. Select each component to inspect its properties.","capture","Open schematic"],
 ["Read the starting point","Open RC filter response. Record the capacitance and −3 dB cutoff. The point is where the output amplitude falls to about 71% of its low-frequency value.","filter","Plot response"],
 ["Increase capacitance","Move MOM finger pairs to a higher number. Compare the solid preview with the dashed baseline. Choose Apply finger count to layout. The cutoff should move to a lower frequency.","filter","Tune filter","lower"],
 ["Check the masks","In Review, inspect the cutoff and wiring numbers. Add a maximum cutoff in MHz, then run the checks. Full passive LVS is unavailable, so also inspect the extracted connections.","review","Review filter"],
 ["Inspect the electrodes","Open Silicon, select Top and find the alternating metal fingers. Trace OUT using Follow net. Finish to export your work.","stack","Inspect silicon"]]},
 {key:"mirror",title:"Match a current mirror",level:"Analog layout",time:"10 min",text:"Compare unit placement and explore sensitivity to gradients.",steps:[
 ["Find groups A and B","In Layout, find A1 and A2 on opposite corners. Follow IREF and IOUT in the top bar. Each group has its own drain connection.","layout","Show layout"],
 ["Compare placements","Open Matching experiment. Drag the direction arrow across the device map or use Direction. Compare grouped, interdigitated and common-centroid patterns at the same gain gradient.","matching","Try a gradient"],
 ["Measure symmetry","Open Verification. Inspect both group centers and the centroid separation. With the starter pattern, the separation should be zero. This alone cannot predict random mismatch.","verify","Verify matching","matched"],
 ["Check the bias","Open the DC bias fixture. Sweep the output voltage and inspect the current ratio. Compare low output voltage with the flat part of the curve.","bias","Inspect bias"],
 ["Record evidence","Review the physical limits and run the process comparison. The same mask grid changes size when the deck changes. Save a report with your observations.","review","Review design"]]},
 {key:"std:halfadd",title:"Verify a half adder",level:"Digital logic",time:"12 min",text:"Trace two outputs and test every combination of A and B.",test:"SUM = A ^ B;\nCARRY = A & B;",steps:[
 ["Read the generated circuit","This project starts with the synthesized half adder. In Schematic, find inputs A and B and outputs SUM and CARRY. SUM is XOR. CARRY is AND.","capture","Open drawing"],
 ["Trace the sum bit","Open Layout and select SUM in Follow net. Use the mouse wheel to zoom into a highlighted segment. Select CARRY and compare the two routes.","layout","Trace SUM"],
 ["Run the four cases","In Review, inspect Logic vectors. For A and B both high, SUM should be 0 and CARRY should be 1. Check that the other three inputs match the equations.","review","Run test","truth"],
 ["Try a deliberate mistake","Change the expected SUM equation to SUM = A | B; and run checks. The 11 row should fail. Restore SUM = A ^ B; and rerun. Only the test changes here.","review","Edit equations","truth"],
 ["Locate a package pin","In Package, choose the SUM pin in the pad inspector, then Locate in layout. Finish to save your design and test results.","package","Inspect package"]]},
 {key:"blank",title:"Build your own circuit",level:"Open project",time:"Self-paced",text:"Start with an empty cell and create a schematic or masks.",steps:[
 ["Choose a process","Use the process selector in Layout. Keep Generic SCMOS for a first drawing. A grid unit is called lambda and sets the scale of the mask coordinates.","layout","Choose deck"],
 ["Make the drawing","Open Schematic. Place devices and named ports. Select Wire and click a terminal followed by its destination. For a first test, use Load inverter. Resolve unconnected pins, preview, then Generate layout.","capture","Draw circuit","drawn"],
 ["Make the connections","Inspect the linked schematic. Press Find open to locate unfinished tagged nets, then Route or Auto-route. Use Checks to find geometry problems.","layout","Edit layout","connected"],
 ["Specify the goal","In Review, set an area limit or wiring budget. Digital designs can also use equations such as OUT = ~IN; with your exact port names. Press Run checks.","review","Set goals"],
 ["Validate and save","Check every finding. Verify the extracted circuit against your intended schematic, inspect its behavior and record any limitations. Finish to save a checkpoint and download files.","verify","Verify"]]}
];
const project=d=>examples.find(p=>p.key===C.settings(d).lesson);
const name=d=>String(C.settings(d).name||d.name||"Untitled").slice(0,70);
const stepIndex=(d,p)=>Math.min(p.steps.length-1,Math.max(0,Math.trunc(+C.settings(d).step||0)));
const button=(k,t,cls="",extra="")=>'<button type="button" class="'+cls+'" data-pj="'+k+'" '+extra+'>'+t+'</button>';
const prefix="lambda-checkpoint-v2-";
function entries(){
 const rows=[];
 try{for(let j=0;j<localStorage.length;j++){
  const key=localStorage.key(j);if(!key?.startsWith(prefix))continue;
  try{const item=JSON.parse(localStorage.getItem(key));if(item?.cell?.shapes&&typeof item.at==="number")rows.push({...item,key});}catch{}
 }}catch{}
 return rows.sort((a,b)=>b.at-a.at);
}
function createCopy(doc,label,automatic=false){
 const encoded=JSON.stringify({label,at:Date.now(),cell:doc,automatic}),key=prefix+Date.now()+"-"+Math.random().toString(36).slice(2);
 try{
  localStorage.setItem(key,encoded);
  if(localStorage.getItem(key)!==encoded)throw Error("Storage unavailable");
  if(automatic)for(const row of entries().filter(r=>r.automatic).slice(3))localStorage.removeItem(row.key);
  return true;
 }catch{return false;}
}
function thumbnail(flat,large=false){
 const {x,y,w,h}=MaskTools.bounds(flat.shapes);
 const pad=Math.max(w,h,10)*.06;
 const colors=Object.fromEntries(LayoutModel.layers.map(l=>[l.id,l.color]));
 return '<svg class="pj-thumb" viewBox="'+[x-pad,y-pad,w+2*pad,h+2*pad].join(" ")+'" aria-label="Mask preview" role="img">'+flat.shapes.map(s=>'<rect x="'+Number(s.x)+'" y="'+Number(s.y)+'" width="'+Number(s.w)+'" height="'+Number(s.h)+'" fill="'+(colors[s.layer]||"#9bafff")+'" fill-opacity=".48" stroke="'+(colors[s.layer]||"#9bafff")+'" stroke-width="'+(large?.17:.32)+'"/>').join("")+'</svg>';
}
const paths=[
 '<path d="M16 18H96M16 74H96M50 18V33M50 58V74M22 45H59M59 33V58M78 33V41M78 54V58" stroke="#8da9ff" stroke-width="6"/><path d="M78 41V54" stroke="#ffce81" stroke-dasharray="2 2"/><path d="M39 33H88M39 58H88" stroke="#6be4bb" stroke-width="9" opacity=".7"/><path d="M60 25V66" stroke="#ed8696" stroke-width="4"/>',
 '<path d="M10 33H26l4-9 8 18 8-18 8 18 5-9H104M82 33V52M66 52H98M66 60H98M82 60V73M71 73H93M76 78H88" stroke="#87dacb" stroke-width="2.6"/><circle cx="82" cy="33" r="4" fill="#f4c986"/>',
 '<path d="M28 20L84 68M28 68L84 20" stroke="#78849b" stroke-dasharray="3 3"/>'+[0,1,2,3].map((k)=>'<g transform="translate('+(k%2?82:30)+' '+(k>1?65:25)+')"><rect x="-15" y="-12" width="30" height="24" rx="2" fill="'+([0,3].includes(k)?"#70dcb6":"#f6b978")+'" opacity=".7"/><path d="M0 -17V17" stroke="#dfd9fb" stroke-width="4"/></g>').join(""),
 '<path d="M8 31h16V16h26v15h26V16h24M8 53h37V38h55M8 61h16v15h21V61h31v15h24" stroke="#9c9aff" stroke-width="2.5"/><path d="M8 81h37V66h5v15h50" stroke="#69dbbb" stroke-width="2"/>',
 '<path d="M28 15H86V75H28Z" stroke="#929fc3" stroke-dasharray="4 4"/><path d="M40 45H74M57 28V62" stroke="#bcb6ff" stroke-width="3"/>'
];
function art(i){return '<svg viewBox="0 0 114 90" fill="none" aria-hidden="true">'+paths[i]+'</svg>';}
function table(head,rows){return '<div class="pj-scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';}
function vectorTable(l){
 if(!l)return "";
 return '<p>Input order <b>'+esc(l.inputs.join(" · "))+'</b> &nbsp; Output order <b>'+esc(l.outputs.join(" · "))+'</b></p>'+table(["Inputs","Expected","Measured","Result"],l.rows.map(v=>[v.bits.join(" "),v.expected.join(" "),v.observed.join(" "),v.error||(v.ok?"Pass":"Mismatch")]))+'<p>Z means undriven. X means an unresolved state. This is an ideal static MOS switch test.</p>';
}
function deckTable(rows){
 return table(["Educational deck","µm / λ","Area (µm²)","Wiring (fF)","MOS","DRC issues","Opens"],rows.map(v=>v.error?[v.name,"—",v.error,"—","—","—","—"]:[v.name,v.lambda,fmt(v.area),fmt(v.cap),v.mos,v.issues,v.opens]));
}
function stats(a){
 return '<div class="pj-stats">'+[[fmt(a.area)+" µm²","Footprint"],[fmt(a.cap)+" fF","Wiring"],[a.r.devices.length,"Transistors"],[a.open.length,"Open nets"]].map(([v,l])=>'<div><span>'+l+'</span><b>'+v+'</b></div>').join("")+'</div>';
}
const note="Educational checks only. The process decks are simplified. Verify foundry rules, full LVS, parasitics, timing and device behavior independently before hardware use.";
function report(doc,a){
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>'+esc(name(doc))+' · Design review</title><style>body{max-width:920px;margin:3em auto;padding:0 5%;font:15px/1.5 system-ui;color:#202637}h1{margin-bottom:0}h2{margin-top:1.7em}table{border-collapse:collapse;width:100%;font-size:14px;text-align:left}td,th{padding:8px;border-bottom:1px solid #ccd4e1;vertical-align:top}th{background:#edf0fa}pre{white-space:pre-wrap;word-break:break-all}.pj-scroll{overflow:auto}svg{width:100%;max-height:290px;background:#111723;padding:14px;box-sizing:border-box}.pj-stats{display:flex;flex-wrap:wrap;gap:24px}.pj-stats b{display:block;font-size:20px}section{break-inside:avoid}tr{break-inside:avoid}@media print{.pj-scroll{overflow:visible}body{font-size:11pt;margin:0}table{font-size:9pt}}</style><body><small>LAMBDA LAYOUT &nbsp; / &nbsp; DESIGN REVIEW &nbsp; / &nbsp; '+esc(new Date().toISOString())+'</small><h1>'+esc(name(doc))+'</h1><p>'+esc(doc.name)+' · '+esc(a.deck.name)+' · '+a.deck.lambda+' µm / λ · '+a.deck.vdd+' V</p>'+thumbnail(a.flat,true)+stats(a)+'<h2>'+a.status+'</h2><p>'+note+'</p>'+table(["Check","Status","Finding"],a.checks.map(c=>[c.name,c.state,c.detail]))+(a.r.issues.length?'<h2>Rule violations</h2>'+table(["Mask","Issue","Suggested action"],a.r.issues.map(c=>[c.id,c.msg,C.hint(c.msg)])):"")+(a.expression?'<h2>Expected behavior</h2><pre>'+esc(a.expression)+'</pre>'+vectorTable(a.logic):"")+'<h2>Same grid across decks</h2><p>Physical size and estimated wire capacitance change with deck assumptions. This comparison does not migrate the masks.</p>'+deckTable(C.compareDecks(doc))+'<h2>Design notes</h2><pre>'+esc(a.plan.notes||"No notes recorded.")+'</pre><h2>Extracted circuit</h2><pre>'+esc(a.r.netlist)+'</pre></body></html>';
}

function init(api){
 const $=id=>document.getElementById(id),dialog=$("pjDialog"),body=$("pjBody"),coach=$("pjCoach"),strip=$("pjTabs");
 let tab="start",audit,cache=[],busy=false;
 const doc=()=>api.doc(),plan=()=>C.settings(doc());
 const assess=()=>C.inspect(doc(),api.deck());
 const status=(msg,err=false)=>{$("pjMessage").textContent=msg;$("pjMessage").classList.toggle("trouble",err);};
 function update(data){
  doc().projectPlan={...plan(),...data};
  if(!api.persist()){status("Storage unavailable. Download the project JSON to keep these edits.",true);api.toast("Storage unavailable. Use Save layout.");}
  paintCoach();
 }
 function paintCoach(){
  const p=project(doc()),live=p&&plan().active===true;
  coach.hidden=!live;document.body.classList.toggle("pj-guided",!!live);
  if(!live){coach.replaceChildren();return;}
  const i=stepIndex(doc(),p),step=p.steps[i];
  coach.innerHTML='<div class="pj-progress"><b>'+esc(p.title)+'</b><span>Step '+(i+1)+' of '+p.steps.length+'</span><progress max="'+p.steps.length+'" value="'+(i+1)+'"></progress></div><div class="pj-instruction"><strong>'+esc(step[0])+'</strong> '+esc(step[1])+'<output id="pjFeedback" aria-live="polite"></output></div><div class="pj-actions">'+button("target",step[3],"pj-link")+button("prev","Back","",i===0?"disabled":"")+button("next",i===p.steps.length-1?"Finish":"Next →","primary")+button("pause","×","pj-close",'title="Pause guide" aria-label="Pause guide"')+'</div>';
  if(coach.offsetHeight)document.body.style.setProperty("--coach-height",coach.offsetHeight+"px");
 }
 new ResizeObserver(()=>requestAnimationFrame(()=>{if(!coach.hidden)document.body.style.setProperty("--coach-height",coach.offsetHeight+"px");})).observe(coach);
 function travel(dest,id=""){
  if(dest==="review"||dest==="vectors"){open("review");if(dest==="vectors")($("pjVectors")||$("pjGoals"))?.scrollIntoView({block:"start"});return;}
  dialog.close();api.go(dest,id);
 }
 function advance(){
  const p=project(doc());if(!p)return;
  const i=stepIndex(doc(),p),step=p.steps[i],rule=step[4];
  if(rule){
    const a=assess();let error="";
    if(rule==="drawn"&&(!a.flat.shapes.length||a.changed))error="Generate the drawing or create masks before continuing.";
    if(rule==="connected"&&(a.open.length||a.r.issues.length||!a.flat.shapes.length))error=a.open.length?"Still open — "+a.open.join(", ")+". Try Auto-route.":"Open Checks and correct the geometry first.";
    if(rule==="truth"&&(!a.logic||a.logic.pass!==a.logic.rows.length||a.open.length||a.changed))error="The logic test is incomplete. Open Review and correct the failed cases.";
    if(rule==="matched"&&!a.checks.some(c=>c.name==="Matching"&&c.state==="pass"))error="Check device sizes and centroids in Verification.";
    if(rule==="lower"&&(!a.model||!(a.model.fc<plan().initialFc)))error="Increase the finger count and apply the change to lower the cutoff.";
    if(error){if(dialog.open)status(error,true);else $("pjFeedback").textContent=error;return;}
  }
  if(i===p.steps.length-1){
    update({active:false,done:true});const stored=createCopy(doc(),"End of guided project");
    open("review");status(stored?"Lesson finished. Checkpoint saved. Review any remaining findings.":"Lesson finished. Download JSON now to keep a copy.",!stored);return;
  }
  update({step:i+1});travel(p.steps[i+1][2]); 
 }
 function guided(id){
  const p=examples[id],next=api.build(p.key);
  if(!MaskTools.validate(next))throw Error("The project exceeds the supported layout size.");
  next.projectPlan={name:p.title,lesson:p.key,step:0,active:true,test:p.test||""};
  if(p.key==="rcfilter")next.projectPlan.initialFc=C.inspect(next,LayoutModel.getDeck("scmos")).model.fc;
  if(!backup("Before "+p.title))return;
  dialog.close();api.replace(next,p.key);api.go(p.steps[0][2]);paintCoach();
 }
 function backup(label){
  if(createCopy(doc(),label,true))return true;
  if(confirm("A recovery copy could not be saved. Continue and replace the current project? Cancel to download JSON first."))return true;
  status("Download the current design before switching.",true);return false;
 }
 function overview(){
  const d=doc(),p=project(d),a=audit;
  return '<section class="pj-current"><div>'+thumbnail(a.flat)+'</div><div><small>ACTIVE DESIGN</small><h3>'+esc(name(d))+'</h3><p>'+esc(a.deck.name)+' · '+a.flat.shapes.length+' shapes · '+a.r.nets.length+' nets</p><span class="pj-state '+(a.status==="Needs changes"?"fail":a.status==="Review needed"?"review":"pass")+'">'+a.status+'</span></div><div class="pj-actions">'+(p?button("resume",plan().done?"Restart guide":"Resume guide","primary"):"")+button("history","Save checkpoint")+button("review","Review design",p?"":"primary")+'</div></section>'+
  '<div class="pj-heading"><div><h3>Start with a project</h3><p>Each starter opens on Generic SCMOS. A recovery copy keeps your previous design.</p></div>'+button("quick","Quick walkthrough","pj-link")+'</div><div class="pj-examples">'+examples.map((e,i)=>'<button class="pj-example" data-pj="start-'+i+'">'+art(i)+'<span><small>'+e.level+' · '+e.time+'</small><strong>'+e.title+'</strong><span>'+e.text+'</span></span><b aria-hidden="true">↗</b></button>').join("")+'<button class="pj-example pj-import" data-pj="import"><span><small>CONTINUE A DESIGN</small><strong>Open from file</strong><span>Load a saved JSON project or a Magic layout.</span></span><b aria-hidden="true">↗</b></button></div>';
 }
 function review(){
  const a=audit,p=a.plan,lesson=project(doc()),step=lesson&&stepIndex(doc(),lesson),now=lesson?.steps[step];
  const help=now&&p.active&&now[2]==="review"?'<div class="pj-review-guide"><div><strong>Step '+(step+1)+' · '+esc(now[0])+'</strong><p>'+esc(now[1])+'</p></div>'+button("continue",step===lesson.steps.length-1?"Finish guide":"Next step →","primary")+'</div>':"";
  return help+'<div class="pj-heading"><div><h3>'+esc(name(doc()))+'</h3><p>Top-level design · '+esc(a.deck.name)+' · '+a.status+'</p></div><div class="pj-actions">'+button("save","Download JSON")+button("report","Export report","primary")+'</div></div>'+stats(a)+
  '<section class="pj-box"><h3>Design checks</h3>'+a.checks.map((v,i)=>'<div class="pj-check"><span class="pj-state '+v.state+'">'+({fail:"Fix",review:"Review",pass:"Pass"})[v.state]+'</span><div><b>'+esc(v.name)+'</b><p>'+esc(v.detail)+'</p></div>'+button("inspect-"+i,v.action==="vectors"?"See test":v.action==="routing"?"Find gap":"Inspect","pj-link")+'</div>').join("")+
  (a.r.issues.length?'<details open><summary>Rule markers · '+a.r.issues.length+'</summary>'+a.r.issues.map((v,i)=>'<div class="pj-issue"><div><strong>'+esc(v.msg)+'</strong><p>'+C.hint(v.msg)+'</p></div>'+button("issue-"+i,"Locate")+'</div>').join("")+'</details>':"")+'</section>'+
  '<form class="pj-box" id="pjGoals"><h3>Project goals</h3><p>Optional maximums apply to the full layout. Leave unused limits blank.</p><div class="pj-fields">'+[["name","Project name"],["area","Footprint (µm²)"],["cap","Wiring (fF)"],["cutoff","RC cutoff (MHz)"]].map(([k,label])=>'<label>'+label+'<input name="'+k+'" '+(k==="name"?'maxlength="70"':'type="number" min="0.000000001" max="1e15" step="any" placeholder="No limit"')+' value="'+esc(p[k]??(k==="name"?name(doc()):""))+'"></label>').join("")+'</div>'+
  '<label>Logic vectors · expected Boolean equations<textarea name="test" maxlength="1800" rows="2" placeholder="OUT = ~IN;">'+esc(p.test)+'</textarea></label><p>Use the exact port names. Operators include ~ for NOT, &amp; for AND, | for OR and ^ for XOR. For two outputs try <code>SUM = A ^ B; CARRY = A &amp; B;</code> Leave blank for analog designs.</p>'+
  '<label>Design notes<textarea rows="2" name="notes" maxlength="4000" placeholder="Record what changed, measurements and unresolved questions.">'+esc(p.notes)+'</textarea></label><div class="pj-actions"><button type="submit" class="primary">Run checks</button><span id="pjDirty"></span></div></form>'+
  (a.logic?'<section id="pjVectors" class="pj-box"><h3>Logic vectors · '+a.logic.pass+' / '+a.logic.rows.length+' passed</h3>'+vectorTable(a.logic)+'</section>':"")+
  '<section class="pj-box"><div class="pj-heading"><h3>Process comparison</h3>'+button("compare","Compare decks")+'</div><p>Recheck the same grid on all teaching decks. The active process and masks stay unchanged. Scaling the grid does not migrate a design.</p><div id="pjComparison"></div></section><p class="pj-note">'+note+'</p>';
 }
 function versions(){
  cache=entries();
  return '<section class="pj-box"><h3>Save a checkpoint</h3><p>Checkpoints keep the entire project, schematic and goals in this browser. Download JSON to move your work or protect it from cleared storage.</p><form id="pjSnapshot"><label>Checkpoint name<input name="label" maxlength="72" required value="'+esc(name(doc()))+'"></label><button class="primary">Save checkpoint</button>'+button("save","Download JSON")+'</form></section>'+
  '<div class="pj-heading"><div><h3>Saved designs</h3><p>Keep named checkpoints as long as storage permits. The latest three automatic recovery copies rotate.</p></div>'+button("import","Open from file")+'</div>'+
  (cache.length?cache.map((row,i)=>'<section class="pj-version"><div><b>'+esc(row.label)+'</b><p>'+esc(name(row.cell))+' · '+esc(new Date(row.at).toLocaleString())+(row.automatic?" · Recovery copy":"")+'</p></div><div class="pj-actions">'+button("diff-"+i,"Compare")+button("copy-"+i,"JSON")+button("restore-"+i,"Restore")+button("delete-"+i,"Delete","pj-link")+'</div><div id="pjDiff'+i+'"></div></section>').join(""):'<p class="pj-note">No saved designs yet. Give your first checkpoint a name above.</p>');
 }
 function handbook(){
  return '<div class="pj-heading"><div><h3>Step-by-step field guide</h3><p>Open any lesson to read all steps before changing your layout.</p></div>'+button("keys","Editor shortcuts")+'</div>'+
  "<details class='pj-box'><summary>Draw your first inverter from scratch</summary><ol><li>Save a checkpoint. Start <b>Build your own circuit</b>, select <b>Schematic → New schematic</b> and keep the default transistor dimensions.</li><li>Choose <b>PMOS</b> and click near the upper center. Choose <b>NMOS</b> and click below it. Place <b>VDD</b> above the PMOS and <b>GND</b> below the NMOS. Leave enough room for wires between devices.</li><li>Choose <b>Port</b> and click to the left. In Properties enter <b>IN</b>, set direction to input and press <b>Apply</b>. Add another port on the right named <b>OUT</b>, set direction to output and apply.</li><li>Add two <b>Junction</b> dots. Place one between IN and the gate pins and one between the two drain pins. Choose <b>Wire</b>. For each connection below, click its two endpoints. Click a pin or dot directly. Crossing a line does not create a junction.</li><li>Connect VDD to the PMOS source S and GND to the NMOS source S. The teaching model provides the bulk ties.</li><li>Connect IN to the left junction, then that junction to each gate G. Connect OUT to the middle junction, then that junction to each drain D. This gives eight wires in total.</li><li>Read Electrical checks. If a terminal is floating, use <b>Probe</b> and click the pin to see its net. Repair missing wires. Choose connected routing, preview the layout and apply the reviewed changes.</li><li>Open <b>Projects → Review</b>. Enter <code>OUT = ~IN;</code> as the expected equation. Run checks. Both cases should pass. If not, trace the output and verify that the two gates share IN.</li><li>Open <b>Analog lab → SPICE analyses → .TRAN</b>. Choose IN as the driven node and OUT as the probe, then run analysis. Raise the output load and run again. Compare the rise and fall times.</li><li>Return to Review. Record the loads and times in Design notes and press Run checks. Download JSON for editing and export the report for presentation.</li></ol></details>"+
  examples.map((p,i)=>'<details class="pj-box" '+(project(doc())===p||(!project(doc())&&!i)?"open":"")+'><summary>'+p.title+' · '+p.time+'</summary><ol>'+p.steps.map(([title,description])=>'<li><b>'+esc(title)+'</b><p>'+esc(description)+'</p></li>').join("")+'</ol>'+button("start-"+i,"Start this project")+'</details>').join("")+
  '<details class="pj-box"><summary>From Boolean logic or SPICE to layout</summary><ol><li>Save a checkpoint first. Open Builder. Choose RTL / Boolean for combinational logic or SPICE for four-terminal MOS circuits.</li><li>Load an example or enter your own source. Choose Build preview. Correct syntax errors and inspect the truth table or transistor count.</li><li>Choose Place and route for connected masks. Open layout. Use Follow net to trace a port and Verification to compare the drawing and layout.</li><li>In Projects → Review, enter an independent equation for every digital output. Run checks and inspect failed rows. For analog blocks, use Analog lab to inspect the operating point and response.</li><li>Record your assumptions in Design notes. Export the review and JSON. Use Edit tools → Export GDSII for the teaching layer map.</li></ol></details>'+
  '<details class="pj-box"><summary>How to read results</summary><p>DRC checks physical dimensions and spacing. An open net has missing connections. A short joins conductors unintentionally. LVS compares layout devices with the reference schematic. A passing geometry check alone says nothing about logic.</p><p>Footprint is the bounding rectangle, including empty space. Wiring is the sum of estimated interconnect capacitances in femtofarads. Static logic tests cover up to eight inputs. They cannot check timing, analog behavior or memory.</p><p>'+note+'</p></details>';
 }

 function show(which){
  audit=assess();tab=which;busy=false;
  strip.innerHTML=[["start","Projects"],["review","Review"],["history","Checkpoints"],["guide","Instructions"]].map(([k,label])=>button(k,label,"",'aria-pressed="'+(k===tab)+'"')).join("");
  body.innerHTML=({start:overview,review,history:versions,guide:handbook})[which]();body.scrollTop=0;
  status("");$("pjDialog").dataset.view=which;
 }
 function open(which="start"){
  if(!dialog.open)dialog.showModal();
  if(busy&&tab===which)return;
  try{show(which);}catch(e){status(e.message,true);}
 }
 function compare(row,i){
  const deck=row.cell.customDeck||LayoutModel.getDeck(row.cell.deckId||"scmos"),b=C.inspect(row.cell,deck),out=$("pjDiff"+i);
  const data=[["Deck",b.deck.name,audit.deck.name],["Footprint (µm²)",fmt(b.area),fmt(audit.area)],["Wiring (fF)",fmt(b.cap),fmt(audit.cap)],["MOS count",b.r.devices.length,audit.r.devices.length],["DRC issues",b.r.issues.length,audit.r.issues.length],["Open connections",b.open.length,audit.open.length],["Review",b.status,audit.status]];
  out.innerHTML=out.innerHTML?"":table(["Measure","Checkpoint","Current","Difference"],data.map(([k,x,y])=>[k,x,y,typeof x==="number"&&typeof y==="number"?(y>x?"+":"")+fmt(y-x):"—"]));
 }
 function close(){
  if(busy&&!confirm("Discard the changes to goals and notes? Run checks first to save them."))return;
  busy=false;dialog.close();
 }
 function action(e){
  const b=e.target.closest("[data-pj]");if(!b)return;const [k,index]=b.dataset.pj.split("-"),i=+index;
  if(busy&&k!=="close"){status("Run checks to save the changed goals before continuing.",true);$("pjGoals")?.scrollIntoView({block:"start"});return;}
  try{
    const p=project(doc()),row=cache[i],a=audit;
    if(k==="close")return close();
    if(k==="start"&&index!==undefined)return guided(i);
    if(["start","guide","history","review"].includes(k))return show(k);
    if(k==="quick"||k==="keys"){dialog.close();$(k==="keys"?"guide":"walkthrough").showModal();return;}
    if(k==="import"){dialog.close();$("file").click();return;}
    if(k==="pause"){update({active:false});api.toast("Guide paused. Resume from Projects.");return;}
    if(k==="resume"){update({active:true,...(plan().done?{step:0,done:false}:{})});return travel(p.steps[stepIndex(doc(),p)][2]);}
    if(k==="target")return travel(p.steps[stepIndex(doc(),p)][2]);
    if(k==="next"||k==="continue")return advance();
    if(k==="prev"){const step=Math.max(0,stepIndex(doc(),p)-1);update({step});return travel(p.steps[step][2]);}
    if(k==="inspect")return travel(a.checks[i].action);
    if(k==="issue")return travel("locate",a.r.issues[i].id);
    if(k==="save"||k==="copy"){
      const source=k==="save"?doc():row.cell;api.download(safeFile(name(source))+".json",JSON.stringify(source),"application/json");return;
    }
    if(k==="report"){api.download(safeFile(name(doc()))+"-review.html",report(doc(),assess()),"text/html");status("Report prepared. Open the downloaded HTML and use Print to save a PDF.");return;}
    if(k==="compare"){$("pjComparison").innerHTML=deckTable(C.compareDecks(doc()));$("pjComparison").scrollIntoView({block:"nearest"});return;}
    if(k==="diff")return compare(row,i);
    if(k==="restore"){
      if(!MaskTools.validate(row.cell)||(row.cell.customDeck&&!LayoutModel.validateDeck(row.cell.customDeck)))throw Error("That checkpoint is incomplete. Keep the current layout and open a different copy.");
      if(!backup("Before restoring "+row.label))return;
      dialog.close();api.replace(row.cell,"custom");paintCoach();api.toast("Checkpoint restored. Undo reverses this change.");return;
    }
    if(k==="delete"&&confirm("Permanently delete the local checkpoint “"+row.label+"”? Download its JSON first if you need a copy.")){localStorage.removeItem(row.key);show("history");}
  }catch(err){if(dialog.open)status(err.message,true);else api.toast(err.message);}
 }
 function safeFile(s){return s.replace(/[^a-z0-9_-]+/ig,"-")||"lambda-layout";}
 dialog.addEventListener("input",e=>{if(e.target.closest("#pjGoals")){busy=true;$("pjDirty").textContent="Run checks to save edits.";}});
 dialog.addEventListener("submit",e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(e.target));
  if(e.target.id==="pjSnapshot"){
    const label=data.label.trim();if(!label){status("Give this checkpoint a name.",true);return;}
    if(!createCopy(doc(),label)){status("Storage unavailable or full. Download a JSON backup instead.",true);return;}
    show("history");status("Checkpoint saved in this browser.");return;
  }
  if(e.target.id==="pjGoals"){
    data.name=data.name.trim()||doc().name;data.test=data.test.trim();
    try{update(data);show("review");status(api.persist()?"Goals saved. Rechecked the current mask geometry.":"Browser storage unavailable. Download JSON for a copy.",!api.canSave());}catch(err){status(err.message,true);}
  }
 });
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 dialog.addEventListener("click",action);coach.addEventListener("click",action);
 $("projects").onclick=()=>open();$("pjFooter").onclick=()=>open("review");
 $("saved").onclick=()=>open("history");
 $("saved").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open("history");}};
 paintCoach();
 return {open,paintCoach,backup};
}
root.ProjectLab={init,examples,report,createCopy,entries};
})(globalThis);
