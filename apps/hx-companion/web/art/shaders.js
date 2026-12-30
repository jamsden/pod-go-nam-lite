// The studio. Every part draws its height and material; the last pass lights them all together from the top left.
(function (root) {
  'use strict';
  var COMMON = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+7.13));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec3 cell(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),o=h2(i+g);float d=length(g+o-f);if(d<a){b=a;a=d;id=h1(i+g+3.);}else if(d<b)b=d;}return vec3(a,b,id);}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float hexa(vec2 p,float r){p=abs(p);return max(dot(p,vec2(.8660254,.5)),p.y)-r;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float seg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
float round_(float x,float e){x=clamp(x/e,0.,1.);return e*(sqrt(1.-(1.-x)*(1.-x))-1.);}
`;
  var OUT = `
in vec2 p;uniform float uPx,uMaxH;layout(location=0) out vec4 oA;layout(location=1) out vec4 oB;
float seen(float w){return smoothstep(1.2,3.6,w/uPx);}
void put(float h,vec3 col,float rough,float metal,float spec,float glow){gl_FragDepth=clamp(1.-h/uMaxH,0.,1.);oA=vec4(h,rough,metal,spec);oB=vec4(col,glow);}
`;
  var VERT = `#version 300 es
in vec2 a;out vec2 p;uniform vec4 uQuad,uView;void main(){p=uQuad.xy+a*uQuad.zw;vec2 q=(p-uView.xy)/uView.zw;gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0.,1.);}`;

  // ---- a slab: enclosures, panels, plates, cloth, tape. Shape, finish, print and wear in one place
  var SLAB = COMMON + OUT + `
