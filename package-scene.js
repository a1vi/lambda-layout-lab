/* Orbitable orthographic package assembly. World coordinates are illustrative,
   independent of the physical units used for the actual mask texture on the die. */
(function(root){
  "use strict";
  const TAU=2*Math.PI, caches=new WeakMap();
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const layerOrder=["well","pactive","nactive","poly","metal","contact","via1","metal2","via2","metal3","via3","metal4","via4","metal5","via5","metal6"];
  const maskColors=["#6d8966","#dbaa86","#76b89e","#cf7993","#8fb8de","#efdfb1","#dac9fd","#ac96d4","#cfbbdf","#76c1c6","#b6e3da","#d1a6be","#e4c9d6","#a2c69b","#d6e5ba","#e6c492"];
  const position=(side,t,r,z)=>[[-r,t,z],[t,r,z],[r,-t,z],[-t,-r,z]][side];
  const octagon=(r,z,bevel=.21)=>[[-r+bevel,-r,z],[r-bevel,-r,z],[r,-r+bevel,z],[r,r-bevel,z],[r-bevel,r,z],[-r+bevel,r,z],[-r,r-bevel,z],[-r,-r+bevel,z]];
  const square=(x,y,rx,ry,z)=>[[x-rx,y-ry,z],[x+rx,y-ry,z],[x+rx,y+ry,z],[x-rx,y+ry,z]];
  function grain(ctx,size,count,seed,alpha){
    let n=seed>>>0;const rand=()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);
    for(let i=0;i<count;i++){const x=rand()*size,y=rand()*size;
      ctx.fillStyle=rand()>.49?"rgba(216,231,248,"+alpha+")":"rgba(3,6,13,"+alpha+")";ctx.fillRect(x,y,rand()*1.4+.4,rand()*.85+.35);}
  }
  function texture(canvas,kind,cell,result,pin,count,deck){
    let cache=caches.get(canvas);
    if(!cache){cache={};caches.set(canvas,cache);}
    const selectedNet=pin?.net||"",entries=cache[kind]||[];
    const found=entries.find(e=>e.cell===cell&&e.result===result&&e.net===selectedNet&&e.count===count&&e.deck===deck);if(found)return found.image;
    const size=640,image=canvas.ownerDocument.createElement("canvas");image.width=image.height=size;
    const ctx=image.getContext("2d");
    if(kind==="cover"){
      const g=ctx.createLinearGradient(0,0,size,size);g.addColorStop(0,"#333e46");g.addColorStop(.44,"#252e36");g.addColorStop(1,"#19222b");
      ctx.fillStyle=g;ctx.fillRect(0,0,size,size);grain(ctx,size,13000,45902,.115);
      ctx.fillStyle="#aeb8be";ctx.font="500 55px Segoe UI, sans-serif";ctx.fillText("λ",94,248);
      ctx.font="500 35px ui-monospace, Consolas, monospace";ctx.fillText("QFP–"+count,147,246);
      ctx.font="23px ui-monospace, Consolas, monospace";ctx.fillStyle="#83929b";ctx.fillText(String(cell?.name||"Custom die").slice(0,34),94,297,450);
      ctx.fillText(String(deck?.name||"").slice(0,32),94,333,450);
    }else{
      const g=ctx.createLinearGradient(0,size,size,0);
      for(const [v,c] of [[0,"#405c69"],[.17,"#334553"],[.26,"#54425e"],[.49,"#29394d"],[.7,"#385d61"],[1,"#65586b"]])g.addColorStop(v,c);
      ctx.fillStyle=g;ctx.fillRect(0,0,size,size);grain(ctx,size,5500,77334,.12);
      ctx.strokeStyle="rgba(203,229,238,.075)";ctx.lineWidth=1;
      for(let i=8;i<size;i+=14){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,size);ctx.moveTo(0,i);ctx.lineTo(size,i);ctx.stroke();}
      const shapes=cell?.shapes||[];
      if(shapes.length){
        let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
        for(const s of shapes){x=Math.min(x,s.x);y=Math.min(y,s.y);right=Math.max(right,s.x+s.w);bottom=Math.max(bottom,s.y+s.h);}
        const scale=444/Math.max(1,right-x,bottom-y),dx=(size-(right-x)*scale)/2,dy=(size-(bottom-y)*scale)/2;
        ctx.save();ctx.translate(dx,dy);ctx.scale(scale,scale);ctx.translate(-x,-y);
        const highlight=[];
        for(let i=0;i<layerOrder.length;i++){ctx.fillStyle=maskColors[i];ctx.globalAlpha=i===0?.36:.87;
          for(const s of shapes)if(s.layer===layerOrder[i]){ctx.fillRect(s.x,s.y,s.w,s.h);
            if(selectedNet&&(s.port===selectedNet||result?.shapeNets?.[s.id]?.includes(selectedNet)))highlight.push(s);}
        }
        ctx.globalAlpha=.9;ctx.lineWidth=1.6/scale;ctx.strokeStyle="#d0fff0";
        for(const s of highlight)ctx.strokeRect(s.x,s.y,s.w,s.h);
        ctx.restore();
      }
      ctx.lineWidth=1.5;ctx.strokeStyle="rgba(207,232,238,.40)";ctx.strokeRect(5,5,size-10,size-10);
    }
    entries.unshift({cell,result,net:selectedNet,count,deck,image});cache[kind]=entries.slice(0,2);return image;
  }
  function polygonHit(x,y,points){
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const [ax,ay]=points[i],[bx,by]=points[j];
      if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
    }return inside;
  }
  function wireHit(x,y,points,pad){
    for(let i=1;i<points.length;i++){
      const [ax,ay]=points[i-1],[bx,by]=points[i],dx=bx-ax,dy=by-ay;
      const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1);
      if((x-ax-t*dx)**2+(y-ay-t*dy)**2<=pad*pad)return true;
    }return false;
  }
  function paint(canvas,options){
    const ctx=canvas.getContext("2d"),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!ctx||!w||!h)return {hit:()=>null};
    const dpr=clamp(root.devicePixelRatio||1,1,2.5),width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    ctx.setTransform(width/w,0,0,height/h,0,0);
    const {cell,result,deck,pins=[],selected=1,camera={}}=options,per=pins.length/4;
    const rad=Math.PI/180,yaw=(camera.yaw??-32)*rad,pitch=clamp(camera.pitch??38,3,90)*rad;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    const explosion=clamp(Number(options.explode)||0,0,1),lid=options.lid===true||options.lid==="closed";
    const dieZ=1.02+1.57*explosion,fingerZ=.80+.42*explosion,dieR=2.02;
    const coverZ=1.76+explosion*3.4;
    const board=options.board===true,extent=board?17.5:10.2;
    const fitX=extent*(Math.abs(cy)+Math.abs(sy)),fitY=fitX*sp+cp*(lid?coverZ:dieZ+.65);
    const paddingX=w<450?19:40,paddingY=h<260?13:27;
    const scale=Math.max(.1,Math.min((w-paddingX*2)/fitX,(h-paddingY*2)/fitY))*clamp(camera.zoom??1,.2,6);
    const cx=w*.5+(camera.panX||0),cz=h*.5+cp*(lid?coverZ:dieZ+.36)*scale*.5+(camera.panY||0);
    const point=([x,y,z])=>[cx+scale*(x*cy-y*sy),cz+scale*((x*sy+y*cy)*sp-z*cp)];
    const depth=([x,y,z])=>(x*sy+y*cy)*cp+z*sp;
    const back=ctx.createRadialGradient(w*.48,h*.43,0,w*.49,h*.47,Math.max(w*.66,h*.9));
    back.addColorStop(0,"#203445");back.addColorStop(.67,"#11212f");back.addColorStop(1,"#0a1520");
    ctx.fillStyle=back;ctx.fillRect(0,0,w,h);
    const picks=[];
    function path(screen,close=false){ctx.beginPath();for(let i=0;i<screen.length;i++){const [x,y]=screen[i];if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}if(close)ctx.closePath();}
    function register(screen,pin,stroke=0){
      const xs=screen.map(p=>p[0]),ys=screen.map(p=>p[1]);picks.push({screen,pin,stroke,minX:Math.min(...xs)-stroke,maxX:Math.max(...xs)+stroke,minY:Math.min(...ys)-stroke,maxY:Math.max(...ys)+stroke});
    }
    function face(v,fill,edge=null,line=.65,tag){
      const p=v.map(point);path(p,true);ctx.fillStyle=fill;ctx.fill();
      if(edge){ctx.strokeStyle=edge;ctx.lineWidth=line;ctx.stroke();}
      if(tag!==undefined)register(p,tag);return p;
    }
    function line(v,ink,width=1,tag){const p=v.map(point);path(p);ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.stroke();if(tag!==undefined)register(p,tag,Math.max(3.2,width/2));}
    function spot(p,r,ink){const [x,y]=point(p);ctx.beginPath();ctx.ellipse(x,y,Math.max(.7,r*scale),Math.max(.55,r*scale*Math.max(.25,sp)),0,0,TAU);ctx.fillStyle=ink;ctx.fill();}
    function gradient(a,b,stops){const p=point(a),q=point(b),g=ctx.createLinearGradient(...p,...q);for(const [i,c] of stops)g.addColorStop(i,c);return g;}
    function slab(lower,upper,side,cap,edge,tag){
      const faces=lower.map((a,i)=>{const j=(i+1)%lower.length;return [a,lower[j],upper[j],upper[i]];});
      faces.sort((a,b)=>a.reduce((s,p)=>s+depth(p),0)-b.reduce((s,p)=>s+depth(p),0));
      for(const v of faces){const a=v[0],b=v[1],facing=((b[1]-a[1])*.82-(b[0]-a[0])*.58)/Math.max(.001,Math.hypot(b[0]-a[0],b[1]-a[1]));
        face(v,side[(facing>.28?2:facing<-.28?0:1)],edge,.55,tag);}
      if(cap)face(upper,cap,edge,.75,tag);
    }
    function mappedImage(image,r,z,outline){ctx.save();path(outline.map(point),true);ctx.clip();
      const a=point([-r,-r,z]),b=point([r,-r,z]),c=point([-r,r,z]);
      ctx.transform((b[0]-a[0])/image.width,(b[1]-a[1])/image.width,(c[0]-a[0])/image.height,(c[1]-a[1])/image.height,...a);
      ctx.drawImage(image,0,0);ctx.restore();}
    function flatRing(r,z,color,pixel){const corners=octagon(r,z,.09);line([...corners,corners[0]],color,pixel);}
    function inPlaneStrip(side,t,r,halfW,halfL,z){return [position(side,t-halfW,r-halfL,z),position(side,t+halfW,r-halfL,z),position(side,t+halfW,r+halfL,z),position(side,t-halfW,r+halfL,z)];}
    // A floor grid and the projected contact shadow give orbit moves a stable reference plane.
    ctx.save();ctx.globalAlpha=.45;
    for(let i=-12;i<=12;i++){const ink=i===0?"#456072":"#2f4557";line([[-12,i,-.04],[12,i,-.04]],ink,.55);line([[i,-12,-.04],[i,12,-.04]],ink,.55);}
    ctx.restore();
    const [sx,sy0]=point([.16,.18,-.02]);ctx.save();ctx.translate(sx,sy0);ctx.scale(scale*6.6,scale*Math.max(.86,5.5*sp));
    const shadow=ctx.createRadialGradient(0,0,.33,0,0,1);shadow.addColorStop(0,"rgba(1,6,10,.88)");shadow.addColorStop(.59,"rgba(2,7,12,.55)");shadow.addColorStop(1,"rgba(2,7,12,0)");ctx.fillStyle=shadow;ctx.fillRect(-1,-1,2,2);ctx.restore();
    const leads=pins.map((p,i)=>{
      const side=Math.floor(i/per),frac=((i%per)+.5)/per*2-1;
      return {...p,side,t:frac*3.25,u:frac*1.58,v:frac*2.84,net:p.net||null,chosen:p.pin===selected};
    });
    function sorted(field,r,z){return [...leads].sort((a,b)=>depth(position(a.side,a[field],r,z))-depth(position(b.side,b[field],r,z)));}
    if(board){
      const stack=[[-.52,-.46,"#bc9856"],[-.46,-.28,"#1c6458"],[-.28,-.26,"#bc9856"],[-.26,-.16,"#357a69"],[-.16,-.14,"#c39c60"],[-.14,-.025,"#286859"],[-.025,0,"#317565"]];
      for(const [bottom,top,c] of stack)slab(octagon(8.25,bottom,.48),octagon(8.25,top,.48),[c,c,c],top===0?"#174e48":null,null,null);
      flatRing(7.94,.012,"#80b09b",.9);
      for(const x of [-7.40,7.40])for(const y of [-7.40,7.40]){spot([x,y,.017],.27,"#d8b286");spot([x,y,.023],.16,"#112731");}
      function silkscreen(label,at,height,maxWidth){
        const origin=point(at),k=scale*height/24;
        ctx.save();ctx.transform(k*cy,k*sy*sp,-k*sy,k*cy*sp,...origin);
        ctx.fillStyle="#d8e5d4";ctx.font="600 24px monospace";ctx.textAlign="center";ctx.textBaseline="middle";
        ctx.fillText(label,0,0,maxWidth*24/height);ctx.restore();
      }
      silkscreen(cell.name.toUpperCase(),[0,-7.79,.04],.40,10.8);
      silkscreen("U1",[-4.25,-4.22,.04],.36,1);
      for(const p of leads){
        face(inPlaneStrip(p.side,p.t,4.78,.36*3.25/per,.44,.018),"#b8a77f","#e5d3a5",.4,p.pin);
        if(!p.net)continue;
        const t=p.t*1.87,test=position(p.side,t,7.23,.028);
        const track=[position(p.side,p.t,4.98,.03),position(p.side,p.t,5.48,.03),position(p.side,t,6.80,.03),test];
        line(track,p.chosen?"#97f9df":"#a5ac73",Math.max(p.chosen?2.6:1,Math.min(4,scale*.065)),p.pin);
        face(inPlaneStrip(p.side,t,7.23,Math.min(.32,2.6/per),.34,.035),p.chosen?"#9ffae3":"#e0bd78","#f5dca0",.7,p.pin);
        const v=options.logic?.get(p.net);spot(test,.095,v==="1"?"#97ff9e":v==="0"?"#253b46":"#bac2b7");
        const label=position(p.side,t,6.73,.045);
        silkscreen("TP"+p.pin,label,.24,Math.min(.89,9/per));
      }
    }
    const leadW=Math.min(.40,2.4/Math.max(1,per)),padW=Math.min(.17,1.04/Math.max(1,per));
    const profile=[[3.60,.51],[4.03,.51],[4.12,.48],[4.21,.37],[4.31,.14],[4.38,.085],[4.48,.065],[4.93,.065]];
    for(const lead of sorted("t",4.34,.2)){
      const {side,t,chosen,pin}=lead,hot=chosen||pin===options.hovered;
      const order=profile.slice(0,-1).map((a,i)=>({a,b:profile[i+1]}));
      order.sort((s,two)=>depth(position(side,t,(s.a[0]+s.b[0])/2,0))-depth(position(side,t,(two.a[0]+two.b[0])/2,0)));
      for(const {a,b} of order){
        const row=(s,drop=0)=>[position(side,t-leadW,s[0],s[1]-drop),position(side,t+leadW,s[0],s[1]-drop)];
        const v=[row(a)[0],row(a)[1],row(b)[1],row(b)[0]];
        const body=hot?["#4c9e9a","#75ead2","#c1ffdf","#46b9b6"]:["#566c81","#a2b7c1","#d4e0de","#768c97"];
        face([v[0],v[3],row(b,.075)[0],row(a,.075)[0]],hot?"#337974":"#485b69",null,0,pin);
        face([v[1],v[2],row(b,.075)[1],row(a,.075)[1]],hot?"#3b8980":"#4c6170",null,0,pin);
        const coat=gradient(v[0],v[1],[[0,body[0]],[.2,body[1]],[.38,body[2]],[1,body[3]]]);
        face(v,coat,null,0,pin);
      }
      const end=profile.at(-1),a=position(side,t-leadW,end[0],end[1]),b=position(side,t+leadW,end[0],end[1]);
      face([a,b,[b[0],b[1],-.005],[a[0],a[1],-.005]],hot?"#6ad6bd":"#8ea5ad",null,0,pin);
    }
    const lower=octagon(3.57,.23,.35),waist=octagon(3.76,.54,.37),upper=octagon(3.64,.80,.33);
    slab(lower,waist,["#0c1721","#1b2832","#23313a"],null,"#1a2933",null);
    slab(waist,upper,["#192935","#293b45","#354751"],gradient(upper[0],upper[4],[[0,"#3a4952"],[.47,"#283742"],[1,"#22303a"]]),"#42535c",null);
    const recessed=octagon(3.36,.815,.23);face(recessed,"#1c2b36","#586874",.7,null);
    const ceramic=octagon(3.15,.82,.19);face(ceramic,gradient(ceramic[0],ceramic[4],[[0,"#5f5260"],[.46,"#454656"],[1,"#394654"]]),"#81747c",.75,null);
    // Four stepped segments per lead reproduce the material run from molding to bond finger.
    for(const lead of sorted("t",3.28,fingerZ)){
      const {side,t,v,chosen,pin}=lead,padTop=fingerZ+.075;
      const geometry=[
        position(side,t-leadW*.7,3.57,.82),position(side,t+leadW*.7,3.57,.82),
        position(side,v+leadW*.77,2.92,padTop),position(side,v-leadW*.77,2.92,padTop)];
      face(geometry,gradient(geometry[0],geometry[1],[[0,"#7c704e"],[.3,chosen?"#acdeba":"#c0ae82"],[.73,"#b6a582"],[1,"#716843"]]),null,0,pin);
      const tongue=inPlaneStrip(side,v,2.95,leadW*.78,.11,padTop+.004);
      face(tongue,chosen?"#e5f9bd":"#cfb981","#736849",.45,pin);
    }
    const attachZ=.86+explosion*.74;
    slab(octagon(2.23,attachZ-.065,.14),octagon(2.23,attachZ,.14),["#48414c","#5d5461","#766b77"],"#726575","#9b8b92",null);
    const die=octagon(dieR,dieZ,.035);
    slab(octagon(dieR,dieZ-.14,.035),die,["#253245","#384657","#52606c"],"#384750","#788b9a",null);
    const chosen=leads.find(p=>p.chosen);
    mappedImage(texture(canvas,"die",cell,result,chosen,pins.length,deck),dieR,dieZ,die);
    if(options.rings!==false){flatRing(1.55,dieZ+.01,"#dcb379",Math.max(1.3,scale*.047));flatRing(1.48,dieZ+.012,"#89c2d2",Math.max(1.3,scale*.047));}
    for(const lead of leads){
      const {side,u,net,pin,chosen}=lead,signal=net&&!/^(GND|VSS|VDD)$/i.test(net);
      const pad=inPlaneStrip(side,u,1.79,padW,.116,dieZ+.018);
      face(pad,chosen?"#c3e3b8":"#92949e","#696673",.55,pin);
      if(options.openings!==false){
        const top=inPlaneStrip(side,u,1.79,padW*.74,.084,dieZ+.019);
        face(top,gradient(top[0],top[2],[[0,"#947644"],[.44,chosen?"#ffffbf":"#e4d2a3"],[1,"#af8e55"]]),null,0,pin);
      }
      if(net&&options.rings!==false&&!signal)line([position(side,u,1.72,dieZ+.02),position(side,u,/^VDD$/i.test(net)?1.55:1.48,dieZ+.02)],/^VDD$/i.test(net)?"#dcab76":"#85b9d4",Math.max(1,scale*.039));
      if(signal&&options.esd!==false){
        for(const sign of [-1,1]){const off=u+sign*Math.min(padW*.42,.045);
          face(inPlaneStrip(side,off,1.637,Math.min(.029,padW*.21),.042,dieZ+.024),sign<0?"#a9798f":"#9baa8f");
          line([position(side,off,1.68,dieZ+.024),position(side,off,1.72,dieZ+.024)],"#baa89a",.7);
        }
      }
    }
    if(options.wirebonds!==false){
      ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
      for(const lead of sorted("u",2.25,dieZ)){
        if(!lead.net)continue;const {side,u,v,pin,chosen}=lead;
        const a=position(side,u,1.79,dieZ+.034),b=position(side,v,2.96,fingerZ+.093);
        // Asymmetric wire loop: raised neck over the ball bond and a soft descent to the stitch.
        const neck=position(side,u,1.80,dieZ+.54),crest=position(side,u*.59+v*.41,2.34,dieZ+.85+.1*explosion);
        const samples=[];for(let j=0;j<=18;j++){const t=j/18,k=1-t;samples.push(a.map((v,i)=>k*k*k*v+3*k*k*t*neck[i]+3*k*t*t*crest[i]+t*t*t*b[i]));}
        const wire=gradient(a,b,[[0,"#f8d98c"],[.22,"#fff3ba"],[.55,"#edc775"],[.83,"#ac7b3d"],[1,"#f3d28a"]]);
        if(chosen)line(samples,"rgba(135,248,211,.32)",Math.max(4.6,scale*.10));
        line(samples,"#5e492d",Math.max(2,scale*.055),pin);line(samples,wire,Math.max(1.18,scale*.035),pin);
        spot(a,Math.min(padW*.55,.062),chosen?"#fff7b9":"#e7cc88");spot(b,.042,"#d3b97f");
      }ctx.restore();
    }
    if(lid){
      const coverBase=coverZ-.68,skirt=octagon(3.72,coverBase,.32),shoulder=octagon(3.68,coverZ-.16,.33),top=octagon(3.50,coverZ,.34);
      slab(skirt,shoulder,["#19232d","#26323a","#303c43"],null,"#36454c",null);
      slab(shoulder,top,["#344049","#3d4850","#455159"],"#27333c","#526069",null);
      mappedImage(texture(canvas,"cover",cell,result,null,pins.length,deck),3.5,coverZ,top);
      spot([-2.90,-2.87,coverZ+.008],.135,"#0d1821");spot([-2.915,-2.884,coverZ+.011],.096,"#45545c");
    }else{
      spot([-3.30,-3.30,.826],.108,"#a2b5ba");spot([-3.30,-3.30,.828],.066,"#44535a");
    }
    if(chosen){
      const test=board&&chosen.net,toe=point(position(chosen.side,test?chosen.t*1.87:chosen.t,test?7.23:4.94,.10)),right=toe[0]>cx,sign=right?1:-1;
      const label=(test?"TP":"")+String(chosen.pin).padStart(2,"0")+"  ·  "+String(chosen.port||chosen.net||"NC");
      ctx.font="600 11px ui-monospace, Consolas, monospace";
      const maxWidth=Math.max(44,w*.39),tw=Math.min(maxWidth,Math.max(53,ctx.measureText(label).width+18)),th=24;
      const lift=toe[1]<cz?-17:17,bx=clamp(toe[0]+sign*18-(right?0:tw),5,w-5-tw),by=clamp(toe[1]+lift-th/2,5,h-th-5);
      ctx.strokeStyle="#89e9d2";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(...toe);ctx.lineTo(toe[0]+sign*7,by+th/2);ctx.lineTo(right?bx:bx+tw,by+th/2);ctx.stroke();
      ctx.fillStyle="#a6f6d8";ctx.beginPath();ctx.arc(...toe,2.15,0,TAU);ctx.fill();
      ctx.beginPath();if(ctx.roundRect)ctx.roundRect(bx,by,tw,th,4);else ctx.rect(bx,by,tw,th);
      ctx.fillStyle="#0b232b";ctx.fill();ctx.strokeStyle="#58a99f";ctx.stroke();
      ctx.fillStyle="#c1fbe5";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(label,bx+tw/2,by+th/2+.5,tw-10);
      register([[bx,by],[bx+tw,by],[bx+tw,by+th],[bx,by+th]],chosen.pin);
    }
    ctx.textAlign="start";ctx.textBaseline="alphabetic";
    return {hit(x,y){for(let i=picks.length-1;i>=0;i--){const p=picks[i];if(x<p.minX||x>p.maxX||y<p.minY||y>p.maxY)continue;
      if(p.stroke?wireHit(x,y,p.screen,p.stroke):polygonHit(x,y,p.screen))return p.pin;
    }return null;}};
  }
  root.PackageScene={paint};
})(typeof window==="undefined"?globalThis:window);
