/* Scalar combinational capture, technology mapping and CMOS schematic generation. */
(function(root){
  "use strict";
  const layoutModel=()=>root.SchematicDesign;
  const identifier=/^[A-Za-z][A-Za-z0-9_]*$/;
  const keywords=new Set(("module endmodule input output inout wire logic reg assign always always_comb always_ff always_latch begin end if else case endcase function task typedef parameter localparam generate endgenerate initial posedge negedge or and nand nor xor xnor not buf supply0 supply1 tri integer signed unsigned").split(" "));
  const primitiveNames=new Set(["buf","not","and","nand","or","nor","xor","xnor"]);
  const prec={"?":1,"||":2,"&&":3,"|":4,"+":4,"^":5,"~^":5,"^~":5,"&":6,"*":6};
  const opKind={"||":"or","|":"or","+":"or","&&":"and","&":"and","*":"and","^":"xor","~^":"xnor","^~":"xnor"};
  const ref=name=>({kind:"ref",name});
  const expr=(kind,...args)=>({kind,args});
  function tokens(source,boolean){
    if(typeof source!=="string"||!source.trim())throw Error("Enter a Boolean expression or a Verilog module.");
    if(source.length>100000)throw Error("The source exceeds the interactive compiler size limit.");
    const re=/\r\n|\n|\r|[ \t\f\v]+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|(?:1'[bB][01])|[A-Za-z_][A-Za-z0-9_$]*|[0-9]+|&&|\|\||~\^|\^~|[!~&|^?:+*(),;=]|[\s\S]/gy;
    const list=[];
    let line=1,column=1,depth=0,match;
    while((match=re.exec(source))){
      const raw=match[0],p={v:raw,line,column};
      const rows=raw.split(/\r\n|\n|\r/);column=rows.length===1?column+raw.length:rows.at(-1).length+1;line+=rows.length-1;
      if(raw.startsWith("//")||raw.startsWith("/*"))continue;
      if(/^\s+$/.test(raw)){
        if(boolean&&rows.length>1&&depth===0)list.push({...p,v:"\n"});
        continue;
      }
      if(raw==="(")depth++;if(raw===")")depth--;
      list.push(p);if(list.length>16000)throw Error("The source exceeds the interactive token limit.");
    }
    list.push({v:"",line,column});return list;
  }

  const HIGH="VDD",LOW="GND";
  const gateValue=(type,bits)=>{
    if(type==="INV")return 1-bits[0];
    if(type.startsWith("NAND"))return Number(!bits.every(Boolean));
    if(type.startsWith("NOR"))return Number(!bits.some(Boolean));
    const [a,b,c,d]=bits;
    if(type==="AOI21")return Number(!((a&&b)||c));
    if(type==="AOI22")return Number(!((a&&b)||(c&&d)));
    if(type==="OAI21")return Number(!((a||b)&&c));
    if(type==="OAI22")return Number(!((a||b)&&(c||d)));
    throw Error("Unknown mapped cell "+type+".");
  };
  function mapCircuit(netlist){
    const gates=[],members=new Set([...netlist.inputs,...netlist.defs.keys()].map(n=>n.toUpperCase()));
    const cache=new Map(),inverted=new Map([[HIGH,LOW],[LOW,HIGH]]),signals=new Map(),warnings=[];
    let serial=0;
    function name(){let n;do{n="SYN"+(++serial);}while(members.has(n));return n;}
    function emit(type,ins){
      if(gates.length>=120)throw Error("The mapped circuit exceeds the interactive schematic capacity.");
      const output=name();gates.push({id:"U"+(gates.length+1),type,inputs:[...ins],output});return output;
    }
    function cell(type,ins){
      const key=type+":"+ins.join(",");if(!cache.has(key))cache.set(key,emit(type,ins));return cache.get(key);
    }
    function inv(n){
      if(inverted.has(n))return inverted.get(n);
      const out=cell("INV",[n]);inverted.set(n,out);inverted.set(out,n);return out;
    }
    function op(kind,ins,neg=false){
      const isAnd=kind==="and",dom=isAnd?LOW:HIGH,neutral=isAnd?HIGH:LOW;
      if(ins.includes(dom))return neg?neutral:dom;
      let rows=[...new Set(ins.filter(v=>v!==neutral))].sort();
      if(rows.some(n=>rows.includes(inverted.get(n))))return neg?neutral:dom;
      if(!rows.length)return neg?dom:neutral;
      if(rows.length===1)return neg?inv(rows[0]):rows[0];
      while(rows.length>4)rows=[op(kind,rows.slice(0,4)),...rows.slice(4)];
      const n=cell((isAnd?"NAND":"NOR")+rows.length,rows);return neg?n:inv(n);
    }
    function xor(a,b){
      if(a===b)return LOW;if(inverted.get(a)===b)return HIGH;
      if(a===LOW)return b;if(b===LOW)return a;if(a===HIGH)return inv(b);if(b===HIGH)return inv(a);
      const nand=(x,y)=>op("and",[x,y],true),common=nand(a,b);
      return nand(nand(a,common),nand(b,common));
    }
    function flat(e,k){
      const todo=[e],children=[];while(todo.length){const p=todo.pop();if(p.kind===k)for(let i=p.args.length-1;i>=0;i--)todo.push(p.args[i]);else children.push(p);}return children;
    }
    function signal(n){
      if(!netlist.defs.has(n))return n;
      if(!signals.has(n))signals.set(n,map(netlist.defs.get(n)));return signals.get(n);
    }
    function map(e,neg=false){
      if(e.kind==="not")return map(e.args[0],!neg);
      if(e.kind==="ref"){const n=signal(e.name);return neg?inv(n):n;}
      if(e.kind==="const")return Boolean(e.value)!==neg?HIGH:LOW;
      if(e.kind==="mux"){
        const [s,a,b]=e.args.map(x=>map(x));if(a===b)return neg?inv(a):a;
        if(s===HIGH||s===LOW){const n=s===HIGH?a:b;return neg?inv(n):n;}
        const f=op("and",[op("and",[s,a],true),op("and",[inv(s),b],true)],true);return neg?inv(f):f;
      }
      if(e.kind==="xor"||e.kind==="xnor"){
        const n=flat(e,"xor").flatMap(x=>x.kind==="xnor"&&x===e?x.args:[x]).map(x=>map(x)).reduce(xor);
        return (e.kind==="xnor")!==neg?inv(n):n;
      }
      const c=flat(e,e.kind),opposite=e.kind==="or"?"and":"or";
      // Direct AOI/OAI mapping recognizes a pair of two-input product/sum terms.
      if(c.length===2&&c.some(x=>x.kind===opposite)){
        const groups=c.map(x=>flat(x,opposite)).sort((a,b)=>b.length-a.length);
        if(groups[0].length===2&&groups[1].length<=2){
          const xs=groups.flatMap(g=>g.map(x=>map(x)));
          const type=(e.kind==="or"?"AOI":"OAI")+"2"+groups[1].length,n=cell(type,xs);
          return neg?n:inv(n);
        }
      }
      return op(e.kind,c.map(x=>map(x)),neg);
    }
    const renamed=new Map(),writers=new Set(gates.map(g=>g.output));
    const bindings=netlist.outputs.map(o=>[o,signal(o)]);
    for(const g of gates)writers.add(g.output);
    for(let [o,n] of bindings){
      if(!writers.has(n)||renamed.has(n)){
        if(n===HIGH||n===LOW)n=emit("INV",[n===HIGH?LOW:HIGH]);
        else n=emit("INV",[inv(n)]);
      }
      renamed.set(n,o);
    }
    // When a port is unused after constant folding, retain its interface as a
    // high-impedance MOS gate load. Its drain and source both tie to ground.
    const used=new Set(gates.flatMap(g=>g.inputs));
    for(const n of netlist.inputs)if(!used.has(n)){gates.push({id:"U"+(gates.length+1),type:"LOAD",inputs:[n],output:null});warnings.push("Input "+n+" is unused by the logic. A gate load preserves its layout pin.");}
    for(const g of gates){g.output=renamed.get(g.output)||g.output;g.inputs=g.inputs.map(n=>renamed.get(n)||n);}
    return {gates,warnings};
  }
  function transistorNetwork(gates){
    const devices=[],groups=[];
    for(const g of gates){
      const rows=[],ins=g.inputs,internal=id=>g.id+"."+id;
      function mos(p,gate,source,drain,stack){
        const type=p?"PMOS":"NMOS";
        rows.push({id:g.id+(p?"P":"N")+(1+rows.filter(d=>d.type===type).length),type,gate,source,drain,body:p?HIGH:LOW,w:(p?16:8)*stack,l:4});
      }
      function chain(p,names,source,drain,branch){
        let start=source;names.forEach((gate,i)=>{const end=i===names.length-1?drain:internal(branch+"_"+i);mos(p,gate,start,end,names.length);start=end;});
      }
      const out=g.output;
      if(g.type==="LOAD")mos(false,ins[0],LOW,LOW,1);
      else if(g.type==="INV"){mos(true,ins[0],HIGH,out,1);mos(false,ins[0],LOW,out,1);}
      else if(g.type.startsWith("NAND")||g.type.startsWith("NOR")){
        const seriesP=g.type.startsWith("NOR");chain(seriesP,ins,seriesP?HIGH:LOW,out,"series");
        for(const gate of ins)mos(!seriesP,gate,seriesP?LOW:HIGH,out,1);
      }else{
        // AOI: parallel series NMOS branches, dual series PMOS groups.
        // OAI exchanges series and parallel by swapping the transistor type.
        const seriesP=g.type.startsWith("OAI"),a=ins.slice(0,2),b=ins.slice(2);
        chain(seriesP,a,seriesP?HIGH:LOW,out,"A");chain(seriesP,b,seriesP?HIGH:LOW,out,"B");
        const middle=internal("dual");
        for(const gate of a)mos(!seriesP,gate,seriesP?LOW:HIGH,middle,2);
        for(const gate of b)mos(!seriesP,gate,middle,out,2);
      }
      groups.push(rows);devices.push(...rows);
    }
    return {devices,groups};
  }
  function draftFor(name,inputs,outputs,gates){
    const M=layoutModel();if(!M)throw Error("The schematic editor must be loaded before synthesis.");
    const {groups,devices}=transistorNetwork(gates);
    if(devices.length+inputs.length+outputs.length+2>240)throw Error("Mapped transistor and port count exceeds the editable sheet limit.");
    const draft=M.blank(name),nets=new Map();
    const attach=(net,key)=>{if(!nets.has(net))nets.set(net,[]);nets.get(net).push(key);};
    let nextX=240;
    // Preserve gate order and align PMOS / NMOS rows in each mapped gate.
    groups.forEach(rows=>{
      const p=rows.filter(d=>d.type==="PMOS"),n=rows.filter(d=>d.type==="NMOS");
      for(const [list,y] of [[p,156],[n,372]])list.forEach((d,i)=>{
        const c={id:d.id,kind:d.type.toLowerCase(),w:d.w,l:d.l,x:nextX+144*i,y};
        draft.parts.push(c);for(const [key,net] of [["G",d.gate],["D",d.drain],["S",d.source]])attach(net,M.pin(c,key));
      });
      nextX+=Math.max(p.length,n.length)*144+60;
    });
    let portIndex=0;
    function terminal(name,kind,direction,x,y){
      const c={id:"PORT"+(++portIndex),kind,x,y};if(kind==="port")Object.assign(c,{name,direction});
      draft.parts.push(c);attach(name,c.id+".P");
    }
    terminal(HIGH,"vdd",null,240,48);terminal(LOW,"gnd",null,240,480);
    inputs.forEach((n,i)=>terminal(n,"port","input",96,132+i*72));
    outputs.forEach((n,i)=>terminal(n,"port","output",nextX,168+i*72));
    for(const pins of nets.values())for(let i=1;i<pins.length;i++)M.connect(draft,pins[i-1],pins[i]);
    const result=M.compile(draft);if(result.issues.length)throw Error(result.issues[0].message);
    return {draft,mosCount:devices.length};
  }
  class Parser{
    constructor(source,boolean){
      this.boolean=boolean;this.t=tokens(source,boolean);this.i=0;this.depth=0;
      this.defs=new Map();this.ports=new Map();this.spellings=new Map();this.header=new Set();this.references=new Map();this.name="";
    }
    peek(){return this.t[this.i].v;}
    accept(s){if(this.peek()!==s)return false;this.i++;return true;}
    need(s){if(!this.accept(s))this.fail("Expected '"+s+"'.");}
    fail(text,token=this.t[this.i]){throw Error("Line "+token.line+", column "+token.column+". "+text);}
    id(){
      const tok=this.t[this.i],name=tok.v;
      if(!identifier.test(name)||keywords.has(name)||name.length>48)this.fail("Expected a scalar identifier beginning with a letter.",tok);
      const key=name.toUpperCase();
      if(key==="VDD"||key==="GND")this.fail("VDD and GND are fixed supply nets. Use 1 or 0 in expressions.",tok);
      if(this.spellings.has(key)&&this.spellings.get(key)!==name)this.fail("Signal names collide on the layout mask labels: "+this.spellings.get(key)+" and "+name+".",tok);
      this.spellings.set(key,name);this.i++;return name;
    }
    declare(name,kind){
      if(this.ports.has(name))this.fail("Duplicate declaration for "+name+".");
      this.ports.set(name,kind);
    }
    typed(){if(["wire","logic","reg"].includes(this.peek()))this.i++;}
    assign(name,node){
      if(this.defs.has(name))this.fail("Multiple drivers for "+name+".");
      this.defs.set(name,node);
    }
    expression(min=1){
      if(++this.depth>128)this.fail("Expression nesting exceeds the interactive limit.");
      let node;const token=this.t[this.i];
      if(this.accept("(")){node=this.expression();this.need(")");}
      else if(this.accept("!")||this.accept("~"))node=expr("not",this.expression(7));
      else if(["0","1","1'b0","1'b1"].includes(this.peek().toLowerCase())){this.i++;node={kind:"const",value:Number(token.v.at(-1))};}
      else{const name=this.id();if(!this.references.has(name))this.references.set(name,token);node=ref(name);}
      // Left-associative binary operations; the conditional's false arm binds to the right.
      while(Object.hasOwn(prec,this.peek())&&prec[this.peek()]>=min){
        const op=this.peek();this.i++;
        if(!this.boolean&&(op==="+"||op==="*"))this.fail("Arithmetic requires a width-aware datapath. Use bitwise & or | in this scalar module.");
        if(op==="?"){const a=this.expression();this.need(":");node=expr("mux",node,a,this.expression(1));}
        else node=expr(opKind[op],node,this.expression(prec[op]+1));
      }
      this.depth--;return node;
    }
    declarations(d){this.typed();do{this.declare(this.id(),d);}while(this.accept(","));this.need(";");}
    primitive(kind){
      if(this.peek()!=="(")this.id();this.need("(");
      const output=this.id();this.need(",");const args=[this.expression()];while(this.accept(","))args.push(this.expression());this.need(")");this.need(";");
      if(["buf","not"].includes(kind)&&args.length!==1)this.fail(kind+" needs one input in this scalar subset.");
      let node=kind==="buf"?args[0]:expr(kind==="nand"?"and":kind==="nor"?"or":kind==="xnor"?"xor":kind,...args);
      if(["nand","nor","xnor"].includes(kind))node=expr("not",node);this.assign(output,node);
    }
    verilog(){
      this.need("module");const moduleName=this.t[this.i].v;
      if(!identifier.test(moduleName)||keywords.has(moduleName))this.fail("Enter a module name.");this.name=moduleName;this.i++;
      this.need("(");let direction=null;
      if(!this.accept(")")){
        do{
          if(["input","output"].includes(this.peek())){direction=this.peek();this.i++;this.typed();}
          const n=this.id();if(this.header.has(n))this.fail("Duplicate module port "+n+".");this.header.add(n);if(direction)this.declare(n,direction);
        }while(this.accept(","));this.need(")");
      }
      this.need(";");
      while(this.peek()&&this.peek()!=="endmodule"){
        const k=this.peek();this.i++;
        if(["input","output","wire","logic"].includes(k))this.declarations(["wire","logic"].includes(k)?"wire":k);
        else if(k==="assign"){const n=this.id();this.need("=");this.assign(n,this.expression());this.need(";");}
        else if(primitiveNames.has(k))this.primitive(k);
        else this.fail("Unsupported Verilog construct '"+k+"'. Use scalar ports, wires, assign statements or logic primitives.",this.t[this.i-1]);
      }
      this.need("endmodule");if(this.peek())this.fail("Only one complete module can be synthesized at a time.");
      for(const n of this.header)if(!["input","output"].includes(this.ports.get(n)))this.fail("Missing input/output direction for "+n+".");
      for(const [n,k] of this.ports)if(k!=="wire"&&!this.header.has(n))this.fail("Port "+n+" is missing from the module header.");
    }
    equations(){
      while(this.accept("\n")||this.accept(";")){}
      while(this.peek()){
        if(["input","output","wire"].includes(this.peek())){
          const kind=this.peek();this.i++;do{this.declare(this.id(),kind);}while(this.accept(","));
        }else if(this.t[this.i+1]?.v==="="){
          const name=this.id();this.need("=");this.assign(name,this.expression());
        }else{
          if(this.defs.size)this.fail("Use NAME = expression for each equation.");
          const val=this.expression();let name="Y";while(this.spellings.has(name.toUpperCase()))name+="O";this.assign(name,val);
        }
        if(this.peek()&&this.peek()!==";"&&this.peek()!=="\n")this.fail("Expected an equation separator.");
        while(this.accept(";")||this.accept("\n")){}
      }
    }
    parse(){
      if(this.boolean)this.equations();else this.verilog();
      const inputs=[],outputs=[];
      for(const [n,k] of this.ports){if(k==="input")inputs.push(n);if(k==="output")outputs.push(n);}
      const declaredInputs=inputs.length>0;
      for(const [n,token] of this.references){
        if(this.defs.has(n)||this.ports.get(n)==="input")continue;
        if(this.boolean&&!declaredInputs&&!this.ports.has(n)){inputs.push(n);continue;}
        this.fail("Undriven or undeclared signal '"+n+"'.",token);
      }
      for(const n of this.defs.keys()){
        if(this.ports.get(n)==="input")this.fail("Input "+n+" cannot be driven by a gate or assignment.");
        if(!this.boolean&&!this.ports.has(n))this.fail("Declare driven net "+n+" as an output or wire.");
      }
      if(this.boolean&&!outputs.length)for(const n of this.defs.keys())if(!this.references.has(n)&&this.ports.get(n)!=="wire")outputs.push(n);
      for(const n of outputs)if(!this.defs.has(n))this.fail("Output "+n+" has no driver.");
      const complete=new Set(),pending=new Set();
      const visit=n=>{
        if(!this.defs.has(n)||complete.has(n))return;if(pending.has(n))this.fail("Combinational cycle at "+n+".");if(pending.size>200)this.fail("Logic dependence exceeds the interactive depth limit.");
        pending.add(n);const nodes=[this.defs.get(n)];while(nodes.length){const e=nodes.pop();if(e.kind==="ref")visit(e.name);else if(e.args)nodes.push(...e.args);}
        pending.delete(n);complete.add(n);
      };
      for(const n of this.defs.keys())visit(n);
      if(!outputs.length)this.fail("Define at least one output equation.");
      return {inputs,outputs,defs:this.defs,name:this.name};
    }
  }
  const presets=[];
  function preset(id,name,category,source){presets.push({id,name,category,source});}
  preset("inv","Inverter","Inverters and buffers","Y = ~A;");
  preset("buf","Buffer","Inverters and buffers","Y = A;");
  for(const [name,symbol,invert] of [["AND","&",false],["NAND","&",true],["OR","|",false],["NOR","|",true]]){
    for(const n of [2,3,4]){
      const inputs=["A","B","C","D"].slice(0,n);
      preset(name.toLowerCase()+n,name+n,"Logic gates","Y = "+(invert?"~":"")+"("+inputs.join(" "+symbol+" ")+");");
    }
  }
  preset("xor2","XOR2","Parity and selection","Y = A ^ B;");
  preset("xnor2","XNOR2","Parity and selection","Y = ~(A ^ B);");
  preset("xor3","Odd parity · 3 inputs","Parity and selection","Y = A ^ B ^ C;");
  preset("even4","Even parity · 4 inputs","Parity and selection","Y = ~(A ^ B ^ C ^ D);");
  preset("mux2","2:1 multiplexer","Parity and selection","Y = S ? B : A;");
  preset("mux4","4:1 multiplexer","Parity and selection","Y = S1 ? (S0 ? D : C) : (S0 ? B : A);");
  preset("aoi21","AOI21","Compound gates","Y = ~((A & B) | C);");
  preset("aoi22","AOI22","Compound gates","Y = ~((A & B) | (C & D));");
  preset("oai21","OAI21","Compound gates","Y = ~((A | B) & C);");
  preset("oai22","OAI22","Compound gates","Y = ~((A | B) & (C | D));");
  preset("ao21","AO21","Compound gates","Y = (A & B) | C;");
  preset("oa21","OA21","Compound gates","Y = (A | B) & C;");
  preset("majority","Majority voter","Arithmetic and decode","Y = (A & B) | (C & (A | B));");
  preset("halfadd","Half adder","Arithmetic and decode","SUM = A ^ B;\nCARRY = A & B;");
  preset("fulladd","Full adder","Arithmetic and decode","P = A ^ B;\nSUM = P ^ CIN;\nCOUT = (A & B) | (P & CIN);");
  preset("eq2","Equality comparator · 2 bits","Arithmetic and decode","EQ = ~(A1 ^ B1) & ~(A0 ^ B0);");
  preset("decode2","2-to-4 decoder","Arithmetic and decode","Y0 = ~A & ~B;\nY1 = ~A & B;\nY2 = A & ~B;\nY3 = A & B;");
  preset("demux","1-to-2 demultiplexer","Arithmetic and decode","Y0 = D & ~S;\nY1 = D & S;");
  function compile(source,options={}){
    const requested=options.format||"auto";if(!["auto","boolean","verilog"].includes(requested))throw Error("Choose Boolean or Verilog source.");
    const first=typeof source==="string"?source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g," ").trimStart():"";
    const format=requested==="auto"?(/^module\b/.test(first)?"verilog":"boolean"):requested;
    const parsed=new Parser(source,format==="boolean").parse(),{inputs,outputs}=parsed;
    const name=String(options.name||parsed.name||outputs.join("_")+"_logic").trim();
    if(!name||name.length>96||/[\r\n]/.test(name))throw Error("Use a cell name of 1–96 characters.");
    const {gates,warnings}=mapCircuit(parsed),{draft,mosCount}=draftFor(name,inputs,outputs,gates);
    const inventory=Object.create(null);for(const g of gates)inventory[g.type]=(inventory[g.type]||0)+1;
    const truth=[];
    if(inputs.length<=8)for(let i=0;i<2**inputs.length;i++){
      const values=new Map([[HIGH,1],[LOW,0]]),bits=inputs.map((n,k)=>Number(Boolean(i&2**(inputs.length-1-k))));
      inputs.forEach((n,k)=>values.set(n,bits[k]));
      for(const g of gates)if(g.output)values.set(g.output,gateValue(g.type,g.inputs.map(n=>values.get(n))));
      truth.push({inputs:bits,outputs:outputs.map(n=>values.get(n))});
    }
    return {name,format,inputs,outputs,gates,inventory,truth,draft,mosCount,warnings};
  }
  const api={compile,presets};root.FabRTL=api;if(typeof module!=="undefined")module.exports=api;
})(typeof window==="undefined"?globalThis:window);
