// Everything that lives in the water: the pretty lights and what they belong to, fish, bigger
// animals, jellyfish, a giant, a swarm of sparks, and the dust that shows how deep the water is.
import * as G from './gl.js';
import { COMMON, LIGHT, NEAR_FS, UNPACK } from './shaders.js';

const { move, scale, turn, chain } = G;
const RAD = Math.PI / 180;

const THIN = `
vec3 thin(vec3 c, vec3 P){                          // a light seen through the water, for things that only add light
  return c*exp(-mix(uAirExt,uSeaExt,wet(gl_FragCoord.xy/uRes))*length(P-uEye));
}`;

// ── solid animals ─────────────────────────────────────────────────────────────
const LIFE_VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec2 aN; layout(location=2) in vec2 aM; layout(location=3) in vec4 aC;
layout(location=8) in vec4 iA; layout(location=9) in vec4 iB;
uniform mat4 uCam, uModel; uniform vec4 uFit; uniform float uTime; uniform int uKind;
uniform vec3 uFrom, uMid; uniform vec4 uRing, uFlow;
out vec3 vP, vN, vO, vC; out vec4 vK;
${UNPACK}
vec3 place(float k, float t){                       // a fish of a school: out of the capsule, then round and round
  float a=6.2832*iA.x+t*uRing.w*(.88+.24*iB.y);
  float r=uRing.x+iA.y*uRing.y+.25*sin(t*.4+iA.w*6.28);
  vec3 q=vec3(cos(a)*r,uFlow.y+iA.z*uRing.z+.30*sin(a*2.+t*.35+iA.w*2.),sin(a)*r);
  q.y+=q.x*uFlow.z-q.z*uFlow.w;
  q.y+=(q.y<-.2?-1.:1.)*max(0.,1.75-abs(q.y))*smoothstep(.3,1.6,q.z)*smoothstep(2.6,1.2,abs(q.x));
  vec3 jet=uFrom+normalize(vec3(iA.y*1.5,.75+iA.z*.6,.30))*(3.2*k);
  return mix(jet,uMid+q,smoothstep(.12,1.,k));
}
void main(){
  vec3 p=aP.xyz*uFit.w+uFit.xyz, n=unocta(aN);
  vO=p; vC=aC.rgb; vK=vec4(aM.x,aC.a,aP.w,floor(aM.y*255.+.5));
  float t=uTime;
  if(uKind==0){
    float back=clamp(.35-p.x,0.,1.2), w=t*(6.5+3.*iB.y)+iA.w*40.+p.x*4.5;
    p.z+=sin(w)*.17*back*back; n.x-=n.z*(.77*cos(w)*back*back-.34*sin(w)*back);
    float k=clamp((uFlow.x*1.7-iB.z)/.7,0.,1.);
    vec3 c=place(k,t), d=place(min(k+.02*step(k,.999)*step(.001,k),1.),t+.05)-c;
    vec3 x=normalize(d+vec3(1e-4,0.,0.)), z=normalize(cross(x,vec3(0.,1.,0.))), y=cross(z,x);
    mat3 R=mat3(x,y,z);
    vP=c+R*p*iB.x*smoothstep(.0,.16,k); vN=R*n;
    vC=mix(vC,vC.brg,iB.w);
  } else {
    if(uKind==1){                                     // the little octopus breathes, and flaps its ears
      float b=sin(t*1.9); p.xz*=1.+.08*b*smoothstep(.1,-.45,p.y); p.y+=.03*b;
      p.y+=sin(t*3.2)*.16*smoothstep(.34,.63,abs(p.z))*smoothstep(-.05,.1,p.y);
    } else if(uKind==2) p*=1.+.045*sin(t*1.3)*vec3(.6,1.,1.);
    else if(uKind==3) p.x+=.035*sin(t*1.4+p.y*4.);
    else if(uKind==4){                                // the turtle rows: from the shoulder, and the tip comes a little late
      float r=vK.w>.5?max(abs(p.z)-.42,0.):0., s=sign(p.z), q=t*1.3-r*.8, a=.37*sin(q)-.27;
      p.y+=r*a; p.z-=s*r*.5*a*a; p.x-=cos(q)*.24*r; n.z-=n.y*s*a;
    } else if(uKind==5){                              // the manta flies
      float w=abs(p.z), q=t*1.15-w*1.5; p.y+=sin(q)*.44*w*w; n.z-=n.y*sign(p.z)*(.88*w*sin(q)-.66*w*w*cos(q));
    } else if(uKind==6){ float s=max(aP.w,0.); p.y+=sin(t*.45-s*2.6)*2.6*s*s; }
    else if(uKind==9){                                // one fish on its own
      float back=clamp(.35-p.x,0.,1.2), w=t*5.2+p.x*4.5; p.z+=sin(w)*.13*back*back; n.x-=n.z*(.59*cos(w)*back*back-.26*sin(w)*back);
    }
    vec4 w=uModel*vec4(p,1.); vP=w.xyz; vN=mat3(uModel)*n;
  }
  gl_Position=uCam*vec4(vP,1.);
}`;

const LIFE_FS = `
in vec3 vP, vN, vO, vC; in vec4 vK;
uniform int uKind; uniform vec3 uGlow; uniform float uSeen; uniform vec3 uTint;
out vec4 oC;
${COMMON}${LIGHT}
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP); if(!gl_FrontFacing) N=-N;
  Skin m; m.metal=0.; m.rough=.42; m.coat=.45; m.base=pow(clamp(vC,0.,1.),vec3(2.2))*uTint;      // at the edge of a tiny triangle the numbers overshoot
  float ao=clamp(vK.x,0.,1.); vec3 more=vec3(0.);
  if(uKind<6||uKind==9){
    if(uKind==0){ m.rough=.56; m.coat=.06; }                                              // small and far: no glitter
    else if(max(vC.r,max(vC.g,vC.b))<.13){ m.rough=.12; m.coat=1.; }                          // an eye
    else if(uKind>0 && min(vC.r,min(vC.g,vC.b))>.99 && vK.w>2.5) more=vec3(2.4);         // and the glint in it
    if((uKind==0||uKind==9) && vK.w>.5 && vK.w<1.5) more=m.base*(uKeyCol*.30+uTop*.5);          // light comes through a fin
  } else if(uKind==6){                                // the giant: old hide, and lines of light along it
    float s=vK.z, a=vK.y*PI;
    vec3 T=pow(abs(N),vec3(4.)); T/=T.x+T.y+T.z;
    vec4 x=texture(uWave,vO.zy*.11), y=texture(uWave,vO.xz*.11), z=texture(uWave,vO.xy*.11);
    float h=T.x*x.z+T.y*y.z+T.z*z.z;
    N=normalize(N-(vec3(0.,x.yx)*T.x+vec3(y.x,0.,y.y)*T.y+vec3(z.xy,0.)*T.z)*.10);
    m.base=mix(vec3(.004,.009,.019),vec3(.040,.074,.118),smoothstep(-.5,.7,h)); m.rough=.4;
    float w=(cloud(vec3(s*12.,3.,1.))-.5)*.35, line=0.;
    vec3 q[4]=vec3[4](vec3(.95,.020,150.),vec3(1.25,.013,260.),vec3(1.62,.027,90.),vec3(1.98,.013,320.));
    for(int i=0;i<4;i++) line=max(line,(1.-smoothstep(q[i].y*.35,q[i].y+fwidth(a)*.7,abs(a+w-q[i].x)))*smoothstep(-.5,.2,sin(s*q[i].z)));
    vec2 u=vec2(s*96.,a*11.2), c=floor(u), f=fract(u)-.5;
    float dots=(1.-smoothstep(.07,.15+fwidth(u.x),length(f-(vec2(hash(c),hash(c+3.7))-.5)*.6)))*step(.45,hash(c+9.1))*smoothstep(.5,1.,a)*(1.-smoothstep(2.2,2.7,a));
    float run=uGlow.x-s, wave=smoothstep(0.,.05,run)*(1.-smoothstep(.05,.34,run))+smoothstep(0.,.04,run)*uGlow.y;
    more=mix(vec3(.21,.72,1.),vec3(.12,.26,1.),s)*max(line,dots)*wave*uGlow.z;
  } else if(uKind==7){                                // wet black skin
    vec3 T=pow(abs(N),vec3(4.)); T/=T.x+T.y+T.z;
    vec4 x=texture(uWave,vO.zy*.030)+texture(uWave,vO.zy*.11)*.5, y=texture(uWave,vO.xz*.030)+texture(uWave,vO.xz*.11)*.5, z=texture(uWave,vO.xy*.030)+texture(uWave,vO.xy*.11)*.5;
    float h=T.x*x.z+T.y*y.z+T.z*z.z;
    N=normalize(N-(vec3(0.,x.yx)*T.x+vec3(y.x,0.,y.y)*T.y+vec3(z.xy,0.)*T.z)*.20);
    m.base=mix(vec3(.006,.007,.010),vec3(.060,.048,.058),smoothstep(-.8,1.0,h)); m.rough=.70; m.coat=.0;
  } else { m.base=mix(vec3(.45,.30,.15),vec3(.92,.86,.70),smoothstep(0.,.7,vK.y)); m.rough=.22; m.coat=.7; ao=max(ao,.35); }
  float o=mix(.35,1.,ao);
  vec3 c=through(min(lit(vP,N,V,m,ao,o,o,o)+more,vec3(30.)),vP);
  if(uSeen<1.){ vec2 q=gl_FragCoord.xy/uRes; c=mix(behind(q,wet(q)),c,uSeen); }
  oC=vec4(c,blur(length(vP-uEye)));
}`;

// ── the pretty lights ─────────────────────────────────────────────────────────
const LURE_IN = `
layout(location=8) in vec4 iA; layout(location=9) in vec4 iB; layout(location=10) in vec4 iC;
uniform mat4 uCam; uniform float uTime;`;
const ICON_VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec2 aN;
${LURE_IN}
uniform vec4 uFit;
out vec3 vP, vN; out vec4 vB;
${UNPACK}
void main(){
  vec3 p=aP.xyz*uFit.w+uFit.xyz, n=unocta(aN);
  float c=cos(iC.x), s=sin(iC.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c);
  vP=iA.xyz+R*p*iA.w; vN=R*n; vB=iB;
  gl_Position=uCam*vec4(vP,1.);
}`;
const ICON_FS = `
in vec3 vP, vN; in vec4 vB; out vec4 oC;
${COMMON}
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP);
  float f=max(dot(N,V),0.);
  vec3 c=mix(vB.rgb,vec3(1.),.07+.12*f)*(.42+.80*f)*vB.a;
  oC=vec4(through(c,vP),blur(length(vP-uEye)));
}`;
const SHELL_VS = `
layout(location=0) in vec3 aP;
${LURE_IN}
out vec3 vP, vN; out vec4 vB; out float vI;
void main(){ vN=aP; vP=iA.xyz+aP*iA.w*1.62; vB=iB; vI=iC.y; gl_Position=uCam*vec4(vP,1.); }`;
const SHELL_FS = `
in vec3 vP, vN; in vec4 vB; in float vI; out vec4 oC;
${COMMON}${THIN}
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP);
  float f=1.-abs(dot(N,V)), rim=pow(f,6.)+.35*smoothstep(.80,.97,f);
  vec3 R=reflect(-V,N);
  vec2 q=vec2(atan(R.x,R.z)*8.,R.y*11.); vec2 i=floor(q); float h=hash(i+vI*17.);
  float sp=(1.-smoothstep(.10,.30,length((fract(q)-.5-(vec2(h,hash(i+4.4))-.5)*.4)*vec2(1.,1.5))))*step(.66,h)*smoothstep(.10,.6,f);
  vec3 c=vB.rgb*(rim*1.25+.10*f*f+.012)*vB.a+(.5+.5*cos(6.2832*(h*9.+vec3(0.,.33,.67))))*sp*.42;
  vec3 L=normalize(uEdgeAt-vP); c+=uEdgeCol*pow(max(dot(R,L),0.),60.)*.8;
  c+=vec3(.9,.95,1.)*pow(max(dot(R,normalize(vec3(-.45,.8,.35))),0.),140.)*.5;
  oC=vec4(thin(c,vP),.04+.40*rim);
}`;
const THREAD_VS = `
layout(location=0) in vec2 aP;
${LURE_IN}
uniform vec3 uRight; uniform float uLong;
out vec3 vP; out vec4 vB; out float vV;
void main(){
  vec3 b=iA.xyz+vec3(0.,iA.w*1.58,0.);
  float v=aP.x, up=1.-v;
  vP=b+vec3(sin(vI_(iC.y)+up*5.+uTime*.7)*.10*up*v*4.,up*uLong,0.)*1.;
  float w=.0060+.10*iA.w*pow(v,120.)+.0012*up*uLong;
  vP+=uRight*aP.y*w; vB=iB; vV=up*uLong;
  gl_Position=uCam*vec4(vP,1.);
}`.replace('vI_(iC.y)', 'iC.y*3.1');
const THREAD_FS = `
in vec3 vP; in vec4 vB; in float vV; out vec4 oC;
${COMMON}
void main(){
  vec3 c=vec3(.0035,.0032,.004)+vB.rgb*vB.a*.07*exp(-vV*2.2)+uEdgeCol*.006;
  float a=.9*exp(-vV*.10);
  oC=vec4(through(c,vP)*a,a);
}`;

