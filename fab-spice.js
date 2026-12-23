/* Local MOS netlist elaboration. No file inclusion, simulator execution or evaluated expressions. */
(function(root){
  "use strict";
  const example=["* CMOS inverter"," .subckt INV IN OUT VDD GND","MP OUT IN VDD VDD PMOS W=1.6u L=0.4u","MN OUT IN GND GND NMOS W=0.8u L=0.4u",".ends INV",".end"].join("\n");
  const hierarchy=["* Two inverters in series",".subckt INV A Y VDD GND","MP Y A VDD VDD PMOS W=1.6u L=0.4u","MN Y A GND GND NMOS W=0.8u L=0.4u",".ends INV",".subckt BUFFER IN OUT VDD GND","X1 IN N_MID VDD GND INV","X2 N_MID OUT VDD GND INV",".ends BUFFER",".end"].join("\n");
  function parse(source){
    if(typeof source!=="string"||source.length>500000)throw Error("Choose a SPICE file under 500 KB.");
    const lines=[],defs=new Map(),models=new Map(),params=new Map(),warnings=new Set(),top={name:"",pins:[],rows:[],params:new Map()};
    let scope=top,ended=false,inFixture=false;
    const exported=/^\* Lambda Layout \|/mi.test(source);
    source.split(/\r?\n/).forEach((raw,i)=>{
      if(exported&&/^\* Example testbench/i.test(raw))inFixture=true;
      const t=raw.replace(/(?:\s+\$|;).*$/,"").trim();if(!t||t.startsWith("*"))return;
      if(t[0]==="+"){if(!lines.length)throw Error("Line "+(i+1)+": continuation without a preceding statement.");lines.at(-1).text+=" "+t.slice(1);}
      else lines.push({text:t,ln:i+1,fixture:inFixture});
    });
    function fail(ln,msg){throw Error("Line "+ln+" · "+msg);}
    for(const {text,ln,fixture} of lines){if(ended)break;
      const clean=text.replace(/\s*=\s*/g,"="),[word,...a]=clean.toUpperCase().split(/\s+/),head=word[0];
      if(word===".SUBCKT"){if(scope!==top||!a.length||defs.has(a[0]))fail(ln,"Invalid or duplicate subcircuit declaration.");
        const pins=a.slice(1);if(pins.some(p=>p.includes("=")||p==="PARAMS:"))fail(ln,"Use literal subcircuit ports and local .param statements.");if(new Set(pins).size!==pins.length)fail(ln,"Duplicate subcircuit pin.");scope={name:a[0],pins,rows:[],params:new Map()};defs.set(scope.name,scope);continue;}
      if(word===".ENDS"){if(scope===top||(a[0]&&a[0]!==scope.name))fail(ln,"Unmatched .ends.");scope=top;continue;}
      if(word===".END"){if(scope!==top)fail(ln,"Close the subcircuit with .ends.");ended=true;continue;}
      if(word===".MODEL"){const type=a[1]?.split("(")[0];if(["NMOS","PMOS"].includes(type)){models.set(a[0],type);warnings.add("Model cards identify transistor polarity. Electrical simulation uses the active teaching deck.");}else fail(ln,"Only NMOS and PMOS model cards are supported.");continue;}
      if(word===".PARAM"){for(const entry of a){const m=/^([A-Z][A-Z0-9_]*)=(.+)$/.exec(entry);if(!m)fail(ln,"Use .param NAME=literal.");(scope===top?params:scope.params).set(m[1],m[2]);}continue;}
      if([".OP",".DC",".TRAN",".AC",".TEMP",".TITLE"].includes(word)||fixture&&["C","V","I"].includes(head)){warnings.add("Simulation commands and testbench stimuli are excluded from geometry.");continue;}
      if(exported&&/^CW\d+$/.test(word)&&head==="C"){warnings.add("Extracted wiring capacitances are recomputed from the generated masks.");continue;}
      if(["V","I"].includes(head)){warnings.add("Independent sources are treated as external stimuli.");continue;}
      if(!["M","X"].includes(head))fail(ln,"Unsupported statement "+word+". Import transistor M and subcircuit X instances; keep simulation fixtures separate.");
      scope.rows.push({word,a,ln});
    }
    if(scope!==top)throw Error("Missing .ends for "+scope.name+".");
    return {defs,models,params,top,warnings};
  }
  function compile(text,deck,selected=""){
    const {defs,models,params,top,warnings}=parse(text),called=new Set([top,...defs.values()].flatMap(d=>d.rows.filter(r=>r.word[0]==="X").map(r=>r.a.at(-1))));
    let chosen=selected==="@TOP"?top:defs.get(selected.toUpperCase());
    if(selected&&!chosen)throw Error("Unknown top cell "+selected+".");
    if(!chosen){if(top.rows.length)chosen=top;else{const roots=[...defs.values()].filter(d=>!called.has(d.name));if(roots.length!==1)throw Error("Select the top subcircuit to elaborate.");chosen=roots[0];}}
    const devices=[],portNames=new Set(),netKeys=new Map(),used=new Set(),idUsed=new Set();
    function alias(key,base,usedNames,max=40){let stem=base.replace(/[^A-Z0-9_]/g,"_");if(!/^[A-Z]/.test(stem))stem="N_"+stem;stem=stem.slice(0,max);let name=stem,n=1;while(usedNames.has(name))name=stem.slice(0,max-5)+"_"+(++n);usedNames.add(name);return name;}
    function net(name,path){if(["0","GND","VSS","VSS!","GND!"].includes(name))return "GND";if(["VDD","VDD!"].includes(name))return "VDD";
      const key=path+"/"+name;if(!netKeys.has(key))netKeys.set(key,alias(key,(path?path+"_":"")+name,used));return netKeys.get(key);}
    used.add("GND");used.add("VDD");
    function value(raw,ctx,ln,seen=[]){
      const token=raw.replace(/^\{(.*)\}$/,"$1");if(ctx.has(token)){if(seen.includes(token)||seen.length>20)throw Error("Line "+ln+" · Recursive parameter "+token);return value(ctx.get(token),ctx,ln,[...seen,token]);}
      const m=/^([+]?(?:\d*\.\d+|\d+\.?\d*)(?:E[+-]?\d+)?)(MEG|LAMBDA|UM|NM|[TGMKUNPF])?$/.exec(token);if(!m)throw Error("Line "+ln+" · Unsupported numeric value "+raw+". Use a literal or named .param.");
      return Number(m[1])*(({T:1e12,G:1e9,MEG:1e6,K:1e3,M:.001,U:1e-6,UM:1e-6,N:1e-9,NM:1e-9,P:1e-12,F:1e-15,LAMBDA:deck.lambda*1e-6})[m[2]]||1);
    }
    let visits=0;
    function walk(block,path,bindings,context,ancestors){
      if(++visits>300||ancestors.length>20||ancestors.includes(block))throw Error("Recursive or oversized SPICE hierarchy.");
      const ctx=new Map([...context,...block.params]),node=n=>bindings.get(n)||net(n,path),localIds=new Set();
      for(const {word,a,ln} of block.rows){
        if(localIds.has(word))throw Error("Line "+ln+" · Duplicate instance "+word);localIds.add(word);
        const fail=m=>{throw Error("Line "+ln+" · "+m);};
        if(word[0]==="X"){const child=defs.get(a.at(-1));if(!child||a.length!==child.pins.length+1)fail("Check subcircuit name and port count on "+word+".");
          walk(child,(path?path+"/":"")+word,new Map(child.pins.map((p,i)=>[p,node(a[i])])),ctx,[...ancestors,block]);continue;}
        if(a.length<5)fail("Expected drain, gate, source, bulk and model.");
        const [drain,gate,source,body]=a.slice(0,4).map(node),model=a[4];const type=models.get(model)||(/(?:^N(?:MOS|FET)|[_-]NFET)/.test(model)?"NMOS":/(?:^P(?:MOS|FET)|[_-]PFET)/.test(model)?"PMOS":null);
        if(!type)fail("Unknown model "+model+". Supply a .model name NMOS or PMOS card.");
        if(body!==(type==="PMOS"?"VDD":"GND"))fail(type+" bulk must be tied to "+(type==="PMOS"?"VDD":"GND")+" in this teaching process.");
        const cfg=new Map();for(const s of a.slice(5)){const [k,v]=s.split("=");if(!v)fail("Expected a parameter assignment: "+s);
          if(["W","L","M"].includes(k))cfg.set(k,v);else if(["AD","AS","PD","PS","NRD","NRS"].includes(k))warnings.add("Junction geometry is recalculated from the new layout.");else fail("Unsupported device parameter "+k+".");}
        function dimension(k,def,lo,hi){if(!cfg.has(k)){warnings.add("Missing dimensions use the workbench defaults in λ.");return def;}
          const v=value(cfg.get(k),ctx,ln)/(deck.lambda*1e-6);if(!Number.isFinite(v)||v<=0||v>hi+.5)fail(k+" is outside the supported range of "+lo+"–"+hi+" λ.");
          const r=Math.max(lo,Math.min(hi,Math.round(v)));if(Math.abs(r-v)>1e-5)warnings.add(word+" "+k+" quantized from "+Number(v.toFixed(3))+"λ to "+r+"λ.");return r;}
        const w=dimension("W",type==="PMOS"?16:8,6,128),l=dimension("L",4,2,32),m=cfg.has("M")?value(cfg.get("M"),ctx,ln):1;
        if(!Number.isInteger(m)||m<1||devices.length+m>120)fail("Use a positive integer multiplicity and at most 120 expanded MOS devices.");
        for(let i=0;i<m;i++){const base=(path?path+"_":"")+word+(m>1?"_"+(i+1):"");devices.push({id:alias(base,base,idUsed),type,drain,gate,source,body,w,l});}
      }
    }
    for(const k of chosen.pins)portNames.add(net(k,""));
    walk(chosen,"",new Map(),params,[]);
    if(!devices.length)throw Error("No MOS instances in the selected circuit.");
    if(chosen===top){for(const row of chosen.rows)for(const pin of (row.word[0]==="X"?row.a.slice(0,-1):row.a.slice(0,4))){const name=net(pin,"");if(!/^N\d+$/.test(name))portNames.add(name);}warnings.add("Named top-level nodes are exposed as ports. Use .subckt for an explicit pin list.");}
    const name=chosen.name||"SPICE top",cell={name,shapes:[...portNames].map(port=>({port}))};
    const draft=root.SchematicDesign.fromExtraction({devices},cell);
    const erc=root.SchematicDesign.compile(draft);if(erc.issues.length)throw Error(erc.issues[0].message);
    return {name,draft,devices,ports:[...portNames],warnings:[...warnings]};
  }
  const api={parse,compile,example,hierarchy};root.FabSpice=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);
