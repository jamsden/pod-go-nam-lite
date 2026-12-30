// Pedals and amps built from shared parts. A piece of gear is a small list (gear.js); this file puts it together and lights it.
//   var d = PedalArt.make(PedalArt.gear.scream808, { width: 230, worn: true });  document.body.appendChild(d.canvas);
//   d.set('Gain', 0.7); d.lamp(false); d.spin(1.2); d.resize(900);
// Sizes are in the gear's own units (about a millimetre and a bit). Light always comes from the top left.
(function (root) {
  'use strict';
  var S = root.PAShaders, T = root.PALetters, gl = null, glc = null, progs = {}, buf = null, dial = null, fbo = null, texA = null, texB = null, tw = 0, th = 0, SWEEP = 300;
  function hex(c) { if (Array.isArray(c)) return c; var n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { return Math.pow(v / 255, 2.2); }); }
  function start() {
    if (gl) return; glc = document.createElement('canvas'); gl = glc.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) { gl = null; throw new Error('This computer cannot draw the pedal art'); }
    // the graphics chip was reset (sleep, a driver update): forget it all, so the next picture starts afresh
    glc.addEventListener('webglcontextlost', function () { gl = glc = buf = dial = fbo = texA = texB = null; progs = {}; tw = th = 0; if (root.PedalArt.onlost) root.PedalArt.onlost(); });
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    dial = numbers();
  }
  function prog(name) {
    if (progs[name]) return progs[name]; var p = gl.createProgram();
    [[gl.VERTEX_SHADER, S.VERT], [gl.FRAGMENT_SHADER, S[name]]].forEach(function (x) { var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var o = { p: p, u: {}, n: gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) }; for (var i = 0; i < o.n; i++) { var a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); o.u[k] = [gl.getUniformLocation(p, a.name), a.type]; } return progs[name] = o;
  }
  function put(P, v) { for (var k in v) { var u = P.u[k], x = v[k]; if (!u || x === undefined) continue; var n = u[1];
    if (n === gl.FLOAT) gl.uniform1f(u[0], x); else if (n === gl.INT || n === gl.SAMPLER_2D) gl.uniform1i(u[0], x); else if (n === gl.FLOAT_VEC2) gl.uniform2fv(u[0], x); else if (n === gl.FLOAT_VEC3) gl.uniform3fv(u[0], x); else gl.uniform4fv(u[0], x); } }
  function tex(cv, old) { var t = old || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }
  function numbers() {                                 // the ring of numbers on a skirted knob: 0 to 10 round the sweep
    var c = document.createElement('canvas'), x = c.getContext('2d'), R = 256; c.width = c.height = 512; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.translate(R, R);
    for (var i = 0; i <= 10; i++) { x.save(); x.rotate((SWEEP / 2 - i * SWEEP / 10) * Math.PI / 180); T.draw(x, i, { x: 0, y: -R * 0.80, size: 46, weight: 1.05, color: '#fff' }); x.restore(); } return tex(c);
  }
  function target(w, h) {
    if (w <= tw && h <= th) return; tw = Math.max(w, tw); th = Math.max(h, th); glc.width = tw; glc.height = th; [texA, texB].forEach(function (t) { if (t) gl.deleteTexture(t); });
    if (!fbo) fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    function mk(i, f) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, tw, th); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return t; }
    texA = mk(0, gl.RGBA32F); texB = mk(1, gl.RGBA16F); var d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, tw, th); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  }

  var SHAPE = { box: 0, disc: 1 }, FIN = { paint: 0, hammered: 1, brushed: 2, crinkle: 3, tolex: 4, cloth: 5, swirl: 6, ribbed: 7, masking: 8, gaffer: 9, satin: 10, gloss: 11, wood: 12, dymo: 13 };
  var KNOBS = { scallop: 0, scallopPlain: 1, wing: 2, lobed: 3, numbered: 4, dish: 5, ribbed: 6, bar: 7 }, KH = { scallop: 13, scallopPlain: 12, wing: 12, lobed: 12, numbered: 11, dish: 9, ribbed: 15, bar: 10 };
  var HARD = { foot: 0, button: 1, led: 2, jewel: 3, jack: 4, sidejack: 5, screw: 6, toggle: 7, slider: 8, reel: 9, post: 10 };
  var HK = { foot: 7.5, button: 6, led: 2.4, jewel: 3.4, jack: 2.2, sidejack: 1, screw: 1.1, toggle: 3.2, slider: 5, reel: 2.4, post: 2.4 };

  // where a control's name and value go: the same distance under every knob of a row, in the middle of its column
  function under(g, c) { var L = g.labels || {}; return { x: c.x, y: c.ly !== undefined ? c.ly : c.y + (c.r || 0) * (L.gap || 1.35) + (L.size || 3) * 0.5, max: c.room || L.col }; }
  // one letter size for a whole row: whatever its longest word needs
  function rowSize(g, c, text, size, o, room) { var y = under(g, c).y, k = 1; g.controls.forEach(function (q) { var u = under(g, q); var mx = room ? room(q) : u.max; if ((!room && !g.fitted && Math.abs(u.y - y) > 0.1) || !mx) return; k = Math.min(k, mx / T.width(text(q), Object.assign({ size: size }, o))); }); return size * k; }
  function nm(c) { return c.label || c.id; }             // the name to show: the app's own, or a shorter one
  function paint(g, o, k, strips) {                             // the printing, and the map of what must stay clean
    var P = document.createElement('canvas'), K = document.createElement('canvas'); P.width = Math.ceil(g.w * k); P.height = Math.ceil(g.h * k); K.width = Math.ceil(g.w * 4); K.height = Math.ceil(g.h * 4);
    var x = P.getContext('2d'), y = K.getContext('2d'); x.scale(P.width / g.w, P.height / g.h); y.scale(K.width / g.w, K.height / g.h); y.fillStyle = '#000'; y.fillRect(0, 0, g.w, g.h); y.fillStyle = '#fff'; y.filter = 'blur(13px)';
    var keep = function (a, b, w, h) { y.fillRect(a - w / 2, b - h / 2, w, h); }, L = g.labels || {};
    if (g.art) g.art(x, T);
    (g.print || []).forEach(function (t) { x.save(); if (t.t) { var w = T.draw(x, t.t, t); if (t.keep) keep(t.align === 'left' ? t.x + w / 2 : t.x, t.y, w + 2, t.size * 1.7); } else { var q = new Path2D(t.d); if (t.fill) { x.fillStyle = t.fill; x.fill(q); } if (t.line) { x.strokeStyle = t.line; x.lineWidth = t.w || 0.4; x.lineJoin = x.lineCap = t.cap || 'round'; x.stroke(q); } } x.restore(); });
    (g.controls || []).forEach(function (c, n) {
      var u = under(g, c), z = L.size || 3, on = strips.filter(function (t) { return t.ids.indexOf(c.id) >= 0; })[0];
      if (on) {                                          // one letter size for every name in the row, as on the panel
        var zz = z * (on.fin === 'dymo' ? 0.92 : 1.12), kk = 1; g.controls.forEach(function (q) { var v = under(g, q), t = strips.filter(function (t) { return t.ids.indexOf(q.id) >= 0; })[0]; if (!t || (!g.fitted && Math.abs(v.y - u.y) > 0.1)) return; kk = Math.min(kk, t.fin === 'dymo' ? (t.room - 2.2) / T.width(nm(q), { size: zz, weight: 1.05, space: 1.9 }) : ((v.max || 20) - 2) / T.handWidth(nm(q), zz)); }); zz *= kk;
        if (on.fin === 'dymo') T.draw(x, nm(c), { x: u.x, y: u.y, size: zz, weight: 1.05, space: 1.9, color: '#f7f5ee', turn: on.turn }); else T.hand(x, nm(c), { x: u.x, y: u.y, size: zz, weight: 1.25, hand: g.seed * 31 + n, color: on.ink || '#15151a', turn: on.turn }); }
      else T.draw(x, nm(c), { x: u.x, y: u.y, size: rowSize(g, c, nm, z, { weight: L.weight || 1.2, wide: L.wide, space: L.space }), weight: L.weight || 1.2, wide: L.wide, space: L.space, color: c.ink || L.color, max: u.max });
      keep(u.x, u.y + (L.values ? z * 0.9 : 0), u.max || 16, z * (L.values ? 3.6 : 1.8)); if (c.r) { y.beginPath(); y.arc(c.x, c.y, c.r * 1.12, 0, 7); y.fill(); }
      if (c.knob === 'numbered') { x.fillStyle = L.color; x.beginPath(); x.moveTo(c.x - c.r * 0.1, c.y - c.r * 1.3); x.lineTo(c.x + c.r * 0.1, c.y - c.r * 1.3); x.lineTo(c.x, c.y - c.r * 1.08); x.fill(); }   // the mark the number is read against
      if (c.ticks) for (var i = 0; i <= 10; i++) { var a = (-SWEEP / 2 + SWEEP * i / 10) * Math.PI / 180, r0 = c.r * c.ticks[0], r1 = c.r * (i % 5 ? c.ticks[1] : c.ticks[2] || c.ticks[1]); x.strokeStyle = L.color; x.lineWidth = c.ticks[3] || 0.45; x.lineCap = 'round'; x.beginPath(); x.moveTo(c.x + r0 * Math.sin(a), c.y - r0 * Math.cos(a)); x.lineTo(c.x + r1 * Math.sin(a), c.y - r1 * Math.cos(a)); x.stroke(); }
    });
    strips.forEach(function (t) { if (t.text) T.hand(x, t.text, { x: t.x, y: t.y, size: t.size || 4, weight: 1.15, hand: g.seed * 17, color: t.ink || '#15151a', turn: t.turn }); });
    return [P, K];
  }

  function make(g, o) {
    o = o || {}; start(); var worn = !!(o.worn === undefined ? g.look === 'worn' : o.worn) && !!g.wear, W = worn ? g.wear : {}, cv = document.createElement('canvas'), base = document.createElement('canvas'), val = {}, on = o.on !== false, ang = 0.3, said = {}, needle = g.meter && g.meter.kind === 'gr' ? 0.75 : 0, tp = null, tk = null, s = 1, pw = 0, ph = 0, SS = 2, m = g.margin || [9, 8, 10, 18], V = [-m[0], -m[1], g.w + m[0] + m[2], g.h + m[1] + m[3]];
    (g.controls || []).forEach(function (c) { val[c.id] = o.values && o.values[c.id] !== undefined ? o.values[c.id] : c.v === undefined ? 0.5 : c.v; });
    // tape with names on it: one strip along a row, or a piece for each knob. It is as tall as what is written on it
    var TILT = o.tilt !== undefined ? o.tilt : g.tilt === undefined ? 0.27 : g.tilt, strips = [], z0 = (g.labels || {}).size || 3, tall = z0 * (o.showValues ? 3.5 : 2.0), mid = o.showValues ? z0 * 0.88 : 0;
    (W.names || []).forEach(function (n) {
      var us = n.ids.map(function (id) { return g.controls.filter(function (c) { return c.id === id; })[0]; }), a = under(g, us[0]), b = under(g, us[us.length - 1]);
      (n.each ? us : [us]).forEach(function (q, i) {
        var u = n.each ? under(g, q) : null, x0 = u ? u.x - n.room / 2 : a.x - (n.room || a.max) / 2, x1 = u ? u.x + n.room / 2 : b.x + (n.room || b.max) / 2, y = (u || a).y;
        strips.push(Object.assign({}, n, { ids: n.each ? [q.id] : n.ids, room: x1 - x0, turn: n.each ? (n.turns || [])[i] || 0 : n.turn || 0, box: [x0, y - tall / 2 + mid, x1 - x0, tall], z: (us[0].z === undefined ? g.top : us[0].z) + (n.up || 0.35), edge: 0.2, print: true, wear: false, seed: i * 3 + 1 }));
      });
    });
    (W.notes || []).forEach(function (n) { strips.push(Object.assign({ ids: [], box: [n.x - n.room / 2, n.y - n.size, n.room, n.size * 2], edge: 0.2, print: true, wear: false, seed: 9 }, n)); });
    function strip(c) { return strips.filter(function (t) { return t.ids.indexOf(c.id) >= 0; })[0]; }
    function slab(f, worn2) {
      var b = f.box, w = worn2 && f.wear !== false ? Object.assign({}, W, f.wear || {}) : {}, P = prog('SLAB'), e = 1.2 + Math.abs(Math.sin((f.turn || 0) * Math.PI / 180)) * Math.max(b[2], b[3]) / 2; if (P !== cur) use(P);
      put(P, { uQuad: [b[0] - e, b[1] - e, b[2] + 2 * e, b[3] + 2 * e], uBox: [b[0] + b[2] / 2, b[1] + b[3] / 2, b[2] / 2, b[3] / 2], uShape: SHAPE[f.shape || 'box'], uRot: (f.turn || 0) * Math.PI / 180, uR: f.r || 0, uZ: f.z, uEdge: f.edge || 0.6, uFin: FIN[f.fin || 'paint'], uCol: hex(f.col), uCol2: hex(f.col2 || f.col), uUnder: hex(f.under || W.under || '#8f908d'), uGloss: f.gloss === undefined ? 0.8 : f.gloss, uPrint: f.print ? 1 : 0,
        uHole: f.hole ? [f.hole[0] + f.hole[2] / 2, f.hole[1] + f.hole[3] / 2, f.hole[2] / 2, f.hole[3] / 2] : [0, 0, 0, 0], uHoleR: f.hole ? f.hole[4] || 0 : 0, uDome: f.dome || 0, uLean: f.lean ? [f.lean[1] * (2 * val[f.lean[0]] - 1), f.lean[2]] : [0, 0], uRail: f.rail || 0, uStep: f.step ? [f.step[0], f.step[1], f.step[2], 0] : [0, 0, 1, 0],
        uW: [w.chips || 0, w.scratches || 0, w.grime || 0, w.rust || 0], uW2: [w.fade || 0, (g.seed || 1) + (f.seed || 0) * 0.37 + (o.seed || 0), w.sun || 0, 0] });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    var cur = null;
    function use(P) { cur = P; gl.useProgram(P.p); put(P, { uView: V, uPx: 1 / (s * SS), uMaxH: 60, uDev: [0, 0, g.w, g.h], tPrint: 0, tKeep: 1, tDial: 2 }); }
    function hard(kind, x, y, r, z, q) { q = q || {}; var P = prog('HARD'), R = Math.max(1.1, (q.sz ? Math.max(q.sz[0], q.sz[1]) + 0.6 : 0), kind === 'toggle' ? 1.75 : 0) * r; if (P !== cur) use(P); put(P, { uQuad: [x - R, y - R, 2 * R, 2 * R], uC: [x, y], uK: r, uH: q.h || (kind === 'sidejack' ? r : HK[kind] * (q.tall || 1)), uZ: z, uA: q.a || 0, uWorn: worn ? (W.metal === undefined ? 0.6 : W.metal) * (q.worn === undefined ? 1 : q.worn) : 0, uOn: q.on || 0, uKind: HARD[kind], uCol: hex(q.col || '#ff2413'), uCol2: hex(q.col2 || '#0b0b0b'), uSz: q.sz || [1, 1] }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    function knob(c) { var P = prog('KNOB'), R = c.r * 1.36, n = c.knob; if (P !== cur) use(P); put(P, { uQuad: [c.x - R, c.y - R, 2 * R, 2 * R], uC: [c.x, c.y], uK: c.r, uH: c.h || KH[n] * c.r / 10, uZ: c.z === undefined ? g.top : c.z, uA: -(-SWEEP / 2 + SWEEP * val[c.id]) * Math.PI / 180, uWorn: worn ? 0.7 : 0, uKind: KNOBS[n], uCol: hex(c.col || '#0d0d0e'), uCol2: hex(c.cap || '#c9c8c4'), uLine: hex(c.line || '#efeadb') }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    // draw all of it, or only the part round one control
    function render(area) {
      if (!pw) return; var w = pw * SS, h = ph * SS; target(w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST);
      var k = s * SS, a = area ? [Math.max(0, Math.floor((area[0] - V[0]) * k / 2) * 2), Math.max(0, Math.floor((area[1] - V[1]) * k / 2) * 2), 0, 0] : [0, 0, w, h]; if (area) { a[2] = Math.min(w, Math.ceil((area[0] + area[2] - V[0]) * k / 2) * 2) - a[0]; a[3] = Math.min(h, Math.ceil((area[1] + area[3] - V[1]) * k / 2) * 2) - a[1]; }
      gl.scissor(0, 0, tw, th); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); cur = null;
      [tp, tk, dial].forEach(function (t, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
      g.slabs.forEach(function (f) { slab(f, worn); }); if (worn) { (W.tape || []).forEach(function (f) { slab(f, false); }); strips.forEach(function (f) { slab(f, false); }); }
      (g.parts || []).forEach(function (q) { hard(q.kind, q.x, q.y, q.r, q.z === undefined ? g.top : q.z, Object.assign({}, q, q.kind === 'led' || q.kind === 'jewel' ? { on: on ? 1 : 0 } : q.kind === 'reel' ? { a: (q.a || 0) + ang * (q.dir || 1), on: q.full } : {})); });
      (g.controls || []).forEach(function (c) { if (c.knob === 'treadle') return; if (c.knob === 'slider') hard('slider', c.x, c.y, c.r, c.z === undefined ? g.top : c.z, { on: val[c.id], sz: [c.len, 1], col: c.col, col2: c.line, a: c.up ? Math.PI / 2 : 0 }); else if (c.knob === 'toggle') hard('toggle', c.x, c.y, c.r, c.z === undefined ? g.top : c.z, { on: val[c.id] >= 0.5 ? 1 : 0 }); else knob(c); });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.scissor(a[0], h - a[1] - a[3], a[2], a[3]); var P = prog('LIGHT'); use(P); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texB);
      var lp = [], lc = []; (g.parts || []).filter(function (q) { return q.kind === 'led' || q.kind === 'jewel'; }).slice(0, 4).forEach(function (q) { lp.push(q.x, q.y, q.r, on ? 1 : 0); lc = lc.concat(hex(q.col || '#ff2413')); }); while (lp.length < 16) lp.push(0); while (lc.length < 12) lc.push(0);
      gl.uniform4fv(P.u.uLamp[0], lp); gl.uniform3fv(P.u.uLampC[0], lc); put(P, { uQuad: V, tA: 0, tB: 1, uRes: [w, h], uTilt: TILT, uTop: g.top, uHi: g.high || 36, uGround: o.ground === undefined ? 1 : o.ground }); gl.uniform4fv(P.u.uView[0], V); lightView(P, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.SCISSOR_TEST);
      var b = base.getContext('2d'); b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high'; b.clearRect(a[0] / SS, a[1] / SS, a[2] / SS, a[3] / SS); b.drawImage(glc, a[0], th - h + a[1], a[2], a[3], a[0] / SS, a[1] / SS, a[2] / SS, a[3] / SS); words();
    }
    // the store is as big as the biggest picture so far; tell the light which corner of it is in use
    function lightView(P, w, h) { gl.uniform4fv(P.u.uView[0], V); if (P.u.uUse) gl.uniform2fv(P.u.uUse[0], [w / tw, h / th]); }
    // the meter's needle, over the picture, so moving it costs next to nothing
    function point(x) {
      var q = g.meter, a = -q.a + 2 * q.a * needle, up = TILT * (g.top - q.z), b = q.clip, line = function (dx, dy, col, w) { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(q.x + dx + q.r0 * Math.sin(a), q.y + dy - q.r0 * Math.cos(a)); x.lineTo(q.x + dx + q.r1 * Math.sin(a), q.y + dy - q.r1 * Math.cos(a)); x.stroke(); };
      x.save(); x.translate(0, up); x.beginPath(); x.rect(b[0], b[1], b[2], b[3]); x.clip(); line(1.1, 1.5, 'rgba(60,35,5,.28)', q.r1 * 0.022); line(0, 0, '#17120d', q.r1 * 0.014); x.fillStyle = '#17120d'; x.beginPath(); x.arc(q.x, q.y, q.r0 * 1.02, 0, 7); x.fill(); x.restore();
    }
    function words() {                                   // values, in the ink of the labels, under them
      var x = cv.getContext('2d'), L = g.labels || {}; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, pw, ph); x.drawImage(base, 0, 0); x.setTransform(s, 0, 0, s, -V[0] * s, -V[1] * s); if (g.meter) point(x); if (!o.showValues) return;
      // sized for the longest text a control can have (o.widest), so nothing changes size as a knob turns
      var sizer = function (c) { var a = say(c), b = o.widest && o.widest[c.id]; return b && T.width(b, { size: 3, weight: 1 }) > T.width(a, { size: 3, weight: 1 }) ? b : a; };
      var say = function (c) { return said[c.id] !== undefined ? said[c.id] : c.knob === 'toggle' ? (val[c.id] >= 0.5 ? 'On' : 'Off') : (val[c.id] * 10).toFixed(1); };
      // one size for every value on the gear; on tape they stop short of its ends
      var room = function (c) { var t = strip(c), m = under(g, c).max; return t ? (t.each ? t.room : m) - 4 : m; };
      (g.controls || []).forEach(function (c) { var u = under(g, c), z = L.size || 3, t = strip(c); T.draw(x, say(c), { x: u.x, y: u.y + z * 1.75 + TILT * (g.top - (c.z === undefined ? g.top : c.z)), size: rowSize(g, c, sizer, z * 0.95, { weight: 1 }, room), weight: 1, color: t ? (t.fin === 'dymo' ? '#f7f5ee' : t.ink || '#15151a') : L.value || L.color }); });
    }
    var d = {
      canvas: cv, gear: g, ids: Object.keys(val),
      resize: function (w) { var r = o.ratio || root.devicePixelRatio || 1; s = w * r / g.w; pw = Math.round(V[2] * s); ph = Math.round(V[3] * s); SS = Math.max(pw, ph) > 2600 ? 1 : pw < 700 ? 3 : 2; if (SS === 3) SS = 2; [cv, base].forEach(function (c) { c.width = pw; c.height = ph; }); cv.style.width = pw / r + 'px'; cv.style.height = ph / r + 'px'; var im = paint(g, o, Math.min(4096 / Math.max(g.w, g.h), s * SS), strips); gl.activeTexture(gl.TEXTURE0); tp = tex(im[0], tp); tk = tex(im[1], tk); render(); return d; },
      set: function (id, v, text) { val[id] = Math.max(0, Math.min(1, v)); if (text !== undefined) said[id] = String(text); var c = g.controls.filter(function (q) { return q.id === id; })[0]; if (c.knob === 'treadle') { render(); return d; } var R = c.r * (c.knob === 'slider' ? c.len + 2 : 1.4) + 1; var up = Math.abs(TILT) * 22; render([c.x - R - 2, c.y - R - 2 - up, 2 * R + 22, 2 * R + 26 + 2 * up]); return d; },
      // where the meter's needle stands: 0 to 1 along its scale (PedalArt.along turns decibels into that)
      meter: function (f) { f = Math.max(0, Math.min(1, f)); if (g.meter && Math.abs(f - needle) > 0.0005) { needle = f; words(); } return d; }, needle: function () { return needle; },
      get: function (id) { return val[id]; }, say: function (t) { Object.assign(said, t); words(); return d; }, lamp: function (b) { on = !!b; render(); return d; }, spin: function (a) { ang = a; render(); return d; }, wearSeed: function (n) { o.seed = n; render(); return d; },
      // where a control (or, with no name, each footswitch) is on the canvas, in page pixels: its middle, and how far it reaches each way
      where: function (id) {
        var r = o.ratio || root.devicePixelRatio || 1, k = s / r, spot = function (c, z, h, rx, ry) { return { x: (c.x - V[0]) * k, y: (c.y - V[1] + TILT * (g.top - z - h / 2)) * k, rx: rx * k, ry: ry * k, travel: c.len ? 2 * c.len * c.r * k : 0, up: !!c.up, kind: c.knob || c.kind }; };
        if (id === undefined) {                          // its footswitches, or its big plate, or on gear with neither its lamp
          var of = function (kinds) { return (g.parts || []).filter(function (q) { return kinds.indexOf(q.kind) >= 0; }); }, feet = of(['foot', 'button']), b = g.press; if (!feet.length && b) return [spot({ x: b[0] + b[2] / 2, y: b[1] + b[3] / 2, kind: 'plate' }, b[4], 0, b[2] / 2, b[3] / 2)];
          return (feet.length ? feet : of(['jewel', 'led'])).map(function (q) { var z = q.z === undefined ? g.top : q.z, lamp = q.kind === 'jewel' || q.kind === 'led', r = lamp ? Math.max(q.r * 1.4, 5) : q.r * 1.15, w = q.sz || [1, 1]; return spot(q, z, HK[q.kind], r * w[0], r * w[1]); });
        }
        var c = g.controls.filter(function (q) { return q.id === id; })[0], z = c.z === undefined ? g.top : c.z, a = c.r * (c.len ? c.len + 1 : 1.2), b = c.r * 1.2; return spot(c, z, c.len ? 2 : c.h || (KH[c.knob] || 4) * c.r / 10, c.up ? b : a, c.up ? a : b);
      },
      free: function () { if (gl) { gl.deleteTexture(tp); gl.deleteTexture(tk); } }
    };
    return d.resize(o.width || 230);
  }
  function works() { try { start(); return true; } catch (e) { return false; } }
  // the scale of every meter: -20, -10, -5, 0, +3, a quarter apart
  function along(db) { var p = [-20, -10, -5, 0, 3]; if (!(db > -20)) return 0; if (db >= 3) return 1; for (var i = 0; db > p[i + 1]; i++); return (i + (db - p[i]) / (p[i + 1] - p[i])) / 4; }

  // ---- the piece for a model, built round the settings it has (designs.js, shapes.js). params: [{symbolicID, name, valueType, min, max, default}]
  var fits = {}, UNDER = /^(Headroom|Spread|Trails|TempoSync\d|SyncSelect\d|Sag|Hum|HumSwitch|Ripple|Bias|BiasX|RiseTimeSwitch|RiseFallSwitch|DryThru|AutoEQ|\w*Threshold[12]?Pan)$/, MOST = { box: 12, rack: 16, head: 14, rocker: 6 };
  function plain(s) { return String(s || '').replace(/(Mono|Stereo)$/, '').replace('HD2_EQ_STATIC_', 'HD2_EQ').replace(/^HD2_Preamp/, 'HD2_Amp'); }
  function fit(symbol, params) {
    var m = plain(symbol), o = (root.PADesigns || {})[m]; if (!o) return null;
    var use = params.filter(function (p) { return !UNDER.test(p.symbolicID) && (o.all || !/Pan/.test(p.symbolicID) || /Pan/.test(o.title)); }); if (!use.length) return null;
    if (o.shape === 'rocker') { var a = use.filter(function (p) { return p.symbolicID === (o.first || 'Pedal'); }); if (!a.length) return null; use = a.concat(use.filter(function (p) { return p !== a[0]; })); }
    use = use.slice(0, o.max || MOST[o.shape]); var key = m + '|' + use.map(function (p) { return p.symbolicID + p.valueType; }).join(); if (fits[key]) return fits[key];
    var g = root.PAShapes[o.shape](o, use.map(function (p) { var v = typeof p.default === 'number' && p.max > p.min ? (p.default - p.min) / (p.max - p.min) : p.default ? 1 : 0; return { id: p.symbolicID, label: p.name, flick: p.valueType === 2, v: Math.max(0, Math.min(1, v)) }; }));
    g.name = o.title; g.model = m; g.key = key; g.fitted = true; g.shape = o.shape; if (o.old) g.look = 'worn'; return fits[key] = g;
  }
  root.PedalArt = { fit: fit, plain: plain, along: along, make: make, works: works, onlost: null, gear: root.PAGear || {}, under: under, rowSize: rowSize, knobs: Object.keys(KNOBS), finishes: Object.keys(FIN), hardware: Object.keys(HARD) };
})(typeof self !== 'undefined' ? self : this);