// ── glows, rings and flares that face us ──────────────────────────────────────
const GLOW_VS = `
layout(location=0) in vec2 aP;
layout(location=8) in vec4 iA; layout(location=9) in vec4 iB; layout(location=10) in vec4 iC;
uniform mat4 uCam; uniform vec3 uRight, uUp;
out vec2 vQ; out vec4 vB, vD; out vec3 vP;
void main(){
  vec2 q=aP*(iC.x>1.5&&iC.x<2.5?vec2(6.,1.):vec2(1.));
  vP=iA.xyz+(uRight*q.x+uUp*q.y)*iA.w; vQ=q; vB=iB; vD=iC;
  gl_Position=uCam*vec4(vP,1.);
}`;
const GLOW_FS = `
in vec2 vQ; in vec4 vB, vD; in vec3 vP; out vec4 oC;
${COMMON}${THIN}
void main(){
  float r=length(vQ), a;
  if(vD.x<.5) a=.55*exp(-r*r*9.)+.16*exp(-r*3.2)*smoothstep(1.,.3,r);                    // a glow
  else if(vD.x<1.5) a=exp(-pow((r-vD.y)/vD.z,2.));                                       // a ring, growing
  else if(vD.x>2.5){ float q=length(vQ*vec2(1.15,1.))*2.4; a=smoothstep(.80,.55,q)*smoothstep(.13,.30,q)*(.75+.35*cloud(vP*1.7))+.12*exp(-r*4.); }  // an eye that gives light back
  else a=exp(-r*r*26.)*2.2+exp(-abs(vQ.y)*46.)*exp(-abs(vQ.x)*1.1)*.55+.10*exp(-r*3.4);  // a far light in a wide lens
  oC=vec4(thin(vB.rgb*vB.a*a,vP),0.);
}`;

