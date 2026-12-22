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
 uniform float uCoverAspect, uWash, uRound; uniform vec3 uPal[3];
uniform float uTime, uBeat; uniform int uStyle;
vec2 camUV(vec2 s){ if(uFit.z>.5) s.x=1.-s.x; return (s-.5)*uFit.xy+.5; }
vec3 cam(vec2 s){ return texture(uVideo,camUV(s)).rgb; }
float person(vec2 s){ return smoothstep(.35,.65,texture(uMask,camUV(s)).r); }
float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
${STYLE_GLSL}
void main(){
  if(uStyle<0){
    vec3 c=cam(vS); float v=length((vS-.5)*vec2(1.1,1.));
    c*=mix(.86,.5,smoothstep(.3,.8,v));
    // While an untouched cover is held up, the room behind you takes on its colours.
    if(uWash>0.) c=mix(c,mix(uPal[0],uPal[1],smoothstep(.0,.6,luma(c))),uWash*(1.-person(vS)));
    o=vec4(c,1.); return;
  }
  if(uStyle==4){ // Spotify artwork: shown whole and unaltered, only the corners are rounded.
    vec2 px=uRect.zw*uRes, d=abs((vP-.5)*px)-px*.5+uRound;
    float a=1.-smoothstep(-.5,.5,length(max(d,0.))-uRound);
    o=vec4(texture(uCover,vP).rgb,a); return;
  }
  vec2 size=uRect.zw*uRes; float side=min(size.x,size.y);
  vec2 q=(vP-.5)*size/side;                      // centred, square units
  vec2 t=vec2(vP.x*size.x,vP.y*size.y-(size.y-side))/side; // title anchored bottom left
  vec3 ink=(t.y>0.&&t.x<1.)?texture(uTitle,t).rgb:vec3(0.);
  o=vec4(cover(q,ink,side),1.);
}`;

function program(gl) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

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
      'uCover', 'uCoverAspect', 'uWash', 'uRound', 'uPal',
      'uGrain', 'uRamp', 'uStops', 'uCount', 'uFx', 'uLevels', 'uCoverSize'])
      this.u[n] = gl.getUniformLocation(this.prog, n);
    gl.uniform1i(this.u.uVideo, 0); gl.uniform1i(this.u.uMask, 1); gl.uniform1i(this.u.uTitle, 2); gl.uniform1i(this.u.uCover, 3); gl.uniform1i(this.u.uGrain, 4);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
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
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, this.bytes);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.maskSize = [w, h];
  }

  coverTexture(look) {
    const gl = this.gl;
    let t = this.covers.get(look);
    if (!t) {
      t = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, look.image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.covers.set(look, t);
    }
    return t;
  }

  grainTexture(look) {
    const gl = this.gl;
    let t = this.covers.get(look.grain);
    if (!t) {
      t = this.texture();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, look.grain);
      this.covers.set(look.grain, t);
    }
    return t;
  }

  forget(look) {
    for (const k of [look, look.grain]) {
      const t = this.covers.get(k);
      if (t) { this.gl.deleteTexture(t); this.covers.delete(k); }
    }
  }

  resize() {
    const s = Math.min(this.maxScale, devicePixelRatio || 1);
    const w = Math.round(innerWidth * s), h = Math.round(innerHeight * s);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  draw(video, fit, panels, frame, time, wash, levels) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.resize();
    const W = this.canvas.width, H = this.canvas.height, u = this.u;
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.video);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.mask);
    gl.uniform3f(u.uFit, fit.sx, fit.sy, fit.mirror ? 1 : 0);
    gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uTexel, 1 / W, 1 / H);
    gl.uniform1f(u.uTime, time / 1000 % 1000); gl.uniform1f(u.uBeat, 0);
    gl.uniform4f(u.uRect, 0, 0, 1, 1); gl.uniform1i(u.uStyle, -1);
    gl.uniform1f(u.uWash, wash ? 0.8 : 0);
    if (wash) gl.uniform3fv(u.uPal, wash);
    gl.uniform1f(u.uRound, 4 * W / innerWidth);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const p of panels) {
      const { kind, image, palette } = p.look;
      if (image) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.coverTexture(p.look));
        gl.uniform1f(u.uCoverAspect, image.width / image.height);
        gl.uniform3fv(u.uPal, palette);
        const { match, fx } = p.look;
        if (match) {
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, this.grainTexture(p.look));
          gl.uniform3fv(u.uRamp, match.ramp); gl.uniform1fv(u.uStops, match.stops);
          gl.uniform1i(u.uCount, match.count); gl.uniform4fv(u.uFx, fx);
          gl.uniform2fv(u.uLevels, levels); gl.uniform2f(u.uCoverSize, image.width, image.height);
        }
      } else {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.titles[kind]);
      }
      gl.uniform4f(u.uRect, p.x, p.y, p.w, p.h); gl.uniform1i(u.uStyle, kind);
      if (kind === 4) gl.enable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }
    if (frame) this.outline(frame, W, H);
  }

  outline(b, W, H) {
    const gl = this.gl, t = Math.max(2, Math.round(H / (b.hot ? 180 : 360)));
    const x = Math.round(b.x * W), w = Math.round(b.w * W), h = Math.round(b.h * H);
    const y = H - Math.round(b.y * H) - h;
    gl.enable(gl.SCISSOR_TEST); gl.clearColor(0.49, 1, 0.54, 1);
    for (const r of [[x, y, w, t], [x, y + h - t, w, t], [x, y, t, h], [x + w - t, y, t, h]]) {
      gl.scissor(r[0], r[1], Math.max(0, r[2]), Math.max(0, r[3])); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.SCISSOR_TEST);
  }
}
