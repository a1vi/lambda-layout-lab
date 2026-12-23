/* GDSII Stream, one library, BOUNDARY rectangles, TEXT ports and orthogonal SREFs. */
(function(root){
  "use strict";
  const layers={well:1,nactive:2,pactive:3,poly:4,contact:5,metal:10,via1:11,metal2:12,via2:13,metal3:14,via3:15,metal4:16,via4:17,metal5:18,via5:19,metal6:20};
  function word(n){return [(n>>>8)&255,n&255];}
  function long(n){if(!Number.isInteger(n)||n< -2147483648||n>2147483647)throw Error("Layout coordinate exceeds the GDSII database range.");return [(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];}
  function real(v){if(!v)return Array(8).fill(0);let m=Math.abs(v),e=64;while(m>=1){m/=16;e++;}while(m<1/16){m*=16;e--;}
    const r=[e|(v<0?128:0)];for(let i=0;i<7;i++){m*=256;r.push(Math.floor(m));m-=Math.floor(m);}return r;}
  function str(v){const bytes=Array.from(v,c=>c.charCodeAt(0));if(bytes.length%2)bytes.push(0);return bytes;}
  function write(doc,deck,top=doc){
    if(!root.MaskTools.validate(doc))throw Error("Resolve invalid layout geometry or hierarchy before streaming out.");
    const chunks=[],now=new Date(),date=[now.getFullYear(),now.getMonth()+1,now.getDate(),now.getHours(),now.getMinutes(),now.getSeconds()],stamp=[...date,...date].flatMap(word);
    function record(type,dt=0,data=[]){chunks.push(Uint8Array.from([...word(4+data.length),type,dt,...data]));}
    const names=new Map(),used=new Set(),order=[];
    function visit(cell,hint){
      if(names.has(cell))return;
      const base=(hint||"TOP").replace(/[^a-zA-Z0-9_$?]/g,"_").slice(0,30)||"CELL";
      let name=base,i=0;while(used.has(name))name=base.slice(0,25)+"_"+(++i);
      names.set(cell,name);used.add(name);for(const ref of cell.instances||[])visit(doc.masters[ref.ref],ref.ref);order.push(cell);
    }
    visit(top,top.name);
    record(0,2,word(600));record(1,2,stamp);record(2,6,str("LAMBDA_LAYOUT"));record(3,5,[...real(deck.lambda/100),...real(deck.lambda*1e-8)]);
    const xy=(x,y)=>[...long(x*100),...long(-y*100)];
    for(const cell of order){
      record(5,2,stamp);record(6,6,str(names.get(cell)));
      for(const s of cell.shapes){
        const layer=layers[s.layer];if(!layer)throw Error("No stream layer mapping for "+s.layer);
        record(8);record(13,2,word(layer));record(14,2,word(0));
        record(16,3,[...xy(s.x,s.y),...xy(s.x,s.y+s.h),...xy(s.x+s.w,s.y+s.h),...xy(s.x+s.w,s.y),...xy(s.x,s.y)]);record(17);
        if(s.port){record(12);record(13,2,word(layer));record(22,2,word(0));record(16,3,xy(s.x+s.w/2,s.y+s.h/2));record(25,6,str(s.port));record(17);}
      }
      for(const u of cell.instances||[]){
        const [a,b,x,d,e,y]=u.t,reflected=a*e-b*d<0,angle=(Math.round(Math.atan2(-d,a)*180/Math.PI)+360)%360;
        record(10);record(18,6,str(names.get(doc.masters[u.ref])));
        if(reflected||angle){record(26,1,word(reflected?32768:0));if(angle)record(28,5,real(angle));}
        record(16,3,xy(x,y));record(17);
      }
      record(7);
    }
    record(4);const size=chunks.reduce((n,c)=>n+c.length,0),bytes=new Uint8Array(size);let offset=0;
    for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return bytes;
  }
  root.FabGDS={layers,write};if(typeof module!=="undefined")module.exports=root.FabGDS;
})(typeof window==="undefined"?globalThis:window);