// ── jellyfish ─────────────────────────────────────────────────────────────────
const JELLY_VS = `
layout(location=0) in vec4 aP;                      // part, along, across, which
layout(location=8) in vec4 iA; layout(location=9) in vec4 iB; layout(location=10) in vec4 iC;
uniform mat4 uCam; uniform vec3 uEye; uniform float uTime;
out vec3 vP, vN; out vec4 vB; out float vK, vS;
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float beat(){ float x=fract(uTime*iC.z+iB.w); return smoothstep(0.,.28,x)*(1.-smoothstep(.28,1.,x)); }
vec3 bell(float u, float a, float p){
  float th=u*(1.62+.30*p), r=(1.-.20*p*u*u)*sin(min(th,1.5708)+max(th-1.5708,0.)*.55);
  r*=1.+.045*cos(a*8.)*pow(u,5.);
  return vec3(r*cos(a),.80*cos(th)*(1.+.26*p)+.03*cos(a*16.)*pow(u,8.),r*sin(a));
}
void main(){
  float p=beat(), t=uTime*1.5+iB.w*9.; vec3 q, n=vec3(0.);
  if(aP.x<.5){
    float a=aP.z*6.28319; q=bell(aP.y,a,p);
    n=cross(bell(aP.y,a+.02,p)-q,bell(aP.y+.02,a,p)-q); n=dot(n,n)<1e-12?vec3(0.,1.,0.):normalize(n); if(dot(n,q)<0.) n=-n;
    vK=pow(1.-aP.y,1.6); vS=1.;
  } else {
    float s=aP.y, r=h1(aP.w+iB.w*7.), e=h1(aP.w*3.7+iB.w*5.), a=(aP.w+r*.5)*.44879895;
    vec3 c[2];
    for(int i=0;i<2;i++){
      float z=s+float(i)*.02;
      if(aP.x<1.5){
        float rm=(1.-.20*p)*.93, w=.22*pow(z,1.1);
        c[i]=vec3((rm-.30*z+.16*z*z)*cos(a)+w*sin(z*7.-t*1.7+r*6.28),.80*cos(1.62+.30*p)*(1.+.26*p)-(1.6+1.9*e)*z*(1.-.10*p),(rm-.30*z+.16*z*z)*sin(a)+w*cos(z*6.-t*1.5+r*5.));
      } else {
        float b=aP.w*1.2566+r;
        c[i]=vec3((.13+.20*z)*cos(b)+.16*z*sin(z*5.-t*1.2+b*2.),-.12-(1.5+1.1*e)*z,(.13+.20*z)*sin(b)+.16*z*cos(z*4.4-t*1.1+b));
      }
    }
    vec3 d=normalize(c[1]-c[0]), v=normalize(uEye-(iA.xyz+c[0]*iA.w)), sd=normalize(cross(d,v));
    float w=aP.x<1.5?.022*(1.-.75*s):.15*pow(max(sin(3.1416*clamp(s*.92+.10,0.,1.)),0.),.7);
    q=c[0]+sd*aP.z*w+(aP.x>1.5?v*.06*sin(s*34.-t*2.+aP.z*1.3)*abs(aP.z):vec3(0.)); n=v;
    vK=(aP.x<1.5?.25:.55)*(1.-s*.8); vS=(aP.x<1.5?.8:.55)*(1.-s*.7)*(aP.x>1.5?1.-.55*abs(aP.z):1.);
  }
  q.x+=q.y*iC.x*.6; q.z+=q.y*iC.y*.6;
  float x=uTime*iC.z+iB.w, up=.30*(floor(x)+smoothstep(.05,.55,fract(x)))-.30*x;
  vP=iA.xyz+q*iA.w+vec3(0.,up*iA.w*1.4,0.); vN=n; vB=vec4(iB.rgb,iC.w);
  gl_Position=uCam*vec4(vP,1.);
}`;
const JELLY_FS = `
in vec3 vP, vN; in vec4 vB; in float vK, vS; out vec4 oC;
${COMMON}${THIN}
void main(){
  float f=pow(max(1.-abs(dot(normalize(vN),normalize(uEye-vP))),0.),1.7);
  float a=clamp(f*.62+vK*.25+.07,0.,1.)*vS;
  vec3 c=mix(vB.rgb,vec3(1.),vK*.45)*(vK*2.4+.55)*vB.a+uEdgeCol*.05*f;
  oC=vec4(thin(c*a,vP),a*.55);
}`;

