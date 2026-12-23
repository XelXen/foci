// Every shader of the page's sea. Light is linear until the last pass, which develops the picture
// with the launch film's own tone curve.

const COMMON = `
#define PI 3.14159265
uniform vec3 uEye;
uniform vec2 uRes;
uniform float uAspect, uTime;
// The light on the right edge of the window: a line, just outside the picture.
uniform vec3 uEdgeCol, uEdgeAt, uEdgeUp;
uniform float uEdgeLen, uEdgeReach;
// Air above, water below, and where on the screen one turns into the other (-1..2).
uniform float uDip;
uniform vec3 uAir, uAirExt;
uniform vec3 uSea, uSeaHigh, uSeaLow, uSeaExt;
uniform vec2 uHaze;
uniform vec4 uShaft;                                // light falling in from above: colour, and where along the top
uniform vec2 uLens;                                 // 1/distance in focus, how open the lens is
uniform sampler2D uWave;
uniform float uCaust;

float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
uniform highp sampler3D uNoise;                     // the same numbers, ready made
float cloud(vec3 p){ vec3 i=floor(p), f=fract(p); return textureLod(uNoise,(i+f*f*(3.-2.*f)+16.5)/32.,0.).r; }
float noise(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  vec2 e=vec2(0.,1.);
  return mix(mix(mix(hash3(i),hash3(i+e.yxx),f.x),mix(hash3(i+e.xyx),hash3(i+e.yyx),f.x),f.y),
             mix(mix(hash3(i+e.xxy),hash3(i+e.yxy),f.x),mix(hash3(i+e.xyy),hash3(i+e.yyy),f.x),f.y),f.z);
}
float lapping(float x){ return .010*sin(x*7.+uTime*1.7)+.006*sin(x*17.-uTime*2.3)+.003*sin(x*41.+uTime*3.1); }
float wet(vec2 s){
  if(uDip<-.5) return 0.;
  if(uDip>1.5) return 1.;
  float l=uDip+lapping(s.x*uAspect);
  return 1.-smoothstep(l-.0015,l+.0015,s.y);
}
vec3 hanging(vec2 s, float w){                      // edge light caught by the air or the water
  float q=(1.-s.x)*uAspect;
  return uEdgeCol*mix(uHaze.x,uHaze.y,w)*(.62*exp(-q*2.3)+.38*exp(-q*.80))*(1.-.35*pow(abs(s.y*2.-1.),2.));
}
vec3 falling(vec2 s){                               // shafts of light from the surface
  if(uShaft.x+uShaft.y+uShaft.z<=0.) return vec3(0.);
  vec2 q=vec2((s.x-uShaft.w)*uAspect,1.55-s.y);
  float a=atan(q.x,q.y), r=length(q);
  float n=noise(vec3(a*11.,uTime*.10,1.7))*.6+noise(vec3(a*27.,uTime*.17,8.3))*.4;
  return uShaft.rgb*(.22+1.5*smoothstep(.38,.80,n))*exp(-r*1.25)*exp(-a*a*1.3);
}
vec3 water(float y){ return mix(mix(uSea,uSeaHigh,smoothstep(-.05,.9,y)),uSeaLow,smoothstep(.05,-.8,y)); }
vec3 beyond(vec2 s, vec3 dir, float w){             // what there is when there is nothing
  return (w>0.?water(dir.y)+falling(s):uAir)+hanging(s,w);
}
uniform sampler2D uOpen;                            // the open water, drawn small before everything else
vec3 behind(vec2 s, float w){ return mix(w<1.?uAir+hanging(s,0.):vec3(0.),textureLod(uOpen,s,0.).rgb,w); }
float blur(float d){ return clamp(abs(1./d-uLens.x)*uLens.y,0.,1.); }
float caustics(vec3 P){                             // the net of light that ripples throw on whatever is below
  vec2 p=P.xz+P.y*vec2(.28,-.19);
  float a=texture(uWave,p*.085+uTime*vec2(.011,.006)).z, b=texture(uWave,p.yx*.097-uTime*vec2(.008,.012)+.37).z;
  return mix(1.,.35+3.2*pow(clamp(1.-abs(a-b)*.85,0.,1.),7.),uCaust);
}
vec3 through(vec3 c, vec3 P){                       // and what is left of a colour after coming through it
  vec2 s=gl_FragCoord.xy/uRes;
  float w=wet(s), d=length(P-uEye);
  vec3 T=exp(-mix(uAirExt,uSeaExt,w)*d);
  return c*T+behind(s,w)*(1.-T);
}
float ggx(float nh, float a){ float k=nh*nh*(a*a-1.)+1.; return a*a/(PI*k*k); }
`;

