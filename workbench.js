(function(){
  "use strict";
  const symbols={
    layout:"M3 3h18v18H3zM3 10h11V3m0 7v11m-5-5H3",
    capture:"M3 6h7v12h11M4 18h2m8-12h7M17 3v6M8 4h4v4H8z",
    build:"m8 6-6 6 6 6M16 6l6 6-6 6M14 3l-4 18",
    mask:"m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
    schematic:"M3 3h6v6H3zM15 15h6v6h-6zM9 6h9v9M6 9v9h9",
    verify:"M12 2 4 5v6c0 5 3 8 8 11 5-3 8-6 8-11V5zM8 12l3 3 5-6",
    cube:"m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
    analog:"M2 12h4L9 3l5 18 3-9h5",
    analysis:"M4 19V5m0 14h16M8 16v-5m4 5V7m4 9v-3m4 3V4",
    package:"M5 5h14v14H5zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z",
    plusbox:"M4 3h16v18H4zM7 12h10M12 7v10",
    book:"M12 6C8 3 4 4 2 5v14c3-1 6-2 10 0 4-2 7-1 10 0V5c-3-1-7-2-10 1zm0 0v13",
    tree:"M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4m-7 4v-4h14v4",
    link:"m9 15 6-6m-4-3 2-2a5 5 0 0 1 7 7l-3 3m-4 4-2 2a5 5 0 0 1-7-7l3-3",
    focus:"M14 4h6v6M20 4l-7 7M4 14v6h6m-6 0 7-7"
  };
  function glyph(k){
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+symbols[k]+'"/></svg>';
  }
  const labels={layout:"Layout",capture:"Schematic",build:"Builder",mask:"Masks",schematic:"Extraction",verify:"Verification",stack:"Silicon",analog:"Analog lab",analysis:"Analysis",package:"Package"};
  for(const b of document.querySelectorAll(".modes [data-mode]")){
    const k=b.dataset.mode;
    b.setAttribute("aria-label",b.textContent);b.title=b.textContent;
    b.innerHTML=glyph(k==="stack"?"cube":k)+"<span>"+labels[k]+"</span>";
  }
  for(const tag of document.querySelectorAll("i[data-icon]"))if(symbols[tag.dataset.icon])tag.innerHTML=glyph(tag.dataset.icon);
  function rulers(ctx,origin,width,height,scale){
    if(width<305||height<280)return;
    const size=20,unit=Math.pow(10,Math.floor(Math.log10(70/scale)));
    const interval=[1,2,5,10].find(n=>n*unit*scale>=52)*unit;
    ctx.save();ctx.fillStyle="#10131b";ctx.fillRect(0,0,width,size);ctx.fillRect(0,0,size,height);
    ctx.strokeStyle="#2c323e";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,size+.5);ctx.lineTo(width,size+.5);ctx.moveTo(size+.5,0);ctx.lineTo(size+.5,height);ctx.stroke();
    ctx.font="10px Consolas, monospace";ctx.textAlign="center";ctx.textBaseline="middle";
    for(const vertical of [true,false]){
      const anchor=vertical?origin.y:origin.x,limit=vertical?height:width,spacing=interval*scale/5;
      for(let i=Math.ceil((size-anchor)/spacing);anchor+i*spacing<limit;i++){
        const q=Math.round(anchor+i*spacing)+.5,major=i%5===0;
        ctx.fillStyle=major?"#697184":"#414956";
        if(vertical)ctx.fillRect(size-(major?5:3),q,major?5:3,1);else ctx.fillRect(q,size-(major?5:3),1,major?5:3);
        if(!major||q<34)continue;
        ctx.save();ctx.fillStyle=i===0?"#b7b3ff":"#939dae";
        if(vertical){ctx.translate(8,q);ctx.rotate(-Math.PI/2);}else ctx.translate(q,8);
        ctx.fillText(String(Math.round(i/5*interval)),0,0);ctx.restore();
      }
    }
    ctx.fillStyle="#a7a2ff";ctx.fillText("λ",10,10);ctx.restore();
  }
  window.Workbench={rulers};
})();