// ── a swarm of sparks: loose, then a ring, then a sign ────────────────────────
const SWARM_VS = `
layout(location=0) in vec2 aP; layout(location=8) in vec4 iA; layout(location=9) in vec4 iB;
uniform mat4 uCam; uniform float uTime, uAspect, uGather, uForm, uSpark, uTrail, uFat; uniform vec3 uMid, uBox; uniform vec4 uRing, uMark; uniform vec3 uRight, uUp;
out vec3 vC; out vec2 vQ; out float vL;
vec3 at(float t, float g, float f){
  vec3 l=(iA.xyz+vec3(.011,.017,.008)*t*(.5+iA.w)-floor(iA.xyz+vec3(.011,.017,.008)*uTime*(.5+iA.w))-.5)*uBox;
  l+=vec3(sin(t*.31+iA.w*40.),cos(t*.27+iA.x*40.),sin(t*.33+iA.y*40.))*.5;
  float a=6.2832*iA.x+t*uRing.w*(1.25-iA.y*.5), r=uRing.x+(iA.y-.5)*uRing.y+.10*sin(t*1.7+iA.w*50.);
  vec3 o=vec3(cos(a)*r,sin(a)*r,(iA.z-.5)*uRing.z);
  vec3 m=(uRight*iB.x+uUp*iB.y)*uMark.w+uMark.xyz-uMid+vec3(sin(t*2.+iA.w*60.),cos(t*1.7+iA.x*60.),0.)*.004*uMark.w;
  return uMid+mix(mix(l,o,g),m,f);
}
void main(){
  float g=smoothstep(iA.w*.55,iA.w*.55+.45,uGather), f=smoothstep(fract(iA.x*7.)*.5,fract(iA.x*7.)*.5+.5,uForm);
  vec3 l=abs(fract(iA.xyz+vec3(.011,.017,.008)*uTime*(.5+iA.w))-.5)*2.;
  float in_=mix((1.-smoothstep(.8,1.,l.x))*(1.-smoothstep(.8,1.,l.y))*(1.-smoothstep(.8,1.,l.z)),1.,max(g,f));
  vec4 A=uCam*vec4(at(uTime,g,f),1.), B=uCam*vec4(at(uTime-uTrail,g,f),1.);
  if(A.w<.2||B.w<.2){ gl_Position=vec4(2.); return; }
  vec2 as=vec2(uAspect,1.), a=A.xy/A.w*as, b=B.xy/B.w*as, d=a-b; float L=length(d);
  vec2 u=L>1e-5?d/L:vec2(1.,0.);
  float w=(.011+.026*pow(iB.w,8.))*mix(1.,.80,f)/A.w*3.6*uFat;
  vQ=vec2((aP.x*.5+.5)*(L+2.*w)/w-1.,aP.y); vL=L/w;
  vec2 q=b+u*(-w+(aP.x*.5+.5)*(L+2.*w))+vec2(-u.y,u.x)*aP.y*w;
  float h=iB.z;
  vC=mix(vec3(.10,.95,.42),h<.2?vec3(.24,.61,1.):h<.35?vec3(1.,.24,.46):h<.5?vec3(1.,.71,.18):h<.62?vec3(.70,.36,1.):vec3(.26,.88,.78),(1.-f)*.85);
  vC=mix(vC,vec3(1.),.03+.42*f)*uSpark*in_*(.5+1.2*iB.w)*mix(1.,.34,g*(1.-f))*(.8+.2*sin(uTime*3.+iA.w*90.));
  gl_Position=vec4(q/as*A.w,0.,A.w);
  gl_Position.z=A.z;
}`;
const SWARM_FS = `
in vec3 vC; in vec2 vQ; in float vL; out vec4 oC;
void main(){
  float d=length(vec2(vQ.x-clamp(vQ.x,0.,vL),vQ.y));
  float a=smoothstep(1.,.25,d)+.35*exp(-d*d*3.);
  oC=vec4(vC*a*mix(1.,.55,clamp(vL*.1,0.,1.)),0.);
}`;

