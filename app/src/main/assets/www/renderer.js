import { GROW } from './stickers.js';
import { STYLES, STYLE_GLSL, drawTitle } from './styles.js';

const VERT = `#version 300 es
in vec2 aPos; uniform vec4 uRect; out vec2 vP; out vec2 vS;
void main(){ vP=aPos; vS=uRect.xy+aPos*uRect.zw; gl_Position=vec4(vS.x*2.-1.,1.-vS.y*2.,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vS; out vec4 o;
uniform sampler2D uVideo, uMask, uTitle;
uniform vec4 uRect; uniform vec3 uFit; uniform vec2 uRes, uTexel;
uniform sampler2D uCover, uGrain;
uniform vec3 uRamp[6]; uniform float uStops[6]; uniform int uCount; uniform vec4 uFx; uniform vec2 uLevels, uCoverSize;
uniform sampler2D uStrips, uFaceMap, uWindow; uniform vec4 uOn; uniform vec3 uView; uniform vec2 uShift; uniform float uWindowOn, uGrow; uniform vec4 uFace; uniform vec3 uYou, uCast; uniform vec2 uZone[3];
uniform float uCoverAspect, uScene, uFaceOn, uNatural, uCut;
uniform float uTime, uBeat, uDim, uTurn; uniform int uStyle;
vec2 camUV(vec2 s){ if(uFit.z>.5) s.x=1.-s.x; return (s-.5)*uFit.xy+.5; }
vec3 cam(vec2 s){ return texture(uVideo,camUV(s)).rgb; }
float person(vec2 s){ return smoothstep(.38,.62,texture(uMask,camUV(s)).r); }
float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
${STYLE_GLSL}
void main(){
  if(uStyle<0){
    // The room steps back once a cover is up, so the cover is what you look at.
    vec3 c=cam(vS); float v=smoothstep(.25,.85,length((vS-.5)*vec2(1.1,1.)));
    vec3 quiet=mix(c,vec3(luma(c)),.5)*mix(.78,.44,v)*vec3(.95,.97,1.05);
    o=vec4(mix(c*mix(1.,.72,v),mix(quiet,c*.9,person(vS)*.55),uDim),1.); return;
  }
  if(uStyle==5){ // shadow under a sleeve or record; uTurn is how far it spreads, in pixels
    vec2 px=uRect.zw*uRes, d=abs((vP-.5)*px)-px*.5+uTurn;
    float f=length(max(d,0.))/uTurn; o=vec4(0.,0.,.02,.62*pow(max(0.,1.-f),2.)); return;
  }
  if(uStyle==6){ // the record itself
    vec2 p=(vP-.5)*2.; float r=length(p), px=2./(uRect.w*uRes.y), a=atan(p.y,p.x);
    vec3 c=vec3(.075,.07,.085)+.022*sin(r*230.)*smoothstep(px*60.,px*20.,.06)+.03*step(.985,sin(r*21.));
    float shine=pow(abs(cos(a-.7)),14.)+.6*pow(abs(cos(a+.35)),26.);
    c+=shine*(.30+.35*uBeat)*smoothstep(.36,.5,r)*smoothstep(1.,.9,r);
    vec2 t=mat2(cos(uTurn),-sin(uTurn),sin(uTurn),cos(uTurn))*p;
    vec3 label=mix(uRamp[uCount/2],uRamp[uCount-1],step(abs(t.y+.14),.035)*step(abs(t.x),.2)+.8*step(abs(t.y-.13),.015)*step(abs(t.x),.14));
    label=mix(label,uRamp[uCount-1],step(.0,t.x*t.y)*.12);
    c=mix(label,c,smoothstep(.335,.335+px*2.,r)); c=mix(vec3(.02),c,smoothstep(.028,.028+px*2.,r));
    o=vec4(c,1.-smoothstep(1.-px*2.5,1.,r)); return;
  }
  vec2 size=uRect.zw*uRes; float side=min(size.x,size.y);
  vec2 q=(vP-.5)*size/side;                      // centred, square units
  vec2 t=vec2(vP.x*size.x,vP.y*size.y-(size.y-side))/side; // title anchored bottom left
  vec3 ink=(t.y>0.&&t.x<1.)?texture(uTitle,t).rgb:vec3(0.);
  vec3 c=cover(q,ink,side);
  // Card stock: a lit top edge, a darker bottom one, corners just off square.
  vec2 e=min(vP,1.-vP)*size; float bevel=max(1.5,side*.006);
  c+=.16*smoothstep(bevel,0.,vP.y*size.y); c*=1.-.28*smoothstep(bevel,0.,(1.-vP.y)*size.y);
  c*=1.-.10*smoothstep(bevel*1.5,0.,min(e.x,e.y));
  float rad=side*.010; vec2 d=rad-min(e,vec2(rad));
  o=vec4(c,1.-smoothstep(rad-.7,rad+.7,length(d)));
}`;