const UNPACK = `
vec3 unocta(vec2 e){ vec3 v=vec3(e,1.-abs(e.x)-abs(e.y)); if(v.z<0.) v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.); return normalize(v); }
`;

// ── the submarine ─────────────────────────────────────────────────────────────
export const SUB_VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec2 aN; layout(location=2) in vec2 aM; layout(location=3) in vec4 aC;
layout(location=4) in vec4 aS0; layout(location=5) in vec4 aS1; layout(location=6) in vec3 aS2;
uniform mat4 uPart[12]; uniform mat4 uCam; uniform vec4 uFit; uniform float uMirror;
out vec3 vP, vN, vO; out vec4 vS0, vS1; out vec3 vK; flat out ivec2 vM;
${UNPACK}
void main(){
  int part=int(aP.w*32.+.5);
  vec3 p=aP.xyz*uFit.w+uFit.xyz;
  mat4 M=uPart[part];
  vec4 w=M*vec4(p,1.);
  vP=w.xyz; vN=mat3(M)*unocta(aN+aS2.yz/254.); vO=p; vM=ivec2(int(aM.y*255.+.5),part);
  vS0=aS0*1.6; vS1=aS1*1.6; vK=vec3(aS2.x*1.6,aM.x,aC.a);
  if(uMirror!=0.) w.y=-w.y;
  gl_Position=uCam*w;
}`;

const LIGHT = `
uniform mat3 uInv;
uniform vec3 uTop, uSide, uFloor;
uniform vec3 uKeyDir, uKeyCol;
uniform vec3 uRingAt, uRingCol, uRingDir;
uniform vec4 uPt[3]; uniform vec3 uPtCol[3];
vec3 around(vec3 n){ return mix(mix(uFloor,uSide,smoothstep(-1.,.05,n.y)),uTop,smoothstep(-.05,1.,n.y)); }
vec3 mirrored(vec3 r, float rough){                 // what a shiny thing sees when it looks away from us
  float k=smoothstep(.72-.3*rough,.995,dot(r,uKeyDir));
  return around(r)*(.55+.9*smoothstep(-.1,.7,r.y))+uKeyCol*k*(2.4-1.8*rough);
}
struct Skin { vec3 base; float metal, rough, coat; };
vec3 lit(vec3 P, vec3 N, vec3 V, Skin m, float ao, float openE, float openK, float openR){
  float nv=max(dot(N,V),.03);
  vec3 F0=mix(vec3(.04),m.base,m.metal), dif=m.base*(1.-m.metal);
  vec3 R=reflect(-V,N);
  // the edge: a line, so its shine is a line
  vec3 L0=uEdgeAt-P, Lp=L0-uEdgeUp*dot(L0,uEdgeUp);
  float d=length(Lp); vec3 l=Lp/d;
  vec3 E=uEdgeCol*(uEdgeReach/(uEdgeReach+d*d));
  float nl=dot(N,l);
  vec3 c=dif*E*max(nl*.93+.07,0.)*openE;
  float s=clamp(d*d*dot(R,uEdgeUp)/max(dot(R,Lp),.05),-uEdgeLen,uEdgeLen);
  vec3 L=normalize(Lp+uEdgeUp*s), H=normalize(L+V);
  float nh=max(dot(N,H),0.), lh=max(dot(L,H),0.), fr=pow(1.-lh,5.), up=smoothstep(-.05,.2,dot(N,L));
  float a=m.rough*m.rough;
  c+=E*openE*up*(F0+(1.-F0)*fr)*ggx(nh,max(a,.02))*.55;
  c+=E*openE*up*m.coat*(.045+.955*fr)*ggx(nh,.028)*.30;
  // the moon, or the sun
  float kl=max(dot(N,uKeyDir),0.); vec3 Hk=normalize(uKeyDir+V); float nk=max(dot(N,Hk),0.);
  c+=uKeyCol*openK*(uCaust>0.?caustics(P):1.)*(dif*kl+(F0*ggx(nk,max(a,.03))+m.coat*.045*ggx(nk,.02))*.25*smoothstep(0.,.1,kl));
  // everything else around
  vec3 Fv=F0+(max(vec3(1.-m.rough),F0)-F0)*pow(1.-nv,5.);
  c+=dif*around(N)*ao;
  c+=(Fv+m.coat*(.04+.7*pow(1.-nv,5.)))*mirrored(R,m.rough)*mix(ao,1.,.25)*openR;
  // its own eye, on the brass round the porthole
  vec3 q=uRingAt-P; float d2=dot(q,q); q/=sqrt(d2);
  float front=smoothstep(-.35,.35,dot(-q,uRingDir));
  vec3 Hq=normalize(q+V);
  c+=uRingCol*front/(d2+.06)*(dif*max(dot(N,q),0.)+F0*(.25*max(dot(N,q),0.)+ggx(max(dot(N,Hq),0.),.30)*.35)*step(0.,dot(N,q)));
  for(int i=0;i<3;i++){
    if(uPt[i].w<=0.) continue;
    vec3 p=uPt[i].xyz-P; float e2=dot(p,p); p/=sqrt(e2);
    float n=dot(N,p); vec3 Hp=normalize(p+V);
    c+=uPtCol[i]*uPt[i].w/(e2+.3)*(dif*max(n*.9+.1,0.)*mix(ao,1.,.4)+(F0*ggx(max(dot(N,Hp),0.),max(a,.12))+m.coat*.05*ggx(max(dot(N,Hp),0.),.06))*.3*smoothstep(0.,.1,n));
  }
  return c;
}`;

export const SUB_FS = `
in vec3 vP, vN, vO; in vec4 vS0, vS1; in vec3 vK; flat in ivec2 vM;
uniform float uMirror, uBulb, uLevel, uCharge;
uniform vec3 uCap;
out vec4 oC;
${COMMON}${LIGHT}
float open(vec3 w){
  vec3 d=uInv*w;
  return clamp(vS0.x+vS0.y*d.y+vS0.z*d.z+vS0.w*d.x+vS1.x*d.x*d.y+vS1.y*d.y*d.z+vS1.z*(3.*d.z*d.z-1.)+vS1.w*d.x*d.z+vK.x*(d.x*d.x-d.y*d.y),0.,1.);
}
void main(){
  if(uMirror*vP.y<0.) discard;
  vec3 N=normalize(vN), V=normalize(uEye-vP);
  if(uMirror!=0.) V=normalize(vec3(uEye.x,-uEye.y,uEye.z)-vP);
  if(!gl_FrontFacing) N=-N;
  if(uMirror!=0. && !gl_FrontFacing) N=-N;
  Skin m; m.coat=0.; m.metal=0.; m.rough=.4;
  int id=vM.x;
  float ao=vK.y;
  if(id==0){                                          // the hull: two paints, a brass line between them, plate seams
    vec3 o=vO;                                        // nose +z, up +y
    float g=cloud(o*3.2)*.6+cloud(o*7.7)*.4;
    float d=o.y-(.16*o.z*o.z-.36), w=fwidth(d)*.8+1e-4;
    float up=smoothstep(-w,w,d), line=1.-smoothstep(.014-w,.014+w,abs(d));
    float sm=min(abs(o.z+.46),abs(o.z-.50)), sw=fwidth(o.z)+1e-4;
    float seam=(1.-smoothstep(.004,.009+sw,sm))*min(1.,.012/sw);
    m.base=mix(vec3(.0116,.0529,.0844),vec3(.863,.807,.716),up);
    m.base=mix(m.base,vec3(.024,.023,.021),seam*.75);
    m.base=mix(m.base,vec3(.262,.226,.168),smoothstep(.55,.95,g)*.22);
    m.base=mix(m.base,vec3(.54,.283,.045),line);
    m.metal=line; m.rough=mix(.24,.44,g); m.coat=.8*(1.-line);
  } else if(id==1){ m.base=vec3(.815,.76,.65); m.rough=.30; m.coat=.7; }
  else if(id==2||id==6){                              // old brass
    float g=cloud(vO*9.)*.6+cloud(vO*23.)*.4;
    m.base=mix(vec3(.694,.361,.069),vec3(.205,.091,.016),smoothstep(.45,.9,g)*.55);
    m.metal=1.; m.rough=mix(.26,.46,smoothstep(.3,.8,g));
    if(id==6){                                        // the capsule's caps are knurled
      float z=abs(vO.y); if(z>.655&&z<.79){ float k=atan(vO.x,vO.z)*40.; float c=sin(k); N=normalize(N+.55*sign(c)*smoothstep(.55,1.,abs(c))*normalize(cross(N,vec3(0.,0.,1.))+1e-4)); ao*=.55+.45*smoothstep(-.2,.3,c); }
    }
  } else if(id==3){ m.base=vec3(.006,.008,.010); m.rough=.5; }
  else if(id==4){ m.base=vec3(.72,.65,.52); m.rough=.34; m.coat=.6; }
  vec3 c;
  if(id==5) c=mix(vec3(1.,.21,.02),vec3(1.,.60,.26),min(1.,uBulb*1.5))*uBulb*9.;
  else if(id==7){ float on=smoothstep(-.012,.012,uLevel-vK.z); c=mix(uCap,vec3(1.),.30)*on*3.2*uCharge+vec3(.03)*around(N); }
  else if(id==8){ float f=1.-abs(dot(N,V)); c=mix(uCap,vec3(1.),.55*f)*(1.2+7.*pow(f,1.2)+3.*abs(N.x))*uCharge; }
  else c=lit(vP,N,V,m,ao,open(normalize(uEdgeAt-uEdgeUp*dot(uEdgeAt-vP,uEdgeUp)-vP)),open(uKeyDir),mix(.35,1.,open(reflect(-V,N))));
  oC=vec4(through(min(c,vec3(40.)),vP),blur(length(vP-uEye)));
}`;

// ── its eye: a dark ball with the foci ring alight on it ──────────────────────
export const BALL_VS = `
layout(location=0) in vec3 aP;
uniform mat4 uModel, uCam; uniform float uMirror;
out vec3 vP, vO;
void main(){ vO=aP; vec4 w=uModel*vec4(aP,1.); vP=w.xyz; if(uMirror!=0.) w.y=-w.y; gl_Position=uCam*w; }`;

export const IRIS_FS = `
in vec3 vP, vO;
uniform vec3 uGaze, uGazeUp; uniform vec4 uIris; uniform vec3 uTint, uDeep; uniform float uMirror;
uniform mat4 uModel;
out vec4 oC;
${COMMON}${LIGHT}
void main(){
  if(uMirror*vP.y<0.) discard;
  vec3 n=normalize(vO);
  float th=acos(clamp(dot(n,uGaze),-1.,1.))/uIris.y;
  const float r0=.3054, r1=.5585;
  float w=fwidth(th)*.8+.004;
  float ring=smoothstep(r0-w,r0+w,th)*(1.-smoothstep(r1-w,r1+w,th));
  vec3 side=cross(uGazeUp,uGaze);
  float ang=fract(atan(dot(n,side),dot(n,uGazeUp))/(2.*PI)+1.);
  float on=uIris.z>.999?1.:1.-smoothstep(uIris.z-.004,uIris.z+.004,ang);
  float lit_=ring*mix(.07,1.,on);
  float halo=exp(-pow((th-.432)/.17,2.))*.055*(1.-ring);
  float q=clamp((th-r0)/(r1-r0),0.,1.);
  vec3 core=mix(mix(uTint,uDeep,q),vec3(1.),ring*(1.-q));
  vec3 c=core*(lit_+halo)*uIris.x*3.2;
  vec3 N=normalize(mat3(uModel)*n), V=normalize(uEye-vP);
  Skin m; m.base=vec3(.0012,.0021,.003); m.metal=0.; m.rough=.14; m.coat=1.;
  c+=lit(vP,N,V,m,1.,.6,.5,.25);
  oC=vec4(through(c,vP),blur(length(vP-uEye)));
}`;

export const DOME_FS = `
in vec3 vP, vO;
uniform mat4 uModel; uniform float uMirror;
out vec4 oC;
${COMMON}${LIGHT}
void main(){
  if(vO.z<.47 || uMirror*vP.y<0.) discard;
  vec3 N=normalize(mat3(uModel)*vO), V=normalize(uEye-vP);
  float f=.035+.965*pow(1.-max(dot(N,V),0.),5.);
  Skin m; m.base=vec3(0.); m.metal=0.; m.rough=.05; m.coat=1.;
  vec3 c=lit(vP,N,V,m,1.,.75,1.,1.);
  float edge=smoothstep(.47,.60,vO.z);
  oC=vec4(through(c,vP)*edge*.9,f*.5*edge);
}`;

// ── the capsule's glass and what drifts in it ─────────────────────────────────
export const VIAL_FS = `
in vec3 vP, vO;
uniform mat4 uModel; uniform vec3 uCap; uniform float uCharge, uInside, uMirror;
out vec4 oC;
${COMMON}${LIGHT}
void main(){
  if(uMirror*vP.y<0.) discard;
  vec3 N=normalize(mat3(uModel)*vec3(vO.x,0.,vO.z)), V=normalize(uEye-vP);
  float nv=abs(dot(N,V));
  if(uInside>.5){
    float t=vO.y*5.2+uTime*1.1, a=atan(vO.x,vO.z);
    float w=0.;
    for(int i=0;i<4;i++){ float k=float(i); w+=pow(.5+.5*sin(a*(2.+k)+t*(1.+k*.35)*(mod(k,2.)*2.-1.)+3.*cloud(vec3(vO.y*3.,k*7.,uTime*.35))*2.),14.); }
    float ends=smoothstep(1.,.62,abs(vO.y));
    float speck=pow(cloud(vec3(a*9.,vO.y*22.+uTime*.6,uTime*.5)),16.)*9.;
    vec3 c=mix(uCap,vec3(1.),.10)*(w*.34+speck*.7+.10)*ends*uCharge*(.35+.65*nv);
    oC=vec4(c,0.);
  } else {
    if(dot(N,V)<0.) discard;                          // its far side would mirror the bright water
    Skin m; m.base=vec3(0.); m.metal=0.; m.rough=.06; m.coat=1.;
    vec3 c=lit(vP,N,V,m,1.,.9,1.,1.)+uCap*uCharge*.22*pow(1.-nv,2.2);
    oC=vec4(through(c,vP),.25*pow(1.-nv,3.));
  }
}`;

// ── sky and open water ────────────────────────────────────────────────────────
export const FULL_VS = `
out vec2 vS;
void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vS=p*.5+.5; gl_Position=vec4(p,1.,1.); }`;

const NIGHT = `
uniform float uStars, uDawn;
vec3 night(vec3 d, float w){                        // a clear night over the sea
  float h=max(d.y,0.);
  vec3 c=mix(vec3(.0042,.0120,.0225),vec3(.0016,.0040,.0125),smoothstep(0.,.45,h));
  float n=cloud(vec3(d.x*2.4,h*5.2,d.z*1.6)+4.)*.6+cloud(vec3(d.x*6.1,h*11.,d.z*4.)+9.)*.4;
  c+=vec3(.0045,.0065,.0210)*smoothstep(.42,.85,n)*smoothstep(.04,.30,h)*smoothstep(.5,-.5,d.x);
  return c;
}
float stars(vec3 d){
  float o=0.;
  for(int k=0;k<2;k++){
    float s=k==0?34.:71.;
    vec2 p=vec2(atan(d.x,-d.z)*s,d.y*s*1.15), i=floor(p), f=fract(p)-.5;
    float r=hash(i+float(k)*31.), b=pow(hash(i+7.3),k==0?7.:13.);
    vec2 at=(vec2(hash(i+1.7),hash(i+5.1))-.5)*.72;
    float w=fwidth(p.x)*.95+.012, q=length(f-at);
    float tw=.72+.28*sin(uTime*(1.2+3.*r)+r*40.);
    o+=b*tw*exp(-q*q/(w*w))*step(.32,r);
  }
  return o;
}`;

export const FAR_FS = `
in vec2 vS;
uniform vec3 uRayX, uRayY, uRayZ;
uniform float uUnder;
out vec4 oC;
${COMMON}${NIGHT}
void main(){                                          // the night, or the open water. There's nothing sharp in it, so it's drawn small
  vec2 q=vS*2.-1.;
  vec3 d=normalize(uRayZ+uRayX*q.x+uRayY*q.y), c=beyond(vS,d,uUnder);
  if(uUnder<1.&&uStars>0.) c+=night(d,0.)*uStars;
  oC=vec4(c,1.);
}`;

export const SKY_FS = `
in vec2 vS;
uniform vec3 uRayX, uRayY, uRayZ;
uniform sampler2D uNight;
out vec4 oC;
${COMMON}${NIGHT}
void main(){                                          // and here they are, shown large, with what is sharp: the stars, and the waterline
  float w=wet(vS);
  vec3 c=vec3(0.);
  if(w<1.){
    c=texture(uNight,vS).rgb;
    if(uStars>0.){ vec2 q=vS*2.-1.; vec3 d=normalize(uRayZ+uRayX*q.x+uRayY*q.y); c+=vec3(.85,.93,1.)*stars(d)*uStars*1.6*smoothstep(.0,.12,d.y); }
  }
  if(w>0.) c=mix(c,texture(uOpen,vS).rgb,w);
  float n=(hash(gl_FragCoord.xy)-.5)*.0006;
  oC=vec4(max(c+n,0.),blur(mix(300.,60.,w)));
}`;

export const WAVE_FS = `
in vec2 vS; out vec4 oC;
float h1(float n){ return fract(sin(n)*43758.5453); }
void main(){                                          // a tile of ripples: slopes in x and y
  vec2 s=vec2(0.); float z=0.;
  for(int i=0;i<44;i++){
    float k=float(i), f=2.+floor(h1(k*1.37)*h1(k*2.1)*26.);
    float a=h1(k*7.7)*6.2832; vec2 d=floor(vec2(cos(a),sin(a))*f+.5);
    float m=length(d); if(m<1.) continue;
    float amp=pow(m,-1.55), ph=6.2832*(dot(d,vS)+h1(k*3.3));
    s+=d*amp*cos(ph); z+=amp*sin(ph);
  }
  oC=vec4(s*.30,z,1.);
}`;

export const SEA_VS = `
layout(location=0) in vec2 aP;
uniform mat4 uCam; uniform vec3 uEye;
out vec3 vP;
void main(){                                          // a disc round the camera, finer near it
  float r=aP.x*aP.x*aP.x*180.+aP.x*3.;
  vP=vec3(uEye.x+cos(aP.y)*r,0.,uEye.z+sin(aP.y)*r);
  gl_Position=uCam*vec4(vP,1.);
}`;

export const SEA_FS = `
in vec3 vP;
uniform sampler2D uDouble;
uniform float uCalm, uShade;
out vec4 oC;
${COMMON}${NIGHT}
uniform vec3 uKeyDir, uKeyCol, uTop;
vec2 slope(vec2 p, float d){
  vec2 s=texture(uWave,p*.050+uTime*vec2(.0060,.0034)).xy*1.0;
  s+=texture(uWave,p.yx*.137-uTime*vec2(.0125,.0092)).yx*.75;
  s+=texture(uWave,p*.41+uTime*vec2(-.026,.031)).xy*.45;
  return s*uCalm;
}
void main(){
  vec2 sc=gl_FragCoord.xy/uRes;
  float w=wet(sc), d=length(vP-uEye);
  if((w<.5)!=(uEye.y>0.)) discard;                    // the lens is half in the water: this half looks past the surface
  vec3 V=(uEye-vP)/d;
  vec2 s=slope(vP.xz,d);
  if(w<.5){                                           // from above
    vec3 N=normalize(vec3(-s.x,1.,-s.y));
    float f=.02+.98*pow(1.-max(dot(N,V),0.),5.);
    f=mix(f,.62,smoothstep(20.,120.,d)*.4);
    vec3 R=reflect(-V,N); R.y=abs(R.y)+.01; R=normalize(R);
    vec3 sky=(night(R,0.)*1.1+vec3(.8,.9,1.)*stars(R)*.10)*uStars;
    // the submarine, upside down and pulled long by the ripples
    float near=clamp(9./d,.15,1.6);
    vec3 dbl=vec3(0.); float sum=0.;
    for(int i=0;i<5;i++){
      float k=float(i)-2.;
      vec2 t=texture(uWave,vP.xz*.90+vec2(k*.13,k*.07)+uTime*vec2(.03,-.02)*(1.+.2*k)).xy*uCalm;
      vec2 o=vec2((s.x+t.x*.7)*.050,(s.y+t.y)*.17+k*.011)*near;
      float g=exp(-k*k*.28);
      dbl+=texture(uDouble,clamp(sc+o,vec2(.001),vec2(.999))).rgb*g; sum+=g;
    }
    dbl/=sum;
    // the edge light, broken up along the right
    vec3 L0=uEdgeAt-vP; vec3 Lp=vec3(L0.x,0.,L0.z); float dl=length(Lp);
    float t=clamp(dl*R.y/max(dot(R.xz,Lp.xz)/dl,.03),0.,uEdgeLen);
    vec3 L=normalize(vec3(Lp.x,t,Lp.z)), H=normalize(L+V);
    float sp=ggx(max(dot(N,H),0.),.075)*.020;
    vec3 c=sky*f+dbl*f*1.55+uEdgeCol*(uEdgeReach/(uEdgeReach+dl*dl))*(sp+.012*max(L.x,0.));
    vec3 Hk=normalize(uKeyDir+V); c+=uKeyCol*ggx(max(dot(N,Hk),0.),.05)*.03;
    c+=vec3(.0010,.0050,.0075)*(1.-f);
    c*=1.-uShade*exp(-dot(vP.xz,vP.xz)*.55)*.75;
    oC=vec4(through(c,vP),blur(d));
  } else {                                            // from below: a bright hole overhead, a mirror further out
    vec3 N=normalize(vec3(s.x*1.6,-1.,s.y*1.6)), D=reflect(-V,N);
    float cosi=max(dot(N,V),0.);
    vec3 dbl=texture(uDouble,clamp(sc+vec2(s.x*.06,s.y*.10)*clamp(9./d,.15,1.6),vec2(.001),vec2(.999))).rgb;
    float win=smoothstep(.60,.76,cosi);
    vec3 c=mix((behind(sc,1.)-water(-V.y)+water(-abs(D.y)))*(1.+s.y*.8)+dbl*.7,uTop*1.6+uSeaHigh+vec3(.004,.010,.020)*uStars,win);
    c+=uEdgeCol*.05*pow(max(dot(reflect(-V,N),normalize(uEdgeAt-vP)),0.),8.);
    oC=vec4(through(c,vP),blur(d));
  }
}`;

// ── the picture ───────────────────────────────────────────────────────────────
export const HALF_FS = `
in vec2 vS; uniform sampler2D uMap; uniform vec2 uPx; out vec4 oC;
void main(){                                          // half the size; a hot dot must not flicker, a sharp thing must not leak into a soft one
  vec4 s=vec4(0.); float n=0.;
  for(int i=0;i<4;i++){
    vec4 c=max(texture(uMap,vS+vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)*uPx*.5),0.);
    float w=1./(1.+max(c.r,max(c.g,c.b))*.35); s+=c*w; n+=w;
  }
  oC=vec4(min(s.rgb/n,vec3(40.)),s.a/n);
}`;
export const SOFT_FS = `
in vec2 vS; uniform sampler2D uMap; uniform vec2 uPx; uniform float uWide; out vec4 oC;
void main(){                                          // every light becomes the disc the lens makes of it
  vec4 c=texture(uMap,vS);
  vec3 sum=c.rgb; float n=1., own=c.a*uWide;
  for(int i=1;i<30;i++){
    float k=float(i), r=sqrt(k/29.)*uWide, a=k*2.39996323;
    vec4 s=texture(uMap,vS+vec2(cos(a),sin(a))*r*uPx);
    float w=smoothstep(r-1.2,r+1.2,s.a*uWide);
    sum+=s.rgb*w; n+=w;
  }
  oC=vec4(sum/n,clamp(max(smoothstep(.6,2.2,own),(n-1.)/9.),0.,1.));
}`;
export const DOWN_FS = `
in vec2 vS; uniform sampler2D uMap; uniform vec2 uPx; out vec4 oC;
vec3 g(vec2 o){ return texture(uMap,vS+o*uPx).rgb; }
void main(){ oC=vec4((g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.))+g(vec2(0.))*4.)/8.,1.); }`;
export const UP_FS = `
in vec2 vS; uniform sampler2D uMap; uniform vec2 uPx; out vec4 oC;
void main(){
  vec3 c=texture(uMap,vS+vec2(-1.,0.)*uPx).rgb+texture(uMap,vS+vec2(1.,0.)*uPx).rgb+texture(uMap,vS+vec2(0.,-1.)*uPx).rgb+texture(uMap,vS+vec2(0.,1.)*uPx).rgb;
  c=c*2.+texture(uMap,vS+vec2(-1.,-1.)*uPx).rgb+texture(uMap,vS+vec2(1.,-1.)*uPx).rgb+texture(uMap,vS+vec2(-1.,1.)*uPx).rgb+texture(uMap,vS+vec2(1.,1.)*uPx).rgb;
  oC=vec4(c/12.,1.);
}`;

export const LAB_FS = `
in vec2 vS; uniform sampler2D uMap, uBloom, uSoft; uniform vec2 uPx; uniform vec4 uLook; uniform float uSeed, uFade, uDip, uAspect, uTime; uniform vec2 uText; out vec4 oC;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 agx(vec3 a, float power, float sat){
  const mat3 I=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
  const mat3 O=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  vec3 x=I*max(a,0.);
  x=clamp((log2(max(x,1e-10))+12.47393)/16.500009,0.,1.);
  vec3 x2=x*x,x4=x2*x2;
  x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
  x=pow(max(x,0.),vec3(power));
  float l=dot(x,vec3(.2126,.7152,.0722));
  return clamp(O*max(l+(x-l)*sat,0.),0.,1.);
}
void main(){
  float line=0.; vec2 at=vS;
  if(uDip>-.1&&uDip<1.1){                             // water climbing up the glass
    float x=vS.x*uAspect, q=vS.y-(uDip+.010*sin(x*7.+uTime*1.7)+.006*sin(x*17.-uTime*2.3)+.003*sin(x*41.+uTime*3.1));
    line=exp(-q*q*26000.)-.8*exp(-(q+.012)*(q+.012)*9000.); at.y-=.05*q*exp(-q*q*900.)*8.*.12;
  }
  vec3 c=texture(uMap,at).rgb;
  // a touch of sharpness back after drawing small and showing large
  vec3 n=texture(uMap,vS+vec2(uPx.x,0.)).rgb+texture(uMap,vS-vec2(uPx.x,0.)).rgb+texture(uMap,vS+vec2(0.,uPx.y)).rgb+texture(uMap,vS-vec2(0.,uPx.y)).rgb;
  vec3 k=c*1.0+(c-n*.25)*uLook.w;
  c=clamp(k,min(c,n*.25)*.6,max(c,n*.25)*1.5+.002);
  vec4 so=texture(uSoft,vS); c=mix(c,so.rgb,so.a);
  vec3 b=texture(uBloom,vS).rgb;
  c=c*(1.-uLook.y*.6)+b*uLook.y;
  c+=b*vec3(1.,.28,.08)*smoothstep(.6,3.,dot(b,vec3(.3333)))*.05;
  vec2 v=(vS-.5)*2.; c/=pow(1.+uLook.z*(v.x*v.x*.75+v.y*v.y*.45),2.);
  c=c*(1.+line*.9)+max(line,0.)*b*.4;
  c*=(1.-uText.x*smoothstep(.62,.08,vS.x))*(1.-uText.y*smoothstep(.62,.14,vS.y));      // calmer where the words are
  vec3 d=agx(c*uLook.x,1.25,1.28);
  float g=0.; vec2 p=gl_FragCoord.xy;
  g=hash(p+uSeed*vec2(37.,17.))+hash(p+uSeed*vec2(11.,53.)+91.7)-1.;
  float l=dot(d,vec3(.2126,.7152,.0722));
  d+=g*(.030*(.35+sqrt(l))*(1.-.6*l));
  oC=vec4(d*uFade,1.);
}`;

export const NEAR_FS = 'void main(){}';
export { COMMON, LIGHT, UNPACK };
