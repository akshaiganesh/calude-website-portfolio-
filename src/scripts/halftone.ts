/**
 * Live halftone engine.
 * One shared WebGL2 context screens every plate on the page; each plate is an ordinary
 * 2D canvas that receives the result, so plates scroll natively and never desync.
 * Dots are computed per device pixel, so they stay crisp at any size or zoom.
 */

const VERT = `#version 300 es
in vec2 a;
void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes, uImg, uFocus, uMouse, uShift;
uniform float uScale, uPitch, uAngle, uLod, uLens, uLensR, uReveal, uGlitch, uTime, uGain;
uniform int uMode;
uniform vec4 uInk, uPaper;
out vec4 o;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
#define bayer4(a) (bayer2(0.5 * (a)) * 0.25 + bayer2(a))
#define bayer8(a) (bayer4(0.5 * (a)) * 0.25 + bayer2(a))

float tone(vec2 p){
  // cursor lens: magnify the image under the pointer
  vec2 d = p - uMouse;
  float f = exp(-dot(d, d) / (uLensR * uLensR)) * uLens;
  p -= d * f * 0.32;
  vec2 size = uImg * uScale;
  vec2 uv = (p - (uRes - size) * uFocus) / size + uShift;
  if (uGlitch > 0.001) {
    float t = floor(uTime * 9.0);
    float band = floor(uv.y * 18.0 + t * 1.7);
    float h = hash(vec2(band, t));
    uv.x += (h - 0.5) * 0.16 * uGlitch * step(0.62, h);
  }
  vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  float l = textureLod(uTex, uv, uLod).r * e.x * e.y;
  l = clamp(l * uGain + f * 0.12 * l, 0.0, 1.0);
  return l * l * (3.0 - 2.0 * l) * 0.35 + l * 0.65;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float c = cos(uAngle), s = sin(uAngle);
  mat2 R = mat2(c, -s, s, c);
  float a = 0.0;

  if (uMode == 0) {            // round AM dots on a rotated screen
    vec2 q = R * p;
    vec2 cell = floor(q / uPitch);
    vec2 ctr = (cell + 0.5) * uPitch;
    float l = tone(transpose(R) * ctr);
    l *= smoothstep(0.0, 0.35, uReveal * 1.35 - hash(cell) * 0.35);
    float r = uPitch * 0.74 * sqrt(l);
    a = (1.0 - smoothstep(r - 0.75, r + 0.75, length(q - ctr))) * step(0.02, l);
  } else if (uMode == 1) {     // ordered (Bayer) dither on a pixel grid
    vec2 cell = floor(p / uPitch);
    float l = tone((cell + 0.5) * uPitch);
    l *= smoothstep(0.0, 0.35, uReveal * 1.35 - hash(floor(cell / 6.0)) * 0.35);
    a = step(bayer8(cell) + 0.02, l * 1.04);
  } else {                     // line screen
    vec2 q = R * p;
    float row = floor(q.y / uPitch);
    float cy = (row + 0.5) * uPitch;
    float l = tone(transpose(R) * vec2(q.x, cy));
    l *= smoothstep(0.0, 0.35, uReveal * 1.35 - hash(vec2(row, 1.0)) * 0.35);
    float w = uPitch * 0.52 * l;
    a = (1.0 - smoothstep(w - 0.7, w + 0.7, abs(q.y - cy))) * step(0.02, l);
  }
  o = mix(uPaper, uInk, a);
}`;

const MODES: Record<string, number> = { dot: 0, bayer: 1, line: 2 };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function rgba(css: string): [number, number, number, number] {
  if (!css || css === 'transparent') return [0, 0, 0, 0];
  const h = css.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
}

class Plate {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: WebGLTexture | null = null;
  iw = 1; ih = 1;
  w = 0; h = 0; dpr = 1;
  visible = false; dirty = true; ready = false;
  // eased values
  cur = { pitch: 0, lens: 0, glitch: 0, reveal: 0, mx: -9999, my: -9999, shift: 0 };
  tgt = { pitch: 0, lens: 0, glitch: 0, reveal: 0, mx: -9999, my: -9999, shift: 0 };
  d: DOMStringMap;

