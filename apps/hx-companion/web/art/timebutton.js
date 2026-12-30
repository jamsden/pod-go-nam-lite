// A pedal with a clock button on it that flicks between clean and worn. Knobs, values and lamp stay as they are.
//   var t = PedalArt.withTime(PedalArt.gear.scream808, { width: 230, showValues: true });  page.appendChild(t.el);
//   t.set('Gain', 0.7, '7.0'); t.lamp(false); t.look(true); t.onlook = function (worn) { ...remember it... };
(function (root) {
  'use strict';
  var A = root.PedalArt, FADE = 380;
  var ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 8.2A9 9 0 1 1 3 12.6"/><path d="M3.6 3.6V8.4H8.4"/><g class="pa-hands"><path d="M12 7.4V12"/><path d="M12 12L15.2 13.9"/></g></svg>';
  var CSS = '.pa-time{position:relative;display:inline-block;line-height:0}.pa-pics{position:relative;display:block}.pa-time canvas{display:block}.pa-time canvas+canvas{position:absolute;left:0;top:0}' +
    // small and faint until you go near it; the part you can press is bigger than the picture of the clock
    '.pa-btn{position:absolute;right:-6px;top:-8px;width:28px;height:28px;padding:0;display:grid;place-items:center;cursor:pointer;color:#b9b6ae;background:none;border:0;opacity:.38;z-index:2;transition:opacity .2s,color .2s}' +
    '.pa-time:hover .pa-btn{opacity:.7}.pa-time .pa-btn:hover{opacity:1;color:#fff}.pa-btn:focus-visible{opacity:1;outline:2px solid #ffc45c;outline-offset:-2px;border-radius:6px}@media(hover:none){.pa-btn{opacity:.6}}' +
    '.pa-hands{transform-origin:12px 12px;transition:transform .45s ease}@media(prefers-reduced-motion:reduce){.pa-hands{transition:none}}';
  function style() { if (document.getElementById('pa-time-css')) return; var s = document.createElement('style'); s.id = 'pa-time-css'; s.textContent = CSS; document.head.appendChild(s); }
  A.withTime = function (g, o) {
    o = Object.assign({}, o); style();
    var worn = o.worn === undefined ? g.look === 'worn' : !!o.worn, on = o.on !== false, said = {}, width = o.width || 230, turn = 0, old = null, timer = 0, el = document.createElement('div'), b = document.createElement('button'), pics = document.createElement('span');   // the two pictures share a frame of their own, so that they lie exactly on each other wherever the button is
    var art = A.make(g, Object.assign({}, o, { worn: worn })); el.className = 'pa-time'; b.className = 'pa-btn'; b.type = 'button'; b.innerHTML = ICON; pics.className = 'pa-pics'; pics.appendChild(art.canvas); el.appendChild(pics); el.appendChild(b);
    function name() { b.setAttribute('aria-pressed', worn); b.setAttribute('aria-label', 'Worn look for ' + g.name); b.title = worn ? 'Make it look new' : 'Make it look worn'; }
    function drop() { clearTimeout(timer); if (old) { old.canvas.remove(); old.free(); old = null; } }
    function look(w) {
      w = !!w; if (w === worn) return t; drop(); worn = w; var v = {}; art.ids.forEach(function (id) { v[id] = art.get(id); });
      old = art; art = A.make(g, Object.assign({}, o, { worn: worn, values: v, on: on, width: width })); art.say(said).meter(old.needle()); pics.insertBefore(art.canvas, old.canvas);   // the new one waits underneath
      turn += worn ? 360 : -360; b.querySelector('.pa-hands').style.transform = 'rotate(' + turn + 'deg)'; name();
      if (root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches) drop(); else { old.canvas.getBoundingClientRect(); old.canvas.style.transition = 'opacity ' + FADE + 'ms ease'; old.canvas.style.opacity = 0; timer = setTimeout(drop, FADE + 40); }
      if (t.onlook) t.onlook(worn); return t;
    }
    var t = { el: el, button: b, gear: g, onlook: null, look: look, worn: function () { return worn; }, art: function () { return art; }, get: function (id) { return art.get(id); },
      set: function (id, v, text) { if (text !== undefined) said[id] = String(text); art.set(id, v, text); return t; }, say: function (x) { Object.assign(said, x); art.say(x); return t; }, lamp: function (x) { on = !!x; art.lamp(on); return t; },
      resize: function (w) { width = w; drop(); art.resize(w); return t; }, free: function () { drop(); art.free(); el.remove(); } };
    b.addEventListener('click', function (e) { e.stopPropagation(); look(!worn); }); name(); return t;
  };
})(typeof self !== 'undefined' ? self : this);