uniform vec4 uBox,uHole,uStep,uW,uW2,uDev;uniform vec3 uCol,uCol2,uUnder;uniform float uRot,uR,uZ,uEdge,uHoleR,uDome,uRail,uGloss,uPrint;uniform vec2 uLean;uniform int uShape,uFin;uniform sampler2D tPrint,tKeep;
void main(){
 vec2 c=rot(uRot)*(p-uBox.xy);float d=uShape==1?length(c)-uBox.z:box(c,uBox.zw,uR);float sd=uW2.y;
 if(uFin==8||uFin==9){float torn=(vn(vec2(p.y*2.3+sd,sd))-.5)*1.3+(vn(vec2(p.y*7.,sd))-.5)*.7;d=max(abs(c.x)-uBox.z+torn*(uFin==8?.9:.5),abs(c.y)-uBox.w);}
 if(uHole.z>0.)d=max(d,-box(p-uHole.xy,uHole.zw,uHoleR));
 if(d>0.)discard;
 float h=uZ+round_(-d,uEdge),in_=-d;
 if(uDome>0.)h+=uDome*(1.-dot(c,c)/(uBox.z*uBox.z));
 h+=uLean.x*(p.y-uLean.y);float edgeN=in_;
 if(uStep.y!=0.){float t=smoothstep(uStep.x-uStep.z,uStep.x+uStep.z,p.y);h+=uStep.y*(t-(uStep.y>0.?1.:0.));edgeN=min(edgeN,abs(p.y-uStep.x-uStep.z*.8)*1.15+.35);}
 if(uRail>0.){float e=uBox.z-abs(c.x);float k=smoothstep(uRail+.7,uRail-.3,e);h+=k*2.6*smoothstep(-.1,.9,e);if(e<uRail+.3)edgeN=min(edgeN,abs(e-uRail*.5));}
 vec3 col=uCol;float rough=mix(.75,.10,uGloss),metal=0.,spec=1.;float m=0.;
 if(uFin==0){m=(vn(p*.9)-.5)*.018*seen(1.2);}
 else if(uFin==1){vec3 v=cell(p*.36+vec2(fbm(p*.4),fbm(p*.4+7.))*1.1);float b=smoothstep(.0,.62,v.y-v.x);float f2=vn(p*1.5);m=(b-.5)*.115*seen(2.4)+(f2-.5)*.05*seen(1.);col=uCol*mix(.74,1.06,b)*(.94+.12*f2);}
 else if(uFin==2||uFin==10){float f=fbm(vec2(p.x*.045,p.y*7.))*.6+vn(vec2(p.x*.12,p.y*19.))*.4;float k=seen(.3)*.7+.3;m=(f-.5)*.035*seen(.5);col=uCol*(1.+(f-.5)*.42*k);metal=1.;rough=uFin==2?.36:.30;}
 else if(uFin==3){float f=fbm(p*3.1);m=(f-.5)*.30*seen(.5);col=uCol*(.8+.4*f);rough=.55;}
 else if(uFin==4){vec2 q=p*.62+vec2(fbm(p*.35),fbm(p*.35+9.))*1.5;vec3 v=cell(q);vec3 v2=cell(q*2.3+4.);float b=smoothstep(.0,.30,v.y-v.x),b2=smoothstep(0.,.35,v2.y-v2.x);m=((b-.5)*.34*seen(1.8)+(b2-.5)*.12*seen(.8));col=uCol*(.55+.35*b+.2*b2);rough=.46;}
 else if(uFin==5){vec2 q=p/uGloss;vec2 id=floor(q),f=fract(q);float over=mod(id.x+id.y,2.);float a=sin(f.x*3.14159),b=sin(f.y*3.14159);float warp=pow(a,.6),weft=pow(b,.6);float th=over>.5?warp*(.6+.4*b):weft*(.6+.4*a);m=(th-.5)*.55*seen(uGloss*1.6);
  float sl=smoothstep(.36,.46,abs(fract(q.y/3.)-.5))+.0;float sp=smoothstep(.40,.48,abs(fract(q.x/4.)-.5));vec3 thread=mix(uCol,uCol2,max(sl*.75,sp*.55));thread*=.82+.36*h1(id);col=thread*mix(1.,.38+.75*th,seen(uGloss*1.6));metal=.35*max(sl,sp);rough=.5;}
 else if(uFin==6){float g=3.4;vec2 bst=vec2(0);float an=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 id=floor(p/g)+vec2(x,y);vec2 q=p-(id+.5)*g;if(length(q)<g*.80){float o=id.x*.37+id.y;if(o>-1e8){an=atan(q.y,q.x);bst=q;}}}
  float s=pow(abs(cos(an-.86)),3.);float ring=vn(vec2(length(bst)*9.,1.));col=uCol*(.86+.30*s*mix(.6,1.,seen(2.)))*(.9+.2*ring);metal=.85;rough=.42;}
 else if(uFin==7){float x=c.x/1.9;float t=abs(fract(x)-.5)*2.;m=(smoothstep(.15,.75,t)-1.)*.95*seen(1.4);col=uCol*(.35+.75*smoothstep(.1,.7,t));rough=.62;}
 else if(uFin==8){float f=fbm(p*vec2(.5,2.6)+sd);m=(f-.5)*.22;col=uCol*(.84+.30*f);rough=.8;spec=.35;}
 else if(uFin==9){m=(sin(p.x*7.)*sin(p.y*7.))*.05*seen(.9)+(fbm(p*.6+sd)-.5)*.35;col=uCol*(.8+.5*fbm(p*2.));rough=.55;}
 else if(uFin==12){float f=fbm(vec2(p.x*.09,p.y*1.6)+sd);float r=smoothstep(.35,.7,fract(f*5.));vec3 wd=mix(uCol,uCol2,r*.65)*(.85+.3*vn(vec2(p.x*.4,p.y*11.)));col=mix(wd,mix(uCol,uCol2,.24)*(.92+.16*vn(vec2(p.x*.22,sd))),smoothstep(-1.1,-.45,d));rough=.35;}
 else if(uFin==11){rough=.08;}if(uFin==13){rough=.22;}if(uFin==0||uFin==1||uFin==11||uFin==13)spec=1.3;
 if(uFin!=5&&uFin!=8&&uFin!=9){float sm=smoothstep(.46,.74,fbm(p*.085+uW2.y*3.1))*(.6+.4*fbm(p*vec2(.9,.35)));rough=clamp(rough+sm*.17,0.,1.);col*=1.-.05*sm;vec2 di=floor(p*.55);vec2 dc=h2(di+uW2.y);float du=step(.72,h1(di+5.3))*smoothstep(.10+uPx*.5,.04,length(p*.55-di-dc*.8-.1)*1.8);col=mix(col,vec3(.42,.41,.38),du*.30*step(.01,uW.z));}
 vec2 uv=(p-uDev.xy)/uDev.zw;float keep=min(1.,texture(tKeep,uv).r*1.8);
 // wear, held off the labels and controls by the keep map
 float bare=0.;
 float chips=uW.x,scr=uW.y,grime=uW.z,rust=uW.w,fade=uW2.x;
 float ch=0.,ring=0.;vec2 s0=vec2(sd*17.3,sd*9.1);
 if(chips>0.){
  float n=fbm(p*.30+s0)*.62+fbm(p*1.15+s0*2.)*.38;float eb=exp(-max(edgeN-.25,0.)/1.7)*(.35+.65*smoothstep(.38,.62,vn(p*.11+s0)));float big=smoothstep(.60,.80,fbm(p*.055+s0*3.));
  float v=n+eb*.27*chips+big*.16*chips+.02*chips-keep*.5-.700;if(uFin==4){vec2 k=uBox.zw-abs(c);float cn=exp(-max(max(k.x,k.y)-5.,0.)/7.);v=n*.55+eb*.16*chips+cn*.34*chips-keep*.5-.60;}ch=smoothstep(0.,.010,v);ring=ch*(1.-smoothstep(.010,.034,v));bare=smoothstep(.006,.02,v);
  vec2 sq=p*.42+s0;vec2 si=floor(sq);vec2 so=h2(si)*.7+.15;float sz=pow(h1(si+4.),5.)*.30;float sp=step(.80-.25*chips,h1(si+1.))*smoothstep(sz,sz*.6,length((sq-si-so)*vec2(1.,.7+h1(si+2.)))+.10*(vn(p*3.)-.5))*(1.-smoothstep(.1,.5,keep));if(uFin==4)sp=0.;bare=max(bare,sp);ch=max(ch,sp);
 }
 vec4 ink=vec4(0);if(uPrint>0.){ink=texture(tPrint,uv);if(ink.a>.001)ink.rgb=pow(ink.rgb/ink.a,vec3(2.2))*ink.a;float rub=smoothstep(.60-.30*fade,.70-.26*fade,fbm(p*.75+s0*4.)*.7+fbm(p*.13+s0)*.35);ink*=1.-fade*rub*(1.-keep);ink*=1.-.18*fade*(1.-keep);}
 if(uW2.z>0.){col=mix(col,col*vec3(.98,.90,.70),uW2.z*(.6+.4*fbm(p*.07)));}               // sun and smoke
 col=col*(1.-ink.a)+ink.rgb;if(ink.a>.02){metal*=1.-ink.a;rough=mix(rough,.55,ink.a);spec*=1.-.6*ink.a;m=m*(1.-.7*ink.a)+(uFin==13?.30:.05)*ink.a;}
 if(scr>0.){float hs=0.;for(int i=0;i<30;i++){float fi=float(i);vec2 q=h2(vec2(fi*1.7+sd,fi*.31+2.));vec2 a0=uBox.xy+(q-.5)*2.*uBox.zw;float an=h1(vec2(fi,sd+5.))*1.3-.2+(mod(fi,3.)<1.?1.4:0.);float L=mix(2.,22.,pow(h1(vec2(sd,fi+8.)),2.));vec2 e=a0+L*vec2(cos(an),sin(an));vec2 w=p+vec2(vn(p*.2)-.5)*.8;
   float wd=mix(.05,.17,h1(vec2(fi+3.,sd)));float g=seg(w,a0,e);float br=smoothstep(.25,.55,vn(p*1.3+fi));hs=max(hs,smoothstep(wd+uPx*.5,wd*.4,g)*br*step(fi,30.*scr));}
  hs*=(1.-keep*.85);m-=hs*.10;if(metal<.5){col=mix(col,mix(col*1.6+.05,uUnder,.55),hs*.75);}else col=mix(col,col*1.35,hs*.6);}
 if(chips>0.){float ox=fbm(p*.9+s0*5.);vec3 mt=uUnder*(.62+.65*ox);if(uFin==4){mt=uUnder*(.7+.5*fbm(vec2(p.x*.3,p.y*3.)));}
  vec3 prim=uFin==4?uCol*2.2+.05:mix(uUnder,vec3(.80,.79,.75),.55);col=mix(col,mt,bare);col=mix(col,prim,ring*.75);metal=mix(metal,uFin==4?0.:.55,bare);rough=mix(rough,.55,bare);m-=ch*(uFin==4?.45:.24);
  float ru=smoothstep(.52,.72,fbm(p*.5+s0*6.)+.15*rust)*rust*bare;col=mix(col,vec3(.30,.13,.05)*(.6+.8*fbm(p*3.)),ru*.85);metal*=1.-ru;rough=mix(rough,.9,ru);}
 if(metal>.6&&rust>0.){float zone=smoothstep(.30,.62,fbm(p*.045+s0*2.));float pit=(smoothstep(.40,.85,fbm(p*.55+s0)*.62+fbm(p*2.9+s0)*.38+.12*zone)*.75+smoothstep(.66,.80,fbm(p*3.6+s0*3.))*.5*zone)*(1.-keep*.8);col=mix(col,col*vec3(.40,.33,.26),min(1.,pit)*.8*rust);rough=mix(rough,.8,pit*rust);m-=pit*.012;
  float tar=fbm(p*.12+s0*4.);col*=mix(vec3(1),vec3(.80,.74,.63),smoothstep(.35,.7,tar)*rust*.8);
  float br=smoothstep(.66,.80,fbm(p*.20+s0*7.)*.8+fbm(p*1.4+s0)*.2+.24*exp(-in_/2.6))*rust*(1.-keep);vec3 rc=mix(vec3(.13,.045,.016),vec3(.34,.135,.04),fbm(p*2.4));col=mix(col,rc,br*.9);metal*=1.-br;rough=mix(rough,.92,br);m-=br*.05*fbm(p*4.);}
 if(grime>0.){float g=fbm(p*.16+s0*8.);float dirt=smoothstep(.42,.78,g+.30*exp(-in_/4.))*(1.-keep*.8);col=mix(col,col*vec3(.55,.49,.40),dirt*grime*.8);rough=mix(rough,.8,dirt*grime*.6);
  if(uFin==5){float st=smoothstep(.50,.56,fbm(p*.045+s0*2.))*.55+smoothstep(.0,1.,p.y/uDev.w)*.25;col*=mix(vec3(1),vec3(.72,.60,.42),st*grime);}
  if(uFin==4){float sc=smoothstep(.58,.75,fbm(p*vec2(.25,.5)+s0*3.))*smoothstep(.4,.9,vn(p*3.));col=mix(col,vec3(.16,.155,.15),sc*grime*.55);}if(uFin==1||uFin==3||uFin==4)col=mix(col,vec3(.20,.17,.13),smoothstep(.55,.8,fbm(p*.6+s0*9.))*grime*.16);}
 put(h+m,max(col,0.),rough,metal,spec,0.);
}`;

  // ---- knobs. uA: turn in radians. Drawn turned; the light stays where it is
  var KNOB = COMMON + OUT + `
