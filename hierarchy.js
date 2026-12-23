/* Integer mask geometry, orthogonal instance transforms and Magic interchange. */
(function(root) {
  "use strict";
  const I=[1,0,0,0,1,0], Y=[1,0,0,0,-1,0];
  const uid=()=> "r"+Math.random().toString(36).slice(2,10)+Date.now().toString(36);
  const safeKey=k=>typeof k==="string" && /^[A-Za-z][A-Za-z0-9_-]{0,45}$/.test(k) && !["constructor","prototype","__proto__"].includes(k);
  const clone=o=>JSON.parse(JSON.stringify(o));
  function mul(a,b){return [a[0]*b[0]+a[1]*b[3],a[0]*b[1]+a[1]*b[4],a[0]*b[2]+a[1]*b[5]+a[2],a[3]*b[0]+a[4]*b[3],a[3]*b[1]+a[4]*b[4],a[3]*b[2]+a[4]*b[5]+a[5]];}
  const shift=(x,y)=>[1,0,x,0,1,y];
  function rect(s,t){const x=t[0]*s.x+t[1]*s.y+t[2],y=t[3]*s.x+t[4]*s.y+t[5];const w=t[0]*s.w+t[1]*s.h,h=t[3]*s.w+t[4]*s.h;return {...s,x:Math.min(x,x+w),y:Math.min(y,y+h),w:Math.abs(w),h:Math.abs(h)};}
  function bounds(list){if(!list.length)return {x:0,y:0,w:0,h:0};let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(const s of list){x=Math.min(x,s.x);y=Math.min(y,s.y);r=Math.max(r,s.x+s.w);b=Math.max(b,s.y+s.h);}return {x,y,w:r-x,h:b-y};}
  function flat(doc,cell=doc){
    const all=[],masters=doc.masters||{};
    let visits=0;
    function walk(c,t,path,seen,top,exportPorts){
      if(++visits>1000 || path.length>16)throw Error("Hierarchy exceeds the interactive editor limit.");
      for(const s of c.shapes){if(all.length>=2600)throw Error("Expanded layout exceeds 2,600 rectangles.");
        if(!path.length){all.push(s);continue;}
        const port=s.port||"",intent=port||s.routeNet||"";
        const external=exportPorts||["VDD","GND"].includes(intent.toUpperCase());
        all.push({...rect(s,t),id:path.join("/")+"/"+s.id,owner:top,localPort:port,port:exportPorts||["VDD","GND"].includes(port.toUpperCase())?port:"",
          routeNet:intent&&!external?path.join("/")+"/"+intent:intent});
      }
      for(const u of c.instances||[]){
        if(!Object.hasOwn(masters,u.ref))throw Error("Missing master "+u.ref+". Include its .mag file.");
        if(seen.includes(u.ref))throw Error("Recursive master reference: "+u.ref);
        walk(masters[u.ref],mul(t,u.t),[...path,u.id],[...seen,u.ref],top||u.id,exportPorts&&u.exportPorts===true);
      }
    }
    walk(cell,I,[],[],null,true);return {version:1,name:cell.name,shapes:all};
  }
  function validate(doc){
    if(!doc || (doc.masters && (typeof doc.masters!=="object"||Array.isArray(doc.masters))))return false;
    const masters=Object.entries(doc.masters||{});if(masters.length>80||masters.some(([k])=>!safeKey(k)))return false;
    try{
      for(const c of [doc,...masters.map(e=>e[1])]){
        if(!root.LayoutModel.validate(c))return false;
        const inst=c.instances||[],ids=new Set(c.shapes.map(s=>s.id));if(!Array.isArray(inst)||inst.length>300)return false;
        for(const u of inst){if(!u||!safeKey(u.ref)||!safeKey(u.id)||ids.has(u.id)||!Array.isArray(u.t)||u.t.length!==6)return false;ids.add(u.id);
          const [a,b,x,d,e,y]=u.t;if(!u.t.every(Number.isInteger)||Math.abs(x)>10000||Math.abs(y)>10000||a*a+b*b!==1||d*d+e*e!==1||a*d+b*e!==0)return false;}
        flat(doc,c);
      }
      return true;
    }catch{return false;}
  }
  function union(shapes){
    if(!shapes.length)return [];
    const ys=[...new Set(shapes.flatMap(s=>[s.y,s.y+s.h]))].sort((a,b)=>a-b),out=[];
    let prev=new Map();
    for(let i=0;i<ys.length-1;i++){const y=ys[i],h=ys[i+1]-y;
      const runs=shapes.filter(s=>s.y<=y && s.y+s.h>y).map(s=>[s.x,s.x+s.w]).sort((a,b)=>a[0]-b[0]);const spans=[];
      for(const r of runs){const last=spans.at(-1);if(last&&last[1]>=r[0])last[1]=Math.max(last[1],r[1]);else spans.push(r);}
      const next=new Map();for(const [a,b] of spans){const key=a+","+b;let s=prev.get(key);if(s)s.h+=h;else{ s={id:uid(),layer:shapes[0].layer,x:a,y,w:b-a,h,port:""};out.push(s);}next.set(key,s);}prev=next;
    }
    for(const s of shapes.filter(s=>s.port)){const dest=out.find(r=>r.x<s.x+s.w && r.x+r.w>s.x && r.y<s.y+s.h && r.y+r.h>s.y);if(dest.port&&dest.port!==s.port)throw Error("Merge would combine distinct port names.");dest.port=s.port;}
    for(const r of out){const names=new Set(shapes.filter(s=>s.routeNet&&r.x<s.x+s.w&&r.x+r.w>s.x&&r.y<s.y+s.h&&r.y+r.h>s.y).map(s=>s.routeNet));if(names.size===1)r.routeNet=[...names][0];}
    return out;
  }
  const magNames={well:"nwell",nactive:"ndiffusion",pactive:"pdiffusion",poly:"polysilicon",metal:"metal1",contact:"contact"};
  for(let i=2;i<=6;i++)magNames["metal"+i]="metal"+i;
  for(let i=1;i<=5;i++)magNames["via"+i]="via"+i;
  const aliases=Object.fromEntries(Object.entries(magNames).map(([id,n])=>[n,id]));
  Object.assign(aliases,{ndiff:"nactive",pdiff:"pactive",nplus:"nactive",pplus:"pactive",poly:"poly",m1:"metal",m2:"metal2",m3:"metal3",m4:"metal4",m5:"metal5",m6:"metal6",ndcontact:"contact",pdcontact:"contact",polycontact:"contact",ndc:"contact",pdc:"contact",pc:"contact",m2contact:"via1",m3contact:"via2",m4contact:"via3",m5contact:"via4",m6contact:"via5"});
  function magFile(doc,c){
    const b=bounds(flat(doc,c).shapes),magRect=s=>[s.x,-s.y-s.h,s.x+s.w,-s.y].join(" ");
    const lines=["magic","tech scmos","timestamp 0","<< checkpaint >>","rect "+magRect({x:b.x-1,y:b.y-1,w:b.w+2,h:b.h+2})];
    function layerName(s){if(s.layer!=="contact")return magNames[s.layer];const over=l=>c.shapes.some(o=>o.layer===l&&o.x<=s.x&&o.y<=s.y&&o.x+o.w>=s.x+s.w&&o.y+o.h>=s.y+s.h);return over("poly")?"polycontact":over("pactive")?"pdcontact":over("nactive")?"ndcontact":"contact";}
    for(const u of c.instances||[])if(u.exportPorts)lines.push("# lambda-export-ports "+u.id);
    const groups=new Map();for(const s of c.shapes){const n=layerName(s);if(!groups.has(n))groups.set(n,[]);groups.get(n).push(s);}
    for(const [n,ss] of groups){lines.push("<< "+n+" >>");for(const s of ss)lines.push("rect "+magRect(s));}
    for(const u of c.instances||[]){const child=bounds(flat(doc,doc.masters[u.ref]).shapes);lines.push("use "+u.ref+" "+u.id,"transform "+mul(Y,mul(u.t,Y)).join(" "),"box "+magRect(rect(child,u.t)));}
    const pins=c.shapes.filter(s=>s.port);if(pins.length){lines.push("<< labels >>");for(const s of pins)lines.push("rlabel "+layerName(s)+" "+magRect(s)+" 0 "+s.port);}
    return lines.concat("<< end >>","").join("\n");
  }
  function parseMag(text,name){
    const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith("#"));
    if(lines.shift()!=="magic")throw Error("Expected a Magic layout file.");
    const exposed=new Set([...text.matchAll(/^# lambda-export-ports ([A-Za-z][A-Za-z0-9_-]*)\s*$/gm)].map(m=>m[1]));
    const shapes=[],instances=[],labels=[];let section="",use=null,scale=1,ended=false;
    const num=(s,factor=1)=>{const n=Number(s)*factor;if(!Number.isSafeInteger(n))throw Error("Only integer λ-grid geometry is supported.");return n;};
    function finish(){if(!use)return;const {ref,id,t,array}=use,[xl,xh,dx,yl,yh,dy]=array;let k=0;
      if((Math.abs(xh-xl)+1)*(Math.abs(yh-yl)+1)>300)throw Error("Instance array is too large.");
      for(let y=0;y<=Math.abs(yh-yl);y++)for(let x=0;x<=Math.abs(xh-xl);x++){instances.push({ref,id:k++?uid():id,t:mul(Y,mul(t,mul(shift(x*dx,y*dy),Y)))});}use=null;}
    for(const line of lines){const fields=line.split(/\s+/),op=fields[0],a=fields.slice(1),head=line.match(/^<<\s*(.+?)\s*>>$/);
      if(head){finish();section=head[1];if(section==="end"){ended=true;break;}continue;}
      if(op==="use"){finish();if(!safeKey(a[0]))throw Error("Unsupported master name "+a[0]);use={ref:a[0],id:safeKey(a[1])?a[1]:uid(),t:I,array:[0,0,0,0,0,0]};continue;}
      if(op==="tech"||op==="timestamp"||op==="box")continue;
      if(op==="magscale"){scale=num(a[0])/num(a[1]);if(!(scale>0))throw Error("Invalid Magic grid scale.");continue;}
      if(op==="transform"&&use){use.t=a.map((v,i)=>num(v,[2,5].includes(i)?scale:1));if(use.t.length!==6)throw Error("Invalid instance transform.");continue;}
      if(op==="array"&&use){use.array=a.map((v,i)=>num(v,[2,5].includes(i)?scale:1));if(use.array.length!==6)throw Error("Invalid Magic array.");continue;}
      if(["checkpaint","properties"].includes(section))continue;
      if(op==="rect"&&Object.hasOwn(aliases,section)){const [x,y,r,b]=a.map(v=>num(v,scale));shapes.push({id:uid(),layer:aliases[section],x,y:-b,w:r-x,h:b-y,port:""});continue;}
      if(op==="rlabel"){const [x,y,r,b]=a.slice(1,5).map(v=>num(v,scale));labels.push({layer:aliases[a[0]],x:(x+r)/2,y:-(y+b)/2,text:a.slice(6).join(" ")});continue;}
      if(op==="port"&&section==="labels")continue;
      throw Error("Unsupported Magic record: "+line.slice(0,64));
    }
    if(!ended)throw Error("The .mag file is missing its end record.");
    for(const l of labels){const s=shapes.find(s=>s.layer===l.layer&&s.x<=l.x&&s.y<=l.y&&s.x+s.w>=l.x&&s.y+s.h>=l.y);if(!s||!/^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(l.text)||s.port&&s.port!==l.text)throw Error("Unsupported or unattached Magic label "+l.text);s.port=l.text;}
    for(const u of instances)if(exposed.has(u.id))u.exportPorts=true;
    return {version:1,name:name.slice(0,64),shapes,instances};
  }
  function importMags(files,topName){
    const cells=Object.create(null);for(const f of files){const k=f.name.replace(/^.*[\\/]/,"").replace(/\.mag$/i,"");if(!safeKey(k)||Object.hasOwn(cells,k))throw Error("Use unique alphanumeric .mag filenames starting with a letter.");cells[k]=parseMag(f.text,k);}
    const refs=new Set(Object.values(cells).flatMap(c=>c.instances.map(u=>u.ref)));
    const roots=Object.keys(cells).filter(k=>!refs.has(k));const k=topName|| (roots.length===1?roots[0]:null);if(!k||!cells[k])throw Error("Select one top-level .mag file and all its referenced masters.");
    const doc=cells[k];delete cells[k];doc.masters=cells;if(!validate(doc))throw Error("Missing, recursive, or invalid master or mask geometry.");return doc;
  }
  // Store-only ZIP output keeps the editable Magic cell files separate without dependencies.
  function zip(files){
    const enc=new TextEncoder(),local=[],central=[];let off=0,cs=0;
    const buf=n=>new Uint8Array(n),set=(a,i,v,n)=>{for(let j=0;j<n;j++)a[i+j]=(v>>>(8*j))&255;};
    function crc(a){let c=-1;for(const b of a){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^-1)>>>0;}
    for(const f of files){const n=enc.encode(f.name),d=enc.encode(f.text),sum=crc(d),h=buf(30),c=buf(46);
      set(h,0,0x04034b50,4);set(h,4,20,2);set(h,14,sum,4);set(h,18,d.length,4);set(h,22,d.length,4);set(h,26,n.length,2);
      set(c,0,0x02014b50,4);set(c,4,20,2);set(c,6,20,2);set(c,16,sum,4);set(c,20,d.length,4);set(c,24,d.length,4);set(c,28,n.length,2);set(c,42,off,4);
      local.push(h,n,d);central.push(c,n);off+=h.length+n.length+d.length;cs+=c.length+n.length;}
    const end=buf(22);set(end,0,0x06054b50,4);set(end,8,files.length,2);set(end,10,files.length,2);set(end,12,cs,4);set(end,16,off,4);return new Blob([...local,...central,end],{type:"application/zip"});
  }
  root.MaskTools={I,uid,safeKey,clone,mul,shift,rect,bounds,flat,validate,union,magFile,importMags,zip};
})(typeof window==="undefined"?globalThis:window);

