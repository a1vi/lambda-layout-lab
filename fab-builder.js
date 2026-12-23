(function(root){
  "use strict";
  const xml=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const state={kind:"rtl",rtl:"module mux(input A, B, S, output Y);\n  assign Y = S ? B : A;\nendmodule",spice:FabSpice.example,top:"",routed:true,example:"",cellName:""};
  function mount(host,{deck,open,draft,save,onPreview,show3D}){
    let built=null,alive=true;
    host.innerHTML='<section class="fab-builder"><div class="fab-source"><div class="fab-toolbar"><div class="fab-switch"><button data-format="rtl">RTL / Boolean</button><button data-format="spice">SPICE</button></div><label class="fab-file">Import file<input type="file" accept=".v,.sv,.txt,.sp,.cir,.spice,.ckt"></label></div><div class="fab-fields"><label>Example<select data-f="example"></select></label><label data-top>Top circuit<select data-f="top"></select></label></div><label class="fab-code">Source<textarea data-f="src" spellcheck="false" autocapitalize="off"></textarea></label><p class="fab-help"></p><label class="fab-routing">Placement<select data-f="route"><option value="route">Place and route</option><option value="place">Place for manual routing</option></select></label><div class="fab-actions"><button class="primary" data-do="compile">Build preview</button></div></div><div class="fab-report"><h2>Build result</h2><div data-result aria-live="polite"></div><div class="fab-actions"><button data-do="draft">Open schematic</button><button data-do="open">Open layout</button><button data-do="3d">Inspect in 3D</button><button data-do="gds">Download GDSII</button></div></div></section>';
    const q=s=>host.querySelector(s),field=s=>q('[data-f="'+s+'"]'),out=q("[data-result]"),src=field("src");
    function enable(on){for(const k of ["draft","open","gds","3d"])q('[data-do="'+k+'"]').disabled=!on;}
    function clear(){built=null;onPreview?.(null);enable(false);out.textContent="Build a preview to inspect the extracted devices, masks and connectivity.";}
    function topOptions(){
      const sel=field("top");let names=[],flat=false;try{const p=FabSpice.parse(src.value);names=[...p.defs.keys()];flat=p.top.rows.length>0;}catch{}
      sel.replaceChildren(new Option("Auto-detect",""));if(flat)sel.add(new Option("Top-level devices","@TOP"));names.forEach(n=>sel.add(new Option(n,n)));
      if([...sel.options].some(o=>o.value===state.top))sel.value=state.top;else state.top="";
    }
    function switchTo(k){
      state.kind=k;const rtl=k==="rtl";src.value=state[k];q("[data-top]").hidden=rtl;
      for(const b of host.querySelectorAll("[data-format]"))b.setAttribute("aria-pressed",String(b.dataset.format===k));
      const sel=field("example");sel.replaceChildren(new Option("Choose a circuit…",""));
      (rtl?FabRTL.presets:[{id:"inv",name:"CMOS inverter"},{id:"buffer",name:"Two-stage buffer · subcircuits"}]).forEach(p=>sel.add(new Option(p.name,p.id)));
      field("route").value=state.routed?"route":"place";q(".fab-help").textContent=rtl?"Enter scalar combinational Verilog or Boolean equations. The mapper builds a CMOS transistor schematic.":"Enter four-terminal MOS devices or instantiate .subckt cells. W and L accept physical units or lambda.";
      if(!rtl)topOptions();clear();
    }
    function build(){
      clear();
      try{
        const rtl=state.kind==="rtl",design=rtl?FabRTL.compile(src.value,state.cellName?{name:state.cellName}:{}):FabSpice.compile(src.value,deck,state.top);
        const cell=SchematicDesign.layout(design.draft,deck,state.routed),r=LayoutModel.analyze(cell,deck),box=MaskTools.bounds(cell.shapes);
        r.ports=[...new Set(cell.shapes.map(s=>s.port).filter(Boolean))];
        const v=ProVerify.compare(r,cell.designIntent,deck),info=rtl?Object.entries(design.inventory).map(([k,n])=>k+" × "+n).join("  ·  "):design.ports.join("  ·  ");
        const stats=[[r.devices.length,"MOS devices"],[cell.shapes.length,"Mask rectangles"],[r.issues.length,"DRC findings"],[String(v.status),"LVS"]];
        const preview='<svg viewBox="'+[box.x-6,box.y-6,box.w+12,box.h+12].join(" ")+'" role="img" aria-label="Generated mask preview">'+LayoutModel.layers.map(l=>cell.shapes.filter(s=>s.layer===l.id).map(s=>'<rect x="'+s.x+'" y="'+s.y+'" width="'+s.w+'" height="'+s.h+'" fill="'+l.color+'" opacity=".77"/>').join("")).join("")+'</svg>';
        const truth=rtl&&design.truth?.length?'<details><summary>Truth table · '+design.truth.length+' rows</summary><div class="fab-table"><table><thead><tr>'+[...design.inputs,...design.outputs].map(n=>'<th>'+xml(n)+'</th>').join("")+'</tr></thead><tbody>'+design.truth.map(row=>'<tr>'+[...row.inputs,...row.outputs].map(n=>'<td>'+n+'</td>').join("")+'</tr>').join("")+'</tbody></table></div></details>':"";
        out.innerHTML='<h3>'+xml(cell.name)+'</h3><div class="fab-preview">'+preview+'</div><div class="fab-stats">'+stats.map(([v,k])=>'<div><strong>'+xml(v)+'</strong><span>'+k+'</span></div>').join("")+'</div><h4>'+(rtl?"Mapped gates":"Top ports")+'</h4><p>'+xml(info||"Direct connection")+'</p>'+truth+(design.warnings||[]).map(w=>'<p>'+xml(w)+'</p>').join("");
        built={cell,design};onPreview?.({cell,result:r});enable(true);
      }catch(e){out.textContent=e.message;out.classList.add("fab-error");}
    }
    host.onclick=e=>{const b=e.target.closest("button");if(!b)return;
      if(b.dataset.format){if(b.dataset.format!==state.kind){state.cellName="";switchTo(b.dataset.format);}return;}
      const k=b.dataset.do;if(k==="compile"){out.classList.remove("fab-error");build();return;}
      if(!built)return;
      try{if(k==="3d")show3D?.();if(k==="open")open(built.cell);if(k==="draft")draft(built.design.draft);if(k==="gds")save(built.cell.name.replace(/[^a-z0-9_-]/gi,"_")+".gds",FabGDS.write(built.cell,deck),"application/octet-stream");}catch(err){out.textContent=err.message;}
    };
    src.oninput=()=>{state[state.kind]=src.value;state.cellName="";field("example").value="";if(state.kind==="spice")topOptions();clear();};
    field("top").onchange=e=>{state.top=e.target.value;clear();};field("route").onchange=e=>{state.routed=e.target.value==="route";clear();};
    field("example").onchange=e=>{if(!e.target.value)return;const k=state.kind,p=FabRTL.presets.find(p=>p.id===e.target.value);
      state[k]=k==="rtl"?p.source:e.target.value==="inv"?FabSpice.example:FabSpice.hierarchy;state.cellName=k==="rtl"?p.name:"";src.value=state[k];state.top="";if(k==="spice")topOptions();clear();};
    q('input[type="file"]').onchange=async e=>{const file=e.target.files[0];if(!file)return;
      try{if(file.size>500000)throw Error("Choose a source file under 500 KB.");const t=await file.text();if(!alive)return;
        const k=/\.(?:spice|cir|sp|ckt)$/i.test(file.name)?"spice":/\.(?:sv|v)$/i.test(file.name)?"rtl":state.kind;
        state[k]=t;state.cellName="";state.top="";switchTo(k);
      }catch(err){clear();out.textContent=err.message;}finally{e.target.value="";}};
    switchTo(state.kind);
    return ()=>{alive=false;host.onclick=null;};
  }
  root.FabBuilder={mount};
})(window);
