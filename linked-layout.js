/* Physical islands are identified by extraction. Only an explicit routing or port
   name, or the known-good masks of a library cell, supplies intended connectivity. */
(function(root){
  "use strict";
  const metal=layer=>/^metal(?:[2-6])?$/.test(layer);
  const paint=layer=>metal(layer)||layer==="poly";
  const validName=n=>typeof n==="string"&&/^[a-z][a-z0-9_]{0,95}$/i.test(n);
  function remember(cell,reference){
    if(!reference)return;
    const known=root.LayoutModel.analyze(reference).shapeNets;
    for(const s of cell.shapes){
      if(s.routeNet!==undefined||!paint(s.layer))continue;
      const nets=known[s.id];if(nets?.length===1)s.routeNet=nets[0];
    }
  }
  function practice(){
    const c=root.LayoutModel.example("inverter");remember(c,c);
    const wire=c.shapes.find(s=>s.layer==="metal"&&s.x===54&&s.h===38);
    const end=wire.y+wire.h;wire.h=10;
    c.shapes.push({...wire,id:"out_lower",y:43,h:end-43});
    c.name="Inverter routing practice";c.designIntent=root.ProCells.reference("inverter");return c;
  }
  function build(cell,result,layers){
    const ordered=layers.flatMap(l=>cell.shapes.filter(s=>s.layer===l.id)).reverse(),tags=new Map(),byIsland=new Map();
    for(const s of ordered){
      const nets=result.shapeNets[s.id];if(nets?.length!==1)continue;
      const net=nets[0],name=s.port||s.routeNet;
      if(name){if(!tags.has(net))tags.set(net,new Set());tags.get(net).add(name.toUpperCase());}
      if(paint(s.layer)){if(!byIsland.has(net))byIsland.set(net,[]);byIsland.get(net).push(s);}
    }
    const intended=new Map(),groups=new Map();
    for(const [net,names] of tags){
      if(names.size!==1||!byIsland.has(net))continue;
      const [name]=names;intended.set(net,name);
      if(!groups.has(name))groups.set(name,[]);groups.get(name).push(net);
    }
    const open=[...groups.keys()].filter(name=>groups.get(name).length>1).sort();
    const map=new Map(ordered.map(s=>[s.id,s])),regions=new Map();
    for(const part of result.diffusion||[])for(const id of part.ids){
      if(!regions.has(id))regions.set(id,[]);regions.get(id).push(part);
    }
    return {ordered,map,regions,devices:result.devices,shapeNets:result.shapeNets,byIsland,intended,groups,open};
  }
  const contains=(r,p)=>p.x>=r.x&&p.y>=r.y&&p.x<r.x+r.w&&p.y<r.y+r.h;
  function hit(model,p,hidden,preferred){
    const s=(preferred&&model.ordered.find(r=>r.layer===preferred&&!hidden.has(r.layer)&&contains(r,p)))||
      model.ordered.find(r=>!hidden.has(r.layer)&&contains(r,p));
    if(!s)return null;
    const out={shape:s.id,layer:s.layer};
    if((s.layer==="poly"||s.layer.endsWith("active"))&&!hidden.has("poly")){
      const d=model.devices.find(d=>contains(d.bounds,p)&&(d.gateIds.includes(s.id)||d.activeIds.includes(s.id)));
      if(d)return {...out,device:d.id,net:d.gate,channel:true};
    }
    if(s.layer.endsWith("active")){
      const part=model.regions.get(s.id)?.find(r=>r.tiles.some(t=>contains(t,p)));
      if(part)return {...out,net:part.net};
    }
    const nets=model.shapeNets[s.id];return nets?.length===1?{...out,net:nets[0]}:out;
  }
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  // Land inside a rectangle so snapped endcaps have real overlap. Use a
  // common coordinate along the overlapping axis when two stubs face across a gap.
  function span(r,k){const size=k==="x"?r.w:r.h,mid=Math.floor(size/2),inset=Math.min(2,mid);return [r[k]+inset,r[k]+Math.max(inset,size-inset)];}
  function axisPoints(a,b,p){
    if(p!==undefined){const start=clamp(Math.round(p),...a);return [start,clamp(start,...b)];}
    if(a[1]<b[0])return [a[1],b[0]];
    if(b[1]<a[0])return [a[0],b[1]];
    const mid=Math.round((Math.max(a[0],b[0])+Math.min(a[1],b[1]))/2);return [mid,mid];
  }
  function connection(model,origin,hidden,position,preferred){
    const name=model.intended.get(origin.net),group=model.groups.get(name);
    if(!group||group.length<2)return null;
    const all=model.byIsland.get(origin.net)||[],local=model.map.get(origin.shape);
    let starts=local&&paint(local.layer)&&!hidden.has(local.layer)?[local]:all.filter(s=>!hidden.has(s.layer));
    if(position&&(!local||!paint(local.layer))){
      const access=starts.filter(s=>contains(s,position));
      if(access.length)starts=access;
      else if(starts.length){
        const dist=s=>Math.hypot(position.x-clamp(position.x,s.x,s.x+s.w),position.y-clamp(position.y,s.y,s.y+s.h));
        const min=starts.reduce((v,s)=>Math.min(v,dist(s)),Infinity);
        starts=starts.filter(s=>dist(s)<=min+.01);
      }
    }
    if((!local||!paint(local.layer))&&preferred&&starts.some(s=>s.layer===preferred))starts=starts.filter(s=>s.layer===preferred);
    let best=null,score=Infinity;
    for(const net of group){
      if(net===origin.net)continue;
      for(const b of model.byIsland.get(net)||[]){
        if(hidden.has(b.layer))continue;
        for(const a of starts){
          const [x,tx]=axisPoints(span(a,"x"),span(b,"x"),position?.x),[y,ty]=axisPoints(span(a,"y"),span(b,"y"),position?.y);
          const distance=Math.hypot(tx-x,ty-y);
          // Prefer a directly routable same-layer landing when distances tie.
          const cost=distance+(a.layer===b.layer?0:.25);
          if(cost>=score)continue;score=cost;
          best={name,from:{x,y,layer:a.layer,id:a.id,net:origin.net},to:{x:tx,y:ty,layer:b.layer,id:b.id,net},distance};
        }
      }
    }
    return best;
  }
  const api={build,hit,connection,remember,practice,validName,metal};
  root.LinkedLayout=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);