// ── dust in the water, and bubbles ────────────────────────────────────────────
const DUST_VS = `
layout(location=0) in vec4 aS;
uniform mat4 uCam; uniform vec3 uEye, uBox, uFlow, uCol, uEdgeCol, uEdgeAt, uEdgeUp, uMid; uniform vec2 uRes, uLens; uniform float uTime, uTall, uEdgeReach, uSize, uMost; uniform int uKind;
out vec3 vC; out float vR;
void main(){
  vec3 p=aS.xyz*uBox+uFlow*uTime*(.4+aS.w)+vec3(sin(uTime*.4+aS.w*50.),cos(uTime*.33+aS.x*50.),sin(uTime*.37+aS.y*50.))*.12;
  if(uKind==1) p.x+=.10*sin(uTime*5.+aS.w*60.);
  vec3 o=uKind==1?uMid:uEye;
  p=mod(p-o+uBox*.5,uBox)-uBox*.5; vec3 e=abs(p)/uBox*2.; p+=o;
  gl_Position=uCam*vec4(p,1.);
  float d=gl_Position.w, r=uSize*(.35+1.3*pow(fract(aS.w*7.3),3.))/max(d,.05)*uTall, c=abs(1./max(d,.05)-uLens.x)*uLens.y*uRes.y*.016;
  float rr=sqrt(r*r+c*c+.36);
  float a=(r*r)/(rr*rr)*smoothstep(.25,.9,d)*(1.-smoothstep(.7,1.,max(e.x,max(e.y,e.z))))*smoothstep(0.,-.25,p.y)*step(aS.w,uMost);
  vec3 q=uEdgeAt-p; q-=uEdgeUp*dot(q,uEdgeUp);
  vC=(uCol+uEdgeCol*.55*uEdgeReach/(uEdgeReach+dot(q,q)))*a; vR=float(uKind);
  if(d<.2||a<=0.) gl_Position=vec4(2.);
  gl_PointSize=clamp(rr*2.2,1.,90.);
}`;
const DUST_FS = `
in vec3 vC; in float vR; out vec4 oC;
void main(){
  vec2 q=gl_PointCoord*2.-1.; float r=length(q);
  float a=vR<.5?smoothstep(1.,.45,r):smoothstep(1.,.86,r)*(.10+.9*smoothstep(.55,.95,r))+1.6*smoothstep(.30,.0,length(q-vec2(-.35,-.4)));
  oC=vec4(vC*a,0.);
}`;