uniform vec2 uC;uniform float uK,uH,uZ,uA,uWorn;uniform int uKind;uniform vec3 uCol,uCol2,uLine;uniform sampler2D tDial;
float cone(float d,float w){return clamp(d/w,0.,1.);}
vec3 spun(vec3 c,vec2 w,float r){float a=atan(w.y,w.x);float s=pow(abs(cos(a-.86)),5.)*.95+pow(abs(cos(a+.55)),14.)*.35;float g=vn(vec2(r*46.,2.))*.16+.92;return c*(.42+1.05*s)*g;}
void main(){
 vec2 w=(p-uC)/uK;vec2 q=rot(uA)*w;float r=length(w);if(r>1.35)discard;float a=atan(q.x,-q.y);
 float px=uPx/uK;vec3 col=uCol;float rough=.24,metal=0.,h=-1.,spec=1.;float up=-q.y;
 float ln=0.;
 if(uKind==0||uKind==1){ // 0 scalloped with a spun cap, 1 the same with a plain top
  float f=.5+.5*cos(a*10.);float R=.97-.115*smoothstep(.30,1.,f);float t=cone(R-r,.20);if(t<=0.)discard;
  h=smin(t*1.18,1.,.16);if(uKind==0){float cp=smoothstep(.605,.57,r);h+=cp*.035-smoothstep(.60,.63,r)*smoothstep(.68,.63,r)*.05;if(r<.59){col=spun(uCol2,w,r);metal=1.;rough=.30;}}
  else{h-=.05*smoothstep(.75,.0,r);rough=.38;}
  ln=smoothstep(.062+px*.5,.062-px*.5,abs(q.x))*step(uKind==0?.62:.40,up)*step(up,.95);if(uKind==0&&ln>0.)h=max(h,.9);
 }else if(uKind==2){ // round top with a pointer wing over a skirt
  float sk=cone(.98-r,.10)*.16+.05*cone(.9-r,.5);float body=cone(.76-r,.13);h=max(sk,smin(body*1.15,.86,.20)-.06*r*r);
  float wing=box(q-vec2(0.,-.66),vec2(.13*(1.-.55*smoothstep(.55,1.1,up)),.46),.05);float wh=smin(cone(-wing,.09)*.9,.66,.15);h=max(h,wh*step(.2,up));if(r>.98&&wing>0.)discard;
  ln=smoothstep(.036+px*.5,.036-px*.5,abs(q.x))*step(.46,up)*step(up,1.08);rough=.16;
 }else if(uKind==3){ // seven deep lobes on a flared skirt
  float f=.5+.5*cos(a*7.);float R=.80-.17*pow(1.-f,1.5);float sk=(.98-r);h=cone(sk,.10)*.10+.17*smoothstep(1.,.62,r);
  float b=cone(R-r,.15);h=smax(h,smin(b*1.12,.97,.22)-.03*r*r,.09);if(r>.98)discard;ln=smoothstep(.034+px*.5,.034-px*.5,abs(q.x))*step(.20,up)*step(up,.80);rough=.13;
 }else if(uKind==4){ // numbered skirt, fluted cone, bright cap
  if(r>1.)discard;float sk=cone(1.-r,.06)*.10+.16*(1.-r);float f=cos(a*24.);float b=cone(.56+.012*f-r,.20);h=max(sk,smin(b*1.05,.92,.10));
  if(r>.58){vec2 uv=q*.5+.5;float n=texture(tDial,uv).r;col=mix(col,uLine,n);}
  if(r<.33){h=.95+.05*(1.-r*r*9.);col=spun(uCol2,w,r);metal=1.;rough=.22;}rough=r<.33?.22:.2;
  
 }else if(uKind==5){ // knurled, with a shallow metal dish on top
  if(r>.98)discard;float f=cos(a*40.);float R=.96+.018*f;float b=cone(R-r,.14);if(b<=0.)discard;h=smin(b*1.1,1.,.08);if(r<.74){float di=smoothstep(.74,.68,r);h-=di*.07;col=spun(uCol2,w,r);metal=1.;rough=.24;}
  col=mix(col,col*.5,step(.96,r));ln=smoothstep(.05+px*.5,.05-px*.5,abs(q.x))*step(.76,up);
  if(r<.74){float g=smoothstep(.045+px*.5,.045-px*.5,abs(q.x))*step(.18,up)*step(up,.68);col=mix(col,vec3(.03),g);metal*=1.-g;}
 }else if(uKind==6){ // tall, fine ribs, matt top, long line
  if(r>.99)discard;float f=smoothstep(-.3,.6,cos(a*36.));float R=.90+.07*f;float b=cone(R-r,.12);if(b<=0.)discard;h=smin(b*1.1,1.,.07);float top=smoothstep(.84,.80,r);h-=.03*smoothstep(.60,.58,r);rough=mix(.35,.62,top);col=mix(uCol,uCol*1.5+.006,top);
  ln=smoothstep(.040+px*.5,.040-px*.5,abs(q.x))*step(.22,up)*step(up,.80);
 }else{ // 7: pointer bar on a round base
  float base=cone(.80-r,.12);h=base*.34;vec2 b=q-vec2(0.,-.10);float ww=mix(.30,.12,smoothstep(-.7,1.15,up));float bar=box(b,vec2(ww,1.02),.07);float bh=smin(cone(-bar,.12)*1.1,1.,.12)*(1.-.10*smoothstep(-.2,1.1,up));if(r>.80&&bar>0.)discard;h=max(h,bh);
  ln=smoothstep(.040+px*.5,.040-px*.5,abs(q.x))*step(.30,up)*step(up,1.04);rough=.2;
 }
 col=mix(col,uLine,ln);metal*=1.-ln;rough=mix(rough,.5,ln);
 if(uWorn>0.){float g=fbm(w*7.+uC);col=mix(col,col*.8+vec3(.020,.018,.015),smoothstep(.35,.85,g)*uWorn*.6*(1.-ln));rough=mix(rough,.5,uWorn*g);if(metal>.5)col*=mix(1.,.55+.6*fbm(w*3.+uC*2.),uWorn*.7);}
 put(uZ+max(h,.0)*uH,col,rough,metal,spec,0.);
}`;

  // ---- hardware
  var HARD = COMMON + OUT + `
