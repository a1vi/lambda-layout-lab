/* Integer-grid Manhattan routes and cut arrays. All dimensions are in lambda. */
(function(root) {
  "use strict";
  const metal = n => n === 1 ? "metal" : "metal" + n;
  function route(a,b,layer,width,verticalFirst) {
    if (a.x === b.x && a.y === b.y) return [];
    const bend = verticalFirst ? {x:a.x,y:b.y} : {x:b.x,y:a.y};
    const half = Math.floor(width/2);
    return [[a,bend],[bend,b]].filter(([p,q]) => p.x!==q.x || p.y!==q.y)
      .map(([p,q]) => ({layer,x:Math.min(p.x,q.x)-half,y:Math.min(p.y,q.y)-half,
        w:Math.abs(q.x-p.x)+width,h:Math.abs(q.y-p.y)+width,port:""}));
  }
  function vias(p,level,count,deck) {
    const id="via"+level,rule=deck.rules[id],cut=Math.ceil(rule.width),pitch=cut+Math.ceil(rule.space);
    const span=(count-1)*pitch+cut,low=metal(level),high=metal(level+1);
    const landing=Math.max(span+2*Math.ceil(rule.enclosure),Math.ceil(deck.rules[low].width),Math.ceil(deck.rules[high].width));
    const left=p.x-Math.floor(span/2),top=p.y-Math.floor(span/2);
    const shapes=[low,high].map(layer=>({layer,x:p.x-Math.floor(landing/2),y:p.y-Math.floor(landing/2),w:landing,h:landing,port:""}));
    for(let i=0;i<count;i++)for(let j=0;j<count;j++)shapes.push({layer:id,x:left+i*pitch,y:top+j*pitch,w:cut,h:cut,port:""});
    return shapes;
  }
  root.LayoutTools={route,vias,metal};
  if(typeof module!=="undefined")module.exports=root.LayoutTools;
})(typeof window==="undefined"?globalThis:window);