// ── the headlamp's beam ───────────────────────────────────────────────────────
const BEAM_VS = `
layout(location=0) in vec2 aP;
uniform mat4 uCam, uModel; uniform vec3 uCone;      // length, half width at the end, half width at the lamp
out vec3 vP, vN; out float vU;
void main(){
  float a=aP.y*6.28319, r=mix(uCone.z,uCone.y,aP.x); vU=aP.x;
  vec4 w=uModel*vec4(sin(a)*r,cos(a)*r,aP.x*uCone.x,1.); vP=w.xyz; vN=mat3(uModel)*vec3(sin(a),cos(a),-(uCone.y-uCone.z)/uCone.x);
  gl_Position=uCam*w;
}`;
const BEAM_FS = `
in vec3 vP, vN; in float vU; uniform vec3 uCol, uAxis; out vec4 oC;
${COMMON}${THIN}
void main(){
  float nv=abs(dot(normalize(vN),normalize(uEye-vP)));
  float n=.65+.7*cloud(vP*1.3+vec3(0.,-uTime*.12,uTime*.2));
  float side=1.-abs(dot(uAxis,normalize(uEye-vP)));     // looked at from the front a beam is only a glare
  oC=vec4(thin(uCol*pow(nv,2.6)*(.05/(.05+vU)+.10)*pow(max(1.-vU,0.),1.4)*n*smoothstep(.02,.45,side),vP),0.);
}`;