uniform vec2 uC;uniform float uK,uH,uZ,uA,uWorn,uOn;uniform int uKind;uniform vec3 uCol,uCol2;uniform vec2 uSz;
vec3 steel(vec2 w){return vec3(.74,.735,.72);}
void main(){
 vec2 w=(p-uC)/uK;float r=length(w),px=uPx/uK;vec3 col=steel(w);float rough=.17,metal=1.,h=0.,spec=1.,glow=0.;vec2 q=rot(uA)*w;
 if(uKind==0){ // round footswitch: washer, nut, collar, plunger
  if(r>1.)discard;h=min((1.-r)/.05,1.)*.05;float hx=-hexa(q,.80);if(hx>0.)h=.05+.17*smin(hx/.05,1.,.3)-.04*smoothstep(.72,.98,r);
  if(r<.62){float th=.5+.5*sin(r*130.);h=.30-.02*th*seen(uK*.05);}
  if(r<.50){float b=min((.50-r)/.07,1.);h=.30+.70*smin(b*1.1,1.,.25)-.16*r*r;rough=.10;}
  if(r<.62&&r>.50){col*=.42;h=.24;}
 }else if(uKind==1){ // wide pressed-steel button in a frame
  float o=box(w,uSz,.16);if(o>0.)discard;h=.34*smin(-o/.07,1.,.4);float i=box(w,uSz-.17,.07);if(i<0.){h=.10;col*=.12;}
  float b=box(w,uSz-.215,.09);if(b<0.){h=.12+.62*smin(-b/.09,1.,.4);float f=fbm(vec2(p.x*.25,p.y*8.));col=steel(w)*(.86+.22*f);rough=.26;}
 }else if(uKind==2){ // LED in a bezel
  if(r>1.)discard;h=.30*smin((1.-r)/.12,1.,.3);if(r<.70){h=.16+.75*sqrt(max(0.,1.-r*r/.5));metal=0.;rough=.08;float c=1.-r/.70;col=mix(uCol*.10,uCol*.42,c*.6);if(uOn>.5){col=mix(uCol,vec3(1.,.75,.55),c*c*.55);glow=.55+1.5*c*c;}}
 }else if(uKind==3){ // faceted jewel lamp
  if(r>1.)discard;float cr=.5+.5*cos(atan(w.y,w.x)*28.);h=.34*smin((1.-r)/.10,1.,.3)-.03*cr*step(.8,r);if(r<.72){float a=atan(q.y,q.x),k=6.28318/8.;float f=floor(a/k+.5)*k;float dd=cos(a-f)*r;float fc=min((.72-dd)*2.0,.55);float a2=a+k*.5,f2=floor(a2/k+.5)*k-k*.5;fc=min(fc,(.80-cos(a-f2)*r)*1.35);h=.22+fc;metal=0.;rough=.06;float v=h1(vec2(f*3.+1.,step(.40,dd)));col=uCol*(.07+.22*v);if(uOn>.5){col=mix(uCol*(.35+.8*v),vec3(1.,.55,.3),.25*pow(1.-r/.72,2.));glow=.15+.8*v+.35*(1.-r);}}
 }else if(uKind==4){ // jack, looking into it
  if(r>1.)discard;h=min((1.-r)/.06,1.)*.10;float hx=-hexa(q,.84);if(hx>0.)h=.10+.45*smin(hx/.06,1.,.3);if(r<.62){h=.62;rough=.2;}if(r<.55)h=.70-.1*step(.5,r);if(r<.40){col=uCol2;metal=0.;rough=.6;spec=.25;h=.50;}if(r<.30){col=vec3(.002);h=.2;spec=0.;}
 }else if(uKind==5){ // jack from the side: threaded barrel and nut sticking out of a side wall
  vec2 s=vec2(uSz.x*w.x,w.y);if(s.x<-.3||s.x>1.)discard;float R=s.x<.36?.98:.70;if(abs(s.y)>R)discard;float cy=sqrt(max(0.,R*R-s.y*s.y));h=cy;if(s.x<.36){float k=floor((s.y+.98)/.49);h=.80+.12*(1.-pow(abs(fract((s.y+.98)/.49)-.5)*2.,4.));h*=min(1.,(.98-abs(s.y))*6.);}else h-=.06*(.5+.5*sin(s.x*52.))*seen(uK*.12);if(s.x>.93)h*=.93;col*=.9;
 }else if(uKind==6){ // cross-head screw
  if(r>1.)discard;h=.55*sqrt(max(0.,1.-r*r*.72))*min(1.,(1.-r)*9.);float x=min(max(abs(q.x)-.13,abs(q.y)-.58),max(abs(q.y)-.13,abs(q.x)-.58));if(x<0.){h-=.34*min(1.,-x*12.);col*=.35;}rough=.22;
 }else if(uKind==7){ // bat toggle: uOn 1 is up
  float s=uOn>.5?-1.:1.;vec2 e=vec2(0.,s*1.25);float t=clamp(dot(w,e)/dot(e,e),0.,1.);float rr=mix(.20,.36,t);float dl=length(w-e*t);if(r>1.&&dl>rr)discard;
  if(r<=1.){h=min((1.-r)/.06,1.)*.08;float hx=-hexa(q,.82);if(hx>0.)h=.08+.30*smin(hx/.06,1.,.3);if(r<.56)h=.52;if(r<.44)h=.48-.3*smoothstep(.44,.2,r);if(r<.44)col*=.5;}
  if(dl<rr){float z=.45+1.1*t+sqrt(rr*rr-dl*dl);if(z>h){h=z;col=steel(w);rough=.10;}}
 }else if(uKind==8){ // slider: slot and cap. uOn is 0 to 1 along it
  w=q;float o=box(w,vec2(uSz.x+.34,.34),.34);float cx=(uOn*2.-1.)*uSz.x;vec2 c=w-vec2(cx,0.);float b=box(c,vec2(.42,.92),.12);if(o>0.&&b>0.)discard;
  if(o<=0.){h=.10*smin(-o/.05,1.,.3);if(o<-.10){h=.02;col=vec3(.004);metal=0.;rough=.8;spec=.1;if(abs(w.y)<.045){col=vec3(.25);metal=1.;rough=.3;spec=1.;}}}
  if(b<0.){h=.2+.95*smin(-b/.10,1.,.4)-.22*(1.-smoothstep(.0,.36,abs(c.x)));col=uCol;metal=0.;rough=.3;float g=step(.5,fract(c.y*6.))*step(abs(c.x),.42)*step(.12,abs(c.x));h-=.05*g;if(abs(c.x)<.05){col=uCol2;}}
 }else if(uKind==9){ // tape reel, turned by uA; uOn is how full
  if(r>1.)discard;float a=atan(q.y,q.x);float pack=mix(.45,.92,uOn);col=vec3(.030,.020,.016)*(.8+.5*vn(vec2(r*120.,1.)));metal=.0;rough=.28;h=.30;if(r>pack){if(r>.97)discard;col=vec3(.05);h=.05;metal=.3;rough=.4;}
  float a3=mod(a+1.0472,2.0944)-1.0472;vec2 s=vec2(cos(a3),sin(a3))*r;float fl=max(r-.995,-(r-.90));float spoke=abs(s.y)-(.10+.16*r);float hub=r-.34;float g=min(min(fl,max(spoke,r-.95)),hub);if(g<0.){h=.46*smin(-g/.03,1.,.4)+.05;h=max(h,.34);col=vec3(.70,.70,.69);metal=1.;rough=.24;}
  if(r<.20){h=.62;col=vec3(.06);metal=0.;rough=.3;}if(r<.11){h=.82;col=vec3(.75);metal=1.;rough=.12;}
 }else if(uKind==10){ // knurled thumb post / tape guide
  if(r>1.)discard;h=smin((1.-r)/.12,1.,.3);if(r>.85)h-=.12*(.5+.5*cos(atan(w.y,w.x)*22.));col=vec3(.76,.74,.70);rough=.14;if(r<.45)h-=.12;
 }
 if(uWorn>0.&&glow<=0.&&metal>.5){float f=fbm(w*2.6+uC*.7);float fine=fbm(w*8.+uC);float rs=smoothstep(.50,.66,f*.6+fine*.4+.16*uWorn*float(uKind==6));vec3 ru=mix(vec3(.11,.04,.015),vec3(.32,.13,.04),fbm(w*9.+uC));float k=rs*uWorn*(uKind==6?1.:.38);col=mix(col*mix(vec3(1.),vec3(.80,.75,.66)*(.75+.4*fine),uWorn),ru,k);metal*=1.-k;rough=mix(rough,.8,max(k,uWorn*.25));h+=k*.03*f;}
 put(uZ+h*uH,col,rough,metal,spec,glow);
}`;

  // ---- the light
  var LIGHT = COMMON + `
