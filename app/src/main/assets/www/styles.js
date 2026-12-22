// Three original cover looks, plus the shaders that show real covers. `side` lines appear in front of you, `title` behind you.
export const STYLES = [
  { name: 'Paper Sun', title: ['Paper', 'Sun'], side: 'side a, first light', font: '400 290px Shrikhand,serif' },
  { name: 'Violet Static', title: ['violet', 'static'], side: 'recorded after midnight', font: '900 290px Hanken,sans-serif' },
  { name: 'Last Tram', title: ['LAST', 'TRAM'], side: 'line 9 / no return', font: '800 320px Hanken,sans-serif' },
];

/** Red channel: big title. Blue: caption label. Green: caption text. */
export function drawTitle(g, s, n) {
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  g.fillStyle = '#f00'; g.textBaseline = 'alphabetic'; g.font = s.font;
  const width = Math.max(...s.title.map(t => g.measureText(t).width));
  const k = (n * 0.88) / width, px = parseFloat(s.font.match(/(\d+)px/)[1]);
  g.save(); g.scale(k, 1);
  s.title.forEach((t, i) => g.fillText(t, (n * 0.06) / k, n * 0.08 + px * 0.78 + i * px * 0.92));
  g.restore();
  g.font = '650 40px Hanken,sans-serif';
  g.fillStyle = '#00f'; g.fillRect(n * 0.06, n * 0.895, g.measureText(s.side).width + 36, 68);
  g.fillStyle = '#0f0';
  g.fillText(s.side, n * 0.06 + 18, n * 0.895 + 47);
}

