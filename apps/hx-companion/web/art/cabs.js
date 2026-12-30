// The cabinets, seen from the front: our own drawings, in the spirit of each kind of cab, with no badges or names on them.
// A cab has nothing to turn, so it is a picture only; the mic and speaker beside it are what you work (cabpanel.js).
//   PedalArt.cab('4x12 Greenback 25')  a piece for PedalArt.make or withTime, or null for a cab we have not drawn
(function (root) {
  'use strict';
  var IN = 4, D = {}, made = {};                          // units to the inch
  function key(n) { return String(n || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function add(list) { Object.keys(list).forEach(function (k) { k.split('|').forEach(function (n) { D[key(n)] = Object.assign({ name: n }, list[k]); }); }); }
  function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return h; }
  function shade(c, k) { var n = parseInt(c.slice(1), 16); return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { return ('0' + Math.max(0, Math.min(255, Math.round(v * k))).toString(16)).slice(-2); }).join(''); }
  // size: outside, in inches. at: speakers across and down. shell, cloth (two threads), weave (its size), see: how far the speakers show through
  var BLACK = { shell: '#1b1b1e', cloth: ['#1d1d20', '#2b2b2f'], weave: 1.3, see: 0.5 }, SALT = { cloth: ['#b9b3a2', '#5d5a53'], weave: 1.5, see: 0.3 }, TWEED = { shell: '#c99a4c', fin: 'cloth', shell2: '#9a6a2a', corners: null, handle: '#5a3418', cloth: ['#5a3a26', '#7a5236'], weave: 1.5, see: 0.3 }, SILVER = { shell: '#202124', cloth: ['#c3c4c0', '#8b9196'], weave: 1.2, see: 0.22, pipe: null, line: '#c9cccd' };
  var DIAMOND = { net: '#c9a45a', weave: 1.1, see: 0.25, pipe: '#e9dcb8', bar: '#d9b86c' };
  function mix() { return Object.assign.apply(null, [{}].concat([].slice.call(arguments))); }
  add({
    // four twelves
    '4x12 1960 T75|4x12 1960A T75': mix(BLACK, { size: [30, 30], pipe: '#ecebe6' }), '4x12 Brit V30': mix(BLACK, { size: [30, 30], pipe: '#ecebe6', cloth: ['#17171a', '#303035'], wheels: true }),
    '4x12 Greenback 20|4x12 Greenback20': mix(SALT, { size: [30, 30], shell: '#1c1b1d', cloth: ['#a9774a', '#7a5231'], pipe: '#d9b86c' }), '4x12 Greenback 25': mix(SALT, { size: [30, 30], shell: '#1c1b1d', cloth: ['#c9b78c', '#7d7050'], weave: 2.2, pipe: '#e4d9b8' }),
    '4x12 Greenback30': mix(SALT, { size: [30, 30], shell: '#1b1c20', cloth: ['#c4c3bd', '#77787a'], weave: 2.2, pipe: '#ecebe6' }), '4x12 Blackback 30|4x12 Blackback30': mix(SALT, { size: [30, 30], shell: '#22303d', cloth: ['#cfcabb', '#6d6b66'], weave: 1.9, pipe: '#ecebe6' }),
    '4x12 Cali V30': mix(BLACK, { size: [30, 30], cloth: ['#26272a', '#3a3b3f'], weave: 1.8, corners: '#26272a', wheels: true }), '4x12 Mandarin EM': mix(SALT, { size: [31, 30], shell: '#e0561c', cloth: ['#8f8a63', '#5e5b42'], weave: 1.4, pipe: '#f1ecd8', corners: null }),
    '4x12 MOO)))N T75': mix(BLACK, { size: [30, 30], cloth: ['#8f9294', '#4f5255'], weave: 1.5, see: 0.35, pipe: '#d5d8da' }), '4x12 SoloLead EM': mix(BLACK, { size: [30, 29], shell: '#33286a', cloth: ['#131316', '#212126'], corners: '#17171a' }),
    '4x12 Uber T75': mix(SALT, { size: [31, 30], shell: '#1d2126', cloth: ['#8d9397', '#4a4e52'], weave: 1.3 }), '4x12 Uber V30': mix(BLACK, { size: [31, 30], shell: '#221d1b', cloth: ['#2a2422', '#453b36'], pipe: '#cfc4a6' }),
    '4x12 WhoWatt 100': mix(SALT, { size: [30, 31], shell: '#17212b', cloth: ['#b59a80', '#77624f'], weave: 1.6, pipe: '#ecebe6' }), '4x12 XXL V30': { size: [30, 30], shell: '#1a1b1d', mesh: '#0f1012', metal: '#33363a', see: 1, corners: '#8d9196', wheels: true },
    '4x12 Cartog Guv': mix(SALT, { size: [30, 30], shell: '#3a2c20', cloth: ['#c7ad7c', '#8a6d43'], weave: 1.7, pipe: '#e9dcb8' }), '4x12 Cartog C90': mix(BLACK, { size: [30, 30], shell: '#2b2f2a', cloth: ['#3a3f38', '#565d52'], weave: 1.6, pipe: '#b9b49a' }),
    // two twelves
    '2x12 Blue Bell': mix(DIAMOND, { size: [27, 22], shell: '#c8ab84', cloth: ['#6a2f22', '#7d3b2b'], corners: null, handle: '#2a1c14', top: 0.24 }), '2x12 Silver Bell': mix(DIAMOND, { size: [27, 21], shell: '#1a1a1d', cloth: ['#191818', '#262424'], net: '#8a744c', handle: '#1a1a1d', top: 0.24 }),
    '2x12 Double C12N': mix(SILVER, { size: [26, 20], cloth: ['#a7986a', '#77724f'], handle: '#16161a' }), '2x12 Interstate': mix(BLACK, { size: [19, 28], cloth: ['#3b3f44', '#24272b'], weave: 1.6, down: true, corners: '#17171a' }),
    '2x12 Jazz Rivet': mix(BLACK, { size: [30, 20], shell: '#26272a', cloth: ['#2a2724', '#3b3631'], see: 0.6, corners: '#c9cccd', handle: '#16161a', line: '#c9cccd', wheels: true }), '2x12 Mail C12Q': mix(SALT, { size: [29, 19], shell: '#8b857b', cloth: ['#cdb08c', '#a98b68'], weave: 1.3, see: 0.2, line: '#5a554d', corners: null }),
    '2x12 Mandarin 30': mix(SALT, { size: [31, 21], shell: '#e0561c', cloth: ['#a39a83', '#6c6555'], weave: 1.3, pipe: '#f1ecd8', corners: null, handle: '#17171a' }), '2x12 Match G25': mix(SALT, { size: [27, 19], shell: '#d5d3cc', cloth: ['#26282b', '#3a3c40'], see: 0.35, handle: '#17171a', top: 0.26, corners: null }),
    '2x12 Match H30': mix(SALT, { size: [27, 19], shell: '#d2bf97', cloth: ['#8a7856', '#645740'], see: 0.25, handle: '#4a3320', top: 0.26, corners: null }),
    // ones
    '1x8 Small Tweed': mix(TWEED, { size: [13, 13] }), '1x12 Fullerton': mix(TWEED, { size: [20, 17], shell: '#c2a464', shell2: '#93763c' }), '1x12 Grammatico': mix(TWEED, { size: [20, 17], shell: '#4a2a24', shell2: '#351c18', cloth: ['#2a2422', '#3c3430'] }), '4x10 Tweed P10R': mix(TWEED, { size: [24, 23] }),
    '1x12 Field Coil': { size: [17, 19], shell: '#b9742c', shell2: '#8a4f18', fin: 'wood', cloth: ['#26201b', '#3a3129'], weave: 1.1, see: 0.4, port: true, corners: null, handle: '#6a3c1a' }, 'Soup Pro Ellipse': { size: [18, 15], shell: '#8f2f28', cloth: ['#d6cfbb', '#a79f8a'], weave: 1.2, see: 0.25, oval: true, corners: null, handle: '#e9dcb8', pipe: '#f1ecd8' },
    '1x12 Blue Bell': mix(DIAMOND, { size: [24, 19], shell: '#1d2a30', cloth: ['#6a2f22', '#7d3b2b'], handle: '#17171a', top: 0.3 }), '1x12 Celest 12H': mix(SALT, { size: [20, 18], shell: '#b3a690', cloth: ['#c7ccd2', '#9aa0a8'], weave: 1.1, see: 0.15, corners: null, handle: '#8a6a44', top: 0.12 }),
    '1x12 Lead 80': mix(SALT, { size: [24, 20], shell: '#1a1a1d', cloth: ['#a9aaa8', '#6f7274'], weave: 1.3, line: '#d9b86c', handle: '#17171a', top: 0.14 }), '1x12 US Deluxe': mix(SILVER, { size: [23, 18], handle: '#16161a' }), '1x12 US Princess': mix(SILVER, { size: [20, 16], shell: '#5a2620', cloth: ['#d3a65a', '#a47a3a'], handle: '#3a1a14' }), '1x10 US Princess': mix(SILVER, { size: [20, 16], cloth: ['#cdb98a', '#a08d62'], handle: '#16161a' }),
    '1x12 Cali EXT': { size: [23, 18], shell: '#1b1b1e', mesh: '#0f1012', metal: '#26282b', see: 0.7, corners: '#17171a', handle: '#17171a' }, '1x12 Cali IV': mix(BLACK, { size: [23, 18], handle: '#17171a', corners: '#17171a', top: 0.12 }), '1x12 Del Sol': mix(SALT, { size: [22, 22], shell: '#55585b', cloth: ['#b5b2aa', '#7a7873'], weave: 1.6, see: 0.35, line: '#dcdcd8' }),
    '1x12 Epicenter': { size: [19, 16], shell: '#1c1d1f', mesh: '#101113', metal: '#2f3236', see: 1, horn: true, corners: '#17181a' }, '1x12 Open Cast': mix(SALT, { size: [21, 17], shell: '#1b1b1d', cloth: ['#d8d6cd', '#a5a398'], weave: 1.3, see: 0.2, corners: '#17171a' }), '1x12 Open Cream': mix(BLACK, { size: [21, 17], pipe: '#c2371f', corners: '#17171a' }),
    '1x15 Ampeg B-15': mix(SALT, { size: [21, 21], shell: '#3f5162', cloth: ['#b4b19c', '#858472'], weave: 1.3, see: 0.25, line: '#dcd8c8', corners: null, handle: '#2a2018' }), '1x18 Del Sol': mix(SALT, { size: [25, 27], shell: '#4a4c4f', cloth: ['#aaa69c', '#6d6a64'], weave: 1.6, see: 0.4, line: '#dcdcd8' }),
    '1x18 Woody Blue': { size: [24, 40], shell: '#1b1b1e', cloth: ['#17181b', '#26282c'], weave: 1.4, see: 0.35, band: '#6f9fc4', pipe: '#d9a05a' },
    // fifteens and bass cabs
    '2x15 Brute': { size: [22, 38], shell: '#5a5c5f', fin: 'crinkle', mesh: '#0c0d0e', metal: '#4a4d51', see: 1, corners: '#c9cccd', wheels: true }, '2x15 US Dripman': mix(SILVER, { size: [24, 40], shell: '#cfc7b0', cloth: ['#c0b695', '#94896a'], see: 0.18, line: '#8a8168' }),
    '4x10 Ampeg HLF|4x10 Ampeg Pro': mix(BLACK, { size: [24, 32], port: true, pipe: '#c9cccd', see: 0.55 }), '4x10 Garden': { size: [24, 26], shell: '#2a2420', mesh: '#0e0d0c', metal: '#54483c', see: 1, horn: true, corners: '#17171a' }, '4x10 US Super': mix(SILVER, { size: [25, 24], handle: '#16161a' }),
    '6x10 Cali Power': mix(SALT, { size: [24, 38], shell: '#1b1b1e', cloth: ['#a4a5a4', '#606365'], weave: 1.5, see: 0.35, corners: '#17171a' }), '8x10 Ampeg SVT-E': mix(BLACK, { size: [26, 48], pipe: '#c9cccd', see: 0.6 }), '8x10 SVT AV': mix(SALT, { size: [26, 48], shell: '#22262c', cloth: ['#8393a3', '#5b6876'], weave: 1.5, see: 0.35, pipe: '#dcdfe1' })
  });
  Object.assign(D[key('4x10 Ampeg Pro')], { mesh: '#0c0d0e', metal: '#303338', see: 1, pipe: null, ports: 3, port: false, corners: '#17171a', size: [24, 28] });

  // where the speakers sit: [x, y, radius], inside the box the grille has
  function speakers(o, x, y, w, h) {
    var m = /^(\d)x(\d+)/.exec(o.name), n = m ? +m[1] : 1, R = (m ? +m[2] : 8) * IN / 2, c = n === 1 ? 1 : n === 2 && (o.down || h > w) ? 1 : 2, r = Math.ceil(n / c), a = [], q = Math.min(R, w / c / 2 * 0.94, h / r / 2 * 0.94);
    for (var j = 0; j < r; j++) for (var i = 0; i < c; i++) a.push([x + w * (i + 0.5) / c, y + h * (j + 0.5) / r, q]); return a;
  }
  function draw(name) {
    var o = D[key(name)]; if (!o) return null; var W = o.size[0] * IN, H = o.size[1] * IN, e = Math.max(3.4, W * 0.045), t = H * (o.top || 0), seed = hash(o.name), g = [e, e + t, W - 2 * e, H - 2 * e - t], low = (o.port || o.ports) && !o.oval ? g[3] * (o.fin === 'wood' ? 0.24 : 0.16) : 0;
    var room = o.fin === 'wood' ? [g[0], g[1] + low, g[2], g[3] - low] : [g[0], g[1], g[2], g[3] - low], sp = speakers(o, room[0] + 1.5, room[1] + 1.5, room[2] - 3, room[3] - 3), pale = o.cloth && parseInt(o.cloth[0].slice(3, 5), 16) > 130, thread = o.cloth && o.cloth.map(function (c) { return shade(c, pale ? 0.8 : 1); }), see = pale ? o.see * 1.7 : o.see;
    var slabs = [], parts = [], shell = { fin: o.fin || 'tolex', col: o.shell, col2: o.shell2 || o.shell, gloss: 0.7 };
    if (o.handle) slabs.push({ box: [W / 2 - 13, -4.6, 26, 9], r: 3, z: 9, edge: 1.6, fin: 'satin', col: o.handle, hole: [W / 2 - 9.5, -1.6, 19, 4, 1.4], wear: { chips: 0 } });
    if (o.wheels) [0.13, 0.87].forEach(function (k) { slabs.push({ box: [W * k - 3.4, H - 2, 6.8, 7.4], r: 2, z: 6, edge: 1.2, fin: 'gloss', col: '#141416', wear: { chips: 0 } }); });
    slabs.push(mix(shell, { box: [0, 0, W, H], r: o.corners === null ? 3.4 : 2.4, z: 22, edge: 2.6, print: true, hole: o.fin === 'wood' ? undefined : [g[0], g[1], g[2], g[3], 1.4] }));
    if (o.fin !== 'wood') slabs.push(o.mesh ? { box: [g[0] - 1, g[1] - 1, g[2] + 2, g[3] + 2], r: 1, z: 16, edge: 0.4, fin: 'satin', col: o.mesh, print: true, wear: { chips: 0, rust: 0.25 } } : { box: [g[0] - 1, g[1] - 1, g[2] + 2, g[3] + 2], r: 1, z: 16.5, edge: 0.4, fin: 'cloth', col: thread[0], col2: thread[1], gloss: o.weave, print: true, wear: { chips: 0, scratches: 0 } });
    else sp.forEach(function (q) { slabs.push({ shape: 'disc', box: [q[0] - q[2], q[1] - q[2], 2 * q[2], 2 * q[2]], z: 22.4, edge: 0.5, fin: 'cloth', col: thread[0], col2: thread[1], gloss: o.weave, print: true, wear: { chips: 0, scratches: 0 } }); });
    if (o.corners !== null) [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (c) { var s = Math.min(8.4, W * 0.085); slabs.push({ box: [c[0] ? W - s + 0.5 : -0.5, c[1] ? H - s + 0.5 : -0.5, s, s], r: 2.4, z: 22.8, edge: 1.2, fin: 'satin', col: o.corners || '#2a2b2e', wear: { chips: 0, rust: 0.5 } }); parts.push({ kind: 'screw', x: c[0] ? W - s / 2 + 0.3 : s / 2 - 0.3, y: c[1] ? H - s / 2 + 0.3 : s / 2 - 0.3, r: 1.1, z: 22.8, a: 0.5 + c[0] + c[1] * 1.7 }); });
    function box(x, a, col, w) { x.strokeStyle = col; x.lineWidth = w; x.strokeRect(a[0], a[1], a[2], a[3]); }
    function art(x) {
      x.save();
      if (o.fin !== 'wood') { x.beginPath(); x.rect(g[0], g[1], g[2], g[3]); x.clip(); }
      sp.forEach(function (q) {                            // the speaker behind the cloth: its edge, cone and cap, faint or plain
        var r = q[2] * 0.95, rim = x.createRadialGradient(q[0] - r * 0.1, q[1] - r * 0.14, r * 0.1, q[0], q[1], r), k = see; x.save(); x.translate(q[0], q[1]); if (o.oval) x.scale(1.45, 1); x.translate(-q[0], -q[1]);
        rim.addColorStop(0, 'rgba(0,0,0,' + 0.35 * k + ')'); rim.addColorStop(0.3, 'rgba(0,0,0,' + 0.5 * k + ')'); rim.addColorStop(0.32, 'rgba(0,0,0,' + 0.75 * k + ')'); rim.addColorStop(0.78, 'rgba(0,0,0,' + 0.42 * k + ')'); rim.addColorStop(0.84, 'rgba(0,0,0,' + 0.8 * k + ')'); rim.addColorStop(1, 'rgba(0,0,0,' + 0.5 * k + ')');
        x.fillStyle = rim; x.beginPath(); x.arc(q[0], q[1], r, 0, 7); x.fill();
        if (o.mesh) { x.strokeStyle = 'rgba(190,196,202,.34)'; x.lineWidth = 0.9; x.beginPath(); x.arc(q[0], q[1], r, 0, 7); x.stroke(); x.fillStyle = 'rgba(150,156,162,.2)'; x.beginPath(); x.arc(q[0] - r * 0.03, q[1] - r * 0.04, r * 0.26, 0, 7); x.fill(); x.strokeStyle = 'rgba(190,196,202,.14)'; x.beginPath(); x.arc(q[0], q[1], r * 0.8, 0, 7); x.stroke(); } x.restore();
      });
      if (o.port && o.fin === 'wood') { x.fillStyle = '#120d09'; x.beginPath(); x.roundRect(W * 0.2, g[1] + low * 0.2, W * 0.6, low * 0.52, low * 0.26); x.fill(); [-2.4, 0, 2.4].forEach(function (d) { x.fillStyle = 'rgba(40,20,8,.75)'; x.fillRect(W / 2 + d - 0.5, 1, 1, g[1] + low * 0.2); }); }
      else if (o.port) { x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(g[0] + 5, g[1] + g[3] - low + 2, g[2] - 10, low - 6); }
      if (o.ports) for (var p = 0; p < o.ports; p++) { x.fillStyle = 'rgba(0,0,0,.85)'; x.strokeStyle = 'rgba(190,196,202,.3)'; x.lineWidth = 0.8; x.beginPath(); x.arc(g[0] + g[2] * (p + 0.5) / o.ports, g[1] + g[3] - low / 2, low * 0.36, 0, 7); x.fill(); x.stroke(); }
      if (o.horn) { var X = g[0] + g[2] / 2, Y = g[1] + g[3] / 2; if (sp.length === 1) { X = g[0] + g[2] - 11; Y = g[1] + 10; } x.fillStyle = '#0a0a0b'; x.strokeStyle = 'rgba(200,170,120,.65)'; x.lineWidth = 0.9; x.beginPath(); x.moveTo(X, Y - 7); x.lineTo(X + 8, Y); x.lineTo(X, Y + 7); x.lineTo(X - 8, Y); x.closePath(); x.fill(); x.stroke(); }
      if (o.mesh) { x.fillStyle = o.metal; x.globalAlpha = 0.62; for (var j = 0; j * 1.9 < g[3]; j++) for (var i = 0; i * 2.2 < g[2] + 2; i++) { x.beginPath(); x.arc(g[0] + i * 2.2 + (j % 2) * 1.1, g[1] + j * 1.9, 0.42, 0, 7); x.fill(); } x.globalAlpha = 1; }
      if (o.net) { x.strokeStyle = o.net; x.lineWidth = 0.42; x.globalAlpha = 0.7; var d = 6.4, n = Math.ceil((g[2] + g[3]) / d); x.beginPath(); for (var a = -n; a < n; a++) { x.moveTo(g[0] + a * d, g[1]); x.lineTo(g[0] + a * d + g[3] * 0.62, g[1] + g[3]); x.moveTo(g[0] + a * d, g[1]); x.lineTo(g[0] + a * d - g[3] * 0.62, g[1] + g[3]); } x.stroke(); x.globalAlpha = 1; }
      if (o.band) { x.fillStyle = o.band; x.fillRect(g[0], g[1] + g[3] * 0.44, g[2], g[3] * 0.12); }
      x.restore();
      if (o.pipe) box(x, [g[0] - 0.7, g[1] - 0.7, g[2] + 1.4, g[3] + 1.4], o.pipe, 1); if (o.line) box(x, [g[0] - 0.5, g[1] - 0.5, g[2] + 1, g[3] + 1], o.line, 0.6);
      if (o.bar) { x.fillStyle = o.bar; x.fillRect(g[0], g[1] - 2.2, g[2], 1.5); }
    }
    return { name: o.name, model: 'cab-' + key(name), fitted: true, shape: 'cab', w: W, h: H, top: 22, tilt: -0.1, high: 30, margin: [7, o.handle ? 11 : 7, 10, o.wheels ? 16 : 12], seed: seed, slabs: slabs, parts: parts, controls: [], labels: {}, art: art, print: [], wear: { chips: 0.45, scratches: 0.5, grime: 0.5, rust: 0.5, fade: 0.12, under: o.fin === 'wood' ? '#d8b483' : '#b48a58', names: [] } };
  }
  root.PedalArt.cab = function (name) { var k = key(name); return made[k] === undefined ? made[k] = draw(name) : made[k]; };
  root.PedalArt.cabs = Object.keys(D).map(function (k) { return D[k].name; });
})(typeof self !== 'undefined' ? self : this);
