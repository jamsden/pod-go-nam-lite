// Lines to drag between the panels: list | editor | right side, and footswitches over tone pad. Double-click puts one back; the sizes
// are kept on this computer. They are wishes: a small window gives each what fits, and the wish comes back with the room.
(function () {
  'use strict';
  var KEY = 'panes', GAP = 10, MID = 640, LIM = { l: [248, 440, 270], r: [300, 620, 330], f: [150, 0, 0] };   // smallest, biggest, as it comes (CSS px, before the zoom)
  var cols = document.querySelector('.cols'), rail = document.getElementById('rightRail'), fs = document.getElementById('fsCard'), want = {}, bars = {};
  try { want = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { want = {}; }
  Object.keys(want).forEach(function (k) { if (!LIM[k] || typeof want[k] !== 'number' || !isFinite(want[k])) delete want[k]; });
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(want)); } catch (e) { /* this time only */ } }
  function clamp(v, a, z) { return Math.max(a, Math.min(z, v)); }
  function zoom() { return cols.offsetWidth ? cols.getBoundingClientRect().width / cols.offsetWidth : 1; }
  // the footswitches can have all but what the pad card needs with its pad at the smallest
  function footMax() {
    var card = document.getElementById('morfCard'), pad = card && card.querySelector('.padwrap');
    return card && pad ? Math.max(LIM.f[0], rail.clientHeight - GAP - Math.max(300, card.offsetHeight - pad.offsetHeight + 160)) : 0;
  }
  function sizes() {
    var room = cols.clientWidth - 24 - 2 * GAP - MID, l = clamp(want.l || LIM.l[2], LIM.l[0], LIM.l[1]), r = clamp(want.r || LIM.r[2], LIM.r[0], LIM.r[1]);
    if (l + r > room) { r = Math.max(LIM.r[0], room - l); if (l + r > room) l = Math.max(LIM.l[0], room - r); }
    return { l: Math.round(l), r: Math.round(r) };
  }
  function lay() {
    var s = sizes();
    ['l', 'r'].forEach(function (k) { if (want[k] || s[k] !== LIM[k][2]) cols.style.setProperty('--pane-' + k, s[k] + 'px'); else cols.style.removeProperty('--pane-' + k); });
    fs.classList.toggle('sized', !!want.f); if (want.f) fs.style.setProperty('--pane-f', want.f + 'px'); else fs.style.removeProperty('--pane-f');
    say();
  }
  function now(k) { return k === 'f' ? fs.offsetHeight : document.querySelector(k === 'l' ? 'aside.left' : 'aside.right').offsetWidth; }
  function top(k) { if (k === 'f') return footMax(); var s = sizes(); return Math.min(LIM[k][1], cols.clientWidth - 24 - 2 * GAP - MID - (k === 'l' ? s.r : s.l)); }
  function say() { Object.keys(bars).forEach(function (k) { var b = bars[k]; b.setAttribute('aria-valuemin', LIM[k][0]); b.setAttribute('aria-valuemax', Math.round(top(k))); b.setAttribute('aria-valuenow', Math.round(now(k))); }); }
  function set(k, v) { want[k] = Math.round(clamp(v, LIM[k][0], Math.max(LIM[k][0], top(k)))); lay(); }
  function done() { keep(); say(); window.dispatchEvent(new Event('panes')); }
  function reset(k) { if (k) delete want[k]; else want = {}; lay(); done(); }
  function bar(k, name, home) {
    var b = document.createElement('div'), up = k === 'f'; b.className = 'split split-' + k; b.tabIndex = 0; b.setAttribute('role', 'separator'); b.setAttribute('aria-orientation', up ? 'horizontal' : 'vertical');
    b.setAttribute('aria-label', name); b.title = 'Drag to resize, double-click to put it back'; home(b); bars[k] = b;
    b.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return; e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId);
      var x0 = up ? e.clientY : e.clientX, v0 = now(k), z = zoom(), sign = k === 'r' ? -1 : 1, moved = false; document.body.classList.add('sizing', up ? 'sizing-y' : 'sizing-x'); b.classList.add('on');
      b.onpointermove = function (v) { var d = ((up ? v.clientY : v.clientX) - x0) / z; if (!moved && Math.abs(d) < 3) return; moved = true; set(k, v0 + sign * d); };
      b.onpointerup = b.onpointercancel = b.onlostpointercapture = function () { b.onpointermove = b.onpointerup = b.onpointercancel = b.onlostpointercapture = null; document.body.classList.remove('sizing', 'sizing-x', 'sizing-y'); b.classList.remove('on'); if (moved) done(); };
    });
    b.addEventListener('dblclick', function () { reset(k); });
    b.addEventListener('keydown', function (e) {
      var d = (up ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 })[e.key]; if (e.key === 'Home') { e.preventDefault(); reset(k); return; } if (!d) return;
      e.preventDefault(); e.stopPropagation(); set(k, now(k) + d * (k === 'r' ? -1 : 1) * (e.shiftKey ? 4 : 20)); done();
    });
  }
  bar('l', 'Width of the list on the left', function (b) { cols.appendChild(b); });
  bar('r', 'Width of the right side', function (b) { cols.appendChild(b); });
  bar('f', 'Height of the footswitches', function (b) { rail.insertBefore(b, fs.nextSibling); });
  lay(); if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(lay); }).observe(cols);
  document.getElementById('panesBack').onclick = function () { reset(); };
  window.CompanionPanes = { reset: reset, sizes: function () { return { l: now('l'), r: now('r'), f: now('f') }; } };
})();