/** Repeatable random numbers. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const KINDS = ['heart', 'bell', 'chat', 'play', 'star', 'mail'];
const CAST = { octopus: 1, puffer: 2, seahorse: 3, turtle: 4, manta: 5, fish0: 9, fish2: 9, fish3: 9 };

export class Life {
  constructor(world, light) {
    const { gl } = world; this.world = world; this.gl = gl;
    const make = (name, vs, fs) => { world.p[name] = G.program(gl, name, vs, fs); };
    make('life', LIFE_VS, LIFE_FS); make('lifeNear', LIFE_VS, NEAR_FS); make('icon', ICON_VS, ICON_FS); make('shell', SHELL_VS, SHELL_FS); make('thread', THREAD_VS, THREAD_FS); make('glow', GLOW_VS, GLOW_FS);
    make('jelly', JELLY_VS, JELLY_FS); make('swarm', SWARM_VS, SWARM_FS); make('dust', DUST_VS, DUST_FS); make('beam', BEAM_VS, BEAM_FS);
    const r = rng(7), many = (n, f) => { const o = []; for (let i = 0; i < n; i++) o.push(...f(i)); return o; };
    this.dust = G.mesh(gl, many(light ? 900 : 1800, () => [r(), r(), r(), r()]), [4], null, gl.POINTS);
    this.bubbles = G.mesh(gl, many(260, () => [r(), r(), r(), r()]), [4], null, gl.POINTS);
    this.quad = G.mesh(gl, [-1, -1, 1, -1, -1, 1, 1, 1], [2], null, gl.TRIANGLE_STRIP);
    this.cone = G.sheet(gl, 14, 40, (u, v) => [u, v], [2]);
    this.strip = G.sheet(gl, 40, 2, (u, v) => [1 - (1 - u) ** 2, v * 2 - 1], [2]);
    // three buffers that are written every frame: the lights, their glows, the jellyfish
    this.lures = this.dynamic(64, [4, 4, 4]); this.glows = this.dynamic(160, [4, 4, 4]); this.jellies = this.dynamic(24, [4, 4, 4]);
    this.shell = this.with(G.sheet(gl, 22, 34, (u, v) => { const a = v * Math.PI * 2, b = u * Math.PI; return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; }, [3]), this.lures);
    this.thread = this.with(this.strip, this.lures);
    this.sprite = this.with(this.quad, this.glows);
    // a jellyfish: bell, tentacles, arms
    const p = [], f = [], grid = (part, nu, nv, id, across) => {
      const at = p.length / 4;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) p.push(part, i / (nu - 1), across ? (j / (nv - 1)) * 2 - 1 : j / (nv - 1), id);
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = at + i * nv + j, b = a + nv; f.push(a, b, a + 1, a + 1, b, b + 1); }
    };
    grid(0, 14, 33, 0, false);
    for (let i = 0; i < 14; i++) grid(1, 22, 2, i, true);
    for (let i = 0; i < 5; i++) grid(2, 22, 4, i, true);
    this.jelly = this.with(G.mesh(gl, p, [4], f), this.jellies);
    // the sparks, each with its place in the sign
    const n = this.sparks = light ? 7000 : 12000, sign = this.sign(n, r), raw = [];
    for (let i = 0; i < n; i++) raw.push(r(), r(), r(), r(), sign[i][0], sign[i][1], r(), r());
    this.swarm = G.copies(gl, G.mesh(gl, [-1, -1, 1, -1, -1, 1, 1, 1], [2], null, gl.TRIANGLE_STRIP), raw, [4, 4], 8);
  }

  async load(base = 'assets/') {
    const { gl } = this;
    this.sea = await G.models(gl, base + 'sea.bin');
    const m = this.sea.meshes, r = rng(23);
    KINDS.forEach((k) => { m[k] = this.with(m[k], this.lures); });
    // schools: every kind of fish has its own crowd
    this.sea.fish.forEach(([, size], i) => {
      const n = [150, 170, 90, 120, 190][i], d = [];
      for (let k = 0; k < n; k++) { const u = r() * 2 - 1, v = r() * 2 - 1; d.push(r(), u, v * Math.sqrt(1 - u * u * 0.5), r(), size * (0.75 + 0.5 * r()), r(), r(), r() < 0.08 ? 0.12 : 0); }
      m['fish' + i] = G.copies(gl, m['fish' + i], d, [4, 4], 8);
    });
  }

  dynamic(most, sizes) {
    const { gl } = this, b = gl.createBuffer(), n = sizes.reduce((a, c) => a + c, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, most * n * 4, gl.DYNAMIC_DRAW);
    return { b, sizes, n, most, data: new Float32Array(most * n), count: 0 };
  }
  with(m, d) {
    const { gl } = this; let off = 0;
    gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, d.b);
    d.sizes.forEach((s, i) => { gl.enableVertexAttribArray(8 + i); gl.vertexAttribPointer(8 + i, s, gl.FLOAT, false, d.n * 4, off * 4); gl.vertexAttribDivisor(8 + i, 1); off += s; });
    gl.bindVertexArray(null);
    return { ...m, live: d };
  }
  /** Fill a buffer from rows of numbers; `from` moves the window for draws of one kind only. */
  fill(d, rows) {
    const { gl } = this; let o = 0; d.count = Math.min(rows.length, d.most);
    for (let i = 0; i < d.count; i++) for (const v of rows[i]) d.data[o++] = v;
    gl.bindBuffer(gl.ARRAY_BUFFER, d.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.data, 0, o);
  }

  /** `n` places on the foci mark, from -1 to 1. */
  sign(n, r) {
    const s = 250, c = document.createElement('canvas'), g = (c.width = c.height = s, c.getContext('2d', { willReadFrequently: true }));
    g.fill(new Path2D('M0 182.355C13.7156 212.198 37.802 236.284 67.6445 250H0V182.355ZM250 250H182.355C212.198 236.284 236.284 212.198 250 182.355V250ZM67.6445 0C37.8023 13.7154 13.7156 37.8014 0 67.6436V0H67.6445ZM250 67.6436C236.284 37.8014 212.198 13.7154 182.355 0H250V67.6436Z'));
    g.fill(new Path2D('M225 125C225 180.228 180.228 225 125 225C69.7715 225 25 180.228 25 125C25 69.7715 69.7715 25 125 25C180.228 25 225 69.7715 225 125ZM70 125C70 155.376 94.6243 180 125 180C155.376 180 180 155.376 180 125C180 94.6243 155.376 70 125 70C94.6243 70 70 94.6243 70 125Z'), 'evenodd');
    const px = g.getImageData(0, 0, s, s).data, out = [];
    while (out.length < n) { const x = r() * s, y = r() * s; if (px[((y | 0) * s + (x | 0)) * 4 + 3] > 128) out.push([(x / s) * 2 - 1, 1 - (y / s) * 2]); }
    return out;
  }

  // ── drawing ─────────────────────────────────────────────────────────────────
  solid(s, common, light, cam) {
    const { gl, sea } = this, { p } = this.world, L = s.life;
    if (!sea || !L) return;
    const m = sea.meshes, life = p.life, one = [1, 1, 1];
    for (const q of L.schools ?? []) {
      if (q.out <= 0) continue;
      const f = m['fish' + q.kind];
      life.use(common, light, { uCam: cam.both, uKind: 0, uFit: f.fit, uFrom: q.from, uMid: q.mid, uRing: q.ring, uFlow: [q.out, q.y ?? 0, q.tilt ?? 0, q.roll ?? 0], uSeen: 1, uTint: [1.35, 1.32, 1.3] });
      G.draw(gl, f, Math.round(f.many * (q.share ?? 1)));
    }
    for (const q of L.cast ?? []) {
      if (q.size <= 0.001) continue;
      const f = m[q.who], look = { uCam: cam.both, uKind: CAST[q.who], uFit: f.fit, uModel: chain(q.frame, scale(q.size)), uSeen: q.seen ?? 1, uTint: q.tint ?? one };
      G.nearness(gl, () => { p.lifeNear.use(common, look); G.draw(gl, f, f.many && 1); });
      life.use(common, light, look); G.draw(gl, f, f.many && 1);
    }
    if (L.giant?.size > 0) {
      const q = L.giant;
      life.use(common, light, { uCam: cam.both, uKind: 6, uFit: m.giant.fit, uModel: chain(q.frame, scale(q.size)), uGlow: q.glow, uSeen: q.seen ?? 1, uTint: one });
      G.draw(gl, m.giant);
    }
    if (L.angler?.seen > 0) {
      const q = L.angler, up = chain(q.frame, move(...sea.hinge), turn(0, (6 - 6 * q.open) * RAD)), lo = chain(q.frame, move(...sea.hinge), turn(0, (-8.6 + 8.6 * q.open) * RAD));
      this.jaws = up;
      const all = (how) => { for (const [k, f, kind] of [['head', up, 7], ['jaw', lo, 7], ['teeth_up', up, 8], ['teeth_lo', lo, 8]]) { how.use(common, light, { uCam: cam.both, uKind: kind, uFit: m[k].fit, uModel: f, uSeen: q.seen, uTint: one }); G.draw(gl, m[k]); } };
      G.nearness(gl, () => all(p.lifeNear)); all(life);
    }
    // the icons, one kind after another: rows of a kind lie next to each other in the buffer
    const lures = (L.lures ?? []).filter((q) => q.glow > 0.002).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
    this.fill(this.lures, lures.map((q) => [...q.at, q.size, ...q.col, q.glow, q.yaw, q.seed, 0, 0]));
    let from = 0;
    for (const k of KINDS) {
      const n = lures.filter((q) => q.kind === k).length;
      if (n) {
        gl.bindVertexArray(m[k].vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.lures.b);
        [0, 1, 2].forEach((i) => gl.vertexAttribPointer(8 + i, 4, gl.FLOAT, false, 48, from * 48 + i * 16));
        p.icon.use(common, { uCam: cam.both, uFit: m[k].fit });
        G.draw(gl, m[k], n);
      }
      from += n;
    }
  }

  thin(s, common, light, cam) {
    const { gl } = this, { p } = this.world, L = s.life;
    if (!L) return;
    const look = { uCam: cam.both, uRight: cam.right, uUp: cam.up }, tall = this.world.H / (2 * cam.h), glows = [...(L.glows ?? [])];
    if (this.sea && this.lures.count) {
      p.thread.use(common, look, { uLong: L.long ?? 16 }); G.draw(gl, this.thread, this.lures.count);
      p.shell.use(common, look); G.draw(gl, this.shell, this.lures.count);
      for (const q of L.lures) {
        if (q.glow <= 0.002) continue;
        glows.push([...q.at, q.size * 7, ...q.col, q.glow * 0.11, 0, 0, 0, 0]);
        if (q.ring > 0) glows.push([...q.at, q.size * 5, ...q.col, 0.9 * (1 - q.ring) ** 2, 1, 0.33 + 0.55 * q.ring, 0.012 + 0.01 * q.ring, 0]);
      }
    }
    if (L.angler?.seen > 0 && L.angler.eyes > 0) for (const x of [-11.6, 11.6]) glows.push([...G.point(L.angler.frame, [x, 10.6, 6.9]), 4.6, 0.55, 0.80, 0.92, L.angler.eyes, 3, 0, 0, 0]);
    if (glows.length) { this.fill(this.glows, glows); p.glow.use(common, look); G.draw(gl, this.sprite, this.glows.count); }
    if (L.jellies?.length) { this.fill(this.jellies, L.jellies.map((q) => [...q.at, q.size, ...q.col, q.seed, ...q.lean, q.rate, q.glow])); p.jelly.use(common, look); G.draw(gl, this.jelly, this.jellies.count); }
    if (L.swarm?.on > 0) {
      const q = L.swarm;
      p.swarm.use(look, { uTime: s.time, uAspect: cam.aspect, uGather: q.gather, uForm: q.form, uSpark: q.on, uTrail: q.trail, uFat: q.fat ?? 1, uMid: q.mid, uBox: q.box, uRing: q.ring, uMark: q.mark });
      G.draw(gl, this.swarm, Math.round(this.sparks * (q.share ?? 1)));
    }
    if (L.dust?.on > 0) { const q = L.dust; p.dust.use(common, look, { uBox: q.box, uFlow: q.flow, uCol: G.mul(q.col, q.on), uTall: tall, uSize: q.size, uMost: 1, uKind: 0, uMid: cam.eye }); G.draw(gl, this.dust); }
    if (L.bubbles?.on > 0) { const q = L.bubbles; p.dust.use(common, look, { uBox: q.box, uFlow: q.flow, uCol: q.col, uTall: tall, uSize: q.size, uMost: q.on, uKind: 1, uMid: q.at }); G.draw(gl, this.bubbles); }
    if (L.beam?.on > 0) { const q = L.beam; p.beam.use(common, { uCam: cam.both, uModel: q.frame, uAxis: G.unit(G.vector(q.frame, [0, 0, 1])), uCone: q.cone, uCol: G.mul(q.col, q.on) }); G.draw(gl, this.cone); }
  }
}
