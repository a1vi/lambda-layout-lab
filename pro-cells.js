/* Editable educational CMOS PCells. Coordinates and dimensions use integer lambda. */
(function (root) {
  "use strict";
  function parameter(value, fallback, low, high, label) {
    const n = value === undefined ? fallback : Number(value);
    if (!Number.isInteger(n) || n < low || n > high) {
      throw new RangeError(label + " must be a whole number from " + low + " to " + high + ".");
    }
    return n;
  }

  function make(kind, options = {}) {
    if (!["mirror", "pair", "mos"].includes(kind)) throw new Error("Unknown analog cell.");
    const type = String(options.type || "NMOS").toUpperCase();
    if (type !== "NMOS" && type !== "PMOS") throw new Error("Choose NMOS or PMOS.");
    const w = parameter(options.w, kind === "mos" ? 12 : 16, 6, 64, "Finger width");
    const l = parameter(options.l, 4, 2, 12, "Gate length");
    const fingers = kind === "mos" ? parameter(options.fingers, 4, 1, 12, "Fingers") : 4;
    const pattern = options.pattern || "centroid";
    if (!["centroid", "grouped"].includes(pattern)) throw new Error("Choose centroid or grouped placement.");
    const body = type === "PMOS" ? "VDD" : "GND";
    const shapes = [], devices = [], matchGroups = {A: [], B: []};
    const params = {type, w, l, fingers};
    if (kind !== "mos") params.pattern = pattern;
    const title = {mirror: "Matched current mirror", pair: "Differential input pair", mos: type + " PCell"};
    const ports = kind === "mos" ? ["G", "D", "S"] : kind === "pair" ?
      ["INP", "INN", "OUTP", "OUTN", "TAIL"] : ["IREF", "IOUT", body];
    const cell = {version: 1, name: title[kind], shapes, designKind: kind, designParams: params,
      designIntent: {devices, ports}, matchGroups};
    const activeLayer = type === "PMOS" ? "pactive" : "nactive";
    const stripe = 10;
    let serial = 0;
    function add(layer, x, y, width, height, port = "", id) {
      const shape = {id: id || ("pc" + (++serial)), layer, x, y, w: width, h: height, port};
      shapes.push(shape);
      return shape;
    }
    function horizontal(layer, x1, x2, y, port) {
      return add(layer, Math.min(x1, x2) - 2, y - 2, Math.abs(x2 - x1) + 4, 4, port);
    }
    function vertical(layer, x, y1, y2, port) {
      return add(layer, x - 2, Math.min(y1, y2) - 2, 4, Math.abs(y2 - y1) + 4, port);
    }
    function cut(layer, x, y) { add(layer, x - 1, y - 1, 2, 2); }

    // Space each opening symmetrically within the active stripe. All cuts have
    // a full lambda of poly/active and M1 enclosure in the shipped teaching decks.
    function access(x, y, width) {
      const count = 1 + Math.floor((width - 4) / 5);
      const first = y + Math.floor((width - 5 * (count - 1)) / 2);
      const last = first + 5 * (count - 1);
      vertical("metal", x, first, last);
      for (let i = 0; i < count; i++) cut("contact", x, first + i * 5);
      return y + Math.floor(width / 2);
    }
    function gate(x, y, unit, group) {
      const id = unit + "_gate", center = x + Math.floor(l / 2);
      add("poly", x, y - 9, l, w + 12, "", id);
      if (l < 4) add("poly", center - 2, y - 9, 4, 6);
      cut("contact", center, y - 6);
      if (group) matchGroups[group].push(id);
      return center;
    }
    function expected(unit, gateNet, drainNet, sourceNet) {
      devices.push({id: unit, type, gate: gateNet, drain: drainNet, source: sourceNet, body, w, l});
    }
    function well(x, y, width, height) {
      if (type === "PMOS") add("well", x - 5, y - 5, width + 10, height + 10);
    }

    if (kind === "mos") {
      const pitch = stripe + l, total = stripe + fingers * pitch;
      well(0, 0, total, w);
      add(activeLayer, 0, 0, total, w, "", "active");
      const buses = new Map([["G", []], ["S", []], ["D", []]]);
      const track = {G: -16, S: w + 8, D: w + 17};
      function tap(name, x, y) {
        vertical("metal", x, y, track[name]);
        cut("via1", x, track[name]);
        buses.get(name).push(x);
      }
      for (let i = 0; i < fingers; i++) {
        const unit = "F" + (i + 1), cx = gate(stripe + i * pitch, 0, unit);
        tap("G", cx, -6);
        expected(unit, "G", "D", "S");
      }
      for (let i = 0; i <= fingers; i++) {
        const x = i * pitch + stripe / 2, mid = access(x, 0, w);
        tap(i % 2 ? "D" : "S", x, mid);
      }
      for (const [net, xs] of buses) horizontal("metal2", Math.min(...xs) - 4, Math.max(...xs) + 4, track[net], net);
      return cell;
    }

    // Two rows of identical, identically oriented unit devices. In AB/BA the
    // channel centroids of groups A and B coincide along both mask axes.
    // Physical wiring is intentionally explicit so extraction detects edits.
    const unitWidth = 2 * stripe + l, colPitch = unitWidth + 14;
    const rowPitch = w + 50, arrayRight = colPitch + unitWidth;
    const placement = pattern === "centroid" ? ["AB", "BA"] : ["AB", "AB"];
    const centerX = unitWidth + 7;
    const spines = kind === "pair" ? {
      INP: -8, OUTP: -17, INN: arrayRight + 8, OUTN: arrayRight + 17, TAIL: centerX
    } : {IREF: -8, IOUT: arrayRight + 8, [body]: centerX};
    const spinTaps = new Map(ports.map(net => [net, []]));
    const counts = {A: 0, B: 0};
    well(0, 0, arrayRight, rowPitch + w);
    for (let row = 0; row < 2; row++) {
      const y = row * rowPitch, routes = new Map();
      function tap(net, x, fromY, railY) {
        vertical("metal", x, fromY, railY);
        cut("via1", x, railY);
        const key = net + "/" + railY;
        if (!routes.has(key)) routes.set(key, {net, railY, xs: []});
        routes.get(key).xs.push(x);
      }
      for (let col = 0; col < 2; col++) {
        const x = col * colPitch, group = placement[row][col], a = group === "A";
        const unit = group + (++counts[group]);
        const g = kind === "mirror" ? "IREF" : a ? "INP" : "INN";
        const d = kind === "mirror" ? (a ? "IREF" : "IOUT") : (a ? "OUTP" : "OUTN");
        const s = kind === "mirror" ? body : "TAIL";
        add(activeLayer, x, y, unitWidth, w, "", unit + "_active");
        const gx = gate(x + stripe, y, unit, group), sx = x + stripe / 2, dx = x + unitWidth - stripe / 2;
        tap(g, gx, y - 6, y - (kind === "mirror" || a ? 18 : 10));
        tap(s, sx, access(sx, y, w), y + Math.floor(w / 2));
        tap(d, dx, access(dx, y, w), y + w + (a ? 8 : 16));
        expected(unit, g, d, s);
      }
      for (const {net, railY, xs} of routes.values()) {
        xs.push(spines[net]);
        horizontal("metal2", Math.min(...xs), Math.max(...xs), railY);
        cut("via2", spines[net], railY);
        spinTaps.get(net).push(railY);
      }
    }
    for (const [net, ys] of spinTaps) vertical("metal3", spines[net], Math.min(...ys) - 4, Math.max(...ys) + 4, net);
    return cell;
  }
  function reference(key){
    const n=(gate,drain,source,w)=>({type:"NMOS",gate,drain,source,body:"GND",w,l:4});
    const p=(gate,drain,source,w)=>({type:"PMOS",gate,drain,source,body:"VDD",w,l:4});
    const inv=(input,out)=>[p(input,out,"VDD",11),n(input,out,"GND",9)];
    const specs={
      inverter:[["IN","OUT","VDD","GND"],inv("IN","OUT")],
      nand:[["A","B","OUT","VDD","GND"],[p("A","OUT","VDD",12),p("B","OUT","VDD",12),n("A","middle","GND",8),n("B","OUT","middle",8)]],
      nor:[["A","B","OUT","VDD","GND"],[p("A","middle","VDD",8),p("B","OUT","middle",8),n("A","OUT","GND",12),n("B","OUT","GND",12)]],
      tgate:[["IN","OUT","EN","ENB"],[p("ENB","OUT","IN",12),n("EN","OUT","IN",10)]],
      nmos:[["GND","OUT","IN"],[n("IN","OUT","GND",12)]],
      pair:[["IN","OUT","VDD","GND"],[...inv("IN","internal"),...inv("internal","OUT")]]
    };
    if(!Object.hasOwn(specs,key))return null;
    const [ports,devices]=specs[key];return {ports,devices};
  }
  root.ProCells = {make,reference};
  if (typeof module !== "undefined") module.exports = root.ProCells;
})(typeof window === "undefined" ? globalThis : window);
