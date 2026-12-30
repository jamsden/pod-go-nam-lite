// The realistic knob (Settings > Controls: Knobs). Its body is a set of ready-made pictures of a 3D drawing
// (tools/bake-knob.js), so it needs no 3D graphics; the pointer, the dot and the value ring are drawn here.
(function () {
  'use strict';
  var SWEEP = 300, D = 320, SIDE = 6, FRAMES = 36, UNIT = 1 / 3.36, NS = 'http://www.w3.org/2000/svg';
  var img = null, ready = false, waiting = [];
  function load(cb) {
    if (ready) return true;
    waiting.push(cb);
    if (!img) { img = new Image(); img.onload = function () { ready = true; waiting.splice(0).forEach(function (f) { f(); }); }; img.src = 'knob-body.webp'; }
    return false;
  }
  function deg(f) { return -SWEEP / 2 + SWEEP * f; }
  // which picture, for a turn in degrees: the flutes look the same every 36
  function frame(a) { return ((Math.round(a) % FRAMES) + FRAMES) % FRAMES; }
  function at(f, r) { var a = deg(f) * Math.PI / 180; return (50 + r * Math.sin(a)).toFixed(2) + ' ' + (50 - r * Math.cos(a)).toFixed(2); }
  function arc(a, z, r) { return Math.abs(z - a) < 0.004 ? '' : 'M' + at(a, r) + 'A' + r + ' ' + r + ' 0 ' + ((z - a) * SWEEP > 180 ? 1 : 0) + ' 1 ' + at(z, r); }
  function paint(c, f) {
    var css = c.clientWidth || 100, z = parseFloat(c.ownerDocument.documentElement.style.zoom || '1') || 1, w = c.ownerDocument.defaultView;
    var d = Math.max(80, Math.min(D, Math.round(css * z * (w && w.devicePixelRatio || 2)))), x = c.getContext('2d'), a = deg(f), k = frame(a), u = d * UNIT;
    if (c.width !== d) c.width = c.height = d; else x.clearRect(0, 0, d, d);
    x.imageSmoothingQuality = 'high'; x.drawImage(img, k % SIDE * D, Math.floor(k / SIDE) * D, D, D, 0, 0, d, d);
    x.save(); x.translate(d / 2, d / 2); x.rotate(a * Math.PI / 180);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(-0.047 * u, -0.722 * u, 0.094 * u, 0.624 * u);
    x.fillStyle = '#f1ecd6'; x.fillRect(-0.034 * u, -0.71 * u, 0.068 * u, 0.6 * u);
    var lit = 0.86 + 0.14 * Math.cos((a + 42) * Math.PI / 180);        // the dot sits on the skirt's slope: a little darker away from the light
    x.fillStyle = 'rgb(' + [241, 236, 214].map(function (v) { return Math.round(v * lit); }) + ')';
    x.beginPath(); x.arc(0, -0.885 * u, 0.05 * u, 0, 7); x.fill(); x.restore();
  }
  // the parts inside a .knob; returns show(f): f = 0 to 1. zero: where the ring starts
  function build(el, zero) {
    var sh = document.createElement('div'), c = document.createElement('canvas'), s = document.createElementNS(NS, 'svg'), now = 0, asked = 0, t = '';
    sh.className = 'kshadow'; c.className = 'kbody'; s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('aria-hidden', 'true');
    for (var i = 0; i <= 10; i++) t += '<path class="ktick' + (i % 5 ? '' : ' main') + '" d="M' + at(i / 10, 41.6) + 'L' + at(i / 10, 44) + '"/>';
    s.innerHTML = t + '<path class="kring" d="' + arc(0, 1, 47.5) + '"/><path class="klit"/>';
    var lit = s.querySelector('.klit'); el.appendChild(sh); el.appendChild(s); el.appendChild(c);
    function draw() { asked = 0; if (load(draw)) paint(c, now); }
    return function (f) {
      now = f; lit.setAttribute('d', arc(Math.min(zero, f), Math.max(zero, f), 47.5));
      if (!asked) asked = requestAnimationFrame(draw);
    };
  }
  window.CompanionKnob = { build: build, frame: frame, deg: deg, arc: arc };
})();
