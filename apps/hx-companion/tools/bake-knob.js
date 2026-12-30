// Draws the 3D knob's pictures for web/: knob-body.webp (36 frames, one degree apart: the flutes repeat every 36 degrees)
// and knob-shadow.webp. The pointer and dot are drawn on top by web/knob3d.js. Run: npx electron tools/bake-knob.js
'use strict';
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
const FS = `precision highp float;uniform vec2 res;uniform float ang,shadow;const float tilt=0.,satin=0.;
const float H=.92;
mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float smin(float a,float b,float k){return -smax(-a,-b,k);}
// p: knob space, turned with the knob. Ten shallow scallops, a slight taper, a flared skirt
float body(vec3 p){float r=length(p.xy),t=atan(p.x,p.y),f=sin(t*5.);
 float w=sqrt(f*f+.02),fl=.082*smoothstep(.12,.36,p.z);
 float rr=.815-.06*(p.z-.3)-fl*w;float side=(r-rr)*.93;
 float top=p.z-H+.055*r*r;return smax(side,top,.10);}
float skirt(vec3 p){float r=length(p.xy);float prof=.085+.17*pow(clamp((1.-r)/.26,0.,1.),1.7);
 float d=(p.z-prof)*.72;return smax(d,r-.985,.05);}
float map(vec3 p){p.xy=R(ang)*p.xy;float d=smin(body(p),skirt(p),.055);
 return max(d,-p.z);}
vec3 nor(vec3 p,float e){vec2 k=vec2(e,0.);return normalize(vec3(map(p+k.xyy)-map(p-k.xyy),map(p+k.yxy)-map(p-k.yxy),map(p+k.yyx)-map(p-k.yyx)));}
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// the studio: a big soft box up left, a strip on the right, a low bounce. d is a direction, b how blurred
float box(vec3 d,vec3 c,vec3 u,vec3 v,vec2 s,float b){float k=dot(d,c);if(k<=0.)return 0.;vec2 q=abs(vec2(dot(d,u),dot(d,v))/k)-s;return smoothstep(b,-b,q.x)*smoothstep(b,-b,q.y);}
vec3 env(vec3 d,float b){vec3 c=vec3(.05,.054,.064)+vec3(.62,.65,.72)*pow(max(dot(d,normalize(vec3(-.52,.60,.62))),0.),5.);
 vec3 a=normalize(vec3(-.62,.66,.62)),u=normalize(cross(a,vec3(0,0,1))),v=cross(u,a);c+=vec3(1.,.97,.92)*5.2*box(d,a,u,v,vec2(.52,.30),.10+b);
 a=normalize(vec3(.95,-.05,.42));u=normalize(cross(a,vec3(0,0,1)));v=cross(u,a);c+=vec3(.72,.84,1.)*3.0*box(d,a,u,v,vec2(.14,.55),.09+b);
 a=normalize(vec3(-.25,-.95,.20));u=normalize(cross(a,vec3(0,0,1)));v=cross(u,a);c+=vec3(.9,.93,1.)*1.1*box(d,a,u,v,vec2(.7,.12),.16+b);return c;}
float shade(vec3 p,vec3 l,float k,float m){float t=.02,r=1.;for(int i=0;i<34;i++){float d=map(p+l*t);r=min(r,k*d/t);t+=clamp(d,.015,.12);if(r<.005||t>m)break;}return clamp(r,0.,1.);}
float ao(vec3 p,vec3 n){float o=0.,s=1.;for(int i=1;i<6;i++){float h=.035*float(i);o+=(h-map(p+n*h))*s;s*=.72;}return clamp(1.-1.9*o,0.,1.);}
vec4 pix(vec2 f){vec2 uv=(2.*f-res)/res.y*1.68;float c=cos(tilt),s=sin(tilt);vec3 rd=vec3(0,s,-c),up=vec3(0,c,s);   // seen from a little below, as on a sloping panel
 vec3 ro=vec3(uv.x,0,0)+up*(uv.y+s*.34)-rd*3.;float t=1.2;bool hit=false;if(shadow<.5)for(int i=0;i<110;i++){vec3 p=ro+rd*t;float d=map(p);if(d<.0009){hit=true;break;}t+=d*.8;if(p.z<-.02||t>5.)break;}
 vec3 key=normalize(vec3(-.55,.62,.80));
 if(!hit){float g=ro.z/-rd.z;vec3 p=ro+rd*g;p.z=.001;float r=length(p.xy);if(r>1.60)return vec4(0);
  float sh=1.-shade(p,key,3.4,1.9),oc=1.-ao(p,vec3(0,0,1)),e=smoothstep(1.58,1.0,r);if(shadow<.5)return vec4(0);float a=clamp(sh*.72*e+oc*.55*e,0.,.9);return vec4(0,0,0,a);}
 vec3 p=ro+rd*t,n=nor(p,.0022);vec2 k=R(ang)*p.xy;
 float ink=0.;
 float mt=.5,rough=mix(.03,.34,satin)+.05*mt;                      // moulded plastic isn't quite even
 float o=ao(p,n),sh=shade(p+n*.004,key,9.,1.6),nl=max(dot(n,key),0.),nv=max(dot(n,-rd),0.);
 vec3 rf=reflect(rd,n);float fr=.062+.955*pow(1.-nv,5.);fr*=mix(1.,.62,satin);
 float ro2=mix(.35,1.,shade(p+n*.01,normalize(rf+n*.05),14.,1.2));
 vec3 base=vec3(.0075,.0075,.0085);
 vec3 dif=base*(nl*sh*2.2+vec3(.42,.44,.50)*o*(.5+.5*n.z));
 vec3 col=dif+env(rf,rough)*fr*o*ro2*mix(1.55,.55,ink);
 vec3 h=normalize(key-rd);col+=(1.-ink*.8)*sh*vec3(1.,.97,.92)*pow(max(dot(n,h),0.),mix(420.,46.,satin))*mix(.55,.10,satin);
 col=col*(2.51*col+.03)/(col*(2.43*col+.59)+.14);return vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.);}
void main(){vec4 a=vec4(0);for(int y=0;y<3;y++)for(int x=0;x<3;x++){vec4 c=pix(gl_FragCoord.xy+(vec2(x,y)-1.)/3.);a+=vec4(c.rgb*c.a,c.a);}gl_FragColor=a/9.;}`;
function bake(FS) {
  const D = 320, c = document.createElement('canvas'); c.width = c.height = D;
  const gl = c.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true }), p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'], [gl.FRAGMENT_SHADER, FS]]) {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.log(gl.getShaderInfoLog(o)); throw new Error('shader'); } gl.attachShader(p, o);
  }
  gl.linkProgram(p); gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, D, D);
  const u = n => gl.getUniformLocation(p, n), sheet = (n, side, sh) => {
    const o = document.createElement('canvas'); o.width = o.height = D * side; const x = o.getContext('2d');
    for (let i = 0; i < n; i++) { gl.uniform2f(u('res'), D, D); gl.uniform1f(u('ang'), i * Math.PI / 180); gl.uniform1f(u('shadow'), sh); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); x.drawImage(c, i % side * D, Math.floor(i / side) * D); }
    return o.toDataURL('image/webp', 0.93).split(',')[1];
  };
  return [sheet(36, 6, 0), sheet(1, 1, 1)];
}
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); w.webContents.on('console-message', e => console.log(e.message)); await w.loadURL('about:blank');
  try {
    const r = await w.webContents.executeJavaScript('(' + bake + ')(' + JSON.stringify(FS) + ')');
    ['knob-body.webp', 'knob-shadow.webp'].forEach((n, i) => { const b = Buffer.from(r[i], 'base64'); fs.writeFileSync(path.join(__dirname, '../web', n), b); console.log(n, b.length); });
  } catch (e) { console.error(e); }
  app.exit(0);
});