const STICK_VERT = `#version 300 es
in vec2 aPos; uniform vec2 uAt, uSize, uRes; uniform float uAngle, uFlip; out vec2 vUV; out vec2 vS;
void main(){
  vec2 p=(aPos-.5)*uSize; float c=cos(uAngle), s=sin(uAngle);
  vec2 q=uAt+vec2(p.x*c-p.y*s,p.x*s+p.y*c); vS=q/uRes;
  vUV=vec2(uFlip>.5?1.-aPos.x:aPos.x,aPos.y); gl_Position=vec4(vS.x*2.-1.,1.-vS.y*2.,0.,1.);
}`;
const STICK_FRAG = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vS; out vec4 o;
uniform sampler2D uPic, uMask; uniform vec3 uFit; uniform float uBehind, uShadow;
void main(){
  vec4 c=texture(uPic,vUV);                      // colours are already multiplied by alpha
  if(uShadow>.5) c=vec4(0.,0.,0.,textureLod(uPic,vUV,uShadow).a*.5);
  else c.rgb*=1.05-.17*smoothstep(.1,1.,dot(vUV,vec2(.35,.65))); // light from above
  if(uBehind>.5){ vec2 s=vS; if(uFit.z>.5) s.x=1.-s.x; c*=1.-smoothstep(.38,.62,texture(uMask,(s-.5)*uFit.xy+.5).r); }
  o=c;
}`;

// The cutout model gives a small, blocky mask. This follows the edges in the real picture
// (hair, shoulders) and blends with the last result so the outline doesn't flicker.
const PASS_VERT = `#version 300 es
in vec2 aPos; out vec2 vUV;
void main(){ vUV=aPos; gl_Position=vec4(aPos*2.-1.,0.,1.); }`;
const REFINE_FRAG = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uRaw, uVideo, uPrev; uniform vec2 uStep; uniform float uKeep;
void main(){
  vec3 c=texture(uVideo,vUV).rgb; float sum=0., total=0.;
  for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){
    vec2 d=vec2(x,y), p=vUV+d*uStep; vec3 k=texture(uVideo,p).rgb-c;
    float w=exp(-dot(d,d)*.16-dot(k,k)*42.);
    sum+=w*texture(uRaw,p).r; total+=w;
  }
  o=vec4(mix(sum/total,texture(uPrev,vUV).r,uKeep));
}`;

function program(gl, vert = VERT, frag = FRAG) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

