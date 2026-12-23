/* Reconcile generated masks against the last schematic and the user's current geometry. */
(function(root){
  "use strict";
  const clone=v=>JSON.parse(JSON.stringify(v));
  const values=["layer","x","y","w","h","routeNet","port","sheetOhms","pcellRole","momSide"];
  const same=(a,b)=>a&&b&&values.every(k=>(a[k]??"")===(b[k]??""));
  function plan(cell,draft,deck,connected){
    const M=root.SchematicDesign,next=M.layout(draft,deck,connected);
    const notes={devices:[],nets:[],manual:0,preserved:0,changed:0,removed:0,added:0,conflicts:[]};
    const hasBase=M.valid(cell.schematicSource)&&(cell.captureRouting||cell.shapes.some(s=>s.genKey)||cell.shapes.some(s=>s.id.endsWith("_gate")&&cell.schematicSource.parts.some(p=>s.id===p.id+"_gate")));
    if(!hasBase){notes.added=next.shapes.length;notes.devices=next.schematicSource.parts.filter(p=>M.mos(p.kind)||M.passive(p.kind)).map(p=>p.id);return {cell:next,notes,edits:next.shapes.map(after=>({after})),replaced:cell.shapes.length,initial:true};}
    const base=M.layout(cell.schematicSource,deck,cell.captureRouting?cell.captureRouting==="connected":cell.shapes.some(s=>s.layer==="metal2"));
    const edits=[];
    const oldByKey=new Map(base.shapes.map(s=>[s.genKey,s])),current=new Map(cell.shapes.map(s=>[s.genKey||s.id,s])),seen=new Set(),changedDevices=new Set(),changedNets=new Set();
    function touch(s){if(s.component)changedDevices.add(s.component);const net=s.routeNet||s.branchNet;if(net)changedNets.add(net);}
    const built=[];
    for(const fresh of next.shapes){
      const old=oldByKey.get(fresh.genKey),live=old&&(current.get(old.genKey)||current.get(old.id));oldByKey.delete(fresh.genKey);
      if(!old){built.push({...fresh});notes.added++;edits.push({after:fresh});touch(fresh);continue;}
      if(!live){if(!same(old,fresh)){touch(fresh);notes.conflicts.push((fresh.component||fresh.routeNet||fresh.id)+" · a required mask was manually deleted");}continue;}
      seen.add(live);const shape={...fresh,id:live.id};
      // A track can become a landing or a contact. Drop the former mask's electrical tags.
      for(const k of Object.keys(live))if(!(k in old)&&!(k in fresh)&&k!=="genKey")shape[k]=live[k];
      if(same(old,fresh)){built.push({...fresh,...live,genKey:fresh.genKey});notes.preserved++;continue;}
      notes.changed++;edits.push({before:live,after:shape});touch(fresh);touch(old);
      for(const k of values)if(live[k]!==old[k]&&!(live[k]==null&&old[k]==null)){
        if(fresh[k]===old[k]||live[k]===fresh[k])shape[k]=live[k];
        else if((k==="x"||k==="y")&&fresh.layer===old.layer)shape[k]=fresh[k]+live[k]-old[k];
        else notes.conflicts.push((fresh.component||fresh.routeNet||fresh.id)+" · conflicting edit to "+k);
      }
      built.push(shape);
    }
    for(const old of oldByKey.values()){
      const live=current.get(old.genKey)||current.get(old.id);if(!live)continue;seen.add(live);touch(old);
      if(!same(old,live))notes.conflicts.push((old.component||old.routeNet||old.id)+" · removal affects edited geometry");
      edits.push({before:live});notes.removed++;
    }
    const extras=cell.shapes.filter(s=>!seen.has(s));notes.manual=extras.length;
    // Reserve all existing IDs before assigning identities to newly generated geometry.
    const used=new Set([...built.filter(s=>cell.shapes.some(c=>seen.has(c)&&c.genKey===s.genKey&&c.id===s.id)).map(s=>s.id),...extras.map(s=>s.id)]);
    const occupied=new Set(extras.map(s=>s.id));let seq=0;
    for(const s of built){const old=base.shapes.find(o=>o.genKey===s.genKey),live=old&&(current.get(old.genKey)||current.get(old.id));
      if(occupied.has(s.id)||(!live&&used.has(s.id)))do{s.id="eco"+(++seq);}while(used.has(s.id)||occupied.has(s.id));
      occupied.add(s.id);
    }
    notes.devices=[...changedDevices];notes.nets=[...changedNets];notes.conflicts=[...new Set(notes.conflicts)];
    return {cell:{...cell,...next,matches:clone(draft.matches||[]),shapes:[...built,...extras.map(clone)]},notes,edits,manual:extras,initial:false};
  }
  function pairs(cell){
    const matches=cell.schematicDraft?.matches??cell.matches;
    return Array.isArray(matches)?matches.filter(m=>m&&typeof m.a==="string"&&typeof m.b==="string"&&m.a!==m.b):[];
  }
  function pairFor(cell,id){
    const s=cell.shapes.find(s=>s.id===id);if(!s?.component)return null;
    const match=pairs(cell).find(m=>m.a===s.component||m.b===s.component);
    if(!match)return null;
    return {first:s.component,second:s.component===match.a?match.b:match.a};
  }
  function move(cell,pair,dx,dy){
    const nets=new Set();
    for(const s of cell.shapes){
      if(s.component!==pair.first&&s.component!==pair.second)continue;
      s.x+=s.component===pair.first?dx:-dx;
      if(s.trackDrop){s.h+=dy;nets.add(s.routeNet);}
      else if(!s.trackVia)s.y+=dy;
    }
    for(const net of nets){
      const rail=cell.shapes.find(s=>s.genKey==="bus."+net),vias=cell.shapes.filter(s=>s.trackVia&&s.branchNet===net);
      if(!rail||!vias.length)continue;
      const xs=vias.map(s=>s.x+Math.floor(s.w/2)),left=Math.min(rail.x,Math.min(...xs)-Math.floor(rail.h/2));
      const right=Math.max(rail.x+rail.w,Math.max(...xs)+Math.ceil(rail.h/2));rail.x=left;rail.w=right-left;
    }
  }
  function branchDifferences(cell,result){
    const rows=[];for(const {a,b} of pairs(cell)){
      for(const term of ["G","D","S"]){
        const branch=id=>{
          const drop=cell.shapes.find(s=>s.component===id&&s.terminal===term&&s.trackDrop);
          if(!drop)return {length:0,vias:0,ids:[],present:false};
          const near=s=>s.x+s.w>drop.x&&s.x<drop.x+drop.w&&s.y+s.h>=drop.y&&s.y<=drop.y+drop.h;
          const vias=cell.shapes.filter(s=>s.layer==="via1"&&near(s)),ids=[drop.id,...vias.map(s=>s.id)];
          return {length:Math.max(0,drop.h-drop.w),vias:vias.length,ids,present:true};
        };
        const l=branch(a),r=branch(b);
        rows.push({a,b,term,left:l,right:r});
      }
    }return rows;
  }
  function drawPreview(box,plan){

    const frame=document.createElementNS("http://www.w3.org/2000/svg","svg"),all=[...plan.cell.shapes,...plan.edits.map(e=>e.before).filter(Boolean)];
    const l=Math.min(...all.map(s=>s.x)),r=Math.max(...all.map(s=>s.x+s.w)),t=Math.min(...all.map(s=>s.y)),b=Math.max(...all.map(s=>s.y+s.h));
    frame.setAttribute("viewBox",[l-6,t-6,r-l+12,b-t+12].join(" "));frame.setAttribute("role","img");frame.setAttribute("aria-label","Mask changes: existing in gray, removed or changed in amber, proposed in mint, retained manual shapes in blue");
    function mask(s,fill,stroke){const rect=document.createElementNS(frame.namespaceURI,"rect");for(const [a,v] of Object.entries({x:s.x,y:s.y,width:s.w,height:s.h,fill,stroke,"stroke-width":.8}))rect.setAttribute(a,v);frame.append(rect);}
    for(const s of plan.cell.shapes)mask(s,"#2c4250","#415a66");
    for(const e of plan.edits)if(e.before)mask(e.before,"#7e5831","#ffc77e");
    for(const e of plan.edits)if(e.after)mask(e.after,"#498e81","#97f3d5");
    for(const s of plan.manual||[])mask(s,"#426f9a","#81c6ff");
    const legend=document.createElement("small");legend.textContent="Amber: previous · Mint: proposed · Blue: manual";box.append(frame,legend);
  }
  root.LayoutChanges={drawPreview,plan,pairFor,move,branchDifferences};
})(typeof window==="undefined"?globalThis:window);