  constructor(el: HTMLElement) {
    this.el = el;
    this.d = el.dataset;
    this.canvas = el.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    if (reduced) { this.cur.reveal = this.tgt.reveal = 1; }
  }
  get mobile() { return innerWidth < 800 || innerWidth <= innerHeight; }
  opt(k: string, fallback: string) {
    const m = this.mobile ? this.d['m' + k[0].toUpperCase() + k.slice(1)] : undefined;
    return m ?? this.d[k] ?? fallback;
  }
  basePitch() { return parseFloat(this.opt('pitch', '7')); }
}

export function initHalftone() {
  const els = [...document.querySelectorAll<HTMLElement>('[data-plate]')];
  if (!els.length) return;

  const glc = document.createElement('canvas');
  const gl = glc.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) return; // static <img> fallbacks stay visible

  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  };
  let prog: WebGLProgram;
  try {
    prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
  } catch (e) { console.warn('[halftone] disabled:', e); return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const n of ['uTex', 'uRes', 'uImg', 'uFocus', 'uMouse', 'uShift', 'uScale', 'uPitch', 'uAngle', 'uLod', 'uLens', 'uLensR', 'uReveal', 'uGlitch', 'uTime', 'uGain', 'uMode', 'uInk', 'uPaper'])
    U[n] = gl.getUniformLocation(prog, n);

  const plates = els.map((el) => new Plate(el));
  const maxDpr = () => Math.min(devicePixelRatio || 1, 2);

  const measure = (p: Plate) => {
    const r = p.canvas.getBoundingClientRect();
    p.dpr = maxDpr();
    const w = Math.max(1, Math.round(r.width * p.dpr)), h = Math.max(1, Math.round(r.height * p.dpr));
    if (w !== p.w || h !== p.h) { p.w = p.canvas.width = w; p.h = p.canvas.height = h; }
    if (!p.cur.pitch) p.cur.pitch = p.tgt.pitch = p.basePitch();
    else p.tgt.pitch = p.basePitch();
    p.dirty = true;
  };

  const load = (p: Plate) => {
    if (p.tex || p.d.loading) return;
    p.d.loading = '1';
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      p.iw = img.naturalWidth; p.ih = img.naturalHeight;
      p.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      p.ready = true; p.dirty = true;
      p.tgt.reveal = 1;
    };
    img.src = p.d.src!;
  };

  const draw = (p: Plate, time: number) => {
    const { w, h } = p;
    if (glc.width < w) glc.width = w;
    if (glc.height < h) glc.height = h;
    gl.viewport(0, 0, w, h);
    gl.bindTexture(gl.TEXTURE_2D, p.tex);
    const fit = p.opt('fit', 'cover');
    const par = Math.abs(parseFloat(p.d.parallax ?? '0'));
    const zoom = parseFloat(p.opt('zoom', '1')) * (1 + par * 2.2); // overscan so parallax never exposes an edge
    const sx = w / p.iw, sy = h / p.ih;
    const scale = (fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy)) * zoom;
    const [fx, fy] = p.opt('focus', '0.5,0.5').split(',').map(Number);
    const pitch = p.cur.pitch * p.dpr;
    gl.uniform2f(U.uRes, w, h);
    gl.uniform2f(U.uImg, p.iw, p.ih);
    gl.uniform2f(U.uFocus, fx, fy);
    gl.uniform2f(U.uMouse, p.cur.mx * p.dpr, p.cur.my * p.dpr);
    gl.uniform2f(U.uShift, 0, p.cur.shift);
    gl.uniform1f(U.uScale, scale);
    gl.uniform1f(U.uPitch, pitch);
    gl.uniform1f(U.uAngle, (parseFloat(p.opt('angle', '45')) * Math.PI) / 180);
    gl.uniform1f(U.uLod, Math.max(0, Math.log2(pitch / scale) - 0.4));
    gl.uniform1f(U.uLens, p.cur.lens);
    gl.uniform1f(U.uLensR, parseFloat(p.opt('lensR', '170')) * p.dpr);
    gl.uniform1f(U.uReveal, p.cur.reveal);
    gl.uniform1f(U.uGlitch, p.cur.glitch);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uGain, parseFloat(p.opt('gain', '1')));
    gl.uniform1i(U.uMode, MODES[p.opt('screen', 'dot')] ?? 0);
    const ink = rgba(p.opt('ink', '#ffffff')), paper = rgba(p.opt('paper', 'transparent'));
    gl.uniform4f(U.uInk, ink[0], ink[1], ink[2], ink[3]);
    gl.uniform4f(U.uPaper, paper[0], paper[1], paper[2], paper[3]);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    p.ctx.clearRect(0, 0, w, h);
    p.ctx.drawImage(glc, 0, glc.height - h, w, h, 0, 0, w, h);
    if (!p.el.classList.contains('is-live')) p.el.classList.add('is-live');
  };

  // visibility + lazy loading
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const p = plates.find((x) => x.el === e.target)!;
      p.visible = e.isIntersecting;
      if (p.visible) { load(p); measure(p); }
    }
  }, { rootMargin: '40% 0px' });
  plates.forEach((p) => io.observe(p.el));
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) { const p = plates.find((x) => x.el === e.target); if (p) measure(p); }
  });
  plates.forEach((p) => ro.observe(p.el));

  // interaction
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  for (const p of plates) {
    const host = (p.d.hover ? p.el.closest<HTMLElement>(p.d.hover) : null) ?? p.el;
    if (fine && !reduced) {
      host.addEventListener('pointermove', (e) => {
        const r = p.canvas.getBoundingClientRect();
        p.tgt.mx = e.clientX - r.left; p.tgt.my = e.clientY - r.top;
        if (p.cur.mx < -999) { p.cur.mx = p.tgt.mx; p.cur.my = p.tgt.my; }
        p.tgt.lens = parseFloat(p.d.lens ?? '0');
      });
      host.addEventListener('pointerenter', () => {
        if (p.d.hoverPitch) p.tgt.pitch = parseFloat(p.d.hoverPitch);
        if (p.d.hoverGlitch) { p.cur.glitch = parseFloat(p.d.hoverGlitch); p.tgt.glitch = 0; }
      });
      host.addEventListener('pointerleave', () => { p.tgt.lens = 0; p.tgt.pitch = p.basePitch(); });
    }
  }

  const ease = (c: number, t: number, k: number) => (Math.abs(t - c) < 0.0005 ? t : c + (t - c) * k);
  const t0 = performance.now();
  const frame = (now: number) => {
    const time = (now - t0) / 1000;
    const vh = innerHeight;
    for (const p of plates) {
      if (!p.visible || !p.ready) continue;
      const r = p.el.getBoundingClientRect();
      // scroll-driven: inner parallax, and optional dot growth as the plate leaves the viewport
      if (!reduced) {
        const prog = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
        p.tgt.shift = prog * parseFloat(p.d.parallax ?? '0');
        if (p.d.scrollPitch && p.tgt.lens === 0) {
          const out = Math.min(1, Math.max(0, -r.top / r.height));
          p.tgt.pitch = p.basePitch() + out * parseFloat(p.d.scrollPitch);
        }
      }
      const c = p.cur, t = p.tgt;
      const before = c.pitch + c.lens + c.glitch + c.reveal + c.mx + c.my + c.shift;
      c.pitch = ease(c.pitch, t.pitch, 0.12);
      c.lens = ease(c.lens, t.lens, 0.09);
      c.glitch = ease(c.glitch, t.glitch, 0.07);
      c.reveal = ease(c.reveal, t.reveal, 0.035);
      c.mx = ease(c.mx, t.mx, 0.16); c.my = ease(c.my, t.my, 0.16);
      c.shift = ease(c.shift, t.shift, 0.2);
      const after = c.pitch + c.lens + c.glitch + c.reveal + c.mx + c.my + c.shift;
      if (p.dirty || before !== after) { draw(p, time); p.dirty = false; }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
