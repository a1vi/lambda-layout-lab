/* Single-layer mask inspection and dimensioned SVG export. Geometry is in integer lambda. */
(function (root) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const esc = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const round = n => Number(n.toPrecision(9));
  const fmt = n => Number(n.toPrecision(4)).toLocaleString("en-US", {maximumFractionDigits:6});
  const validRect = s => s && [s.x,s.y,s.w,s.h].every(Number.isFinite) && s.w>0 && s.h>0;

  function fieldFrom(shapes) {
    const valid=shapes.filter(validRect);
    if (!valid.length) return {x:0,y:0,w:100,h:80};
    let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
    for (const s of valid) {
      x=Math.min(x,s.x);y=Math.min(y,s.y);r=Math.max(r,s.x+s.w);b=Math.max(b,s.y+s.h);
    }
    return {x,y,w:r-x,h:b-y};
  }

  // Maintain covered length on a compressed Y axis while sweeping along X.
  // Overlaps, containment, and shared edges therefore count only once.
  function unionArea(shapes) {
    const valid=shapes.filter(validRect);
    if (!valid.length) return 0;
    const ys=[...new Set(valid.flatMap(s=>[s.y,s.y+s.h]))].sort((a,b)=>a-b);
    const yIndex=new Map(ys.map((y,i)=>[y,i]));
    const events=valid.flatMap(s=>[[s.x,yIndex.get(s.y),yIndex.get(s.y+s.h),1],[s.x+s.w,yIndex.get(s.y),yIndex.get(s.y+s.h),-1]]).sort((a,b)=>a[0]-b[0]);
    const count=new Int32Array(4*ys.length),length=new Float64Array(4*ys.length);
    function update(node,lo,hi,left,right,delta) {
      if(left<=lo && hi<=right) count[node]+=delta;
      else {
        const mid=(lo+hi)>>1;
        if(left<mid)update(node*2,lo,mid,left,right,delta);
        if(right>mid)update(node*2+1,mid,hi,left,right,delta);
      }
      length[node]=count[node]>0 ? ys[hi]-ys[lo] : hi-lo===1 ? 0 : length[node*2]+length[node*2+1];
    }
    let area=0,last=events[0][0];
    for (const [x,lo,hi,change] of events) {
      area+=(x-last)*length[1];update(1,0,ys.length-1,lo,hi,change);last=x;
    }
    return area;
  }
  function rects(shapes) {
    return shapes.map(s=>"M"+s.x+" "+s.y+"h"+s.w+"v"+s.h+"h"+(-s.w)+"z").join("");
  }
  const palette={plate:"#f2f2eb",ink:"#182b31",surround:"#dfe4dc",mark:"#556a67",register:"#008b97"};
  function fitView(f,ratio) {
    const margin=Math.max(f.w,f.h)*.14, boxW=f.w+2*margin, boxH=f.h+2*margin;
    const w=Math.max(boxW,boxH*ratio),h=w/ratio;
    return {x:f.x+(f.w-w)/2,y:f.y+(f.h-h)/2,w,h};
  }
  function marks(f) {
    const short=Math.min(f.w,f.h), offset=short*.054,arm=short*.022;
    const cmds=[];
    for(const [x,y] of [[f.x-offset,f.y-offset],[f.x+f.w+offset,f.y-offset],[f.x-offset,f.y+f.h+offset],[f.x+f.w+offset,f.y+f.h+offset]]) {
      cmds.push("M"+round(x-arm)+" "+round(y)+"h"+round(arm*2)+"M"+round(x)+" "+round(y-arm)+"v"+round(arm*2));
    }
    return cmds.join("");
  }
  function scaleUnit(widthInUm) {
    const target=widthInUm*.16,power=10**Math.floor(Math.log10(target));
    const n=target/power;
    return (n>=5?5:n>=2?2:1)*power;
  }
  function plateContent(model,view) {
    const {field:f,negative,registration,lambda,name,layerName,layerPath,overlayPath}=model;
    const fg=negative?palette.plate:palette.ink,bg=negative?palette.ink:palette.plate;
    const stroke=round(view.w*.00125);
    const scale=scaleUnit(view.w*lambda),sx=view.x+view.w*.043,sy=view.y+view.h*.951;
    const bar=scale/lambda,tick=view.h*.011,textSize=view.h*.022;
    const svg=[
      "<title>"+esc(name)+" · "+esc(layerName)+" · "+(negative?"Negative":"Positive")+" mask</title>",
      "<desc>Design coordinates are in lambda. One lambda equals "+lambda+" micrometers. The dark portion of the field is opaque. Reticle marks and scale are inspection annotations.</desc>",
      '<rect x="'+view.x+'" y="'+view.y+'" width="'+view.w+'" height="'+view.h+'" fill="'+palette.surround+'"/>',
      '<rect x="'+f.x+'" y="'+f.y+'" width="'+f.w+'" height="'+f.h+'" fill="'+bg+'" stroke="'+palette.mark+'" stroke-width="'+stroke+'"/>',
      '<path d="'+layerPath+'" fill="'+fg+'" fill-rule="nonzero"/>'
    ];
    if(registration && overlayPath) svg.push('<path d="'+overlayPath+'" fill="none" stroke="'+palette.register+'" stroke-width="'+round(stroke*1.45)+'" stroke-dasharray="'+round(stroke*4)+" "+round(stroke*2)+'" opacity=".95"><title>Registration overlay · '+esc(registration)+'</title></path>');
    svg.push('<path d="'+marks(f)+'" fill="none" stroke="'+palette.mark+'" stroke-width="'+stroke+'"/>',
      '<g aria-label="Scale bar"><rect x="'+round(sx-view.w*.012)+'" y="'+round(sy-textSize*1.8)+'" width="'+round(Math.max(bar+view.w*.03,view.w*.128))+'" height="'+round(textSize*2.55)+'" rx="'+round(view.w*.003)+'" fill="'+palette.surround+'" opacity=".96"/>',
      '<path d="M'+round(sx)+" "+round(sy-tick)+"v"+round(tick)+"h"+round(bar)+"v"+round(-tick)+'" fill="none" stroke="'+palette.ink+'" stroke-width="'+round(stroke*1.6)+'"/>',
      '<text x="'+round(sx)+'" y="'+round(sy-tick*1.9)+'" fill="'+palette.ink+'" font-size="'+round(textSize)+'" font-family="monospace">'+fmt(scale)+' µm</text></g>');
    return svg.join("");
  }
  function plateSVG(model,view) {
    const data={cell:model.name,layer:model.layerName,polarity:model.negative?"negative":"positive",registration:model.registration||null,
      field_lambda:model.field,lambda_um:model.lambda,artwork_area_um2:round(model.area*model.lambda**2),view_lambda:view};
    return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="'+NS+'" width="'+round(view.w*model.lambda/1000)+'mm" height="'+round(view.h*model.lambda/1000)+'mm" viewBox="'+[view.x,view.y,view.w,view.h].map(round).join(" ")+'"><metadata>'+esc(JSON.stringify(data))+'</metadata>'+plateContent(model,view)+'</svg>';
  }
  function markup(){
    return '<div class="pm-head"><div><span class="pm-kicker">Photomask</span><h2 data-role="layername"></h2></div><div class="pm-actions"><button type="button" data-action="edit">Edit layer</button><button type="button" class="pm-export" data-action="export">Export SVG</button></div></div>'+
      '<div class="pm-selector"><div class="pm-sectitle">Layer plates <span data-role="layercount"></span></div><div class="pm-strip" data-role="strip" role="group" aria-label="Layer plates"></div></div>'+
      '<div class="pm-main"><div class="pm-viewport"><div class="pm-plate-tools"><span data-role="platelabel"></span><div><button type="button" data-action="out" aria-label="Zoom out" title="Zoom out">−</button><output data-role="zoom">100%</output><button type="button" data-action="in" aria-label="Zoom in" title="Zoom in">+</button><button type="button" data-action="fit">Fit</button></div></div>'+
      '<svg data-role="view" class="pm-view" tabindex="0" role="img" aria-label="Mask plate. Use arrow keys to pan, plus and minus to zoom, and Home to fit."></svg><div class="pm-legend"><span class="pm-dot ink"></span>Opaque<span class="pm-dot clear"></span>Clear<span data-role="overlaylegend" hidden><i></i>Registration</span></div></div>'+
      '<aside class="pm-settings"><section><h3>Plate polarity</h3><div class="pm-switch"><button type="button" data-action="positive">Positive</button><button type="button" data-action="negative">Negative</button></div><p data-role="polarityhelp"></p></section>'+
      '<section><label class="pm-label">Registration overlay<select data-role="overlay"></select></label><p>Dashed outlines align a second layer to the artwork.</p></section>'+
      '<section><h3>Field measurements</h3><dl><div><dt>Geometry area</dt><dd data-role="area"></dd></div><div><dt>Opaque coverage</dt><dd data-role="coverage"></dd></div><div><dt>Field size</dt><dd data-role="dims"></dd></div><div><dt>Grid unit</dt><dd data-role="unit"></dd></div></dl><p>Measured over the bounding box of all drawn layers.</p></section></aside></div>';
  }
  function mount(container,{cell,result,deck,initialLayer,onEdit,trace,watchTrace}){
    const shapes=(cell.shapes||[]).filter(validRect),field=fieldFrom(shapes),layers=root.LayoutModel.layers;
    const data=new Map(layers.map(l=>[l.id,{...l,shapes:[],area:0,path:""}]));
    for(const s of shapes)data.get(s.layer)?.shapes.push(s);
    for(const entry of data.values()){entry.area=unionArea(entry.shapes);entry.path=rects(entry.shapes);}
    let selected=data.has(initialLayer)?initialLayer:(data.get("poly")?.shapes.length?"poly":layers.find(l=>data.get(l.id).shapes.length)?.id||layers[0].id);
    let negative=false,overlay="",view,fit,drag=null,zoom=1;
    const wrapper=document.createElement("section");wrapper.className="pm-review";wrapper.setAttribute("aria-label","Mask plate review");wrapper.innerHTML=markup();container.replaceChildren(wrapper);
    const get=s=>wrapper.querySelector('[data-role="'+s+'"]'),plate=get("view"),strip=get("strip"),overlayInput=get("overlay");
    const abort=new AbortController();const listen=(el,type,fn,extra={})=>el.addEventListener(type,fn,{...extra,signal:abort.signal});
    const figures=new Map();const lambda=Number(deck?.lambda)>0?Number(deck.lambda):.1;
    function model(){const l=data.get(selected),reg=data.get(overlay);return {name:cell.name,field,negative,registration:reg?.name,lambda,layerName:l.name,layerPath:l.path,overlayPath:reg?.path,area:l.area};}
    function draw(){
      if(!view)return;const m=model();
      plate.setAttribute("viewBox",[view.x,view.y,view.w,view.h].map(round).join(" "));plate.innerHTML=plateContent(m,view);
      if(trace){const matches=data.get(selected).shapes.filter(s=>result?.shapeNets[s.id]?.includes(trace));
        if(matches.length){const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d",rects(matches));p.setAttribute("fill","none");p.setAttribute("stroke","#ed9b24");p.setAttribute("stroke-width","2");p.setAttribute("vector-effect","non-scaling-stroke");p.dataset.trace=trace;plate.append(p);}}

      get("zoom").textContent=Math.round(zoom*100)+"%";
    }
    function paintControls(){
      const m=model(),fill=m.area/(field.w*field.h);get("layername").textContent=m.layerName;
      get("platelabel").textContent=cell.name+" / "+m.layerName;get("layercount").textContent=String(layers.length);
      get("area").textContent=fmt(m.area*lambda*lambda)+" µm²";
      get("coverage").textContent=fmt((negative?1-fill:fill)*100)+"%";
      get("dims").textContent=fmt(field.w*lambda)+" × "+fmt(field.h*lambda)+" µm";get("unit").textContent=fmt(lambda)+" µm / λ";
      get("polarityhelp").textContent=negative?"Drawn geometry is clear on an opaque field.":"Drawn geometry is opaque on a clear field.";
      for(const action of ["positive","negative"])wrapper.querySelector('[data-action="'+action+'"]').setAttribute("aria-pressed",String((action==="negative")===negative));
      get("overlaylegend").hidden=!overlay;
      for(const [id,b] of figures)b.setAttribute("aria-pressed",String(id===selected));
      overlayInput.innerHTML='<option value="">Off</option>'+layers.filter(l=>l.id!==selected).map(l=>'<option value="'+esc(l.id)+'">'+esc(l.name)+(data.get(l.id).shapes.length?"":" · empty")+'</option>').join("");
      overlayInput.value=overlay;
      wrapper.querySelector('[data-action="edit"]').hidden=typeof onEdit!=="function";
      draw();
    }
    for(const l of layers){
      const m=data.get(l.id),b=document.createElement("button");b.type="button";b.className="pm-card";b.dataset.layer=l.id;
      b.style.setProperty("--pm-layer",l.color);b.setAttribute("aria-label",l.name+" mask, "+m.shapes.length+" shapes");
      const thumb=document.createElementNS(NS,"svg");thumb.setAttribute("viewBox",[field.x,field.y,field.w,field.h].join(" "));thumb.setAttribute("aria-hidden","true");
      const path=document.createElementNS(NS,"path");path.setAttribute("fill","currentColor");path.setAttribute("d",m.path);thumb.append(path);
      const swatch=document.createElement("span");swatch.className="pm-thumb";swatch.append(thumb);if(!m.shapes.length)swatch.classList.add("empty");
      const label=document.createElement("span");label.className="pm-layer-text";label.textContent=l.name;const qty=document.createElement("small");qty.textContent=m.shapes.length?m.shapes.length+" shape"+(m.shapes.length===1?"":"s"):"Empty";label.append(qty);b.append(swatch,label);strip.append(b);figures.set(l.id,b);
    }
    function choose(id,focus=false){
      selected=id;if(overlay===selected)overlay="";paintControls();const b=figures.get(id);
      if(focus)b.focus({preventScroll:true});
      if(b.offsetLeft<strip.scrollLeft||b.offsetLeft+b.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=b.offsetLeft-strip.clientWidth/2+b.offsetWidth/2;
    }
    function resize(){
      const r=plate.getBoundingClientRect();if(r.width<=0||r.height<=0)return;
      const cx=view?view.x+view.w/2:field.x+field.w/2,cy=view?view.y+view.h/2:field.y+field.h/2;
      fit=fitView(field,r.width/r.height);
      view={x:cx-fit.w/(zoom*2),y:cy-fit.h/(zoom*2),w:fit.w/zoom,h:fit.h/zoom};draw();
    }
    function zoomBy(factor,px=.5,py=.5){
      if(!view)return;const next=Math.max(.25,Math.min(64,zoom*factor)),w=fit.w/next,h=fit.h/next;
      view={x:view.x+(view.w-w)*px,y:view.y+(view.h-h)*py,w,h};zoom=next;draw();
    }
    listen(wrapper,"click",e=>{
      const b=e.target.closest("button");if(!b)return;
      if(b.dataset.layer){choose(b.dataset.layer);return;}
      switch(b.dataset.action){
        case "edit":onEdit?.(selected);break;
        case "positive":case "negative":negative=b.dataset.action==="negative";paintControls();break;
        case "fit":if(fit){zoom=1;view={...fit};draw();}break;
        case "out":zoomBy(.8);break;
        case "in":zoomBy(1.25);break;
        case "export":{
          const xml=plateSVG(model(),view||fitView(field,1.5));
          const url=URL.createObjectURL(new Blob([xml],{type:"image/svg+xml"})),a=document.createElement("a");a.href=url;a.download=(cell.name||"cell").replace(/[^\w-]/g,"_")+"-"+selected+"-"+(negative?"negative":"positive")+".svg";wrapper.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);break;
        }
      }
    });
    listen(overlayInput,"change",()=>{overlay=overlayInput.value;paintControls();});
    listen(strip,"keydown",e=>{const i=layers.findIndex(l=>l.id===e.target.closest("button")?.dataset.layer);if(i<0)return;
      if(!["ArrowRight","ArrowLeft","Home","End"].includes(e.key))return;e.preventDefault();
      const j=e.key==="Home"?0:e.key==="End"?layers.length-1:(i+(e.key==="ArrowRight"?1:-1)+layers.length)%layers.length;choose(layers[j].id,true);
    });
    listen(plate,"wheel",e=>{if(!view)return;e.preventDefault();const r=plate.getBoundingClientRect();zoomBy(Math.exp(-Math.max(-120,Math.min(120,e.deltaY))*.003),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);},{passive:false});
    listen(plate,"pointerdown",e=>{if(!view||e.button!==0||drag)return;e.preventDefault();plate.focus({preventScroll:true});plate.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,origin:{...view}};plate.classList.add("panning");});
    listen(plate,"pointermove",e=>{if(!drag||e.pointerId!==drag.id)return;const r=plate.getBoundingClientRect();view={...drag.origin,x:drag.origin.x-(e.clientX-drag.x)*drag.origin.w/r.width,y:drag.origin.y-(e.clientY-drag.y)*drag.origin.h/r.height};draw();});
    function end(e){if(!drag||drag.id!==e.pointerId)return;drag=null;plate.classList.remove("panning");}
    listen(plate,"pointerup",end);listen(plate,"lostpointercapture",end);listen(plate,"pointercancel",end);
    listen(plate,"keydown",e=>{if(!view)return;
      if(["+","=","-","Home","ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))e.preventDefault();else return;
      if(e.key==="+"||e.key==="=")zoomBy(1.25);else if(e.key==="-")zoomBy(.8);
      else if(e.key==="Home"){view={...fit};zoom=1;draw();}else{view.x+=({ArrowLeft:-1,ArrowRight:1}[e.key]||0)*view.w*.08;view.y+=({ArrowUp:-1,ArrowDown:1}[e.key]||0)*view.h*.08;draw();}
    });
    const ro=new ResizeObserver(resize);ro.observe(plate);paintControls();resize();choose(selected);
    function traceLayer(net){trace=net;const hit=l=>data.get(l.id).shapes.some(s=>result?.shapeNets[s.id]?.includes(net));if(net&&!hit({id:selected})){const l=layers.find(hit);if(l){choose(l.id);return;}}draw();}
    if(trace)traceLayer(trace);const off=watchTrace?.(traceLayer);
    return ()=>{off?.();abort.abort();ro.disconnect();wrapper.remove();};
  }
  const api={mount,unionArea,fieldFrom,fitView,plateSVG};root.ProMask=api;
  if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);
