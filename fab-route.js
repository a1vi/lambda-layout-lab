/* Manhattan trial router. Extraction checks every committed electrical merge. */
(function(root){
  "use strict";
  const empty=new Set(),shapeKey=s=>[s.layer,s.x,s.y,s.w,s.h,s.port||"",s.routeNet||""].join("|");
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
  const level=s=>s==="poly"?0:s==="metal"?1:Number(s.slice(5));
  function inspect(cell,deck){
    const result=LayoutModel.analyze(cell,deck);
    return {result,model:LinkedLayout.build(cell,result,LayoutModel.layers)};
  }
  function newIssues(prev,next){
    const known=new Set(prev.issues.map(i=>i.id+"|"+i.msg));return next.issues.some(i=>!known.has(i.id+"|"+i.msg));
  }
  function preserves(before,after,name){
    if(newIssues(before.result,after.result)||before.result.devices.length!==after.result.devices.length)return false;
    const byNew=new Map();
    for(const [id,nets] of Object.entries(before.result.shapeNets)){
      if(nets.length!==1)continue;
      const now=after.result.shapeNets[id];if(now?.length!==1)return false;
      const set=byNew.get(now[0])||new Set();set.add(nets[0]);byNew.set(now[0],set);
    }
    const channels=new Map(after.result.devices.map(d=>[d.gateId+"|"+d.activeId,d]));
    for(const d of before.result.devices){
      const q=channels.get(d.gateId+"|"+d.activeId);if(!q||q.type!==d.type||q.l!==d.l||q.w!==d.w)return false;
    }
    if((before.result.passives||[]).length!==(after.result.passives||[]).length)return false;
    for(const nets of byNew.values())if(nets.size>1){
      const targets=new Set([...nets].map(n=>before.model.intended.get(n)));
      if(targets.has(undefined)||targets.size!==1||name&&!targets.has(name))return false;
    }
    return true;
  }
  function* paths(link,deck){
    const {from:a,to:b}=link,la=level(a.layer),lb=level(b.layer);
    if(!la&&!lb)for(const v of [false,true])yield LayoutTools.route(a,b,"poly",Math.ceil(deck.rules.poly.width),v);
    const base=Math.max(1,la,lb);
    for(const z of [...new Set([base,Math.min(deck.metals,base+1),Math.min(deck.metals,base+2)])]){
      if(z<base)continue;
      const layer=LayoutTools.metal(z),w=Math.ceil(deck.rules[layer].width),via=[];
      for(const [p,l] of [[a,la],[b,lb]]){
        if(!l){
          const cut=Math.ceil(deck.rules.contact.width),pad=Math.max(cut+2*Math.ceil(deck.rules.contact.enclosure),Math.ceil(deck.rules.metal.width),Math.ceil(deck.rules.poly.width));
          for(const [layer,size] of [["poly",pad],["contact",cut],["metal",pad]])via.push({layer,x:p.x-Math.floor(size/2),y:p.y-Math.floor(size/2),w:size,h:size,port:""});
        }
        for(let n=Math.max(1,l);n<z;n++)via.push(...LayoutTools.vias(p,n,1,deck));
      }
      for(const v of [false,true])yield [...via,...LayoutTools.route(a,b,layer,w,v)];
      const pitch=w+Math.ceil(deck.rules[layer].space)+2;
      for(const k of [1,-1,2,-2,4,-4])for(const axis of ["x","y"]){
        const k0=(k>0?Math.max(a[axis],b[axis]):Math.min(a[axis],b[axis]))+k*pitch;
        const u={...a,[axis]:k0},v={...b,[axis]:k0};
        yield [...via,...LayoutTools.route(a,u,layer,w),...LayoutTools.route(u,v,layer,w),...LayoutTools.route(v,b,layer,w)];
      }
    }
  }
  async function run(flat,deck,{source,onProgress=()=>{},signal}={}){
    const local={...flat,shapes:[...flat.shapes]},added=[],first=inspect(local,deck);
    let state=first,tried=0;
    const ids=new Set(flat.shapes.map(s=>s.id)),stamp=(shapes,name)=>shapes.map(s=>{
      let id;do{id=MaskTools.uid();}while(ids.has(id));ids.add(id);
      return {...s,id,...(name&&LinkedLayout.validName(name)&&LinkedLayout.metal(s.layer)?{routeNet:name}:{})};
    });
    const commit=(batch,trial)=>{local.shapes.push(...batch);added.push(...batch);state=trial;};
    if(source&&first.model.open.length&&deck.metals>=2){
      const placed=SchematicDesign.layout(source,deck,false);
      if(placed.shapes.length===flat.shapes.length&&placed.shapes.every((s,i)=>s.id===flat.shapes[i].id&&shapeKey(s)===shapeKey(flat.shapes[i]))){
        const batch=stamp(SchematicDesign.layout(source,deck,true).shapes.filter(s=>["metal","metal2","via1"].includes(s.layer)).map(s=>({...s,port:""})));
        const trial=inspect({...local,shapes:[...local.shapes,...batch]},deck);
        if(!trial.model.open.length&&preserves(first,trial))commit(batch,trial);
      }
    }
    for(const name of first.model.open){
      while((state.model.groups.get(name)?.length||0)>1&&tried<240&&!signal?.aborted){
        const size=state.model.groups.get(name).length;let success=false;
        const seen=new Set();
        for(const net of state.model.groups.get(name)){
          const link=LinkedLayout.connection(state.model,{net},empty,undefined,"metal");if(!link)continue;
          const pair=[link.from.id,link.to.id].sort().join("|");if(seen.has(pair))continue;seen.add(pair);
          for(const shapes of paths(link,deck)){
            if(signal?.aborted||tried>=240)break;
            if(!shapes.length)continue;
            if(tried++%4===0){onProgress(name,tried);await pause();if(signal?.aborted)break;}
            const batch=stamp(shapes,name),trial=inspect({...local,shapes:[...local.shapes,...batch]},deck);
            const n=trial.model.groups.get(name)?.length;
            if(n>=1&&n<size&&preserves(state,trial,name)){commit(batch,trial);success=true;break;}
          }
          if(success||signal?.aborted||tried>=240)break;
        }
        if(!success)break;
      }
    }
    return {shapes:added,remaining:state.model.open,completed:first.model.open.filter(n=>!state.model.open.includes(n)),tried};
  }
  root.FabRoute={run};if(typeof module!=="undefined")module.exports=root.FabRoute;
})(typeof window==="undefined"?globalThis:window);
