// Two VU meters, drawn as a lit scene: amber dials glowing from behind in slim black frames, on the
// colour of the app's theme. Nothing is reflected, in the dials or below them (the owner's wish, 2026-12-28). WebGL, one full-window shader; the print on the dials comes from a 2D canvas. No pictures are used.
// The needle moves as a VU meter's must: 99 % of the way in 0.3 s, going past by about 1 %. Its travel follows the voltage, not the dB.
(function (root) {
  var FULL = Math.pow(10, 3 / 20), REST = -0.012, STOP = 1.06, SWEEP = 47 * Math.PI / 180;
  // Where the needle belongs, 0 (left) to 1 (+3 VU), for a level in dB when 0 VU stands for ref dB
  function place(db, ref) { return isFinite(db) ? Math.pow(10, (db - ref) / 20) / FULL : 0; }
  function Needle() { this.x = 0; this.v = 0; this.to = 0; }
  Needle.prototype.step = function (dt) {
    var W = 14.2, Z = 0.81, h = 1 / 480, n = Math.max(1, Math.round(Math.min(dt, 0.25) / h)), to = Math.min(this.to, 1.6);
    for (var i = 0; i < n; i++) {
      this.v += (W * W * (to - this.x) - 2 * Z * W * this.v) * h; this.x += this.v * h;
      if (this.x > STOP) { this.x = STOP; this.v *= -0.25; } else if (this.x < REST) { this.x = REST; this.v *= -0.25; }   // the end stops
    }
    return this.x;
  };

  // The print: red channel black ink, green channel red ink, blue channel the letters on the frames
  var PX = 0, PY = -1.05, FW = 1.55, FH = 0.64, S = 2048 / (2 * FW), CY = -2.80, CR = 2.98;
  function print(doc) {
    var c = doc.createElement('canvas'); c.width = c.height = 2048; var g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 2048); g.globalCompositeOperation = 'lighter'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'butt';
    var K = '#f00', R = '#0f0', z = 1 / FULL, F = '"Helvetica Neue", Arial, sans-serif', vu = function (v) { return place(v, 0); };
    // the scale is a flatter curve than the needle's own circle: the point on it that the needle crosses at t, then d further out
    function at(t, d) {
      var a = (2 * t - 1) * SWEEP, ux = Math.sin(a), uy = Math.cos(a), oy = PY - CY, b = uy * oy, r = -b + Math.sqrt(b * b - oy * oy + CR * CR) + (d || 0);
      return [(ux * r + FW) * S, (FH - (PY + uy * r)) * S];
    }
    function line(t, a, b, w, col) { var p = at(t, a), q = at(t, b); g.strokeStyle = col; g.lineWidth = w * S; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
    function dot(t, r) { var p = at(t, 0); g.fillStyle = K; g.beginPath(); g.arc(p[0], p[1], r * S, 0, 7); g.fill(); }
    function text(s, t, d, size, col, w) { var p = at(t, d); g.fillStyle = col; g.font = (w || 500) + ' ' + size * S + 'px ' + F; g.fillText(s, p[0], p[1]); }
    [-20, -10, -7, -5, -4, -3, -2, -1, 0].forEach(function (v) { line(vu(v), 0.055, v === -4 ? 0.15 : 0.185, 0.014, K); if (v !== -4) text(String(-v), vu(v), 0.285, 0.155, K); });
    [1, 2, 3].forEach(function (v) { line(vu(v), 0, 0.165, 0.014, R); text(String(v), vu(v), 0.265, 0.155, R); });
    g.strokeStyle = R; g.lineWidth = 0.056 * S; g.beginPath(); for (var i = 0; i <= 40; i++) { var q = at(z + (1 - z) * i / 40 + 0.012 * (1 - i / 40), 0); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); } g.stroke();
    for (var p = 0; p <= 100; p += 10) dot(z * p / 100, p % 20 ? 0.017 : 0.024);
    for (p = 0; p <= 100; p += 20) text(String(p), z * p / 100, -0.105, 0.082, K);
    function flat(s, x, y, size, col, wide, w) { g.save(); g.translate((x + FW) * S, (FH - y) * S); g.scale(wide, 1); g.fillStyle = col; g.font = (w || 500) + ' ' + size * S + 'px ' + F; g.fillText(s, 0, 0); g.restore(); }
    flat('\u2212', -1.17, 0.545, 0.24, K, 1.25, 400); flat('+', 1.22, 0.50, 0.27, R, 1.05, 400); flat('vu', 1.24, -0.40, 0.255, K, 1.32, 500);
    g.fillStyle = '#00f'; g.font = '600 120px ' + F; ['L', 'R'].forEach(function (t, n) { g.fillText(t, 512 + 1024 * n, 1500); });
    return c;
  }

  var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FRAG = `precision highp float;
uniform vec2 uRes,uC0,uC1; uniform vec3 uBg; uniform float uScale,uX0,uX1; uniform sampler2D uInk;
#define PIV vec2(0.,-1.05)
#define SW .8203
#define LEN 1.52
const vec2 O=vec2(1.73,.835),I=vec2(1.55,.64),SH=vec2(0.,-.035);
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+17.1;a*=.5;}return s;}
float box(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
vec2 boxN(vec2 p,vec2 b,float r){vec2 e=vec2(.004,0.);return normalize(vec2(box(p+e.xy,b,r)-box(p-e.xy,b,r),box(p+e.yx,b,r)-box(p-e.yx,b,r))+1e-6);}
// the light on the frames: a dark room with one long soft light above and a cool strip low down in front
vec3 room(vec3 d){
  vec3 c=vec3(.010,.011,.013)+vec3(.030,.033,.040)*smoothstep(-.3,1.,d.y);
  c+=vec3(1.05,1.12,1.25)*(1.-smoothstep(-.10,.14,box(d.xy-vec2(-.18,.72),vec2(.62,.09),.06)));
  c+=vec3(.20,.26,.36)*(1.-smoothstep(-.05,.12,box(d.xy-vec2(.25,-.80),vec2(.60,.03),.03)));
  return c;
}
// the lamps behind the dial: orange at the top, a bright yellow band below the scale, paler at the foot
vec3 glow(vec2 p){
  float v=p.y/I.y;
  vec3 top=vec3(1.02,.215,.006),mid=vec3(1.30,.62,.022),low=vec3(1.10,.43,.085);
  vec3 c=mix(mid,top,smoothstep(-.18,.10,v)*.80+.20*smoothstep(.0,1.,v));
  c=mix(c,low,smoothstep(-.42,-1.,v));
  c*=.74+.56*exp(-dot((p-vec2(0.,-.22))*vec2(.85,1.9),(p-vec2(0.,-.22))*vec2(.85,1.9)));
  c*=1.-.50*smoothstep(.40,1.05,v)*(.55+.45*smoothstep(.2,1.5,abs(p.x)));
  float side=I.x-abs(p.x);c*=mix(vec3(.60,.38,.25),vec3(1.),smoothstep(-.02,.24,side));
  return c;
}
float ndl(vec2 p,float x,out float t,out float s){
  float a=(2.*x-1.)*SW;vec2 u=vec2(sin(a),cos(a)),q=p-PIV;t=dot(q,u);s=dot(q,vec2(u.y,-u.x));
  return max(abs(s)-mix(.0135,.0062,clamp(t/LEN,0.,1.)),max(t-LEN,-t));
}
// one meter over the colour c. a: how much of the pixel it covers
vec3 meter(vec3 c,vec2 p,float x,float lab,float px,out float a){
  float o=box(p-SH,O,.055),n=box(p,I,.018);a=1.-smoothstep(-px,px,o);
  if(o>px)return c;
  vec3 m;
  if(n>0.){
    float t=clamp(n/max(n-o,1e-4),0.,1.);vec2 N2=normalize(mix(boxN(p,I,.018),boxN(p-SH,O,.055),t)+1e-5);
    float lip=smoothstep(.26,.0,t),rim=smoothstep(.80,1.,t);
    vec2 g=(vec2(ns(p*150.),ns(p*150.+31.))-.5)*.13;
    vec3 N=normalize(vec3(N2*(rim*1.7-lip*1.1)+g,1.)),R=reflect(vec3(0,0,-1),N);
    m=vec3(.0065,.0068,.0075)*(.75+.5*fbm(p*7.));
    m+=room(R)*(.045+.50*pow(1.-clamp(N.z,0.,1.),2.2));
    m+=vec3(.020,.022,.026)*smoothstep(-.2,1.,p.y);
    vec3 spill=glow(clamp(p,-I+.05,I-.05));                                  // the dial lights the slope round it
    m+=spill*(.115*lip*(1.-.55*N2.y)+.010*exp(-n*16.));
    m*=1.-.80*smoothstep(.020,.0,n);
    vec2 lp=p-vec2(0.,-.755);
    if(abs(lp.x)<.12&&abs(lp.y)<.09){float k=texture2D(uInk,vec2(.25+.5*lab+lp.x*.72,1.-(1500.-lp.y*1475.)/2048.)).b;m=mix(m,vec3(.20,.205,.215),k*.9);}
  }else{
    float e=-n,t,s;vec4 ink=texture2D(uInk,vec2((p.x+1.55)/3.1,1.-(.64-p.y)/3.1));ink=smoothstep(.12,.72,ink);
    vec3 L=glow(p)*(.955+.06*fbm(p*7.)+.05*(ns(p*vec2(210.,190.))-.5));      // the light through the paper's fibres
    m=L;
    float sd=ndl(p-vec2(.026,-.030),x,t,s);m*=1.-.30*(1.-smoothstep(-.014,.034,sd));   // the needle's soft shadow
    m=mix(m,L*.022+vec3(.004),ink.r*.965);m=mix(m,vec3(.80,.020,.010)*(.55+.45*dot(L,vec3(.4))),ink.g*.97);
    m*=1.-.62*exp(-e*13.)*smoothstep(-.9,.9,p.y/I.y+abs(p.x)*.25);           // the frame's edge standing in front of the dial
    m*=1.-.50*exp(-e*42.);
    float d=ndl(p,x,t,s),w=mix(.0135,.0062,clamp(t/LEN,0.,1.));
    vec3 k=vec3(.005,.0045,.004)+vec3(.85,.34,.06)*.20*smoothstep(.45,.95,abs(s)/w);     // light creeping round its edges
    m=mix(m,k,1.-smoothstep(-px*.8,px*.8,d));
    float b=abs(p.y+.603);m*=1.-.72*smoothstep(px+.0045,.0030,b)*step(abs(p.x),1.50);    // the wire along the foot, with its two pins
    vec2 q=vec2(abs(p.x)-1.475,p.y+.585);float r=length(q);m=mix(m,vec3(.012)+vec3(.55,.22,.04)*smoothstep(.3,-1.,q.y/.026)*.35,1.-smoothstep(.026-px,.026+px,r));
  }
  return mix(c,m,a);
}
vec3 stand(vec3 c,vec2 p,float x,float lab,float px){
  float a,o=box(p-SH,O,.055);
  c+=vec3(1.,.33,.04)*.020*exp(-max(o,0.)*3.2)*(1.-.5*uBg.g);                // the glow in the air
  float shade=1.-.45*(1.-smoothstep(-.04,.16,box(p-SH-vec2(0.,-.03),O,.08)));
  c*=shade;
  return meter(c,p,x,lab,px,a);
}
void main(){
  vec2 f=gl_FragCoord.xy,w=(f-uRes*.5)/uScale;float px=.75/uScale;
  vec3 c=uBg*(1.06-.16*length(w/(uRes*.5/uScale)));
  bool one=distance(f,uC0)<distance(f,uC1);
  c=one?stand(c,(f-uC0)/uScale,uX0,0.,px):stand(c,(f-uC1)/uScale,uX1,1.,px);
  vec2 ed=min(f,uRes-f)/uScale;c=mix(uBg,c,smoothstep(0.,.07,ed.y));   // into the window's own colour
  c=mix(c,1.-exp(-(c-.72)/.28)*.28,step(.72,c));                             // bright parts roll off as on film
  c=pow(max(c,0.),vec3(1./2.2));c+=(h2(f+.5)-.5)/190.;
  gl_FragColor=vec4(c,1.);
}`;

  function Meters(canvas) {
    var gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('no WebGL');
    var make = function (t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    var p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); var a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, print(canvas.ownerDocument));
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var U = {}; ['uRes', 'uC0', 'uC1', 'uScale', 'uX0', 'uX1', 'uBg'].forEach(function (n) { U[n] = gl.getUniformLocation(p, n); });
    var was = '', dab = canvas.ownerDocument.createElement('canvas').getContext('2d', { willReadFrequently: true }), bg = [0, 0, 0];
    // the theme's own background, whatever form the colour is written in
    this.theme = function (css) { dab.clearRect(0, 0, 1, 1); dab.fillStyle = css; dab.fillRect(0, 0, 1, 1); var d = dab.getImageData(0, 0, 1, 1).data; bg = [0, 1, 2].map(function (i) { return Math.pow(d[i] / 255, 2.2); }); };
    // x: the two needles' places. Draws only when something moved.
    this.draw = function (x) {
      var view = canvas.ownerDocument.defaultView, w = canvas.clientWidth, h = canvas.clientHeight; if (!view || !w || !h) return false;
      var k = Math.min(view.devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (w * h))), W = Math.round(w * k), H = Math.round(h * k);
      var key = [W, H, x[0].toFixed(4), x[1].toFixed(4), bg].join(); if (key === was) return false; was = key;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      var side = Math.min(W / 7.36, H / 1.98), tall = Math.min(W / 3.68, H / 3.86), two = side >= tall, s = Math.max(side, tall);
      gl.viewport(0, 0, W, H); gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uScale, s); gl.uniform3fv(U.uBg, bg);
      var gapX = two ? s * 1.80 : 0, gapY = two ? 0 : s * 0.93, up = s * 0.035;
      gl.uniform2f(U.uC0, W / 2 - gapX, H / 2 + gapY + up); gl.uniform2f(U.uC1, W / 2 + gapX, H / 2 - gapY + up);
      gl.uniform1f(U.uX0, x[0]); gl.uniform1f(U.uX1, x[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); return true;
    };
    this.free = function () { var e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); };
  }
  var api = { place: place, Needle: Needle, Meters: Meters };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGVU = api;
})(typeof self !== 'undefined' ? self : this);
