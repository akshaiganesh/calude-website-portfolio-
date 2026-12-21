/**
 * Live halftone engine.
 * Each plate's canvas owns a small WebGL2 context and draws straight to the screen,
 * so there is no per-frame copy between canvases. Contexts are created lazily as plates
 * approach the viewport, and the render loop sleeps whenever nothing is changing.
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
  // pointer lens: magnify the image under the pointer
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
const UNIFORMS = ['uTex', 'uRes', 'uImg', 'uFocus', 'uMouse', 'uShift', 'uScale', 'uPitch', 'uAngle', 'uLod', 'uLens', 'uLensR', 'uReveal', 'uGlitch', 'uTime', 'uGain', 'uMode', 'uInk', 'uPaper'];
const MAX_PIXELS = 4_000_000; // per plate; beyond this the extra resolution is invisible in a dot screen
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function rgba(css: string): [number, number, number, number] {
  if (!css || css === 'transparent') return [0, 0, 0, 0];
  const h = css.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
}

type Values = { pitch: number; lens: number; glitch: number; reveal: number; mx: number; my: number; shift: number };
const KEYS: (keyof Values)[] = ['pitch', 'lens', 'glitch', 'reveal', 'mx', 'my', 'shift'];
const RATE: Values = { pitch: 0.12, lens: 0.09, glitch: 0.07, reveal: 0.035, mx: 0.16, my: 0.16, shift: 0.2 };

class Plate {
  el: HTMLElement;
  d: DOMStringMap;
  canvas: HTMLCanvasElement;
  img: HTMLImageElement;
  gl: WebGL2RenderingContext | null = null;
  U: Record<string, WebGLUniformLocation | null> = {};
  failed = false;
  ready = false; visible = false; dirty = true; loading = false; hovering = false;
  iw = 1; ih = 1;
  w = 0; h = 0; dpr = 1;
  top = 0; cssH = 1; // page-space geometry, cached so scrolling never forces layout
  cur: Values = { pitch: 0, lens: 0, glitch: 0, reveal: reduced ? 1 : 0, mx: -9999, my: -9999, shift: 0 };
  tgt: Values = { ...this.cur };

  constructor(el: HTMLElement) {
    this.el = el;
    this.d = el.dataset;
    this.canvas = el.querySelector('canvas')!;
    this.img = el.querySelector('img')!;
  }

  /** Reads an option, preferring the `m-` override on narrow or portrait screens. */
  opt(k: string, fallback: string) {
    const mobile = innerWidth < 800 || innerWidth <= innerHeight;
    const m = mobile ? this.d['m' + k[0].toUpperCase() + k.slice(1)] : undefined;
    return m ?? this.d[k] ?? fallback;
  }
  basePitch() { return parseFloat(this.opt('pitch', '7')); }

  setup(): boolean {
    if (this.gl) return true;
    if (this.failed) return false;
    const gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) { this.failed = true; return false; }
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[halftone] shader failed:', gl.getProgramInfoLog(prog));
      this.failed = true; return false;
    }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of UNIFORMS) this.U[n] = gl.getUniformLocation(prog, n);
    gl.clearColor(0, 0, 0, 0);
    this.gl = gl;
    return true;
  }

  /** Uses the plate's own <img> as the texture, so each image is fetched and decoded once. */
  async load(done: () => void) {
    if (this.ready || this.loading) return;
    this.loading = true;
    this.img.loading = 'eager';
    try { await this.img.decode(); } catch { this.loading = false; return; }
    this.loading = false;
    const gl = this.gl;
    if (!gl || !this.img.naturalWidth) return;
    this.iw = this.img.naturalWidth; this.ih = this.img.naturalHeight;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.ready = true; this.dirty = true; this.tgt.reveal = 1;
    done();
  }

  measure() {
    const r = this.canvas.getBoundingClientRect();
    this.top = r.top + scrollY; this.cssH = Math.max(1, r.height);
    let dpr = Math.min(devicePixelRatio || 1, 2);
    const px = r.width * r.height * dpr * dpr;
    if (px > MAX_PIXELS) dpr = Math.max(1, dpr * Math.sqrt(MAX_PIXELS / px));
    this.dpr = dpr;
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (w !== this.w || h !== this.h) { this.w = this.canvas.width = w; this.h = this.canvas.height = h; }
    if (!this.cur.pitch) this.cur.pitch = this.basePitch();
    if (!this.hovering) this.tgt.pitch = this.basePitch();
    this.dirty = true;
  }

  draw(time: number) {
    const gl = this.gl!, U = this.U, { w, h, dpr, cur } = this;
    const par = Math.abs(parseFloat(this.d.parallax ?? '0'));
    const zoom = parseFloat(this.opt('zoom', '1')) * (1 + par * 2.2); // overscan so parallax never exposes an edge
    const sx = w / this.iw, sy = h / this.ih;
    const scale = (this.opt('fit', 'cover') === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy)) * zoom;
    const [fx, fy] = this.opt('focus', '0.5,0.5').split(',').map(Number);
    const pitch = cur.pitch * dpr;
    const ink = rgba(this.opt('ink', '#ffffff')), paper = rgba(this.opt('paper', 'transparent'));
    gl.viewport(0, 0, w, h);
    gl.uniform2f(U.uRes, w, h);
    gl.uniform2f(U.uImg, this.iw, this.ih);
    gl.uniform2f(U.uFocus, fx, fy);
    gl.uniform2f(U.uMouse, cur.mx * dpr, cur.my * dpr);
    gl.uniform2f(U.uShift, 0, cur.shift);
    gl.uniform1f(U.uScale, scale);
    gl.uniform1f(U.uPitch, pitch);
    gl.uniform1f(U.uAngle, (parseFloat(this.opt('angle', '45')) * Math.PI) / 180);
    gl.uniform1f(U.uLod, Math.max(0, Math.log2(pitch / scale) - 0.4));
    gl.uniform1f(U.uLens, cur.lens);
    gl.uniform1f(U.uLensR, parseFloat(this.opt('lensR', '170')) * dpr);
    gl.uniform1f(U.uReveal, cur.reveal);
    gl.uniform1f(U.uGlitch, cur.glitch);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uGain, parseFloat(this.opt('gain', '1')));
    gl.uniform1i(U.uMode, MODES[this.opt('screen', 'dot')] ?? 0);
    gl.uniform4f(U.uInk, ink[0], ink[1], ink[2], ink[3]);
    gl.uniform4f(U.uPaper, paper[0], paper[1], paper[2], paper[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.dirty = false;
    if (!this.el.classList.contains('is-live')) this.el.classList.add('is-live');
  }
}