export const STYLE_GLSL = `
// 0: warm screen print. Ink dots for you, slow sunburst behind.
vec3 paperSun(vec2 q, vec3 ink, float side){
  vec3 paper=vec3(.95,.90,.78), coral=vec3(.93,.42,.30), teal=vec3(.05,.27,.30);
  vec2 c=q-vec2(0.,.08); float a=atan(c.y,c.x)+uTime*.05, r=length(c);
  a+=uBeat*.045; float ray=smoothstep(-.06,.06,sin(a*18.));
  vec3 bg=mix(paper,mix(coral,vec3(.97,.70,.36),smoothstep(.2,.9,r)),ray*smoothstep(.16,.2,r));
  bg=mix(bg,coral,1.-smoothstep(.29,.295,r/(1.+.07*uBeat)));
  bg=mix(bg,teal,ink.r);
  float m=person(vS), l=luma(cam(vS));
  l=smoothstep(.08,.85,l);
  float cells=70.; mat2 R=mat2(.866,.5,-.5,.866);
  vec2 g=fract(R*q*cells)-.5; float dotR=sqrt(1.-l)*.74;
  float aa=cells/side*1.2;
  float d=1.-smoothstep(dotR-aa,dotR+aa,length(g));
  vec3 me=mix(paper,teal,d);
  me=mix(me,coral,.35*smoothstep(.25,.55,l)*(1.-smoothstep(.55,.8,l)));
  float mOff=person(vS+vec2(5.,-3.)*uTexel);     // slightly misprinted edge
  vec3 c0=mix(bg,coral*.8,mOff*(1.-m)); c0=mix(c0,me,m);
  c0=mix(mix(c0,teal,ink.b),paper,ink.g);
  return c0-(hash(floor(vS*uRes))-.5)*.07;
}
// 1: tape-warped duotone with rings pulsing out from you.
vec3 violetStatic(vec2 q, vec3 ink, float side){
  float row=floor(q.y*90.), jump=step(.965,hash(vec2(row,floor(uTime*9.))));
  float slip=(sin(q.y*9.+uTime*1.7)*2.5+jump*26.)*uTexel.x;
  vec2 s=vS+vec2(slip,0.);
  float m=person(s), r=length(q-vec2(0.,-.02));
  vec3 night=vec3(.10,.03,.22), violet=vec3(.42,.16,.78), pink=vec3(.98,.42,.66), pale=vec3(1.,.93,.74);
  float ring=.5+.5*sin(r*46.-uTime*2.4);
  vec3 bg=mix(night,violet,smoothstep(.35,.65,ring)*(1.-r*.75)*(1.+uBeat));
  bg=mix(bg,pink,ink.r*.92);
  float l=smoothstep(.05,.9,luma(cam(s)));
  float lr=smoothstep(.05,.9,luma(cam(s+vec2(6.*uTexel.x,0.))));
  vec3 me=mix(night,violet,smoothstep(0.,.35,l));
  me=mix(me,pink,smoothstep(.3,.65,lr)); me=mix(me,pale,smoothstep(.65,.95,l));
  float e=0.; for(int i=0;i<8;i++){ float a=float(i)*.785; e+=person(s+vec2(cos(a),sin(a))*9.*uTexel); }
  vec3 c=mix(bg,pale,(1.-m)*smoothstep(0.,1.,e/8.)*.9);
  c=mix(c,me,m); c=mix(mix(c,night,ink.b),pale,ink.g);
  return c*(.93+.07*sin(vS.y*uRes.y*1.6))+(hash(vS*uRes+uTime)-.5)*.09;
}
// 2: contour lines over a dark street of passing window lights.
vec3 lastTram(vec2 q, vec3 ink, float side){
  vec3 ink0=vec3(.02,.06,.08), glass=vec3(.05,.24,.28), lime=vec3(.80,.98,.42), amber=vec3(1.,.62,.22);
  vec3 bg=mix(ink0,glass,smoothstep(.6,-.5,q.y));
  for(int i=0;i<3;i++){
    float f=float(i), sp=.18+.14*f, w=5.-f; vec2 p=vec2(q.x*w+uTime*sp*w,q.y*w*1.7+f*.5);
    vec2 id=floor(p), g=abs(fract(p)-.5); float on=step(.62,hash(id+f*7.));
    float win=(1.-smoothstep(.26,.34+.05*f,g.x))*(1.-smoothstep(.16,.24+.05*f,g.y));
    bg+=mix(amber,lime*.7,hash(id+3.))*win*on*(.16+.10*f)*(1.+1.8*uBeat)*smoothstep(.55,.0,abs(q.y+.05));
  }
  bg=mix(bg,lime,ink.r);
  float m=person(vS);
  vec2 t=2.5*uTexel;
  float l=(luma(cam(vS))*2.+luma(cam(vS+vec2(t.x,0.)))+luma(cam(vS-vec2(t.x,0.)))+luma(cam(vS+vec2(0.,t.y)))+luma(cam(vS-vec2(0.,t.y))))/6.;
  float k=l*9.-uTime*.12, line=abs(fract(k)-.5), fw=max(fwidth(k),.02);
  vec3 me=mix(ink0,glass*1.7,smoothstep(.05,.8,l));
  me=mix(me,amber*.8,smoothstep(.62,.95,l)*.55);
  me=mix(me,lime,(1.-smoothstep(.0,fw*1.6+.03,line))*.95*(1.-smoothstep(.5,1.6,fw)));
  vec3 c=mix(bg,me,m);
  float edge=smoothstep(.05,.5,m)*(1.-smoothstep(.5,.95,m)); c=mix(c,lime,edge);
  return mix(mix(c,ink0,ink.b),vec3(.93,.96,.86),ink.g);
}
// 3: a picture you added. You stand in front, treated the way the cover itself is made.
float tone(vec2 s){ return clamp((luma(cam(s))-uLevels.x)/max(uLevels.y-uLevels.x,.1),0.,1.); }
vec3 ramp(float l, float w){
  vec3 c=uRamp[0];
  for(int i=1;i<6;i++){ if(i>=uCount) break; c=mix(c,uRamp[i],smoothstep(uStops[i-1]-w,uStops[i-1]+w,l)); }
  return c;
}
vec2 C; // the spot of the camera picture shown here, once you are framed inside the cover
// Taking the place of the person on the cover: skin, hair and clothes each borrow from their own.
vec4 strip(float row, float t){ return texture(uStrips,vec2(mix(.5,63.5,t)/64.,(row+.5)/4.)); }
vec2 tint(vec3 c){ float l=luma(c)+.08; return vec2(c.r-c.g,c.g-c.b)/l; }
vec3 inTheirPlace(float side){
  vec2 t=uTexel*max(1.,side/420.)/uView.z;
  vec3 c=cam(C), n=cam(C+vec2(t.x,0.)*1.5), e=cam(C-vec2(t.x,0.)*1.5), d=cam(C+vec2(0.,t.y)*1.5), u=cam(C-vec2(0.,t.y)*1.5);
  vec3 calm=(c+n+e+d+u)/5.; vec2 far=t*7.;
  float wide=luma(cam(C+far)+cam(C-far)+cam(C+vec2(far.x,-far.y))+cam(C-vec2(far.x,-far.y)))*.25;
  float L=luma(uYou), l=luma(calm), sharp=luma(c)-l;
  // Where this spot is on your face, in face widths from between your eyes.
  vec2 p=C*uRes-uFace.xy; float cs=cos(uFace.w), sn=sin(uFace.w); p=vec2(p.x*cs+p.y*sn,p.y*cs-p.x*sn)/uFace.z;
  float inFace=uFaceOn*(1.-smoothstep(.85,1.15,length(vec2(p.x/.42,(p.y-.17)/mix(.50,.56,step(.17,p.y))))));
  // Beside or below the face only a close match counts, or warm clothes turn into skin.
  float strict=uFaceOn*smoothstep(.62,.95,length(p-vec2(0.,.15)));
  float alike=(1.-smoothstep(mix(.28,.16,strict),mix(.50,.30,strict),distance(tint(calm),tint(uYou))))*smoothstep(mix(.28,.42,strict),mix(.46,.62,strict),l/L);
  // A hand fills an area. A thin fold or seam that happens to look like skin does not.
  vec2 span=t*14.; vec3 area=(cam(C+vec2(span.x,0.))+cam(C-vec2(span.x,0.))+cam(C+vec2(0.,span.y))+cam(C-vec2(0.,span.y)))*.2+calm*.2;
  alike*=mix(1.,1.-smoothstep(.16,.28,distance(tint(area),tint(uYou))),strict);
  // Fair and brown hair is close to skin in colour, so around the head go by position instead.
  float crown=uFaceOn*(1.-smoothstep(1.0,1.2,length(vec2(p.x/.98,(p.y+.12)/.95))))*(1.-smoothstep(.30,.48,p.y));
  float skin=max(inFace*smoothstep(.20,.36,l/L),alike*(1.-crown)), below=mix(1.,smoothstep(.52,.74,p.y),uFaceOn);
  // Your own colours, brought into the cover's light.
  vec3 own=calm+sharp; own=clamp(own*clamp(.62/max(L,.05),1.,1.7),0.,1.); own=mix(own,smoothstep(0.,1.,own),.45)*uCast;
  float lift=(l-wide)*.9+sharp*1.2;
  #define T(z,k) clamp((l-uZone[z].x)/max(uZone[z].y-uZone[z].x,.1)+clamp(lift*k,-.3,.3),0.,1.)
  float ts=T(0,1.);
  // Clothes keep gentle shading: one plain colour must not be stretched to pure black and white.
  float cloth=clamp(.44+(l-(uZone[2].x+uZone[2].y)*.5)/max(uZone[2].y-uZone[2].x,.62)+clamp(lift*.5,-.2,.2),0.,1.);
  vec3 theirs=strip(0.,ts).rgb, skinC=mix(theirs,own,uNatural);
  if(uFaceOn>.5){
    vec2 m=p/(2.*1.15)+.5; float in01=step(0.,m.x)*step(m.x,1.)*step(0.,m.y)*step(m.y,1.); m=clamp(m,vec2(.004),vec2(.996));
    vec4 block=texture(uFaceMap,vec2(m.x,m.y*.5)); vec3 w=texture(uFaceMap,vec2(m.x,.5+m.y*.5)).rgb*in01*inFace;
    vec3 painted=block.rgb*mix(.28,1.35,ts)+pow(ts,6.)*.22;
    skinC=mix(skinC,painted,w.b); skinC=mix(skinC,own*.92,w.g*(1.-uNatural));
    skinC=mix(skinC,vec3(.93,.92,.89),block.a*uCut*in01*smoothstep(.2,.7,inFace)*.8);
  }
  vec4 h=strip(1.,T(1,.8)), g=strip(2.,cloth);
  vec3 hairC=mix(own,h.rgb,h.a), wearC=mix(own,g.rgb,g.a);
  vec3 you=mix(mix(hairC,wearC,below),skinC,skin);
  if(uWindowOn>.5&&uFaceOn>.5){
    // Through the pasted paper you look like yourself: a shade deeper, on the paper's own grain.
    vec2 a=p/uGrow; float ct=cos(uOn.w), st=sin(uOn.w); vec2 uv=uOn.xy+vec2(a.x*ct-a.y*st,(a.x*st+a.y*ct)*uCoverSize.x/uCoverSize.y)*uOn.z;
    float w=smoothstep(.42,.58,texture(uWindow,uv).r)*step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
    vec3 real=mix(vec3(luma(own)),own,1.05); real=pow(clamp(real,0.,1.),vec3(1.25))*.86+lift*.12;
    real+=(hash(floor(uv*uCoverSize*.75))-.5)*mix(.11,.05,l);
    // The pale core of the card along each cut.
    float cut=smoothstep(.08,.42,texture(uWindow,uv).g); real=mix(real,vec3(.92,.91,.88),cut*.85); w=max(w,cut);
    you=mix(you,real,w);
  }
  return you;
}
vec3 myCover(vec2 q, float side){
  vec2 size=uRect.zw*uRes; float a=size.x/size.y;
  vec2 k=a>uCoverAspect?vec2(1.,uCoverAspect/a):vec2(a/uCoverAspect,1.);
  vec3 bg=texture(uCover,(vP-.5)*k+.5).rgb;
  C=uView.xy+(vS-uView.xy-uShift)/uView.z;
  float m=person(C);
  // A soft shadow falls from you onto the sleeve.
  float sh=textureLod(uMask,camUV(C-vec2(.012,.02)*side*uTexel*2./uView.z),4.5).r;
  bg*=1.-mix(.5,.32,uScene)*sh*(1.-m);
  if(m<=0.) return bg;
  if(uScene>.5){
    vec3 you=inTheirPlace(side);
    you+=(texture(uGrain,vP*uCoverSize/256.).r-.50196)*uFx.w*.9;
    you*=1.+.10*uBeat;
    return mix(bg,clamp(you,0.,1.),m);
  }
  float flatness=uFx.x, dots=uFx.y, lines=uFx.z;
  vec2 t=uTexel*max(1.,side/420.)/uView.z;
  float l=tone(C), r=tone(C+vec2(t.x,0.)*1.5), e=tone(C-vec2(t.x,0.)*1.5), d=tone(C+vec2(0.,t.y)*1.5), u=tone(C-vec2(0.,t.y)*1.5);
  float calm=(l+r+e+d+u)/5.;
  // Lift the features of a face so they survive being reduced to a few colours.
  vec2 far=t*7.;
  float wide=(tone(C+far)+tone(C-far)+tone(C+vec2(far.x,-far.y))+tone(C-vec2(far.x,-far.y)))*.25;
  float lift=(calm-wide)*.75; l=clamp(l+lift,0.,1.); calm=clamp(calm+lift,0.,1.);
  float v=mix(l,calm,max(flatness,dots));
  vec2 g=fract(mat2(.866,.5,-.5,.866)*q*62.)-.5;
  v+=dots*(.42-length(g)*1.25)*.34;
  vec3 me=ramp(v,mix(.15,.03,max(flatness,dots)));
  me+=(l-luma(me))*mix(.38,.10,max(flatness,dots));       // keep some real shading
  float edge=smoothstep(.10,.30,length(vec2(r-e,d-u)));
  me=mix(me,uRamp[0]*.55,edge*lines);
  // The cover's own surface, eased off in highlights where it would look like bad skin.
  me+=(texture(uGrain,vP*uCoverSize/256.).r-.50196)*uFx.w*(1.-.6*smoothstep(.45,.9,l));
  me+=uRamp[uCount-1]*.22*smoothstep(.75,.35,textureLod(uMask,camUV(C),3.).r)*(1.-dots)*(1.+1.6*uBeat); // thin rim of light
  return mix(bg,clamp(me,0.,1.),m);
}
vec3 cover(vec2 q, vec3 ink, float side){
  if(uStyle==3) return myCover(q,side);
  if(uStyle==0) return paperSun(q,ink,side);
  if(uStyle==1) return violetStatic(q,ink,side);
  return lastTram(q,ink,side);
}`;