in vec2 p;out vec4 o;uniform sampler2D tA,tB;uniform vec4 uView,uDev;uniform vec2 uRes;uniform float uPx;uniform vec4 uLamp[4];uniform vec3 uLampC[4];uniform float uGround,uTilt,uTop,uHi;uniform vec2 uUse;
float H(vec2 q){vec2 u=vec2((q.x-uView.x)/uView.z,1.-(q.y-uView.y)/uView.w);if(u.x<0.||u.y<0.||u.x>=1.||u.y>=1.)return 0.;return texelFetch(tA,ivec2(u*uRes),0).r;}
float sb(vec2 u,vec2 c,vec2 s,float b){vec2 q=abs(u-c)-s;return smoothstep(b,-b,q.x)*smoothstep(b,-b,q.y);}
vec3 env(vec3 r,float ro){vec2 u=r.xy/(max(r.z,0.)+.42);float b=.05+ro*1.25,k=1./(1.+ro*2.2);
 vec3 c=mix(vec3(.050,.053,.060),vec3(.40,.41,.43),smoothstep(-1.2,1.5,dot(r,normalize(vec3(-.55,-.75,.50)))*1.5));
 c+=vec3(1.,.975,.94)*3.6*k*sb(u,vec2(-.80,-.95),vec2(.62,.34),b);c+=vec3(.80,.88,1.)*1.35*k*sb(u,vec2(1.22,-.05),vec2(.10,.75),b);c+=vec3(1.,.93,.85)*.55*k*sb(u,vec2(.1,1.35),vec2(.9,.12),b);
 return c*mix(.25,1.,smoothstep(-.5,.25,r.z));}