export function initHalftone() {
  const plates = [...document.querySelectorAll<HTMLElement>('[data-plate]')].map((el) => new Plate(el));
  if (!plates.length || !('WebGL2RenderingContext' in window)) return; // static <img> fallbacks stay visible

  const t0 = performance.now();
  let raf = 0, last = 0;
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

  function frame(now: number) {
    raf = 0;
    const time = (now - t0) / 1000, y = scrollY, vh = innerHeight;
    // easing is time-based, so motion runs at the same speed on 60Hz, 120Hz or a slow frame
    const steps = last ? Math.min(6, (now - last) / 16.667) : 1;
    last = now;
    let moving = false;
    for (const p of plates) {
      if (!p.visible || !p.ready) continue;
      const c = p.cur, t = p.tgt;
      if (!reduced) {
        // scroll-driven: inner parallax, and optional dot growth as the plate leaves the viewport
        const top = p.top - y;
        t.shift = ((top + p.cssH / 2 - vh / 2) / (vh / 2 + p.cssH / 2)) * parseFloat(p.d.parallax ?? '0');
        if (p.d.scrollPitch) t.pitch = p.basePitch() + Math.min(1, Math.max(0, -top / p.cssH)) * parseFloat(p.d.scrollPitch);
      }
      let changed = p.dirty;
      for (const k of KEYS) {
        const diff = t[k] - c[k];
        if (diff === 0) continue;
        c[k] = Math.abs(diff) < 0.0005 ? t[k] : c[k] + diff * (1 - Math.pow(1 - RATE[k], steps));
        changed = true;
        if (c[k] !== t[k]) moving = true;
      }
      if (changed) p.draw(time);
    }
    if (moving) wake(); // otherwise sleep until the next scroll, pointer or resize event
    else last = 0;
  }

  const measureAll = () => { for (const p of plates) if (p.visible) p.measure(); wake(); };

  // contexts and textures are created as plates approach the viewport
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const p = plates.find((x) => x.el === e.target)!;
      p.visible = e.isIntersecting;
      if (!p.visible) continue;
      if (p.setup()) { p.measure(); p.load(wake); }
    }
    wake();
  }, { rootMargin: '40% 0px' });

  const ro = new ResizeObserver(measureAll);
  ro.observe(document.body);
  for (const p of plates) {
    io.observe(p.el);
    ro.observe(p.el);
    p.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); p.gl = null; p.ready = false; p.el.classList.remove('is-live');
    });
    p.canvas.addEventListener('webglcontextrestored', () => {
      if (p.setup()) { p.cur.reveal = 1; p.measure(); p.load(wake); }
    });
  }
  addEventListener('scroll', wake, { passive: true });

  // pointer interaction
  if (matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
    for (const p of plates) {
      const host = (p.d.hover ? p.el.closest<HTMLElement>(p.d.hover) : null) ?? p.el;
      host.addEventListener('pointermove', (e) => {
        if (!p.ready) return;
        const r = p.canvas.getBoundingClientRect();
        p.tgt.mx = e.clientX - r.left; p.tgt.my = e.clientY - r.top;
        if (p.cur.mx < -999) { p.cur.mx = p.tgt.mx; p.cur.my = p.tgt.my; }
        p.tgt.lens = parseFloat(p.d.lens ?? '0');
        wake();
      }, { passive: true });
      host.addEventListener('pointerenter', () => {
        p.hovering = true;
        if (p.d.hoverPitch) p.tgt.pitch = parseFloat(p.d.hoverPitch);
        if (p.d.hoverGlitch) { p.cur.glitch = parseFloat(p.d.hoverGlitch); p.tgt.glitch = 0; }
        wake();
      });
      host.addEventListener('pointerleave', () => {
        p.hovering = false;
        p.tgt.lens = 0; p.tgt.pitch = p.basePitch();
        wake();
      });
    }
  }
}