const MARGIN = .15;
// Record label colours for the built-in covers: dark, main, light.
const LABELS = [
  [.05, .27, .30, .93, .42, .30, .95, .90, .78], [.10, .03, .22, .42, .16, .78, 1, .93, .74], [.02, .06, .08, .05, .40, .44, .80, .98, .42],
].map(c => ({ ramp: new Float32Array([...c, ...Array(9).fill(0)]), count: 3 }));

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.maxScale = 1.5;
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.setup());
    this.setup();
  }

  setup() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) throw new Error('This phone does not support WebGL 2.');
    this.prog = program(gl);
    gl.useProgram(this.prog);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uRect', 'uFit', 'uRes', 'uTexel', 'uTime', 'uBeat', 'uStyle', 'uVideo', 'uMask', 'uTitle',
      'uCover', 'uCoverAspect', 'uStrips', 'uFaceMap', 'uFace', 'uYou', 'uCast', 'uZone', 'uScene', 'uFaceOn', 'uNatural', 'uCut', 'uWindow', 'uOn', 'uView', 'uShift', 'uWindowOn', 'uGrow',
      'uDim', 'uTurn', 'uGrain', 'uRamp', 'uStops', 'uCount', 'uFx', 'uLevels', 'uCoverSize'])
      this.u[n] = gl.getUniformLocation(this.prog, n);
    gl.uniform1i(this.u.uVideo, 0); gl.uniform1i(this.u.uMask, 1); gl.uniform1i(this.u.uTitle, 2); gl.uniform1i(this.u.uCover, 3); gl.uniform1i(this.u.uGrain, 4);
    gl.uniform1i(this.u.uStrips, 8); gl.uniform1i(this.u.uFaceMap, 9); gl.uniform1i(this.u.uWindow, 10);
    this.stick = program(gl, STICK_VERT, STICK_FRAG);
    this.su = {};
    for (const n of ['uAt', 'uSize', 'uRes', 'uAngle', 'uFlip', 'uPic', 'uMask', 'uFit', 'uBehind', 'uShadow'])
      this.su[n] = gl.getUniformLocation(this.stick, n);
    gl.useProgram(this.stick); gl.uniform1i(this.su.uPic, 5); gl.uniform1i(this.su.uMask, 1); gl.useProgram(this.prog);
    this.refine = program(gl, PASS_VERT, REFINE_FRAG);
    this.ru = {};
    for (const n of ['uRaw', 'uVideo', 'uPrev', 'uStep', 'uKeep']) this.ru[n] = gl.getUniformLocation(this.refine, n);
    gl.useProgram(this.refine); gl.uniform1i(this.ru.uVideo, 0); gl.uniform1i(this.ru.uRaw, 6); gl.uniform1i(this.ru.uPrev, 7);
    gl.useProgram(this.prog);
    this.dim = 0;
    this.fine = null; // two refined masks, swapped each time
    this.covers = new Map(); // look -> texture, rebuilt if the graphics context is lost
    this.video = this.texture(); this.mask = this.texture();
    this.uploadMask(new Float32Array([0]), 1, 1);
    this.titles = STYLES.map(s => {
      const c = document.createElement('canvas'); c.width = c.height = 1024;
      drawTitle(c.getContext('2d'), s, 1024);
      const t = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      return t;
    });
  }

  texture() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']])
      gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]);
    return t;
  }

  uploadMask(data, w, h) {
    const gl = this.gl;
    if (!this.bytes || this.bytes.length !== data.length) this.bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) this.bytes[i] = data[i] * 255;
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, this.bytes);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.maskSize = [w, h]; this.maskFresh = true;
  }

  refineMask() {
    const gl = this.gl, [mw, mh] = this.maskSize, w = 512, h = Math.max(1, Math.round(512 * mh / mw));
    const first = !this.fine || this.fine.h !== h;
    if (first) {
      this.fine?.set.forEach(f => { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.b); });
      this.fine = { h, set: [0, 1].map(() => {
        gl.activeTexture(gl.TEXTURE7);
        const t = this.texture(), b = gl.createFramebuffer();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.bindFramebuffer(gl.FRAMEBUFFER, b);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, b };
      }) };
    }
    const [next, prev] = this.fine.set.reverse();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); // never read what is being drawn
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, prev.t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.b); gl.viewport(0, 0, w, h);
    gl.useProgram(this.refine);
    gl.uniform2f(this.ru.uStep, 1 / mw, 1 / mh); gl.uniform1f(this.ru.uKeep, first ? 0 : .3);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, next.t);
    gl.generateMipmap(gl.TEXTURE_2D); // blurred copies, used for soft shadows
    this.maskFresh = false;
  }

  /** Small data pictures made while studying a cover. */
  dataTexture(data, w, h) {
    const gl = this.gl;
    let t = this.covers.get(data);
    if (!t) {
      t = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      this.covers.set(data, t);
    }
    return t;
  }

  coverTexture(image) {
    const gl = this.gl;
    let t = this.covers.get(image);
    if (!t) {
      t = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.covers.set(image, t);
    }
    return t;
  }

  grainTexture(look) {
    const gl = this.gl;
    let t = this.covers.get(look.grain);
    if (!t) {
      t = this.texture();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, look.grain);
      this.covers.set(look.grain, t);
    }
    return t;
  }

  forgetSticker(s) {
    const t = this.covers.get(s);
    if (t) { this.gl.deleteTexture(t); this.covers.delete(s); }
  }

  forgetScene(s) {
    for (const k of [s?.ground, s?.extras, s?.strips, s?.map, s?.window?.data]) {
      const t = this.covers.get(k);
      if (t) { this.gl.deleteTexture(t); this.covers.delete(k); }
    }
  }

  forget(look) {
    this.forgetScene(look.scene);
    for (const k of [look.image, look.grain, ...(look.stickers ?? [])]) {
      const t = this.covers.get(k);
      if (t) { this.gl.deleteTexture(t); this.covers.delete(k); }
    }
  }

  stickerTexture(s) {
    const gl = this.gl;
    let t = this.covers.get(s);
    if (!t) {
      t = this.texture();
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      // Clear space all round leaves room for the shadow to spread.
      const { width: w, height: h } = s.image, c = document.createElement('canvas');
      c.width = Math.round(w * (1 + 2 * MARGIN)); c.height = Math.round(h * (1 + 2 * MARGIN));
      c.getContext('2d').drawImage(s.image, w * MARGIN, h * MARGIN);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.covers.set(s, t);
    }
    return t;
  }

  /** Draws cut-outs on you, but only inside their own cover. Quads are in CSS pixels. */
  stickers(p, items, fit, W, H) {
    const gl = this.gl, u = this.su, k = W / innerWidth;
    gl.useProgram(this.stick);
    gl.uniform2f(u.uRes, W, H); gl.uniform3f(u.uFit, fit.sx, fit.sy, fit.mirror ? 1 : 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.round(p.x * W), Math.round(H - (p.y + p.h) * H), Math.max(0, Math.round(p.w * W)), Math.max(0, Math.round(p.h * H)));
    gl.activeTexture(gl.TEXTURE5);
    for (const { sticker, quads } of items) {
      gl.bindTexture(gl.TEXTURE_2D, this.stickerTexture(sticker));
      for (const q of quads) {
        const size = Math.min(q.w, q.h), full = Math.max(sticker.image.width, sticker.image.height);
        gl.uniform2f(u.uSize, q.w * k * (1 + 2 * MARGIN), q.h * k * (1 + 2 * MARGIN));
        gl.uniform1f(u.uAngle, q.angle); gl.uniform1f(u.uFlip, q.flip ? 1 : 0); gl.uniform1f(u.uBehind, q.behind ? 1 : 0);
        for (const shadow of [true, false]) {
          gl.uniform1f(u.uShadow, shadow ? Math.max(1, Math.log2(full * .05)) : 0);
          gl.uniform2f(u.uAt, (q.x + (shadow ? size * .025 : 0)) * k, (q.y + (shadow ? size * .07 : 0)) * k);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
  }

  resize() {
    const s = Math.min(this.maxScale, devicePixelRatio || 1);
    const w = Math.round(innerWidth * s), h = Math.round(innerHeight * s);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  draw(video, fit, panels, frame, time, levels, beat = 0, you = null) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.resize();
    const W = this.canvas.width, H = this.canvas.height, u = this.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    if (this.maskFresh) this.refineMask();
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fine.set[0].t);
    gl.uniform3f(u.uFit, fit.sx, fit.sy, fit.mirror ? 1 : 0);
    gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uTexel, 1 / W, 1 / H);
    gl.uniform1f(u.uTime, time / 1000 % 1000); gl.uniform1f(u.uBeat, beat);
    this.dim += ((panels.length ? 1 : 0) - this.dim) * .12;
    gl.uniform1f(u.uDim, this.dim);
    gl.uniform4f(u.uRect, 0, 0, 1, 1); gl.uniform1i(u.uStyle, -1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const p of panels) {
      const { kind, image, match, fx } = p.look;
      this.record(p, W, H, time);
      if (image) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.coverTexture(p.star ? p.look.scene.ground : image));
        gl.uniform1f(u.uCoverAspect, image.width / image.height * (p.squash ?? 1));
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.grainTexture(p.look));
        gl.uniform3fv(u.uRamp, match.ramp); gl.uniform1fv(u.uStops, match.stops);
        gl.uniform1i(u.uCount, match.count); gl.uniform4fv(u.uFx, fx);
        // Only Auto swaps you in with their colours; the other effects keep their own treatment.
        const s = p.star && p.look.scene.strips && p.look.effect === 'Auto' && you ? p.look.scene : null;
        gl.uniform1f(u.uScene, s ? 1 : 0);
        // Framing: which part of the camera picture lands in this cover, and how much closer.
        const k = W / innerWidth, v = p.star ? p.view : null;
        gl.uniform3f(u.uView, v ? v.x * k / W : 0, v ? v.y * k / H : 0, v ? v.zoom : 1); gl.uniform2f(u.uShift, v ? v.dx * k / W : 0, v ? v.dy * k / H : 0);
        if (s) {
          const f = you.face, on = s.face;
          gl.uniform1f(u.uWindowOn, s.window && on ? 1 : 0); gl.uniform1f(u.uGrow, GROW);
          if (s.window) { gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, this.dataTexture(s.window.data, s.window.w, s.window.h)); }
          if (on) gl.uniform4f(u.uOn, on.x, on.y, on.w, on.tilt);
          gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.dataTexture(s.strips, 64, 4));
          gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, this.dataTexture(s.map, 256, 512));
          gl.uniform1f(u.uFaceOn, f ? 1 : 0); gl.uniform4f(u.uFace, (f?.x ?? 0) * k, (f?.y ?? 0) * k, (f?.width ?? 1) * k, f?.tilt ?? 0);
          gl.uniform3fv(u.uYou, you.skin); gl.uniform2fv(u.uZone, you.zones.flat());
          gl.uniform3fv(u.uCast, s.cast); gl.uniform1f(u.uNatural, s.natural); gl.uniform1f(u.uCut, s.cut);
        }
        gl.uniform2fv(u.uLevels, levels); gl.uniform2f(u.uCoverSize, image.width, image.height);
      } else {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.titles[kind]);
      }
      gl.uniform4f(u.uRect, p.x, p.y, p.w, p.h); gl.uniform1i(u.uStyle, kind);
      this.blend(true); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); this.blend(false);
      if (p.worn?.length) this.stickers(p, p.worn, fit, W, H);
    }
    if (frame) this.outline(frame, W, H);
  }

  blend(on) {
    const gl = this.gl;
    if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
  }

  /** The sleeve's shadow, and the record sliding out of it. `p.out` runs from 0 (inside) to 1. */
  record(p, W, H, time) {
    const gl = this.gl, u = this.u, w = p.w * W, h = p.h * H, side = Math.min(w, h);
    const quad = (x, y, qw, qh, style, turn) => {
      gl.uniform4f(u.uRect, x / W, y / H, qw / W, qh / H); gl.uniform1i(u.uStyle, style); gl.uniform1f(u.uTurn, turn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    this.blend(true);
    if (p.out > .01) {
      const d = side * .93, x0 = p.x * W, reach = d * .42 * p.out;
      const left = x0 + w + d * .42 > W && x0 > d * .42; // use whichever side has room
      const x = left ? x0 - reach + side * .02 : x0 + w - d + reach - side * .02, y = p.y * H + (h - d) / 2;
      const m = p.look.match ?? LABELS[p.look.kind];
      gl.uniform3fv(u.uRamp, m.ramp); gl.uniform1i(u.uCount, m.count);
      const s = d * .16; quad(x - s * .6, y - s * .3, d + s * 1.2, d + s * 1.2, 5, d * .5);
      quad(x, y, d, d, 6, time / 900 % 6.28318);
    }
    const s = Math.max(18, side * .13);
    quad(p.x * W - s, p.y * H - s * .55, w + s * 2, h + s * 2, 5, s * 1.5);
    this.blend(false);
  }

  /** Corner marks where your hands hold the sleeve. */
  outline(b, W, H) {
    const gl = this.gl, k = W / innerWidth, gap = 7 * k, t = Math.round((b.hot ? 6 : 4) * k);
    const x = b.x * W - gap, y = b.y * H - gap, w = b.w * W + gap * 2, h = b.h * H + gap * 2;
    const n = Math.max(16 * k, Math.min(w, h) * .13);
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(...(b.hot ? [1, .823, .122, 1] : [1, 1, 1, 1]));
    for (const right of [0, 1]) for (const low of [0, 1]) {
      const cx = right ? x + w : x, cy = low ? y + h : y;
      for (const [rw, rh] of [[n, t], [t, n]]) {
        const rx = right ? cx - rw : cx, ry = low ? cy - rh : cy;
        gl.scissor(Math.round(rx), Math.round(H - ry - rh), Math.round(rw), Math.round(rh)); gl.clear(gl.COLOR_BUFFER_BIT);
      }
    }
    gl.disable(gl.SCISSOR_TEST);
  }
}