void main(){
 vec2 scr=p;vec2 p=scr;float t0=0.;bool wall=false;{float hi=uHi,dt=uHi/72.;float t=hi;for(int i=0;i<73;i++){t=hi-dt*float(i);if(H(scr+vec2(0.,uTilt*(t-uTop)))>=t)break;}float lo=max(t,0.),up=lo+dt;for(int i=0;i<7;i++){float m=(lo+up)*.5;if(H(scr+vec2(0.,uTilt*(m-uTop)))>=m)lo=m;else up=m;}t0=lo;p=scr+vec2(0.,uTilt*(t0-uTop));wall=H(p)-t0>.5+uPx*8.;}bool gone=p.y<uView.y||p.y>uView.y+uView.w;
 ivec2 ip=ivec2(vec2((p.x-uView.x)/uView.z,1.-(p.y-uView.y)/uView.w)*uRes);vec4 A=texelFetch(tA,ip,0),B=texelFetch(tB,ip,0);float h=gone?0.:A.r;vec2 e=vec2(uPx,0);
 float hl=texelFetchOffset(tA,ip,0,ivec2(-1,0)).r,hr=texelFetchOffset(tA,ip,0,ivec2(1,0)).r,hu=texelFetchOffset(tA,ip,0,ivec2(0,1)).r,hd=texelFetchOffset(tA,ip,0,ivec2(0,-1)).r;
 float a1=h-hl,b1=hr-h,a2=h-hu,b2=hd-h;float dx=abs(a1)<abs(b1)?a1:b1,dy=abs(a2)<abs(b2)?a2:b2;dx=mix(dx,(a1+b1)*.5,step(abs(a1-b1),uPx*1.5));dy=mix(dy,(a2+b2)*.5,step(abs(a2-b2),uPx*1.5));
 bool ground=h<=0.;vec3 n=ground?vec3(0,0,1):normalize(vec3(-dx,-dy,uPx));
 if(wall){h=t0;vec2 o2=vec2(0);float rr=max(uPx*3.,.38);for(int i=0;i<20;i++){float a=float(i)*.314159;vec2 d=vec2(cos(a),sin(a));o2+=d*step(H(p+d*rr),t0);o2+=d*step(H(p+d*rr*.55),t0);}n=normalize(vec3(o2+vec2(0.,uTilt*.01),length(o2)*.10+.001));vec2 ed=min(p-uDev.xy,uDev.xy+uDev.zw-p);
  if(min(ed.x,ed.y)<12.&&(uTilt<0.||t0<uTop)){vec3 cs=vec3(0);vec2 ms=vec2(0);float cw=0.;vec2 tg=vec2(-n.y,n.x);for(int i=0;i<28;i++){vec2 q=p-n.xy*(.7+.45*float(i/7))+tg*(float(i%7)*1.6+float(i/7)*.4-5.4);float wt=1.-abs(float(i%7)*1.6+float(i/7)*.4-5.4)/6.;vec2 u=vec2((q.x-uView.x)/uView.z,1.-(q.y-uView.y)/uView.w);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)continue;ivec2 iq=ivec2(u*uRes);vec4 a=texelFetch(tA,iq,0);if(a.r<=t0)continue;cs+=texelFetch(tB,iq,0).rgb*wt;ms+=a.gb*wt;cw+=wt;}if(cw>0.){B=vec4(cs/cw,0.);A.gb=ms/cw;A.g=max(A.g,.34);}float gr=fbm(vec2(dot(p,tg)*1.3,t0*1.3)+3.);B.rgb*=.86+.28*gr;}
  p+=n.xy*.30;}
 vec3 V=normalize(vec3((uDev.xy+uDev.zw*vec2(.52,.56)-p)/max(uDev.z,uDev.w)*1.05+vec2(0.,uTilt),1.));
 float jit=h1(gl_FragCoord.xy*.731);
 // soft shadow from a broad light
 float sh=0.;for(int k=0;k<5;k++){vec2 off=vec2(float(k)-2.,mod(float(k)*2.,5.)-2.)*.085;vec3 L=normalize(vec3(-.52+off.x,-.62+off.y,1.));float t=.12+.30*h1(gl_FragCoord.xy+float(k)*17.),occ=1.;for(int i=0;i<26;i++){vec2 q=p+L.xy/L.z*t;float dz=h+t-H(q);occ=min(occ,smoothstep(-.35-.05*t,.35+.13*t,dz));t*=1.19;t+=.12;if(occ<.01||h+t>60.)break;}sh+=occ;}sh/=5.;
 float ao=0.,wt=0.;for(int i=0;i<30;i++){float fi=float(i)+jit;float rr=.35+13.*pow(fi/30.,1.7);float an=fi*2.39996;float dh=H(p+rr*vec2(cos(an),sin(an)))-h;float w=1./(1.+rr*.16);ao+=w*clamp(dh/(rr*1.15)-.02,0.,1.);wt+=w;}ao=1.-min(.93,1.75*ao/wt);
 vec3 L=normalize(vec3(-.52,-.62,.92));float nl=max(dot(n,L),0.);
 vec3 lampD=vec3(0),lampH=vec3(0);for(int i=0;i<4;i++){if(uLamp[i].w<.5)continue;vec2 dv=uLamp[i].xy-p;float r2=dot(dv,dv),R=uLamp[i].z;lampD+=uLampC[i]*(1.6*R*R/(r2+R*R*1.6))*exp(-sqrt(r2)/(R*5.));lampH+=uLampC[i]*.50*exp(-sqrt(r2)/(R*1.5));}
 if(ground){float a=(1.-sh)*.58+(1.-ao)*.42;vec2 g0=min(scr-uView.xy,uView.xy+uView.zw-scr);a=clamp(a-.05,0.,.8)*uGround*smoothstep(0.,5.5,min(g0.x,g0.y));o=vec4(0,0,0,a);return;}
 vec3 alb=B.rgb;float ro=clamp(A.g,.04,1.),me=A.b,sp=A.a;
 vec3 dif=alb*(1.-me)*(nl*sh*.98*vec3(1.,.985,.95)+(wall?.17:0.)+ao*(.20+.20*n.z-.20*n.y-.10*n.x)*vec3(.92,.96,1.05)+lampD*max(.25,n.z)*.9);
 vec3 r=reflect(-V,n);vec3 F0=mix(vec3(.042),alb,me);float nv=max(dot(n,V),0.);vec3 F=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
 float so=mix(1.,ao,.75)*mix(1.,.45+.55*sh,.65);vec3 spc=env(r,ro)*F*so*sp*mix(1.,1.02,me);
 vec3 hv=normalize(L+V);float g=mix(700.,9.,pow(ro,.55));spc+=sh*nl*sp*F*pow(max(dot(n,hv),0.),g)*(g*.012+.35)*mix(1.6,1.,me);
 vec3 c=dif+spc+me*alb*ao*.10+alb*B.a*1.4+lampD*F0*2.*me*.4;c=mix(c,c+lampH*(1.-exp(-lampH)),1.);
 c*=1.06;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));o=vec4(c,1.);
}`;
  root.PAShaders = { VERT: VERT, SLAB: SLAB, KNOB: KNOB, HARD: HARD, LIGHT: LIGHT };
})(typeof self !== 'undefined' ? self : this);
